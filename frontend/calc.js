// SpeakBook AI — calculations (offline). Mirrored in backend/calc.py for PDFs.
// Every total the assistant speaks is computed here — never only by AI — and comes with its formula.

import { periodRange, rupees, formatIN, normalize } from './parser.js';

const round2 = (n) => Math.round(n * 100) / 100;

/** Entries of a register (optionally a person) within a period. */
export function select(entries, { register, person, period, now } = {}) {
  const [s, e] = periodRange(period || 'all', now);
  const pn = person ? normalize(person) : null;
  return entries.filter((x) => (!register || x.register === register)
    && x.date >= s && x.date <= e
    && (!pn || (x.person && normalize(x.person) === pn)));
}

/** Distinct people in a register (most recent first). */
export function people(entries, register) {
  const seen = new Map();
  for (const x of [...entries].reverse()) {
    if ((!register || x.register === register) && x.person && !seen.has(normalize(x.person))) seen.set(normalize(x.person), x.person);
  }
  return [...seen.values()];
}

// ---------------------------------------------------------------- ledger (udhaar / jama)

export function ledger(entries, { register, person, period, now } = {}) {
  const rows = select(entries, { register, person, period, now });
  const by = {};
  for (const x of rows) {
    const k = x.person || '?';
    by[k] = by[k] || { person: k, credit: 0, paid: 0, balance: 0, rows: [] };
    if ((x.delta || 0) >= 0) by[k].credit += x.delta || 0; else by[k].paid += -x.delta;
    by[k].balance = round2(by[k].credit - by[k].paid);
    by[k].rows.push(x);
  }
  const list = Object.values(by);
  const totalDue = round2(list.reduce((s, p) => s + Math.max(0, p.balance), 0));
  return { people: list, totalDue, rows };
}

// ---------------------------------------------------------------- money (sales / expenses / income) and payments

export function moneySum(entries, opts = {}) {
  const rows = select(entries, opts);
  const total = round2(rows.reduce((s, x) => s + (Number(x.values.amount) || 0), 0));
  return { total, count: rows.length, rows, formula: rows.length > 1 && rows.length <= 6 ? `${rows.map((x) => formatIN(x.values.amount)).join(' + ')} = ${rupees(total)}` : rupees(total) };
}

// ---------------------------------------------------------------- quantities (milk, stock, material)

export function quantity(entries, opts = {}, rate = null) {
  const rows = select(entries, opts);
  const byUnit = {};
  const byItem = {};
  let fatSum = 0, fatN = 0, amount = 0;
  const byShift = { morning: 0, evening: 0 };
  for (const x of rows) {
    const v = x.values;
    const u = v.unit || '';
    byUnit[u] = round2((byUnit[u] || 0) + (Number(v.qty) || 0));
    const it = v.item || '';
    byItem[it] = byItem[it] || { item: it, unit: u, qty: 0, amount: 0 };
    byItem[it].qty = round2(byItem[it].qty + (Number(v.qty) || 0));
    if (v.amount) { byItem[it].amount += v.amount; amount += v.amount; }
    if (v.fat) { fatSum += v.fat; fatN++; }
    if (v.shift) byShift[v.shift] = round2((byShift[v.shift] || 0) + (Number(v.qty) || 0));
  }
  const units = Object.keys(byUnit);
  const qty = units.length === 1 ? byUnit[units[0]] : round2(Object.values(byUnit).reduce((s, q) => s + q, 0));
  const unit = units.length === 1 ? units[0] : (units[0] || '');
  const res = { rows, qty, unit, byUnit, byItem: Object.values(byItem), byShift, count: rows.length, avgFat: fatN ? round2(fatSum / fatN) : null, amount: round2(amount) };
  if (rate) { res.rate = rate; res.value = round2(qty * rate); res.formula = `${formatIN(qty)} × ${rupees(rate)} = ${rupees(res.value)}`; }
  return res;
}

/** Milk centre farmer statement: litres × rate − payments = due. */
export function farmerStatement(entries, { milkRegister = 'milk', payRegister = 'farmer_payments', person, period, now, rate }) {
  const q = quantity(entries, { register: milkRegister, person, period, now }, rate);
  const pay = moneySum(entries, { register: payRegister, person, period, now });
  const value = rate ? q.value : null;
  const due = value !== null ? round2(value - pay.total) : null;
  const days = new Set(q.rows.map((r) => r.date)).size;
  let formula = rate ? `${formatIN(q.qty)} L × ${rupees(rate)} = ${rupees(value)}` : `${formatIN(q.qty)} L`;
  if (rate && pay.total) formula += `; − ${rupees(pay.total)} = ${rupees(due)}`;
  return { ...q, days, paid: pay.total, payRows: pay.rows, value, due, formula };
}

// ---------------------------------------------------------------- attendance (labour, maid)

const daysInMonth = (iso) => { const [y, m] = iso.split('-').map(Number); return new Date(y, m, 0).getDate(); };

/**
 * Labour summary + bill. settings: {wage, wage_type: 'daily'|'hourly', hours_per_day=8, half_day_factor=0.5}.
 * Head-count entries ("12 mazdoor aaye") count as full man-days.
 */
