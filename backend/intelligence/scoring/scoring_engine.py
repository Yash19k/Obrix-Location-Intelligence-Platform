"""
intelligence/scoring/scoring_engine.py

Rule-based site scoring.

Every number comes from mapped OpenStreetMap features; nothing is invented when
data is missing. Counts are turned into densities per km² first, so a 500 m and a
2 km analysis of the same place are comparable. The reference densities below are
roughly the 90th percentile of business locations in Ahmedabad: a score of 100
means "among the densest parts of the city", not "at least a few roads nearby".
"""

import logging
import math
import re
from typing import Any, Dict, List, Tuple

from .business_profiles import BUSINESS_PROFILES
from .normalization import log_normalize
from .recommendation_engine import RecommendationEngine
from .services.distance import get_distance_service
from .services.roads import RoadService
from .types import FactorScore, ScoreResult

logger = logging.getLogger(__name__)

# Reference densities (features per km²) that earn a full index of 100.
STREETS_PER_KM2 = 200
HOMES_PER_KM2 = 240
ACTIVITY_PER_KM2 = 60
OFFICES_PER_KM2 = 50
PARKS_PER_KM2 = 6

# Closeness to the nearest major road, in metres → index.
MAJOR_ROAD_BANDS = {0: 100, 150: 90, 400: 65, 1000: 30, 2000: 10}

# Penalty for the 1st, 2nd, … closest competitor; 1 point for each one after that.
COMPETITOR_PENALTIES = (5.0, 5.0, 8.0, 6.0, 6.0)
MAX_COMPETITION_PENALTY = 40.0

LABELS = {
    "accessibility": "Accessibility",
    "competition": "Competition",
    "population": "Population & Catchment",
    "commercial": "Commercial",
    "environment": "Green Space",
}

# profile key → (sub-feature list, wording)
NEARBY = {
    "bus_stops": ("bus_stops", "Bus stop"),
    "metro": ("metro", "Rail or metro station"),
    "apartments": ("residential", "Housing"),
    "hospitals": ("hospitals", "Hospital"),
    "clinics": ("clinics", "Clinic"),
    "diagnostic_centres": ("diagnostic_centres", "Diagnostic centre"),
    "schools": ("schools", "School"),
    "colleges": ("colleges", "College"),
    "coaching_centres": ("coaching_centres", "Coaching centre"),
    "malls": ("malls", "Commercial complex"),
    "restaurants": ("restaurants", "Restaurant"),
    "banks": ("banks", "Bank or ATM"),
    "parks": ("parks", "Park"),
}

# profile key → (measured index, multiplier to the mapping's unit, strength, risk)
AREA = {
    "street_network": ("streets", 1, "Dense street network", "Sparse street network"),
    "road_access": ("road_access", 1, "Major road close by", "Far from a major road"),
    "residential_density": ("homes", 1, "Many homes mapped nearby", "Few homes mapped nearby"),
    "population_density": ("streets", 200, "Dense residential streets", "Thinly built-up area"),
    "residential_area": ("homes", 1, "Residential area nearby", "Few homes mapped nearby"),
    "student_population": ("students", 1, "Many schools and colleges", "Few schools or colleges"),
    "foot_traffic": ("activity", 1, "Busy commercial surroundings", "Quiet commercial surroundings"),
    "office_density": ("offices", 1, "Many offices nearby", "Few offices nearby"),
}

COMPETITORS = {
    "pharmacy": (("pharmacies",), "pharmacy", "pharmacies"),
    "stationery": (("stationery_shops",), "stationery shop", "stationery shops"),
    "cafe": (("cafes",), "cafe", "cafes"),
    "grocery": (("grocery_stores", "supermarkets", "convenience_stores"), "grocery shop", "grocery shops"),
}

_CLINIC = re.compile(r"\b(clinic|doctors?|nursing home|dispensary)\b")
_LAB = re.compile(r"\b(labs?|laborator\w+|diagnostics?|pathology|imaging)\b")
_COLLEGE = re.compile(r"\b(college|university|institute of)\b")
_COACHING = re.compile(r"\b(coaching|academy|classes|tuition|tutorials?)\b")


def normalize_final_score(raw_score: float) -> float:
    """Spread raw 0-100 scores so that the top range stays hard to reach."""
    return round(_interpolate(raw_score, {0: 0, 30: 40, 50: 55, 70: 68, 80: 75, 90: 85, 96: 90, 100: 95}), 4)


