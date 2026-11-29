"""API + calculation tests (pytest). Run: python -m pytest tests -q"""
from datetime import date
from io import BytesIO

import pytest
from fastapi.testclient import TestClient

import calc
import dialogue
import reports
from main import app

client = TestClient(app)
DEV = "test-device-1"
TODAY = date.today()
D = lambda day: TODAY.replace(day=day).isoformat()  # a date in the current month


def kirana_ws(device=DEV, lang="hi"):
    return {"device_id": device, "lang": lang, "persona": "kirana", "name": "Sai General Store", "color": "#E8772E",
            "registers": [{"key": "udhaar", "kind": "ledger", "label": "उधार"}, {"key": "stock", "kind": "quantity", "label": "स्टॉक"},
                          {"key": "sales", "kind": "money", "moneyType": "income", "label": "बिक्री"}], "settings": {}, "people": {}}


# ------------------------------------------------------------------ app starts with no keys

def test_health_without_keys():
    r = client.get("/api/health")
    assert r.status_code == 200
    assert r.json()["ok"] is True
    assert r.json()["ai"] == "key not set"


def test_index_serves_our_app():
    r = client.get("/")
    assert r.status_code == 200
    assert "SpeakBook AI" in r.text


def test_ai_endpoints_say_key_not_set():
    for path, body in (("/api/ai/ask", {"question": "x"}), ("/api/ai/persona", {"text": "photographer"}), ("/api/ai/parse", {"text": "x"})):
        r = client.post(path, json=body)
        assert r.status_code == 503
        assert r.json()["error"] == "AI key not set"


# ------------------------------------------------------------------ workspace + entries CRUD

def test_workspace_and_entries_crud():
    assert client.post("/api/workspace", json=kirana_ws()).status_code == 200
    ws = client.get("/api/workspace", params={"device_id": DEV}).json()
    assert ws["persona"] == "kirana" and ws["name"] == "Sai General Store"
    e1 = client.post("/api/entries", json={"device_id": DEV, "register_key": "udhaar", "kind": "ledger", "person": "Ramesh",
                                          "values": {"amount": 250, "direction": "credit"}, "delta": 250, "date": D(1)}).json()
    assert e1["id"] > 0
    client.post("/api/entries", json={"device_id": DEV, "entries": [
        {"register_key": "udhaar", "kind": "ledger", "person": "Ramesh", "values": {"amount": 100, "direction": "paid"}, "delta": -100, "date": D(1)},
        {"register_key": "sales", "kind": "money", "values": {"amount": 4500, "type": "income"}, "date": D(1)}]})
    lst = client.get("/api/entries", params={"device_id": DEV}).json()["entries"]
    assert len(lst) == 3
    r = client.post("/api/calc", json={"device_id": DEV, "register_key": "udhaar", "person": "Ramesh", "op": "balance"}).json()
    assert r["result"] == 150
    assert "₹250 − ₹100 = ₹150" in r["formula"]
    # undo
    client.post("/api/entries", json={"device_id": DEV, "register_key": "sales", "values": {"amount": 1}, "date": D(1)})
    assert client.delete("/api/entries/last", params={"device_id": DEV}).json()["deleted"]["values"]["amount"] == 1
    assert len(client.get("/api/entries", params={"device_id": DEV}).json()["entries"]) == 3
    people = client.get("/api/people", params={"device_id": DEV, "register_key": "udhaar"}).json()["people"]
    assert people[0]["name"] == "Ramesh"


def test_excel_export_opens():
    from openpyxl import load_workbook
    r = client.get("/api/export.xlsx", params={"device_id": DEV})
    assert r.status_code == 200
    wb = load_workbook(BytesIO(r.content))
    assert "उधार" in wb.sheetnames
    sh = wb["उधार"]
    assert sh["B2"].value == "Ramesh" and sh["C2"].value == 250
    assert str(sh.cell(sh.max_row, 3).value).startswith("=SUM(")


