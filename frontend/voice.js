// SpeakBook AI — voice in and voice out.
// Speech-to-text: browser Web Speech API (free, no key). Text-to-speech in 3 layers:
//   1) browser speechSynthesis  2) /api/tts (gTTS on our server)  3) premium voice via server key (if set).

import { langInfo } from './i18n.js';

const SR = typeof window !== 'undefined' ? (window.SpeechRecognition || window.webkitSpeechRecognition) : null;
export const hasMic = !!SR;

/**
 * One-shot listener with live (interim) transcript and a silence timeout.
 * events: onInterim(text), onFinal(text, confidence), onEnd({heard}), onError(code)
 */
export class Mic {
  constructor(events) {
    this.ev = events;
    this.rec = null;
    this.active = false;
    this.fallbackLang = null; // used when the device can't recognise e.g. Odia → Hindi
  }

  start(langCode, { timeoutMs = 6000 } = {}) {
    if (!SR) { this.ev.onError && this.ev.onError('no-mic'); return false; }
    this.stop(true);
    const rec = new SR();
    const info = langInfo(langCode);
    rec.lang = this.fallbackLang || info.speech;
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;
    let heard = false, finalSent = false;
    const timer = setTimeout(() => { if (!heard) { try { rec.abort(); } catch (_) {} } }, timeoutMs);
    rec.onresult = (e) => {
      let interim = '', final = '', conf = 1;
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) { final += r[0].transcript; conf = r[0].confidence; } else interim += r[0].transcript;
      }
      if (interim || final) heard = true;
      if (interim && this.ev.onInterim) this.ev.onInterim(interim);
      if (final && !finalSent) { finalSent = true; this.ev.onFinal(final.trim(), conf); }
    };
    rec.onerror = (e) => {
      if (e.error === 'language-not-supported' && !this.fallbackLang) {
        this.fallbackLang = langCode === 'en' ? 'en-IN' : 'hi-IN';
        this.ev.onError && this.ev.onError('language-fallback');
      } else if (e.error !== 'aborted' && e.error !== 'no-speech') {
        this.ev.onError && this.ev.onError(e.error);
      }
    };
    rec.onend = () => {
      clearTimeout(timer);
      const was = this.rec === rec;
      if (was) { this.active = false; this.rec = null; }
      if (was && this.ev.onEnd) this.ev.onEnd({ heard: finalSent });
    };
    try { rec.start(); } catch (_) { clearTimeout(timer); return false; }
    this.rec = rec;
    this.active = true;
    return true;
  }

  stop(silent = false) {
    if (!this.rec) return;
    const r = this.rec;
    if (silent) this.rec = null;
    try { r.abort(); } catch (_) {}
    this.active = false;
  }
}

// ---------------------------------------------------------------- speaking

let voices = [];
function loadVoices() { try { voices = window.speechSynthesis ? window.speechSynthesis.getVoices() : []; } catch (_) { voices = []; } }
if (typeof window !== 'undefined' && window.speechSynthesis) {
  loadVoices();
  window.speechSynthesis.onvoiceschanged = loadVoices;
}

function voiceFor(lang) {
  if (!voices.length) loadVoices();
  const want = langInfo(lang).speech.toLowerCase().replace('-guru', '');
  const code = lang.toLowerCase();
  return voices.find((v) => v.lang.toLowerCase().replace('_', '-') === want)
    || voices.find((v) => v.lang.toLowerCase().startsWith(code + '-') || v.lang.toLowerCase() === code)
    || null;
}

/** Make text nicer to hear: "₹2,880" → "2,880 रुपये", drop emojis and formula symbols the voice would read oddly. */
function speakable(text, lang) {
  const rs = { hi: 'रुपये', mr: 'रुपये', en: 'rupees', bn: 'টাকা', ta: 'ரூபாய்', te: 'రూపాయలు', kn: 'ರೂಪಾಯಿ', ml: 'രൂപ', gu: 'રૂપિયા', pa: 'ਰੁਪਏ', or: 'ଟଙ୍କା', ur: 'روپے', as: 'টকা' }[lang] || 'rupees';
  return String(text || '')
    .replace(/₹\s?([\d,.]+)/g, `$1 ${rs}`)
    .replace(/×/g, lang === 'en' ? ' into ' : ' × ')
    .replace(/[\u{1F300}-\u{1FAFF}☀-➿✓✔]/gu, '')
    .replace(/\s+/g, ' ').trim();
}

let currentAudio = null;

/** Speak a sentence in the user's language. Resolves when finished (or immediately if nothing can speak). */
const MUTED = typeof location !== 'undefined' && /[?&]mute=1/.test(location.search);

export function speak(text, lang, { onStart } = {}) {
  const say = speakable(text, lang);
  if (!say || MUTED) return Promise.resolve('none');
  stopSpeaking();
  // Natural server voice first (Sarvam Bulbul → Microsoft neural → gTTS). The robotic browser voice is only a fallback.
  return speakServer(say, lang, onStart).then((how) => (how === 'server' ? how : speakBrowser(say, lang, onStart)));
}

function speakBrowser(say, lang, onStart) {
  const v = window.speechSynthesis ? voiceFor(lang) : null;
  if (!v) return Promise.resolve('none');
  return new Promise((resolve) => {
    const u = new SpeechSynthesisUtterance(say);
    u.voice = v; u.lang = v.lang; u.rate = 0.98;
    let done = false;
    const finish = (how) => { if (!done) { done = true; resolve(how); } };
    u.onstart = () => onStart && onStart();
    u.onend = () => finish('browser');
    u.onerror = () => finish('browser-error');
    window.speechSynthesis.speak(u);
    setTimeout(() => finish('timeout'), Math.min(20000, 1500 + say.length * 90));
  });
}

function speakServer(say, lang, onStart) {
  return new Promise((resolve) => {
    const a = new Audio(`/api/tts?lang=${encodeURIComponent(lang)}&text=${encodeURIComponent(say.slice(0, 590))}`);
    currentAudio = a;
    let done = false, started = false;
    const finish = (how) => { if (!done) { done = true; resolve(how); } };
    a.onplay = () => { started = true; onStart && onStart(); };
    a.onended = () => finish('server');
    a.onerror = () => finish(started ? 'server' : 'silent');
    a.play().catch(() => finish('silent'));
    setTimeout(() => { if (!started) { try { a.pause(); } catch (_) {} finish('silent'); } }, 9000);
    setTimeout(() => finish('server'), 45000);
  });
}

export function stopSpeaking() {
  try { if (window.speechSynthesis) window.speechSynthesis.cancel(); } catch (_) {}
  if (currentAudio) { try { currentAudio.pause(); } catch (_) {} currentAudio = null; }
}
