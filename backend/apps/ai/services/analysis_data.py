"""
One compact, predictable shape for "an analysis" as used by reports and chat.

Reports, chat and the browser each used to send differently nested data, and the
prompts filled every gap with an invented default (score 65, confidence 95 %).
Here a missing value stays missing.
"""

from __future__ import annotations

from typing import Any

BREAKDOWN = ("accessibility", "population", "commercial", "competition", "environment", "infrastructure")
COMPETITION = ("competitor_count", "competition_level", "competition_density", "nearest_distance_m",
               "avg_distance_m", "competitor_label", "competitors")
ROADS = ("quality_score", "road_quality_label", "nearest_major_m", "high_quality_count", "dominant_type", "total_roads")


def number(value: Any) -> float | None:
    try:
        result = float(value)
    except (TypeError, ValueError):
        return None
    return result if result == result and abs(result) != float("inf") else None


def _dict(value: Any) -> dict:
    return value if isinstance(value, dict) else {}


def _texts(value: Any, limit: int = 5) -> list[str]:
    return [str(v)[:200] for v in value[:limit]] if isinstance(value, list) else []


def compact(data: Any) -> dict:
    """Reduce an analysis from the API, the browser or an old report to what matters."""
    data = _dict(data)
    result = _dict(data.get("result")) or data
    meta = _dict(_dict(result.get("raw_factors")).get("_meta"))

    def part(key: str) -> dict:
        return _dict(result.get(key)) or _dict(meta.get(key))

    score = number(result.get("site_readiness_score"))
    if score is None:
        score = number(data.get("site_readiness_score"))
    competition = {k: v for k, v in part("competition_metrics").items() if k in COMPETITION and v is not None}
    if isinstance(competition.get("competitors"), list):
        competition["competitors"] = [
            {k: c.get(k) for k in ("name", "distance_m")} for c in competition["competitors"][:5] if isinstance(c, dict)]
    radius = number(data.get("radius_m"))

    return {
        "id": str(data["id"]) if data.get("id") else None,
        "latitude": number(data.get("latitude")),
        "longitude": number(data.get("longitude")),
        "business_type": str(data.get("business_type") or "")[:50],
        "radius_m": int(radius) if radius else None,
        "site_readiness_score": score,
        "result": {
            "site_readiness_score": score,
            "score_breakdown": {k: n for k in BREAKDOWN
                                if (n := number(_dict(result.get("score_breakdown")).get(k))) is not None},
            "feature_counts": {str(k)[:40]: int(n) for k, v in list(_dict(result.get("feature_counts")).items())[:30]
                               if (n := number(v)) is not None},
            "distance_metrics": {str(k)[:40]: {"nearest_distance": n, "nearest_name": str(v.get("nearest_name") or "")[:100]}
                                 for k, v in list(part("distance_metrics").items())[:25]
                                 if isinstance(v, dict) and (n := number(v.get("nearest_distance"))) is not None},
            "competition_metrics": competition,
            "road_hierarchy": {k: v for k, v in part("road_hierarchy").items() if k in ROADS and v is not None},
            "top_positive": _texts(result.get("top_positive") or meta.get("top_positive")),
            "top_negative": _texts(result.get("top_negative") or meta.get("top_negative")),
            "recommendation": str(result.get("recommendation") or meta.get("recommendation") or "")[:600],
        },
    }


def compact_context(context: Any) -> dict:
    """The same for chat, where the context can hold two compared locations."""
    context = _dict(context)
    if context.get("primaryResult") or context.get("secondaryResult"):
        return {k: compact(context.get(k)) for k in ("primaryResult", "secondaryResult")}
    return compact(context) if context else {}


def from_request(analysis) -> dict:
    """Compact form of a stored AnalysisRequest that has a result."""
    result = analysis.result
    return compact({
        "id": analysis.id,
        "latitude": analysis.latitude,
        "longitude": analysis.longitude,
        "business_type": analysis.business_type,
        "radius_m": analysis.radius_m,
        "result": {
            "site_readiness_score": result.site_readiness_score,
            "score_breakdown": result.score_breakdown,
            "feature_counts": result.osm_data_snapshot.get("feature_counts"),
            "raw_factors": result.raw_factors,
        },
    })


def describe(analysis: dict) -> str:
    """Facts as text for a prompt. Only what we really know."""
    r = analysis["result"]
    lines = [f"- Business type: {analysis['business_type'] or 'not given'}"]
    if analysis["latitude"] is not None and analysis["longitude"] is not None:
        lines.append(f"- Coordinates: {analysis['latitude']:.4f}, {analysis['longitude']:.4f}")
    if analysis["radius_m"]:
        lines.append(f"- Search radius: {analysis['radius_m']} m")
    if analysis["site_readiness_score"] is not None:
        lines.append(f"- Site Readiness Score: {analysis['site_readiness_score']:.1f}/100")
    if r["score_breakdown"]:
        lines.append("- Factor scores (0-100, higher is better; a high competition score means few competitors): "
                     + ", ".join(f"{k} {v:.0f}" for k, v in r["score_breakdown"].items()))
    if r["feature_counts"]:
        lines.append("- Mapped features inside the radius: "
                     + ", ".join(f"{k.replace('_', ' ')} {v}" for k, v in r["feature_counts"].items()))
    if r["distance_metrics"]:
        lines.append("- Nearest of each: " + ", ".join(
            f"{k.replace('_', ' ')} {v['nearest_distance']:.0f} m" + (f" ({v['nearest_name']})" if v["nearest_name"] else "")
            for k, v in r["distance_metrics"].items()))
    c = r["competition_metrics"]
    if "competitor_count" in c:
        text = f"- Mapped direct competitors: {c['competitor_count']}"
        if number(c.get("nearest_distance_m")) is not None:
            text += f", nearest {number(c['nearest_distance_m']):.0f} m away"
        lines.append(text + (f", competition level {c['competition_level']}" if c.get("competition_level") else ""))
    road = r["road_hierarchy"]
    if road:
        text = f"- Road access: {road.get('road_quality_label', 'unknown')}"
        if number(road.get("nearest_major_m")) is not None:
            text += f", nearest major road about {number(road['nearest_major_m']):.0f} m away"
        lines.append(text)
    for label, key in (("Strengths", "top_positive"), ("Risks", "top_negative")):
        if r[key]:
            lines.append(f"- {label}: " + "; ".join(r[key]))
    if r["recommendation"]:
        lines.append(f"- Obrix verdict: {r['recommendation']}")
    lines.append("- Data source: OpenStreetMap, which misses many small shops in India, so real competitor "
                 "numbers are probably higher. Population, rent and footfall were not measured.")
    return "\n".join(lines)
