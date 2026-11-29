// SpeakBook AI — engine: route an utterance to entries / questions / actions / settings.
// Pure functions (no DOM, no network) so they run in the browser and in node tests.

import {
  analyze, has, hasAny, idxOf, allIdx, unknownIdx, numberNear, numberBefore, normalize, displayName, stripNameSuffix,
  detectPeriod, entryDate, futureDate, rupees, formatIN, shortDate, isoDate, sameName, firstNameMatches,
} from './parser.js';
import { t, periodLabel, unitLabel, fieldLabel, joinChoices } from './i18n.js';
import { registerTitle } from './templates.js';
import * as calc from './calc.js';

const UNIT_CONCEPTS = { u_litre: 'litre', u_kg: 'kg', u_gram: 'gram', u_bag: 'bag', u_piece: 'piece', u_dozen: 'dozen', u_truck: 'truck', u_brass: 'brass', u_packet: 'packet' };
const MEASURE_FIELDS = { m_chest: 'chest', m_waist: 'waist', m_sleeve: 'sleeve', m_length: 'length', m_shoulder: 'shoulder', m_neck: 'neck', m_hip: 'hip' };
const MEASURE_RANGE = { chest: [20, 60], waist: [18, 60], sleeve: [3, 30], length: [8, 60], shoulder: [10, 25], neck: [10, 24], hip: [24, 70] };

export const reg = (ws, key) => ws.registers.find((r) => r.key === key);
const regOfKind = (ws, kind) => ws.registers.find((r) => r.kind === kind);
const settingsOf = (ws, key) => (ws.settings && ws.settings[key]) || {};

// ---------------------------------------------------------------- people

/** All known names in the workspace (from entries + saved contacts). */
export function knownPeople(ws, entries, register) {
  const list = calc.people(entries, register);
  if (!register) for (const n of Object.keys(ws.people || {})) if (!list.some((x) => normalize(x) === normalize(n))) list.push(ws.people[n].name || n);
  return list;
}

/** Match a spoken name against known people. → {name} | {ambiguous:[...]} | {name, isNew:true} */
export function resolvePerson(spoken, ws, entries, register) {
  if (!spoken) return null;
  const sp = normalize(spoken);
  const all = knownPeople(ws, entries);
  const exact = all.filter((p) => normalize(p) === sp);
  if (exact.length) return { name: exact[0] };
  const same = all.filter((p) => sameName(p, spoken) && normalize(p).split(' ').length <= sp.split(' ').length);
  if (same.length === 1) return { name: same[0] };
  const first = sp.split(' ')[0];
  const byFirst = all.filter((p) => firstNameMatches(first, p) || (sp.length >= 3 && normalize(p).startsWith(sp)));
  if (byFirst.length === 1) return { name: byFirst[0] };
  if (byFirst.length > 1) {
    const full = byFirst.filter((p) => sameName(p, spoken) && normalize(p).split(' ').length === sp.split(' ').length);
    if (full.length === 1) return { name: full[0] };
    return { ambiguous: byFirst };
  }
  return { name: displayName(spoken), isNew: true };
}

/** Pick one of the offered choices from an answer ("रमेश का", "Joshi", "pehla"). */
export function pickChoice(text, choices = []) {
  const a = analyze(text);
  const toks = a.tokens.filter((tk, i) => a.tags[i].size === 0 || !a.tags[i].has('particle'));
  const wordHit = (w) => toks.some((tk) => tk === w || firstNameMatches(stripNameSuffix(tk, [w]), w) || (w.length >= 3 && tk.startsWith(w)));
  const full = choices.filter((c) => normalize(c).split(' ').every(wordHit));
  if (full.length === 1) return full[0];
  const any = choices.filter((c) => normalize(c).split(' ').some(wordHit));
  if (any.length === 1) return any[0];
  // last name only ("Joshi")
  const last = choices.filter((c) => { const w = normalize(c).split(' '); return w.length > 1 && wordHit(w[w.length - 1]); });
  if (last.length === 1) return last[0];
  return null;
}

/** Name tokens = first run of unknown words (max 2), with glued suffixes stripped. */
function nameFrom(a, ws, entries, skip = new Set()) {
  const unk = unknownIdx(a).filter((i) => !skip.has(i));
  if (!unk.length) return null;
  const run = [unk[0]];
  if (unk[1] === unk[0] + 1) run.push(unk[1]);
  const known = knownPeople(ws, entries);
  const words = run.map((i) => stripNameSuffix(a.tokens[i], known));
  return { text: words.join(' '), idx: run };
}

/** Find a known person mentioned anywhere in a question. */
function mentionedPerson(a, ws, entries) {
  const known = knownPeople(ws, entries);
  for (let i = 0; i < a.tokens.length; i++) {
    if (a.numIndex[i] >= 0) continue;
    const free = a.tags[i].size === 0;
    const base = stripNameSuffix(a.tokens[i], known);
    const hits = known.filter((p) => { const np = normalize(p); return np === base || np.split(' ')[0] === base || (free && (firstNameMatches(base, p) || (base.length >= 3 && np.startsWith(base)))); });
    if (hits.length === 1) return { name: hits[0] };
    if (hits.length > 1) {
      const two = hits.filter((p) => normalize(p).split(' ').every((w) => a.tokens.some((tk) => tk === w || firstNameMatches(tk, w))));
      if (two.length === 1) return { name: two[0] };
      return { ambiguous: hits };
    }
  }
  const n = nameFrom(a, ws, entries);
  return n ? { name: displayName(n.text), unknown: true } : null;
}

// ---------------------------------------------------------------- routing

function scoreRegister(a, r) {
  let s = 0;
  for (const c of r.concepts || []) if (has(a, c)) s += 3;
  for (const w of r.words || []) if (a.tokens.some((tk) => tk === w || (w.length >= 4 && tk.startsWith(w))) || (` ${a.norm} `).includes(` ${w} `)) s += 3;
  const unit = Object.keys(UNIT_CONCEPTS).some((c) => has(a, c));
  switch (r.kind) {
    case 'ledger': if (has(a, 'credit') || has(a, 'paid')) s += 2; if (unknownIdx(a).length && a.nums.length) s += 1; break;
    case 'quantity': if (unit) s += 2; if (hasAny(a, ['fat', 'morning', 'evening'])) s += 1; break;
    case 'attendance':
      if (hasAny(a, ['labourer', 'maid'])) s += 2;
      if (has(a, 'absent') || (has(a, 'neg') && has(a, 'present'))) s += 2;
      if (has(a, 'present')) s += 1;
      if (hasAny(a, ['hour', 'halfday', 'overtime', 'fullday'])) s += 1;
      break;
    case 'money': if (hasAny(a, ['expense', 'sales', 'income'])) s += 1; break;
    case 'payment': if (has(a, 'paid')) s += 1; break;
    case 'order': if (has(a, 'garment')) s += 1; break;
    default: break;
  }
  return s;
}

