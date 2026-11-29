// SpeakBook AI — multilingual text parser (offline, no AI key needed).
// Turns a spoken sentence (any Indian script or Latin) into tokens, concept tags and numbers.

import { CONCEPTS, NUM_WORDS, AMBIGUOUS_NUM, MULTIPLIERS, FRACTION_PREFIX, FRACTION_WORDS, NAME_SUFFIXES } from './lexicon.js';

// ---------------------------------------------------------------- normalization

// Zero digit code points of every Indian script (+ Arabic-Indic for Urdu).
const DIGIT_ZEROS = [0x0966, 0x09E6, 0x0A66, 0x0AE6, 0x0B66, 0x0BE6, 0x0C66, 0x0CE6, 0x0D66, 0x0660, 0x06F0];

/** Convert native digits (०१२, ০১২, ௧௨, ౧౨ …) to ASCII 0-9. */
export function toAsciiDigits(s) {
  return s.replace(/[०-९০-৯੦-੯૦-૯୦-୯௦-௯౦-౯೦-೯൦-൯٠-٩۰-۹]/g,
    (ch) => {
      const c = ch.charCodeAt(0);
      for (const z of DIGIT_ZEROS) if (c >= z && c <= z + 9) return String(c - z);
      return ch;
    });
}

/** Lowercase, unify spellings (nukta, chandrabindu), separate numbers from words, drop punctuation. */
export function normalize(text) {
  let s = String(text || '').normalize('NFC');
  s = s.replace(/[​-‍﻿]/g, '');          // zero-width joiners
  s = s.replace(/़/g, '');                          // Devanagari nukta: ज़ → ज
  s = s.replace(/ँ/g, 'ं');                    // chandrabindu → anusvara: हाँ → हां
  s = s.replace(/ॅ/g, 'े');                    // ॅ → े (कॅमेरा/केमेरा)
  s = s.replace(/[ॲऍ]/g, 'ए');
  s = toAsciiDigits(s);
  s = s.toLowerCase();
  s = s.replace(/₹/g, ' rs ');
  s = s.replace(/(\d),(?=\d)/g, '$1');                   // 4,500 → 4500
  s = s.replace(/\/-/g, ' ');
  s = s.replace(/(\d)\s*%/g, '$1 ');
  s = s.replace(/(\d)(?=[^\d\s.])/g, '$1 ').replace(/([^\d\s.])(?=\d)/g, '$1 '); // 250rs → 250 rs
  s = s.replace(/(^|[^\d])\.|\.(?!\d)/g, '$1 ');         // keep dots only inside decimals (4.2)
  s = s.replace(/[,!?;:"'“”‘’()\[\]{}।॥؟،۔\-–—_/\\|+*=&#@~`<>]/g, ' ');
  return s.replace(/\s+/g, ' ').trim();
}

export const tokenize = (norm) => (norm ? norm.split(' ') : []);

// ---------------------------------------------------------------- concept lexicon (normalized once)

const PHRASES = []; // { concept, toks: [...], prefix }
for (const [concept, words] of Object.entries(CONCEPTS)) {
  for (const w of words) {
    const prefix = w.endsWith('*');
    const toks = tokenize(normalize(prefix ? w.slice(0, -1) : w));
    if (toks.length) PHRASES.push({ concept, toks, prefix });
  }
}
const norm1 = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [normalize(k), v]));
const NUMW = norm1(NUM_WORDS);
const MULT = norm1(MULTIPLIERS);
const FPRE = norm1(FRACTION_PREFIX);
const FWORD = norm1(FRACTION_WORDS);
const AMBIG = new Set(AMBIGUOUS_NUM.map(normalize));
const SUFFIXES = NAME_SUFFIXES.map(normalize).sort((a, b) => b.length - a.length);

/** Split glued Marathi forms: "पाचशे" → "पाच शे", "साडेतीन" → "साडे तीन", "अडीचशे" → "अडीच शे". */
function splitCompounds(tokens) {
  const out = [];
  for (const tok of tokens) {
    let done = false;
    for (const pre of Object.keys(FPRE)) {
      if (tok.length > pre.length && tok.startsWith(pre)) {
        const rest = tok.slice(pre.length);
        if (NUMW[rest] !== undefined) { out.push(pre, rest); done = true; break; }
        if (rest.endsWith('शे') && NUMW[rest.slice(0, -2)] !== undefined) { out.push(pre, rest.slice(0, -2), 'शे'); done = true; break; }
      }
    }
    if (done) continue;
    if (tok.endsWith('शे') && tok.length > 2) {
      const head = tok.slice(0, -2);
      if (NUMW[head] !== undefined || FWORD[head] !== undefined) { out.push(head, 'शे'); continue; }
    }
    out.push(tok);
  }
  return out;
}

