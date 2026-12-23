"""
Views for the analysis app.

One request runs the whole pipeline: collect map features, score them, store the
result, return it. If the features cannot be collected the request is marked as
failed and answered with 503; a score is never made up.
"""

import logging

from django.db import transaction
from django.db.models.fields.json import KeyTransform
from django.utils import timezone
from rest_framework import permissions, status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from core.exceptions import OSMDataUnavailableException
from core.permissions import IsOwner
from core.throttles import AnalysisThrottle
from intelligence.geo import FeatureCollector
from intelligence.scoring import ScoringEngine, get_distance_service

from .models import AnalysisRequest, AnalysisResult, WeightConfig
from .serializers import (
    AnalysisListSerializer,
    AnalysisRequestSerializer,
    AnalysisResultSerializer,
    WeightConfigSerializer,
)

logger = logging.getLogger(__name__)

# Shown on the map. Roads and housing are far too many to be useful as markers.
NEARBY_PER_CATEGORY = 25
NOT_SHOWN = {"roads", "residential", "commercial"}


class AnalysisViewSet(viewsets.ModelViewSet):
    """List, create, retrieve and delete. A finished analysis cannot be changed."""

    permission_classes = (permissions.IsAuthenticated, IsOwner)
    http_method_names = ["get", "post", "delete", "head", "options"]

    def get_serializer_class(self):
        return AnalysisListSerializer if self.action == "list" else AnalysisRequestSerializer

    def get_throttles(self):
        extra = [AnalysisThrottle()] if self.action == "create" else []
        return super().get_throttles() + extra

    def get_queryset(self):
        """Always scoped to the current user."""
        queryset = AnalysisRequest.objects.filter(user=self.request.user).select_related("result")
        if self.action == "list":
            # The snapshots of old analyses are several MB each: leave them in the database.
            queryset = queryset.defer("result__osm_data_snapshot").annotate(
                feature_counts=KeyTransform("feature_counts", "result__osm_data_snapshot"))
            if self.request.query_params.get("status"):
                queryset = queryset.filter(status=self.request.query_params["status"])
        return queryset.order_by("-created_at")

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        analysis_request = serializer.save()
        try:
            self._run_analysis(analysis_request)
        except Exception:
            analysis_request.status = AnalysisRequest.Status.FAILED
            analysis_request.save(update_fields=["status"])
            raise
        return Response(self.get_serializer(analysis_request).data, status=status.HTTP_201_CREATED)

    def _run_analysis(self, analysis_request: AnalysisRequest) -> None:
        lat, lon = float(analysis_request.latitude), float(analysis_request.longitude)
        radius_m = analysis_request.radius_m

        found = FeatureCollector().collect(lat=lat, lon=lon, radius_m=radius_m)
        if not found.ok:
            logger.warning("Analysis %s failed, no map data: %s", analysis_request.id, found.error)
            raise OSMDataUnavailableException()

        snapshot = self._snapshot(found, lat, lon, radius_m)
        score, breakdown, raw_factors = self._score(
            feature_counts=snapshot["feature_counts"], business_type=analysis_request.business_type,
            lat=lat, lon=lon, radius_m=radius_m, feature_result=found)

        with transaction.atomic():
            AnalysisResult.objects.create(
                request=analysis_request,
                site_readiness_score=score,
                score_breakdown=breakdown,
                osm_data_snapshot=snapshot,
                ai_insights=self._insights(snapshot, raw_factors["_meta"]),
                recommendations=self._recommendations(raw_factors["_meta"]),
                raw_factors=raw_factors,
            )
            analysis_request.status = AnalysisRequest.Status.COMPLETED
            analysis_request.completed_at = timezone.now()
            analysis_request.save(update_fields=["status", "completed_at"])
        logger.info("Analysis %s: score %.1f from %d features (%s)", analysis_request.id, score,
                    found.total, found.source)

    @staticmethod
    def _score(feature_counts, business_type, lat, lon, radius_m, feature_result):
        """Return (overall score, score per factor, details)."""
        result = ScoringEngine().calculate(
            feature_counts=feature_counts, business_type=business_type,
            lat=lat, lon=lon, radius_m=radius_m, feature_result=feature_result)
        return result.overall, result.to_score_breakdown(), result.to_raw_factors()

    @staticmethod
    def _snapshot(found, lat, lon, radius_m) -> dict:
        """What we keep of the map data: counts, some names and the closest places."""
        measure = get_distance_service().distance
        nearby = []
        for category, features in found.features.items():
            if category in NOT_SHOWN:
                continue
            located = sorted(
                ((measure(lat, lon, f.lat, f.lon), f) for f in features if f.lat is not None and f.lon is not None),
                key=lambda pair: pair[0])
            nearby += [{"category": category, "name": f.name or "", "lat": f.lat, "lon": f.lon, "distance_m": round(d)}
                       for d, f in located[:NEARBY_PER_CATEGORY]]
        return {
            "feature_counts": {cat: len(feats) for cat, feats in found.features.items()},
            "feature_details": {cat: [f.name for f in feats if f.name][:5] for cat, feats in found.features.items()},
            "nearby": nearby,
            "total_features": found.total,
            "source": found.source,
            "coverage": found.coverage,
            "query_time_ms": round(found.query_time_ms, 1),
            "radius_m": radius_m,
            "osm_error": None,
        }

    # ── Texts ─────────────────────────────────────────────────────────────────

    @staticmethod
    def _insights(snapshot: dict, meta: dict) -> list:
        source = {
            "local": "our stored OpenStreetMap copy",
            "stale-cache": "an earlier OpenStreetMap download, because the live service is down",
        }.get(snapshot["source"], "live OpenStreetMap data")
        insights = [{
            "type": "info",
            "title": "Data used",
            "description": f"{snapshot['total_features']} mapped features from {source}.",
            "priority": 1,
        }]
        if snapshot["coverage"] < 1:
            insights.append({
                "type": "warning",
                "title": "Part of the area has no data",
                "description": f"Only {snapshot['coverage']:.0%} of the search area is covered, so counts are too low.",
                "priority": 1,
            })
        competition = meta["competition_metrics"]
        if competition["competitor_count"] == 0:
            insights.append({
                "type": "warning",
                "title": "No competitors on the map",
                "description": f"OpenStreetMap lists no {competition['competitor_label']} here. Many small shops are "
                               "missing from it, so check the streets around the site yourself.",
                "priority": 2,
            })
        for text in meta["top_positive"][:2]:
            insights.append({"type": "info", "title": text.split(" (+")[0], "description": "A strength of this site.", "priority": 3})
        return insights

    @staticmethod
    def _recommendations(meta: dict) -> list:
        items = [{"action": "Count competitors on foot within 500 m", "impact": "high",
                  "rationale": "The map does not show every shop."}]
        items += [{"action": f"Check on site: {risk.split(' (-')[0]}", "impact": "medium",
                   "rationale": "It lowers the score of this location."}
                  for risk in meta["top_negative"] if not risk.startswith("No major risks")]
        return items[:4]

    @action(detail=True, methods=["get"], url_path="result")
    def result(self, request, pk=None):
        """GET /analysis/{id}/result/ — only the result object."""
        analysis_request = self.get_object()
        if not hasattr(analysis_request, "result"):
            return Response({"message": "Analysis result not yet available."}, status=status.HTTP_202_ACCEPTED)
        return Response(AnalysisResultSerializer(analysis_request.result).data)


class WeightConfigViewSet(viewsets.ReadOnlyModelViewSet):
    """
    Weight profiles, read-only: they used to be editable by every user, including
    the shared defaults.
    """

    serializer_class = WeightConfigSerializer
    permission_classes = (permissions.IsAuthenticated,)

    def get_queryset(self):
        return (WeightConfig.objects.filter(is_default=True)
                | WeightConfig.objects.filter(created_by=self.request.user)).order_by("business_type")
