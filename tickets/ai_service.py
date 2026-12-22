import json
import os

import requests

VALID_CATEGORIES = {"technical", "account", "payment", "general"}
VALID_PRIORITIES = {"low", "medium", "high"}


class AIServiceError(Exception):
    """Raised when the AI call fails or returns something unusable."""


PROMPT_TEMPLATE = """You are a support ticket analyst for a software company.
Analyse the ticket below and reply with ONLY a JSON object, no extra text, with these keys:
- "summary": a short summary of the issue (max 2 sentences)
- "category": exactly one of "technical", "account", "payment", "general"
- "priority": exactly one of "low", "medium", "high"
- "suggested_response": a polite, helpful reply the support agent can send to the customer

Priority guide: high = service is down, money is lost or the account is locked;
medium = a feature is broken but there is a workaround; low = questions and minor issues.

Ticket title: {title}
Ticket description: {description}
"""


def _mock_analysis(title, description):
    """Fake AI used when no API key is available. It is clearly labelled as a mock."""
    text = f"{title} {description}".lower()
    if any(w in text for w in ("payment", "refund", "charge", "invoice", "billing")):
        category, priority = "payment", "high"
    elif any(w in text for w in ("password", "login", "account", "email")):
        category, priority = "account", "medium"
    elif any(w in text for w in ("error", "crash", "bug", "not working", "slow")):
        category, priority = "technical", "high"
    else:
        category, priority = "general", "low"

    return {
        "summary": f"[MOCK] {description[:120]}",
        "category": category,
        "priority": priority,
        "suggested_response": (
            f"[MOCK RESPONSE] Hello, thank you for contacting support about "
            f'"{title}". We are looking into this {category} issue and will update you soon.'
        ),
    }


def _call_gemini(prompt):
    api_key = os.getenv("GEMINI_API_KEY")
    if not api_key:
        raise AIServiceError("GEMINI_API_KEY is not set.")
    model = os.getenv("GEMINI_MODEL", "gemini-2.5-flash")
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"

    try:
        response = requests.post(
            url,
            headers={"x-goog-api-key": api_key, "Content-Type": "application/json"},
            json={
                "contents": [{"parts": [{"text": prompt}]}],
                "generationConfig": {"responseMimeType": "application/json"},
            },
            timeout=20,
        )
    except requests.Timeout:
        raise AIServiceError("The AI service took too long to respond.")
    except requests.RequestException:
        raise AIServiceError("Could not reach the AI service.")

    if response.status_code != 200:
        raise AIServiceError(f"AI service returned an error (HTTP {response.status_code}).")

    try:
        return response.json()["candidates"][0]["content"]["parts"][0]["text"]
    except (KeyError, IndexError, ValueError):
        raise AIServiceError("The AI service returned an unexpected response.")


def _parse_and_validate(raw):
    """Never trust AI output: parse it, check every field, normalise values."""
    cleaned = raw.strip()
    if cleaned.startswith("```"):
        cleaned = cleaned.strip("`").removeprefix("json").strip()
    try:
        data = json.loads(cleaned)
    except ValueError:
        raise AIServiceError("The AI response was not valid JSON.")
    if not isinstance(data, dict):
        raise AIServiceError("The AI response had the wrong format.")

    summary = str(data.get("summary", "")).strip()
    reply = str(data.get("suggested_response", "")).strip()
    category = str(data.get("category", "")).strip().lower()
    priority = str(data.get("priority", "")).strip().lower()

    if not summary or not reply:
        raise AIServiceError("The AI response was missing the summary or suggested response.")
    if category not in VALID_CATEGORIES:
        raise AIServiceError(f"The AI returned an invalid category: {category!r}.")
    if priority not in VALID_PRIORITIES:
        raise AIServiceError(f"The AI returned an invalid priority: {priority!r}.")

    return {
        "summary": summary,
        "category": category,
        "priority": priority,
        "suggested_response": reply,
    }


def get_provider():
    return os.getenv("AI_PROVIDER", "mock").lower()


def analyze_ticket(ticket):
    if get_provider() == "gemini":
        prompt = PROMPT_TEMPLATE.format(title=ticket.title, description=ticket.description)
        return _parse_and_validate(_call_gemini(prompt))
    return _mock_analysis(ticket.title, ticket.description)