"""SpeakBook AI — calculations (pure Python). Mirrors frontend/calc.js.

Every number in a PDF / spoken answer comes from here: sums, counts, averages, rate × quantity,
man-days × wage (daily / hourly / half day / overtime), pro-rata salary, balances — per person, item,
shift and period. Each result carries a human-readable formula so anyone can check it.
"""
from __future__ import annotations

import calendar
import unicodedata
from datetime import date, timedelta


def r2(x: float) -> float:
    return round(float(x) + 0.0, 2)


def norm(s: str | None) -> str:
    return unicodedata.normalize("NFC", (s or "")).replace("़", "").strip().lower()


# ------------------------------------------------------------------ number format

def format_in(n: float | int | None) -> str:
    """Indian grouping: 123456.5 → '1,23,456.5'."""
    if n is None:
        return "0"
    neg = n < 0
    n = abs(round(float(n), 2))
    s = f"{n:.2f}".rstrip("0").rstrip(".")
    whole, _, dec = s.partition(".")
    if len(whole) > 3:
        head, tail = whole[:-3], whole[-3:]
        groups = []
        while len(head) > 2:
            groups.insert(0, head[-2:])
            head = head[:-2]
        if head:
            groups.insert(0, head)
        whole = ",".join(groups) + "," + tail
    return ("-" if neg else "") + whole + (("." + dec) if dec else "")


def rupees(n: float | None) -> str:
    return "₹" + format_in(n or 0)


# ------------------------------------------------------------------ periods

def period_range(period: dict | str | None, today: date | None = None) -> tuple[str, str]:
    """[start, end] ISO dates. period = {'key': 'this_month'} | 'today' | {'key':'custom','from':1,'to':15}."""
    today = today or date.today()
    key = (period or {}).get("key", "all") if isinstance(period, dict) else (period or "all")
    if key == "today":
        return today.isoformat(), today.isoformat()
    if key == "yesterday":
        y = today - timedelta(days=1)
        return y.isoformat(), y.isoformat()
    if key == "this_week":
        s = today - timedelta(days=today.weekday())
        return s.isoformat(), today.isoformat()
    if key == "last_week":
        s = today - timedelta(days=today.weekday() + 7)
        return s.isoformat(), (s + timedelta(days=6)).isoformat()
    if key == "this_month":
        return today.replace(day=1).isoformat(), today.isoformat()
    if key == "last_month":
        e = today.replace(day=1) - timedelta(days=1)
        return e.replace(day=1).isoformat(), e.isoformat()
    if key == "custom" and isinstance(period, dict):
        y, m = today.year, today.month
        last = calendar.monthrange(y, m)[1]
        f, t = int(period.get("from", 1)), int(period.get("to", last))
        return date(y, m, max(1, min(f, last))).isoformat(), date(y, m, max(1, min(t, last))).isoformat()
    return "0000-01-01", "9999-12-31"


def select(entries: list[dict], register: str | None = None, person: str | None = None, period=None, today: date | None = None) -> list[dict]:
    s, e = period_range(period, today)
    pn = norm(person) if person else None
    return [x for x in entries
            if (not register or x["register"] == register) and s <= x["date"] <= e and (not pn or norm(x.get("person")) == pn)]


def people(entries: list[dict], register: str | None = None) -> list[str]:
    seen: dict[str, str] = {}
    for x in reversed(entries):
        if (not register or x["register"] == register) and x.get("person") and norm(x["person"]) not in seen:
            seen[norm(x["person"])] = x["person"]
    return list(seen.values())


# ------------------------------------------------------------------ ledger

def ledger(entries, register=None, person=None, period=None, today=None) -> dict:
    rows = select(entries, register, person, period, today)
    by: dict[str, dict] = {}
    for x in rows:
        k = x.get("person") or "?"
        p = by.setdefault(k, {"person": k, "credit": 0.0, "paid": 0.0, "balance": 0.0, "rows": []})
        d = x.get("delta") or 0
        if d >= 0:
            p["credit"] += d
        else:
            p["paid"] += -d
        p["balance"] = r2(p["credit"] - p["paid"])
        p["rows"].append(x)
    lst = list(by.values())
    total_due = r2(sum(max(0, p["balance"]) for p in lst))
    return {"people": lst, "total_due": total_due, "rows": rows,
            "formula": " + ".join(format_in(p["balance"]) for p in lst if p["balance"] > 0) + f" = {rupees(total_due)}"}


def running_balance(rows: list[dict]) -> list[dict]:
    bal = 0.0
    out = []
    for x in rows:
        d = x.get("delta") or 0
        bal = r2(bal + d)
        out.append({**x, "credit": d if d > 0 else 0, "paid": -d if d < 0 else 0, "balance": bal})
    return out


# ------------------------------------------------------------------ money

