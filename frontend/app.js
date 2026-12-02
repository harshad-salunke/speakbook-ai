// SpeakBook AI — the app: onboarding (language → role → name), app shell (Home · Registers · Mic · Reports · Settings),
// the voice loop and every effect (save / Excel / PDF / WhatsApp).
import { LANGS, t, periodLabel, unitLabel, langInfo, ui, roleTitle, label as regLabel } from './i18n.js';
import { PERSONAS, createWorkspace, buildCustomWorkspace, registerTitle, detectPersona } from './templates.js';
import { Dialogue, detectLanguageName } from './dialogue.js';
import { describeEntry, finishEntries, reg as regOf } from './engine.js';
import { analyze, normalize, parseConfirm, rupees, formatIN, shortDate, isoDate, displayName } from './parser.js';
import * as calc from './calc.js';
import { Mic, hasMic, speak, stopSpeaking } from './voice.js';
import { icon, PERSONA_ICON, regIcon } from './icons.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const state = {
  deviceId: null, ws: null, entries: [], health: { ai: 'key not set' }, dialogue: null, screen: null, view: 'home',
  lang: null, role: null, work: '', items: '', listening: false, autoTries: 0, autoListen: false,
  lastPdf: null, lastPdfReq: null, pendingReset: false, designPending: false, log: [], openRegister: null,
  voiceMode: (() => { try { return localStorage.getItem('sb_voice') || 'smart'; } catch (_) { return 'smart'; } })(), busy: false,
};
const L = () => (state.ws ? state.ws.lang : state.lang || 'hi');

// ---------------------------------------------------------------- API