function rankRegisters(a, ws) {
  return ws.registers.map((r) => ({ r, s: scoreRegister(a, r) })).sort((x, y) => y.s - x.s);
}

// ---------------------------------------------------------------- clause splitting

/**
 * Split one sentence into clauses, one per entry.
 * "X aur Y" splits when Y can stand alone; a comma splits only when the next part clearly belongs to a
 * different register ("Aaj 12 mazdoor aaye, cement 40 bori" → 2; "Meena, chhati 34, kamar 28" → 1).
 */
export function splitClauses(text, ws) {
  const chunks = String(text).split(/[,،]/).map((s) => s.trim()).filter(Boolean);
  const pieces = [];
  for (const ch of chunks) splitOnConj(ch).forEach((s, i) => pieces.push({ text: String(s), conj: i > 0 }));
  const groups = [];
  for (const p of pieces) {
    const pa = analyze(p.text);
    const g = groups[groups.length - 1];
    if (g) {
      const top = rankRegisters(pa, ws)[0];
      const gtop = rankRegisters(analyze(g.text), ws)[0];
      const standsAlone = pa.nums.length > 0 || (hasAny(pa, ['absent', 'present', 'halfday', 'fullday']) && unknownIdx(pa).length > 0);
      const startNew = p.conj ? standsAlone : (pa.nums.length > 0 && top.s > 0 && gtop.s > 0 && top.r.key !== gtop.r.key);
      if (!startNew) { g.text += ` ${p.text}`; continue; }
    }
    groups.push({ text: p.text });
  }
  return groups.map((g) => g.text);
}

function splitOnConj(chunk) {
  const a = analyze(chunk);
  const res = [];
  let cur = [];
  a.tokens.forEach((tk, i) => {
    if (a.tags[i].has('conj') && cur.length) { res.push(cur.join(' ')); cur = []; } else cur.push(tk);
  });
  if (cur.length) res.push(cur.join(' '));
  return res;
}

// ---------------------------------------------------------------- entry extraction

function amountFrom(a, exclude = new Set()) {
  const mi = allIdx(a, 'money');
  for (const m of mi) { const k = numberNear(a, m, { maxDist: 2, exclude }); if (k !== null) return k; }
  let best = null;
  a.nums.forEach((n, k) => { if (!exclude.has(k) && (best === null || n.value > a.nums[best].value)) best = k; });
  return best;
}

