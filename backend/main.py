"""SpeakBook AI — FastAPI backend. Serves the PWA at / and the JSON API at /api/*.

Starts with no .env and no keys. AI features answer 503 "AI key not set" and the app keeps working offline.
"""
from __future__ import annotations

import os
import re
from datetime import date
from pathlib import Path
from urllib.parse import quote

from fastapi import Body, FastAPI, HTTPException, Query
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles

def _load_dotenv() -> None:
    """Read KEY=value lines from the project .env (no extra dependency). Real environment variables win."""
    f = Path(__file__).resolve().parent.parent / ".env"
    if os.environ.get("SPEAKBOOK_NO_DOTENV") or not f.exists():
        return
    for line in f.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            k, v = line.split("=", 1)
            os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))


_load_dotenv()

import agents  # noqa: E402
import calc  # noqa: E402
import db  # noqa: E402
import dialogue
import excel
import gemini
import reports
import tts

ROOT = Path(__file__).resolve().parent.parent
FRONTEND = Path(os.environ.get("FRONTEND_DIR", ROOT / "frontend"))

app = FastAPI(title="SpeakBook AI", version="1.0.0", description="Speak your work. Get your own app.")
app.add_middleware(GZipMiddleware, minimum_size=1000)


def today() -> date:
    return date.today()


def need_ws(device_id: str) -> dict:
    ws = db.get_workspace(device_id)
    if not ws:
        raise HTTPException(404, "workspace not found — finish onboarding first")
    return ws


def disposition(filename: str) -> str:
    ascii_name = re.sub(r"[^A-Za-z0-9_.-]", "_", filename) or "file"
    return f"attachment; filename=\"{ascii_name}\"; filename*=UTF-8''{quote(filename)}"


def ai_503(e: Exception) -> JSONResponse:
    if isinstance(e, gemini.AIKeyNotSet):
        return JSONResponse({"error": "AI key not set", "ai": "key not set"}, status_code=503)
    return JSONResponse({"error": str(e), "ai": "error"}, status_code=502)


# ------------------------------------------------------------------ health

@app.get("/api/health")
def health():
    return {"ok": True, "ai": gemini.status(), "model": gemini.model() if gemini.key() else None, "tts_premium": tts.premium_status(),
            "voice": tts.engine_name(),
            "pdf_engine": reports.pdf_engine(), "version": app.version}


# ------------------------------------------------------------------ workspace

WS_FIELDS = ("device_id", "lang", "persona", "name", "created_at", "updated_at")


@app.post("/api/workspace")
def save_workspace(body: dict = Body(...)):
    device_id = body.get("device_id")
    if not device_id or not body.get("persona"):
        raise HTTPException(400, "device_id and persona are required")
    cfg = {k: v for k, v in body.items() if k not in WS_FIELDS}
    old = db.get_workspace(device_id)
    if old and "report" in old and "report" not in cfg:
        cfg["report"] = old["report"]
    return db.save_workspace(device_id, body.get("lang") or "hi", body["persona"], body.get("name") or "", cfg)


@app.get("/api/workspace")
def get_workspace(device_id: str = Query(...)):
    ws = db.get_workspace(device_id)
    if not ws:
        return JSONResponse({"workspace": None}, status_code=404)
    return ws


@app.delete("/api/workspace")
def reset_workspace(device_id: str = Query(...)):
    db.delete_workspace(device_id)
    return {"ok": True}


@app.post("/api/settings")
def save_settings(body: dict = Body(...)):
    """Rates / wages / salary set by voice — remembered and used in every calculation."""
    device_id, rk = body.get("device_id"), body.get("register_key")
    ws = need_ws(device_id)
    settings = ws.get("settings") or {}
    if "settings" in body and isinstance(body["settings"], dict):
        settings = body["settings"]
    elif rk:
        cur = settings.get(rk) or {}
        for k in ("rate", "wage", "wage_type", "hours_per_day", "half_day_factor", "salary", "item_rates"):
            if body.get(k) is not None:
                cur[k] = body[k]
        settings[rk] = cur
    return db.update_config(device_id, {"settings": settings})


@app.post("/api/people")
def save_people(body: dict = Body(...)):
    ws = need_ws(body.get("device_id"))
    people = {**(ws.get("people") or {}), **(body.get("people") or {})}
    return db.update_config(body["device_id"], {"people": people})


