"""
intelligence/scoring/recommendation_engine.py

Turns the score and its measured reasons into one plain sentence.
"""

from typing import List

from .business_profiles import BUSINESS_PROFILES


def _reason(text: str) -> str:
    """"Hospital within 120m (+12.3)" → "hospital within 120m"."""
    text = text.split(" (")[0]
    return text[0].lower() + text[1:] if text else text


class RecommendationEngine:
    @staticmethod
    def generate(business_type: str, overall_score: float, strengths: List[str], risks: List[str]) -> str:
        profile = BUSINESS_PROFILES.get(business_type.lower(), BUSINESS_PROFILES["pharmacy"])
        name = profile["name"].split(" / ")[0].lower()

        if overall_score >= 75:
            verdict = f"Strong location for a {name}."
        elif overall_score >= 60:
            verdict = f"Promising location for a {name}."
        elif overall_score >= 45:
            verdict = f"Mixed location for a {name}."
        else:
            verdict = f"Weak location for a {name}."

        parts = [verdict]
        if strengths:
            parts.append("In its favour: " + " and ".join(_reason(s) for s in strengths[:2]) + ".")
        if risks:
            parts.append("Watch out for: " + " and ".join(_reason(r) for r in risks[:2]) + ".")
        return " ".join(parts)