/** Extract one entry for a register from a clause. */
export function extractEntry(text, r, ws, entries, ctx = {}) {
  const a = analyze(text);
  const now = ctx.now || new Date();
  const lang = ws.lang;
  const e = { register: r.key, kind: r.kind, date: entryDate(a, now, lang), person: null, values: {}, delta: null, missing: [], invalid: [], unclear: [], text: String(text) };
  const setPerson = (n) => {
    if (!n) return;
    const res = resolvePerson(n.text, ws, entries, r.key);
    if (res.ambiguous) { e.missing.push('person'); e.choices = res.ambiguous; } else { e.person = res.name; e.newPerson = !!res.isNew; }
  };

  switch (r.kind) {
    case 'ledger': {
      setPerson(nameFrom(a, ws, entries));
      const k = amountFrom(a);
      if (k === null) e.missing.push('amount'); else e.values.amount = a.nums[k].value;
      if (has(a, 'paid')) e.values.direction = 'paid';
      else if (has(a, 'credit')) e.values.direction = 'credit';
      else e.missing.push('direction');
      if (!e.person && !e.missing.includes('person')) e.missing.unshift('person');
      if (e.values.amount !== undefined && e.values.direction) e.delta = e.values.direction === 'paid' ? -e.values.amount : e.values.amount;
      if (e.values.amount > 1000000) e.invalid.push('amount');
      break;
    }
    case 'payment': {
      setPerson(nameFrom(a, ws, entries));
      const k = amountFrom(a);
      if (k === null) e.missing.push('amount'); else e.values.amount = a.nums[k].value;
      if (!e.person && !e.missing.includes('person')) e.missing.unshift('person');
      if (e.values.amount > 1000000) e.invalid.push('amount');
      break;
    }
    case 'money': {
      const k = amountFrom(a);
      if (k === null) e.missing.push('amount'); else e.values.amount = a.nums[k].value;
      e.values.type = r.moneyType || 'expense';
      const note = unknownIdx(a).map((i) => a.tokens[i]).join(' ');
      if (note) e.values.note = displayName(note);
      if (e.values.amount > 10000000) e.invalid.push('amount');
      break;
    }
    case 'record': {
      const n = nameFrom(a, ws, entries);
      if (n) e.person = displayName(n.text);
      const k = amountFrom(a);
      if (k !== null) e.values.amount = a.nums[k].value;
      if (!a.nums.length && !n) e.missing.push('amount');
      break;
    }
    case 'quantity': {
      // quantity = number right before a unit word, else first number not used for fat/rate
      let unit = null;
      for (const [c, u] of Object.entries(UNIT_CONCEPTS)) if (has(a, c)) { unit = u; break; }
      const used = new Set();
      const fi = idxOf(a, 'fat');
      if (fi >= 0) {
        const fk = numberNear(a, fi, { after: false, maxDist: 2 });
        if (fk !== null && a.nums[fk].start > fi) { e.values.fat = a.nums[fk].value; used.add(fk); }
        else if (fk !== null && a.nums[fk].value < 15) { e.values.fat = a.nums[fk].value; used.add(fk); }
        else e.unclear.push('fat');
      }
      let qk = numberBefore(a, Object.keys(UNIT_CONCEPTS));
      if (qk === null || used.has(qk)) qk = a.nums.findIndex((n, k) => !used.has(k)); if (qk === -1) qk = null;
      if (qk === null) e.missing.push('qty'); else { e.values.qty = a.nums[qk].value; used.add(qk); }
      // a money amount for purchases: "cement 40 bori 15000 rupaye"
      const mk = allIdx(a, 'money').map((m) => numberNear(a, m, { maxDist: 1, exclude: used })).find((k) => k !== null && k !== undefined);
      if (mk !== undefined && mk !== null) e.values.amount = a.nums[mk].value;
      e.values.unit = unit || r.defaultUnit || '';
      if (has(a, 'morning')) e.values.shift = 'morning';
      else if (has(a, 'evening')) e.values.shift = 'evening';
      const unk = unknownIdx(a);
      if (r.personField) {
        setPerson(nameFrom(a, ws, entries));
        if (!e.person && r.personRequired && !e.missing.includes('person')) e.missing.unshift('person');
        e.values.item = r.defaultItem || '';
      } else {
        // item = known material word or unknown words
        const matIdx = allIdx(a, 'material').filter((i) => !a.tags[i].has('u_bag'));
        const itemToks = (matIdx.length ? matIdx : unk).map((i) => a.tokens[i]);
        e.values.item = itemToks.length ? displayName(itemToks.join(' ')) : (r.defaultItem || '');
      }
      // per-item rate from settings → amount
      const st = settingsOf(ws, r.key);
      const itemRate = st.item_rates && e.values.item ? st.item_rates[normalize(e.values.item)] : null;
      if (!e.values.amount && itemRate && e.values.qty) e.values.amount = Math.round(itemRate * e.values.qty * 100) / 100;
      // sanity: household 0-20 L, farmer 0-500 L, centre 0-200 L per entry
      const max = ws.persona === 'household' ? 20 : ws.persona === 'milkcentre' ? 200 : ws.persona === 'dairy' ? 500 : 100000;
      if (e.values.qty > max) e.invalid.push('qty');
      if (e.values.fat !== undefined && (e.values.fat < 1 || e.values.fat > 15)) e.invalid.push('fat');
      break;
    }
    case 'attendance': {
      const used = new Set();
      const hc = numberBefore(a, ['labourer']);
      if (hc !== null && (r.mode === 'both' || r.mode === 'headcount')) {
        e.values.count = a.nums[hc].value;
        if (e.values.count > 1000) e.invalid.push('count');
        break;
      }
      if (r.defaultPerson && has(a, 'maid')) e.person = r.defaultPerson;
      else setPerson(nameFrom(a, ws, entries));
      if (!e.person && r.defaultPerson) e.person = r.defaultPerson;
      if (!e.person && !e.missing.includes('person')) e.missing.push('person');
      const absent = has(a, 'absent') || (has(a, 'neg') && has(a, 'present'));
      if (absent) { e.values.status = 'absent'; break; }
      if (has(a, 'halfday')) e.values.status = 'half';
      const hk = numberBefore(a, ['hour']);
      if (has(a, 'overtime')) {
        const ok = hk !== null ? hk : numberNear(a, idxOf(a, 'overtime'), { after: false, maxDist: 3 });
        if (ok !== null) { e.values.overtime = a.nums[ok].value; used.add(ok); } else e.unclear.push('overtime');
        if (!e.values.status) e.values.status = 'present';
      } else if (hk !== null) {
        e.values.status = 'hours'; e.values.hours = a.nums[hk].value;
        if (e.values.hours > 24) e.invalid.push('hours');
      }
      if (!e.values.status) e.values.status = 'present';
      break;
    }
    case 'measure': {
      setPerson(nameFrom(a, ws, entries));
      if (!e.person && !e.missing.includes('person')) e.missing.unshift('person');
      e.values.fields = {};
      const used = new Set();
      a.tokens.forEach((tk, i) => {
        for (const [c, f] of Object.entries(MEASURE_FIELDS)) {
          if (a.tags[i].has(c) && !(i > 0 && a.tags[i - 1].has(c))) {
            // number right after the field word (before the next field word)
            let k = null;
            for (let j = i + 1; j < Math.min(a.tokens.length, i + 4); j++) {
              if (Object.keys(MEASURE_FIELDS).some((cc) => a.tags[j].has(cc)) && j > i + 1) break;
              if (a.numIndex[j] >= 0 && !used.has(a.numIndex[j])) { k = a.numIndex[j]; break; }
            }
            if (k === null) { e.unclear.push(f); continue; }
            used.add(k);
            const v = a.nums[k].value;
            e.values.fields[f] = v;
            const [lo, hi] = MEASURE_RANGE[f];
            if (v < lo || v > hi) e.invalid.push(f);
          }
        }
      });
      if (!Object.keys(e.values.fields).length && !e.unclear.length) e.missing.push('fields');
      break;
    }
    case 'order': {
      const skip = new Set(allIdx(a, 'garment'));
      setPerson(nameFrom(a, ws, entries, skip));
      if (!e.person && !e.missing.includes('person')) e.missing.unshift('person');
      const g = allIdx(a, 'garment').map((i) => a.tokens[i]);
      if (g.length) e.values.item = displayName(g.join(' '));
      const fd = futureDate(a, now, lang);
      e.values.delivery = fd.date;
      const used = new Set(fd.numIdx !== null ? [fd.numIdx] : []);
      const ai = idxOf(a, 'advance');
      if (ai >= 0) {
        const k = numberNear(a, ai, { after: false, maxDist: 3, exclude: used });
        if (k !== null) { e.values.advance = a.nums[k].value; used.add(k); } else e.unclear.push('advance');
      }
      const pk = amountFrom(a, used);
      if (pk !== null) e.values.price = a.nums[pk].value;
      if (e.values.price !== undefined) e.values.balance = e.values.price - (e.values.advance || 0);
      break;
    }
    default: break;
  }
  return e;
}

// ---------------------------------------------------------------- read-back

const money = (n) => rupees(n);