async function api(path, { method = 'GET', body, raw = false } = {}) {
  const res = await fetch(path, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  if (raw) return res;
  let data = null;
  try { data = await res.json(); } catch (_) { /* empty */ }
  if (!res.ok) { const err = new Error((data && data.error) || res.statusText); err.status = res.status; err.data = data; throw err; }
  return data;
}
function wsPayload(ws) {
  return {
    device_id: state.deviceId, lang: ws.lang, persona: ws.persona, name: ws.name, color: ws.color, icon: ws.icon, work: ws.work || '',
    registers: ws.registers.map((r) => ({ ...r, label: registerTitle(r, ws.lang) })), quick: ws.quick, personWord: ws.personWord,
    settings: ws.settings || {}, people: ws.people || {},
  };
}
const saveWorkspace = () => api('/api/workspace', { method: 'POST', body: wsPayload(state.ws) }).catch(() => toast('Could not reach the server. Your book is kept on this phone.'));
function cacheLocal() { try { localStorage.setItem('sb_ws', JSON.stringify(state.ws)); localStorage.setItem('sb_entries', JSON.stringify(state.entries.slice(-2000))); } catch (_) {} }

// ---------------------------------------------------------------- helpers

const OB_STEP = { lang: 1, role: 2, custom: 2, name: 3 };
function show(screen) {
  for (const s of ['welcome', 'lang', 'role', 'custom', 'name', 'build', 'app']) $(`screen-${s}`).hidden = s !== screen;
  $('onboard').hidden = !OB_STEP[screen];
  if (OB_STEP[screen]) {
    document.querySelectorAll('#ob-steps li').forEach((li) => {
      const n = +li.dataset.step;
      li.classList.toggle('done', n < OB_STEP[screen]);
      li.classList.toggle('on', n === OB_STEP[screen]);
    });
    obLabels();
    const sec = $(`screen-${screen}`);
    sec.classList.remove('enter'); void sec.offsetWidth; sec.classList.add('enter');
  }
  state.screen = screen;
  window.scrollTo(0, 0);
}
function obLabels() {
  const lang = state.lang || 'en';
  document.querySelectorAll('[data-obl]').forEach((el) => { el.textContent = ui(el.dataset.obl, lang); });
  if (state.lang) document.querySelector('#ob-steps li[data-step="1"] small').textContent = langInfo(state.lang).name;
}
const nextLabel = (el, text) => { el.innerHTML = `<span>${esc(text)}</span><span class="btn-arrow">${icon('arrow')}</span>`; };
let toastTimer;
function toast(msg, ms = 2800) {
  const el = $('toast'); el.textContent = msg; el.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { el.hidden = true; }, ms);
}
function setPersonaColor(color) { document.documentElement.style.setProperty('--persona', color || '#23408E'); }
function setDocLang() {
  document.documentElement.lang = L();
  document.documentElement.dir = L() === 'ur' ? 'rtl' : 'ltr';
}
function download(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
function openSheet(id) { $(id).hidden = false; }
function closeSheet(id) { $(id).hidden = true; }
document.addEventListener('click', (e) => {
  const c = e.target.closest('[data-close]');
  if (c) closeSheet(c.closest('.sheet-wrap').id);
  else if (e.target.classList.contains('sheet-wrap')) closeSheet(e.target.id);
});
function paintStaticIcons() {
  for (const id of ['brand-mark-0', 'brand-mark-1', 'ph-mark']) $(id).innerHTML = icon('logo');
  $('wl-start-ico').innerHTML = icon('arrow');
  $('wl-lock').innerHTML = icon('lock');
  $('ph-mic').innerHTML = icon('mic');
  startDemo();
  renderUses();
  $('lang-search-ico').innerHTML = icon('search');
  document.querySelectorAll('[data-arrow]').forEach((el) => { el.innerHTML = icon('arrow'); });
  const hellos = ['नमस्ते', 'নমস্কার', 'வணக்கம்', 'నమస్కారం', 'ನಮಸ್ಕಾರ', 'നമസ്കാരം', 'નમસ્તે', 'ਸਤ ਸ੍ਰੀ ਅਕਾਲ', 'ନମସ୍କାର', 'آداب', 'নমস্কাৰ', 'नमस्कार', 'Hello'];
  $('wl-marquee').innerHTML = [...hellos, ...hellos].map((w) => `<span>${esc(w)}</span>`).join('');
  $('brand-mark-2').innerHTML = icon('logo');
  $('lang-voice-ico').innerHTML = icon('mic');
  for (const id of ['lang-back', 'role-back', 'custom-back', 'name-back']) $(id).innerHTML = icon('left');
  for (const id of ['role-mic', 'custom-mic', 'name-mic', 'mic-ico']) $(id).innerHTML = icon('mic');
  $('send-btn').innerHTML = icon('send');
  $('hero-mic-ico').innerHTML = icon('mic');
  $('comp-mic').innerHTML = icon('mic'); $('rd-speak-mic').innerHTML = icon('mic'); $('convo-av').innerHTML = icon('logo');
  $('books-search-ico').innerHTML = icon('search'); $('rd-search-ico').innerHTML = icon('search');
  $('brief-refresh').innerHTML = icon('refresh');
  $('btn-repeat').innerHTML = icon('speaker');
  document.querySelectorAll('[data-ico]').forEach((el) => { el.innerHTML = icon(el.dataset.ico); });
  document.querySelectorAll('[data-close]').forEach((el) => { el.innerHTML = icon('x'); });
}

// ---------------------------------------------------------------- welcome demo: one app, every business

const DEMO = [
  { name: 'Shree Builders', role: 'Construction site', you: 'Raju, Sonu aur Pappu aaj present, 10 bag cement aaya 3800 ka',
    agent: 'Scribe', rows: [['users', 'Raju, Sonu, Pappu', 'Attendance · 3 present', '3'], ['package', 'Cement 10 bag', 'Material', '₹3,800']] },
  { name: 'Sai General Store', role: 'Kirana', you: 'Ramesh ko 500 ka udhaar, kal yaad dilana',
    agent: 'Scribe + Planner', rows: [['book', 'Ramesh', 'Udhaar', '₹500'], ['calendar', 'Ramesh se paise lene', 'Reminder · tomorrow', '']] },
  { name: 'Meena Boutique', role: 'Tailor', you: 'Priya blouse Friday delivery, 1200 mein 500 advance',
    agent: 'Scribe', rows: [['shirt', 'Priya · blouse', 'Order · Fri delivery', '₹1,200'], ['wallet', 'Advance received', 'Payments', '₹500']] },
  { name: 'Glow Salon', role: 'Salon (AI-built pages)', you: 'Neha ka facial aur haircut, 1500 UPI se',
    agent: 'Architect + Scribe', rows: [['sparkle', 'New page: Services', 'Created by Architect', 'AI'], ['cash', 'Neha · facial + haircut', 'Services · UPI', '₹1,500']] },
  { name: 'Gokul Dairy', role: 'Dairy farmer', you: 'Is mahine kitna doodh becha?',
    agent: 'Analyst', ans: '412 litre × ₹52 = ₹21,424', rows: [] },
];
let demoI = 0, demoTimer = null;
function startDemo() {
  const paint = () => {
    if ($('screen-welcome').hidden) return;
    const d = DEMO[demoI % DEMO.length]; demoI++;
    $('ph-name').textContent = d.name; $('ph-role').textContent = d.role;
    $('ph-stage').innerHTML = `<div class="ph-bubble you">${esc(d.you)}</div>
      <div class="ph-agent">${icon('sparkle')}<span>${esc(d.agent)}</span></div>
      ${d.ans ? `<div class="ph-bubble ai">${esc(d.ans)}</div>` : ''}
      ${d.rows.map(([ic, a, b2, amt]) => `<div class="ph-row">${'<span class="ph-ico">' + icon(ic) + '</span>'}<div><b>${esc(a)}</b><small>${esc(b2)}</small></div><span class="amt">${esc(amt)}</span></div>`).join('')}`;
  };
  paint();
  clearInterval(demoTimer);
  demoTimer = setInterval(paint, 4200);
}

// ---------------------------------------------------------------- welcome: worked examples, one per business

// Worked examples for the welcome page, written like a user story.
// problem: [the problem today with a real number, its source]
// step: [step name, what the owner says, what happens in the app, optional saved values [label, value, highlight?]]
const USES = [
  { key: 'tailor', tab: 'Tailor', ico: 'shirt', who: 'Meena Boutique', what: 'A tailor stitching blouses from home',
    problem: ['India has about 1.2 crore tailors. Most keep measurements and pending payments in a paper register that gets lost or smudged.', 'PLFS 2023-24'],
    steps: [
      ['Measurements', 'Sunita chhati 34, kamar 28, baah 14, lambai saade 15', 'Sunita\'s measurement card fills in while Meena holds the tape. "Saade 15" is understood as 15.5.',
        [['Chest', '34'], ['Waist', '28'], ['Sleeve', '14'], ['Length', '15.5', 1]]],
      ['New order', 'Sunita blouse, delivery Shukravaar, 500 rupaye, 200 advance', 'A blouse order is saved. "Shukravaar" becomes next Friday\'s date and the balance is worked out.',
        [['Delivery', 'Friday'], ['Price', '₹500'], ['Advance', '₹200'], ['Balance', '₹300', 1]]],
      ['Payment', 'Sunita ne 300 diye', '₹300 is added to Sunita\'s account and her balance becomes zero.',
        [['Paid', '₹300'], ['Balance', '₹0', 1]]],
      ['Old measurements', 'Sunita ka naap batao', 'Next time Sunita comes, her saved measurements show up. No need to measure again.'],
      ['Deliveries', 'Delivery kab hai?', 'Lists the coming deliveries by date, and who still has money pending.'],
      ['Bill', 'Sunita ka bill banao', 'A PDF bill is made, ready to send to Sunita on WhatsApp.'],
    ] },
  { key: 'kirana', tab: 'Kirana', ico: 'book', who: 'Sai General Store', what: 'A neighbourhood grocery shop',
    problem: ['India has about 1.3 crore kirana stores, handling 91% of grocery trade. Most udhaar is still written in a khata notebook.', 'Industry estimates; Redseer 2025'],
    steps: [
      ['Udhaar', 'Ramesh ko 500 ka udhaar', '₹500 is added to Ramesh\'s udhaar with today\'s date.',
        [['Ramesh', '+₹500 udhaar', 1]]],
      ['Payment', 'Ramesh ne 200 diye', '₹200 is taken off Ramesh\'s udhaar.',
        [['Paid', '₹200'], ['Still owes', '₹300', 1]]],
      ['Stock', 'Chawal 20 kilo aaya', '20 kg of rice is added to stock.',
        [['Rice', '+20 kg', 1]]],
      ['Daily sales', 'Aaj ki bikri 4500', 'Today\'s sales are saved.',
        [['Today', '₹4,500', 1]]],
      ['Check dues', 'Ramesh ka kitna baaki?', 'Shows Ramesh owes ₹300, added up from every udhaar and payment.'],
      ['Hisaab', 'Ramesh ka hisaab PDF banao', 'A PDF of Ramesh\'s full hisaab is made, ready to send on WhatsApp.'],
    ] },
  { key: 'construction', tab: 'Construction', ico: 'users', who: 'Shree Builders', what: 'A site contractor paying labourers every week',
    problem: ['About 5.65 crore construction workers are registered with welfare boards. Contractors still track their attendance and wages in a diary.', 'Rajya Sabha reply, Jul 2024'],
    steps: [
      ['Attendance', 'Raju, Sonu aur Pappu aaj present, Pappu aadha din', 'Today\'s attendance is marked for all three, with Pappu as half day.',
        [['Raju', 'Full day'], ['Sonu', 'Full day'], ['Pappu', 'Half day', 1]]],
      ['Material', 'Cement 40 bori aayi', '40 bags of cement are added to the site\'s material record.',
        [['Cement', '+40 bags', 1]]],
      ['Expense', 'Diesel 800 kharcha', '₹800 for diesel is saved as a site expense.',
        [['Diesel', '₹800', 1]]],
      ['Days worked', 'Is hafte kitne mazdoor aaye?', 'Shows how many days each labourer worked this week.'],
      ['Labour bill', 'Is hafte ka labour bill banao', 'Wages are worked out (days × daily rate) and a PDF bill is made.'],
    ] },
  { key: 'dairy', tab: 'Dairy', ico: 'package', who: 'Gokul Dairy', what: 'A family selling milk to the village dairy',
    problem: ['Over 8 crore farmers depend on dairy, and India produced 239 million tonnes of milk in 2023-24. Litres and fat are noted on paper slips.', 'Ministry of Animal Husbandry & Dairying, PIB 2025'],
    steps: [
      ['Morning milk', 'Subah 6 litre, fat 4.2', 'Morning milk is saved for today.',
        [['Milk', '6 L'], ['Fat', '4.2', 1]]],
      ['Evening milk', 'Shaam 5 litre, fat 4', 'Evening milk is saved for today.',
        [['Milk', '5 L'], ['Fat', '4.0', 1]]],
      ['Money received', 'Dairy se 4000 mile', '₹4,000 received from the dairy is saved.',
        [['Received', '₹4,000', 1]]],
      ['Feed', 'Chara 500 kharcha', '₹500 is saved as a feed expense.',
        [['Fodder', '₹500', 1]]],
      ['Month check', 'Is mahine kitna doodh?', 'Shows this month\'s total litres and average fat, to check against the dairy\'s payment.'],
    ] },
  { key: 'home', tab: 'Home', ico: 'wallet', who: 'Sharma household', what: 'A homemaker keeping the monthly ghar ka hisaab',
    problem: ['2.79 crore domestic workers are registered on e-Shram. Homes still track the maid\'s leave and the milkman\'s litres with marks on a calendar.', 'Ministry of Labour, Mar 2023'],
    steps: [
      ['Milk', 'Aaj 2 litre doodh aaya', '2 litres of milk are saved for today.',
        [['Milk', '2 L', 1]]],
      ['Maid', 'Bai aaj nahi aayi', 'Today is marked as a leave day for Bai.',
        [['Bai', 'Absent', 1]]],
      ['Expense', 'Sabzi 200 kharcha', '₹200 is saved under household expenses.',
        [['Vegetables', '₹200', 1]]],
      ['Milkman bill', 'Doodhwale ko kitna dena hai?', 'Adds this month\'s litres × ₹60 rate and shows what to pay.'],
      ['Maid leave', 'Bai kitne din nahi aayi?', 'Counts Bai\'s leave days this month.'],
    ] },
  { key: 'any', tab: 'Any business', ico: 'sparkle', who: 'Glow Salon', what: 'A business with no ready-made template',
    problem: ['India has 7.3 crore+ registered MSMEs: salons, clinics, transport, tuition. Few apps are made for their kind of work, or work in their language.', 'Ministry of MSME, PIB Dec 2025'],
    steps: [
      ['Set up', 'Mera salon hai, services aur customers ka hisaab rakhna hai', 'The app makes Services, Customers and Payments pages from this one sentence.'],
      ['Service', 'Neha ka facial aur haircut, 1500 UPI se', 'Neha\'s visit is saved with the amount and how she paid.',
        [['Neha', 'Facial + haircut'], ['Amount', '₹1,500', 1], ['Paid by', 'UPI']]],
      ['Booking', 'Priya ka bridal makeup, 8000, 3000 advance', 'The booking is saved with the balance still to collect.',
        [['Price', '₹8,000'], ['Advance', '₹3,000'], ['Balance', '₹5,000', 1]]],
      ['Earnings', 'Aaj kitni kamai hui?', 'Shows today\'s total from every service.'],
    ] },
];
let useKey = 'tailor';
function renderUses() {
  $('uses-tabs').innerHTML = USES.map((u) => `<button class="uses-tab" type="button" role="tab" data-use="${u.key}" aria-selected="${u.key === useKey}">
      <span class="uses-tab-ico">${icon(u.ico)}</span>${esc(u.tab)}</button>`).join('');
  const u = USES.find((x) => x.key === useKey);
  $('uses-panel').innerHTML = `<div class="uses-who"><b>${esc(u.who)}</b><span>${esc(u.what)}</span></div>
    <p class="uses-problem"><b>The problem today:</b> ${esc(u.problem[0])} <span class="src">Source: ${esc(u.problem[1])}</span></p>
    <ol class="uses-steps">${u.steps.map(([title, say, does, rec], i) => `<li class="use-step" style="--d:${i * 60}ms">
      <div class="use-top"><span class="use-n">${i + 1}</span><b>${esc(title)}</b></div>
      <div class="use-say"><small>Owner says</small><p>“${esc(say)}”</p></div>
      <div class="use-does"><span class="use-arrow" aria-hidden="true">${icon('arrow')}</span><p>${esc(does)}</p></div>
      ${rec ? `<div class="use-chips">${rec.map(([k, v, hi]) => `<span${hi ? ' class="hi"' : ''}>${esc(k)} <b>${esc(v)}</b></span>`).join('')}</div>` : ''}
    </li>`).join('')}</ol>`;
}
function pickUse(key, scroll) {
  useKey = USES.some((u) => u.key === key) ? key : 'any';
  renderUses();
  const tab = $('uses-tabs').querySelector('[aria-selected="true"]');
  $('uses-tabs').scrollLeft = tab.offsetLeft - 20;
  if (scroll) $('wl-uses').scrollIntoView({ behavior: 'smooth', block: 'start' });
}
$('uses-tabs').addEventListener('click', (e) => { const b = e.target.closest('[data-use]'); if (b) pickUse(b.dataset.use); });
document.querySelector('.wl-biz').addEventListener('click', (e) => { const b = e.target.closest('[data-use]'); if (b) pickUse(b.dataset.use, true); });

// ---------------------------------------------------------------- voice

const mic = new Mic({
  onInterim: (txt) => liveText(txt),
  onFinal: (txt, conf) => { state.listening = false; micUI('idle'); liveText(''); route(txt, conf); },
  onEnd: ({ heard }) => {
    state.listening = false; micUI('idle'); liveText('');
    if (!heard && state.autoListen) {
      state.autoListen = false;
      if (state.autoTries < 1) { state.autoTries++; say(t('listening', L()), { listen: true, keepTries: true }); }
    }
  },
  onError: (code) => {
    if (code === 'language-fallback') toast(`${langInfo(L()).en} voice typing is not on this phone. Using Hindi voice typing.`);
    else if (code === 'not-allowed' || code === 'service-not-allowed') toast('Microphone is blocked. Allow it in the browser, or type instead.');
    else if (code === 'network') toast('Voice typing needs internet in Chrome.');
  },
});

function micStatus(text) {
  // On Home the composer itself shows that we are listening; elsewhere a small pill above the mic does.
  const onHome = state.view === 'home';
  $('composer').classList.toggle('listening', !!text && onHome);
  $('type-input').placeholder = text && onHome ? text : ui('type_here', L());
  $('mic-status').textContent = onHome ? '' : (text || '');
}
function liveText(txt) {
  if (state.screen === 'app') {
    $('live').hidden = !txt; $('live').textContent = txt;
    micStatus(txt || (state.listening ? t('listening', L()) : ''));
  } else {
    const heard = { role: 'role-heard', name: 'name-heard' }[state.screen];
    if (heard) { $(heard).hidden = !txt; $(heard).textContent = txt; }
  }
}
const MIC_FOR = { lang: 'lang-voice', role: 'role-mic', custom: 'custom-mic', name: 'name-mic', app: 'mic' };
function micUI(mode) {
  for (const id of [...Object.values(MIC_FOR), 'hero-mic', 'comp-mic', 'rd-speak']) {
    const mine = MIC_FOR[state.screen] === id || (state.screen === 'app' && ['hero-mic', 'comp-mic', 'rd-speak'].includes(id));
    $(id).classList.toggle('listening', mode === 'listening' && mine);
    $(id).classList.toggle('speaking', mode === 'speaking' && mine);
  }
  if (state.screen === 'app') $('hero-title').textContent = mode === 'listening' ? t('listening', L()) : ui('hero_title', L());
  if (state.screen === 'app') micStatus(mode === 'listening' ? t('listening', L()) : '');
}
function listen({ auto = false } = {}) {
  if (!hasMic) { if (state.screen === 'app') $('type-input').focus(); return; }
  stopSpeaking();
  state.autoListen = auto;
  const lang = state.screen === 'lang' ? 'hi' : L();
  if (mic.start(lang)) { state.listening = true; micUI('listening'); }
}
/** Voice policy. 'smart' (default): speak only when SpeakBook needs you (a question, a confirmation, an answer you asked for).
 *  'always': read everything back. 'off': never speak. Listening after a question still happens in every mode. */
async function say(text, { listen: then = false, keepTries = false, need = true } = {}) {
  if (!keepTries) state.autoTries = 0;
  const speakIt = state.voiceMode === 'always' || (state.voiceMode === 'smart' && need);
  if (!text || !speakIt) { if (then) listen({ auto: true }); return; }
  micUI('speaking');
  await speak(text, L());
  micUI('idle');
  if (then && hasMic) listen({ auto: true });
}
function toggleMic() {
  if (state.listening) { mic.stop(); state.listening = false; micUI('idle'); return; }
  state.autoTries = 0;
  listen();
}
for (const id of ['mic', 'hero-mic', 'comp-mic', 'rd-speak', 'role-mic', 'custom-mic', 'name-mic']) $(id).addEventListener('click', toggleMic);

function route(text, conf) {
  switch (state.screen) {
    case 'lang': return onLangVoice(text);
    case 'role': return onRoleVoice(text);
    case 'custom': $('custom-input').value = text; return onCustomNext();
    case 'name': $('name-input').value = displayName(text.replace(/[.।]$/, '')); $('name-next').disabled = false; return setTimeout(onNameNext, 700);
    case 'app': return handleUtterance(text, conf);
    default: return null;
  }
}

// ---------------------------------------------------------------- 1. language

const GLYPH = { hi: 'अ', mr: 'म', en: 'Aa', bn: 'অ', ta: 'த', te: 'తె', kn: 'ಕ', ml: 'മ', gu: 'ગ', pa: 'ਪ', or: 'ଓ', ur: 'ع', as: 'অ' };
const HUE = { hi: 24, mr: 8, en: 220, bn: 340, ta: 280, te: 190, kn: 45, ml: 150, gu: 30, pa: 260, or: 170, ur: 140, as: 310 };
function renderLangGrid() {
  const g = $('lang-grid');
  g.innerHTML = LANGS.map((l) => `<button class="lang" role="radio" aria-checked="false" data-lang="${l.code}" type="button" style="--h:${HUE[l.code]}">
      <span class="glyph" lang="${l.code}">${esc(GLYPH[l.code])}</span>
      <span class="lang-text"><b lang="${l.code}">${esc(l.name)}</b><span>${esc(l.en)}</span></span><span class="tick">${icon('check')}</span></button>`).join('');
  g.querySelectorAll('.lang').forEach((b) => b.addEventListener('click', () => pickLang(b.dataset.lang)));
  $('lang-search').addEventListener('input', (e) => {
    const q = (e.target.value || '').trim().toLowerCase();
    let shown = 0;
    g.querySelectorAll('.lang').forEach((b) => {
      const l = langInfo(b.dataset.lang);
      const hit = !q || [l.en, l.name, ...l.names].some((n) => n.toLowerCase().includes(q));
      b.hidden = !hit; if (hit) shown++;
    });
    $('lang-empty').hidden = shown > 0;
  });
  $('wl-start').onclick = $('uses-start').onclick = () => { show('lang'); if (state.lang) pickLang(state.lang); };
  $('lang-back').onclick = () => { stopSpeaking(); mic.stop(true); show('welcome'); };
  $('lang-voice').onclick = () => {
    if (state.listening) { toggleMic(); return; }
    stopSpeaking(); listen();
  };
  $('lang-next').onclick = () => { if (state.lang) goRole(); };
}
function pickLang(code) {
  state.lang = code;
  $('lang-grid').querySelectorAll('.lang').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.lang === code)));
  $('lang-next').disabled = false;
  $('lang-next-label').textContent = ui('continue', code);
  obLabels();
}
function onLangVoice(text) {
  const code = detectLanguageName(text);
  if (code) { pickLang(code); setTimeout(goRole, 500); }
  else toast(`"${text}" ${t('say_again', 'hi')}`);
}

