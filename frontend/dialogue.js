// SpeakBook AI — dialogue manager. A slot-filling state machine that turns one-shot dictation into a
// two-way voice conversation: listen → understand → ask for what's missing (offering choices from the
// user's own data) → confirm → act → speak the result.
//
// It is pure logic: handle(text) returns { say, effects, listen, state }. The app performs the effects
// (save entries, make PDF, open WhatsApp …) and speaks `say`. `listen: true` = auto-open the mic.

import { analyze, has, normalize, parseConfirm, rupees } from './parser.js';
import { t, LANGS, joinChoices } from './i18n.js';
import {
  interpret, finishEntries, fillSlot, applyCorrection, applySetting, clarifyQuestion, knownPeople, todaySummary, hisaabText,
  billNeeds, computeAnswer, reg, answer, resolvePerson, pickChoice,
} from './engine.js';
import { registerTitle, detectPersona, buildCustomWorkspace, createWorkspace } from './templates.js';
import * as calc from './calc.js';

/** Language picked by voice: "Tamil", "தமிழ்", "mujhe marathi chahiye" → code. */
export function detectLanguageName(text) {
  const n = ` ${normalize(text)} `;
  for (const l of LANGS) for (const name of l.names) if (n.includes(` ${normalize(name)} `)) return l.code;
  return null;
}

/** Phone number from speech: "98765 43210", "nau aath saat …", "+91 98…" → 10 digits or null. */
export function parsePhone(text) {
  const a = analyze(text);
  let digits = String(text).replace(/[०-९০-৯੦-੯૦-૯୦-୯௦-௯౦-౯೦-೯൦-൯٠-٩]/g, (c) => {
    const s = analyze(c).norm; return s;
  }).replace(/\D/g, '');
  if (digits.length < 10) digits = a.nums.map((n) => String(n.value)).join('');
  if (digits.length > 10 && digits.startsWith('91')) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  return digits.length === 10 ? digits : null;
}

const spaced = (d) => d.split('').join(' ');

export class Dialogue {
  /**
   * @param {object} opts { ws, getEntries: () => entries[], now?: () => Date, aiOn?: boolean }
   */
  constructor({ ws, getEntries, now, aiOn = false }) {
    this.ws = ws;
    this.getEntries = getEntries;
    this.now = now || (() => new Date());
    this.aiOn = aiOn;
    this.state = { mode: 'idle' };
    this.lastAnswer = null;
    this.lastSpoken = '';
    this.retries = 0;
  }

  get lang() { return this.ws.lang; }
  reply(say, { effects = [], listen = false, show, choices = [] } = {}) {
    if (say) this.lastSpoken = say;
    return { say, effects, listen, show: show || say, state: this.state.mode, choices };
  }
  idle() { this.state = { mode: 'idle' }; this.retries = 0; }

  /** Main entry point: one user utterance → one assistant turn. */
  handle(text) {
    const s = this.state;
    switch (s.mode) {
      case 'confirm': return this.onConfirm(text);
      case 'clarify': return this.onClarify(text);
      case 'clarify_question': return this.onClarifyQuestion(text);
      case 'need': return this.onNeed(text);
      case 'pdf_slots': return this.onPdfSlot(text);
      case 'confirm_pdf': return this.onConfirmPdf(text);
      case 'confirm_send': return this.onConfirmSend(text);
      case 'ask_phone': return this.onPhone(text);
      case 'confirm_phone': return this.onConfirmPhone(text);
      default: return this.onIdle(text);
    }
  }

  // ------------------------------------------------------------ idle
  onIdle(text) {
    const r = interpret(text, this.ws, this.getEntries(), { now: this.now(), lastAnswer: this.lastAnswer });
    return this.route(r, text);
  }

  route(r, text) {
    const L = this.lang;
    switch (r.type) {
      case 'entries':
        this.state = { mode: 'confirm', entries: r.entries };
        return this.reply(r.text, { listen: true });
      case 'clarify':
        if (r.entries) {
          this.state = { mode: 'clarify', entries: r.entries, index: r.index, slot: r.slot, question: r.question };
        } else {
          this.state = { mode: 'clarify_question', pending: r.pending, choices: r.choices, question: r.question };
        }
        return this.reply(r.question, { listen: true, choices: r.choiceLabels || r.choices || [] });
      case 'unclear': case 'invalid':
        this.idle();
        return this.reply(r.text, { listen: true, effects: [{ type: 'highlight', fields: r.fields || [r.field] }] });
      case 'answer':
        this.lastAnswer = r;
        if (r.need) {
          this.state = { mode: 'need', slot: r.need, register: r.register, text, head: r.text };
          const q = clarifyQuestion(r.need, { item: registerTitle(reg(this.ws, r.register), L) }, this.ws, this.getEntries());
          return this.reply(`${r.text}. ${q.question}`, { listen: true });
        }
        this.idle();
        return this.reply(r.text, { show: r.formula ? `${r.text}` : r.text });
      case 'setting': {
        const say = applySetting(this.ws, r);
        this.idle();
        return this.reply(say, { effects: [{ type: 'settings', settings: this.ws.settings }] });
      }
      case 'action': return this.onAction(r, text);
      case 'unknown':
      default:
        this.idle();
        if (this.aiOn) return this.reply('', { effects: [{ type: 'ai_ask', question: text }] });
        return this.reply(r.text || t('sorry', L), { listen: false });
    }
  }