@app.get("/api/people")
def get_people(device_id: str = Query(...), register_key: str | None = None):
    ws = need_ws(device_id)
    names = calc.people(db.list_entries(device_id), register_key)
    saved = ws.get("people") or {}
    return {"people": [{"name": n, "phone": (saved.get(calc.norm(n)) or {}).get("phone")} for n in names]}


# ------------------------------------------------------------------ entries

def _add(device_id: str, e: dict) -> dict:
    rk = e.get("register_key") or e.get("register")
    if not rk:
        raise HTTPException(400, "register_key required")
    return db.add_entry(device_id, rk, e.get("values") or {}, kind=e.get("kind") or "", person=e.get("person"),
                        delta=e.get("delta"), date=e.get("date"))


@app.post("/api/entries")
def add_entries(body: dict = Body(...)):
    device_id = body.get("device_id")
    if not device_id:
        raise HTTPException(400, "device_id required")
    if isinstance(body.get("entries"), list):
        return {"entries": [_add(device_id, e) for e in body["entries"]]}
    return _add(device_id, body)


@app.get("/api/entries")
def list_entries(device_id: str = Query(...), register_key: str | None = None):
    return {"entries": db.list_entries(device_id, register_key)}


@app.delete("/api/entries/last")
def undo(device_id: str = Query(...)):
    e = db.delete_last(device_id)
    return {"deleted": e}


@app.patch("/api/entries/{entry_id}")
def patch_entry(entry_id: int, body: dict = Body(...)):
    e = db.update_entry_values(body.get("device_id") or "", entry_id, body.get("values") or {})
    if not e:
        raise HTTPException(404, "entry not found")
    return e


@app.delete("/api/entries/{entry_id}")
def delete_entry(entry_id: int, device_id: str = Query(...)):
    return {"deleted": db.delete_entry(device_id, entry_id)}


# ------------------------------------------------------------------ Excel

@app.get("/api/export.xlsx")
def export_xlsx(device_id: str = Query(...), register_key: str | None = None):
    ws = need_ws(device_id)
    data = excel.build_xlsx(ws, db.list_entries(device_id), register_key)
    name = f"{register_key or re.sub(r'[^A-Za-z0-9]+', '_', ws.get('name') or 'speakbook') or 'speakbook'}.xlsx"
    return Response(data, media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                    headers={"Content-Disposition": disposition(name)})


# ------------------------------------------------------------------ calculations

@app.post("/api/calc")
def calculate(body: dict = Body(...)):
    """{device_id, register_key?, person?, period, op, rate?} → {result, formula, rows}."""
    device_id = body.get("device_id")
    ws = need_ws(device_id)
    entries = db.list_entries(device_id)
    rk, person, period, op = body.get("register_key"), body.get("person"), body.get("period") or {"key": "all"}, body.get("op") or "total"
    st = reports.settings_of(ws, rk) if rk else {}
    if body.get("rate"):
        st = {**st, "rate": body["rate"], "wage": body.get("wage") or st.get("wage")}
    if op == "balance":
        r = calc.ledger(entries, rk, person, period, today())
        p = r["people"][0] if (person and r["people"]) else None
        res = p["balance"] if p else r["total_due"]
        formula = f"{calc.rupees(p['credit'])} − {calc.rupees(p['paid'])} = {calc.rupees(p['balance'])}" if p else r["formula"]
        return {"result": res, "formula": formula, "rows": r["rows"]}
    if op == "quantity":
        r = calc.quantity(entries, rk, person, period, today(), st.get("rate"))
        return {"result": r.get("value", r["qty"]), "formula": r.get("formula", f"{calc.format_in(r['qty'])} {r['unit']}"), "rows": r["rows"], "qty": r["qty"]}
    if op == "farmer":
        pay = next((x["key"] for x in ws.get("registers", []) if x.get("kind") == "payment"), None)
        r = calc.farmer_statement(entries, rk or "milk", pay, person, period, today(), st.get("rate"))
        return {"result": r["due"] if r["due"] is not None else r["qty"], "formula": r["formula"], "rows": r["rows"]}
    if op == "labour":
        r = calc.labour(entries, rk or "labour", person, period, today(), st)
        return {"result": r.get("total", r["man_days"]), "formula": r.get("formula", f"{calc.format_in(r['man_days'])} man-days"), "rows": r["rows"],
                "man_days": r["man_days"], "rule": r.get("rule")}
    if op == "maid":
        r = calc.maid(entries, rk or "maid", period, today(), st)
        return {"result": r.get("payable", r["absent"]), "formula": r.get("formula", f"{r['absent']} absent"), "rows": r["rows"], "absent": r["absent"]}
    if op in ("sum", "avg", "min", "max", "count"):
        res = calc.aggregate(entries, op, rk, body.get("field") or "amount", person, period, today())
        return {"result": res, "formula": f"{op}({body.get('field') or 'amount'}) = {calc.format_in(res) if res is not None else '-'}", "rows": calc.select(entries, rk, person, period, today())}
    r = calc.money_sum(entries, rk, person, period, today())
    return {"result": r["total"], "formula": r["formula"], "rows": r["rows"]}


