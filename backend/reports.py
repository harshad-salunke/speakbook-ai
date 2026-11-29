"""SpeakBook AI — PDF statements and bills.

Pipeline: entries → calc.py (all maths) → report data (tables, totals, formula) → HTML (Jinja2 template + CSS theme)
→ PDF. WeasyPrint renders the HTML (used in Docker; shapes Devanagari/Tamil/… correctly with Noto fonts).
If WeasyPrint's system libraries are missing (e.g. on Windows), fpdf2 + HarfBuzz text shaping draws the same data.
The design is only HTML/CSS: switching theme never touches calculation code.
"""
from __future__ import annotations

import io
import re
from datetime import date, datetime
from pathlib import Path

from jinja2 import Environment, FileSystemLoader, select_autoescape
from jinja2.sandbox import SandboxedEnvironment

import calc
from calc import format_in, rupees
from pdf_i18n import ALL_FONTS, FONT_FOR_LANG, T

BASE = Path(__file__).resolve().parent
FONTS = BASE / "fonts"
THEMES = ["classic", "modern", "compact", "bigtext"]

_env = Environment(loader=FileSystemLoader(BASE / "templates"), autoescape=select_autoescape(["html"]))


# ------------------------------------------------------------------ helpers

def reg_of(ws: dict, key: str | None) -> dict | None:
    for r in ws.get("registers", []):
        if r.get("key") == key:
            return r
    return None


def reg_label(ws: dict, key: str) -> str:
    r = reg_of(ws, key) or {}
    return r.get("label") or r.get("title") or key


def settings_of(ws: dict, key: str) -> dict:
    return (ws.get("settings") or {}).get(key) or {}


def dmy(iso: str | None) -> str:
    if not iso:
        return ""
    try:
        return datetime.strptime(iso[:10], "%Y-%m-%d").strftime("%d/%m/%Y")
    except ValueError:
        return iso


def period_text(period, rows: list[dict], today: date) -> str:
    key = (period or {}).get("key", "all") if isinstance(period, dict) else (period or "all")
    if key == "all":
        if not rows:
            return dmy(today.isoformat())
        ds = sorted(x["date"] for x in rows)
        return f"{dmy(ds[0])} – {dmy(ds[-1])}"
    s, e = calc.period_range(period, today)
    return f"{dmy(s)} – {dmy(e)}"


def report_type_for(ws: dict, r: dict) -> str:
    kind, persona = r.get("kind"), ws.get("persona")
    if kind == "ledger":
        return "customer_hisaab"
    if kind == "quantity":
        if persona == "milkcentre" or (persona == "dairy" and r.get("defaultItem") == "milk"):
            return "farmer_statement"
        if r.get("defaultItem") == "milk":
            return "milk_bill"
        return "material_statement"
    if kind == "attendance":
        return "maid_bill" if r.get("defaultPerson") else "labour_bill"
    if kind in ("measure", "order"):
        return "tailor_slip"
    if kind == "money":
        return "money_statement"
    if kind == "payment":
        return "payments_statement"
    return "register_statement"


def _status(v: dict, lang: str) -> str:
    st = v.get("status")
    if v.get("count"):
        return f"{T(lang, 'headcount')}: {format_in(v['count'])}"
    if st == "absent":
        return T(lang, "absent")
    if st == "half":
        return T(lang, "half_day")
    if st == "hours":
        return f"{format_in(v.get('hours'))} {T(lang, 'hours')}"
    s = T(lang, "present")
    if v.get("overtime"):
        s += f" + {T(lang, 'overtime')} {format_in(v['overtime'])} {T(lang, 'hours')}"
    return s


def _md(v: dict, lang: str) -> float:
    """Man-days of one attendance row (head count rows = count)."""
    if v.get("count"):
        return float(v["count"])
    return {"present": 1.0, "half": 0.5}.get(v.get("status"), 0.0)


# ------------------------------------------------------------------ build report data