// ---------------------------------------------------------------- 2. role

const ROLES = ['kirana', 'construction', 'tailor', 'dairy', 'milkcentre', 'household'];

function goRole() {
  if (state.ws) { switchLanguage(state.lang); show('app'); return; }
  const lang = L();
  setDocLang();
  show('role');
  $('role-step').textContent = ui('step', lang, { n: 2 });
  $('role-title').textContent = ui('role_title', lang);
  $('role-hint').textContent = ui('role_hint', lang);
  nextLabel($('role-next'), ui('continue', lang));
  $('role-heard').hidden = true;
  const list = $('role-list');
  list.innerHTML = ROLES.map((k) => {
    const p = PERSONAS[k];
    const chips = p.registers.map((r) => `<i>${esc(regLabel(r.key, lang))}</i>`).join('');
    return `<button class="role" role="radio" aria-checked="${state.role === k}" data-role="${k}" type="button" style="--c:${p.color}">
      <span class="role-ico">${icon(PERSONA_ICON[k])}</span>
      <span class="role-text"><b>${esc(roleTitle(k, lang))}</b><span class="chips">${chips}</span></span><span class="tick">${icon('check')}</span></button>`;
  }).join('') + `<button class="role other" role="radio" aria-checked="${state.role === 'custom'}" data-role="custom" type="button">
      <span class="role-ico">${icon('plus')}</span>
      <span class="role-text"><b>${esc(ui('something_else', lang))}</b><span>${esc(ui('something_else_sub', lang))}</span></span><span class="tick">${icon('check')}</span></button>`;
  list.querySelectorAll('.role').forEach((b) => b.addEventListener('click', () => pickRole(b.dataset.role)));
  $('role-next').disabled = !state.role;
  renderMoreBiz();
}
const MORE_BIZ = [['Salon / beauty parlour', 'sparkle'], ['Clinic / doctor', 'heart'], ['Mechanic / garage', 'tool'], ['Tuition / coaching', 'book'],
  ['Transport / tempo', 'truck'], ['Restaurant / dhaba', 'store'], ['Farmer', 'wheat'], ['Pharmacy', 'package'], ['Electrician / plumber', 'bolt'],
  ['Photographer', 'note'], ['Hardware shop', 'layers'], ['Vegetable vendor', 'cash']];
function renderMoreBiz() {
  let box = $('more-biz');
  if (!box) {
    box = document.createElement('div'); box.id = 'more-biz'; box.className = 'more-biz';
    $('role-list').after(box);
  }
  box.innerHTML = `<p class="more-h">${icon('sparkle')}<span>Any other business: AI designs your pages</span></p>
    <div class="biz-chips">${MORE_BIZ.map(([n, ic]) => `<button type="button" class="biz-chip" data-biz="${esc(n)}">${icon(ic)}<span>${esc(n)}</span></button>`).join('')}</div>`;
  box.querySelectorAll('.biz-chip').forEach((b) => b.addEventListener('click', () => {
    state.role = 'custom'; state.work = b.dataset.biz; state.items = b.dataset.biz;
    pickRole('custom'); stopSpeaking(); mic.stop(true); goName();
  }));
}
function pickRole(key) {
  state.role = key;
  $('role-list').querySelectorAll('.role').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.role === key)));
  $('role-next').disabled = false;
}
function onRoleVoice(text) {
  state.work = text;
  $('role-heard').hidden = false; $('role-heard').textContent = `"${text}"`;
  pickRole(detectPersona(text) || 'custom');
  setTimeout(onRoleNext, 700);
}
function onRoleNext() {
  stopSpeaking(); mic.stop(true);
  if (!state.role) return;
  if (state.role === 'custom') return goCustom();
  goName();
}
$('role-next').addEventListener('click', onRoleNext);
$('role-back').addEventListener('click', () => { stopSpeaking(); mic.stop(true); show('lang'); });

function goCustom() {
  const lang = L();
  show('custom');
  $('custom-step').textContent = ui('step', lang, { n: 2 });
  $('custom-title').textContent = t('ask_custom', lang);
  $('custom-sub').textContent = state.work ? `"${state.work}"` : ui('something_else_sub', lang);
  nextLabel($('custom-next'), ui('continue', lang));
}
function onCustomNext() {
  const v = $('custom-input').value.trim();
  if (!v) return;
  state.items = v;
  goName();
}
$('custom-next').addEventListener('click', onCustomNext);
$('custom-back').addEventListener('click', () => { stopSpeaking(); mic.stop(true); goRole(); });

// ---------------------------------------------------------------- 3. business name

function goName() {
  const lang = L();
  show('name');
  $('name-step').textContent = ui('step', lang, { n: 3 });
  $('name-title').textContent = t('ask_name', lang);
  nextLabel($('name-next'), ui('create_book', lang));
  $('name-heard').hidden = true;
  const key = state.role;
  const color = key === 'custom' ? '#00897B' : PERSONAS[key].color;
  $('chosen-role').innerHTML = `<span class="role-ico" style="--c:${color}">${icon(PERSONA_ICON[key])}</span>${esc(key === 'custom' ? ui('something_else', lang) : roleTitle(key, lang))}`;
  $('name-next').disabled = !$('name-input').value.trim();
  renderPreview();
}
function renderPreview() {
  const lang = L(); const key = state.role;
  const p = PERSONAS[key];
  const color = p ? p.color : '#0F766E';
  const regs = p ? p.registers.map((r) => ({ title: regLabel(r.key, lang), ico: regIcon(r) })) : [{ title: state.items || ui('something_else', lang), ico: 'note' }];
  const name = $('name-input').value.trim();
  $('name-preview').style.setProperty('--c', color);
  $('name-preview').innerHTML = `<div class="pv-top"><span class="pv-mark">${icon(PERSONA_ICON[key] || 'sparkle')}</span>
      <div class="pv-t"><b class="${name ? '' : 'ph'}">${esc(name || 'Sai General Store')}</b><small>${esc(p ? roleTitle(key, lang) : ui('something_else', lang))}</small></div>
      <span class="pv-live">Preview</span></div>
    <p class="pv-h">${esc(ui('your_registers', lang))}</p>
    <ul>${regs.map((r) => `<li>${icon(r.ico)}<span>${esc(r.title)}</span><em></em></li>`).join('')}</ul>`;
}
$('name-input').addEventListener('input', () => { $('name-next').disabled = !$('name-input').value.trim(); renderPreview(); });
$('name-input').addEventListener('keydown', (e) => { if (e.key === 'Enter') onNameNext(); });
$('name-next').addEventListener('click', onNameNext);
$('name-back').addEventListener('click', () => { stopSpeaking(); mic.stop(true); if (state.role === 'custom') goCustom(); else goRole(); });

async function onNameNext() {
  const name = $('name-input').value.trim();
  if (!name || state.screen !== 'name') return;
  stopSpeaking(); mic.stop(true);
  const lang = L();
  let ws;
  if (state.role === 'custom') {
    ws = buildCustomWorkspace(state.items || state.work || 'Notes', { lang, name, work: state.work || state.items });
    if (state.health.ai === 'on') {
      try {
        const ai = await api('/api/ai/persona', { method: 'POST', body: { text: `${state.work}. ${state.items}`, lang } });
        if (ai && ai.registers && ai.registers.length) {
          ws.registers = ai.registers.map((r) => ({ ...r, concepts: [], words: (r.words || []).map(normalize) }));
          ws.quick = ai.quick && ai.quick.length ? ai.quick : ws.quick;
          ws.settings = Object.fromEntries(ws.registers.map((r) => [r.key, {}]));
        }
      } catch (_) { /* the offline custom book is fine */ }
    }
  } else {
    ws = createWorkspace(state.role, { lang, name });
  }
  ws.work = state.work;
  await buildMoment(ws);
}

async function buildMoment(ws) {
  show('build');
  setPersonaColor(ws.color);
  const lang = ws.lang;
  $('build-title').textContent = t('building', lang);
  $('build-name').textContent = ws.name;
  const list = $('build-list');
  list.innerHTML = '';
  $('build-bar').style.width = '6%';
  const speaking = Promise.resolve();
  for (const r of ws.registers) {
    await new Promise((ok) => setTimeout(ok, 420));
    const li = document.createElement('li');
    li.innerHTML = `${icon(regIcon(r))}<span>${esc(registerTitle(r, lang))}</span><span class="done">${icon('check')}</span>`;
    list.appendChild(li);
    $('build-bar').style.width = `${Math.round((list.children.length / ws.registers.length) * 100)}%`;
  }
  state.ws = ws;
  state.entries = [];
  state.log = [];
  await saveWorkspace();
  await speaking;
  await new Promise((ok) => setTimeout(ok, 350));
  enterApp(true);
}

// ---------------------------------------------------------------- app shell

function enterApp(first = false) {
  state.dialogue = new Dialogue({ ws: state.ws, getEntries: () => state.entries, aiOn: state.health.ai === 'on' });
  setPersonaColor(state.ws.color);
  setDocLang();
  show('app');
  renderChrome();
  setView('home');
  const ex = state.ws.registers[0] ? state.ws.registers[0].exampleText : '';
  const hello = `${t('ready', L())} "${ex}"`;
  if (!state.log.length) pushLog('ai', hello);
  renderLog();
  cacheLocal();
  renderHome();
  loadBrief();
}

function renderChrome() {
  const ws = state.ws;
  const lang = L();
  $('tb-mark').innerHTML = icon(PERSONA_ICON[ws.persona] || 'sparkle');
  $('tb-name').textContent = ws.name;
  $('tb-role').textContent = PERSONAS[ws.persona] ? roleTitle(ws.persona, lang) : (ws.work || ui('something_else', lang));
  $('tb-lang').innerHTML = `${icon('globe')}<span>${esc(langInfo(lang).name)}</span>`;
  document.querySelectorAll('[data-ui]').forEach((el) => { el.textContent = ui(el.dataset.ui, lang); });
  $('banner-nomic').hidden = hasMic;
  $('banner-nomic').textContent = 'Voice input works in Google Chrome. You can type below in any browser.';
  $('convo-h').textContent = ui('conversation', lang);
  $('h-try').textContent = ui('try_saying', lang);
  $('h-regs').textContent = ui('your_registers', lang);
  $('go-registers').textContent = ui('view_all', lang);
  $('type-input').placeholder = ui('type_here', lang);
  $('h-registers').textContent = ui('nav_books', lang);
  $('h-entries').textContent = ui('entries_title', lang);
  $('reg-back').innerHTML = `${icon('left')}<span>${esc(ui('nav_books', lang))}</span>`;
  $('reg-back').setAttribute('aria-label', ui('back', lang));
  $('reg-pdf').innerHTML = `${icon('pdf')}<span>${esc(ui('make_pdf', lang))}</span>`;
  $('reg-excel').innerHTML = `${icon('sheet')}<span>Excel</span>`;
  $('h-reports').textContent = ui('nav_reports', lang);
  $('reports-sub').textContent = ui('reports_sub', lang);
  $('excel-all').innerHTML = `${icon('sheet')}<span>${esc(ui('excel_all', lang))}</span>`;
  $('h-design').textContent = ui('report_design', lang);
  $('h-settings').textContent = ui('nav_settings', lang);
  $('h-assistant').textContent = ui('assistant_title', lang);
  $('h-rates').textContent = ui('rates_title', lang);
  $('h-contacts').textContent = ui('contacts_title', lang);
  $('h-language').textContent = ui('language_title', lang);
  $('btn-reset').innerHTML = `${icon('refresh')}<span>${esc(ui('start_over', lang))}</span>`;
  $('pdf-download').innerHTML = `${icon('download')}<span>${esc(ui('download', lang))}</span>`;
  $('pdf-share').innerHTML = `${icon('message')}<span>${esc(ui('send_whatsapp', lang))}</span>`;
  $('fineprint').textContent = `${t('privacy', lang)} SpeakBook AI v${state.health.version || '1'}. Built by voice with Wispr Flow.`;
  $('hero-sub').textContent = ui('hero_sub', lang);
  $('hero-title').textContent = ui('hero_title', lang);
  $('h-activity').textContent = ui('activity_title', lang);
  $('h-tasks').textContent = ui('tasks_title', lang);
  $('h-brief').textContent = ui('brief_title', lang);
  $('new-page-hint').innerHTML = `${icon('plus')}<span>${esc(ui('new_page_hint', lang))}</span>`;
  $('ai-pill').innerHTML = state.health.ai === 'on' ? '<i></i>Online · 5 AI agents' : '<i></i>Offline engine';
  $('comp-hint').textContent = ui('comp_hint', lang);
  $('books-sub').textContent = ui('books_sub', lang);
  $('books-new-hint').innerHTML = `${icon('plus')}<span>${esc(ui('new_page_hint', lang))}</span>`;
  $('books-search').placeholder = ui('search_ph', lang);
  $('rd-search').placeholder = ui('search_ph', lang);
  $('reg-say-label').textContent = ui('speak_to_add', lang);
  $('ai-pill').classList.toggle('off', state.health.ai !== 'on');
  renderVoiceToggle();
  renderSuggestions();
  renderRegisters();
}