# ------------------------------------------------------------------ reports (PDF / HTML)

def _report_data(body: dict) -> tuple[dict, dict]:
    device_id = body.get("device_id")
    ws = need_ws(device_id)
    rep = ws.get("report") or {}
    lang = (body.get("options") or {}).get("lang") or (rep.get("options") or {}).get("lang") or ws.get("lang")
    data = reports.build_report(ws, db.list_entries(device_id), report_type=body.get("report_type"), register_key=body.get("register_key"),
                                person=body.get("person"), period=body.get("period"), today=today(), lang=lang)
    theme = body.get("theme") or rep.get("theme") or "classic"
    options = {"accent": ws.get("color") or "#E8772E", **(rep.get("options") or {}), **(body.get("options") or {})}
    return data, {"theme": theme, "options": options, "template": None if body.get("theme") else rep.get("template")}


@app.post("/api/report.pdf")
def report_pdf(body: dict = Body(...)):
    data, look = _report_data(body)
    pdf = reports.render_pdf(data, look["theme"], look["options"], look["template"])
    return Response(pdf, media_type="application/pdf", headers={
        "Content-Disposition": disposition(data["filename"]), "X-Summary": quote(data.get("summary") or ""),
        "X-Formula": quote(data.get("formula") or ""), "X-Filename": quote(data["filename"]), "Access-Control-Expose-Headers": "X-Summary, X-Formula, X-Filename"})


@app.post("/api/report.html", response_class=HTMLResponse)
def report_html(body: dict = Body(...)):
    data, look = _report_data(body)
    return reports.render_html(data, look["theme"], look["options"], custom_template=look["template"])


@app.post("/api/report.json")
def report_json(body: dict = Body(...)):
    data, look = _report_data(body)
    return {"data": data, "look": {"theme": look["theme"], "options": look["options"], "custom": bool(look["template"])}}


THEME_WORDS = [
    (("rangeen", "rangin", "colourful", "colorful", "colour", "color", "रंगीन", "रंगीत", "modern", "मॉडर्न"), {"theme": "modern", "color": True}),
    (("simple", "saada", "sada", "plain", "classic", "साधा", "सादा", "सिंपल"), {"theme": "classic"}),
    (("compact", "chhota", "chota", "chhoti", "small", "chhote", "छोटा", "छोटे", "लहान"), {"theme": "compact"}),
    (("font bada", "bada font", "font badha", "font bade", "akshar bade", "bade akshar", "big text", "large text", "big font", "bujurg", "elderly",
      "फॉन्ट बड़ा", "फ़ॉन्ट बड़ा", "बड़े अक्षर", "अक्षर बड़े", "मोठे अक्षर", "मोठा फॉन्ट", "फॉन्ट मोठा", "बुजुर्ग"), {"theme": "bigtext"}),
    (("black", "kala", "kaala", "rang hatao", "no colour", "no color", "बिना रंग"), {"color": False}),
    (("logo lagao", "logo laga", "logo add", "logo dalo", "लोगो लगाओ", "लोगो लावा"), {"logo": True}),
    (("logo hatao", "logo remove", "no logo", "लोगो हटाओ", "लोगो काढा"), {"logo": False}),
    (("sirf total", "only total", "total hi", "summary", "फक्त एकूण", "सिर्फ टोटल", "सिर्फ कुल"), {"summary_only": True}),
    (("poora dikhao", "pura dikhao", "full", "sab dikhao", "पूरा दिखाओ", "सगळं दाखवा"), {"summary_only": False}),
    (("marathi", "मराठी"), {"lang": "mr"}), (("hindi", "हिंदी", "हिन्दी"), {"lang": "hi"}), (("english", "अंग्रेजी", "इंग्रजी"), {"lang": "en"}),
]


