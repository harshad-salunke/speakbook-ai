"""SpeakBook AI — the agent team behind one microphone.

    You speak ──► Router ──┬─► Scribe     logs what you said into the right page (flexible JSON, any business)
                           │      └─► Architect   creates a new page when nothing fits ("mera generator ka diesel…")
                           ├─► Analyst    answers questions from your own data (maths re-checked in code)
                           ├─► Planner    turns "kal Ramesh se paise lene hai" into a task / reminder
                           ├─► Architect  "ek naya page banao petrol ke liye"
                           └─► (report / undo / bill / WhatsApp → the offline rules engine in the app)

Every agent is one Gemini call with a narrow job and a strict JSON contract. The orchestrator executes the plan
(saves entries, creates pages, adds tasks) and returns a trace the UI shows, so the user can see who did what.
A separate Insights agent writes the daily brief on the home dashboard.
"""
from __future__ import annotations

import json
import re
import time
from datetime import date, timedelta

import calc
import db
import gemini

KINDS = ("ledger", "quantity", "attendance", "money", "measure", "order", "payment", "record", "task")

VALUE_RULES = """Entry `values` by page kind (use exactly these keys, numbers as numbers):
- ledger (udhaar / credit book): {"amount": n, "direction": "credit" (they owe more / gave on credit) | "paid" (they paid back)}
- payment: {"amount": n, "note": "..."}
- money (income or expense book): {"amount": n, "note": "what for"}
- quantity: {"qty": n, "unit": "litre|kg|gram|bag|piece|dozen|truck|brass|packet|ton|box", "item": "...", "shift": "morning|evening"?, "fat": n?, "rate": n?, "amount": n?}
- attendance: {"status": "present|absent|half|hours", "hours": n?, "overtime": n?} per person, or {"count": n} for a head count
- measure: {"fields": {"chest": n, "waist": n, "sleeve": n, "length": n, "shoulder": n, "neck": n, "hip": n}}
- order: {"item": "...", "delivery": "YYYY-MM-DD", "price": n, "advance": n}
- record (custom pages): any flat keys that match the page's `fields`, plus "amount" when money is involved and "note"."""


def _fast(prompt: str, **kw):
    return gemini.generate(prompt, fast=True, **kw)


def _slug(s: str, fallback: str = "page") -> str:
    k = re.sub(r"[^a-z0-9_]+", "_", (s or "").lower()).strip("_")[:24]
    return k or fallback


def _pages(ws: dict) -> list[dict]:
    out = []
    for r in ws.get("registers", []):
        p = {"key": r.get("key"), "title": r.get("label") or r.get("title"), "kind": r.get("kind")}
        if r.get("moneyType"):
            p["moneyType"] = r["moneyType"]
        if r.get("fields"):
            p["fields"] = r["fields"]
        out.append(p)
    return out


def _history(hist: list | None) -> str:
    lines = []
    for m in (hist or [])[-6:]:
        who = "User" if m.get("who") == "you" else "SpeakBook"
        lines.append(f"{who}: {str(m.get('text'))[:200]}")
    return "\n".join(lines) or "(none)"


# ------------------------------------------------------------------ agents

def router(text: str, lang: str, ws: dict, hist: list | None) -> dict:
    prompt = f"""You are the Router agent of SpeakBook AI, a voice notebook that runs any Indian business (shop, construction site,
tailor, dairy, salon, clinic, transport, farm, household...). Decide which specialist handles the user's latest message.
Business: {ws.get('name')} ({ws.get('persona')}). Today: {date.today().isoformat()}.
Pages: {json.dumps([{'key': p['key'], 'title': p['title'], 'kind': p['kind']} for p in _pages(ws)], ensure_ascii=False)}
Recent conversation:
{_history(hist)}
Latest message (lang {lang}): "{text}"

Intents:
- "log": the user states something that happened and should be written down (sale, udhaar, payment, expense, attendance,
  stock, delivery, measurement, any business event). Also short follow-ups that answer a question SpeakBook just asked.
- "ask": a question about their own data (how much, who owes, total, kitna, kab, list...).
- "task": something to do or remember in future (reminder, follow up, "kal", "yaad dilana", call someone, deliver by date).
- "new_page": they explicitly ask to create / add a new page, register, book, list or category.
- "report": PDF, bill, Excel, statement, WhatsApp, share, send, print, design of the report.
- "undo": cancel / delete / galat / undo the last entry.
- "chat": greeting, thanks, help, or anything else.
Return JSON only: {{"intent": "...", "why": "max 8 words, English"}}"""
    out = _fast(prompt) or {}
    intent = out.get("intent") if out.get("intent") in ("log", "ask", "task", "new_page", "report", "undo", "chat") else "chat"
    return {"intent": intent, "why": str(out.get("why") or "")[:80]}


