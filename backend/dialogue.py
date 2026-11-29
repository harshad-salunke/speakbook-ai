"""SpeakBook AI — slot-filling rules (mirror of frontend/dialogue.js + engine.billNeeds) so the rules can be tested in Python
and reused by the API (e.g. /api/report.pdf tells the client which slot is still missing instead of guessing).

Each action has required slots; the assistant asks for the first missing one, offering choices from the user's own data.
"""
from __future__ import annotations

import calc

# action → register kind → slots needed (in order)
REQUIRED = {
    "entry": {
        "ledger": ["person", "amount", "direction"],
        "payment": ["person", "amount"],
        "money": ["amount"],
        "quantity": ["qty"],
        "attendance": ["person"],
        "measure": ["person", "fields"],
        "order": ["person"],
        "record": [],
    },
    "bill": {
        "ledger": ["person?"],
        "payment": ["person?"],
        "attendance": ["person?", "wage_type", "wage"],
        "attendance_maid": ["salary"],
        "quantity_milkcentre": ["person?", "rate"],
        "quantity_household": ["rate"],
        "measure": ["person"],
        "order": ["person"],
    },
}

QUESTIONS = {
    "person": {"hi": "किसका? {choices}", "mr": "कोणाचं? {choices}", "en": "Whose? {choices}"},
    "direction": {"hi": "उधार है या जमा?", "mr": "उधार आहे की जमा?", "en": "Is it credit (udhaar) or payment (jama)?"},
    "amount": {"hi": "कितने रुपये?", "mr": "किती रुपये?", "en": "How much?"},
    "qty": {"hi": "कितना?", "mr": "किती?", "en": "How much?"},
    "wage_type": {"hi": "रेट घंटे का है या पूरे दिन का?", "mr": "दर तासाचा आहे की दिवसाचा?", "en": "Is the rate per hour or per day?"},
    "wage": {"hi": "एक दिन का रेट क्या है?", "mr": "एका दिवसाचा दर किती?", "en": "What is the rate per day?"},
    "rate": {"hi": "एक लीटर का रेट क्या है?", "mr": "एका लिटरचा दर किती?", "en": "What is the rate per litre?"},
    "salary": {"hi": "बाई की सैलरी कितनी है?", "mr": "बाईचा पगार किती?", "en": "What is the monthly salary?"},
    "fields": {"hi": "नाप बोलिए — छाती, कमर…", "mr": "माप सांगा — छाती, कंबर…", "en": "Say the measurements — chest, waist…"},
}
OR = {"hi": "या", "mr": "की", "en": "or"}
EVERYONE = {"hi": "सबका", "mr": "सगळ्यांचं", "en": "everyone"}


def _bill_key(ws: dict, reg: dict) -> str:
    kind = reg.get("kind")
    if kind == "attendance" and reg.get("defaultPerson"):
        return "attendance_maid"
    if kind == "quantity" and ws.get("persona") == "milkcentre":
        return "quantity_milkcentre"
    if kind == "quantity" and ws.get("persona") == "household" and reg.get("defaultItem") == "milk":
        return "quantity_household"
    return kind


def missing_slots(action: str, ws: dict, reg: dict, filled: dict, entries: list[dict] | None = None) -> list[str]:
    """Which slots still need asking. Optional slots ('person?') are asked only when the register has several people."""
    entries = entries or []
    key = _bill_key(ws, reg) if action == "bill" else reg.get("kind")
    st = (ws.get("settings") or {}).get(reg.get("key"), {})
    out = []
    for slot in REQUIRED.get(action, {}).get(key, []):
        optional = slot.endswith("?")
        slot = slot.rstrip("?")
        if filled.get(slot) not in (None, "", []) or (slot in ("wage", "wage_type", "rate", "salary") and st.get(slot)):
            continue
        if slot == "person" and (filled.get("all") or (optional and len(calc.people(entries, reg.get("key"))) == 0)):
            continue
        out.append(slot)
    return out


def question_for(slot: str, lang: str, choices: list[str] | None = None, allow_all: bool = False) -> str:
    q = QUESTIONS.get(slot, {}).get(lang) or QUESTIONS.get(slot, {}).get("en") or slot
    if "{choices}" in q:
        ch = list(choices or [])
        if allow_all:
            ch.append(EVERYONE.get(lang, EVERYONE["en"]))
        text = ", ".join(ch[:-1]) + (f" {OR.get(lang, 'or')} " if len(ch) > 1 else "") + (ch[-1] if ch else "")
        q = q.replace("{choices}", (text + "?") if ch else "").strip()
    return q


def next_question(action: str, ws: dict, reg: dict, filled: dict, entries: list[dict]) -> dict | None:
    miss = missing_slots(action, ws, reg, filled, entries)
    if not miss:
        return None
    slot = miss[0]
    lang = ws.get("lang") or "hi"
    choices = calc.people(entries, reg.get("key"))[:4] if slot == "person" else None
    return {"slot": slot, "question": question_for(slot, lang, choices, allow_all=(action == "bill")), "choices": choices or []}