const VOICE_MODES = { smart: ['speaker', 'Smart voice', 'Speaks only when it needs your answer'], always: ['speaker', 'Voice on', 'Reads every reply aloud'],
  off: ['speakerOff', 'Muted', 'Never speaks, only shows'] };
function renderVoiceToggle() {
  const [ic, label, tip] = VOICE_MODES[state.voiceMode] || VOICE_MODES.smart;
  const b = $('tb-voice');
  b.innerHTML = `${icon(ic)}<span>${label}</span>`; b.title = tip; b.dataset.mode = state.voiceMode;
}
$('tb-voice').addEventListener('click', () => {
  const order = ['smart', 'always', 'off'];
  state.voiceMode = order[(order.indexOf(state.voiceMode) + 1) % order.length];
  try { localStorage.setItem('sb_voice', state.voiceMode); } catch (_) {}
  if (state.voiceMode === 'off') stopSpeaking();
  renderVoiceToggle();
  toast(VOICE_MODES[state.voiceMode][2]);
});
$('brief-refresh').addEventListener('click', () => loadBrief(true));

function setView(v) {
  state.view = v;
  for (const name of ['home', 'registers', 'reports', 'settings']) $(`view-${name}`).hidden = name !== v;
  document.querySelectorAll('.tab').forEach((b) => b.classList.toggle('on', b.dataset.view === v));
  if (v === 'registers') {
    $('registers-index').hidden = !!state.openRegister; $('register-detail').hidden = !state.openRegister;
    if (state.openRegister) renderRegisterDetail(state.openRegister);
  }
  if (v === 'reports') renderReports();
  if (v === 'settings') renderSettings();
  window.scrollTo({ top: 0 });
}
document.querySelectorAll('.tab').forEach((b) => b.addEventListener('click', () => { if (b.dataset.view === 'registers') state.openRegister = null; setView(b.dataset.view); }));
$('go-registers').addEventListener('click', () => { state.openRegister = null; setView('registers'); });
$('tb-lang').addEventListener('click', () => setView('settings'));

// ---------------------------------------------------------------- conversation log

function pushLog(who, text, extra = {}) {
  if (!text) return;
  state.log.push({ who, text, ...extra });
  if (state.log.length > 30) state.log = state.log.slice(-30);
}
function renderLog() {
  const items = state.log.slice(-12);
  $('log').innerHTML = items.map((m, i) => {
    const latest = m.who === 'ai' && i === items.length - 1 ? ' latest' : '';
    const live = (m.cards || []).map((id) => state.entries.find((x) => x.id === id)).filter(Boolean);
    const cards = live.length ? `<div class="cards">${live.map((e) => {
      const r = regOf(state.ws, e.register);
      return `<div class="rcard"><span class="rc-ico">${icon(r ? regIcon(r) : 'note')}</span><span class="rc-main"><b>${esc(describeEntry({ ...e, kind: e.kind || (r && r.kind) }, state.ws))}</b>
        <small>${esc(r ? registerTitle(r, L()) : e.register)}</small></span><span class="rc-ok">${icon('check')}</span></div>`;
    }).join('')}<button class="undo" type="button" data-undo="${live.map((e) => e.id).join(',')}">${icon('refresh')}<span>${esc(ui('undo', L()))}</span></button></div>` : '';
    const pages = (m.pages || []).map((k) => regOf(state.ws, k)).filter(Boolean).map((r) => `<button class="newpage" type="button" data-open="${esc(r.key)}">${icon(regIcon(r))}<span><small>New page</small><b>${esc(registerTitle(r, L()))}</b></span>${icon('right')}</button>`).join('');
    const trace = m.trace && m.trace.length ? `<div class="mini-trace">${m.trace.map((s) => `<span>${esc(AGENT_NAME[s.agent] || s.agent)}</span>`).join('<i>›</i>')}</div>` : '';
    const av = m.who === 'ai' ? `<span class="msg-av">${icon('logo')}</span>` : '';
    return `<li class="msg ${m.who}${m.warn ? ' warn' : ''}${latest}">${av}<div class="msg-body">${trace}<div class="bubble">${esc(m.text)}</div>${m.formula ? `<div class="formula">${esc(m.formula)}</div>` : ''}${cards}${pages}</div></li>`;
  }).join('');
  if (state.log.length <= 1) {
    const ws = state.ws, lang = L();
    const reg0 = (ws.registers || []).find((r) => r.exampleText && r.kind !== 'task');
    const starters = [
      ['note', ui('st_log', lang), reg0 ? reg0.exampleText : 'Ramesh 500 udhaar'],
      ['chart', ui('st_ask', lang), (ws.quick || [])[0] || 'Is mahine ka total kitna?'],
      ['calendar', ui('remind', lang), 'Kal Sharma ji ko call karna hai, yaad dilana'],
      ['layers', ui('st_page', lang), 'Petrol kharch ke liye naya page banao'],
    ];
    $('log').insertAdjacentHTML('beforeend', `<li class="starter">${starters.map(([ic, lab, ex]) => `<button type="button" class="st-card" data-say="${esc(ex)}">
      <span class="st-ico">${icon(ic)}</span><b>${esc(lab)}</b><small>"${esc(ex)}"</small></button>`).join('')}</li>`);
    $('log').querySelectorAll('[data-say]').forEach((b) => b.addEventListener('click', () => handleUtterance(b.dataset.say, 1)));
  }
  $('log').querySelectorAll('[data-undo]').forEach((b) => b.addEventListener('click', () => undoIds(b.dataset.undo.split(',').map(Number))));
  $('log').querySelectorAll('[data-open]').forEach((b) => b.addEventListener('click', () => openRegister(b.dataset.open)));
  const lg = $('log');
  lg.scrollTop = lg.scrollHeight;
  requestAnimationFrame(() => { lg.scrollTop = lg.scrollHeight; });
}
function setChoices(choices) {
  const box = $('choices');
  box.innerHTML = '';
  for (const c of choices || []) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = `choice ${c.cls || ''}`; b.textContent = c.label;
    b.addEventListener('click', () => handleUtterance(c.send, 1));
    box.appendChild(b);
  }
  const lg = $('log');
  requestAnimationFrame(() => { lg.scrollTop = lg.scrollHeight; });
}
const yesNo = () => {
  const y = ui('yes', L()), n = ui('no', L());
  return [{ label: y, send: y === 'Yes' ? 'yes' : y, cls: 'yes' }, { label: n, send: n === 'No' ? 'no' : n, cls: 'no' }];
};

$('composer').addEventListener('submit', (e) => {
  e.preventDefault();
  const v = $('type-input').value.trim();
  if (!v) return;
  $('type-input').value = '';
  handleUtterance(v, 1);
});
$('btn-repeat').addEventListener('click', () => { const s = state.dialogue && state.dialogue.lastSpoken; if (s) say(s); });

function renderSuggestions() {
  const qs = [...(state.ws.registers || []).map((r) => r.exampleText), ...(state.ws.quick || [])].filter(Boolean).slice(0, 6);
  $('suggest').innerHTML = qs.map((q) => `<button type="button" class="q-chip">${icon('sparkle')}<span>${esc(q)}</span></button>`).join('');
  $('suggest').querySelectorAll('button').forEach((b) => b.addEventListener('click', () => handleUtterance(b.textContent.trim(), 1)));
}

// ---------------------------------------------------------------- registers

const PEOPLE = { en: 'people', hi: 'लोग', mr: 'लोक', bn: 'জন', ta: 'பேர்', te: 'మంది', kn: 'ಜನ', ml: 'പേർ', gu: 'લોકો', pa: 'ਲੋਕ', or: 'ଜଣ', ur: 'لوگ', as: 'জন' };

function regStat(r) {
  const E = state.entries;
  const lang = L();
  const st = (state.ws.settings || {})[r.key] || {};
  const month = { key: 'this_month' }, week = { key: 'this_week' };
  switch (r.kind) {
    case 'ledger': {
      const Lg = calc.ledger(E, { register: r.key });
      const n = Lg.people.filter((x) => x.balance > 0).length;
      return { stat: rupees(Lg.totalDue), sub: `${t('w_due', lang)} (${n} ${PEOPLE[lang] || PEOPLE.en})` };
    }
    case 'money': case 'payment': case 'record': {
      const m = calc.moneySum(E, { register: r.key, period: month });
      return { stat: rupees(m.total), sub: periodLabel('this_month', lang) };
    }
    case 'quantity': {
      const q = calc.quantity(E, { register: r.key, period: month }, st.rate);
      if (!q.count) return { stat: '0', sub: periodLabel('this_month', lang) };
      if (r.defaultItem === 'milk' || q.byItem.length === 1) return { stat: `${formatIN(q.qty)} ${unitLabel(q.unit, lang)}`, sub: q.value ? rupees(q.value) : periodLabel('this_month', lang) };
      return { stat: `${q.byItem.length}`, sub: q.byItem.slice(0, 2).map((i) => `${i.item} ${formatIN(i.qty)}`).join(', ') };
    }
    case 'attendance': {
      if (r.defaultPerson) {
        const m = calc.maid(E, { register: r.key, period: month }, st);
        return { stat: `${m.absent}`, sub: m.payable !== undefined ? `${t('w_payable', lang)} ${rupees(m.payable)}` : t('w_days_absent', lang) };
      }
      const w = calc.labour(E, { register: r.key, period: week }, st);
      return { stat: formatIN(w.manDays), sub: w.total !== undefined ? rupees(w.total) : `${t('w_man_days', lang)}, ${periodLabel('this_week', lang)}` };
    }
    case 'measure': return { stat: `${calc.people(E, r.key).length}`, sub: ui('entries_title', lang) };
    case 'task': return { stat: String(E.filter((x) => x.register === r.key && !(x.values || {}).done).length), sub: ui('kpi_tasks', lang) };
    case 'order': {
      const o = calc.orders(E, { register: r.key, payRegister: (state.ws.registers.find((x) => x.kind === 'payment') || {}).key });
      const next = o.upcoming[0];
      return { stat: `${o.upcoming.length}`, sub: next ? `${next.person}, ${shortDate(next.delivery)}` : t('w_delivery', lang) };
    }
    default: return { stat: String(E.filter((x) => x.register === r.key).length), sub: '' };
  }
}

function regRowHTML(r, flash) {
  const s = regStat(r);
  return `<li><button class="reg-row ${flash ? 'flash' : ''}" data-key="${esc(r.key)}" type="button">
    <span class="reg-ico">${icon(regIcon(r))}</span>
    <span class="reg-main"><b>${esc(registerTitle(r, L()))}</b><span>"${esc(r.exampleText)}"</span></span>
    <span class="reg-fig"><span class="stat">${esc(s.stat)}</span><small>${esc(s.sub)}</small></span>
    <span class="chev">${icon('right')}</span></button></li>`;
}
function renderRegisters(flashKeys = []) {
  const html = state.ws.registers.map((r) => bookCardHTML(r, flashKeys.includes(r.key))).join('');
  renderBooksSummary();
  $('home-regs').innerHTML = state.ws.registers.filter((r) => r.kind !== 'task').map((r) => pageCardHTML(r, flashKeys.includes(r.key))).join('');
  $('all-regs').innerHTML = html;
  $('home-regs').querySelectorAll('.page-card').forEach((b) => b.addEventListener('click', () => openRegister(b.dataset.key)));
  renderHome();
  document.querySelectorAll('.reg-row, .book-card').forEach((b) => b.addEventListener('click', () => openRegister(b.dataset.key)));
  filterBooks();
  if (state.view === 'registers' && state.openRegister) renderRegisterDetail(state.openRegister);
}
function openRegister(key) { state.openRegister = key; state.rdOpen = null; state.rdTab = 'people'; if ($('rd-search')) $('rd-search').value = ''; setView('registers'); }
$('reg-back').addEventListener('click', () => { state.openRegister = null; setView('registers'); });

// ---------------------------------------------------------------- khata-style books