def theme_from_words(text: str) -> dict:
    t = " " + (text or "").lower() + " "
    out: dict = {}
    for words, patch in THEME_WORDS:
        if any(w in t for w in words):
            out.update(patch)
    return out


@app.post("/api/report/theme")
def report_theme(body: dict = Body(...)):
    """Switch built-in theme / toggles, or (with Gemini) make a sanitised custom template from a spoken instruction."""
    device_id = body.get("device_id")
    ws = need_ws(device_id)
    rep = dict(ws.get("report") or {"theme": "classic", "options": {}})
    rep.setdefault("options", {})
    if body.get("accept") and rep.get("pending_template"):
        rep["template"] = rep.pop("pending_template")
        db.update_config(device_id, {"report": rep})
        return {"ok": True, "report": rep, "custom": True}
    if body.get("reject"):
        rep.pop("pending_template", None)
        db.update_config(device_id, {"report": rep})
        return {"ok": True, "report": rep}
    patch = {}
    if body.get("theme") in reports.THEMES:
        patch["theme"] = body["theme"]
    patch.update({k: v for k, v in (body.get("options") or {}).items()})
    instr = body.get("instruction") or ""
    if instr:
        patch.update(theme_from_words(instr))
    if patch:
        if "theme" in patch:
            rep["theme"] = patch.pop("theme")
            rep.pop("template", None)
        rep["options"] = {**rep["options"], **patch}
        db.update_config(device_id, {"report": rep})
        return {"ok": True, "report": rep, "matched": True}
    if instr:
        try:
            html = gemini.design_template(instr, ws.get("lang") or "hi", (reports.BASE / "templates" / "report.html").read_text(encoding="utf-8"))
        except (gemini.AIKeyNotSet, gemini.AIError, ValueError) as e:
            err = "AI key not set" if isinstance(e, gemini.AIKeyNotSet) else str(e)
            return JSONResponse({"error": err, "themes": reports.THEMES}, status_code=503 if isinstance(e, gemini.AIKeyNotSet) else 502)
        safe = reports.sanitize_template(html)
        rep["pending_template"] = safe
        db.update_config(device_id, {"report": rep})
        return {"ok": True, "pending": True, "report": {k: v for k, v in rep.items() if k != "pending_template"}}
    return {"ok": True, "report": rep, "themes": reports.THEMES}


@app.post("/api/report/preview_pending", response_class=HTMLResponse)
def preview_pending(body: dict = Body(...)):
    data, look = _report_data(body)
    ws = need_ws(body["device_id"])
    tpl = (ws.get("report") or {}).get("pending_template")
    return reports.render_html(data, look["theme"], look["options"], custom_template=tpl)


# ------------------------------------------------------------------ dialogue rules (server mirror)

@app.post("/api/dialogue/next")
def dialogue_next(body: dict = Body(...)):
    ws = need_ws(body.get("device_id"))
    reg = reports.reg_of(ws, body.get("register_key")) or {}
    q = dialogue.next_question(body.get("action") or "bill", ws, reg, body.get("filled") or {}, db.list_entries(body["device_id"]))
    return {"next": q}


# ------------------------------------------------------------------ TTS

@app.get("/api/tts")
def speak(text: str = Query(..., max_length=600), lang: str = "hi"):
    audio, engine = tts.speak(text, lang)
    if not audio:
        return JSONResponse({"error": "tts unavailable", "engine": engine}, status_code=503)
    return Response(audio, media_type=tts.mime(audio), headers={"X-TTS-Engine": engine, "Cache-Control": "public, max-age=86400"})


# ------------------------------------------------------------------ agents (Gemini)

@app.post("/api/agent")
def agent_run(body: dict = Body(...)):
    """One utterance → Router → Scribe / Analyst / Planner / Architect. Executes the plan and returns a trace."""
    device_id = body.get("device_id") or ""
    need_ws(device_id)
    try:
        out = agents.run(device_id, (body.get("text") or "").strip()[:1000], body.get("lang") or "", body.get("history") or [])
    except (gemini.AIKeyNotSet, gemini.AIError, ValueError, KeyError, TypeError) as e:
        return ai_503(e)
    out["registers"] = (db.get_workspace(device_id) or {}).get("registers", [])
    return out