def test_customer_hisaab_pdf():
    r = client.post("/api/report.pdf", json={"device_id": DEV, "register_key": "udhaar", "person": "Ramesh", "period": {"key": "all"}})
    assert r.status_code == 200
    assert r.content[:4] == b"%PDF"
    assert len(r.content) > 2000
    from urllib.parse import unquote
    assert "₹150" in unquote(r.headers["X-Summary"])
    html = client.post("/api/report.html", json={"device_id": DEV, "register_key": "udhaar", "person": "Ramesh"}).text
    assert "ग्राहक हिसाब" in html and "Sai General Store" in html and "₹150" in html


def test_settings_by_voice_and_theme():
    client.post("/api/settings", json={"device_id": DEV, "register_key": "stock", "item_rates": {"cement": 380}})
    ws = client.get("/api/workspace", params={"device_id": DEV}).json()
    assert ws["settings"]["stock"]["item_rates"]["cement"] == 380
    r = client.post("/api/report/theme", json={"device_id": DEV, "instruction": "rangeen banao"}).json()
    assert r["report"]["theme"] == "modern"
    r = client.post("/api/report/theme", json={"device_id": DEV, "instruction": "sirf total dikhao"}).json()
    assert r["report"]["options"]["summary_only"] is True
    html = client.post("/api/report.html", json={"device_id": DEV, "register_key": "udhaar"}).text
    assert "<table>" not in html.split("totals")[0] or "summary" not in html  # tables hidden in summary-only mode
    # unknown design wish with no key → AI key not set + built-in themes offered
    r = client.post("/api/report/theme", json={"device_id": DEV, "instruction": "isko bill book jaisa banao upar naam bada"})
    assert r.status_code == 503 and "classic" in r.json()["themes"]
    client.post("/api/report/theme", json={"device_id": DEV, "theme": "classic", "options": {"summary_only": False}})


# ------------------------------------------------------------------ calculations vs. hand calculation

def E(reg, values, person=None, day=1, delta=None, kind=""):
    return {"register": reg, "values": values, "person": person, "date": D(day), "delta": delta, "kind": kind, "id": 0}


def test_calc_rate_x_qty_and_farmer_statement():
    entries = [E("milk", {"qty": 6, "shift": "morning", "fat": 4.2}, "Shankar", d) for d in range(1, 11)]
    entries += [E("milk", {"qty": 3.5, "shift": "evening", "fat": 4.0}, "Shankar", d) for d in range(1, 11)]
    entries += [E("farmer_payments", {"amount": 1000}, "Shankar", 5)]
    F = calc.farmer_statement(entries, "milk", "farmer_payments", "Shankar", {"key": "all"}, TODAY, 45)
    # hand: (6 + 3.5) × 10 = 95 L × 45 = 4275 − 1000 = 3275
    assert F["qty"] == 95 and F["value"] == 4275 and F["due"] == 3275 and F["days"] == 10
    assert F["avg_fat"] == 4.1
    assert "95 L × ₹45 = ₹4,275" in F["formula"]


def test_calc_labour_daily_half_hours_overtime():
    st = {"wage": 700, "wage_type": "daily", "hours_per_day": 8}
    ent = [E("labour", {"status": "present"}, "Ramesh", d) for d in range(1, 23)]
    ent += [E("labour", {"status": "half"}, "Ramesh", d) for d in (23, 24, 25)]
    L = calc.labour(ent, "labour", "Ramesh", {"key": "all"}, TODAY, st)
    # hand: 22 × 700 + 3 × 350 = 15400 + 1050 = 16450
    assert L["total"] == 16450
    assert L["formula"] == "22 × ₹700 + 3 × ₹350 = ₹16,450"
    ent2 = [E("labour", {"status": "hours", "hours": 6}, "Suresh", 2), E("labour", {"status": "present", "overtime": 2}, "Imran", 2)]
    L2 = calc.labour(ent2, "labour", None, {"key": "all"}, TODAY, st)
    # Suresh 6h ÷ 8 × 700 = 525; Imran 700 + 2h × 87.5 = 875; total 1400
    assert L2["total"] == 1400
    hourly = calc.labour(ent2, "labour", None, {"key": "all"}, TODAY, {"wage": 90, "wage_type": "hourly", "hours_per_day": 8})
    # (8 + 6 + 2) h × 90 = 1440
    assert hourly["total"] == 1440
    heads = [E("labour", {"count": 12}, None, 1), E("labour", {"count": 20}, None, 2), E("labour", {"count": 20}, None, 3)]
    assert calc.labour(heads, "labour", None, {"key": "all"}, TODAY, {"wage": 700})["total"] == 36400