def money_sum(entries, register=None, person=None, period=None, today=None) -> dict:
    rows = select(entries, register, person, period, today)
    total = r2(sum(float(x["values"].get("amount") or 0) for x in rows))
    return {"total": total, "count": len(rows), "rows": rows,
            "formula": (" + ".join(format_in(x["values"].get("amount") or 0) for x in rows) + f" = {rupees(total)}") if 1 < len(rows) <= 8 else rupees(total)}


# ------------------------------------------------------------------ quantity

def quantity(entries, register=None, person=None, period=None, today=None, rate=None) -> dict:
    rows = select(entries, register, person, period, today)
    by_unit: dict[str, float] = {}
    by_item: dict[str, dict] = {}
    fat_sum = fat_n = 0
    amount = 0.0
    by_shift = {"morning": 0.0, "evening": 0.0}
    for x in rows:
        v = x["values"]
        q = float(v.get("qty") or 0)
        u = v.get("unit") or ""
        by_unit[u] = r2(by_unit.get(u, 0) + q)
        it = v.get("item") or ""
        bi = by_item.setdefault(it, {"item": it, "unit": u, "qty": 0.0, "amount": 0.0})
        bi["qty"] = r2(bi["qty"] + q)
        if v.get("amount"):
            bi["amount"] = r2(bi["amount"] + float(v["amount"]))
            amount += float(v["amount"])
        if v.get("fat"):
            fat_sum += float(v["fat"])
            fat_n += 1
        if v.get("shift"):
            by_shift[v["shift"]] = r2(by_shift.get(v["shift"], 0) + q)
    qty = r2(sum(by_unit.values()))
    unit = next(iter(by_unit), "")
    res = {"rows": rows, "qty": qty, "unit": unit, "by_unit": by_unit, "by_item": list(by_item.values()), "by_shift": by_shift,
           "count": len(rows), "avg_fat": r2(fat_sum / fat_n) if fat_n else None, "amount": r2(amount)}
    if rate:
        res["rate"] = rate
        res["value"] = r2(qty * float(rate))
        res["formula"] = f"{format_in(qty)} × {rupees(rate)} = {rupees(res['value'])}"
    return res


def farmer_statement(entries, milk_register="milk", pay_register="farmer_payments", person=None, period=None, today=None, rate=None) -> dict:
    q = quantity(entries, milk_register, person, period, today, rate)
    pay = money_sum(entries, pay_register, person, period, today) if pay_register else {"total": 0, "rows": []}
    value = q.get("value")
    due = r2(value - pay["total"]) if value is not None else None
    days: dict[str, dict] = {}
    for x in q["rows"]:
        d = days.setdefault(x["date"], {"date": x["date"], "morning": 0.0, "evening": 0.0, "fats": [], "total": 0.0})
        qty = float(x["values"].get("qty") or 0)
        sh = x["values"].get("shift") or "morning"
        d[sh] = r2(d.get(sh, 0) + qty)
        d["total"] = r2(d["total"] + qty)
        if x["values"].get("fat"):
            d["fats"].append(float(x["values"]["fat"]))
    day_rows = []
    for d in sorted(days.values(), key=lambda z: z["date"]):
        d["fat"] = r2(sum(d["fats"]) / len(d["fats"])) if d["fats"] else None
        day_rows.append(d)
    formula = f"{format_in(q['qty'])} L × {rupees(rate)} = {rupees(value)}" if rate else f"{format_in(q['qty'])} L"
    if rate and pay["total"]:
        formula += f"; {rupees(value)} − {rupees(pay['total'])} = {rupees(due)}"
    return {**q, "days": len(days), "day_rows": day_rows, "paid": pay["total"], "pay_rows": pay["rows"], "value": value, "due": due, "formula": formula}


# ------------------------------------------------------------------ attendance

