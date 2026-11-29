// Node tests for the SpeakBook AI engine. Run: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze, normalize, parseConfirm, detectPeriod, formatIN, futureDate } from '../frontend/parser.js';
import { detectPersona, createWorkspace, buildCustomWorkspace, PERSONAS } from '../frontend/templates.js';
import { interpret, applySetting, fillSlot, finishEntries, applyCorrection, hisaabText } from '../frontend/engine.js';
import { detectLanguageName } from '../frontend/dialogue.js';
import { LANGS } from '../frontend/i18n.js';

const NOW = new Date(2026, 10, 25, 10, 0, 0); // Wed 25 Nov 2026
const nums = (s) => analyze(s).nums.map((n) => n.value);
let idc = 0;
const save = (entries, res) => { for (const e of res.entries) entries.push({ ...e, id: ++idc }); return entries; };
const ws = (p, lang = 'hi') => createWorkspace(p, { lang, name: 'Test' });

// ---------------------------------------------------------------- numbers
test('numbers: digits, native digits, words, fractions', () => {
  assert.deepEqual(nums('Ramesh 250 udhaar'), [250]);
  assert.deepEqual(nums('रमेश २५० उधार'), [250]);
  assert.deepEqual(nums('রমেশ ২৫০ ধার'), [250]);
  assert.deepEqual(nums('ரமேஷ் ௨௫௦ கடன்'), [250]);
  assert.deepEqual(nums('chhati saade 34'), [34.5]);
  assert.deepEqual(nums('sava 2 kilo'), [2.25]);
  assert.deepEqual(nums('paune 15'), [14.75]);
  assert.deepEqual(nums('dedh sau'), [150]);
  assert.deepEqual(nums('dhai hazaar'), [2500]);
  assert.deepEqual(nums('do hazaar paanch sau rupaye'), [2500]);
  assert.deepEqual(nums('thirty four'), [34]);
  assert.deepEqual(nums('पाचशे रुपये'), [500]);
  assert.deepEqual(nums('साडेतीन लिटर'), [3.5]);
  assert.deepEqual(nums('fat 4.2'), [4.2]);
  assert.deepEqual(nums('4,500 bikri'), [4500]);
  assert.deepEqual(nums('250 likh do'), [250], '"do" here means "give", not 2');
  assert.deepEqual(nums('do litre doodh'), [2]);
});

test('normalize: nukta, chandrabindu, punctuation', () => {
  assert.equal(normalize('हाँ, ज़रूर!'), normalize('हां जरूर'));
  assert.equal(normalize('₹250/-'), 'rs 250');
});

test('confirm: haan / nahi / correction', () => {
  assert.deepEqual(parseConfirm('haan'), { yes: true });
  assert.deepEqual(parseConfirm('हो'), { yes: true });
  assert.deepEqual(parseConfirm('हाँ सही है'), { yes: true });
  assert.deepEqual(parseConfirm('yes'), { yes: true });
  assert.deepEqual(parseConfirm('ஆமா'), { yes: true });
  assert.deepEqual(parseConfirm('nahi'), { yes: false, correction: null });
  assert.deepEqual(parseConfirm('nahi, 300'), { yes: false, correction: 300 });
  assert.deepEqual(parseConfirm('नाही'), { yes: false, correction: null });
});

test('periods', () => {
  assert.equal(detectPeriod(analyze('is mahine kitna doodh')).key, 'this_month');
  assert.equal(detectPeriod(analyze('पिछले महीने')).key, 'last_month');
  assert.equal(detectPeriod(analyze('या आठवड्यात किती मजूर')).key, 'this_week');
  assert.equal(detectPeriod(analyze('aaj ki bikri')).key, 'today');
  assert.deepEqual(detectPeriod(analyze('1 se 15 tareekh tak')), { key: 'custom', from: 1, to: 15 });
  assert.equal(formatIN(123456), '1,23,456');
  assert.equal(futureDate(analyze('delivery shukravaar'), NOW).date, '2026-11-27');
  assert.equal(futureDate(analyze('5 din mein'), NOW).date, '2026-11-30');
  assert.equal(futureDate(analyze('28 tareekh ko'), NOW).date, '2026-11-28');
});