def scribe(text: str, lang: str, ws: dict, hist: list | None) -> dict:
    prompt = f"""You are the Scribe agent of SpeakBook AI. Turn what the user said into structured notebook entries.
Business: {ws.get('name')} ({ws.get('persona')}). Today: {date.today().isoformat()} (resolve "aaj", "kal"=yesterday for past events, weekdays).
Pages (key, title, kind, fields): {json.dumps(_pages(ws), ensure_ascii=False)}
{VALUE_RULES}
Recent conversation (use it to complete follow-up answers):
{_history(hist)}
User said (lang {lang}): "{text}"

Rules:
- Pick the best existing page. If NOTHING fits, set "new_page" with a short description of the page they need and leave entries empty.
- One sentence may create several entries only when it describes several things (e.g. 3 workers present, 2 different items).
  ONE event goes to ONE page: never write the same money into two pages. A finished service/sale that was paid is income
  (money page), not a future order/booking. Use order/booking pages only for work to be delivered later.
- Person names in Latin script, Title Case. Numbers as numbers (do not invent any).
- If an essential number is missing (amount for money/udhaar, qty for stock), do not guess: put one short question in "ask_back"
  in the user's language and leave entries empty.
- "reply": a very short confirmation in the user's language (max 12 words), e.g. "Ramesh ka ₹500 udhaar likh diya."
Return JSON only:
{{"entries": [{{"page": "<page key>", "person": "<name or null>", "date": "YYYY-MM-DD", "values": {{...}}, "summary": "one line, user's language"}}],
  "new_page": null | "description", "ask_back": null | "question", "reply": "..."}}"""
    return _fast(prompt) or {}


def architect(request: str, lang: str, ws: dict) -> dict:
    prompt = f"""You are the Architect agent of SpeakBook AI. Design ONE new notebook page (like a Notion database) for this business.
Business: {ws.get('name')} ({ws.get('persona')}). Existing pages: {json.dumps([p['title'] for p in _pages(ws)], ensure_ascii=False)}
What the user needs (lang {lang}): "{request}"
Allowed kinds: ledger, quantity, attendance, money, measure, order, payment, record.
Kind rules: "ledger" ONLY for money people owe you (udhaar / credit per person). "money" for spending or income (fuel, rent, bills,
service income). "quantity" for stock / material / items counted in units. "attendance" for staff present/absent. "order" for
customer orders with delivery. Otherwise "record" with 2-5 custom fields. For fuel / diesel / petrol pages use kind "money",
moneyType "expense", icon "fuel" and fields litres + rate.
Return JSON only:
{{"key": "snake_case_ascii", "title": "short page name in the user's language", "kind": "<kind>",
  "moneyType": "income|expense|null", "icon": "one of: book, package, cash, users, layers, receipt, ruler, shirt, wallet, droplet, wheat, note, truck, fuel, tool, heart, calendar",
  "fields": [{{"key": "snake_case", "label": "label in user's language", "type": "number|text|date|money"}}],
  "words": ["3-6 words the user would say for this page, Latin script and native script"],
  "exampleText": "one short example sentence the user would speak, in the user's language/style",
  "reply": "short sentence in user's language announcing the page"}}"""
    out = _fast(prompt) or {}
    kind = out.get("kind") if out.get("kind") in KINDS else "record"
    fields = [{"key": _slug(f.get("key"), f"f{i}"), "label": str(f.get("label") or f.get("key"))[:30],
               "type": f.get("type") if f.get("type") in ("number", "text", "date", "money") else "text"}
              for i, f in enumerate(out.get("fields") or []) if isinstance(f, dict)][:6]
    page = {"key": _slug(out.get("key") or request), "title": str(out.get("title") or request)[:40], "label": str(out.get("title") or request)[:40],
            "kind": kind, "moneyType": out.get("moneyType") if out.get("moneyType") in ("income", "expense") else ("expense" if kind == "money" else None),
            "icon": str(out.get("icon") or "note")[:12], "fields": fields, "concepts": [],
            "words": [str(w).lower() for w in (out.get("words") or [])][:8], "exampleText": str(out.get("exampleText") or "")[:90],
            "custom": True, "createdBy": "architect"}
    return {"page": page, "reply": str(out.get("reply") or "")[:140]}


def planner(text: str, lang: str, ws: dict, hist: list | None) -> dict:
    today = date.today()
    prompt = f"""You are the Planner agent of SpeakBook AI. Turn the user's words into tasks / reminders.
Today: {today.isoformat()} ({today.strftime('%A')}). Business: {ws.get('name')}.
Recent conversation:
{_history(hist)}
User said (lang {lang}): "{text}"
Resolve dates: "kal/tomorrow" = {(today + timedelta(days=1)).isoformat()}, weekdays = the next one. No date → null.
Return JSON only: {{"tasks": [{{"title": "short task in the user's language", "due": "YYYY-MM-DD|null", "time": "HH:MM|null",
  "person": "<name or null>", "amount": <number or null>}}], "reply": "short confirmation in the user's language, max 12 words"}}"""
    return _fast(prompt) or {}


