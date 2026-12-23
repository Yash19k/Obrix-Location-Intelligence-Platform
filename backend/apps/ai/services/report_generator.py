"""
Builds the consulting report.

A complete report is first written from the measured data. The model then improves
the wording. If the model is unavailable or returns something unusable, the data
report is delivered instead, marked with ``generated_by: "data"``.
"""

import json
import logging

from .analysis_data import compact, number
from .groq_service import GroqService
from .prompt_builder import PromptBuilder

logger = logging.getLogger(__name__)


def grade_for(score: float | None) -> tuple[str, str]:
    """Grade and recommendation come from the score, never from the model."""
    if score is None:
        return "N/A", "MAYBE"
    if score >= 75:
        return "A", "YES"
    if score >= 60:
        return "B", "YES"
    if score >= 45:
        return "C", "MAYBE"
    return "D", "NO"


def _merge(base, new):
    """Take the model's text where it has the expected type and is not empty."""
    if isinstance(base, dict):
        new = new if isinstance(new, dict) else {}
        return {k: _merge(v, new.get(k)) for k, v in base.items()}
    if isinstance(base, list):
        items = [str(i).strip() for i in new if isinstance(i, (str, int, float)) and str(i).strip()] \
            if isinstance(new, list) else []
        return items[:6] or base
    return new.strip() if isinstance(new, str) and new.strip() else base


class ReportGenerator:
    @classmethod
    def generate_full_report(cls, analysis_data: dict) -> dict:
        analysis = compact(analysis_data)
        grade, verdict = grade_for(analysis["site_readiness_score"])
        report = cls._from_data(analysis)
        source = "data"
        try:
            written = json.loads(GroqService.generate_content(PromptBuilder.build_report_prompt(analysis, grade, verdict)))
            if isinstance(written, dict) and written.get("executive_summary"):
                report, source = _merge(report, written), "ai"
            else:
                logger.warning("Report model returned an unexpected structure")
        except (RuntimeError, ValueError) as exc:
            logger.warning("Report written without AI: %s", exc)
        report["investment_recommendation"].update(grade=grade, recommendation=verdict)
        report["generated_by"] = source
        return report

    @staticmethod
    def _from_data(a: dict) -> dict:
        r = a["result"]
        business = a["business_type"].replace("_", " ") or "business"
        score = a["site_readiness_score"]
        score_text = f"{score:.0f}/100" if score is not None else "not available"
        area = f"within {a['radius_m']} m" if a["radius_m"] else "in the search area"
        counts, near, comp, road = r["feature_counts"], r["distance_metrics"], r["competition_metrics"], r["road_hierarchy"]
        good = [s.split(" (+")[0] for s in r["top_positive"]]
        bad = [s.split(" (-")[0] for s in r["top_negative"]]
        grade, _ = grade_for(score)

        def listed(keys):
            found = [f"{counts[k]} {k.replace('_', ' ')}" for k in keys if counts.get(k)]
            return ", ".join(found) if found else "none of the usual ones"

        def nearest(key, label):
            d = near.get(key)
            if not d:
                return ""
            name = f" ({d['nearest_name']})" if d["nearest_name"] else ""
            return f" The nearest {label} is about {d['nearest_distance']:.0f} m away{name}."

        n = comp.get("competitor_count")
        rivals = comp.get("competitor_label") or "direct competitors"
        if n is None:
            competitors = "Competitors were not measured for this analysis."
        elif n == 0:
            competitors = f"No {rivals} are mapped {area}."
        else:
            distance = number(comp.get("nearest_distance_m"))
            competitors = f"{n} {rivals} mapped {area}" + (f", the nearest about {distance:.0f} m away." if distance is not None else ".")
        competitors += (" OpenStreetMap misses many small shops, so walk the streets around the site and count them before deciding.")

        major = number(road.get("nearest_major_m"))
        access = (f"Road access is rated {road['road_quality_label'].lower()}." if road.get("road_quality_label")
                  else "Road access was not measured.")
        if major is not None:
            access += f" The nearest major road is about {major:.0f} m away."
        access += nearest("bus_stops", "bus stop") + nearest("metro", "rail or metro station")

        breakdown = ", ".join(f"{k} {v:.0f}" for k, v in r["score_breakdown"].items() if k != "environment")
        return {
            "executive_summary": f"This location scores {score_text} for a {business}. {r['recommendation']}".strip(),
            "location_overview": f"OpenStreetMap shows {listed(['roads', 'residential', 'offices', 'commercial'])} {area}.",
            "readiness_interpretation": f"The score of {score_text} combines these factors (0-100): {breakdown or 'not available'}. "
                                        "A high competition score means few competitors.",
            "infrastructure_analysis": f"Mapped {area}: {listed(['hospitals', 'schools', 'banks', 'fuel_stations', 'bus_stops'])}."
                                       + nearest("hospitals", "hospital") + nearest("schools", "school"),
            "accessibility_analysis": access,
            "competitor_analysis": competitors,
            "nearby_amenities_summary": f"Places that can bring customers {area}: "
                                        f"{listed(['restaurants', 'cafes', 'offices', 'parks', 'schools', 'hospitals'])}.",
            "swot": {
                "strengths": good or ["No clear strengths in the mapped data"],
                "weaknesses": bad or ["No major weaknesses in the mapped data"],
                "opportunities": [f"Check which {business} needs nearby residents travel elsewhere for"],
                "threats": ["Competitors that are missing from the map", "Rent and footfall are not part of this score"],
            },
            "risk_assessment": {
                "business_risks": "Rent, footfall and local income were not measured and can change the result.",
                "accessibility_risks": access,
                "infrastructure_risks": "Power, water, parking and permits must be checked on site.",
                "market_risks": competitors,
            },
            "investment_recommendation": {
                "reasoning": f"Grade {grade} follows from the score of {score_text}. "
                             + (f"In its favour: {'; '.join(good)}. " if good else "")
                             + (f"Against it: {'; '.join(bad)}." if bad else ""),
            },
            "business_strategy": {
                "target_customers": f"People who live, study or work {area}.",
                "marketing_ideas": ["Introduce yourself to the nearest institutions and housing societies",
                                    "Complete your Google Business and OpenStreetMap listings"],
                "best_operating_hours": "Observe the street on a weekday and a weekend before fixing the hours.",
                "expansion_opportunities": "Compare this place with two or three others in Obrix before committing.",
                "business_improvements": ["Count passers-by at different times of day",
                                          "Talk to neighbouring shop owners about demand and rent"],
            },
            "future_potential": "New roads, housing or competitors will change this picture. Run the analysis again before signing a lease.",
            "final_conclusion": f"Grade {grade}, with a score of {score_text}. Visit the site and verify competitors, rent and footfall next.",
        }