/** Human read-back of an entry in the user's language: "रमेश, ₹250 उधार". */
export function describeEntry(e, ws) {
  const lang = ws.lang;
  const r = reg(ws, e.register);
  const title = r ? registerTitle(r, lang) : e.register;
  const v = e.values || {};
  const parts = [];
  switch (e.kind) {
    case 'ledger':
      parts.push(e.person || '?', `${money(v.amount || 0)} ${v.direction === 'paid' ? t('w_paid', lang) : t('w_credit', lang)}`); break;
    case 'payment': parts.push(e.person || '?', `${money(v.amount || 0)} ${t('w_paid', lang)}`); break;
    case 'money': parts.push(title + (v.note ? ` — ${v.note}` : ''), money(v.amount || 0)); break;
    case 'record': {
      if (v._summary) { parts.push(v._summary); if (v.amount !== undefined && !String(v._summary).includes(String(v.amount))) parts.push(money(v.amount)); break; }
      const extra = Object.entries(v).filter(([k, x]) => !k.startsWith('_') && k !== 'amount' && x !== null && x !== '' && typeof x !== 'object')
        .map(([k, x]) => { const f = ((r && r.fields) || []).find((q) => q.key === k); return `${f ? f.label : k} ${x}`; });
      parts.push(e.person || title, ...extra.slice(0, 4), v.amount !== undefined ? money(v.amount) : ''); break;
    }
    case 'task': parts.push(v.title || title, v.due ? shortDate(v.due) : ''); break;
    case 'quantity':
      if (e.person) parts.push(e.person);
      if (v.shift) parts.push(t(v.shift === 'morning' ? 'w_morning' : 'w_evening', lang));
      parts.push(`${v.item && v.item !== 'milk' ? v.item + ' ' : (v.item === 'milk' ? title + ' ' : '')}${formatIN(v.qty || 0)} ${unitLabel(v.unit, lang)}`.trim());
      if (v.fat !== undefined) parts.push(`${t('w_fat', lang)} ${v.fat}`);
      if (v.amount) parts.push(money(v.amount));
      break;
    case 'attendance':
      if (v.count) { parts.push(title, `${formatIN(v.count)}`); break; }
      parts.push(e.person || '?');
      if (v.status === 'absent') parts.push(t('w_absent', lang));
      else if (v.status === 'half') parts.push(t('w_half_day', lang));
      else if (v.status === 'hours') parts.push(`${formatIN(v.hours)} ${t('w_hours', lang)}`);
      else parts.push(t('w_present', lang));
      if (v.overtime) parts.push(`${t('w_overtime', lang)} ${formatIN(v.overtime)} ${t('w_hours', lang)}`);
      break;
    case 'measure':
      parts.push(`${e.person || '?'} — ${Object.entries(v.fields || {}).map(([f, n]) => `${fieldLabel(f, lang)} ${n}`).join(', ')}`); break;
    case 'order':
      parts.push(`${e.person || '?'} — ${v.item || title}`);
      if (v.delivery) parts.push(`${t('w_delivery', lang)} ${shortDate(v.delivery)}`);
      if (v.price !== undefined) parts.push(`${t('w_price', lang)} ${money(v.price)}`);
      if (v.advance !== undefined) parts.push(`${t('w_advance', lang)} ${money(v.advance)}`);
      if (v.balance !== undefined && v.advance !== undefined) parts.push(`${t('w_due', lang)} ${money(v.balance)}`);
      break;
    default: parts.push(title);
  }
  return parts.filter(Boolean).join(', ');
}

// ---------------------------------------------------------------- clarification questions

/** Build the spoken follow-up question for a missing slot. */
export function clarifyQuestion(slot, ctx, ws, entries) {
  const lang = ws.lang;
  if (slot === 'register') {
    const choices = (ctx.candidates || ws.registers).slice(0, 3).map((r) => registerTitle(r, lang));
    return { slot, question: t('ask_register', lang, { choices: joinChoices(choices, lang) }), choices: (ctx.candidates || ws.registers).slice(0, 3).map((r) => r.key), choiceLabels: choices };
  }
  if (slot === 'direction') return { slot, question: t('ask_direction', lang), choices: ['credit', 'paid'], choiceLabels: [t('w_credit', lang), t('w_paid', lang)] };
  if (slot === 'person') {
    let names = ctx.choices && ctx.choices.length ? ctx.choices : knownPeople(ws, entries, ctx.register).slice(0, 3);
    const labels = [...names];
    if (ctx.allowAll) labels.push(t('w_everyone', lang)); else if (!ctx.choices) labels.push(t('w_new', lang));
    return { slot, question: t('ask_person', lang, { choices: labels.length ? joinChoices(labels, lang) + '?' : '' }).trim(), choices: names, choiceLabels: labels };
  }
  if (slot === 'amount' || slot === 'qty') return { slot, question: t('ask_amount', lang), choices: [] };
  if (slot === 'rate') return { slot, question: t('ask_rate', lang, { item: ctx.item || '' }).trim(), choices: [] };
  if (slot === 'wage_type') return { slot, question: t('ask_wage_type', lang), choices: ['hourly', 'daily'], choiceLabels: [t('w_per_hour', lang), t('w_per_day', lang)] };
  if (slot === 'wage') return { slot, question: t('ask_rate', lang, { item: t('w_per_day', lang) }), choices: [] };
  if (slot === 'salary') return { slot, question: t('ask_rate', lang, { item: t('w_salary', lang) }), choices: [] };
  return { slot, question: t('say_again', lang), choices: [] };
}

// ---------------------------------------------------------------- settings by voice

function detectSetting(a, ws) {
  if (!a.nums.length || has(a, 'question')) return null;
  const k = amountFrom(a);
  if (k === null) return null;
  const value = a.nums[k].value;
  const moneyIdx = allIdx(a, 'money');
  const unitAfterMoney = moneyIdx.map((m) => Object.entries(UNIT_CONCEPTS).find(([c]) => m + 1 < a.tokens.length && a.tags[m + 1].has(c))).find(Boolean);
  const attReg = ws.registers.find((r) => r.kind === 'attendance' && r.mode !== 'people') || ws.registers.find((r) => r.kind === 'attendance');
  const maidReg = ws.registers.find((r) => r.kind === 'attendance' && r.defaultPerson);
  if (has(a, 'salary')) {
    const r = maidReg || attReg;
    if (r) return { type: 'setting', register: r.key, key: 'salary', value };
  }
  if ((has(a, 'perhour') || (has(a, 'hour') && (has(a, 'rate') || moneyIdx.length))) && attReg && !has(a, 'overtime') && (has(a, 'perhour') || has(a, 'rate'))) {
    return { type: 'setting', register: attReg.key, key: 'wage', value, wage_type: 'hourly' };
  }
  if (has(a, 'perday') && attReg) return { type: 'setting', register: attReg.key, key: 'wage', value, wage_type: 'daily' };
  const isRate = has(a, 'rate') || unitAfterMoney;
  if (!isRate) return null;
  if (has(a, 'labourer') && attReg) return { type: 'setting', register: attReg.key, key: 'wage', value, wage_type: 'daily' };
  // item rate: "Cement 380 rupaye bori"
  const matIdx = allIdx(a, 'material').filter((i) => !a.tags[i].has('u_bag'));
  const qReg = ws.registers.find((r) => r.kind === 'quantity' && !r.defaultItem && !r.personField);
  if (matIdx.length && qReg) return { type: 'setting', register: qReg.key, key: 'item_rate', item: displayName(a.tokens[matIdx[0]]), value };
  const milkReg = ws.registers.find((r) => r.kind === 'quantity' && r.defaultItem === 'milk');
  if (milkReg && (has(a, 'milk') || has(a, 'u_litre') || !qReg)) return { type: 'setting', register: milkReg.key, key: 'rate', value, unit: 'litre' };
  const unk = unknownIdx(a);
  if (qReg && unk.length) return { type: 'setting', register: qReg.key, key: 'item_rate', item: displayName(a.tokens[unk[0]]), value };
  const anyQ = ws.registers.find((r) => r.kind === 'quantity');
  if (anyQ) return { type: 'setting', register: anyQ.key, key: 'rate', value };
  return null;
}

