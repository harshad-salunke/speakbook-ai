// Conversation tests: the assistant asks for what's missing, offers choices from the user's data, confirms, acts.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorkspace } from '../frontend/templates.js';
import { Dialogue, Onboarding, parsePhone } from '../frontend/dialogue.js';

const NOW = new Date(2026, 10, 25, 10, 0, 0);

function setup(persona, lang = 'hi') {
  const ws = createWorkspace(persona, { lang, name: 'Test' });
  const entries = [];
  const d = new Dialogue({ ws, getEntries: () => entries, now: () => NOW });
  const run = (text) => {
    const out = d.handle(text);
    for (const ef of out.effects) {
      if (ef.type === 'save') for (const e of ef.entries) entries.push({ ...e, id: entries.length + 1 });
      if (ef.type === 'undo') entries.pop();
    }
    return out;
  };
  return { ws, entries, d, run };
}

test('onboarding by voice: work → name → workspace', () => {
  const o = new Onboarding('hi');
  assert.equal(o.start().say, 'नमस्ते! आप क्या काम करते हैं?');
  const s1 = o.step('Main kirana dukaan chalata hoon');
  assert.equal(s1.persona, 'kirana');
  assert.equal(s1.say, 'आपकी दुकान या काम का नाम क्या है?');
  const s2 = o.step('Sai General Store');
  assert.ok(s2.done);
  assert.equal(s2.ws.name, 'Sai General Store');
  assert.deepEqual(s2.ws.registers.map((r) => r.key), ['udhaar', 'stock', 'sales']);
  const c = new Onboarding('hi');
  c.step('Main photographer hoon');
  assert.equal(c.stage, 'custom');
  c.step('Shoot, payment, advance');
  const w = c.step('Click Studio').ws;
  assert.equal(w.registers.length, 3);
});

test('kirana: speak → read-back → haan → saved; nahi 300 corrects; undo', () => {
  const { run, entries } = setup('kirana');
  let o = run('Ramesh 250 udhaar');
  assert.equal(o.say, 'Ramesh, ₹250 उधार. सही है?');
  assert.ok(o.listen, 'mic opens automatically for the answer');
  o = run('nahi, 300');
  assert.match(o.say, /₹300/);
  o = run('haan');
  assert.equal(o.say, 'सेव हो गया।');
  assert.equal(entries.length, 1);
  assert.equal(entries[0].delta, 300);
  o = run('galat ho gaya');
  assert.equal(entries.length, 0);
});

test('construction: "इस month का bill बनाओ" → किसका? → घंटे या दिन? → total → PDF → WhatsApp by voice', () => {
  const { run, entries, ws } = setup('construction');
  // 22 full days + 3 half days for Ramesh, some days for Suresh and Imran
  for (let d = 1; d <= 22; d++) entries.push({ register: 'labour', kind: 'attendance', person: 'Ramesh', date: `2026-11-${String(d).padStart(2, '0')}`, values: { status: 'present' } });
  for (const d of [23, 24, 25]) entries.push({ register: 'labour', kind: 'attendance', person: 'Ramesh', date: `2026-11-${d}`, values: { status: 'half' } });
  entries.push({ register: 'labour', kind: 'attendance', person: 'Suresh', date: '2026-11-20', values: { status: 'present' } });
  entries.push({ register: 'labour', kind: 'attendance', person: 'Imran', date: '2026-11-21', values: { status: 'present' } });
  let o = run('इस month का bill बनाओ');
  assert.match(o.say, /किसका\?/);
  assert.match(o.say, /Ramesh/); assert.match(o.say, /Suresh/); assert.match(o.say, /Imran/);
  assert.match(o.say, /सबका/);
  o = run('रमेश का');
  assert.equal(o.say, 'रेट घंटे का है या पूरे दिन का?');
  o = run('दिन का 700');
  assert.match(o.say, /22 × ₹700 \+ 3 × ₹350 = ₹16,450/);
  assert.match(o.say, /PDF बना दूं\?/);
  assert.equal(ws.settings.labour.wage, 700);
  o = run('हाँ');
  const pdf = o.effects.find((e) => e.type === 'pdf');
  assert.ok(pdf); assert.equal(pdf.person, 'Ramesh');
  assert.match(o.say, /WhatsApp पर भेजूं\?/);
  o = run('हाँ');
  assert.equal(o.say, 'किसको भेजूं? नंबर बोलिए।');
  o = run('98765 43210');
  assert.match(o.say, /9 8 7 6 5 4 3 2 1 0/);
  o = run('हाँ');
  const wa = o.effects.find((e) => e.type === 'whatsapp');
  assert.equal(wa.phone, '9876543210');
  assert.match(wa.text, /Ramesh/);
  assert.equal(ws.people.ramesh.phone, '9876543210', 'number saved for next time');
  // next time it remembers the number
  o = run('Ramesh ko hisaab bhejo');
  assert.match(o.say, /9 8 7 6 5 4 3 2 1 0/);
});

test('milk centre: "6 litre doodh" asks which farmer, then saves', () => {
  const { run, entries } = setup('milkcentre');
  run('Shankar subah 6 litre fat 4.2'); run('haan');
  run('Ganesh subah 5 litre fat 4'); run('haan');
  let o = run('6 litre doodh');
  assert.match(o.say, /किसका\?/);
  assert.match(o.say, /Ganesh/);
  o = run('गणेश'); // spoken in Devanagari, saved earlier in Latin → still matches
  assert.match(o.say, /Ganesh, .*6 लीटर/);
  run('haan');
  assert.equal(entries.filter((e) => e.person === 'Ganesh').length, 2);
  // PDF needs a rate → asked
  o = run('Shankar ka is mahine ka PDF banao');
  assert.match(o.say, /रेट/);
  o = run('45');
  assert.match(o.say, /6 लीटर × ₹45 = ₹270/);
  o = run('haan');
  assert.ok(o.effects.find((e) => e.type === 'pdf'));
});

test('answer needs a rate → asks, remembers, answers', () => {
  const { run, ws } = setup('milkcentre');
  run('Shankar subah 10 litre'); run('haan');
  let o = run('Shankar ka kitna hisaab?');
  assert.match(o.say, /रेट क्या है/);
  o = run('50 rupaye');
  assert.equal(ws.settings.milk.rate, 50);
  assert.match(o.say, /10 लीटर × ₹50 = ₹500/);
});

test('context: "aur Suresh ka?" reuses register and period', () => {
  const { run } = setup('kirana');
  run('Ramesh 250 udhaar'); run('haan');
  run('Suresh 400 udhaar'); run('haan');
  let o = run('Ramesh ka kitna baaki?');
  assert.match(o.say, /₹250/);
  o = run('aur Suresh ka?');
  assert.match(o.say, /Suresh का ₹400 बाकी/);
});

test('phone numbers by voice', () => {
  assert.equal(parsePhone('98765 43210'), '9876543210');
  assert.equal(parsePhone('+91 98765-43210'), '9876543210');
  assert.equal(parsePhone('९८७६५४३२१०'), '9876543210');
  assert.equal(parsePhone('12345'), null);
});

test('tailor persona asks its own questions (whose measurement?)', () => {
  const { run } = setup('tailor');
  run('Meena chhati 34 kamar 28'); run('haan');
  let o = run('naap batao');
  assert.match(o.say, /किसका\?.*Meena/);
});