const HUES = [12, 28, 45, 145, 170, 200, 222, 255, 285, 320, 340];
const hueOf = (name) => HUES[[...String(name || '?')].reduce((h, c) => (h * 31 + c.codePointAt(0)) >>> 0, 7) % HUES.length];
const initials = (name) => String(name || '?').trim().split(/\s+/).slice(0, 2).map((w) => [...w][0] || '').join('').toUpperCase() || '?';
const avatar = (name) => `<span class="avatar" style="--h:${hueOf(name)}">${esc(initials(name))}</span>`;
const entryAmount = (e) => {
  const v = e.values || {};
  if (e.delta !== null && e.delta !== undefined && e.kind === 'ledger') return Number(e.delta);
  const n = Number(v.amount ?? v.price);
  return Number.isFinite(n) ? n : null;
};
const lastDate = (rows) => rows.reduce((m, x) => (x.date > m ? x.date : m), '');
function dayLabel(d) {
  const today = isoDate(new Date());
  const y = new Date(); y.setDate(y.getDate() - 1);
  if (d === today) return periodLabel('today', L());
  if (d === isoDate(y)) return periodLabel('yesterday', L());
  return shortDate(d);
}

function renderBooksSummary() {
  const lang = L(), E = state.entries;
  const ledgers = state.ws.registers.filter((r) => r.kind === 'ledger');
  let get = 0, give = 0;
  for (const r of ledgers) for (const p of calc.ledger(E, { register: r.key }).people) { if (p.balance > 0) get += p.balance; else give += -p.balance; }
  const month = isoDate(new Date()).slice(0, 7);
  const money = E.filter((e) => (e.date || '').slice(0, 7) === month && !['ledger', 'task'].includes(e.kind)).reduce((sm, e) => sm + (Number((e.values || {}).amount) || 0), 0);
  const tiles = ledgers.length
    ? [['get', ui('you_get', lang), rupees(get)], ['give', ui('you_give', lang), rupees(give)], ['', ui('kpi_money', lang), rupees(money)]]
    : [['', ui('kpi_money', lang), rupees(money)], ['', ui('kpi_pages', lang), String(state.ws.registers.filter((r) => r.kind !== 'task').length)],
       ['', t('w_entries', lang), formatIN(E.filter((e) => e.kind !== 'task').length)]];
  $('books-summary').innerHTML = tiles.map(([cls, lab, val]) => `<div class="bs-tile ${cls}"><small>${esc(lab)}</small><b>${esc(val)}</b></div>`).join('');
}

function bookCardHTML(r, flash) {
  const s = regStat(r);
  const rows = state.entries.filter((x) => x.register === r.key);
  const last = lastDate(rows);
  // 7-day activity bars
  const days = [...Array(7)].map((_, i) => { const d = new Date(); d.setDate(d.getDate() - (6 - i)); const iso = isoDate(d); return rows.filter((x) => x.date === iso).length; });
  const max = Math.max(1, ...days);
  return `<li><button class="book-card ${flash ? 'flash' : ''}" data-key="${esc(r.key)}" data-title="${esc(registerTitle(r, L()).toLowerCase())}" type="button">
    <span class="bc-top"><span class="bc-ico">${icon(regIcon(r))}</span>${r.custom ? '<span class="pc-ai">AI</span>' : ''}<span class="bc-spark">${days.map((n) => `<i style="height:${Math.max(8, (n / max) * 100)}%" class="${n ? 'on' : ''}"></i>`).join('')}</span></span>
    <b class="bc-title">${esc(registerTitle(r, L()))}</b>
    <span class="bc-stat">${esc(s.stat)}</span><small class="bc-sub">${esc(s.sub || '')}</small>
    <span class="bc-foot"><span>${formatIN(rows.length)} ${esc(t('w_entries', L()))}${last ? ` · ${esc(dayLabel(last))}` : ''}</span>${icon('right')}</span></button></li>`;
}
function filterBooks() {
  const q = ($('books-search').value || '').trim().toLowerCase();
  $('all-regs').querySelectorAll('.book-card').forEach((b) => { b.parentElement.hidden = !!q && !b.dataset.title.includes(q); });
}
$('books-search').addEventListener('input', filterBooks);

const PERSON_KINDS = ['ledger', 'attendance', 'measure', 'order', 'payment'];
state.rdTab = 'people'; state.rdOpen = null;

function renderRegisterDetail(key) {
  const r = regOf(state.ws, key);
  if (!r) return;
  const lang = L();
  $('registers-index').hidden = true; $('register-detail').hidden = false;
  $('rd-hero').style.setProperty('--c', state.ws.color || 'var(--persona)');
  $('reg-ico').innerHTML = icon(regIcon(r));
  $('reg-title').textContent = registerTitle(r, lang);
  const all = state.entries.filter((x) => x.register === key);
  const people = [...new Set(all.map((x) => x.person).filter(Boolean))];
  $('rd-kind').textContent = `${formatIN(all.length)} ${t('w_entries', lang)}${people.length ? ` · ${people.length} ${PEOPLE[lang] || PEOPLE.en}` : ''}`;
  $('reg-pdf').innerHTML = `${icon('pdf')}<span>PDF</span>`;
  $('reg-excel').innerHTML = `${icon('sheet')}<span>Excel</span>`;

  // hero numbers
  const s = regStat(r);
  let stats;
  if (r.kind === 'ledger') {
    const Lg = calc.ledger(state.entries, { register: key });
    const get = Lg.people.reduce((sm, p) => sm + Math.max(0, p.balance), 0);
    const give = Lg.people.reduce((sm, p) => sm + Math.max(0, -p.balance), 0);
    stats = [['get', ui('you_get', lang), rupees(get)], ['give', ui('you_give', lang), rupees(give)]];
  } else {
    stats = [['', s.sub || registerTitle(r, lang), s.stat], ['', t('w_entries', lang), formatIN(all.length)]];
  }
  $('rd-stats').innerHTML = stats.map(([cls, lab, val]) => `<div class="rd-stat ${cls}"><small>${esc(lab)}</small><b>${esc(val)}</b></div>`).join('');

  // tabs
  const personal = PERSON_KINDS.includes(r.kind) && people.length > 0;
  if (!personal) state.rdTab = 'entries';
  $('rd-tabs').hidden = !personal;
  $('rd-tabs').innerHTML = personal ? [['people', ui('people_tab', lang)], ['entries', ui('entries_title', lang)]]
    .map(([k, lab]) => `<button type="button" role="tab" aria-selected="${state.rdTab === k}" data-tab="${k}">${esc(lab)}</button>`).join('') : '';
  $('rd-tabs').querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => { state.rdTab = b.dataset.tab; renderRegisterDetail(key); }));

  $('rd-search-wrap').hidden = all.length < 4;
  const q = ($('rd-search').value || '').trim().toLowerCase();
  const rows = q ? all.filter((x) => `${x.person || ''} ${describeEntry({ ...x, kind: x.kind || r.kind }, state.ws)}`.toLowerCase().includes(q)) : all;

  $('rd-body').innerHTML = !rows.length ? `<div class="rd-empty">${icon('mic')}<b>${esc(t('no_data', lang))}</b><span>"${esc(r.exampleText || '')}"</span></div>`
    : state.rdTab === 'people' && personal ? peopleHTML(r, rows) : entriesHTML(r, rows);
  $('reg-say').textContent = r.exampleText ? `"${r.exampleText}"` : ui('hero_title', lang);

  // wire up
  $('rd-body').querySelectorAll('[data-person]').forEach((b) => b.addEventListener('click', () => { state.rdOpen = state.rdOpen === b.dataset.person ? null : b.dataset.person; renderRegisterDetail(key); }));
  $('rd-body').querySelectorAll('[data-remind]').forEach((b) => b.addEventListener('click', (ev) => { ev.stopPropagation(); remindPerson(b.dataset.remind, Number(b.dataset.amt)); }));
  $('rd-body').querySelectorAll('[data-ppdf]').forEach((b) => b.addEventListener('click', (ev) => { ev.stopPropagation(); openPdfBuilder(key, b.dataset.ppdf); }));
  $('rd-body').querySelectorAll('.del').forEach((b) => b.addEventListener('click', async () => {
    await api(`/api/entries/${b.dataset.id}?device_id=${encodeURIComponent(state.deviceId)}`, { method: 'DELETE' });
    state.entries = state.entries.filter((x) => String(x.id) !== b.dataset.id);
    cacheLocal(); renderRegisters();
  }));
  $('reg-excel').onclick = () => downloadExcel(key).then(() => toast(t('excel_ready', lang))).catch((e) => toast(e.message));
  $('reg-pdf').onclick = () => pdfFor(r);
}
$('rd-search').addEventListener('input', () => { if (state.openRegister) renderRegisterDetail(state.openRegister); });

function peopleHTML(r, rows) {
  const lang = L();
  const by = {};
  for (const x of rows) { const k = x.person || '?'; (by[k] = by[k] || []).push(x); }
  const list = Object.entries(by).map(([name, xs]) => {
    const bal = r.kind === 'ledger' ? xs.reduce((sm, x) => sm + (Number(x.delta) || 0), 0) : null;
    return { name, xs, bal, last: lastDate(xs) };
  }).sort((a, b) => (r.kind === 'ledger' ? b.bal - a.bal : b.last.localeCompare(a.last)));
  return `<ul class="khata">${list.map((p) => {
    const open = state.rdOpen === p.name;
    let right = `<span class="kh-amt">${formatIN(p.xs.length)}<small>${esc(t('w_entries', lang))}</small></span>`;
    if (p.bal !== null) {
      const cls = p.bal > 0 ? 'get' : p.bal < 0 ? 'give' : 'zero';
      const lab = p.bal > 0 ? t('w_due', lang) : p.bal < 0 ? t('w_advance', lang) : ui('settled', lang);
      right = `<span class="kh-amt ${cls}">${esc(rupees(Math.abs(p.bal)))}<small>${esc(lab)}</small></span>`;
    }
    let detail = '';
    if (open) {
      let run = 0;
      const tx = p.xs.slice().sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id).map((x) => {
        const amt = entryAmount(x);
        if (r.kind === 'ledger') run += Number(x.delta) || 0;
        const gave = r.kind === 'ledger' && (x.delta || 0) > 0, got = r.kind === 'ledger' && (x.delta || 0) < 0;
        return `<tr><td>${esc(dayLabel(x.date))}<small>${esc(describeEntry({ ...x, kind: x.kind || r.kind }, state.ws))}</small></td>
          ${r.kind === 'ledger' ? `<td class="gave">${gave ? esc(rupees(Math.abs(amt))) : ''}</td><td class="got">${got ? esc(rupees(Math.abs(amt))) : ''}</td><td class="run">${esc(rupees(run))}</td>`
          : `<td class="run">${amt !== null ? esc(rupees(amt)) : ''}</td>`}</tr>`;
      }).reverse().join('');
      detail = `<div class="kh-detail"><table class="kh-table"><thead><tr><th></th>${r.kind === 'ledger' ? `<th class="gave">${esc(t('w_credit', lang))}</th><th class="got">${esc(t('w_paid', lang))}</th><th>${esc(ui('balance', lang))}</th>` : '<th></th>'}</tr></thead><tbody>${tx}</tbody></table>
        <div class="kh-acts">${p.bal > 0 ? `<button class="btn whatsapp sm" type="button" data-remind="${esc(p.name)}" data-amt="${p.bal}">${icon('message')}<span>${esc(ui('remind', lang))}</span></button>` : ''}
        <button class="btn secondary sm" type="button" data-ppdf="${esc(p.name)}">${icon('pdf')}<span>PDF</span></button></div></div>`;
    }
    return `<li class="${open ? 'open' : ''}"><button class="kh-row" type="button" data-person="${esc(p.name)}">${avatar(p.name)}
      <span class="kh-main"><b>${esc(p.name)}</b><small>${esc(dayLabel(p.last))} · ${formatIN(p.xs.length)} ${esc(t('w_entries', lang))}</small></span>${right}<span class="kh-chev">${icon('right')}</span></button>${detail}</li>`;
  }).join('')}</ul>`;
}

function entriesHTML(r, rows) {
  const lang = L();
  const days = {};
  for (const x of rows) (days[x.date] = days[x.date] || []).push(x);
  return Object.keys(days).sort().reverse().map((d) => {
    const xs = days[d].slice().reverse();
    const total = xs.reduce((sm, x) => { const a = entryAmount(x); return a === null ? sm : sm + Math.abs(a); }, 0);
    return `<section class="day"><header><b>${esc(dayLabel(d))}</b><span>${formatIN(xs.length)} ${esc(t('w_entries', lang))}${total ? ` · ${esc(rupees(total))}` : ''}</span></header>
      <ul class="tx">${xs.map((x) => {
        const amt = entryAmount(x);
        const cls = r.kind === 'ledger' ? ((x.delta || 0) > 0 ? 'get' : 'give') : (r.moneyType === 'expense' ? 'out' : '');
        return `<li>${x.person ? avatar(x.person) : `<span class="tx-ico">${icon(regIcon(r))}</span>`}
          <span class="tx-main">${(() => { const dsc = describeEntry({ ...x, kind: x.kind || r.kind }, state.ws); return `<b>${esc(dsc)}</b>${x.person && !dsc.includes(x.person) ? `<small>${esc(x.person)}</small>` : ''}`; })()}</span>
          ${amt !== null ? `<span class="tx-amt ${cls}">${esc(rupees(Math.abs(amt)))}</span>` : ''}
          <button class="del" data-id="${x.id}" type="button" aria-label="Delete">${icon('trash')}</button></li>`;
      }).join('')}</ul></section>`;
  }).join('');
}

