"""
First filter for clearly off-topic chat messages.

It only refuses what is obviously unrelated; everything else goes to the model,
whose instructions keep it on topic. The old version needed an exact keyword
match, so "Which pharmacies are closest?" was refused while "pharmacy" worked.
"""

import re
from typing import Any

DOMAIN = re.compile(
    r"\b(obrix|gis\b|geo|sites?\b|locat|scor|readiness|catchment|demograph|foot|populat|traffic|pharmac|chemist|medic|"
    r"station|book|educat|caf|coffee|restaurant|dining|eater|grocer|supermarket|stores?\b|shop|retail|market|hospital|"
    r"clinic|school|colleg|universit|bank|atm|park|fuel|bus\b|transit|metro|roads?\b|highway|access|poi|compet|densit|"
    r"distan|near|commerc|resident|infrastruct|environ|strength|weak|risk|opportunit|swot|feasib|expan|area|zone|"
    r"neighbou?r|city|ahmedabad|gandhinagar|compar|recommend|business|rent|customer|radius|map)", re.I)

OFF_TOPIC = [re.compile(p, re.I) for p in (
    r"\b(write|create|generate|debug)\b.*\b(python|javascript|code|java|c\+\+|html|css|sql|script|bubble sort|algorithm)\b",
    r"\b(who|what|when)\b.*\b(world cup|prime minister|president|football|cricket|nba|nfl|soccer|movie|actor|oscar)\b",
    r"\b(write|draft)\b.*\b(essay|poem|song|story|homework|assignment|resume)\b",
    r"\b(explain|what is)\b.*\b(quantum physics|relativity|black hole|photosynthesis|french revolution|world war)\b",
    r"\b(give|tell|make)\b.*\b(workout|diet|recipe|joke|riddle|horoscope)\b",
)]

DEFAULT_REFUSAL_TEXT = (
    "I specialize in location intelligence and site analysis. I can help you evaluate locations, "
    "understand Obrix scores, compare sites, or discuss business-location factors."
)


class DomainGuardService:
    @staticmethod
    def check_relevance(message: str, **_: Any) -> tuple[bool, str]:
        """Return (is_relevant, refusal_text)."""
        if any(p.search(message) for p in OFF_TOPIC) and not DOMAIN.search(message):
            return False, DEFAULT_REFUSAL_TEXT
        return True, ""