// ---------------------------------------------------------------- personas
test('persona detection in many languages', () => {
  assert.equal(detectPersona('Main kirana dukaan chalata hoon'), 'kirana');
  assert.equal(detectPersona('मैं किराना दुकान चलाता हूं'), 'kirana');
  assert.equal(detectPersona('Main construction ka thekedaar hoon'), 'construction');
  assert.equal(detectPersona('मी शिंपी आहे'), 'tailor');
  assert.equal(detectPersona('I run a boutique'), 'tailor');
  assert.equal(detectPersona('मेरे पास दो गाय और एक भैंस है'), 'dairy');
  assert.equal(detectPersona('Main gaon mein doodh sankalan kendra chalata hoon'), 'milkcentre');
  assert.equal(detectPersona('मी गृहिणी आहे'), 'household');
  assert.equal(detectPersona('நான் மளிகை கடை நடத்துகிறேன்'), 'kirana');
  assert.equal(detectPersona('আমি দর্জি'), 'tailor');
  assert.equal(detectPersona('నేను కాంట్రాక్టర్'), 'construction');
  assert.equal(detectPersona('Main photographer hoon'), null);
});

test('every persona builds a different home', () => {
  const keys = Object.keys(PERSONAS);
  const sigs = keys.map((k) => ws(k).registers.map((r) => r.key).join(','));
  assert.equal(new Set(sigs.map((s, i) => `${keys[i]}:${s}`)).size, keys.length);
  assert.notEqual(sigs[0], sigs[1]);
  for (const l of LANGS) {
    const w = createWorkspace('kirana', { lang: l.code });
    assert.ok(w.registers[0].exampleText.length > 3, `example for ${l.code}`);
  }
});

test('custom persona from spoken list', () => {
  const w = buildCustomWorkspace('Shoot, payment aur advance', { lang: 'hi', work: 'photographer' });
  assert.deepEqual(w.registers.map((r) => r.title), ['Shoot', 'Payment', 'Advance']);
  assert.equal(w.registers[1].kind, 'payment');
});

// ---------------------------------------------------------------- kirana flow
test('kirana: udhaar, multi-register, balance question', () => {
  const w = ws('kirana');
  const E = [];
  let r = interpret('Ramesh 250 udhaar', w, E, { now: NOW });
  assert.equal(r.type, 'entries');
  assert.equal(r.entries[0].person, 'Ramesh');
  assert.equal(r.entries[0].delta, 250);
  assert.match(r.text, /Ramesh, ₹250 उधार/);
  save(E, r);
  r = interpret('Ramesh ne 100 diye aur aaj ki bikri 4500', w, E, { now: NOW });
  assert.equal(r.type, 'entries');
  assert.equal(r.entries.length, 2);
  assert.equal(r.entries[0].register, 'udhaar');
  assert.equal(r.entries[0].delta, -100);
  assert.equal(r.entries[1].register, 'sales');
  assert.equal(r.entries[1].values.amount, 4500);
  save(E, r);
  r = interpret('Ramesh ka kitna baaki hai?', w, E, { now: NOW });
  assert.equal(r.type, 'answer');
  assert.equal(r.value, 150);
  assert.match(r.text, /Ramesh का ₹150 बाकी है/);
  r = interpret('Aaj ki bikri kitni?', w, E, { now: NOW });
  assert.equal(r.value, 4500);
  r = interpret('रमेश 300 उधार और सुरेश 200', w, E, { now: NOW });
  assert.equal(r.entries.length, 2);
  assert.equal(r.entries[1].delta, 200, 'second clause inherits udhaar');
});

test('kirana: unclear routing asks which register / credit or payment', () => {
  const w = ws('kirana');
  let r = interpret('250 likh do', w, [], { now: NOW });
  assert.equal(r.type, 'clarify');
  assert.equal(r.slot, 'register');
  r = interpret('Ramesh 250', w, [], { now: NOW });
  assert.equal(r.type, 'clarify');
  assert.equal(r.slot, 'direction');
  assert.equal(r.question, 'उधार है या जमा?');
  const filled = fillSlot(r.entries, r.index, 'direction', 'udhaar', w, []);
  const done = finishEntries(filled, w, []);
  assert.equal(done.type, 'entries');
  assert.equal(done.entries[0].delta, 250);
});

test('kirana: duplicate names ask which one', () => {
  const w = ws('kirana');
  const E = [{ register: 'udhaar', kind: 'ledger', person: 'Ramesh Patil', date: '2026-11-20', values: { amount: 100, direction: 'credit' }, delta: 100 },
    { register: 'udhaar', kind: 'ledger', person: 'Ramesh Joshi', date: '2026-11-20', values: { amount: 50, direction: 'credit' }, delta: 50 }];
  const r = interpret('Ramesh 250 udhaar', w, E, { now: NOW });
  assert.equal(r.type, 'clarify');
  assert.equal(r.slot, 'person');
  assert.match(r.question, /Ramesh (Patil|Joshi) या Ramesh (Joshi|Patil)/);
  const l = fillSlot(r.entries, r.index, 'person', 'Joshi', w, E);
  assert.equal(l[0].person, 'Ramesh Joshi');
});