def labour(entries, register="labour", person=None, period=None, today=None, settings: dict | None = None) -> dict:
    settings = settings or {}
    rows = select(entries, register, person, period, today)
    hpd = float(settings.get("hours_per_day") or 8)
    hf = float(settings.get("half_day_factor") or 0.5)
    full = half = 0
    hours = overtime = 0.0
    absent = headcount = 0
    by_person: dict[str, dict] = {}
    for x in rows:
        v = x["values"]
        p = x.get("person")
        tgt = by_person.setdefault(p, {"person": p, "full": 0, "half": 0, "hours": 0.0, "overtime": 0.0, "absent": 0}) if p else None
        if v.get("count"):
            full += float(v["count"])
            headcount += float(v["count"])
            continue
        st = v.get("status")
        if st == "absent":
            absent += 1
            if tgt: tgt["absent"] += 1
            continue
        if st == "half":
            half += 1
            if tgt: tgt["half"] += 1
        elif st == "hours":
            hours += float(v.get("hours") or 0)
            if tgt: tgt["hours"] += float(v.get("hours") or 0)
        elif st == "present":
            full += 1
            if tgt: tgt["full"] += 1
        if v.get("overtime"):
            overtime += float(v["overtime"])
            if tgt: tgt["overtime"] += float(v["overtime"])
    hourly = settings.get("wage_type") == "hourly"
    man_days = r2(full + half * hf + (0 if hourly else hours / hpd))
    res = {"rows": rows, "full": full, "half": half, "hours": hours, "overtime": overtime, "absent": absent, "headcount": headcount,
           "man_days": man_days, "by_person": list(by_person.values()), "hours_per_day": hpd}
    wage = settings.get("wage")
    if wage:
        wage = float(wage)
        parts, total = [], 0.0
        if hourly:
            all_h = r2(full * hpd + half * hpd * hf + hours + overtime)
            total = r2(all_h * wage)
            parts.append(f"{format_in(all_h)} h × {rupees(wage)}")
            res["rule"] = f"hourly: (full days × {format_in(hpd)}h + half days × {format_in(hpd * hf)}h + hours + overtime) × rate"
        else:
            if full:
                parts.append(f"{format_in(full)} × {rupees(wage)}"); total += full * wage
            if half:
                parts.append(f"{format_in(half)} × {rupees(wage * hf)}"); total += half * wage * hf
            if hours:
                parts.append(f"{format_in(hours)}h ÷ {format_in(hpd)} × {rupees(wage)}"); total += r2(hours / hpd) * wage
            if overtime:
                hr = r2(wage / hpd)
                parts.append(f"{format_in(overtime)}h OT × {rupees(hr)}"); total += overtime * hr
            total = r2(total)
            res["rule"] = f"daily: full day × rate, half day = rate × {format_in(hf)}, hours ÷ {format_in(hpd)} × rate"
        res["wage"] = wage
        res["total"] = total
        res["formula"] = f"{' + '.join(parts) or '0'} = {rupees(total)}"
    return res


def maid(entries, register="maid", period=None, today=None, settings: dict | None = None) -> dict:
    settings = settings or {}
    period = period if (period and (period.get("key") if isinstance(period, dict) else period) not in (None, "all")) else {"key": "this_month"}
    rows = select(entries, register, None, period, today)
    absent_dates = sorted({x["date"] for x in rows if x["values"].get("status") == "absent"})
    half_dates = sorted({x["date"] for x in rows if x["values"].get("status") == "half"})
    start, _ = period_range(period, today)
    y, m = int(start[:4]), int(start[5:7])
    dim = calendar.monthrange(y, m)[1]
    present = r2(dim - len(absent_dates) - len(half_dates) * 0.5)
    res = {"rows": rows, "absent": len(absent_dates), "half": len(half_dates), "present": present, "days_in_month": dim, "absent_dates": absent_dates}
    if settings.get("salary"):
        sal = float(settings["salary"])
        res["salary"] = sal
        res["payable"] = round(sal * present / dim)
        res["formula"] = f"{rupees(sal)} × {format_in(present)}/{dim} = {rupees(res['payable'])}"
    return res


# ------------------------------------------------------------------ tailoring

def last_measure(entries, register="measurements", person=None) -> dict | None:
    rows = [x for x in select(entries, register, person) if x["values"].get("fields")]
    if not rows:
        return None
    fields: dict = {}
    for x in rows:
        fields.update(x["values"]["fields"])
    return {"person": rows[-1].get("person"), "fields": fields, "date": rows[-1]["date"]}


def orders(entries, register="orders", pay_register="payments", person=None, today=None) -> dict:
    today = today or date.today()
    rows = select(entries, register, person)
    lst = []
    for x in rows:
        paid = money_sum(entries, pay_register, x.get("person"))["total"] if pay_register else 0
        v = x["values"]
        price, adv = float(v.get("price") or 0), float(v.get("advance") or 0)
        lst.append({**v, "person": x.get("person"), "date": x["date"], "id": x.get("id"), "paid": paid, "balance": r2(price - adv - paid)})
    upcoming = sorted([o for o in lst if o.get("delivery") and o["delivery"] >= today.isoformat()], key=lambda o: o["delivery"])
    return {"list": lst, "upcoming": upcoming}


# ------------------------------------------------------------------ generic aggregation (used to re-check AI answers)

def aggregate(entries, op: str, register=None, field="amount", person=None, period=None, today=None) -> float | None:
    rows = select(entries, register, person, period, today)
    vals = []
    for x in rows:
        v = x["values"].get(field) if field != "delta" else x.get("delta")
        if v is None and field == "amount":
            v = x.get("delta")
        try:
            if v is not None:
                vals.append(float(v))
        except (TypeError, ValueError):
            pass
    if op == "count":
        return float(len(rows))
    if not vals:
        return None
    return {"sum": r2(sum(vals)), "avg": r2(sum(vals) / len(vals)), "min": min(vals), "max": max(vals)}.get(op)