def build_report(ws: dict, entries: list[dict], *, report_type: str | None = None, register_key: str | None = None,
                 person: str | None = None, period=None, today: date | None = None, lang: str | None = None) -> dict:
    today = today or date.today()
    lang = lang or ws.get("lang") or "en"
    r = reg_of(ws, register_key) or (ws.get("registers") or [{}])[0]
    rk = r.get("key")
    rtype = report_type or report_type_for(ws, r)
    st = settings_of(ws, rk)
    data = {
        "type": rtype, "lang": lang, "business": ws.get("name") or "SpeakBook AI", "register": rk, "register_label": reg_label(ws, rk),
        "person": person, "tables": [], "totals": [], "formula": "", "rule": "", "notes": [], "summary": "",
        "generated": T(lang, "generated"), "generated_on": dmy(today.isoformat()), "signature": T(lang, "signature"),
        "labels": {"period": T(lang, "period"), "formula": T(lang, "formula"), "name": T(lang, "name"), "rule": T(lang, "rule")},
    }
    full_lang = lang in ("en", "hi", "mr")
    title = T(lang, rtype) if full_lang and rtype in ("customer_hisaab", "farmer_statement", "labour_bill", "material_statement", "maid_bill",
                                        "milk_bill", "tailor_slip") and T(lang, rtype) != rtype else f"{reg_label(ws, rk)} — {T(lang, 'statement')}"
    data["title"] = title
    rows_for_period: list[dict] = []

    if rtype == "customer_hisaab":
        L = calc.ledger(entries, rk, person, period, today)
        rows_for_period = L["rows"]
        if person:
            run = calc.running_balance(calc.select(entries, rk, person, period, today))
            data["tables"].append({"columns": [T(lang, "date"), T(lang, "details"), T(lang, "credit"), T(lang, "paid"), T(lang, "balance")],
                                   "num_cols": [2, 3, 4],
                                   "rows": [[dmy(x["date"]), x["values"].get("note") or reg_label(ws, rk), rupees(x["credit"]) if x["credit"] else "",
                                             rupees(x["paid"]) if x["paid"] else "", rupees(x["balance"])] for x in run]})
            p = L["people"][0] if L["people"] else {"credit": 0, "paid": 0, "balance": 0}
            data["totals"] = [[T(lang, "credit"), rupees(p["credit"])], [T(lang, "paid"), rupees(p["paid"])], [T(lang, "due"), rupees(p["balance"])]]
            data["formula"] = f"{rupees(p['credit'])} − {rupees(p['paid'])} = {rupees(p['balance'])}"
            data["summary"] = f"{person}: {T(lang, 'credit')} {rupees(p['credit'])}, {T(lang, 'paid')} {rupees(p['paid'])}, {T(lang, 'balance')} {rupees(p['balance'])}"
        else:
            data["tables"].append({"columns": [T(lang, "name"), T(lang, "credit"), T(lang, "paid"), T(lang, "balance")], "num_cols": [1, 2, 3],
                                   "rows": [[p["person"], rupees(p["credit"]), rupees(p["paid"]), rupees(p["balance"])]
                                            for p in sorted(L["people"], key=lambda z: -z["balance"])]})
            data["totals"] = [[T(lang, "due"), rupees(L["total_due"])]]
            data["formula"] = L["formula"]
            data["summary"] = f"{T(lang, 'total')} {T(lang, 'due')}: {rupees(L['total_due'])}"

    elif rtype == "farmer_statement":
        pay = next((x for x in ws.get("registers", []) if x.get("kind") == "payment"), None)
        rate = st.get("rate")
        F = calc.farmer_statement(entries, rk, pay["key"] if pay else None, person, period, today, rate)
        rows_for_period = F["rows"]
        data["tables"].append({"columns": [T(lang, "date"), T(lang, "morning"), T(lang, "evening"), T(lang, "fat"), T(lang, "total")],
                               "num_cols": [1, 2, 3, 4],
                               "rows": [[dmy(d["date"]), format_in(d["morning"]) if d["morning"] else "", format_in(d["evening"]) if d["evening"] else "",
                                         format_in(d["fat"]) if d["fat"] else "", format_in(d["total"])] for d in F["day_rows"]]})
        data["totals"] = [[T(lang, "days"), str(F["days"])], [T(lang, "litres"), format_in(F["qty"])]]
        if F["avg_fat"]:
            data["totals"].append([T(lang, "fat") + " (avg)", format_in(F["avg_fat"])])
        if rate:
            data["totals"] += [[T(lang, "rate"), rupees(rate)], [T(lang, "amount"), rupees(F["value"])]]
            if pay:
                data["totals"] += [[T(lang, "paid"), rupees(F["paid"])], [T(lang, "due"), rupees(F["due"])]]
        else:
            data["notes"].append(f"{T(lang, 'rate')}: ?")
        data["formula"] = F["formula"]
        data["summary"] = f"{person or ''} {format_in(F['qty'])} L" + (f" × {rupees(rate)} = {rupees(F['value'])}" if rate else "")

    elif rtype == "milk_bill":
        rate = st.get("rate")
        Q = calc.quantity(entries, rk, None, period or {"key": "this_month"}, today, rate)
        rows_for_period = Q["rows"]
        data["tables"].append({"columns": [T(lang, "date"), T(lang, "litres")], "num_cols": [1],
                               "rows": [[dmy(x["date"]), format_in(x["values"].get("qty"))] for x in Q["rows"]]})
        data["totals"] = [[T(lang, "days"), str(len({x['date'] for x in Q['rows']}))], [T(lang, "litres"), format_in(Q["qty"])]]
        if rate:
            data["totals"] += [[T(lang, "rate"), rupees(rate)], [T(lang, "payable"), rupees(Q["value"])]]
        data["formula"] = Q.get("formula", f"{format_in(Q['qty'])} L")
        data["summary"] = data["formula"]

    elif rtype == "maid_bill":
        M = calc.maid(entries, rk, period, today, st)
        rows_for_period = M["rows"]
        data["person"] = person or r.get("defaultPerson")
        data["tables"].append({"columns": [T(lang, "absent_days"), T(lang, "date")], "num_cols": [],
                               "rows": [[str(i + 1), dmy(d)] for i, d in enumerate(M["absent_dates"])] or [["-", T(lang, "no_entries")]]})
        data["totals"] = [[T(lang, "days"), str(M["days_in_month"])], [T(lang, "absent_days"), str(M["absent"])],
                          [T(lang, "present_days"), format_in(M["present"])]]
        if M.get("salary"):
            data["totals"] += [[T(lang, "salary"), rupees(M["salary"])], [T(lang, "payable"), rupees(M["payable"])]]
        data["formula"] = M.get("formula", "")
        data["summary"] = data["formula"] or f"{M['absent']} {T(lang, 'absent_days')}"

    elif rtype == "labour_bill":
        Lb = calc.labour(entries, rk, person, period, today, st)
        rows_for_period = Lb["rows"]
        data["tables"].append({"columns": [T(lang, "date"), T(lang, "name"), T(lang, "status"), T(lang, "man_days")], "num_cols": [3],
                               "rows": [[dmy(x["date"]), x.get("person") or "—", _status(x["values"], lang), format_in(_md(x["values"], lang))]
                                        for x in Lb["rows"]]})
        data["totals"] = [[T(lang, "man_days"), format_in(Lb["man_days"])]]
        if Lb["hours"]:
            data["totals"].append([T(lang, "hours"), format_in(Lb["hours"])])
        if Lb["overtime"]:
            data["totals"].append([T(lang, "overtime"), format_in(Lb["overtime"]) + " h"])
        grand = 0.0
        if Lb.get("total") is not None:
            unit = T(lang, "per_hour") if st.get("wage_type") == "hourly" else T(lang, "per_day")
            data["totals"] += [[T(lang, "wage"), f"{rupees(Lb['wage'])} {unit}"], [T(lang, "amount"), rupees(Lb["total"])]]
            data["formula"] = Lb["formula"]
            data["rule"] = Lb.get("rule", "")
            grand += Lb["total"]
        # site statement: whole-site labour bill also lists material and expenses with a grand total
        if not person:
            for other in ws.get("registers", []):
                if other.get("kind") == "quantity":
                    Q = calc.quantity(entries, other["key"], None, period, today)
                    if Q["rows"]:
                        rates = (settings_of(ws, other["key"]).get("item_rates") or {})
                        rows, mat_total = [], 0.0
                        for it in Q["by_item"]:
                            rt = rates.get(calc.norm(it["item"]))
                            amt = it["amount"] or (calc.r2(rt * it["qty"]) if rt else 0)
                            mat_total += amt
                            rows.append([it["item"] or "-", format_in(it["qty"]), it["unit"], rupees(rt) if rt else "", rupees(amt) if amt else ""])
                        data["tables"].append({"title": reg_label(ws, other["key"]), "columns": [T(lang, "item"), T(lang, "qty"), T(lang, "unit"), T(lang, "rate"), T(lang, "amount")],
                                               "num_cols": [1, 3, 4], "rows": rows})
                        if mat_total:
                            data["totals"].append([reg_label(ws, other["key"]), rupees(mat_total)])
                            grand += mat_total
                if other.get("kind") == "money" and other.get("moneyType") == "expense":
                    M = calc.money_sum(entries, other["key"], None, period, today)
                    if M["rows"]:
                        data["tables"].append({"title": reg_label(ws, other["key"]), "columns": [T(lang, "date"), T(lang, "note"), T(lang, "amount")],
                                               "num_cols": [2], "rows": [[dmy(x["date"]), x["values"].get("note") or "", rupees(x["values"].get("amount"))] for x in M["rows"]]})
                        data["totals"].append([reg_label(ws, other["key"]), rupees(M["total"])])
                        grand += M["total"]
            if grand and len(data["totals"]) > 3:
                data["totals"].append([f"{T(lang, 'total')} (grand)", rupees(grand)])
        data["summary"] = (f"{person + ': ' if person else ''}{format_in(Lb['man_days'])} {T(lang, 'man_days')}" + (f", {Lb['formula']}" if Lb.get("formula") else ""))

    elif rtype == "material_statement":
        Q = calc.quantity(entries, rk, None, period, today)
        rows_for_period = Q["rows"]
        rates = st.get("item_rates") or {}
        rows, total = [], 0.0
        for x in Q["rows"]:
            v = x["values"]
            rt = rates.get(calc.norm(v.get("item")))
            amt = v.get("amount") or (calc.r2(rt * float(v.get("qty") or 0)) if rt else 0)
            total += amt or 0
            rows.append([dmy(x["date"]), v.get("item") or "-", format_in(v.get("qty")), v.get("unit") or "", rupees(rt) if rt else "", rupees(amt) if amt else ""])
        data["tables"].append({"columns": [T(lang, "date"), T(lang, "item"), T(lang, "qty"), T(lang, "unit"), T(lang, "rate"), T(lang, "amount")],
                               "num_cols": [2, 4, 5], "rows": rows})
        data["totals"] = [[f"{it['item'] or '-'} ({it['unit']})", format_in(it["qty"])] for it in Q["by_item"]]
        if total:
            data["totals"].append([T(lang, "total"), rupees(total)])
            data["formula"] = " + ".join(r[5] for r in rows if r[5]) + f" = {rupees(total)}"
        data["summary"] = ", ".join(f"{it['item']} {format_in(it['qty'])} {it['unit']}" for it in Q["by_item"])

    elif rtype == "tailor_slip":
        meas = calc.last_measure(entries, next((x["key"] for x in ws.get("registers", []) if x.get("kind") == "measure"), "measurements"), person)
        ordr = next((x["key"] for x in ws.get("registers", []) if x.get("kind") == "order"), "orders")
        payr = next((x["key"] for x in ws.get("registers", []) if x.get("kind") == "payment"), None)
        O = calc.orders(entries, ordr, payr, person, today)
        rows_for_period = calc.select(entries, None, person)
        if meas:
            data["tables"].append({"title": T(lang, "measurements"), "columns": [T(lang, "item"), "inch"], "num_cols": [1],
                                   "rows": [[FIELD_NAMES.get(lang, FIELD_NAMES["en"]).get(f, f), format_in(v)] for f, v in meas["fields"].items()]})
        if O["list"]:
            data["tables"].append({"title": T(lang, "order"), "columns": [T(lang, "item"), T(lang, "delivery"), T(lang, "price"), T(lang, "advance"), T(lang, "paid"), T(lang, "balance")],
                                   "num_cols": [2, 3, 4, 5],
                                   "rows": [[o.get("item") or "-", dmy(o.get("delivery")), rupees(o.get("price")), rupees(o.get("advance")), rupees(o.get("paid")), rupees(o["balance"])]
                                            for o in O["list"]]})
            bal = calc.r2(sum(o["balance"] for o in O["list"]))
            price = calc.r2(sum(float(o.get("price") or 0) for o in O["list"]))
            adv = calc.r2(sum(float(o.get("advance") or 0) for o in O["list"]))
            paid = O["list"][0]["paid"] if O["list"] else 0
            data["totals"] = [[T(lang, "price"), rupees(price)], [T(lang, "advance"), rupees(adv)], [T(lang, "paid"), rupees(paid)], [T(lang, "balance"), rupees(bal)]]
            data["formula"] = f"{rupees(price)} − {rupees(adv)} − {rupees(paid)} = {rupees(bal)}"
        data["summary"] = data["formula"] or (person or "")

    else:  # money / payments / generic
        M = calc.money_sum(entries, rk, person, period, today)
        rows_for_period = M["rows"]
        data["tables"].append({"columns": [T(lang, "date"), T(lang, "name"), T(lang, "note"), T(lang, "amount")], "num_cols": [3],
                               "rows": [[dmy(x["date"]), x.get("person") or "", x["values"].get("note") or "", rupees(x["values"].get("amount"))] for x in M["rows"]]})
        data["totals"] = [[T(lang, "total"), rupees(M["total"])]]
        data["formula"] = M["formula"]
        data["summary"] = f"{reg_label(ws, rk)}: {rupees(M['total'])}"

    data["period_text"] = period_text(period, rows_for_period, today)
    if not any(t["rows"] for t in data["tables"]):
        data["notes"].append(T(lang, "no_entries"))
    safe = re.sub(r"[^\w]+", "_", f"{person or data['register_label'] or 'report'}_{rtype}", flags=re.UNICODE).strip("_")
    data["filename"] = f"{safe}.pdf"
    return data