def test_calc_maid_pro_rata():
    import calendar
    dim = calendar.monthrange(TODAY.year, TODAY.month)[1]
    ent = [E("maid", {"status": "absent"}, "Bai", 1), E("maid", {"status": "absent"}, "Bai", 2)]
    M = calc.maid(ent, "maid", {"key": "this_month"}, TODAY, {"salary": 3000})
    assert M["absent"] == 2
    assert M["payable"] == round(3000 * (dim - 2) / dim)


def test_calc_periods_and_format():
    assert calc.format_in(1234567) == "12,34,567"
    assert calc.format_in(36400) == "36,400"
    assert calc.period_range({"key": "this_month"}, date(2026, 11, 25)) == ("2026-11-01", "2026-11-25")
    assert calc.period_range({"key": "last_month"}, date(2026, 11, 25)) == ("2026-10-01", "2026-10-31")
    assert calc.period_range({"key": "this_week"}, date(2026, 11, 25)) == ("2026-11-23", "2026-11-25")
    assert calc.period_range({"key": "custom", "from": 1, "to": 15}, date(2026, 11, 25)) == ("2026-11-01", "2026-11-15")


# ------------------------------------------------------------------ every persona PDF renders (Devanagari etc.)

PERSONA_CASES = {
    "milkcentre": ([{"key": "milk", "kind": "quantity", "label": "दूध", "defaultItem": "milk", "personField": True},
                    {"key": "farmer_payments", "kind": "payment", "label": "किसान भुगतान"}],
                   [E("milk", {"qty": 6, "shift": "morning", "fat": 4.2, "unit": "litre"}, "शंकर", 1), E("farmer_payments", {"amount": 100}, "शंकर", 2)],
                   {"milk": {"rate": 45}}, "milk", "शंकर", "₹170"),
    "construction": ([{"key": "labour", "kind": "attendance", "label": "मजदूर हाज़िरी", "mode": "both"},
                      {"key": "material", "kind": "quantity", "label": "माल"}, {"key": "expenses", "kind": "money", "moneyType": "expense", "label": "खर्चा"}],
                     [E("labour", {"count": 12}, None, 1), E("material", {"qty": 40, "unit": "bag", "item": "Cement"}, None, 1),
                      E("expenses", {"amount": 800, "note": "Diesel"}, None, 1)],
                     {"labour": {"wage": 700, "wage_type": "daily"}, "material": {"item_rates": {"cement": 380}}}, "labour", None, "₹8,400"),
    "household": ([{"key": "milk", "kind": "quantity", "label": "दूध", "defaultItem": "milk"},
                   {"key": "maid", "kind": "attendance", "label": "बाई की हाज़िरी", "defaultPerson": "Bai", "mode": "people"}],
                  [E("milk", {"qty": 2, "unit": "litre"}, None, 1), E("maid", {"status": "absent"}, "Bai", 1)],
                  {"milk": {"rate": 60}, "maid": {"salary": 3000}}, "maid", None, "₹3,000"),
    "tailor": ([{"key": "measurements", "kind": "measure", "label": "नाप"}, {"key": "orders", "kind": "order", "label": "ऑर्डर"},
                {"key": "payments", "kind": "payment", "label": "पेमेंट"}],
               [E("measurements", {"fields": {"chest": 34, "waist": 28}}, "मीना", 1),
                E("orders", {"item": "Blouse", "price": 500, "advance": 200, "delivery": D(28)}, "मीना", 1)],
               {}, "orders", "मीना", "₹300"),
}


