"""Regression tests for the failures users saw as "sometimes it does not work"."""

import json
import time
from unittest.mock import MagicMock, patch

import pytest
import requests
from django.core.cache import cache
from django.core.management import call_command
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.ai.models import AIConversation
from apps.ai.services.analysis_data import compact, describe
from apps.ai.services.domain_guard_service import DomainGuardService
from apps.ai.services.groq_service import GroqService
from apps.ai.services.report_generator import ReportGenerator, grade_for
from apps.analysis.models import AnalysisRequest, AnalysisResult, OsmCoverage, OsmFeature, WeightConfig
from apps.locations import geocoding
from apps.locations.models import SavedLocation
from intelligence.geo import FeatureCollector, overpass
from intelligence.geo.cache import FeatureCache
from intelligence.geo.local_store import LocalFeatureStore
from intelligence.geo.overpass import OverpassClient
from intelligence.geo.types import FeatureResult, GeoFeature, empty_features
from intelligence.scoring import ScoringEngine

CG_ROAD = (23.0300, 72.5610)
DELHI = (28.6139, 77.2090)
PASSWORD = "Riverfront-2026-walk"


@pytest.fixture(autouse=True)
def clean_cache():
    cache.clear()


@pytest.fixture
def user(db):
    return User.objects.create_user(email="owner@example.com", password=PASSWORD)


@pytest.fixture
def client(user):
    api = APIClient()
    api.force_authenticate(user=user)
    return api


@pytest.fixture(scope="module")
def seeded(django_db_setup, django_db_blocker):
    """The real extract, loaded once for this module."""
    with django_db_blocker.unblock():
        call_command("load_osm_seed", verbosity=0)
    yield
    with django_db_blocker.unblock():
        OsmFeature.objects.all().delete()
        OsmCoverage.objects.all().delete()


def feature(cat, lat, lon, name=None, n=1, **tags):
    return GeoFeature(f"node/{n}", "node", cat, name, lat, lon, tags)


def result(lat=CG_ROAD[0], lon=CG_ROAD[1], radius=1000, error=None, **cats):
    return FeatureResult(lat, lon, radius, {**empty_features(), **cats}, "overpass", 1.0, error=error)


def reply(status=200, body=None):
    r = MagicMock(status_code=status)
    r.json.return_value = body
    r.raise_for_status.side_effect = requests.HTTPError("x") if status >= 400 else None
    return r


# ── Map data ──────────────────────────────────────────────────────────────────

class TestOverpass:
    def run(self, *replies, endpoints=("a", "b")):
        with patch("intelligence.geo.overpass.requests.Session") as session, \
                patch("intelligence.geo.overpass.time.sleep"):
            session.return_value.post.side_effect = replies
            return OverpassClient(endpoints=list(endpoints)).fetch(*CG_ROAD, 1000), session.return_value.post

    def test_timeout_reported_with_http_200_is_not_an_empty_area(self):
        """Overpass answers 200 with cut-off data and a remark when it runs out of time."""
        bad = reply(body={"elements": [], "remark": "runtime error: Query timed out in \"query\" at line 3"})
        res, _ = self.run(bad, bad)
        assert not res.ok

    def test_next_mirror_is_used_after_a_cut_off_reply(self):
        bad = reply(body={"elements": [], "remark": "runtime error: Query ran out of memory"})
        good = reply(body={"elements": [{"type": "node", "id": 1, "lat": 23.03, "lon": 72.56, "tags": {"amenity": "bank"}}]})
        res, _ = self.run(bad, good)
        assert res.ok and res.total == 1

    def test_html_error_page_with_status_200_is_a_failure(self):
        page = reply()
        page.json.side_effect = ValueError("not json")
        res, _ = self.run(page, page)
        assert not res.ok

    def test_slow_mirror_does_not_hold_up_the_answer(self, monkeypatch):
        monkeypatch.setattr(overpass, "HEDGE_AFTER_SECS", 0.1)
        good = reply(body={"elements": []})

        def post(url, **_):
            if url == "slow":
                time.sleep(2)
            return good

        with patch("intelligence.geo.overpass.requests.Session") as session:
            session.return_value.post.side_effect = post
            started = time.monotonic()
            res = OverpassClient(endpoints=["slow", "fast"]).fetch(*CG_ROAD, 1000)
        assert res.ok and time.monotonic() - started < 1

    def test_total_time_is_limited(self, monkeypatch):
        monkeypatch.setattr(overpass, "HEDGE_AFTER_SECS", 0.05)
        monkeypatch.setattr(overpass, "DEADLINE_SECS", 0.4)
        with patch("intelligence.geo.overpass.requests.Session") as session:
            session.return_value.post.side_effect = lambda *a, **k: time.sleep(2)
            started = time.monotonic()
            res = OverpassClient(endpoints=["a", "b", "c"]).fetch(*CG_ROAD, 1000)
        assert not res.ok and time.monotonic() - started < 1.5