FIELD_NAMES = {
    "en": {"chest": "Chest", "waist": "Waist", "sleeve": "Sleeve", "length": "Length", "shoulder": "Shoulder", "neck": "Neck", "hip": "Hip"},
    "hi": {"chest": "छाती", "waist": "कमर", "sleeve": "बाह", "length": "लंबाई", "shoulder": "कंधा", "neck": "गला", "hip": "हिप"},
    "mr": {"chest": "छाती", "waist": "कंबर", "sleeve": "बाही", "length": "लांबी", "shoulder": "खांदा", "neck": "गळा", "hip": "सीट"},
}


# ------------------------------------------------------------------ HTML

def theme_css(theme: str) -> str:
    theme = theme if theme in THEMES else "classic"
    return (BASE / "themes" / f"{theme}.css").read_text(encoding="utf-8")


def font_faces(base_url: str) -> str:
    css = []
    for f in ALL_FONTS:
        for weight, suffix in ((400, "Regular"), (700, "Bold")):
            css.append(f"@font-face{{font-family:'{f}';src:url('{base_url}{f}-{suffix}.ttf');font-weight:{weight};}}")
    return "\n".join(css)


def _font_stack(lang: str) -> str:
    main = FONT_FOR_LANG.get(lang, "NotoSans")
    rest = [f for f in ALL_FONTS if f != main]
    return ", ".join(f"'{f}'" for f in [main, "NotoSans", *rest]) + ", sans-serif"


