"""
intelligence/geo/feature_collector.py

Public interface for the geospatial service layer.

This is the ONLY class that callers (analysis views, scoring engine,
management commands) should import.  Overpass and cache are implementation
details that live behind this façade.

Swapping to a PostGIS backend later means:
  1. Creating a PostGISClient with the same .fetch() signature as OverpassClient.
  2. Passing it as the `backend` argument to FeatureCollector().
  Nothing else changes.

Usage
-----
from intelligence.geo import FeatureCollector

collector = FeatureCollector()
result = collector.collect(lat=28.6139, lon=77.2090, radius_m=1000)

if result.ok:
    roads      = result.features["roads"]       # list[GeoFeature]
    hospitals  = result.features["hospitals"]
    ...
    print(result.total)                         # total features found
else:
    print(result.error)
"""

from __future__ import annotations

import logging
from typing import Optional

from .cache import FeatureCache
from .local_store import FULL_COVERAGE, LocalFeatureStore
from .overpass import OverpassClient
from .types import FeatureResult

logger = logging.getLogger(__name__)


_DEFAULT_CACHE = object()


class FeatureCollector:
    """
    Facade for feature retrieval. Order of preference:

      1. Our own PostGIS data, when it covers the whole search circle.
      2. A fresh cached result.
      3. A live Overpass query.
      4. If Overpass is down: an expired cached result, then partial local data.

    ``backend``, ``cache`` and ``local`` can be replaced in tests; passing a
    ``backend`` turns the local store off unless ``local`` is given too.
    """

    def __init__(self, backend=None, cache=_DEFAULT_CACHE, local=_DEFAULT_CACHE) -> None:
        if local is _DEFAULT_CACHE:
            local = LocalFeatureStore() if backend is None else None
        self._local = local
        self._backend = backend if backend is not None else OverpassClient()
        self._cache = FeatureCache() if cache is _DEFAULT_CACHE else cache

    # ── Public interface ──────────────────────────────────────────────────────

    def collect(self, lat: float, lon: float, radius_m: int = 1000) -> FeatureResult:
        """
        Features within radius_m metres of (lat, lon).

        Raises ValueError for invalid input; every other failure is reported in
        ``result.error``.
        """
        self._backend._validate(lat, lon, radius_m)

        partial = None
        if self._local:
            try:
                partial = self._local.fetch(lat, lon, radius_m)
            except Exception:
                logger.exception("Local map data could not be read; using the live source")
        if partial is not None and partial.coverage >= FULL_COVERAGE:
            return partial

        if self._cache:
            cached = self._cache.get(lat, lon, radius_m)
            if cached is not None:
                return cached

        result = self._backend.fetch(lat=lat, lon=lon, radius_m=radius_m)
        if result.ok:
            if self._cache:
                self._cache.set(result)
            return result

        fallback = None
        if self._cache and hasattr(self._cache, "get_stale"):
            fallback = self._cache.get_stale(lat, lon, radius_m)
        fallback = fallback or partial
        if fallback is not None:
            logger.warning("Overpass failed (%s); using %s data instead", result.error, fallback.source)
            return fallback
        return result

    def collect_summary(
        self,
        lat: float,
        lon: float,
        radius_m: int = 1000,
    ) -> dict:
        """
        Convenience method — returns a plain dict with category counts.

        Useful for quick logging, admin views, or the scoring engine's
        pre-flight check.

        Returns
        -------
        {
            "ok": True,
            "source": "overpass",
            "query_time_ms": 342.0,
            "counts": {
                "roads": 12,
                "hospitals": 2,
                ...
            },
            "total": 47,
            "error": None,
        }
        """
        result = self.collect(lat, lon, radius_m)
        return {
            "ok":            result.ok,
            "source":        result.source,
            "query_time_ms": round(result.query_time_ms, 1),
            "counts":        {cat: len(feats) for cat, feats in result.features.items()},
            "total":         result.total,
            "error":         result.error,
        }