  // ------------------------------------------------------------ entries: confirm / clarify
  onConfirm(text) {
    const c = parseConfirm(text);
    const L = this.lang;
    if (!c) { this.idle(); return this.onIdle(text); } // user started something new
    if (c.yes) {
      const entries = this.state.entries;
      this.idle();
      return this.reply(t('saved', L), { effects: [{ type: 'save', entries }] });
    }
    if (c.correction !== null) {
      const list = applyCorrection(this.state.entries, c.correction);
      const r = finishEntries(list, this.ws, this.getEntries());
      return this.route(r, text);
    }
    this.idle();
    return this.reply(t('cancelled', L), { listen: true });
  }

  onClarify(text) {
    const s = this.state;
    const L = this.lang;
    const list = fillSlot(s.entries, s.index, s.slot, text, this.ws, this.getEntries(), { now: this.now() });
    if (!list) {
      if (++this.retries >= 3) { this.idle(); return this.reply(t('cancelled', L)); }
      return this.reply(`${t('say_again', L)} ${s.question}`, { listen: true });
    }
    this.retries = 0;
    return this.route(finishEntries(list, this.ws, this.getEntries()), text);
  }

  onClarifyQuestion(text) {
    const s = this.state;
    const a = analyze(text);
    const pick = pickChoice(text, s.choices || []);
    this.idle();
    if (!pick) return this.reply(`${t('say_again', this.lang)} ${s.question}`, { listen: true });
    const r = answer(s.pending.text, this.ws, this.getEntries(), { now: this.now(), person: pick, lastAnswer: this.lastAnswer });
    return this.route(r, s.pending.text);
  }

  // ------------------------------------------------------------ missing rate / salary for an answer
  onNeed(text) {
    const s = this.state;
    const a = analyze(text);
    if (!a.nums.length) { this.idle(); return this.onIdle(text); }
    const v = a.nums[a.nums.length - 1].value;
    const setting = s.slot === 'salary' ? { register: s.register, key: 'salary', value: v } : { register: s.register, key: 'rate', value: v, unit: 'litre' };
    applySetting(this.ws, setting);
    this.idle();
    const r = interpret(s.text, this.ws, this.getEntries(), { now: this.now() });
    const out = this.route(r, s.text);
    out.effects = [{ type: 'settings', settings: this.ws.settings }, ...out.effects];
    return out;
  }

  // ------------------------------------------------------------ actions
  onAction(r, text) {
    const L = this.lang;
    switch (r.action) {
      case 'reset': this.idle(); return this.reply('', { effects: [{ type: 'reset' }] });
      case 'undo': this.idle(); return this.reply(t('undo_done', L), { effects: [{ type: 'undo' }] });
      case 'repeat': {
        const say = this.lastSpoken || todaySummary(this.ws, this.getEntries(), this.now()).text;
        return this.reply(say);
      }
      case 'excel': this.idle(); return this.reply(t('excel_ready', L), { effects: [{ type: 'excel', register: r.register }] });
      case 'pdf': {
        const act = { ...r, missing: [...(r.missing || [])] };
        const effects = [];
        if (act.setting) { applySetting(this.ws, act.setting); effects.push({ type: 'settings', settings: this.ws.settings }); }
        if (act.missing.length) {
          this.state = { mode: 'pdf_slots', act, asked: true };
          const out = this.askPdfSlot();
          out.effects = [...effects, ...out.effects];
          return out;
        }
        return this.makePdf(act, effects);
      }
      case 'send': return this.startSend(r);
      default: this.idle(); return this.reply(t('sorry', L));
    }
  }