/** Apply a setting to the workspace (mutates ws.settings). Returns the spoken confirmation. */
export function applySetting(ws, s) {
  ws.settings = ws.settings || {};
  const st = (ws.settings[s.register] = ws.settings[s.register] || {});
  const lang = ws.lang;
  let shown;
  if (s.key === 'item_rate') {
    st.item_rates = st.item_rates || {};
    st.item_rates[normalize(s.item)] = s.value;
    shown = `${s.item} ${rupees(s.value)}`;
  } else if (s.key === 'wage') {
    st.wage = s.value; st.wage_type = s.wage_type || st.wage_type || 'daily';
    shown = `${rupees(s.value)} ${t(st.wage_type === 'hourly' ? 'w_per_hour' : 'w_per_day', lang)}`;
  } else if (s.key === 'salary') { st.salary = s.value; shown = `${t('w_salary', lang)} ${rupees(s.value)}`; }
  else if (s.key === 'hours_per_day') { st.hours_per_day = s.value; shown = `${s.value} ${t('w_hours', lang)}`; }
  else { st.rate = s.value; shown = `${rupees(s.value)} / ${unitLabel(s.unit || 'litre', lang)}`; }
  return t('rate_saved', lang, { rate: shown });
}

// ---------------------------------------------------------------- questions

function questionRegister(a, ws) {
  const prefer = [
    ['payable', (r) => r.kind === 'quantity' && r.defaultItem === 'milk'],
    ['measure_word', (r) => r.kind === 'measure'],
    ['delivery', (r) => r.kind === 'order'],
    ['maid', (r) => r.kind === 'attendance'],
    ['labourer', (r) => r.kind === 'attendance'],
    ['absent', (r) => r.kind === 'attendance'],
    ['fat', (r) => r.kind === 'quantity'],
    ['milk', (r) => r.kind === 'quantity'],
    ['sales', (r) => r.key === 'sales'],
    ['expense', (r) => r.kind === 'money' && r.moneyType === 'expense'],
    ['income', (r) => r.kind === 'money' && r.moneyType === 'income'],
    ['credit', (r) => r.kind === 'ledger'],
    ['paid', (r) => r.kind === 'payment' || r.kind === 'ledger'],
  ];
  for (const [c, pred] of prefer) if (has(a, c)) { const r = ws.registers.find(pred); if (r) return r; }
  const top = rankRegisters(a, ws)[0];
  if (top && top.s >= 3) return top.r;
  return null;
}

const defaultPeriod = (r) => (['ledger', 'order', 'measure', 'payment', 'record'].includes(r.kind) ? { key: 'all' } : { key: 'this_month' });

/** Answer a question from the user's own data. */
export function answer(text, ws, entries, ctx = {}) {
  const a = analyze(text);
  const lang = ws.lang;
  const now = ctx.now || new Date();
  let r = questionRegister(a, ws);
  let pm = ctx.person ? { name: ctx.person } : mentionedPerson(a, ws, entries);
  if (pm && pm.ambiguous) return { type: 'clarify', ...clarifyQuestion('person', { choices: pm.ambiguous }, ws, entries), pending: { kind: 'question', text: String(text) } };
  if (pm && pm.unknown) pm = { name: pm.name, unknown: true };
  // a person but no register → the register where this person has the most entries
  if (!r && pm && !pm.unknown) {
    const counts = {};
    for (const x of entries) if (x.person && normalize(x.person) === normalize(pm.name)) counts[x.register] = (counts[x.register] || 0) + 1;
    const best = Object.entries(counts).sort((x, y) => y[1] - x[1])[0];
    if (best) r = reg(ws, best[0]);
  }
  if (!r && ctx.lastAnswer && ctx.lastAnswer.register && pm) r = reg(ws, ctx.lastAnswer.register); // "aur Suresh ka?"
  if (!r) return { type: 'answer', ...todaySummary(ws, entries, now) };
  const period = detectPeriod(a) || (ctx.lastAnswer && ctx.lastAnswer.period && !detectPeriod(a) && pm && ctx.lastAnswer.register === r.key ? ctx.lastAnswer.period : defaultPeriod(r));
  const person = pm && !has(a, 'all') ? pm.name : null;
  const out = computeAnswer(r, person, period, a, ws, entries, now);
  return { type: 'answer', register: r.key, person, period, ...out };
}

