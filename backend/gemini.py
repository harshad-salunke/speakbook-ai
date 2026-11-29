"""SpeakBook AI — optional Gemini client. Everything core works without it ("AI key not set").

Uses the public REST endpoint with httpx (no SDK needed). Key and model come from the environment:
GEMINI_API_KEY, GEMINI_MODEL (default gemini-2.5-flash).
"""
from __future__ import annotations

import json
import os
import re
import time

import httpx

ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"


class AIKeyNotSet(Exception):
    pass


class AIError(Exception):
    pass


def key() -> str | None:
    k = (os.environ.get("GEMINI_API_KEY") or "").strip()
    return k if k and k not in ("your-key-here", "changeme") else None


def model() -> str:
    return os.environ.get("GEMINI_MODEL") or "gemini-2.5-flash"


def status() -> str:
    return "on" if key() else "key not set"


def _extract_json(text: str):
    text = text.strip()
    m = re.search(r"```(?:json)?\s*(.*?)```", text, re.S)
    if m:
        text = m.group(1)
    start = min([i for i in (text.find("{"), text.find("[")) if i >= 0] or [0])
    return json.loads(text[start:])


# Model pool. Free-tier keys allow ~5 requests/minute PER MODEL, so agents spread calls across models and skip a model
# for a while after it answers 429 / 503 / 404. Override with GEMINI_FAST_MODELS / GEMINI_SMART_MODELS (comma separated).
FAST_POOL = ["gemini-3.5-flash-lite", "gemini-flash-lite-latest", "gemini-2.5-flash", "gemini-3.1-flash-lite"]
SMART_POOL = ["gemini-2.5-flash", "gemini-3.5-flash-lite", "gemini-flash-lite-latest", "gemini-3.5-flash"]
_cooldown: dict[str, float] = {}


def _pool(fast: bool) -> list[str]:
    env = os.environ.get("GEMINI_FAST_MODELS" if fast else "GEMINI_SMART_MODELS")
    pool = [m.strip() for m in env.split(",") if m.strip()] if env else list(FAST_POOL if fast else SMART_POOL)
    main = model()
    if not fast and main not in pool:
        pool.insert(0, main)
    now = time.time()
    ready = [m for m in pool if _cooldown.get(m, 0) <= now]
    return ready or sorted(pool, key=lambda m: _cooldown.get(m, 0))[:1]


def _retry_after(text: str) -> float:
    m = re.search(r'retryDelay": "(\d+)', text)
    return float(m.group(1)) if m else 30.0


def generate(prompt: str, *, json_mode: bool = True, timeout: float = 25.0, temperature: float = 0.2, fast: bool = False):
    k = key()
    if not k:
        raise AIKeyNotSet("AI key not set")
    last = "no model available"
    for m in _pool(fast):
        body = {"contents": [{"role": "user", "parts": [{"text": prompt}]}],
                "generationConfig": {"temperature": temperature, **({"responseMimeType": "application/json"} if json_mode else {}),
                                     **({"thinkingConfig": {"thinkingBudget": 0}} if fast and m.startswith("gemini-2.5-flash") else {})}}
        try:
            r = httpx.post(ENDPOINT.format(model=m), params={"key": k}, json=body, timeout=12.0 if fast else timeout)
        except httpx.HTTPError as e:
            _cooldown[m] = time.time() + 20
            last = f"{m} unreachable: {e}"
            continue
        if r.status_code in (429, 503, 500, 404):
            _cooldown[m] = time.time() + (_retry_after(r.text) if r.status_code == 429 else 600 if r.status_code == 404 else 30)
            last = f"Gemini {m} {r.status_code}"
            continue
        if r.status_code != 200:
            raise AIError(f"Gemini error {r.status_code}: {r.text[:300]}")
        data = r.json()
        try:
            text = data["candidates"][0]["content"]["parts"][0]["text"]
        except (KeyError, IndexError):
            last = f"{m} returned no text"
            continue
        global LAST_MODEL
        LAST_MODEL = m
        try:
            return _extract_json(text) if json_mode else text
        except ValueError:
            last = f"{m} returned invalid JSON"
            continue
    raise AIError(f"AI busy ({last}). Try again in a minute.")


LAST_MODEL = ""


KINDS = "ledger (person + amount, udhaar adds / payment subtracts), quantity (item + qty + unit, optional shift/fat/rate), " \
        "attendance (present/absent/half day/hours per person, or head count), money (expense or income with note), " \
        "measure (body measurements per person), order (person + item + delivery date + price + advance), payment (person + amount), " \
        "record (anything else: person, amount, note)"