def _interpolate(value: float, mapping: Dict[float, float]) -> float:
    """Piecewise-linear lookup, clamped at both ends."""
    points = sorted(mapping.items())
    if value <= points[0][0]:
        return float(points[0][1])
    for (x1, y1), (x2, y2) in zip(points, points[1:]):
        if value <= x2:
            return y1 + (y2 - y1) * (value - x1) / (x2 - x1)
    return float(points[-1][1])


def _distance_text(metres: float) -> str:
    return f"{metres:.0f}m" if metres < 1000 else f"{metres / 1000:.1f}km".replace(".0km", "km")


class RuleBasedScoringEngine:
    """Scores one location for one business type."""

    def calculate(
        self,
        feature_counts: Dict[str, int],
        business_type: str = "pharmacy",
        lat: float = 0.0,
        lon: float = 0.0,
        radius_m: int = 1000,
        feature_result: Any = None,
    ) -> ScoreResult:
        """
        ``feature_result`` carries the located features. Without it the counts are
        used and every feature is assumed to be half a radius away.
        """
        biz_key = business_type.lower()
        if biz_key not in BUSINESS_PROFILES:
            biz_key = "pharmacy"
        profile = BUSINESS_PROFILES[biz_key]
        weights = profile["category_weights"]

        sub, counts = self._sort_features(feature_result, feature_counts, lat, lon, radius_m)
        area_km2 = math.pi * (radius_m / 1000) ** 2
        roads = self._roads(feature_result, lat, lon, radius_m)
        index = self._indices(sub, counts, roads, area_km2)

        strengths: List[Tuple[str, float, str]] = []
        risks: List[Tuple[str, float, str]] = []
        scores: Dict[str, float] = {}

        for category in ("accessibility", "population", "commercial"):
            total = 0.0
            for key, cfg in profile["positive_factors"].items():
                if cfg["category"] != category:
                    continue
                full = cfg["weight"] * 100
                if key in AREA:
                    points = self._area_points(key, cfg, index, full, category, strengths, risks)
                else:
                    points = self._nearby_points(key, cfg, sub, full, radius_m, category, strengths, risks)
                total += points
            scores[category] = round(max(0.0, min(100.0, total)), 1)

        scores["competition"], competition = self._competition(biz_key, sub, area_km2, radius_m, strengths, risks)

        raw = sum(scores[cat] * weight for cat, weight in weights.items())
        overall = round(normalize_final_score(max(0.0, min(100.0, raw))), 1)
        scores["environment"] = round(index["parks"], 1)  # shown, but not part of the total

        strengths.sort(key=lambda item: item[1], reverse=True)
        risks.sort(key=lambda item: item[1])
        top_positive = [s[0] for s in strengths[:3]] or ["No clear strengths in the mapped data"]
        top_negative = [r[0] for r in risks[:3]] or ["No major risks in the mapped data"]

        factors = {}
        for cat, score in scores.items():
            if cat == "environment":
                n = len(sub["parks"])
                text = f"{n} park{'' if n == 1 else 's'} or green space{'' if n == 1 else 's'} mapped within {_distance_text(radius_m)}. Not part of the overall score."
            else:
                parts = []
                good = [s[0] for s in strengths if s[2] == cat][:2]
                bad = [r[0] for r in risks if r[2] == cat][:2]
                if good:
                    parts.append("Strengths: " + ", ".join(good))
                if bad:
                    parts.append("Risks: " + ", ".join(bad))
                text = " | ".join(parts) or "Nothing notable in the mapped data."
            factors[cat] = FactorScore(key=cat, label=LABELS[cat], score=score, explanation=text)

        return ScoreResult(
            overall=overall,
            factors=factors,
            weights_used=weights,
            business_type=biz_key,
            distance_metrics=self._distance_metrics(sub) if feature_result else {},
            density_metrics={k: round(v / area_km2, 2) for k, v in counts.items()},
            road_hierarchy=roads,
            competition_metrics=competition,
            normalization_metadata={"method": "area-normalised-rules", "radius_m": radius_m,
                                    "raw_score": round(raw, 1),
                                    "indices": {k: round(v, 1) for k, v in index.items()}},
            top_positive=top_positive,
            top_negative=top_negative,
            recommendation=RecommendationEngine.generate(
                biz_key, overall, [s[0] for s in strengths], [r[0] for r in risks]),
        )

    # ── Measuring ─────────────────────────────────────────────────────────────

    @staticmethod
    def _sort_features(result, feature_counts, lat, lon, radius_m):
        """Split the map categories into the finer lists that the profiles use."""
        sub: Dict[str, List[Dict[str, Any]]] = {k: [] for k in (
            "hospitals", "clinics", "diagnostic_centres", "schools", "colleges",
            "coaching_centres", "restaurants", "cafes", "banks", "malls", "offices",
            "bus_stops", "metro", "parks", "residential", "pharmacies", "stationery_shops",
            "grocery_stores", "supermarkets", "convenience_stores")}

        if result is None:
            counts = {k: int(v or 0) for k, v in feature_counts.items()}
            for cat, n in counts.items():
                target = "malls" if cat == "commercial" else cat
                if target in sub:
                    sub[target] = [{"name": None, "distance": radius_m / 2, "feature": None}] * n
            return sub, counts

        measure = get_distance_service().distance
        counts = {cat: len(feats) for cat, feats in result.features.items()}
        for cat, feats in result.features.items():
            if cat == "roads":
                continue
            for f in feats:
                if f.lat is None or f.lon is None:
                    continue
                tags = f.tags or {}
                name = (f.name or "").lower()
                amenity = tags.get("amenity", "")
                target = cat
                if cat == "hospitals":
                    if _LAB.search(name) or tags.get("healthcare") == "laboratory":
                        target = "diagnostic_centres"
                    elif amenity in ("clinic", "doctors", "nursing_home") or _CLINIC.search(name):
                        target = "clinics"
                elif cat == "schools":
                    if amenity in ("college", "university") or tags.get("building") in ("college", "university") \
                            or _COLLEGE.search(name):
                        target = "colleges"
                    elif amenity in ("language_school", "prep_school") or _COACHING.search(name):
                        target = "coaching_centres"
                elif cat == "bus_stops":
                    if tags.get("railway") or tags.get("subway") == "yes" or tags.get("train") == "yes" \
                            or tags.get("station") == "subway":
                        target = "metro"
                elif cat == "commercial":
                    target = "malls"
                if target in sub:
                    sub[target].append({"name": f.name, "distance": measure(lat, lon, f.lat, f.lon), "feature": f})
        for items in sub.values():
            items.sort(key=lambda x: x["distance"])
        return sub, counts

    @staticmethod
    def _roads(result, lat, lon, radius_m) -> Dict[str, Any]:
        if result is None:
            return {}
        roads = RoadService.analyse(result.features.get("roads", []), lat, lon, radius_m)
        nearest = roads["nearest_major_m"]
        return {**roads, "access": 0.0 if nearest is None else _interpolate(nearest, MAJOR_ROAD_BANDS)}

    @staticmethod
    def _indices(sub, counts, roads, area_km2) -> Dict[str, float]:
        """Measured 0-100 indices for the whole search area."""
        def density(n):
            return n / area_km2

        streets = min(100.0, density(counts.get("roads", 0)) / STREETS_PER_KM2 * 100)
        access = roads.pop("access", streets)
        road_access = 0.7 * access + 0.3 * streets
        if roads:
            roads["quality_score"] = round(road_access, 1)
            roads["road_quality_label"] = (
                "Excellent" if road_access >= 80 else "Good" if road_access >= 60
                else "Fair" if road_access >= 40 else "Poor")

        def institutions(key):
            # A campus is mapped as many buildings: count a name once, and skip
            # unnamed buildings that are not tagged as an institution themselves.
            names, unnamed = set(), 0
            for item in sub[key]:
                f = item["feature"]
                if item["name"]:
                    names.add(item["name"].strip().lower())
                elif f is None or (f.tags or {}).get("amenity"):
                    unnamed += 1
            return len(names) + unnamed

        active = sum(len(sub[k]) for k in ("restaurants", "cafes", "banks", "offices", "malls", "bus_stops",
                                           "metro", "supermarkets", "grocery_stores", "convenience_stores"))
        # Relative to a 1 km circle; capped so that one school at 250 m is not a campus district.
        to_1km = min(2.0, math.pi / area_km2)
        return {
            "streets": streets,
            "road_access": road_access,
            "homes": log_normalize(density(len(sub["residential"])), HOMES_PER_KM2),
            "activity": log_normalize(density(active), ACTIVITY_PER_KM2),
            "offices": log_normalize(density(sum(len(sub[k]) for k in ("offices", "malls", "banks"))), OFFICES_PER_KM2),
            "students": min(100.0, (institutions("schools") * 12 + institutions("colleges") * 20) * to_1km),
            "parks": log_normalize(density(len(sub["parks"])), PARKS_PER_KM2),
        }

    @staticmethod
    def _distance_metrics(sub) -> Dict[str, Any]:
        return {
            key: {"nearest_distance": round(items[0]["distance"], 1),
                  "avg_distance": round(sum(i["distance"] for i in items) / len(items), 1),
                  "nearest_name": items[0]["name"]}
            for key, items in sub.items() if items
        }

    # ── Scoring ───────────────────────────────────────────────────────────────

    @staticmethod
    def _area_points(key, cfg, index, full, category, strengths, risks) -> float:
        measure, unit, good, bad = AREA[key]
        mapping = {0: 0, **cfg["score_mapping"]}
        points = _interpolate(index[measure] * unit, mapping) / max(mapping.values()) * full
        if points >= full * 0.6:
            strengths.append((f"{good} (+{points:.1f})", points, category))
        elif points < full * 0.35:
            risks.append((bad, points - full, category))
        return points

    @staticmethod
    def _nearby_points(key, cfg, sub, full, radius_m, category, strengths, risks) -> float:
        """Closest three features count, with weights 1, 0.35 and 0.15."""
        source, label = NEARBY[key]
        bands = sorted(cfg["bands"].items())
        items = sub[source]
        values = sorted((next((v for limit, v in bands if i["distance"] <= limit), 0) for i in items), reverse=True)
        raw = sum(v * m for v, m in zip(values, (1.0, 0.35, 0.15)))
        points = raw / (max(cfg["bands"].values()) * 1.5) * full
        if points >= full * 0.25:
            strengths.append((f"{label} within {_distance_text(items[0]['distance'])} (+{points:.1f})", points, category))
        elif full >= 20:
            # Beyond the searched radius we cannot say that there is none.
            reach = min(bands[-1][0], radius_m)
            text = (f"Nearest {label.lower()} is {_distance_text(items[0]['distance'])} away" if points
                    else f"No {label.lower()} mapped within {_distance_text(reach)}")
            risks.append((text, (points - full) / 2, category))
        return points

    @staticmethod
    def _competition(biz_key, sub, area_km2, radius_m, strengths, risks) -> Tuple[float, Dict[str, Any]]:
        sources, singular, plural = COMPETITORS[biz_key]
        rivals = sorted((i for s in sources for i in sub[s]), key=lambda x: x["distance"])

        penalty = 0.0
        for n, rival in enumerate(rivals):
            base = COMPETITOR_PENALTIES[n] if n < len(COMPETITOR_PENALTIES) else 1.0
            d = rival["distance"]
            penalty += base * (1.0 if d <= 200 else 0.6 if d <= 500 else 0.3 if d <= 1000 else 0.0)
        penalty = min(MAX_COMPETITION_PENALTY, penalty)
        # Scaled so that the maximum penalty means a score of 0, like the other factors.
        score = round(100 - penalty / MAX_COMPETITION_PENALTY * 100, 1)

        n = len(rivals)
        if penalty:
            risks.append((f"{n} {singular if n == 1 else plural} nearby (-{penalty:.1f})", -penalty, "competition"))
        else:
            strengths.append((f"No {singular} mapped within {_distance_text(min(1000, radius_m))}", 10.0, "competition"))

        breakdown: Dict[str, int] = {}
        listed = []
        for rival in rivals:
            f = rival["feature"]
            if f is None:
                continue
            tags = f.tags or {}
            tag = next((f"{k}={tags[k]}" for k in ("amenity", "shop", "healthcare") if tags.get(k)), f.category)
            breakdown[tag] = breakdown.get(tag, 0) + 1
            listed.append({"name": f.name or f"Unnamed {singular}", "distance_m": round(rival["distance"], 1),
                           "lat": f.lat, "lon": f.lon, "tag": tag, "category": f.category})
        distances = [r["distance"] for r in rivals]
        return score, {
            "competitor_count": n,
            "competitor_label": plural,
            "competitor_breakdown": breakdown,
            "has_direct_competitors": n > 0,
            "competition_level": "Low" if score >= 75 else "Medium" if score >= 45 else "High",
            "competition_density": round(n / area_km2, 2),
            "nearest_distance_m": round(distances[0], 1) if n else None,
            "avg_distance_m": round(sum(distances) / n, 1) if n else None,
            "competitors": listed[:15],
        }