_BRIEF: dict[str, tuple[str, dict]] = {}


@app.post("/api/agent/brief")
def agent_brief(body: dict = Body(...)):
    device_id = body.get("device_id") or ""
    ws = need_ws(device_id)
    entries = db.list_entries(device_id)
    lang = body.get("lang") or ws.get("lang") or "hi"
    stamp = f"{today().isoformat()}|{len(entries)}|{lang}"
    if not body.get("refresh") and device_id in _BRIEF and _BRIEF[device_id][0] == stamp:
        return _BRIEF[device_id][1]
    try:
        out = agents.insights(ws, entries, lang)
    except (gemini.AIKeyNotSet, gemini.AIError, ValueError) as e:
        return ai_503(e)
    _BRIEF[device_id] = (stamp, out)
    return out


# ------------------------------------------------------------------ AI (optional)

@app.post("/api/ai/persona")
def ai_persona(body: dict = Body(...)):
    try:
        return gemini.persona_workspace(body.get("text") or "", body.get("lang") or "hi")
    except (gemini.AIKeyNotSet, gemini.AIError, ValueError) as e:
        return ai_503(e)


def _ai_data(device_id: str | None, data: dict | None) -> tuple[dict, list[dict]]:
    if device_id and db.get_workspace(device_id):
        ws = db.get_workspace(device_id)
        entries = db.list_entries(device_id)
        regs = [{k: r.get(k) for k in ("key", "kind", "label", "title", "moneyType", "defaultItem", "defaultPerson")} for r in ws.get("registers", [])]
        compact = [{"register": e["register"], "date": e["date"], "person": e["person"], "delta": e["delta"], **e["values"]} for e in entries[-1500:]]
        return {"business": ws.get("name"), "persona": ws.get("persona"), "today": today().isoformat(), "registers": regs,
                "settings": ws.get("settings"), "entries": compact}, entries
    return (data or {}), []


@app.post("/api/ai/ask")
def ai_ask(body: dict = Body(...)):
    data, entries = _ai_data(body.get("device_id"), body.get("data"))
    try:
        out = gemini.ask(body.get("question") or "", body.get("lang") or "hi", data)
    except (gemini.AIKeyNotSet, gemini.AIError, ValueError) as e:
        return ai_503(e)
    # Calculation safety: re-check simple aggregates with our own code.
    chk = (out or {}).get("check") or None
    if chk and entries and chk.get("op") in ("sum", "avg", "min", "max", "count"):
        mine = calc.aggregate(entries, chk["op"], chk.get("register"), chk.get("field") or "amount", chk.get("person"), {"key": chk.get("period") or "all"}, today())
        out["verified"] = mine is not None and out.get("value") is not None and abs(float(mine) - float(out["value"])) < 0.01
        if mine is not None and not out["verified"]:
            out["answer"] = f"{out.get('answer', '')} (✔ {calc.format_in(mine)})"
            out["value"] = mine
    return out


@app.post("/api/ai/parse")
def ai_parse(body: dict = Body(...)):
    ws = db.get_workspace(body.get("device_id") or "") or body.get("workspace") or {}
    try:
        return {"entries": gemini.parse_utterance(body.get("text") or "", body.get("lang") or ws.get("lang") or "hi", ws)}
    except (gemini.AIKeyNotSet, gemini.AIError, ValueError) as e:
        return ai_503(e)


# ------------------------------------------------------------------ static frontend

app.mount("/fonts", StaticFiles(directory=Path(__file__).resolve().parent / "fonts"), name="fonts")


@app.get("/", include_in_schema=False)
def index():
    return FileResponse(FRONTEND / "index.html", headers={"Cache-Control": "no-cache"})


class AppShellFiles(StaticFiles):
    """App files always revalidate (ETag), so a new deploy is never mixed with a stale cached CSS/JS."""

    def file_response(self, *args, **kwargs):
        res = super().file_response(*args, **kwargs)
        res.headers["Cache-Control"] = "no-cache"
        return res


app.mount("/", AppShellFiles(directory=FRONTEND, html=True), name="frontend")