def analyst(question: str, lang: str, ws: dict, entries: list[dict]) -> dict:
    data = {"business": ws.get("name"), "today": date.today().isoformat(), "pages": _pages(ws), "settings": ws.get("settings"),
            "entries": [{"page": e["register"], "date": e["date"], "person": e["person"], "delta": e["delta"], **e["values"]} for e in entries[-1500:]]}
    out = gemini.ask(question, lang, data) or {}
    chk = out.get("check") or None
    if chk and entries and chk.get("op") in ("sum", "avg", "min", "max", "count"):
        mine = calc.aggregate(entries, chk["op"], chk.get("register"), chk.get("field") or "amount", chk.get("person"),
                              {"key": chk.get("period") or "all"}, date.today())
        if mine is not None and out.get("value") is not None:
            # Code re-checks the model's number. A mismatch is reported, never silently "corrected": the check cannot
            # express every filter (e.g. one item inside a stock page), so overwriting could make a right answer wrong.
            out["verified"] = abs(float(mine) - float(out["value"])) < 0.01
    return out


def chat(text: str, lang: str, ws: dict, hist: list | None) -> dict:
    prompt = f"""You are SpeakBook AI, a friendly voice assistant that keeps the books of {ws.get('name')} ({ws.get('persona')}).
Reply in language code "{lang}", spoken style, max 2 short sentences. If they need help, give ONE example sentence they can say,
based on these pages: {json.dumps([p['title'] for p in _pages(ws)], ensure_ascii=False)}.
Conversation:
{_history(hist)}
User: "{text}"
Return JSON only: {{"reply": "..."}}"""
    return _fast(prompt) or {}


def insights(ws: dict, entries: list[dict], lang: str) -> dict:
    """The daily brief on the dashboard: 3 short, specific observations + 2 suggested voice commands."""
    today = date.today()
    recent = [{"page": e["register"], "date": e["date"], "person": e["person"], "delta": e["delta"], **e["values"]}
              for e in entries if e["date"] >= (today - timedelta(days=45)).isoformat()][-600:]
    prompt = f"""You are the Insights agent of SpeakBook AI for {ws.get('name')} ({ws.get('persona')}). Today: {today.isoformat()}.
Pages: {json.dumps(_pages(ws), ensure_ascii=False)}
Entries (last 45 days): {json.dumps(recent, ensure_ascii=False)[:40000]}
Write a daily brief in language code "{lang}". Be concrete: names, ₹ amounts (Indian format), counts. Never invent numbers.
If there is little data, give helpful first steps instead.
Return JSON only: {{"headline": "max 10 words", "points": ["3 short points"], "suggest": ["2 short sentences the user could say next"]}}"""
    return _fast(prompt, temperature=0.4) or {}


# ------------------------------------------------------------------ orchestrator

def _norm_entry(page: dict, e: dict) -> dict:
    kind = page.get("kind") or "record"
    values = dict(e.get("values") or {})
    for k, v in list(values.items()):
        if isinstance(v, str) and re.fullmatch(r"-?\d+(\.\d+)?", v.strip()):
            values[k] = float(v) if "." in v else int(v)
    delta = None
    if kind == "ledger" and values.get("amount") is not None:
        values["direction"] = "paid" if values.get("direction") == "paid" else "credit"
        delta = -abs(values["amount"]) if values["direction"] == "paid" else abs(values["amount"])
    d = str(e.get("date") or "")
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", d) or d > (date.today() + timedelta(days=366)).isoformat():
        d = date.today().isoformat()
    if e.get("summary"):
        values["_summary"] = str(e["summary"])[:140]
    person = (str(e.get("person")).strip() or None) if e.get("person") not in (None, "null", "") else None
    return {"register_key": page["key"], "kind": kind, "person": person, "values": values, "delta": delta, "date": d}


def _ensure_tasks_page(device_id: str, ws: dict, lang: str) -> dict:
    page = next((r for r in ws.get("registers", []) if r.get("kind") == "task"), None)
    if page:
        return page
    title = {"hi": "काम / रिमाइंडर", "mr": "कामे / आठवण", "en": "Tasks", "bn": "কাজ", "ta": "பணிகள்", "te": "పనులు", "kn": "ಕೆಲಸಗಳು",
             "ml": "ജോലികൾ", "gu": "કામ", "pa": "ਕੰਮ", "or": "କାମ", "ur": "کام", "as": "কাম"}.get(lang, "Tasks")
    page = {"key": "tasks", "title": title, "label": title, "kind": "task", "icon": "calendar", "concepts": [], "words": ["yaad", "remind", "kal", "task"],
            "exampleText": "", "system": True}
    ws.setdefault("registers", []).append(page)
    db.update_config(device_id, {"registers": ws["registers"]})
    return page