test('corrections and actions', () => {
  const w = ws('kirana');
  const r = interpret('Ramesh 250 udhaar', w, [], { now: NOW });
  const c = parseConfirm('nahi, 300');
  const fixed = applyCorrection(r.entries, c.correction);
  assert.equal(fixed[0].delta, 300);
  assert.equal(interpret('Excel banao', w, []).action, 'excel');
  assert.equal(interpret('galat ho gaya', w, []).action, 'undo');
  assert.equal(interpret('samjhao', w, []).action, 'repeat');
  assert.equal(interpret('business badlo', w, []).action, 'reset');
  const s = interpret('Ramesh ko hisaab bhejo', w, [{ register: 'udhaar', person: 'Ramesh', date: '2026-11-25', values: { amount: 5 }, delta: 5 }]);
  assert.equal(s.action, 'send');
  assert.equal(s.person, 'Ramesh');
});

// ---------------------------------------------------------------- Marathi
test('marathi: entries and questions', () => {
  const w = ws('kirana', 'mr');
  const E = [];
  let r = interpret('रमेशला 500 उधार', w, E, { now: NOW });
  assert.equal(r.entries[0].person, 'रमेश');
  save(E, r);
  r = interpret('रमेशने 200 दिले', w, E, { now: NOW });
  assert.equal(r.entries[0].person, 'रमेश');
  assert.equal(r.entries[0].delta, -200);
  save(E, r);
  r = interpret('रमेशचे किती बाकी?', w, E, { now: NOW });
  assert.equal(r.value, 300);
  assert.match(r.text, /रमेश यांचे ₹300 बाकी आहेत/);
});

// ---------------------------------------------------------------- construction
test('construction: head count, material, expense, wage, labour bill', () => {
  const w = ws('construction');
  const E = [];
  let r = interpret('Aaj 12 mazdoor aaye, cement 40 bori', w, E, { now: NOW });
  assert.equal(r.type, 'entries');
  assert.equal(r.entries.length, 2);
  assert.equal(r.entries[0].values.count, 12);
  assert.equal(r.entries[1].register, 'material');
  assert.equal(r.entries[1].values.qty, 40);
  assert.equal(r.entries[1].values.item, 'Cement');
  save(E, r);
  // 4 more days of 10 → 12 + 40 = 52 man-days this week (Mon 23 – Wed 25)
  for (const d of ['2026-11-23', '2026-11-24']) E.push({ register: 'labour', kind: 'attendance', date: d, values: { count: 20 }, person: null });
  r = interpret('Diesel 800 kharcha', w, E, { now: NOW });
  assert.equal(r.entries[0].register, 'expenses');
  assert.equal(r.entries[0].values.note, 'Diesel');
  r = interpret('Ek mazdoor 700 rupaye roz', w, E, { now: NOW });
  assert.equal(r.type, 'setting');
  assert.equal(r.value, 700);
  assert.equal(r.wage_type, 'daily');
  applySetting(w, r);
  r = interpret('Is hafte kitne mazdoor aaye?', w, E, { now: NOW });
  assert.equal(r.type, 'answer');
  assert.match(r.text, /52 मजदूर-दिन/);
  assert.match(r.text, /52 × ₹700 = ₹36,400/);
  const b = interpret('Is hafte ka labour bill banao, ek mazdoor 700 rupaye roz', w, E, { now: NOW });
  assert.equal(b.action, 'pdf');
  assert.equal(b.register, 'labour');
  assert.equal(b.period.key, 'this_week');
  assert.deepEqual(b.missing, []);
});

test('construction: hours, half day, overtime and "kiska bill?" follow-up', () => {
  const w = ws('construction');
  const E = [];
  for (const s of ['Ramesh ne 6 ghante kaam kiya', 'Suresh half day', 'Imran 2 ghante overtime', 'Ramesh aaya']) {
    const r = interpret(s, w, E, { now: NOW });
    assert.equal(r.type, 'entries', s);
    save(E, r);
  }
  assert.equal(E[0].values.hours, 6);
  assert.equal(E[1].values.status, 'half');
  assert.equal(E[2].values.overtime, 2);
  const r = interpret('इस month का bill बनाओ', w, E, { now: NOW });
  assert.equal(r.action, 'pdf');
  assert.ok(r.missing.includes('person'));
  assert.ok(r.missing.includes('wage_type'));
});

