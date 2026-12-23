"""
Place search for the map.

The browser used to call Nominatim directly on every keystroke, which breaks its
usage policy and gets blocked. Searches now go through here: Photon, or Nominatim if
that fails, followed by our own named places, with results cached for a month.
"""

import hashlib
import logging

import requests
from django.core.cache import cache
from django.db.models import Case, IntegerField, Value, When

logger = logging.getLogger(__name__)

HEADERS = {"User-Agent": "Obrix/1.0"}
CACHE_SECONDS = 30 * 24 * 3600
DEFAULT_CENTRE = (23.0225, 72.5714)
LIMIT = 7


def search(query: str, lat: float | None = None, lon: float | None = None) -> tuple[list[dict], bool]:
    """Return (results, complete); complete is False when no online source answered."""
    query = " ".join(query.split())[:120]
    if len(query) < 2:
        return [], True
    centre = (DEFAULT_CENTRE if lat is None or lon is None else (round(lat, 1), round(lon, 1)))
    key = "geocode:1:" + hashlib.sha256(f"{query.lower()}|{centre}".encode()).hexdigest()

    results = cache.get(key)
    if results is not None:
        return results, True

    online = None
    for source in (_photon, _nominatim):
        try:
            online = source(query, centre)
        except (requests.RequestException, ValueError, KeyError, TypeError) as exc:
            logger.warning("Geocoder %s failed: %s", source.__name__, type(exc).__name__)
            continue
        if online:
            break

    merged, seen = [], set()
    for item in (online or []) + _local(query):
        spot = (round(item["lat"], 3), round(item["lon"], 3), item["name"].lower())
        if spot not in seen:
            seen.add(spot)
            merged.append(item)
    merged = merged[:LIMIT]
    if online is not None:
        cache.set(key, merged, CACHE_SECONDS if merged else 3600)
    return merged, online is not None


def _local(query: str) -> list[dict]:
    from apps.analysis.models import OsmFeature

    rows = (
        OsmFeature.objects.filter(name__icontains=query)
        .exclude(category="roads")
        .annotate(rank=Case(
            When(name__iexact=query, then=Value(0)),
            When(name__istartswith=query, then=Value(1)),
            default=Value(2), output_field=IntegerField()))
        .order_by("rank", "name")[:3]
    )
    return [{"name": r.name, "detail": r.category.replace("_", " ").capitalize(), "lat": r.lat, "lon": r.lon}
            for r in rows]


def _photon(query: str, centre) -> list[dict]:
    response = requests.get(
        "https://photon.komoot.io/api/", headers=HEADERS, timeout=5,
        params={"q": query, "limit": LIMIT, "lang": "en", "lat": centre[0], "lon": centre[1]})
    response.raise_for_status()
    found = []
    for feature in response.json()["features"]:
        p = feature["properties"]
        lon, lat = feature["geometry"]["coordinates"][:2]
        name = p.get("name") or " ".join(filter(None, [p.get("housenumber"), p.get("street")]))
        if name:
            parts = dict.fromkeys(filter(None, (p.get(k) for k in ("street", "district", "city", "state", "country"))))
            found.append({"name": name, "detail": ", ".join(x for x in parts if x != name), "lat": lat, "lon": lon})
    return found


def _nominatim(query: str, centre) -> list[dict]:
    lat, lon = centre
    response = requests.get(
        "https://nominatim.openstreetmap.org/search", headers=HEADERS, timeout=5,
        params={"q": query, "format": "jsonv2", "limit": LIMIT, "accept-language": "en",
                "viewbox": f"{lon - 1},{lat + 1},{lon + 1},{lat - 1}"})
    response.raise_for_status()
    found = []
    for item in response.json():
        name, _, detail = item["display_name"].partition(", ")
        found.append({"name": name, "detail": detail, "lat": float(item["lat"]), "lon": float(item["lon"])})
    return found