  askPdfSlot() {
    const { act } = this.state;
    const slot = act.missing[0];
    const r = reg(this.ws, act.register);
    let q;
    let labels = [];
    if (slot === 'person') {
      const choices = act.choices || knownPeople(this.ws, this.getEntries(), act.register).slice(0, 4);
      act.choices = choices;
      const n = choices.length;
      const word = this.ws.personWord || '';
      const lead = n > 1 && word ? `${n} ${word}: ` : '';
      labels = act.action === 'send' ? [...choices] : [...choices, t('w_everyone', this.lang)];
      q = { question: t('ask_person', this.lang, { choices: `${lead}${joinChoices(labels, this.lang)}?` }) };
    } else {
      q = clarifyQuestion(slot, { item: r ? registerTitle(r, this.lang) : '' }, this.ws, this.getEntries());
      labels = q.choiceLabels || [];
    }
    this.state.question = q.question;
    return this.reply(q.question, { listen: true, choices: labels });
  }

  onPdfSlot(text) {
    const { act } = this.state;
    const slot = act.missing[0];
    const a = analyze(text);
    const L = this.lang;
    const effects = [];
    const st = (this.ws.settings[act.register] = this.ws.settings[act.register] || {});
    let ok = false;
    if (slot === 'person') {
      if (has(a, 'all')) { act.all = true; ok = true; }
      else {
        const pick = pickChoice(text, act.choices || []);
        if (pick) { act.person = pick; ok = true; }
        else {
          const res = resolvePerson(text.replace(/[?।.]/g, '').split(' ')[0], this.ws, this.getEntries());
          if (res && !res.isNew && res.name) { act.person = res.name; ok = true; }
        }
      }
    } else if (slot === 'wage_type') {
      if (has(a, 'perhour') || has(a, 'hour')) { st.wage_type = 'hourly'; ok = true; }
      else if (has(a, 'perday') || has(a, 'day') || has(a, 'fullday')) { st.wage_type = 'daily'; ok = true; }
      if (ok && a.nums.length) { st.wage = a.nums[a.nums.length - 1].value; act.missing = act.missing.filter((m) => m !== 'wage'); }
    } else if (['wage', 'rate', 'salary'].includes(slot)) {
      if (a.nums.length) {
        const v = a.nums[a.nums.length - 1].value;
        if (slot === 'wage') st.wage = v; else if (slot === 'rate') st.rate = v; else st.salary = v;
        if (slot === 'wage' && !st.wage_type) st.wage_type = has(a, 'hour') || has(a, 'perhour') ? 'hourly' : 'daily';
        ok = true;
      }
    }
    if (!ok) {
      if (++this.retries >= 3) { this.idle(); return this.reply(t('cancelled', L)); }
      return this.reply(`${t('say_again', L)} ${this.state.question}`, { listen: true });
    }
    this.retries = 0;
    if (slot !== 'person') effects.push({ type: 'settings', settings: this.ws.settings });
    act.missing = act.missing.filter((m) => m !== slot);
    // after choosing a person, a bill may still need a wage type / rate
    for (const n of billNeeds(this.ws, act.register, act.person)) if (!act.missing.includes(n)) act.missing.push(n);
    if (act.missing.length) { const out = this.askPdfSlot(); out.effects = [...effects, ...out.effects]; return out; }
    // all slots known → speak the working and ask "PDF बना दूं?"
    const summary = this.billSummary(act);
    this.state = { mode: 'confirm_pdf', act };
    return this.reply(`${summary.text}. ${t('make_pdf_q', L)}`, { listen: true, effects });
  }

  billSummary(act) {
    const r = reg(this.ws, act.register);
    if (!r) return { text: '' };
    return computeAnswer(r, act.all ? null : act.person, act.period || { key: 'this_month' }, analyze(''), this.ws, this.getEntries(), this.now());
  }

  makePdf(act, effects = []) {
    const L = this.lang;
    const summary = this.billSummary(act);
    this.state = { mode: 'confirm_send', act };
    this.lastAnswer = { register: act.register, person: act.person, period: act.period };
    return this.reply(`${summary.text}. ${t('pdf_ready', L)} ${t('send_q', L)}`, {
      listen: true,
      effects: [...effects, { type: 'pdf', register: act.register, person: act.all ? null : act.person, period: act.period, summary: summary.text, formula: summary.formula }],
    });
  }

  onConfirmPdf(text) {
    const c = parseConfirm(text);
    if (!c) { this.idle(); return this.onIdle(text); }
    if (!c.yes) { this.idle(); return this.reply(t('cancelled', this.lang)); }
    return this.makePdf(this.state.act);
  }

  onConfirmSend(text) {
    const c = parseConfirm(text);
    if (!c) { this.idle(); return this.onIdle(text); }
    if (!c.yes) { this.idle(); return this.reply('👍'); }
    const { act } = this.state;
    return this.startSend({ action: 'send', person: act.person, register: act.register, all: act.all, withPdf: true });
  }