class TestCollector:
    def collector(self, live, local=None):
        backend = MagicMock()
        backend.fetch.return_value = live
        return FeatureCollector(backend=backend, local=local), backend

    def test_expired_result_is_used_when_the_live_source_is_down(self):
        store = FeatureCache()
        store.set(result(banks=[feature("banks", *CG_ROAD)]))
        with patch("intelligence.geo.cache.time.time", return_value=time.time() + 30 * 24 * 3600):
            assert store.get(*CG_ROAD, 1000) is None
            collector, _ = self.collector(result(error="down"))
            res = collector.collect(*CG_ROAD, 1000)
        assert res.ok and res.source == "stale-cache" and res.total == 1

    def test_error_without_any_fallback_is_reported(self):
        collector, _ = self.collector(result(error="down"))
        assert not collector.collect(*CG_ROAD, 1000).ok

    def test_covered_area_never_calls_the_live_source(self, seeded, db):
        collector, backend = self.collector(result(error="down"), local=LocalFeatureStore())
        res = collector.collect(*CG_ROAD, 1000)
        backend.fetch.assert_not_called()
        assert res.source == "local" and len(res.features["roads"]) > 100

    def test_partly_covered_area_prefers_live_but_survives_without_it(self, seeded, db):
        edge = (22.905, 72.5610)
        live = result(*edge)
        collector, backend = self.collector(live, local=LocalFeatureStore())
        assert collector.collect(*edge, 2000) is live
        cache.clear()
        collector, backend = self.collector(result(*edge, error="down"), local=LocalFeatureStore())
        res = collector.collect(*edge, 2000)
        assert res.ok and 0 < res.coverage < 1

    def test_outside_the_area_is_live(self, seeded, db):
        assert LocalFeatureStore().fetch(*DELHI, 1000) is None

    def test_loading_the_same_extract_twice_changes_nothing(self, seeded, db, capsys):
        before = OsmFeature.objects.count()
        call_command("load_osm_seed")
        assert "already up to date" in capsys.readouterr().out
        assert OsmFeature.objects.count() == before == OsmCoverage.objects.get().feature_count


# ── Scoring ───────────────────────────────────────────────────────────────────

class TestScoring:
    def score(self, res, business="pharmacy", radius=1000):
        return ScoringEngine().calculate({}, business, res.latitude, res.longitude, radius, res)

    def test_empty_area_has_no_invented_places(self):
        s = self.score(result(hospitals=[feature("hospitals", *CG_ROAD, name="Civil", amenity="hospital")]))
        text = json.dumps(s.to_raw_factors())
        assert "Virtual" not in text and "flood" not in text.lower()
        assert s.competition_metrics["competitor_count"] == 0
        assert s.factors["environment"].score == 0

    def test_city_centre_beats_the_rural_edge(self, seeded, db):
        store = LocalFeatureStore()
        for business in ("pharmacy", "cafe", "grocery", "stationery"):
            centre = self.score(store.fetch(*CG_ROAD, 1000), business).overall
            edge = self.score(store.fetch(22.95, 72.44, 1000), business).overall
            assert centre > edge + 15, business

    def test_radius_does_not_change_the_picture(self, seeded, db):
        store = LocalFeatureStore()
        scores = [self.score(store.fetch(*CG_ROAD, r), radius=r).overall for r in (500, 1000, 2000)]
        assert max(scores) - min(scores) < 12

    def test_competitors_are_listed_and_lower_the_score(self):
        rivals = [feature("pharmacies", CG_ROAD[0] + i / 5000, CG_ROAD[1], f"Chemist {i}", i, amenity="pharmacy") for i in range(4)]
        without, with_rivals = self.score(result()), self.score(result(pharmacies=rivals))
        assert with_rivals.factors["competition"].score < without.factors["competition"].score
        m = with_rivals.competition_metrics
        assert m["competitor_count"] == 4 and m["competitors"][0]["name"] == "Chemist 0"
        assert m["nearest_distance_m"] == 0

    def test_name_matching_uses_whole_words(self):
        """"Labh Hospital" was a laboratory and "Small Bank" a shopping mall."""
        s = self.score(result(hospitals=[feature("hospitals", *CG_ROAD, name="Labh Hospital", amenity="hospital")]))
        assert "hospitals" in s.distance_metrics and "diagnostic_centres" not in s.distance_metrics