// ---------------------------------------------------------------- tailor
test('tailor: measurements with fractions, orders, sanity check', () => {
  const w = ws('tailor');
  const E = [];
  let r = interpret('Meena, chhati 34, kamar 28, baah saade 14', w, E, { now: NOW });
  assert.equal(r.type, 'entries');
  assert.deepEqual(r.entries[0].values.fields, { chest: 34, waist: 28, sleeve: 14.5 });
  assert.equal(r.entries[0].person, 'Meena');
  save(E, r);
  r = interpret('Meena blouse delivery Shukravaar, 500 rupaye, 200 advance', w, E, { now: NOW });
  assert.equal(r.type, 'entries');
  const o = r.entries[0].values;
  assert.equal(o.item, 'Blouse'); assert.equal(o.price, 500); assert.equal(o.advance, 200); assert.equal(o.balance, 300);
  assert.equal(o.delivery, '2026-11-27');
  save(E, r);
  r = interpret('Meena chhati 340', w, E, { now: NOW });
  assert.equal(r.type, 'invalid');
  r = interpret('Meena chhati kamar 28', w, E, { now: NOW });
  assert.equal(r.type, 'unclear', 'field without a number → ask again');
  r = interpret('Meena ka naap batao', w, E, { now: NOW });
  assert.match(r.text, /छाती 34/);
});

// ---------------------------------------------------------------- milk centre
test('milk centre: farmer entries, missing farmer, rate, statement', () => {
  const w = ws('milkcentre');
  const E = [];
  let r = interpret('Shankar subah 6 litre, fat 4.2', w, E, { now: NOW });
  assert.equal(r.type, 'entries');
  assert.equal(r.entries[0].person, 'Shankar');
  assert.equal(r.entries[0].values.qty, 6);
  assert.equal(r.entries[0].values.fat, 4.2);
  assert.equal(r.entries[0].values.shift, 'morning');
  save(E, r);
  save(E, interpret('Ganesh shaam 5 litre fat 4', w, E, { now: NOW }));
  r = interpret('6 litre doodh', w, E, { now: NOW });
  assert.equal(r.type, 'clarify');
  assert.equal(r.slot, 'person');
  assert.match(r.question, /Shankar|Ganesh/);
  r = interpret('Rate 45 rupaye litre', w, E, { now: NOW });
  assert.equal(r.type, 'setting'); assert.equal(r.key, 'rate'); assert.equal(r.value, 45);
  applySetting(w, r);
  save(E, interpret('Shankar ko 100 diye', w, E, { now: NOW }));
  r = interpret('Shankar ka is mahine ka hisaab', w, E, { now: NOW });
  assert.equal(r.type, 'answer');
  assert.match(r.text, /6 लीटर × ₹45 = ₹270/);
  assert.equal(r.value, 170);
  r = interpret('Shankar ka is mahine ka PDF banao', w, E, { now: NOW });
  assert.equal(r.action, 'pdf'); assert.equal(r.person, 'Shankar'); assert.deepEqual(r.missing, []);
});

// ---------------------------------------------------------------- dairy farmer
test('dairy farmer: milk with shift and fat, income', () => {
  const w = ws('dairy', 'mr');
  const E = [];
  let r = interpret('सकाळी 6 लिटर फॅट 4.2', w, E, { now: NOW });
  assert.equal(r.entries[0].values.qty, 6);
  assert.equal(r.entries[0].values.fat, 4.2);
  save(E, r);
  r = interpret('Dairy se 4000 mile', w, E, { now: NOW });
  assert.equal(r.entries[0].register, 'money_received');
  r = interpret('सरासरी फॅट किती?', w, E, { now: NOW });
  assert.equal(r.value, 4.2);
});