def render_html(data: dict, theme: str = "classic", options: dict | None = None, *, font_base: str = "/fonts/",
                custom_template: str | None = None) -> str:
    options = options or {}
    ctx = {"d": data, "css": theme_css(theme), "fonts": font_faces(font_base), "font_stack": _font_stack(data["lang"]),
           "opt": {"logo": options.get("logo", True), "color": options.get("color", True), "summary_only": options.get("summary_only", False),
                   "font_scale": float(options.get("font_scale", 1.0))},
           "rtl": data["lang"] == "ur", "accent": options.get("accent") or "#E8772E", "initial": (data["business"] or "S")[:1].upper()}
    if custom_template:
        env = SandboxedEnvironment(autoescape=True)
        return env.from_string(custom_template).render(**ctx)
    return _env.get_template("report.html").render(**ctx)


# ------------------------------------------------------------------ PDF

def pdf_engine() -> str:
    try:
        import weasyprint  # noqa: F401
        return "weasyprint"
    except Exception:  # missing Pango/GTK libraries on Windows etc.
        return "fpdf2"


def render_pdf(data: dict, theme: str = "classic", options: dict | None = None, custom_template: str | None = None) -> bytes:
    if pdf_engine() == "weasyprint":
        try:
            from weasyprint import HTML
            html = render_html(data, theme, options, font_base=FONTS.as_uri() + "/", custom_template=custom_template)
            return HTML(string=html, base_url=str(BASE)).write_pdf()
        except Exception:  # never fail a bill because of the HTML engine — draw it with fpdf2 instead
            pass
    return _render_fpdf(data, theme, options or {})