const isDigitTok = (t) => /^\d+(\.\d+)?$/.test(t);

// ---------------------------------------------------------------- analysis

/**
 * Analyse a sentence.
 * @returns {{raw, norm, tokens, tags: Set[], nums: {value,start,end}[], numIndex: number[]}}
 */
export function analyze(text) {
  const norm = normalize(text);
  const tokens = splitCompounds(tokenize(norm));
  const tags = tokens.map(() => new Set());
  for (const p of PHRASES) {
    const L = p.toks.length;
    for (let i = 0; i + L <= tokens.length; i++) {
      let ok = true;
      for (let j = 0; j < L; j++) {
        const tk = tokens[i + j];
        const want = p.toks[j];
        if (!(tk === want || (p.prefix && j === L - 1 && tk.startsWith(want)))) { ok = false; break; }
      }
      if (ok) for (let j = 0; j < L; j++) tags[i + j].add(p.concept);
    }
  }
  const a = { raw: String(text || ''), norm, tokens, tags };
  a.nums = parseNumbers(tokens, tags);
  a.numIndex = tokens.map(() => -1);
  a.nums.forEach((n, k) => { for (let i = n.start; i <= n.end; i++) a.numIndex[i] = k; });
  return a;
}

// Next-token concepts that make an ambiguous number word ("do") a real number.
const NUM_CONTEXT = ['u_litre', 'u_kg', 'u_gram', 'u_bag', 'u_piece', 'u_dozen', 'u_truck', 'u_brass', 'u_packet', 'money', 'labourer', 'hour', 'day',
  'milk', 'garment'];

function numValueOf(tok) {
  if (isDigitTok(tok)) return parseFloat(tok);
  if (NUMW[tok] !== undefined) return NUMW[tok];
  if (FWORD[tok] !== undefined) return FWORD[tok];
  return null;
}

/**
 * Find numbers: digits, number words in 13 languages, multipliers (sau/hazaar/lakh), fractions
 * (saade/sava/paune/dedh/dhai/aadha) and spoken decimals ("4 point 2").
 */
export function parseNumbers(tokens, tags) {
  const out = [];
  let i = 0;
  const n = tokens.length;
  while (i < n) {
    const tok = tokens[i];
    const startsNumber = numValueOf(tok) !== null || (FPRE[tok] !== undefined && i + 1 < n && numValueOf(tokens[i + 1]) !== null);
    if (!startsNumber) { i++; continue; }
    // Ambiguous words like "do" count only before a unit / money / multiplier word, or alone.
    if (!isDigitTok(tok) && AMBIG.has(tok)) {
      const next = tokens[i + 1];
      const nextOk = next !== undefined && (MULT[next] !== undefined || NUM_CONTEXT.some((c) => tags[i + 1].has(c)));
      if (!nextOk && n > 1) { i++; continue; }
    }
    // Build one number from a run of number tokens.
    const start = i;
    let total = 0, cur = 0, hasCur = false, adj = 0, lastWasDigit = false;
    while (i < n) {
      const t = tokens[i];
      if (FPRE[t] !== undefined && i + 1 < n && numValueOf(tokens[i + 1]) !== null) {
        if (hasCur && cur % 100 !== 0) break;
        adj = FPRE[t]; i++; continue;
      }
      if (MULT[t] !== undefined && (hasCur || adj)) {
        const m = MULT[t];
        cur = (hasCur ? cur : 1) * m;
        if (m >= 1000) { total += cur; cur = 0; hasCur = false; } else hasCur = true;
        lastWasDigit = false; i++; continue;
      }
      // spoken decimal: "4 point 2"
      if (tags[i] && tags[i].has('point') && hasCur && i + 1 < n && isDigitTok(tokens[i + 1])) {
        const d = tokens[i + 1];
        cur = parseFloat(`${Math.trunc(cur)}.${d}`); i += 2; continue;
      }
      const v = numValueOf(t);
      if (v === null) break;
      if (!isDigitTok(t) && AMBIG.has(t) && i > start) {
        const next = tokens[i + 1];
        if (!(next !== undefined && (MULT[next] !== undefined || NUM_CONTEXT.some((c) => tags[i + 1].has(c))))) break;
      }
      const val = v + adj; adj = 0;
      if (!hasCur && total === 0) { cur = val; hasCur = true; }
      else if (!hasCur && total > 0 && val < 1000) { cur = val; hasCur = true; }
      else if (hasCur && cur >= 100 && cur % 100 === 0 && val < 100 && !(lastWasDigit && isDigitTok(t))) { cur += val; }
      else if (hasCur && cur >= 20 && cur < 100 && cur % 10 === 0 && val < 10 && !isDigitTok(t)) { cur += val; }
      else break; // a new, separate number starts here
      lastWasDigit = isDigitTok(t);
      i++;
    }
    const value = Math.round((total + (hasCur ? cur : 0)) * 1000) / 1000;
    if (i === start) { i++; continue; }
    out.push({ value, start, end: i - 1 });
  }
  return out;
}