function remindPerson(name, amount) {
  const p = (state.ws.people || {})[normalize(name)] || {};
  const text = `Namaste ${name} ji, ${state.ws.name}: ${rupees(amount)} ${t('w_due', L())}. 🙏`;
  window.open(waUrl(p.phone, text), '_blank');
}

// ---------------------------------------------------------------- PDF builder: choose by hand, see it live
// (Speaking "Ramesh ka PDF banao" in the home chat still works through the voice dialogue.)

const PB_PERIODS = ['today', 'this_week', 'this_month', 'last_month', 'all'];
const PB_THEMES = [['classic', 'Classic'], ['modern', 'Modern'], ['compact', 'Compact'], ['bigtext', 'Large text']];
const pb = { key: null, person: null, period: 'this_month', theme: 'classic', summary: '', seq: 0, timer: null };

function pdfFor(r, person = null) { openPdfBuilder(r.key, person); }

function openPdfBuilder(key, person = null) {
  const r = regOf(state.ws, key);
  if (!r) return;
  const lang = L();
  Object.assign(pb, { key, person, period: r.kind === 'ledger' || r.kind === 'order' || r.kind === 'measure' ? 'all' : 'this_month',
    theme: (state.ws.report && state.ws.report.theme) || 'classic' });
  $('pb-ico').innerHTML = icon(regIcon(r));
  $('pb-title').textContent = registerTitle(r, lang);
  $('pb-h-person').textContent = ui('pdf_for', lang);
  $('pb-h-period').textContent = ui('pdf_period', lang);
  $('pb-h-design').textContent = ui('report_design', lang);
  $('pb-download').innerHTML = `${icon('download')}<span>${esc(ui('download', lang))} PDF</span>`;
  $('pb-wa').innerHTML = `${icon('message')}<span>${esc(ui('send_whatsapp', lang))}</span>`;
  renderPbOptions();
  openSheet('sheet-build');
  refreshPbPreview();
}

function renderPbOptions() {
  const r = regOf(state.ws, pb.key);
  const lang = L();
  const people = [...new Set(state.entries.filter((x) => x.register === pb.key && x.person).map((x) => x.person))];
  $('pb-person-group').hidden = !people.length;
  const everyone = t('w_everyone', lang);
  $('pb-person').innerHTML = [`<button type="button" class="pb-chip" aria-pressed="${!pb.person}" data-p="">${icon('users')}<span>${esc(everyone.charAt(0).toUpperCase() + everyone.slice(1))}</span></button>`,
    ...people.map((n) => `<button type="button" class="pb-chip person" aria-pressed="${pb.person === n}" data-p="${esc(n)}">${avatar(n)}<span>${esc(n)}</span></button>`)].join('');
  $('pb-period').innerHTML = PB_PERIODS.map((k) => `<button type="button" class="pb-chip" aria-pressed="${pb.period === k}" data-per="${k}"><span>${esc(periodLabel(k, lang))}</span></button>`).join('');
  $('pb-theme').innerHTML = PB_THEMES.map(([k, n]) => `<button type="button" class="pb-theme t-${k}" aria-pressed="${pb.theme === k}" data-th="${k}">
      <span class="th-mock"><i class="h"></i><i></i><i></i><i class="s"></i><i></i></span><span>${n}</span></button>`).join('');
  $('pb-person').querySelectorAll('[data-p]').forEach((b) => b.addEventListener('click', () => { pb.person = b.dataset.p || null; renderPbOptions(); refreshPbPreview(); }));
  $('pb-period').querySelectorAll('[data-per]').forEach((b) => b.addEventListener('click', () => { pb.period = b.dataset.per; renderPbOptions(); refreshPbPreview(); }));
  $('pb-theme').querySelectorAll('[data-th]').forEach((b) => b.addEventListener('click', () => { pb.theme = b.dataset.th; renderPbOptions(); refreshPbPreview(); }));
  void r;
}

const pbReq = () => ({ device_id: state.deviceId, register_key: pb.key, person: pb.person || undefined, period: { key: pb.period }, theme: pb.theme });

function refreshPbPreview() {
  clearTimeout(pb.timer);
  $('pb-loading').hidden = false;
  pb.timer = setTimeout(async () => {
    const seq = ++pb.seq;
    try {
      const [html, js] = await Promise.all([
        api('/api/report.html', { method: 'POST', body: pbReq(), raw: true }).then((res) => res.text()),
        api('/api/report.json', { method: 'POST', body: pbReq() }),
      ]);
      if (seq !== pb.seq) return;
      $('pb-frame').srcdoc = html;
      const d = js.data || {};
      pb.summary = d.summary || '';
      $('pb-summary').innerHTML = (d.summary || d.formula)
        ? `${icon('check')}<div><b>${esc(d.summary || '')}</b>${d.formula ? `<small>${esc(d.formula)}</small>` : ''}</div>` : '';
    } catch (err) {
      if (seq === pb.seq) $('pb-summary').innerHTML = `<div><b>${esc(err.message || 'Preview failed')}</b></div>`;
    } finally {
      if (seq === pb.seq) $('pb-loading').hidden = true;
    }
  }, 120);
}

async function pbFetchPdf() {
  state.lastPdfReq = pbReq();
  const res = await api('/api/report.pdf', { method: 'POST', body: state.lastPdfReq, raw: true });
  if (!res.ok) throw new Error('The PDF could not be created. Try again.');
  const blob = await res.blob();
  const filename = decodeURIComponent(res.headers.get('X-Filename') || 'speakbook.pdf');
  state.lastPdf = { blob, filename, summary: pb.summary || decodeURIComponent(res.headers.get('X-Summary') || '') };
  return state.lastPdf;
}
$('pb-download').addEventListener('click', async () => {
  const b = $('pb-download'); b.disabled = true;
  try { const p = await pbFetchPdf(); download(p.blob, p.filename); toast(t('pdf_ready', L())); } catch (e) { toast(e.message); } finally { b.disabled = false; }
});
$('pb-wa').addEventListener('click', async () => {
  const b = $('pb-wa'); b.disabled = true;
  try {
    const p = await pbFetchPdf();
    const phone = pb.person ? (((state.ws.people || {})[normalize(pb.person)] || {}).phone) : null;
    await sharePdf(p.summary, phone);
  } catch (e) { toast(e.message); } finally { b.disabled = false; }
});

// ---------------------------------------------------------------- reports

const THEMES = [['classic', 'Classic'], ['modern', 'Modern'], ['compact', 'Compact'], ['bigtext', 'Large text']];

function renderReports() {
  const lang = L();
  $('report-list').innerHTML = state.ws.registers.map((r) => {
    const s = regStat(r);
    return `<li>
      <span class="reg-ico">${icon(regIcon(r))}</span>
      <span class="reg-main"><b>${esc(registerTitle(r, lang))}</b><span>${esc(s.stat)}   ${esc(s.sub)}</span></span>
      <span class="acts"><button class="btn secondary" data-pdf="${esc(r.key)}" type="button">${icon('pdf')}<span>PDF</span></button>
      <button class="btn secondary" data-xls="${esc(r.key)}" type="button">${icon('sheet')}<span>Excel</span></button></span></li>`;
  }).join('');
  $('report-list').querySelectorAll('[data-pdf]').forEach((b) => b.addEventListener('click', () => pdfFor(regOf(state.ws, b.dataset.pdf))));
  $('report-list').querySelectorAll('[data-xls]').forEach((b) => b.addEventListener('click', () => downloadExcel(b.dataset.xls).catch((e) => toast(e.message))));
  $('excel-all').onclick = () => downloadExcel(null).then(() => toast(t('excel_ready', lang))).catch((e) => toast(e.message));
  renderThemeRow();
}
function renderThemeRow() {
  const cur = (state.ws.report && state.ws.report.theme) || 'classic';
  const el = $('theme-row');
  el.innerHTML = THEMES.map(([k, n]) => `<button type="button" role="radio" aria-checked="${k === cur}" data-theme="${k}">${n}</button>`).join('');
  el.querySelectorAll('button').forEach((b) => b.addEventListener('click', async () => {
    const r = await api('/api/report/theme', { method: 'POST', body: { device_id: state.deviceId, theme: b.dataset.theme } });
    state.ws.report = r.report;
    renderThemeRow();
  }));
}

// ---------------------------------------------------------------- settings

function renderSettings() {
  const ws = state.ws;
  const lang = L();
  const ai = state.health.ai === 'on';
  $('status-row').innerHTML = `<span class="pill ${ai ? 'on' : 'off'}">${ai ? 'Gemini AI on' : 'AI key not set, offline mode'}</span>
    <span class="pill ${hasMic ? 'on' : 'off'}">${hasMic ? 'Voice input on' : 'Use Chrome for voice'}</span>
    <span class="pill neutral">PDF: ${esc(state.health.pdf_engine || '')}</span>`;
  const fields = [];
  for (const r of ws.registers) {
    const st = (ws.settings || {})[r.key] || {};
    const title = registerTitle(r, lang);
    if (r.kind === 'quantity' && r.defaultItem === 'milk') fields.push([r.key, 'rate', `${title}: ₹ / ${unitLabel('litre', lang)}`, st.rate]);
    if (r.kind === 'attendance' && r.defaultPerson) fields.push([r.key, 'salary', `${t('w_salary', lang)} (₹)`, st.salary]);
    if (r.kind === 'attendance' && !r.defaultPerson) {
      fields.push([r.key, 'wage', `${title}: ₹ ${t(st.wage_type === 'hourly' ? 'w_per_hour' : 'w_per_day', lang)}`, st.wage]);
      fields.push([r.key, 'hours_per_day', `${t('w_hours', lang)} / ${t('w_days', lang)}`, st.hours_per_day || 8]);
    }
    if (r.kind === 'quantity' && !r.defaultItem) for (const [item, rate] of Object.entries(st.item_rates || {})) fields.push([r.key, `item:${item}`, `${displayName(item)} ₹`, rate]);
  }
  $('settings-rates').innerHTML = fields.length ? fields.map(([k, f, lab, v]) => `<label><span>${esc(lab)}</span><input inputmode="decimal" data-reg="${esc(k)}" data-field="${esc(f)}" value="${v ?? ''}" placeholder="0"></label>`).join('')
    : `<p class="empty">${esc(ui('rates_empty', lang))}</p>`;
  $('settings-rates').querySelectorAll('input').forEach((inp) => inp.addEventListener('change', async () => {
    const st = (ws.settings[inp.dataset.reg] = ws.settings[inp.dataset.reg] || {});
    const v = parseFloat(inp.value);
    if (inp.dataset.field.startsWith('item:')) { st.item_rates = st.item_rates || {}; st.item_rates[inp.dataset.field.slice(5)] = v; }
    else st[inp.dataset.field] = isNaN(v) ? undefined : v;
    if (inp.dataset.field === 'wage' && !st.wage_type) st.wage_type = 'daily';
    await api('/api/settings', { method: 'POST', body: { device_id: state.deviceId, settings: ws.settings } });
    renderRegisters(); cacheLocal(); toast(t('saved', lang));
  }));
  const names = calc.people(state.entries);
  $('settings-people').innerHTML = names.length ? names.map((n) => `<label><span>${esc(n)}</span><input inputmode="tel" data-name="${esc(n)}" value="${esc(((ws.people || {})[normalize(n)] || {}).phone || '')}" placeholder="98xxxxxx12"></label>`).join('')
    : `<p class="empty">${esc(ui('contacts_empty', lang))}</p>`;
  $('settings-people').querySelectorAll('input').forEach((inp) => inp.addEventListener('change', async () => {
    ws.people = ws.people || {};
    ws.people[normalize(inp.dataset.name)] = { name: inp.dataset.name, phone: inp.value.replace(/\D/g, '').slice(-10) };
    await api('/api/people', { method: 'POST', body: { device_id: state.deviceId, people: ws.people } });
    toast(t('saved', lang));
  }));
  $('settings-lang').innerHTML = LANGS.map((l) => `<option value="${l.code}" ${l.code === lang ? 'selected' : ''}>${l.name} (${l.en})</option>`).join('');
  $('settings-lang').onchange = (e) => switchLanguage(e.target.value);
  $('btn-reset').onclick = () => {
    setView('home'); state.pendingReset = true;
    pushLog('ai', t('reset_q', lang)); renderLog(); setChoices(yesNo());
    say(t('reset_q', lang), { listen: true });
  };
}

