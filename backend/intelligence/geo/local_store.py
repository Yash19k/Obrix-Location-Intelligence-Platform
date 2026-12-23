"""
intelligence/geo/local_store.py

Reads map features from our own PostGIS table instead of a public API.

Inside an imported area (see OsmCoverage) an analysis needs no external service,
so it is fast and cannot fail because Overpass is busy.
"""

from __future__ import annotations

import logging
import math
import time
from typing import Optional

from .types import FeatureResult, GeoFeature, empty_features

logger = logging.getLogger(__name__)

# Below this share of the search circle, prefer a live query over partial data.
FULL_COVERAGE = 0.98


class LocalFeatureStore:
    """Feature backend over the analysis_osmfeature table."""

    def coverage(self, lat: float, lon: float, radius_m: int) -> float:
        """Share (0-1) of the search circle that lies inside imported areas."""
        from apps.analysis.models import OsmCoverage

        # Sample the circle: exact polygon maths is not worth it for boxes.
        areas = list(OsmCoverage.objects.values_list("south", "west", "north", "east"))
        if not areas:
            return 0.0

        points = [(lat, lon)]
        for ring in (0.35, 0.6, 0.8, 1.0):
            for step in range(24):
                angle = math.radians(step * 15)
                dy = ring * radius_m * math.cos(angle) / 111_320
                dx = ring * radius_m * math.sin(angle) / (111_320 * max(0.01, math.cos(math.radians(lat))))
                points.append((lat + dy, lon + dx))

        def covered(p):
            return any(s <= p[0] <= n and w <= p[1] <= e for s, w, n, e in areas)

        if not covered(points[0]):
            return 0.0
        return sum(map(covered, points)) / len(points)

    def fetch(self, lat: float, lon: float, radius_m: int) -> Optional[FeatureResult]:
        """Return features, or None if the point is outside every imported area."""
        from django.contrib.gis.geos import Point
        from django.contrib.gis.measure import D

        from apps.analysis.models import OsmFeature

        share = self.coverage(lat, lon, radius_m)
        if share == 0:
            return None

        started = time.perf_counter()
        features = empty_features()
        rows = OsmFeature.objects.filter(
            point__dwithin=(Point(lon, lat, srid=4326), D(m=radius_m))
        ).values_list("osm_id", "category", "name", "lat", "lon", "tags")

        for osm_id, category, name, f_lat, f_lon, tags in rows.iterator(chunk_size=2000):
            if category in features:
                features[category].append(GeoFeature(
                    osm_id=osm_id, osm_type=osm_id.split("/")[0], category=category,
                    name=name or None, lat=f_lat, lon=f_lon, tags=tags,
                ))

        return FeatureResult(
            latitude=lat, longitude=lon, radius_m=radius_m, features=features,
            source="local", query_time_ms=(time.perf_counter() - started) * 1000,
            coverage=round(share, 3),
        )