export function computeAnswer(r, person, period, a, ws, entries, now) {
  const lang = ws.lang;
  const title = registerTitle(r, lang);
  const pl = periodLabel(period.key, lang);
  const st = settingsOf(ws, r.key);
  const opts = { register: r.key, person, period, now };
  switch (r.kind) {
    case 'ledger': {
      const L = calc.ledger(entries, { register: r.key, person, now });
      if (person) {
        const p = L.people[0];
        if (!p) return { text: `${person}: ${t('no_data', lang)}`, value: 0 };
        const formula = `${t('w_credit', lang)} ${rupees(p.credit)} − ${t('w_paid', lang)} ${rupees(p.paid)} = ${rupees(p.balance)}`;
        return { text: `${t('balance', lang, { name: p.person, amount: formatIN(p.balance) })} (${formula})`, formula, value: p.balance };
      }
      if (has(a, 'most')) {
        const top = [...L.people].sort((x, y) => y.balance - x.balance)[0];
        if (!top) return { text: t('no_data', lang), value: 0 };
        return { text: `${t('w_top', lang)}: ${t('balance', lang, { name: top.person, amount: formatIN(top.balance) })}`, value: top.balance, formula: rupees(top.balance) };
      }
      const due = L.people.filter((p) => p.balance > 0);
      const list = due.slice(0, 5).map((p) => `${p.person} ${rupees(p.balance)}`).join(', ');
      return { text: `${t('w_total_credit', lang)}: ${rupees(L.totalDue)}${list ? ` (${list})` : ''}`, value: L.totalDue, formula: due.map((p) => formatIN(p.balance)).join(' + ') + ` = ${rupees(L.totalDue)}` };
    }
    case 'money': case 'payment': case 'record': {
      const M = calc.moneySum(entries, opts);
      if (!M.count) return { text: `${title}, ${pl}: ${t('no_data', lang)}`, value: 0 };
      const who = person ? `${person} — ` : '';
      return { text: `${who}${title}, ${pl}: ${rupees(M.total)} (${M.count} ${t('w_entries', lang)})`, value: M.total, formula: M.formula };
    }
    case 'quantity': {
      if (ws.persona === 'milkcentre') {
        const payReg = regOfKind(ws, 'payment');
        const F = calc.farmerStatement(entries, { milkRegister: r.key, payRegister: payReg ? payReg.key : null, person, period, now, rate: st.rate });
        if (!F.count) return { text: `${person || title}, ${pl}: ${t('no_data', lang)}`, value: 0 };
        const head = `${person ? person + ', ' : ''}${pl}: ${F.days} ${t('w_days', lang)}, ${formatIN(F.qty)} ${unitLabel('litre', lang)}`;
        if (!st.rate) return { text: head, value: F.qty, need: 'rate', formula: `${formatIN(F.qty)} L` };
        const tail = F.paid ? `; ${t('w_paid', lang)} ${rupees(F.paid)}; ${t('w_due', lang)} ${rupees(F.due)}` : '';
        return { text: `${head} × ${rupees(st.rate)} = ${rupees(F.value)}${tail}`, value: F.due ?? F.value, formula: F.formula };
      }
      const Q = calc.quantity(entries, opts, r.defaultItem === 'milk' ? st.rate : null);
      if (!Q.count) return { text: `${title}, ${pl}: ${t('no_data', lang)}`, value: 0 };
      if (has(a, 'fat') || has(a, 'average')) {
        return { text: `${title}, ${pl}: ${t('w_fat', lang)} ${Q.avgFat ?? '-'} (avg)`, value: Q.avgFat, formula: `avg fat = ${Q.avgFat}` };
      }
      if (r.defaultItem === 'milk') {
        const base = `${title}, ${pl}: ${formatIN(Q.qty)} ${unitLabel(Q.unit, lang)}`;
        if (Q.rate) {
          const pay = has(a, 'payable') || ws.persona === 'household' ? ` ${t('w_payable', lang)}` : '';
          return { text: `${base} × ${rupees(Q.rate)} = ${rupees(Q.value)}${pay}`, value: Q.value, formula: Q.formula };
        }
        if (has(a, 'payable')) return { text: base, value: Q.qty, need: 'rate', formula: `${formatIN(Q.qty)} ${Q.unit}` };
        return { text: base, value: Q.qty, formula: `${formatIN(Q.qty)} ${Q.unit}` };
      }
      const items = Q.byItem.map((i) => `${i.item || title} ${formatIN(i.qty)} ${unitLabel(i.unit, lang)}${i.amount ? ` (${rupees(i.amount)})` : ''}`).join(', ');
      return { text: `${title}, ${pl}: ${items}${Q.amount ? `; ${rupees(Q.amount)}` : ''}`, value: Q.qty, formula: items };
    }
    case 'attendance': {
      if (r.defaultPerson && (!person || normalize(person) === normalize(r.defaultPerson))) {
        const M = calc.maid(entries, { register: r.key, period: period.key === 'all' ? { key: 'this_month' } : period }, st, now);
        const base = `${r.defaultPerson}, ${periodLabel(period.key === 'all' ? 'this_month' : period.key, lang)}: ${M.absent} ${t('w_days_absent', lang)}`;
        if (st.salary) return { text: `${base}. ${M.formula} ${t('w_payable', lang)}`, value: M.payable, formula: M.formula };
        return { text: base, value: M.absent, need: has(a, 'payable') || has(a, 'salary') ? 'salary' : null, formula: `${M.absent} ${t('w_days_absent', lang)}` };
      }
      const Lb = calc.labour(entries, opts, st);
      if (!Lb.rows.length) return { text: `${person || title}, ${pl}: ${t('no_data', lang)}`, value: 0 };
      const head = `${person ? person + ', ' : ''}${title}, ${pl}: ${formatIN(Lb.manDays)} ${t('w_man_days', lang)}`;
      if (Lb.total !== undefined) return { text: `${head}. ${Lb.formula}`, value: Lb.total, formula: Lb.formula };
      return { text: head, value: Lb.manDays, formula: `${formatIN(Lb.manDays)} ${t('w_man_days', lang)}` };
    }
    case 'measure': {
      if (!person) return { type: 'clarify', ...clarifyQuestion('person', { register: r.key }, ws, entries) };
      const m = calc.lastMeasure(entries, { register: r.key, person });
      if (!m) return { text: `${person}: ${t('no_data', lang)}`, value: null };
      const txt = Object.entries(m.fields).map(([f, n]) => `${fieldLabel(f, lang)} ${n}`).join(', ');
      return { text: `${m.person} — ${txt}`, value: m.fields, formula: txt };
    }
    case 'order': {
      const payReg = regOfKind(ws, 'payment');
      const O = calc.orders(entries, { register: r.key, payRegister: payReg ? payReg.key : null, person, now });
      if (person) {
        if (!O.list.length) return { text: `${person}: ${t('no_data', lang)}`, value: 0 };
        const txt = O.list.map((o) => `${o.item || ''} ${o.delivery ? shortDate(o.delivery) : ''} ${t('w_due', lang)} ${rupees(o.balance)}`.trim()).join('; ');
        return { text: `${person} — ${txt}`, value: O.list.reduce((s, o) => s + o.balance, 0), formula: txt };
      }
      if (!O.upcoming.length) return { text: `${t('w_upcoming', lang)}: ${t('no_data', lang)}`, value: 0 };
      const txt = O.upcoming.slice(0, 5).map((o) => `${o.person} ${o.item || ''} ${shortDate(o.delivery)}`).join(', ');
      return { text: `${t('w_upcoming', lang)}: ${txt}`, value: O.upcoming.length, formula: txt };
    }
    default: return { text: t('no_data', lang), value: null };
  }
}