def persona_workspace(text: str, lang: str) -> dict:
    """Ask Gemini to design registers for a custom persona (e.g. 'Main photographer hoon, shoot aur advance likhta hoon')."""
    prompt = f"""You configure a voice-first notebook app for an Indian small business / worker.
The user said (language code {lang}): "{text}"
Design 2 to 4 registers (notebook pages) they need. Allowed kinds: {KINDS}.
Return JSON only:
{{"title": "short persona title in the user's language",
  "registers": [{{"key": "snake_case_ascii", "title": "name in the user's language", "kind": "<kind>",
                 "moneyType": "income|expense (only for money)", "icon": "one emoji",
                 "words": ["2-5 keywords the user would say for this register, in their language and in Latin script"],
                 "exampleText": "one short example sentence the user would speak to log an entry"}}],
  "quick": ["2-3 example questions the user may ask, in their language"]}}"""
    out = generate(prompt)
    regs = []
    for i, r in enumerate((out or {}).get("registers", [])[:5]):
        kind = r.get("kind") if r.get("kind") in ("ledger", "quantity", "attendance", "money", "measure", "order", "payment", "record") else "record"
        key_ = re.sub(r"[^a-z0-9_]", "", str(r.get("key") or f"r{i + 1}").lower())[:24] or f"r{i + 1}"
        regs.append({"key": key_, "title": str(r.get("title") or key_)[:40], "kind": kind, "moneyType": r.get("moneyType") or ("expense" if kind == "money" else None),
                     "icon": (r.get("icon") or "📝")[:2], "words": [str(w).lower() for w in (r.get("words") or [])][:6], "concepts": [],
                     "exampleText": str(r.get("exampleText") or "")[:80], "mode": "both" if kind == "attendance" else None})
    if not regs:
        raise AIError("Gemini returned no registers")
    return {"title": out.get("title") or "", "registers": regs, "quick": [str(q)[:80] for q in out.get("quick", [])][:3]}


def ask(question: str, lang: str, data: dict) -> dict:
    """Free-form question answered ONLY from the user's own data. Returns {answer, formula, check?}."""
    prompt = f"""You are SpeakBook AI, a voice assistant for an Indian small business. Answer ONLY from the JSON data below.
Reply in the language with code "{lang}" (short, spoken style, numbers in Indian format with ₹ for money).
Always show the maths you used. If the data does not contain the answer, say so briefly.
Also return a machine-checkable description of the main number when it is a simple aggregate.
Question: "{question}"
Data (registers, settings and entries; entry.delta: + udhaar / − payment): {json.dumps(data, ensure_ascii=False)[:60000]}
Return JSON only: {{"answer": "...", "formula": "...", "value": <number or null>,
 "check": {{"op": "sum|count|avg|min|max", "register": "<register key>", "field": "amount|qty|fat|delta|count|hours", "person": "<name or null>",
            "period": "today|yesterday|this_week|last_week|this_month|last_month|all"}} or null}}"""
    return generate(prompt)


def parse_utterance(text: str, lang: str, workspace: dict) -> list[dict]:
    """Understand a long / unusual sentence → structured entries (the frontend reads them back before saving)."""
    regs = [{"key": r.get("key"), "kind": r.get("kind"), "title": r.get("label") or r.get("title"), "moneyType": r.get("moneyType")}
            for r in workspace.get("registers", [])]
    prompt = f"""Convert what an Indian small-business user said into notebook entries.
Language code: {lang}. Registers: {json.dumps(regs, ensure_ascii=False)}
Entry value fields by kind: ledger {{amount, direction: credit|paid}}, payment {{amount}}, money {{amount, note}},
quantity {{qty, unit (litre|kg|bag|piece|dozen|truck|brass|packet|gram), item, shift (morning|evening), fat, amount}},
attendance {{count}} or {{status: present|absent|half|hours, hours, overtime}}, measure {{fields: {{chest, waist, sleeve, length, shoulder, neck, hip}}}},
order {{item, delivery (YYYY-MM-DD), price, advance}}, record {{amount, qty, note}}.
User said: "{text}"
Return JSON only: {{"entries": [{{"register": "<key>", "person": "<name or null>", "values": {{...}}}}]}}  (empty list if nothing to log)"""
    out = generate(prompt)
    return (out or {}).get("entries", [])[:6]


def design_template(instruction: str, lang: str, sample_html: str) -> str:
    """Ask Gemini for a new HTML/CSS report template that only uses our Jinja placeholders."""
    prompt = f"""You redesign a printable bill/statement HTML template (Jinja2). User instruction (language {lang}): "{instruction}".
Keep EVERY Jinja tag and variable exactly as used in the original ({{{{ d.* }}}}, {{% for %}}, {{{{ fonts|safe }}}}, {{{{ css|safe }}}}, opt.*).
Only change HTML structure and CSS. No JavaScript, no external URLs, no images except CSS shapes. Return JSON: {{"html": "<full template>"}}.
Original template:
{sample_html}"""
    out = generate(prompt, timeout=40)
    return (out or {}).get("html", "")