function switchLanguage(code) {
  const old = state.ws;
  if (PERSONAS[old.persona]) {
    const fresh = createWorkspace(old.persona, { lang: code, name: old.name });
    fresh.settings = old.settings; fresh.people = old.people; fresh.report = old.report; fresh.work = old.work;
    state.ws = fresh;
  } else state.ws = { ...old, lang: code };
  state.lang = code;
  saveWorkspace();
  state.dialogue = new Dialogue({ ws: state.ws, getEntries: () => state.entries, aiOn: state.health.ai === 'on' });
  setDocLang();
  renderChrome();
  setView(state.view);
  const hello = `${t('ready', code)} "${state.ws.registers[0].exampleText}"`;
  pushLog('ai', hello); renderLog(); renderHome(); loadBrief(true);
}

async function doReset() {
  await api(`/api/workspace?device_id=${encodeURIComponent(state.deviceId)}`, { method: 'DELETE' }).catch(() => {});
  try { localStorage.removeItem('sb_ws'); localStorage.removeItem('sb_entries'); } catch (_) {}
  Object.assign(state, { ws: null, entries: [], dialogue: null, lastPdf: null, lastPdfReq: null, log: [], role: null, work: '', items: '', openRegister: null });
  $('name-input').value = ''; $('custom-input').value = '';
  setPersonaColor('#23408E');
  show('lang');
  pickLang(state.lang || 'hi');
}

// ---------------------------------------------------------------- the conversation

const DESIGN_WORDS = ['design', 'dizain', 'डिजाइन', 'डिझाइन', 'rangeen', 'rangin', 'रंगीन', 'रंगीत', 'theme', 'थीम', 'font', 'फॉन्ट', 'logo', 'लोगो',
  'simple banao', 'sirf total', 'सिर्फ टोटल', 'bill book', 'colourful', 'colorful'];

async function handleUtterance(text, conf = 1) {
  if (!text || !state.ws) return;
  if (state.view !== 'home' && state.view !== 'registers') setView('home');
  setChoices([]);
  if (conf > 0 && conf < 0.45) {
    pushLog('you', text, { warn: true }); pushLog('ai', t('not_clear', L())); renderLog();
    return say(t('not_clear', L()), { listen: true });
  }
  pushLog('you', text); renderLog();
  const n = ` ${normalize(text)} `;

  if (state.pendingReset) {
    state.pendingReset = false;
    const c = parseConfirm(text);
    if (c && c.yes) return doReset();
    pushLog('ai', ui('no', L())); renderLog(); return;
  }
  if (state.designPending) {
    state.designPending = false;
    const c = parseConfirm(text);
    await api('/api/report/theme', { method: 'POST', body: { device_id: state.deviceId, ...(c && c.yes ? { accept: true } : { reject: true }) } }).catch(() => {});
    const msg = c && c.yes ? t('saved', L()) : ui('no', L());
    pushLog('ai', msg); renderLog();
    if (c && c.yes && state.lastPdfReq) refreshPdf();
    return say(msg);
  }
  if (DESIGN_WORDS.some((w) => n.includes(normalize(w))) && !analyze(text).nums.length) return designByVoice(text);

  // A bare "haan / ok / yes" with nothing pending must not reach the agents: the Scribe would re-save the last entry.
  if (state.dialogue.state.mode === 'idle') {
    const bare = parseConfirm(text);
    if (bare && bare.yes && !analyze(text).nums.length && analyze(text).tokens.length <= 3) {
      const msg = t('saved', L());
      pushLog('ai', msg); renderLog(); return;
    }
  }

  if (state.health.ai === 'on' && state.dialogue.state.mode === 'idle' && await agentTurn(text)) return;

  const out = state.dialogue.handle(text);
  const effects = await runEffects(out.effects, text);
  const sayText = effects.override || out.say;
  const mode = state.dialogue.state.mode;
  let choices = [];
  if (['confirm', 'confirm_pdf', 'confirm_send', 'confirm_phone'].includes(mode) || state.pendingReset) choices = yesNo();
  else if (out.choices && out.choices.length) choices = out.choices.map((c) => ({ label: c, send: c }));
  const last = state.dialogue.lastAnswer;
  const formula = effects.formula || (mode === 'idle' && last && last.formula && out.say === last.text && !effects.override ? last.formula : null);
  if (sayText) pushLog('ai', sayText, { formula: formula && !sayText.includes(formula) ? formula : null });
  renderLog();
  setChoices(choices);
  const savedSomething = (out.effects || []).some((e) => e.type === 'save');
  if (state.view !== 'home') { if (out.listen || choices.length) setView('home'); else if (sayText) toast(sayText, 3600); }
  if (savedSomething) chime();
  renderHome();
  if (sayText) await say(sayText, { listen: out.listen || state.pendingReset, need: !!(out.listen || choices.length || state.pendingReset || !savedSomething) });
  else if (out.listen) listen({ auto: true });
}

// ---------------------------------------------------------------- agents

const AGENT_NAME = { router: 'Router', scribe: 'Scribe', analyst: 'Analyst', planner: 'Planner', architect: 'Architect', assistant: 'Assistant', rules: 'Rules engine' };
const AGENT_ICON = { router: 'route', scribe: 'note', analyst: 'chart', planner: 'calendar', architect: 'layers', assistant: 'sparkle', rules: 'tool' };

function railThinking() {
  $('agent-rail').innerHTML = `<span class="ag on thinking">${icon('route')}<b>Router</b><small>understanding…</small></span>`;
}
function railShow(trace, delegated) {
  const steps = [...(trace || [])];
  if (delegated) steps.push({ agent: 'rules', label: 'bill · PDF · WhatsApp' });
  $('agent-rail').innerHTML = steps.map((s, i) => `<span class="ag done" style="animation-delay:${i * 90}ms">${icon(AGENT_ICON[s.agent] || 'sparkle')}<b>${esc(AGENT_NAME[s.agent] || s.agent)}</b>
    <small>${esc(s.label || '')}${s.ms ? ` · ${(s.ms / 1000).toFixed(1)}s` : ''}</small></span>`).join(`<i class="ag-arrow">${icon('right')}</i>`);
}

function mergeRegisters(serverRegs) {
  const have = new Set(state.ws.registers.map((r) => r.key));
  let added = false;
  for (const r of serverRegs || []) if (!have.has(r.key)) { state.ws.registers.push({ concepts: [], words: [], ...r }); added = true; }
  if (added) state.dialogue = new Dialogue({ ws: state.ws, getEntries: () => state.entries, aiOn: state.health.ai === 'on' });
}

async function agentTurn(text) {
  state.busy = true; railThinking();
  const history = state.log.slice(-7, -1).map((m) => ({ who: m.who, text: m.text }));
  let r;
  try {
    r = await api('/api/agent', { method: 'POST', body: { device_id: state.deviceId, text, lang: L(), history } });
  } catch (err) {
    state.busy = false;
    $('agent-rail').innerHTML = `<span class="ag warn">${icon('tool')}<b>Offline engine</b><small>${esc(err.status === 503 ? 'AI key not set' : 'AI busy, using on-device rules')}</small></span>`;
    return false;
  }
  state.busy = false;
  if (r.delegate === 'rules') { railShow(r.trace, true); return false; }
  mergeRegisters(r.registers);
  const saved = [...(r.saved || []), ...(r.tasks || [])];
  state.entries.push(...saved);
  railShow(r.trace);
  const msg = r.say || (saved.length ? t('saved', L()) : t('sorry', L()));
  if (state.view !== 'home') toast(msg, 3600);
  pushLog('ai', msg, { formula: r.formula && !msg.includes(r.formula) ? r.formula : null, cards: saved.map((e) => e.id), pages: (r.pages || []).map((p) => p.key), trace: r.trace });
  renderLog(); renderChrome(); renderRegisters([...new Set(saved.map((e) => e.register)), ...(r.pages || []).map((p) => p.key)]); cacheLocal();
  if (saved.length || (r.pages || []).length) { chime(); if (Date.now() - lastBrief > 60000) loadBrief(); }
  await say(msg, { listen: !!r.ask, need: !!r.speak });
  return true;
}

async function undoIds(ids) {
  for (const id of ids) {
    await api(`/api/entries/${id}?device_id=${encodeURIComponent(state.deviceId)}`, { method: 'DELETE' }).catch(() => {});
  }
  state.entries = state.entries.filter((x) => !ids.includes(x.id));
  cacheLocal(); renderLog(); renderRegisters();
  toast(t('undo_done', L()));
}

let audioCtx;
function chime() {
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const now = audioCtx.currentTime;
    [[880, 0], [1320, 0.09]].forEach(([f, d]) => {
      const o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.type = 'sine'; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, now + d); g.gain.exponentialRampToValueAtTime(0.08, now + d + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, now + d + 0.25);
      o.connect(g).connect(audioCtx.destination); o.start(now + d); o.stop(now + d + 0.3);
    });
  } catch (_) { /* no audio: fine */ }
}

// ---------------------------------------------------------------- home dashboard

const HELLO = { en: 'Namaste', hi: 'नमस्ते', mr: 'नमस्कार', bn: 'নমস্কার', ta: 'வணக்கம்', te: 'నమస్కారం', kn: 'ನಮಸ್ಕಾರ', ml: 'നമസ്കാരം', gu: 'નમસ્તે',
  pa: 'ਸਤ ਸ੍ਰੀ ਅਕਾਲ', or: 'ନମସ୍କାର', ur: 'آداب', as: 'নমস্কাৰ' };

function pageCardHTML(r, flash) {
  const s = regStat(r);
  return `<li><button class="page-card ${flash ? 'flash' : ''}" data-key="${esc(r.key)}" type="button">
    <span class="pc-ico">${icon(regIcon(r))}</span>${r.custom ? '<span class="pc-ai">AI</span>' : ''}
    <b>${esc(registerTitle(r, L()))}</b><span class="pc-stat">${esc(s.stat)}</span><small>${esc(s.sub || '')}</small></button></li>`;
}

function renderHome() {
  if (!state.ws || state.screen !== 'app') return;
  const lang = L();
  const E = state.entries;
  const today = isoDate(new Date());
  const month = today.slice(0, 7);
  let when = '';
  try { when = new Date().toLocaleDateString(langInfo(lang).speech.replace('-Guru', ''), { weekday: 'long', day: 'numeric', month: 'long' }); } catch (_) {}
  $('hello-line').textContent = `${HELLO[lang] || HELLO.en}, ${state.ws.name}${when ? ` · ${when}` : ''}`;

  const todayN = E.filter((e) => e.date === today && e.kind !== 'task').length;
  const money = E.filter((e) => (e.date || '').slice(0, 7) === month && !['ledger', 'task'].includes(e.kind)).reduce((sum, e) => sum + (Number((e.values || {}).amount) || 0), 0);
  const ledgers = state.ws.registers.filter((r) => r.kind === 'ledger');
  const due = ledgers.reduce((sum, r) => sum + calc.ledger(E, { register: r.key }).totalDue, 0);
  const open = E.filter((e) => e.kind === 'task' && !(e.values || {}).done);
  const kp = [
    ['bolt', ui('kpi_today', lang), formatIN(todayN)],
    ['cash', ui('kpi_money', lang), rupees(money)],
    ledgers.length ? ['book', ui('kpi_due', lang), rupees(due)] : ['layers', ui('kpi_pages', lang), String(state.ws.registers.filter((r) => r.kind !== 'task').length)],
    ['calendar', ui('kpi_tasks', lang), String(open.length)],
  ];
  $('kpis').innerHTML = kp.map(([ic, lab, val]) => `<div class="kpi"><span class="kpi-ico">${icon(ic)}</span><span class="kpi-val">${esc(val)}</span><span class="kpi-lab">${esc(lab)}</span></div>`).join('');

  // tasks
  const tasks = open.slice().sort((a, b) => String((a.values || {}).due || '9999').localeCompare(String((b.values || {}).due || '9999'))).slice(0, 6);
  $('tasks').innerHTML = tasks.length ? tasks.map((e) => {
    const v = e.values || {};
    const cls = v.due && v.due < today ? 'late' : v.due === today ? 'today' : '';
    return `<li><button class="tick-box" type="button" data-done="${e.id}" aria-label="Done">${icon('check')}</button>
      <span class="tk-main"><b>${esc(v.title || '')}</b>${e.person ? `<small>${esc(e.person)}${v.amount ? ` · ${esc(rupees(v.amount))}` : ''}</small>` : (v.amount ? `<small>${esc(rupees(v.amount))}</small>` : '')}</span>
      ${v.due ? `<span class="due ${cls}">${esc(shortDate(v.due))}${v.time ? ` ${esc(v.time)}` : ''}</span>` : ''}</li>`;
  }).join('') : `<li class="empty">${icon('calendar')}<span>${esc(ui('tasks_empty', lang))}</span></li>`;
  $('tasks').querySelectorAll('[data-done]').forEach((b) => b.addEventListener('click', async () => {
    const id = Number(b.dataset.done);
    b.closest('li').classList.add('done');
    const e = state.entries.find((x) => x.id === id);
    if (e) e.values = { ...(e.values || {}), done: true };
    await api(`/api/entries/${id}`, { method: 'PATCH', body: { device_id: state.deviceId, values: { done: true } } }).catch(() => {});
    chime(); cacheLocal(); setTimeout(() => { renderHome(); renderRegisters(); }, 350);
  }));

  // activity
  const recent = E.filter((e) => e.kind !== 'task').slice(-7).reverse();
  $('activity').innerHTML = recent.length ? recent.map((e) => {
    const r = regOf(state.ws, e.register);
    return `<li><span class="act-ico">${icon(r ? regIcon(r) : 'note')}</span><span class="act-main"><b>${esc(describeEntry({ ...e, kind: e.kind || (r && r.kind) }, state.ws))}</b>
      <small>${esc(r ? registerTitle(r, lang) : e.register)} · ${esc(shortDate(e.date))}</small></span></li>`;
  }).join('') : `<li class="empty">${icon('mic')}<span>${esc((state.ws.registers[0] || {}).exampleText ? `"${state.ws.registers[0].exampleText}"` : ui('hero_title', lang))}</span></li>`;
}