// ---------------------------------------------------------------- helpers on an analysis

export const has = (a, concept) => a.tags.some((s) => s.has(concept));
export const hasAny = (a, concepts) => concepts.some((c) => has(a, c));
export const idxOf = (a, concept) => a.tags.findIndex((s) => s.has(concept));
export const allIdx = (a, concept) => a.tags.map((s, i) => (s.has(concept) ? i : -1)).filter((i) => i >= 0);
export const isNumTok = (a, i) => a.numIndex[i] >= 0;

/** Tokens that are not in any concept and not numbers — names, items, notes. */
export function unknownIdx(a) {
  return a.tokens.map((t, i) => i).filter((i) => !isNumTok(a, i) && a.tags[i].size === 0 && a.tokens[i].length > 1
    && MULT[a.tokens[i]] === undefined && FPRE[a.tokens[i]] === undefined);
}

/** The number closest to (and preferably right after) a token index. */
export function numberNear(a, idx, { after = true, maxDist = 3, exclude = new Set() } = {}) {
  let best = null, bestD = Infinity;
  a.nums.forEach((n, k) => {
    if (exclude.has(k)) return;
    let d;
    if (n.start > idx) d = n.start - idx;            // after the word: "chhati 34"
    else if (n.end < idx) d = (idx - n.end) + (after ? 0.5 : 0); // before the word: "34 chhati"
    else return;
    if (d <= maxDist && d < bestD) { best = k; bestD = d; }
  });
  return best;
}

/** The number directly followed by a token tagged with one of the concepts ("12 mazdoor", "6 litre"). */
export function numberBefore(a, concepts) {
  for (let k = 0; k < a.nums.length; k++) {
    const nx = a.nums[k].end + 1;
    if (nx < a.tokens.length && concepts.some((c) => a.tags[nx].has(c))) return k;
  }
  return null;
}

/** Title-case Latin names; leave native scripts alone. */
export function displayName(s) {
  return s.split(' ').map((w) => (/^[a-z]/.test(w) ? w[0].toUpperCase() + w.slice(1) : w)).join(' ');
}

/** Strip glued case suffixes ("रमेशला" → "रमेश") — only when a known person matches, or for safe long suffixes. */
export function stripNameSuffix(tok, known = []) {
  const knownNorm = known.map((k) => normalize(k));
  for (const suf of SUFFIXES) {
    if (tok.length > suf.length + 1 && tok.endsWith(suf)) {
      const base = tok.slice(0, -suf.length);
      if (knownNorm.some((k) => k === base || k.split(' ')[0] === base)) return base;
      if (['च्या', 'कडून', 'कडे', 'ने', 'चे', 'चा', 'ची', 'ला'].includes(suf) && base.length >= 3) return base;
    }
  }
  return tok;
}

// ---------------------------------------------------------------- yes / no

/** Parse a confirmation answer: {yes:true} | {yes:false, correction:number|null} | null (not a yes/no). */
export function parseConfirm(text) {
  const a = analyze(text);
  if (!a.tokens.length) return null;
  const firstTags = a.tags[0];
  const correction = a.nums.length ? a.nums[a.nums.length - 1].value : null;
  if (firstTags.has('yes') && !firstTags.has('no') && correction === null) return { yes: true }; // "haan na", "haan sahi hai"
  if (has(a, 'no') && (firstTags.has('no') || a.tokens.length <= 3 || correction !== null)) return { yes: false, correction };
  if (has(a, 'yes') && !has(a, 'no')) return { yes: true };
  if (correction !== null && a.tokens.length <= 3) return { yes: false, correction };
  return null;
}

// ---------------------------------------------------------------- periods and dates

const pad = (n) => String(n).padStart(2, '0');
export const isoDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const addDays = (d, k) => { const x = new Date(d); x.setDate(x.getDate() + k); return x; };