@pytest.mark.parametrize("persona", list(PERSONA_CASES))
def test_persona_pdfs(persona):
    regs, entries, settings, rk, person, expect = PERSONA_CASES[persona]
    ws = {"persona": persona, "name": "टेस्ट दुकान", "lang": "hi", "registers": regs, "settings": settings}
    data = reports.build_report(ws, entries, register_key=rk, person=person, period={"key": "all"}, today=TODAY)
    flat = " ".join(str(v) for t in data["totals"] for v in t) + " " + data["formula"]
    assert expect in flat, (persona, data["totals"], data["formula"])
    pdf = reports.render_pdf(data, "modern", {"accent": "#1565C0"})
    assert pdf[:4] == b"%PDF" and len(pdf) > 2000
    html = reports.render_html(data, "bigtext")
    assert "टेस्ट दुकान" in html


def test_pdf_in_other_scripts():
    for lang, name in (("ta", "ரமேஷ்"), ("bn", "রমেশ"), ("te", "రమేష్"), ("gu", "રમેશ"), ("ur", "رمیش"), ("ml", "രമേശ്")):
        ws = {"persona": "kirana", "name": name + " Store", "lang": lang, "registers": [{"key": "udhaar", "kind": "ledger", "label": name}]}
        data = reports.build_report(ws, [E("udhaar", {"amount": 250}, name, 1, delta=250)], register_key="udhaar", person=name, today=TODAY)
        assert reports.render_pdf(data)[:4] == b"%PDF"


def test_sanitize_ai_template():
    bad = '<div onclick="x()">{{ d.business }}</div><script>alert(1)</script><img src="https://evil.com/x.png"><style>@import url(http://x);</style>{{ "".__class__ }}'
    s = reports.sanitize_template(bad)
    assert "<script" not in s and "onclick" not in s and "evil.com" not in s and "@import" not in s and "__class__" not in s
    assert "{{ d.business }}" in s


# ------------------------------------------------------------------ dialogue rules (server mirror)

def test_dialogue_rules():
    ws = {"lang": "hi", "persona": "construction", "settings": {}}
    reg = {"key": "labour", "kind": "attendance"}
    ent = [E("labour", {"status": "present"}, p, 1) for p in ("रमेश", "सुरेश", "इमरान")]
    q = dialogue.next_question("bill", ws, reg, {}, ent)
    assert q["slot"] == "person" and "सबका" in q["question"] and "रमेश" in q["question"]
    q = dialogue.next_question("bill", ws, reg, {"person": "रमेश"}, ent)
    assert q["question"] == "रेट घंटे का है या पूरे दिन का?"
    assert dialogue.next_question("bill", {**ws, "settings": {"labour": {"wage": 700, "wage_type": "daily"}}}, reg, {"person": "रमेश"}, ent) is None
    r = client.post("/api/dialogue/next", json={"device_id": DEV, "action": "entry", "register_key": "udhaar", "filled": {"amount": 250}}).json()
    assert r["next"]["slot"] == "person"


def test_tts_endpoint_returns_audio_or_clear_error():
    r = client.get("/api/tts", params={"text": "नमस्ते", "lang": "hi"})
    assert r.status_code in (200, 503)
    if r.status_code == 200:
        assert r.headers["content-type"] in ("audio/mpeg", "audio/wav")


def test_reset_workspace():
    client.post("/api/workspace", json=kirana_ws("dev-reset"))
    client.delete("/api/workspace", params={"device_id": "dev-reset"})
    assert client.get("/api/workspace", params={"device_id": "dev-reset"}).status_code == 404


def test_agent_without_key_falls_back_cleanly():
    client.post("/api/workspace", json=kirana_ws("dev-agent"))
    r = client.post("/api/agent", json={"device_id": "dev-agent", "text": "Ramesh ko 500 udhaar", "lang": "hi"})
    assert r.status_code == 503 and r.json()["ai"] == "key not set"  # the app then uses its offline rules engine


def test_patch_entry_marks_task_done():
    client.post("/api/workspace", json=kirana_ws("dev-task"))
    e = client.post("/api/entries", json={"device_id": "dev-task", "register_key": "tasks", "kind": "task", "values": {"title": "Call Sharma ji", "done": False}}).json()
    r = client.patch(f"/api/entries/{e['id']}", json={"device_id": "dev-task", "values": {"done": True}})
    assert r.status_code == 200 and r.json()["values"] == {"title": "Call Sharma ji", "done": True}