// ---------------------------------------------------------------- household
test('household: milk × rate, maid absence and salary', () => {
  const w = ws('household');
  const E = [];
  for (let d = 1; d <= 24; d++) E.push({ register: 'milk', kind: 'quantity', date: `2026-11-${String(d).padStart(2, '0')}`, values: { qty: 2, unit: 'litre', item: 'milk' } });
  let r = interpret('Aaj 2 litre doodh aaya', w, E, { now: NOW });
  assert.equal(r.entries[0].register, 'milk');
  save(E, r);
  r = interpret('Doodhwale ko kitna dena hai?', w, E, { now: NOW });
  assert.match(r.text, /50 लीटर × ₹60 = ₹3,000/);
  r = interpret('Bai aaj nahi aayi', w, E, { now: NOW });
  assert.equal(r.entries[0].register, 'maid');
  assert.equal(r.entries[0].values.status, 'absent');
  save(E, r);
  E.push({ register: 'maid', kind: 'attendance', person: 'Bai', date: '2026-11-10', values: { status: 'absent' } });
  r = interpret('Bai ki salary 3000', w, E, { now: NOW });
  assert.equal(r.type, 'setting');
  applySetting(w, r);
  r = interpret('Bai kitne din nahi aayi?', w, E, { now: NOW });
  assert.match(r.text, /2 दिन छुट्टी/);
  assert.match(r.text, /₹3,000 × 28\/30 = ₹2,800/);
  r = interpret('900 litre doodh aaya', w, E, { now: NOW });
  assert.equal(r.type, 'invalid');
});

// ---------------------------------------------------------------- English + other Indian languages
test('english and other languages', () => {
  const w = ws('kirana', 'en');
  const E = [];
  let r = interpret('Ramesh 250 credit', w, E, { now: NOW });
  assert.equal(r.entries[0].delta, 250); save(E, r);
  r = interpret('Ramesh paid 100', w, E, { now: NOW });
  assert.equal(r.entries[0].delta, -100); save(E, r);
  r = interpret('How much does Ramesh owe?', w, E, { now: NOW });
  assert.equal(r.value, 150);

  const ta = ws('kirana', 'ta'); const T = [];
  r = interpret('ரமேஷ் 250 கடன்', ta, T, { now: NOW });
  assert.equal(r.type, 'entries'); assert.equal(r.entries[0].delta, 250); save(T, r);
  r = interpret('ரமேஷ் எவ்வளவு பாக்கி?', ta, T, { now: NOW });
  assert.equal(r.value, 250);

  const bn = ws('kirana', 'bn'); const B = [];
  r = interpret('রমেশ ৩০০ ধার', bn, B, { now: NOW }); assert.equal(r.entries[0].delta, 300); save(B, r);
  r = interpret('রমেশ ১০০ দিয়েছে', bn, B, { now: NOW }); assert.equal(r.entries[0].delta, -100); save(B, r);
  r = interpret('রমেশ কত বাকি?', bn, B, { now: NOW }); assert.equal(r.value, 200);

  const te = ws('construction', 'te');
  r = interpret('ఈరోజు 12 కూలీలు వచ్చారు', te, [], { now: NOW });
  assert.equal(r.entries[0].values.count, 12);

  const gu = ws('household', 'gu');
  r = interpret('આજે 2 લિટર દૂધ', gu, [], { now: NOW });
  assert.equal(r.entries[0].values.qty, 2);

  const ur = ws('kirana', 'ur');
  r = interpret('رمیش 500 ادھار', ur, [], { now: NOW });
  assert.equal(r.entries[0].delta, 500);
});

test('every language: register examples parse into entries', () => {
  for (const l of LANGS) {
    for (const p of Object.keys(PERSONAS)) {
      const w = createWorkspace(p, { lang: l.code });
      for (const r of w.registers) {
        const res = interpret(r.exampleText, w, [], { now: NOW });
        assert.ok(['entries', 'clarify'].includes(res.type), `${l.code}/${p}/${r.key}: "${r.exampleText}" → ${res.type} ${res.text || ''}`);
        if (res.type === 'entries') assert.equal(res.entries[0].register, r.key, `${l.code}/${p}: "${r.exampleText}"`);
      }
    }
  }
});

test('language picked by voice', () => {
  assert.equal(detectLanguageName('Tamil'), 'ta');
  assert.equal(detectLanguageName('தமிழ்'), 'ta');
  assert.equal(detectLanguageName('मराठी'), 'mr');
  assert.equal(detectLanguageName('mujhe hindi chahiye'), 'hi');
  assert.equal(detectLanguageName('বাংলা'), 'bn');
  assert.equal(detectLanguageName('kuch bhi'), null);
});

test('whatsapp hisaab text', () => {
  const w = ws('kirana');
  const E = [{ register: 'udhaar', kind: 'ledger', person: 'Ramesh', date: '2026-11-25', values: { amount: 250, direction: 'credit' }, delta: 250 }];
  const txt = hisaabText(w, E, { person: 'Ramesh', now: NOW });
  assert.match(txt, /Ramesh का ₹250 बाकी है/);
});