/** Today's summary across all registers (for "samjhao" and unknown questions). */
export function todaySummary(ws, entries, now = new Date()) {
  const lang = ws.lang;
  const today = isoDate(now);
  const lines = [];
  for (const r of ws.registers) {
    const rows = entries.filter((x) => x.register === r.key && x.date === today);
    if (!rows.length) continue;
    const amt = rows.reduce((s, x) => s + (Number(x.values.amount) || (x.delta || 0)), 0);
    const qty = rows.reduce((s, x) => s + (Number(x.values.qty) || Number(x.values.count) || 0), 0);
    lines.push(`${registerTitle(r, lang)}: ${rows.length} ${t('w_entries', lang)}${amt ? `, ${rupees(amt)}` : ''}${qty ? `, ${formatIN(qty)}` : ''}`);
  }
  const text = `${periodLabel('today', lang)} — ${lines.length ? lines.join('; ') : t('no_data', lang)}`;
  return { text, formula: lines.join('\n'), value: lines.length, period: { key: 'today' } };
}

// ---------------------------------------------------------------- actions

function actionTarget(a, ws, entries) {
  const r = questionRegister(a, ws) || null;
  const pm = mentionedPerson(a, ws, entries);
  return { r, pm };
}

/** Which slots a bill / PDF needs that we still don't know. */
export function billNeeds(ws, regKey, person, opts = {}) {
  const r = reg(ws, regKey);
  if (!r) return [];
  const st = settingsOf(ws, regKey);
  const needs = [];
  if (r.kind === 'attendance' && !r.defaultPerson) { if (!st.wage_type && !opts.wage_type) needs.push('wage_type'); if (!st.wage && !opts.wage) needs.push('wage'); }
  if (r.kind === 'attendance' && r.defaultPerson && !st.salary) needs.push('salary');
  if (r.kind === 'quantity' && ws.persona === 'milkcentre' && !st.rate) needs.push('rate');
  if (r.kind === 'quantity' && r.defaultItem === 'milk' && ws.persona === 'household' && !st.rate) needs.push('rate');
  return needs;
}

/** Registers where a bill is "per person" and the user should be asked "kiska?". */
const PERSON_BILL = (r, ws) => ['ledger', 'payment', 'measure', 'order'].includes(r.kind) || (r.kind === 'quantity' && r.personField) || (r.kind === 'attendance' && !r.defaultPerson);

function pdfAction(a, ws, entries, ctx) {
  let { r, pm } = actionTarget(a, ws, entries);
  if (!r && pm && !pm.unknown) {
    const x = [...entries].reverse().find((e) => e.person && normalize(e.person) === normalize(pm.name));
    if (x) r = reg(ws, x.register);
  }
  if (!r) r = ws.persona === 'construction' ? reg(ws, 'labour') : ws.persona === 'milkcentre' ? reg(ws, 'milk') : ws.registers[0];
  const period = detectPeriod(a) || (['ledger', 'order', 'measure', 'payment'].includes(r.kind) ? { key: 'all' } : { key: 'this_month' });
  const act = { type: 'action', action: 'pdf', register: r.key, period, person: null, all: has(a, 'all'), missing: [] };
  if (pm && pm.ambiguous) { act.missing.push('person'); act.choices = pm.ambiguous; }
  else if (pm && !pm.unknown) act.person = pm.name;
  // inline wage / rate: "ek mazdoor 700 rupaye roz"
  const s = detectSetting(a, ws);
  if (s) act.setting = s;
  const personRequired = PERSON_BILL(r, ws) && !act.all && !act.person && knownPeople(ws, entries, r.key).length > 0
    && !(r.kind === 'attendance' && !calc.people(entries, r.key).length);
  if (personRequired && !act.missing.includes('person')) act.missing.push('person');
  const tmp = JSON.parse(JSON.stringify(ws));
  if (s) applySetting(tmp, s);
  for (const n of billNeeds(tmp, r.key, act.person)) if (!act.missing.includes(n)) act.missing.push(n);
  return act;
}

// ---------------------------------------------------------------- the main entry point

/**
 * Interpret one utterance.
 * @param {string} text   what the user said
 * @param {object} ws     workspace (persona config + settings)
 * @param {object[]} entries saved entries
 * @param {object} ctx    { now, lastAnswer }
 */
export function interpret(text, ws, entries = [], ctx = {}) {
  const a = analyze(text);
  const now = ctx.now || new Date();
  const lang = ws.lang;
  if (!a.tokens.length) return { type: 'unclear', text: t('not_clear', lang) };

  if (has(a, 'reset')) return { type: 'action', action: 'reset' };
  if (has(a, 'undo') && !a.nums.length) return { type: 'action', action: 'undo' };
  if (has(a, 'repeat') && !a.nums.length) return { type: 'action', action: 'repeat' };
  if (has(a, 'excel')) { const { r } = actionTarget(a, ws, entries); return { type: 'action', action: 'excel', register: r ? r.key : null }; }
  if (has(a, 'pdf') || (has(a, 'hisaab') && has(a, 'make') && !has(a, 'send'))) return pdfAction(a, ws, entries, ctx);
  if (has(a, 'send') || has(a, 'whatsapp')) {
    const { r, pm } = actionTarget(a, ws, entries);
    const act = { type: 'action', action: 'send', register: r ? r.key : null, person: pm && !pm.ambiguous ? pm.name : null, all: has(a, 'all') };
    if (pm && pm.ambiguous) { act.missing = ['person']; act.choices = pm.ambiguous; }
    const num = a.raw.replace(/\D/g, '');
    if (num.length >= 10) act.phone = num.slice(-10);
    return act;
  }

  const isQuestion = has(a, 'question') || /[?؟]\s*$/.test(a.raw) || hasAny(a, ['average', 'most']) || (has(a, 'hisaab') && !a.nums.length)
    || (has(a, 'total') && !a.nums.length);
  const setting = !isQuestion ? detectSetting(a, ws) : null;
  if (setting) return setting;
  if (isQuestion) return answer(text, ws, entries, ctx);

  // ---- entries
  const clauses = splitClauses(text, ws);
  const out = [];
  let prevReg = null, prevDir = null;
  for (const cl of clauses) {
    const ca = analyze(cl);
    if (!ca.nums.length && !hasAny(ca, ['absent', 'present', 'halfday', 'fullday', 'garment', 'delivery'])) continue;
    const ranked = rankRegisters(ca, ws);
    let r = ranked[0];
    let ambiguous = null;
    if (r.s === 0) {
      if (prevReg) r = { r: prevReg, s: 1 };
      else ambiguous = ws.registers.slice(0, 3);
    } else if (ranked[1] && ranked[1].s === r.s) {
      if (prevReg && [r.r.key, ranked[1].r.key].includes(prevReg.key)) r = { r: prevReg, s: r.s };
      else ambiguous = [r.r, ranked[1].r];
    }
    if (ambiguous) {
      out.push({ register: null, kind: null, text: String(cl), missing: ['register'], candidates: ambiguous, invalid: [], unclear: [], values: {} });
      continue;
    }
    const e = extractEntry(cl, r.r, ws, entries, { now });
    if (e.kind === 'ledger' && e.missing.includes('direction') && prevDir && prevReg && prevReg.key === r.r.key) {
      e.values.direction = prevDir; e.missing = e.missing.filter((m) => m !== 'direction');
      e.delta = prevDir === 'paid' ? -e.values.amount : e.values.amount;
    }
    prevReg = r.r; prevDir = e.values.direction || prevDir;
    out.push(e);
  }
  if (!out.length) {
    const ex = ws.registers[0] ? ws.registers[0].exampleText : '';
    return { type: 'unknown', text: `${t('sorry', lang)} ${t('try', lang)}: "${ex}"` };
  }
  return finishEntries(out, ws, entries);
}