def _hex(c: str) -> tuple[int, int, int]:
    c = c.lstrip("#")
    return int(c[0:2], 16), int(c[2:4], 16), int(c[4:6], 16)


def _render_fpdf(data: dict, theme: str, options: dict) -> bytes:
    from fpdf import FPDF
    from fpdf.fonts import FontFace

    lang = data["lang"]
    scale = float(options.get("font_scale", 1.0)) * (1.35 if theme == "bigtext" else 0.9 if theme == "compact" else 1.0)
    colorful = options.get("color", True) and theme in ("modern", "bigtext", "classic")
    accent = _hex(options.get("accent") or "#E8772E") if colorful else (40, 40, 40)

    pdf = FPDF(format="A4")
    pdf.set_auto_page_break(True, margin=15)
    for f in ALL_FONTS:
        pdf.add_font(f, "", str(FONTS / f"{f}-Regular.ttf"))
        pdf.add_font(f, "B", str(FONTS / f"{f}-Bold.ttf"))
    main = FONT_FOR_LANG.get(lang, "NotoSans")
    pdf.set_fallback_fonts([f for f in ALL_FONTS if f != main], exact_match=False)
    pdf.set_text_shaping(True, direction="rtl" if lang == "ur" else None)
    pdf.add_page()
    W = pdf.w - pdf.l_margin - pdf.r_margin

    def font(size, bold=False):
        pdf.set_font(main, "B" if bold else "", size * scale)

    # header band
    if theme == "modern" and colorful:
        pdf.set_fill_color(*accent)
        pdf.rect(0, 0, pdf.w, 32 * scale, "F")
        pdf.set_text_color(255, 255, 255)
    else:
        pdf.set_text_color(*accent)
    font(18, True)
    pdf.cell(W, 10 * scale, data["business"], new_x="LMARGIN", new_y="NEXT")
    font(12, True)
    pdf.cell(W, 7 * scale, data["title"], new_x="LMARGIN", new_y="NEXT")
    pdf.set_text_color(30, 30, 30)
    pdf.set_fill_color(255, 255, 255)
    if theme == "modern" and colorful:
        pdf.set_y(max(pdf.get_y(), 32 * scale) + 3)
    else:
        pdf.ln(3)
    font(10)
    meta = f"{data['labels']['period']}: {data['period_text']}"
    if data.get("person"):
        meta = f"{data['labels']['name']}: {data['person']}    " + meta
    pdf.multi_cell(W, 6 * scale, meta, new_x="LMARGIN", new_y="NEXT")
    pdf.ln(2)

    if not options.get("summary_only"):
        for tb in data["tables"]:
            if tb.get("title"):
                font(11, True)
                pdf.cell(W, 7 * scale, tb["title"], new_x="LMARGIN", new_y="NEXT")
            if not tb["rows"]:
                continue
            font(9 if theme == "compact" else 10)
            head = FontFace(emphasis="BOLD", color=(255, 255, 255) if colorful else (0, 0, 0), fill_color=accent if colorful else (225, 225, 225))
            num_cols = set(tb.get("num_cols", []))
            align = tuple("RIGHT" if i in num_cols else "LEFT" for i in range(len(tb["columns"])))
            with pdf.table(headings_style=head, line_height=6.5 * scale, text_align=align, cell_fill_color=(248, 246, 242) if colorful else None,
                           cell_fill_mode="ROWS" if colorful else "NONE") as table:
                row = table.row()
                for c in tb["columns"]:
                    row.cell(str(c))
                for rr in tb["rows"]:
                    row = table.row()
                    for c in rr:
                        row.cell(str(c))
            pdf.ln(3)

    for n in data.get("notes", []):
        font(10)
        pdf.multi_cell(W, 6, n, new_x="LMARGIN", new_y="NEXT")

    if data["totals"]:
        pdf.ln(2)
        for i, (k, v) in enumerate(data["totals"]):
            last = i == len(data["totals"]) - 1
            font(12 if last else 11, last)
            if last and colorful:
                pdf.set_text_color(*accent)
            pdf.cell(W * 0.6, 7 * scale, str(k))
            pdf.cell(W * 0.4, 7 * scale, str(v), align="R", new_x="LMARGIN", new_y="NEXT")
            pdf.set_text_color(30, 30, 30)
    if data.get("formula"):
        pdf.ln(2)
        font(10, True)
        pdf.cell(W, 6, data["labels"]["formula"] + ":", new_x="LMARGIN", new_y="NEXT")
        font(10)
        pdf.multi_cell(W, 6 * scale, data["formula"], new_x="LMARGIN", new_y="NEXT")
    if data.get("rule"):
        font(8)
        pdf.multi_cell(W, 5, f"{data['labels']['rule']}: {data['rule']}", new_x="LMARGIN", new_y="NEXT")

    pdf.ln(14)
    font(10)
    pdf.cell(W, 6, "______________________", align="R", new_x="LMARGIN", new_y="NEXT")
    pdf.cell(W, 6, data["signature"], align="R", new_x="LMARGIN", new_y="NEXT")
    pdf.set_auto_page_break(False)
    pdf.set_y(-14)
    font(8)
    pdf.set_text_color(120, 120, 120)
    pdf.cell(W, 5, f"{data['generated']} · {data['generated_on']}", align="C")
    out = pdf.output()
    return bytes(out)