export function labour(entries, opts = {}, settings = {}) {
  const rows = select(entries, opts);
  const hpd = settings.hours_per_day || 8;
  const hf = settings.half_day_factor || 0.5;
  let full = 0, half = 0, hours = 0, overtime = 0, absent = 0, headcount = 0;
  const byPerson = {};
  for (const x of rows) {
    const v = x.values;
    const p = x.person || null;
    if (p) byPerson[p] = byPerson[p] || { person: p, full: 0, half: 0, hours: 0, overtime: 0, absent: 0 };
    const tgt = p ? byPerson[p] : null;
    if (v.count) { full += v.count; headcount += v.count; continue; }
    if (v.status === 'absent') { absent++; if (tgt) tgt.absent++; continue; }
    if (v.status === 'half') { half++; if (tgt) tgt.half++; }
    else if (v.status === 'hours') { hours += v.hours || 0; if (tgt) tgt.hours += v.hours || 0; }
    else if (v.status === 'present') { full++; if (tgt) tgt.full++; }
    if (v.overtime) { overtime += v.overtime; if (tgt) tgt.overtime += v.overtime; }
  }
  const manDays = round2(full + half * hf + (settings.wage_type === 'hourly' ? 0 : hours / hpd));
  const res = { rows, full, half, hours, overtime, absent, headcount, manDays, byPerson: Object.values(byPerson), hoursPerDay: hpd };
  const wage = settings.wage;
  if (wage) {
    const parts = [];
    let total = 0;
    if (settings.wage_type === 'hourly') {
      const allHours = round2(full * hpd + half * hpd * hf + hours + overtime);
      total = round2(allHours * wage);
      parts.push(`${formatIN(allHours)} ${'h'} × ${rupees(wage)}`);
      res.rule = `hourly: (full days × ${hpd}h + half days × ${hpd * hf}h + hours + overtime) × rate`;
    } else {
      if (full) { parts.push(`${formatIN(full)} × ${rupees(wage)}`); total += full * wage; }
      if (half) { parts.push(`${formatIN(half)} × ${rupees(wage * hf)}`); total += half * wage * hf; }
      if (hours) { const d = round2(hours / hpd); parts.push(`${formatIN(hours)}h ÷ ${hpd} × ${rupees(wage)}`); total += d * wage; }
      if (overtime) { const hr = round2(wage / hpd); parts.push(`${formatIN(overtime)}h OT × ${rupees(hr)}`); total += overtime * hr; }
      total = round2(total);
      res.rule = `daily: full × rate, half day = rate × ${hf}, hours ÷ ${hpd} × rate`;
    }
    res.wage = wage; res.total = total;
    res.formula = `${parts.join(' + ') || '0'} = ${rupees(total)}`;
  }
  return res;
}

/** Maid / helper: absent days and pro-rata salary for the month. */
export function maid(entries, opts = {}, settings = {}, now = new Date()) {
  const rows = select(entries, { ...opts, now });
  const absentDates = new Set(rows.filter((x) => x.values.status === 'absent').map((x) => x.date));
  const halfDates = new Set(rows.filter((x) => x.values.status === 'half').map((x) => x.date));
  const [start] = periodRange(opts.period || 'this_month', now);
  const dim = daysInMonth(start);
  const absent = absentDates.size;
  const half = halfDates.size;
  const present = round2(dim - absent - half * 0.5);
  const res = { rows, absent, half, present, daysInMonth: dim, absentDates: [...absentDates].sort() };
  if (settings.salary) {
    res.salary = settings.salary;
    res.payable = Math.round(settings.salary * present / dim);
    res.formula = `${rupees(settings.salary)} × ${formatIN(present)}/${dim} = ${rupees(res.payable)}`;
  }
  return res;
}

// ---------------------------------------------------------------- tailoring

export function lastMeasure(entries, { register = 'measurements', person }) {
  const rows = select(entries, { register, person }).filter((x) => x.values.fields);
  if (!rows.length) return null;
  // merge: later entries override earlier fields
  const fields = {};
  for (const x of rows) Object.assign(fields, x.values.fields);
  return { person: rows[rows.length - 1].person, fields, date: rows[rows.length - 1].date };
}

export function orders(entries, { register = 'orders', payRegister = 'payments', person, now = new Date() } = {}) {
  const rows = select(entries, { register, person });
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString().slice(0, 10);
  const list = rows.map((x) => {
    const paid = moneySum(entries, { register: payRegister, person: x.person }).total;
    const price = x.values.price || 0, adv = x.values.advance || 0;
    return { ...x.values, person: x.person, date: x.date, id: x.id, paid, balance: round2(price - adv - paid) };
  });
  const upcoming = list.filter((o) => o.delivery && o.delivery >= today).sort((a, b) => a.delivery.localeCompare(b.delivery));
  return { list, upcoming };
}

/** Sum of any register for a quick total (records, money, payments). */
export function anyTotal(entries, opts = {}) {
  const rows = select(entries, opts);
  const amt = round2(rows.reduce((s, x) => s + (Number(x.values.amount) || 0), 0));
  const qty = round2(rows.reduce((s, x) => s + (Number(x.values.qty) || 0), 0));
  return { rows, amount: amt, qty, count: rows.length };
}