/** After extraction (or after a follow-up filled a slot): ask for what's missing, or read back for confirmation. */
export function finishEntries(list, ws, entries) {
  const lang = ws.lang;
  for (let i = 0; i < list.length; i++) {
    const e = list[i];
    if (e.unclear && e.unclear.length) {
      return { type: 'unclear', entries: list, index: i, fields: e.unclear, text: `${t('not_clear', lang)} (${e.unclear.map((f) => fieldLabel(f, lang)).join(', ')})` };
    }
    if (e.invalid && e.invalid.length) {
      const f = e.invalid[0];
      const v = f in (e.values.fields || {}) ? e.values.fields[f] : e.values[f];
      return { type: 'invalid', entries: list, index: i, field: f, text: t('invalid_value', lang, { value: `${fieldLabel(f, lang)} ${formatIN(v)}` }) };
    }
    if (e.missing && e.missing.length) {
      const slot = e.missing[0];
      const q = clarifyQuestion(slot, { register: e.register, choices: e.choices, candidates: e.candidates }, ws, entries);
      return { type: 'clarify', entries: list, index: i, ...q };
    }
  }
  const readback = list.map((e) => describeEntry(e, ws)).join('; ');
  return { type: 'entries', entries: list, readback, text: `${readback}. ${t('confirm_q', lang)}` };
}

/**
 * Fill a missing slot of a pending entry with the user's answer (used by the dialogue manager).
 * Returns the updated list (re-run finishEntries on it).
 */
export function fillSlot(list, index, slot, answerText, ws, entries, ctx = {}) {
  const e = { ...list[index], values: { ...list[index].values }, missing: [...(list[index].missing || [])] };
  const a = analyze(answerText);
  const lang = ws.lang;
  const done = () => { e.missing = e.missing.filter((m) => m !== slot); const l = [...list]; l[index] = e; return l; };
  if (slot === 'register') {
    const cands = e.candidates || ws.registers;
    let pick = null;
    // by name ("udhaar") or by concept
    const ranked = rankRegisters(a, { ...ws, registers: cands });
    if (ranked[0] && ranked[0].s > 0) pick = ranked[0].r;
    if (!pick) pick = cands.find((r) => normalize(registerTitle(r, lang)).split(' ').some((w) => a.tokens.includes(w)));
    if (!pick && a.nums.length && a.nums[0].value >= 1 && a.nums[0].value <= cands.length) pick = cands[a.nums[0].value - 1];
    if (!pick) return null;
    const merged = `${e.text} ${answerText}`;
    const ne = extractEntry(merged, pick, ws, entries, ctx);
    const l = [...list]; l[index] = ne; return l;
  }
  if (slot === 'direction') {
    if (has(a, 'paid')) e.values.direction = 'paid';
    else if (has(a, 'credit')) e.values.direction = 'credit';
    else return null;
    e.delta = e.values.direction === 'paid' ? -e.values.amount : e.values.amount;
    return done();
  }
  if (slot === 'person') {
    let name = pickChoice(answerText, e.choices || []);
    if (!name) {
      const n = nameFrom(a, ws, entries);
      if (!n) return null;
      const res = resolvePerson(n.text, ws, entries, e.register);
      if (res.ambiguous) { e.choices = res.ambiguous; const l = [...list]; l[index] = e; return l; }
      name = res.name;
    }
    e.person = name; delete e.choices;
    return done();
  }
  if (slot === 'amount' || slot === 'qty') {
    if (!a.nums.length) return null;
    const v = a.nums[0].value;
    if (slot === 'qty') e.values.qty = v; else e.values.amount = v;
    if (e.kind === 'ledger' && e.values.direction) e.delta = e.values.direction === 'paid' ? -v : v;
    return done();
  }
  return null;
}

/** Apply a "nahi, 300" correction to the single number of the last pending entry. */
export function applyCorrection(list, value) {
  if (!list || !list.length) return list;
  const l = list.map((e) => ({ ...e, values: { ...e.values } }));
  const e = l[l.length - 1];
  const v = e.values;
  if (v.amount !== undefined && e.kind !== 'quantity') { v.amount = value; if (e.kind === 'ledger') e.delta = v.direction === 'paid' ? -value : value; }
  else if (v.qty !== undefined) v.qty = value;
  else if (v.count !== undefined) v.count = value;
  else if (v.hours !== undefined) v.hours = value;
  else if (v.price !== undefined) { v.price = value; v.balance = value - (v.advance || 0); }
  else if (v.fields) { const ks = Object.keys(v.fields); if (ks.length) v.fields[ks[ks.length - 1]] = value; }
  e.invalid = [];
  return l;
}

/** Text summary for WhatsApp ("Ramesh ko hisaab bhejo"). */
export function hisaabText(ws, entries, { person, register, now = new Date() } = {}) {
  const lang = ws.lang;
  const head = `*${ws.name}* — SpeakBook AI`;
  if (person) {
    const lines = [];
    for (const r of ws.registers) {
      const rows = entries.filter((x) => x.register === r.key && x.person && normalize(x.person) === normalize(person));
      if (!rows.length) continue;
      const out = computeAnswer(r, person, defaultPeriod(r), analyze(''), ws, entries, now);
      lines.push(`${registerTitle(r, lang)}: ${out.text}`);
    }
    return `${head}\n${person}\n${lines.join('\n') || t('no_data', lang)}`;
  }
  const regs = register ? [reg(ws, register)].filter(Boolean) : ws.registers;
  const lines = regs.map((r) => computeAnswer(r, null, defaultPeriod(r), analyze(''), ws, entries, now).text);
  return `${head}\n${lines.join('\n')}`;
}