# ------------------------------------------------------------------ custom design (Gemini) sanitising

_BAD = [r"<\s*script[^>]*>.*?<\s*/\s*script\s*>", r"<\s*script[^>]*>", r"<\s*iframe[^>]*>.*?<\s*/\s*iframe\s*>", r"<\s*(object|embed|link|meta|base|form|input)[^>]*>"]


def sanitize_template(html: str) -> str:
    """Remove scripts, event handlers, external URLs and Jinja escapes to Python internals from an AI-made template."""
    s = html or ""
    for pat in _BAD:
        s = re.sub(pat, "", s, flags=re.I | re.S)
    s = re.sub(r"\son\w+\s*=\s*(\"[^\"]*\"|'[^']*'|[^\s>]+)", "", s, flags=re.I)
    s = re.sub(r"(href|src)\s*=\s*(\"|')\s*(https?:|//|javascript:|data:text)[^\"']*(\"|')", "", s, flags=re.I)
    s = re.sub(r"url\(\s*['\"]?\s*(https?:|//)[^)]*\)", "none", s, flags=re.I)
    s = re.sub(r"@import[^;]*;", "", s, flags=re.I)
    s = re.sub(r"javascript:", "", s, flags=re.I)
    # only allow plain variable access in Jinja: no attribute dunder tricks
    s = re.sub(r"__\w+__", "", s)
    return s
