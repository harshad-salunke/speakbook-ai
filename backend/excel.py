"""SpeakBook AI — real .xlsx export (openpyxl): one sheet per register, columns per register kind, totals row."""
from __future__ import annotations

import io
import re

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter

from pdf_i18n import T
from reports import reg_label

FIELDS = ["chest", "waist", "sleeve", "length", "shoulder", "neck", "hip"]


def _columns(kind: str, lang: str) -> list[tuple[str, callable]]:
    d = lambda x: x["date"]
    p = lambda x: x.get("person") or ""
    v = lambda k: (lambda x: x["values"].get(k))
    if kind == "ledger":
        return [(T(lang, "date"), d), (T(lang, "name"), p), (T(lang, "credit"), lambda x: x["delta"] if (x.get("delta") or 0) > 0 else None),
                (T(lang, "paid"), lambda x: -x["delta"] if (x.get("delta") or 0) < 0 else None), (T(lang, "note"), v("note"))]
    if kind == "quantity":
        return [(T(lang, "date"), d), (T(lang, "name"), p), (T(lang, "item"), v("item")), (T(lang, "qty"), v("qty")), (T(lang, "unit"), v("unit")),
                (T(lang, "morning") + "/" + T(lang, "evening"), v("shift")), (T(lang, "fat"), v("fat")), (T(lang, "amount"), v("amount"))]
    if kind == "attendance":
        return [(T(lang, "date"), d), (T(lang, "name"), p), (T(lang, "headcount"), v("count")), (T(lang, "status"), v("status")),
                (T(lang, "hours"), v("hours")), (T(lang, "overtime"), v("overtime"))]
    if kind == "measure":
        return [(T(lang, "date"), d), (T(lang, "name"), p)] + [(f, (lambda f: lambda x: (x["values"].get("fields") or {}).get(f))(f)) for f in FIELDS]
    if kind == "order":
        return [(T(lang, "date"), d), (T(lang, "name"), p), (T(lang, "item"), v("item")), (T(lang, "delivery"), v("delivery")),
                (T(lang, "price"), v("price")), (T(lang, "advance"), v("advance")), (T(lang, "balance"), v("balance"))]
    return [(T(lang, "date"), d), (T(lang, "name"), p), (T(lang, "note"), v("note")), (T(lang, "amount"), v("amount")), (T(lang, "qty"), v("qty"))]


NUMERIC_HINTS = ("amount", "qty", "count", "price", "advance", "balance", "hours", "overtime", "fat")


def build_xlsx(ws: dict, entries: list[dict], register_key: str | None = None) -> bytes:
    lang = ws.get("lang") or "en"
    wb = Workbook()
    wb.remove(wb.active)
    regs = [r for r in ws.get("registers", []) if not register_key or r.get("key") == register_key] or ws.get("registers", [])
    head_fill = PatternFill("solid", fgColor="E8772E")
    for r in regs:
        title = re.sub(r"[\[\]\*\?/\\:]", " ", reg_label(ws, r["key"]))[:31] or r["key"]
        sh = wb.create_sheet(title)
        cols = _columns(r.get("kind", ""), lang)
        sh.append([c[0] for c in cols])
        for cell in sh[1]:
            cell.font = Font(bold=True, color="FFFFFF")
            cell.fill = head_fill
            cell.alignment = Alignment(horizontal="center")
        rows = [x for x in entries if x["register"] == r["key"]]
        for x in rows:
            sh.append([fn(x) for _, fn in cols])
        # totals row for numeric columns
        if rows:
            total_row = [T(lang, "total")] + [""] * (len(cols) - 1)
            for ci, (name, fn) in enumerate(cols):
                vals = [fn(x) for x in rows]
                if ci > 0 and vals and all(isinstance(v, (int, float)) or v is None for v in vals) and any(isinstance(v, (int, float)) for v in vals):
                    col = get_column_letter(ci + 1)
                    total_row[ci] = f"=SUM({col}2:{col}{len(rows) + 1})"
            sh.append(total_row)
            for cell in sh[sh.max_row]:
                cell.font = Font(bold=True)
        for ci in range(1, len(cols) + 1):
            letter = get_column_letter(ci)
            width = max(len(str(c.value or "")) for c in sh[letter]) + 3
            sh.column_dimensions[letter].width = min(max(width, 10), 40)
        sh.freeze_panes = "A2"
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()