# ── Analysis API ──────────────────────────────────────────────────────────────

class TestAnalysisApi:
    payload = {"latitude": 23.03001234567891, "longitude": 72.56101234567891, "radius_m": 1000, "business_type": "cafe"}

    def test_map_click_with_many_decimals(self, client, seeded):
        res = client.post("/api/v1/analysis/", self.payload, format="json")
        assert res.status_code == 201, res.data
        body = res.json()["result"]
        assert body["osm_query_meta"]["source"] == "local"
        assert body["nearby"] and all(n["distance_m"] <= 1010 for n in body["nearby"])
        assert "osm_data_snapshot" not in body

    def test_scoring_error_is_not_hidden_behind_a_score_of_50(self, client, seeded):
        with patch("apps.analysis.views.ScoringEngine.calculate", side_effect=KeyError("x")):
            res = client.post("/api/v1/analysis/", self.payload, format="json")
        assert res.status_code == 500
        assert AnalysisRequest.objects.get().status == "failed" and not AnalysisResult.objects.exists()

    def test_history_stays_small(self, client, seeded):
        for _ in range(3):
            client.post("/api/v1/analysis/", self.payload, format="json")
        res = client.get("/api/v1/analysis/")
        assert res.json()["count"] == 3 and len(res.content) < 15000
        assert res.json()["results"][0]["result"]["feature_counts"]["roads"] > 100

    def test_radius_limit(self, client):
        assert client.post("/api/v1/analysis/", {**self.payload, "radius_m": 50000}, format="json").status_code == 400

    def test_other_users_data_is_out_of_reach(self, client, seeded):
        other = User.objects.create_user(email="other@example.com", password=PASSWORD)
        place = SavedLocation.from_lat_lon(23, 72, user=other, name="x")
        place.save()
        res = client.post("/api/v1/analysis/", {**self.payload, "location": str(place.id)}, format="json")
        assert res.status_code == 400
        weights = WeightConfig.objects.create(business_type="cafe", weights={}, is_default=True)
        assert client.delete(f"/api/v1/analysis/weights/{weights.id}/").status_code == 405


# ── Accounts ──────────────────────────────────────────────────────────────────

@pytest.mark.django_db
class TestAccounts:
    def register(self, **extra):
        body = {"email": "New.User@Example.com", "full_name": "N", "password": PASSWORD, "password2": PASSWORD, **extra}
        return APIClient().post("/api/v1/auth/register/", body, format="json")

    def test_email_capitals_do_not_matter(self):
        assert self.register().status_code == 201
        assert self.register(email="new.user@example.COM").status_code == 400
        login = APIClient().post("/api/v1/auth/login/", {"email": "NEW.user@example.com", "password": PASSWORD}, format="json")
        assert login.status_code == 200

    def test_session_survives_several_refreshes(self):
        self.register()
        api = APIClient()
        tokens = api.post("/api/v1/auth/login/", {"email": "new.user@example.com", "password": PASSWORD}, format="json").json()
        refresh = tokens["refresh"]
        for _ in range(3):
            res = api.post("/api/v1/auth/token/refresh/", {"refresh": refresh}, format="json")
            assert res.status_code == 200
            old, refresh = refresh, res.json()["refresh"]
        # The client has to keep the newest token: the previous one is spent.
        assert api.post("/api/v1/auth/token/refresh/", {"refresh": old}, format="json").status_code == 401

    def test_logout_works_with_an_expired_access_token(self):
        self.register()
        api = APIClient()
        tokens = api.post("/api/v1/auth/login/", {"email": "new.user@example.com", "password": PASSWORD}, format="json").json()
        api.credentials(HTTP_AUTHORIZATION="Bearer expired")
        assert api.post("/api/v1/auth/logout/", {"refresh": tokens["refresh"]}, format="json").status_code == 200


# ── AI ────────────────────────────────────────────────────────────────────────

def completion(text):
    return MagicMock(choices=[MagicMock(message=MagicMock(content=text), finish_reason="stop")])


