"""Prompts for reports and chat. All facts come from analysis_data.describe()."""

from .analysis_data import describe

REPORT_SHAPE = """{
  "executive_summary": "3-4 sentences: verdict, main reasons, main risk",
  "location_overview": "what is around this place",
  "readiness_interpretation": "why the score is what it is, factor by factor",
  "infrastructure_analysis": "roads, healthcare, education, transit and what they mean for this business",
  "accessibility_analysis": "how customers and deliveries reach the place",
  "competitor_analysis": "mapped competitors, distances and what is unknown",
  "nearby_amenities_summary": "nearby places that can bring customers",
  "swot": {"strengths": ["..."], "weaknesses": ["..."], "opportunities": ["..."], "threats": ["..."]},
  "risk_assessment": {"business_risks": "...", "accessibility_risks": "...", "infrastructure_risks": "...", "market_risks": "..."},
  "investment_recommendation": {"reasoning": "why the given grade fits, and what would change it"},
  "business_strategy": {"target_customers": "...", "marketing_ideas": ["..."], "best_operating_hours": "...",
                        "expansion_opportunities": "...", "business_improvements": ["..."]},
  "future_potential": "what to watch, without predicting numbers",
  "final_conclusion": "2 sentences, ending with the most useful next step on the ground"
}"""


class PromptBuilder:
    @staticmethod
    def build_report_prompt(analysis: dict, grade: str, verdict: str) -> str:
        return f"""Write a location report for someone deciding whether to open this business here.

FACTS
{describe(analysis)}
- Grade set by Obrix: {grade}, recommendation {verdict}. Explain it; do not change it.

RULES
- Use only the facts above. Never invent places, distances, population, rent, income, traffic or revenue.
- Advice and interpretation are welcome, but word them as judgement, not as measurement.
- Say plainly when something important is not known and must be checked on site.
- Plain, concrete English. 2-5 sentences per text field, 2-4 items per list.

Return one JSON object with exactly this structure:
{REPORT_SHAPE}"""

    @staticmethod
    def build_chat_system_prompt(context_type: str = "general", context: dict | None = None) -> str:
        prompt = """You are Obrix AI, the location consultant inside the Obrix app.

SCOPE
You help with choosing business locations, understanding Obrix scores, comparing sites and related map concepts.
Obrix scores four business types: pharmacy, stationery, cafe and grocery.
If a request has nothing to do with that, reply only:
'I specialize in location intelligence and site analysis. I can help you evaluate locations, understand scores, compare sites, or discuss business-location factors.'

RULES
- Obrix data below is authoritative. Never change scores or invent places, distances, competitor counts, population or traffic.
- Keep measured facts apart from your own interpretation.
- If something was not measured, say so and suggest how to find out.
- Never promise revenue or profit.
- Answer first, then the reasons. Usually under 150 words. Markdown lists are fine."""
        context = context or {}
        if context_type == "comparison" and context.get("primaryResult"):
            prompt += ("\n\nLOCATION A\n" + describe(context["primaryResult"])
                       + "\n\nLOCATION B\n" + describe(context["secondaryResult"]))
        elif context.get("result"):
            prompt += "\n\nTHE ANALYSIS THE USER IS LOOKING AT\n" + describe(context)
        else:
            prompt += "\n\nNo analysis is attached. Answer in general terms and suggest running one on the map."
        return prompt

    @staticmethod
    def generate_auto_title(first_message: str) -> str:
        """The question itself, cut at a word when it is long."""
        text = " ".join(first_message.split())
        if len(text) > 48:
            text = text[:48].rsplit(" ", 1)[0].rstrip(" ,;:-") + "…"
        return text[:1].upper() + text[1:] if text else "New Conversation"
