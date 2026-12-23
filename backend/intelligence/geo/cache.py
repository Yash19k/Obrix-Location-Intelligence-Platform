"""
intelligence/geo/cache.py

Cache for live Overpass results, on top of Django's cache framework.

- Keys use coordinates rounded to 4 decimals (about 11 m).
- A result counts as fresh for 7 days: shops and roads do not change hourly, and
  every avoided call is one that cannot fail.
- It is kept for 180 days so an outage can fall back to it (``get_stale``).
"""

from __future__ import annotations

import logging
import time
from typing import Any, Optional

from .types import (
    ALL_CATEGORIES,
    GeoFeature,
    FeatureResult,
    empty_features,
)

logger = logging.getLogger(__name__)

# ── Settings ──────────────────────────────────────────────────────────────────

CACHE_TTL_SECONDS = 7 * 24 * 3600     # fresh
STALE_TTL_SECONDS = 180 * 24 * 3600   # kept as an outage fallback
CACHE_KEY_PREFIX  = "obrix_geo_v2"   # bump version to invalidate all keys

# Lat/lon precision for cache-key bucketing (4dp ≈ 11 m)
_LAT_LON_PRECISION = 4


# ── Serialisation helpers ─────────────────────────────────────────────────────

def _result_to_cache(result: FeatureResult) -> dict[str, Any]:
    """Convert a FeatureResult to a JSON-safe dict for storage."""
    return {
        "latitude":      result.latitude,
        "longitude":     result.longitude,
        "radius_m":      result.radius_m,
        "source":        result.source,
        "query_time_ms": result.query_time_ms,
        "error":         result.error,
        "features": {
            cat: [f.to_dict() for f in feats]
            for cat, feats in result.features.items()
        },
    }


def _result_from_cache(data: dict[str, Any]) -> FeatureResult:
    """Rebuild a FeatureResult from a cached dict."""
    features: dict[str, list[GeoFeature]] = empty_features()
    for cat, feat_list in data.get("features", {}).items():
        if cat not in features:
            continue
        for fd in feat_list:
            features[cat].append(GeoFeature(
                osm_id   = fd["osm_id"],
                osm_type = fd["osm_type"],
                category = fd["category"],
                name     = fd.get("name"),
                lat      = fd.get("lat"),
                lon      = fd.get("lon"),
                tags     = fd.get("tags", {}),
            ))

    return FeatureResult(
        latitude      = data["latitude"],
        longitude     = data["longitude"],
        radius_m      = data["radius_m"],
        features      = features,
        source        = "cache",
        query_time_ms = 0.0,
        error         = data.get("error"),
    )


# ── FeatureCache ──────────────────────────────────────────────────────────────

class FeatureCache:
    """
    Thin cache layer over Django's cache framework.

    Usage
    -----
    cache = FeatureCache()
    result = cache.get(lat, lon, radius_m)   # None on miss
    cache.set(result)                         # store for TTL
    """

    @staticmethod
    def _make_key(lat: float, lon: float, radius_m: int) -> str:
        lat_r = round(lat, _LAT_LON_PRECISION)
        lon_r = round(lon, _LAT_LON_PRECISION)
        return f"{CACHE_KEY_PREFIX}:{lat_r}:{lon_r}:{radius_m}"

    def get_stale(self, lat: float, lon: float, radius_m: int) -> Optional[FeatureResult]:
        """Return a cached result of any age, for when the live source is down."""
        return self.get(lat, lon, radius_m, allow_stale=True)

    def get(self, lat: float, lon: float, radius_m: int, allow_stale: bool = False) -> Optional[FeatureResult]:
        """
        Return a cached FeatureResult or None on cache miss.
        Failures (cache backend down) are caught and treated as a miss.
        """
        try:
            from django.core.cache import cache as django_cache
            key  = self._make_key(lat, lon, radius_m)
            data = django_cache.get(key)
            if data is None:
                return None
            if not allow_stale and time.time() - data.get("stored_at", 0) > CACHE_TTL_SECONDS:
                return None
            result = _result_from_cache(data)
            if allow_stale:
                result.source = "stale-cache"
            logger.debug("Cache HIT  key=%s  total=%d", key, result.total)
            return result
        except Exception as exc:
            logger.warning("Cache get failed (%s) — treating as miss.", exc)
            return None

    def set(self, result: FeatureResult) -> None:
        """
        Store a FeatureResult.
        Failures (cache backend down) are silently ignored.
        """
        try:
            from django.core.cache import cache as django_cache
            key  = self._make_key(result.latitude, result.longitude, result.radius_m)
            data = {**_result_to_cache(result), "stored_at": time.time()}
            django_cache.set(key, data, timeout=STALE_TTL_SECONDS)
            logger.debug("Cache SET  key=%s  total=%d  ttl=%ds",
                         key, result.total, CACHE_TTL_SECONDS)
        except Exception as exc:
            logger.warning("Cache set failed (%s) — result not cached.", exc)

    def delete(self, lat: float, lon: float, radius_m: int) -> None:
        """Explicitly evict a cache entry (useful in tests)."""
        try:
            from django.core.cache import cache as django_cache
            django_cache.delete(self._make_key(lat, lon, radius_m))
        except Exception:
            pass