let briefBusy = false, lastBrief = 0;
async function loadBrief(refresh = false) {
  if (state.health.ai !== 'on' || !state.ws) { $('brief-panel').hidden = true; return; }
  if (briefBusy) return;
  briefBusy = true; lastBrief = Date.now();
  $('brief-panel').hidden = false;
  $('brief-body').innerHTML = '<div class="skel"></div><div class="skel s2"></div><div class="skel s3"></div>';
  try {
    const b = await api('/api/agent/brief', { method: 'POST', body: { device_id: state.deviceId, lang: L(), refresh } });
    $('brief-body').innerHTML = `<p class="brief-h">${esc(b.headline || '')}</p><ul>${(b.points || []).map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
      <div class="brief-say">${(b.suggest || []).map((x) => `<button type="button">${icon('mic')}<span>${esc(x)}</span></button>`).join('')}</div>`;
    $('brief-body').querySelectorAll('.brief-say button').forEach((x) => x.addEventListener('click', () => handleUtterance(x.textContent.trim(), 1)));
  } catch (_) {
    $('brief-panel').hidden = true;
  } finally { briefBusy = false; }
}

async function runEffects(effects, text) {
  const res = {};
  for (const ef of effects || []) {
    try {
      switch (ef.type) {
        case 'save': {
          const body = { device_id: state.deviceId, entries: ef.entries.map((e) => ({ register_key: e.register, kind: e.kind, person: e.person, values: e.values, delta: e.delta, date: e.date })) };
          const saved = await api('/api/entries', { method: 'POST', body });
          state.entries.push(...saved.entries);
          renderRegisters([...new Set(ef.entries.map((e) => e.register))]);
          cacheLocal();
          break;
        }
        case 'undo': {
          const r = await api(`/api/entries/last?device_id=${encodeURIComponent(state.deviceId)}`, { method: 'DELETE' });
          if (r.deleted) { state.entries = state.entries.filter((x) => x.id !== r.deleted.id); renderRegisters([r.deleted.register]); cacheLocal(); }
          else res.override = t('nothing_undo', L());
          break;
        }
        case 'excel': await downloadExcel(ef.register); break;
        case 'pdf': await makePdf({ register_key: ef.register, person: ef.person, period: ef.period }, ef.summary); break;
        case 'whatsapp': openWhatsApp(ef.phone, ef.text, ef.withPdf); break;
        case 'whatsapp_bulk': openBulk(ef.messages); break;
        case 'settings': await api('/api/settings', { method: 'POST', body: { device_id: state.deviceId, settings: state.ws.settings } }); renderRegisters(); cacheLocal(); break;
        case 'people': await api('/api/people', { method: 'POST', body: { device_id: state.deviceId, people: state.ws.people } }); cacheLocal(); break;
        case 'reset': state.pendingReset = true; res.override = t('reset_q', L()); break;
        case 'highlight': { const m = state.log[state.log.length - 1]; if (m && m.who === 'you') m.warn = true; break; }
        case 'ai_ask': Object.assign(res, await aiFallback(ef.question || text)); break;
        default: break;
      }
    } catch (err) {
      console.error(ef.type, err);
      toast(err.message || String(err));
    }
  }
  return res;
}

// ---------------------------------------------------------------- AI (optional)

async function aiFallback(question) {
  const lang = L();
  const ex = (state.ws.quick || [])[0] || (state.ws.registers[0] || {}).exampleText || '';
  if (analyze(question).nums.length) {
    try {
      const r = await api('/api/ai/parse', { method: 'POST', body: { device_id: state.deviceId, text: question, lang } });
      const list = (r.entries || []).map((x) => {
        const reg = regOf(state.ws, x.register);
        if (!reg) return null;
        const v = { ...(x.values || {}) };
        const e = { register: reg.key, kind: reg.kind, person: x.person || null, values: v, date: isoDate(new Date()), missing: [], invalid: [], unclear: [], text: question, delta: null };
        if (reg.kind === 'ledger' && v.amount) { v.direction = v.direction === 'paid' ? 'paid' : 'credit'; e.delta = v.direction === 'paid' ? -v.amount : v.amount; }
        return e;
      }).filter(Boolean);
      if (list.length) {
        const out = state.dialogue.route(finishEntries(list, state.ws, state.entries), question);
        return { override: out.say };
      }
    } catch (err) { if (err.status === 503) return { override: t('key_not_set', lang, { try: t('try', lang), example: ex }) }; }
  }
  try {
    const r = await api('/api/ai/ask', { method: 'POST', body: { device_id: state.deviceId, question, lang } });
    return { override: r.answer || t('sorry', lang), formula: r.formula };
  } catch (err) {
    if (err.status === 503) return { override: t('key_not_set', lang, { try: t('try', lang), example: ex }) };
    return { override: t('sorry', lang) };
  }
}

// ---------------------------------------------------------------- Excel / PDF / WhatsApp

async function downloadExcel(register) {
  const res = await api(`/api/export.xlsx?device_id=${encodeURIComponent(state.deviceId)}${register ? `&register_key=${encodeURIComponent(register)}` : ''}`, { raw: true });
  if (!res.ok) throw new Error('The Excel file could not be created. Try again.');
  download(await res.blob(), `${register || (state.ws.name || 'speakbook').replace(/[^\w]+/g, '_')}.xlsx`);
}
async function makePdf(req, summary) {
  state.lastPdfReq = { device_id: state.deviceId, ...req };
  const res = await api('/api/report.pdf', { method: 'POST', body: state.lastPdfReq, raw: true });
  if (!res.ok) throw new Error('The PDF could not be created. Try again.');
  const blob = await res.blob();
  const filename = decodeURIComponent(res.headers.get('X-Filename') || 'speakbook.pdf');
  state.lastPdf = { blob, filename, summary: summary || decodeURIComponent(res.headers.get('X-Summary') || '') };
  download(blob, filename);
  await showPdfSheet();
}
async function refreshPdf() {
  if (!state.lastPdfReq) return;
  const res = await api('/api/report.pdf', { method: 'POST', body: state.lastPdfReq, raw: true });
  state.lastPdf.blob = await res.blob();
  await showPdfSheet();
}
async function showPdfSheet() {
  const p = state.lastPdf;
  $('pdf-title').textContent = p.filename;
  $('pdf-summary').textContent = p.summary || '';
  $('pdf-frame').srcdoc = await (await api('/api/report.html', { method: 'POST', body: state.lastPdfReq, raw: true })).text();
  $('pdf-download').href = URL.createObjectURL(p.blob); $('pdf-download').download = p.filename;
  openSheet('sheet-pdf');
}
$('pdf-share').addEventListener('click', () => sharePdf(state.lastSendText || (state.lastPdf ? state.lastPdf.summary : '') || ''));

async function sharePdf(text, phone) {
  const p = state.lastPdf;
  if (p && navigator.canShare) {
    const file = new File([p.blob], p.filename, { type: 'application/pdf' });
    if (navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: p.filename, text }); return; } catch (_) { /* cancelled */ } }
  }
  if (p) download(p.blob, p.filename);
  window.open(waUrl(phone, text), '_blank');
}
const waUrl = (phone, text) => `https://wa.me/${phone ? `91${phone}` : ''}?text=${encodeURIComponent(text || '')}`;

function openWhatsApp(phone, text, withPdf) {
  state.lastSendText = text;
  closeSheet('sheet-pdf');
  $('wa-text').textContent = text;
  const links = [`<a class="btn whatsapp" href="${waUrl(phone, text)}" target="_blank" rel="noopener">${icon('message')}<span>${esc(ui('send_whatsapp', L()))}${phone ? ` (${esc(phone)})` : ''}</span></a>`];
  if (withPdf && state.lastPdf) links.push(`<button class="btn secondary" type="button" id="wa-pdf">${icon('pdf')}<span>PDF + WhatsApp</span></button>`);
  $('wa-links').innerHTML = links.join('');
  const b = document.getElementById('wa-pdf');
  if (b) b.addEventListener('click', () => sharePdf(text, phone));
  openSheet('sheet-wa');
  window.open(waUrl(phone, text), '_blank');
}
function openBulk(messages) {
  $('wa-text').textContent = messages.map((m) => `${m.person}: ${m.phone}`).join('\n');
  $('wa-links').innerHTML = messages.map((m) => `<a class="btn whatsapp" href="${waUrl(m.phone, m.text)}" target="_blank" rel="noopener">${icon('message')}<span>${esc(m.person)}</span></a>`).join('');
  openSheet('sheet-wa');
}

async function designByVoice(text) {
  const lang = L();
  try {
    const r = await api('/api/report/theme', { method: 'POST', body: { device_id: state.deviceId, instruction: text } });
    state.ws.report = r.report;
    if (r.pending) {
      $('pdf-frame').srcdoc = await (await api('/api/report/preview_pending', { method: 'POST', body: state.lastPdfReq || { device_id: state.deviceId }, raw: true })).text();
      $('pdf-title').textContent = ui('report_design', lang);
      openSheet('sheet-pdf');
      state.designPending = true;
      const q = { hi: 'ये डिज़ाइन ठीक है?', mr: 'हे डिझाइन ठीक आहे का?' }[lang] || 'Is this design okay?';
      pushLog('ai', q); renderLog(); setChoices(yesNo());
      return say(q, { listen: true });
    }
    const name = (THEMES.find(([k]) => k === r.report.theme) || [])[1] || '';
    pushLog('ai', `${ui('report_design', lang)}: ${name}`); renderLog();
    if (state.lastPdfReq) await refreshPdf();
    return say(t('saved', lang));
  } catch (err) {
    const msg = t('key_not_set', lang, { try: t('try', lang), example: 'rangeen banao, simple banao, font bada karo' });
    pushLog('ai', msg); renderLog();
    return say(msg);
  }
}

// ---------------------------------------------------------------- boot

function restoreWorkspace(saved) {
  if (PERSONAS[saved.persona]) {
    const ws = createWorkspace(saved.persona, { lang: saved.lang, name: saved.name });
    ws.settings = { ...ws.settings, ...(saved.settings || {}) };
    ws.people = saved.people || {};
    ws.report = saved.report; ws.work = saved.work;
    const known = new Set(ws.registers.map((r) => r.key));
    for (const r of saved.registers || []) if (!known.has(r.key)) ws.registers.push({ concepts: [], words: [], ...r });
    return ws;
  }
  return { ...saved, registers: (saved.registers || []).map((r) => ({ concepts: [], words: [], ...r })) };
}

async function boot() {
  paintStaticIcons();
  try { state.deviceId = localStorage.getItem('sb_device'); } catch (_) {}
  if (!state.deviceId) {
    state.deviceId = crypto.randomUUID ? crypto.randomUUID() : `d${Date.now()}${Math.random().toString(16).slice(2)}`;
    try { localStorage.setItem('sb_device', state.deviceId); } catch (_) {}
  }
  renderLangGrid();
  state.health = await api('/api/health').catch(() => ({ ai: 'key not set' }));
  let saved = null;
  try { saved = await api(`/api/workspace?device_id=${encodeURIComponent(state.deviceId)}`); } catch (err) {
    if (err.status !== 404) { try { saved = JSON.parse(localStorage.getItem('sb_ws')); } catch (_) {} }
  }
  if (saved && saved.persona) {
    state.ws = restoreWorkspace(saved);
    state.lang = state.ws.lang;
    try { state.entries = (await api(`/api/entries?device_id=${encodeURIComponent(state.deviceId)}`)).entries; }
    catch (_) { try { state.entries = JSON.parse(localStorage.getItem('sb_entries')) || []; } catch (__) { state.entries = []; } }
    enterApp(false);
  } else {
    show('welcome');
  }
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
}

// keep the newest message in view whenever the log changes size (new choices, rotation, desktop resize)
if (window.ResizeObserver) new ResizeObserver(() => { const lg = $('log'); lg.scrollTop = lg.scrollHeight; }).observe($('log'));

boot();
window.SpeakBook = { state, handleUtterance };