/** Detect a period in a question: today, yesterday, this_week, last_week, this_month, last_month, custom "1 se 15 tareekh", or null. */
export function detectPeriod(a) {
  // "1 se 15 tareekh" / "1 ते 15 तारीख" / "from 1 to 15"
  const dw = idxOf(a, 'date_word');
  if (dw >= 0 && a.nums.length >= 2) {
    const before = a.nums.filter((n) => n.end < dw);
    if (before.length >= 2) {
      const from = before[before.length - 2].value, to = before[before.length - 1].value;
      if (from >= 1 && to <= 31 && from <= to) return { key: 'custom', from, to };
    }
  }
  for (const key of ['last_month', 'last_week', 'this_month', 'this_week', 'today', 'yesterday']) if (has(a, key)) return { key };
  return null;
}

/** [startISO, endISO] for a period. Weeks start on Monday. */
export function periodRange(period, now = new Date()) {
  const key = period && period.key ? period.key : period || 'all';
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  switch (key) {
    case 'today': return [isoDate(today), isoDate(today)];
    case 'yesterday': { const y = addDays(today, -1); return [isoDate(y), isoDate(y)]; }
    case 'this_week': { const s = addDays(today, -((today.getDay() + 6) % 7)); return [isoDate(s), isoDate(today)]; }
    case 'last_week': { const s = addDays(today, -((today.getDay() + 6) % 7) - 7); return [isoDate(s), isoDate(addDays(s, 6))]; }
    case 'this_month': return [isoDate(new Date(today.getFullYear(), today.getMonth(), 1)), isoDate(today)];
    case 'last_month': {
      const s = new Date(today.getFullYear(), today.getMonth() - 1, 1);
      const e = new Date(today.getFullYear(), today.getMonth(), 0);
      return [isoDate(s), isoDate(e)];
    }
    case 'custom': {
      const s = new Date(today.getFullYear(), today.getMonth(), period.from);
      const e = new Date(today.getFullYear(), today.getMonth(), period.to);
      return [isoDate(s), isoDate(e)];
    }
    default: return ['0000-01-01', '9999-12-31'];
  }
}

/** Date an entry happened: "kal" (yesterday) for logs; default today. */
export function entryDate(a, now = new Date(), lang = 'hi') {
  if (has(a, 'yesterday') && !has(a, 'tomorrow')) return isoDate(addDays(now, -1));
  if (has(a, 'dayafter')) return isoDate(addDays(now, -2));
  return isoDate(now);
}

/**
 * Future date for deliveries: "Shukravaar", "kal" (tomorrow in Hindi), "udya", "parso", "5 din mein", "28 tareekh".
 * Returns {date, numIdx} — numIdx = number consumed by the date (so it's not mistaken for a price).
 */
export function futureDate(a, now = new Date(), lang = 'hi') {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  for (let wd = 0; wd < 7; wd++) {
    if (has(a, `wd${wd}`)) {
      let diff = (wd - today.getDay() + 7) % 7; if (diff === 0) diff = 7;
      return { date: isoDate(addDays(today, diff)), numIdx: null };
    }
  }
  // "28 tareekh"
  const dw = idxOf(a, 'date_word');
  if (dw >= 0) {
    const k = numberNear(a, dw, { after: false, maxDist: 2 });
    if (k !== null && a.nums[k].value >= 1 && a.nums[k].value <= 31) {
      const day = a.nums[k].value;
      let d = new Date(today.getFullYear(), today.getMonth(), day);
      if (d < today) d = new Date(today.getFullYear(), today.getMonth() + 1, day);
      return { date: isoDate(d), numIdx: k };
    }
  }
  // "5 din mein" / "5 दिवसांनी"
  const k = numberBefore(a, ['day']);
  if (k !== null) {
    const nx = a.nums[k].end + 2;
    const within = (nx < a.tokens.length && a.tags[nx].has('within')) || /दिवसांनी|दिवसात|दिनात/.test(a.tokens[a.nums[k].end + 1] || '');
    if (within || has(a, 'delivery')) return { date: isoDate(addDays(today, a.nums[k].value)), numIdx: k };
  }
  if (has(a, 'dayafter')) return { date: isoDate(addDays(today, 2)), numIdx: null };
  if (has(a, 'tomorrow')) return { date: isoDate(addDays(today, 1)), numIdx: null };
  // Hindi "kal" with a delivery means tomorrow (Marathi "काल" is yesterday — not used for deliveries).
  if (has(a, 'yesterday') && lang !== 'mr') return { date: isoDate(addDays(today, 1)), numIdx: null };
  return { date: null, numIdx: null };
}

// ---------------------------------------------------------------- formatting