  // ------------------------------------------------------------ WhatsApp by voice
  startSend(r) {
    const L = this.lang;
    const E = this.getEntries();
    if (r.missing && r.missing.includes('person')) {
      this.state = { mode: 'pdf_slots', act: { action: 'send', register: r.register, missing: ['person'], choices: r.choices, period: { key: 'all' } } };
      return this.askPdfSlot();
    }
    if (r.all) {
      // bulk: one message per person with a saved number, confirmed once
      const names = knownPeople(this.ws, E, r.register);
      const withPhone = names.filter((n) => this.phoneOf(n));
      const msgs = withPhone.map((n) => ({ person: n, phone: this.phoneOf(n), text: hisaabText(this.ws, E, { person: n, now: this.now() }) }));
      this.idle();
      if (!msgs.length) return this.reply(t('ask_number', L), { listen: false });
      return this.reply(`${msgs.length} WhatsApp: ${joinChoices(withPhone, L)}`, { effects: [{ type: 'whatsapp_bulk', messages: msgs }] });
    }
    const text = hisaabText(this.ws, E, { person: r.person, register: r.register, now: this.now() });
    const phone = r.phone || (r.person ? this.phoneOf(r.person) : null);
    const send = { person: r.person, register: r.register, text, withPdf: !!r.withPdf };
    if (phone) {
      this.state = { mode: 'confirm_phone', send, phone };
      return this.reply(`${r.person ? r.person + ', ' : ''}${spaced(phone)}. ${t('confirm_q', L)}`, { listen: true });
    }
    this.state = { mode: 'ask_phone', send };
    return this.reply(t('ask_number', L), { listen: true });
  }

  phoneOf(name) {
    const p = (this.ws.people || {})[normalize(name)];
    return p && p.phone ? p.phone : null;
  }

  onPhone(text) {
    const L = this.lang;
    const phone = parsePhone(text);
    if (!phone) {
      if (++this.retries >= 3) { this.idle(); return this.reply(t('cancelled', L)); }
      return this.reply(`${t('say_again', L)} ${t('ask_number', L)}`, { listen: true });
    }
    this.retries = 0;
    this.state = { mode: 'confirm_phone', send: this.state.send, phone };
    return this.reply(`${spaced(phone)}. ${t('confirm_q', L)}`, { listen: true });
  }

  onConfirmPhone(text) {
    const c = parseConfirm(text);
    const { send, phone } = this.state;
    if (!c) {
      const p = parsePhone(text);
      if (p) { this.state.phone = p; return this.reply(`${spaced(p)}. ${t('confirm_q', this.lang)}`, { listen: true }); }
      this.idle(); return this.onIdle(text);
    }
    if (!c.yes) { this.state = { mode: 'ask_phone', send }; return this.reply(t('ask_number', this.lang), { listen: true }); }
    const effects = [{ type: 'whatsapp', phone, text: send.text, person: send.person, withPdf: send.withPdf }];
    if (send.person) {
      this.ws.people = this.ws.people || {};
      this.ws.people[normalize(send.person)] = { name: send.person, phone };
      effects.push({ type: 'people', people: this.ws.people });
    }
    this.idle();
    return this.reply('WhatsApp ✓', { effects });
  }
}

// ---------------------------------------------------------------- onboarding (voice only, after the language tap)

/**
 * Onboarding state machine: work → (custom items) → business name → workspace.
 * step(text) returns { say, done, ws?, listen }.
 */
export class Onboarding {
  constructor(lang) { this.lang = lang; this.stage = 'work'; this.persona = null; this.work = ''; this.items = ''; }
  start() { return { say: t('ask_work', this.lang), listen: true }; }
  step(text) {
    const L = this.lang;
    if (this.stage === 'work') {
      this.work = text;
      this.persona = detectPersona(text);
      if (!this.persona) { this.stage = 'custom'; return { say: t('ask_custom', L), listen: true, persona: null }; }
      this.stage = 'name';
      return { say: t('ask_name', L), listen: true, persona: this.persona };
    }
    if (this.stage === 'custom') { this.items = text; this.stage = 'name'; return { say: t('ask_name', L), listen: true }; }
    if (this.stage === 'name') {
      const name = String(text).trim().replace(/[.।]$/, '').replace(/^(\p{L})/u, (c) => c.toUpperCase());
      const ws = this.persona ? createWorkspace(this.persona, { lang: L, name }) : buildCustomWorkspace(this.items, { lang: L, name, work: this.work });
      this.stage = 'done';
      return { say: `${t('building', L)}`, done: true, ws };
    }
    return { say: '', done: true };
  }
}