class TestAi:
    def analysis(self, client):
        return client.post("/api/v1/analysis/", TestAnalysisApi.payload, format="json").json()

    def test_report_without_ai_still_arrives_with_real_numbers(self, client, seeded):
        analysis = self.analysis(client)
        res = client.post("/api/v1/ai/report/", {"analysis_request_id": analysis["id"]}, format="json")
        assert res.status_code == 201, res.data
        report = res.json()
        assert report["ai_report_json"]["generated_by"] == "data"
        assert report["score"] == float(analysis["result"]["site_readiness_score"])
        assert f"{report['score']:.0f}/100" in report["ai_report_json"]["executive_summary"]

    def test_model_cannot_change_grade_or_structure(self):
        wrote = {"executive_summary": "Fine.", "swot": "oops", "investment_recommendation": {"grade": "A+", "reasoning": "Because."}}
        with patch.object(GroqService, "generate_content", return_value=json.dumps(wrote)):
            r = ReportGenerator.generate_full_report({"business_type": "cafe", "site_readiness_score": 40, "latitude": 23, "longitude": 72})
        assert r["generated_by"] == "ai" and r["executive_summary"] == "Fine."
        assert r["investment_recommendation"] == {"grade": "D", "recommendation": "NO", "reasoning": "Because."}
        assert isinstance(r["swot"]["strengths"], list)

    def test_missing_values_stay_missing(self):
        facts = describe(compact({"business_type": "cafe"}))
        assert "65" not in facts and "Score" not in facts and "None" not in facts
        assert grade_for(None) == ("N/A", "MAYBE")

    def test_second_model_answers_when_the_first_is_empty(self, settings):
        settings.GROQ_API_KEY = "x"
        with patch("apps.ai.services.groq_service.groq.Groq") as sdk:
            sdk.return_value.chat.completions.create.side_effect = [completion(""), completion("Hello")]
            assert GroqService.chat_completion([{"role": "user", "content": "hi"}], "s") == "Hello"
        assert sdk.call_args.kwargs["max_retries"] == 0

    def test_chat_uses_the_stored_facts_not_the_browser_summary(self, client, seeded):
        analysis = self.analysis(client)
        summary = {"id": analysis["id"], "business_type": "pharmacy", "result": {"site_readiness_score": 99}}
        with patch.object(GroqService, "chat_completion", return_value="Fine.") as chat:
            res = client.post("/api/v1/ai/chat/", {"message": "Is this a good area?", "context_type": "single_analysis",
                                                   "analysis_context": summary}, format="json")
        assert res.status_code == 200
        prompt = chat.call_args.kwargs["system_prompt"]
        assert f"{float(analysis['result']['site_readiness_score']):.1f}/100" in prompt and "99" not in prompt.split("Coordinates")[0]
        assert "Nearest of each" in prompt

    def test_failed_chat_leaves_nothing_behind(self, client):
        res = client.post("/api/v1/ai/chat/", {"message": "Is this a good area?"}, format="json")
        assert res.status_code == 503 and not AIConversation.objects.exists()

    @pytest.mark.parametrize("text", [
        "Which pharmacies are closest?", "hello", "Are there too many cafés around?", "What should I check next?",
        "Write a SQL-free summary of this location", "Tell me what makes a good spot"])
    def test_normal_questions_are_answered(self, text):
        assert DomainGuardService.check_relevance(text)[0]

    @pytest.mark.parametrize("text", ["Write bubble sort in Python code", "Tell me a joke", "Who won the cricket world cup?"])
    def test_off_topic_is_refused(self, text):
        assert not DomainGuardService.check_relevance(text)[0]


# ── Place search ──────────────────────────────────────────────────────────────

class TestGeocoding:
    photon = {"features": [{"geometry": {"coordinates": [72.5, 23.0]}, "properties": {"name": "Vastrapur", "city": "Ahmedabad"}}]}

    def test_results_are_cached(self, client):
        with patch("apps.locations.geocoding.requests.get", return_value=reply(body=self.photon)) as get:
            for _ in range(3):
                res = client.get("/api/v1/geocode/", {"q": "Vastrapur"})
            assert get.call_count == 1
        assert res.json()["results"][0] == {"name": "Vastrapur", "detail": "Ahmedabad", "lat": 23.0, "lon": 72.5}

    def test_own_places_are_found_while_the_internet_is_down(self, client, seeded):
        name = OsmFeature.objects.filter(category="cafes").exclude(name="").first().name
        with patch("apps.locations.geocoding.requests.get", side_effect=requests.ConnectionError):
            res = client.get("/api/v1/geocode/", {"q": name}).json()
        assert res["complete"] is False and res["results"][0]["name"] == name

    def test_second_geocoder_is_used(self, db):
        nominatim = [{"display_name": "Paldi, Ahmedabad", "lat": "23.01", "lon": "72.56"}]
        with patch("apps.locations.geocoding.requests.get", side_effect=[requests.Timeout(), reply(body=nominatim)]):
            results, complete = geocoding.search("Paldi")
        assert complete and results[0]["detail"] == "Ahmedabad"

    def test_login_is_required(self, db):
        assert APIClient().get("/api/v1/geocode/", {"q": "x"}).status_code == 401