/** Indian number format: 123456 → "1,23,456"; keeps up to 2 decimals. */
export function formatIN(n) {
  if (n === null || n === undefined || isNaN(n)) return '0';
  const neg = n < 0; n = Math.abs(n);
  const r = Math.round(n * 100) / 100;
  let [int, dec] = String(r).split('.');
  if (int.length > 3) int = int.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' + int.slice(-3);
  return (neg ? '-' : '') + int + (dec ? '.' + dec : '');
}
export const rupees = (n) => `₹${formatIN(n)}`;

/** Short human date: "2026-12-04" → "4 Dec". */
export function shortDate(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m - 1]}`;
}

// ---------------------------------------------------------------- cross-script name matching
// "रमेश", "Ramesh", "রমেশ", "ரமேஷ்" → the same phonetic key "rms", so names match whatever script
// the speech engine returns. Brahmic scripts share one layout, so we shift them onto Devanagari first.

const DEVA_CONS = {
  'क': 'k', 'ख': 'k', 'ग': 'g', 'घ': 'g', 'ङ': 'n', 'च': 'c', 'छ': 'c', 'ज': 'j', 'झ': 'j', 'ञ': 'n', 'ट': 't', 'ठ': 't', 'ड': 'd', 'ढ': 'd',
  'ण': 'n', 'त': 't', 'थ': 't', 'द': 'd', 'ध': 'd', 'न': 'n', 'ऩ': 'n', 'प': 'p', 'फ': 'f', 'ब': 'b', 'भ': 'b', 'म': 'm', 'य': 'y', 'र': 'r', 'ऱ': 'r',
  'ल': 'l', 'ळ': 'l', 'ऴ': 'l', 'व': 'v', 'श': 's', 'ष': 's', 'स': 's', 'ह': 'h', 'ं': 'n', 'ँ': 'n',
};
const DEVA_VOW = { 'अ': 'a', 'आ': 'a', 'इ': 'i', 'ई': 'i', 'उ': 'u', 'ऊ': 'u', 'ए': 'i', 'ऐ': 'a', 'ओ': 'u', 'औ': 'a', 'ऋ': 'r' };
const BRAHMIC_BASES = [0x0980, 0x0A00, 0x0A80, 0x0B00, 0x0B80, 0x0C00, 0x0C80, 0x0D00];

function toDevanagari(s) {
  let out = '';
  for (const ch of s) {
    const c = ch.codePointAt(0);
    const base = BRAHMIC_BASES.find((b) => c >= b && c < b + 0x80);
    out += base ? String.fromCodePoint(c - base + 0x0900) : ch;
  }
  return out;
}

/** Phonetic skeleton of one word: consonants only (plus a leading vowel). */
export function phoneticKey(word) {
  let s = toDevanagari(String(word || '').normalize('NFC').replace(/़/g, '')).toLowerCase();
  let lat = '';
  for (const ch of s) {
    if (DEVA_CONS[ch]) lat += DEVA_CONS[ch];
    else if (DEVA_VOW[ch]) lat += lat ? '' : DEVA_VOW[ch];
    else if (/[a-z]/.test(ch)) lat += ch;
  }
  if (/[a-z]/.test(s)) {
    lat = lat.replace(/sh/g, 's').replace(/ch/g, 'c').replace(/kh/g, 'k').replace(/gh/g, 'g').replace(/th/g, 't').replace(/dh/g, 'd')
      .replace(/ph/g, 'f').replace(/bh/g, 'b').replace(/w/g, 'v').replace(/z/g, 'j').replace(/q/g, 'k').replace(/x/g, 'ks');
    const first = lat[0];
    const rest = lat.slice(1).replace(/[aeiou]/g, '');
    lat = (/[aeiou]/.test(first) ? ({ a: 'a', e: 'i', i: 'i', o: 'u', u: 'u' }[first]) : first) + rest;
  }
  return lat.replace(/(.)\1+/g, '$1');
}

/** Same person? Exact (normalized) or same phonetic key on every word that both names have. */
export function sameName(a, b) {
  const na = normalize(a), nb = normalize(b);
  if (na === nb) return true;
  const wa = na.split(' '), wb = nb.split(' ');
  const n = Math.min(wa.length, wb.length);
  for (let i = 0; i < n; i++) { const ka = phoneticKey(wa[i]), kb = phoneticKey(wb[i]); if (ka.length < 2 || ka !== kb) return false; }
  return true;
}

/** Does a spoken word match the first word of a known name (any script)? */
export function firstNameMatches(word, known) {
  const w = normalize(word);
  const k1 = normalize(known).split(' ')[0];
  if (w === k1) return true;
  const kw = phoneticKey(w);
  return kw.length >= 2 && kw === phoneticKey(k1);
}