def _add_page(device_id: str, ws: dict, page: dict) -> dict:
    keys = {r.get("key") for r in ws.get("registers", [])}
    base, i = page["key"], 2
    while page["key"] in keys:
        page["key"] = f"{base}_{i}"[:28]
        i += 1
    ws.setdefault("registers", []).append(page)
    settings = ws.get("settings") or {}
    settings.setdefault(page["key"], {})
    db.update_config(device_id, {"registers": ws["registers"], "settings": settings})
    return page


def run(device_id: str, text: str, lang: str, hist: list | None = None) -> dict:
    ws = db.get_workspace(device_id)
    if not ws:
        raise ValueError("workspace not found")
    lang = lang or ws.get("lang") or "hi"
    trace: list[dict] = []

    def step(agent: str, label: str, t0: float, **extra):
        trace.append({"agent": agent, "label": label, "ms": int((time.time() - t0) * 1000), "model": gemini.LAST_MODEL, **extra})

    t0 = time.time()
    r = router(text, lang, ws, hist)
    step("router", r["why"] or r["intent"], t0, intent=r["intent"])
    intent = r["intent"]
    res: dict = {"intent": intent, "trace": trace, "saved": [], "pages": [], "tasks": [], "speak": False, "say": "", "formula": None}

    if intent in ("report", "undo"):
        res["delegate"] = "rules"  # the offline engine already handles bills, PDFs, Excel, WhatsApp and undo
        return res

    if intent == "new_page":
        t0 = time.time()
        a = architect(text, lang, ws)
        page = _add_page(device_id, ws, a["page"])
        step("architect", page["title"], t0)
        res.update(pages=[page], say=a["reply"] or page["title"], speak=False)
        return res

    if intent == "task":
        t0 = time.time()
        p = planner(text, lang, ws, hist)
        page = _ensure_tasks_page(device_id, ws, lang)
        for tk in (p.get("tasks") or [])[:5]:
            due = tk.get("due") if re.fullmatch(r"\d{4}-\d{2}-\d{2}", str(tk.get("due") or "")) else None
            vals = {"title": str(tk.get("title") or text)[:120], "due": due, "time": tk.get("time"), "done": False}
            if tk.get("amount") is not None:
                vals["amount"] = tk["amount"]
            saved = db.add_entry(device_id, page["key"], vals, kind="task", person=tk.get("person") or None, date=date.today().isoformat())
            res["tasks"].append(saved)
        step("planner", f"{len(res['tasks'])} task(s)", t0)
        res.update(say=p.get("reply") or "", speak=False)
        return res

    if intent == "ask":
        t0 = time.time()
        out = analyst(text, lang, ws, db.list_entries(device_id))
        step("analyst", "verified ✓" if out.get("verified") else "answered", t0)
        res.update(say=out.get("answer") or "", formula=out.get("formula"), speak=True)
        return res

    if intent == "chat":
        t0 = time.time()
        out = chat(text, lang, ws, hist)
        step("assistant", "reply", t0)
        res.update(say=out.get("reply") or "", speak=True)
        return res

    # log
    t0 = time.time()
    s = scribe(text, lang, ws, hist)
    if isinstance(s, list):  # the model sometimes returns the bare entries array instead of the object
        s = {"entries": [e for e in s if isinstance(e, dict)]}
    step("scribe", "understood", t0)
    if s.get("ask_back"):
        res.update(say=s["ask_back"], speak=True, ask=True)
        return res
    if s.get("new_page") and not s.get("entries"):
        t0 = time.time()
        a = architect(f"{s['new_page']}. User said: {text}", lang, ws)
        page = _add_page(device_id, ws, a["page"])
        step("architect", f"new page: {page['title']}", t0)
        res["pages"].append(page)
        t0 = time.time()
        s = scribe(text, lang, ws, hist)  # write the entry into the page that now exists
        step("scribe", "logged", t0)
    pages = {p["key"]: p for p in ws.get("registers", [])}
    for e in (s.get("entries") or [])[:8]:
        page = pages.get(e.get("page"))
        if not page:
            continue
        res["saved"].append(db.add_entry(device_id, **_norm_entry(page, e)))
    if not res["saved"] and not res["pages"]:
        res.update(say=s.get("reply") or "", speak=True, ask=True)
        return res
    res.update(say=s.get("reply") or "", speak=False)
    return res
