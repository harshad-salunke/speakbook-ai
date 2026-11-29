// SpeakBook AI — persona templates. A persona config drives the whole UI:
// title, colour, register cards, columns, example phrases, quick questions, settings and conversation pack.
// Adding a persona = adding a config here, not new code.

import { normalize, tokenize, analyze, has, displayName } from './parser.js';
import { label, W, LANG_CODES } from './i18n.js';

// ---------------------------------------------------------------- examples
// Hand-written for hi / mr / en; other languages are generated from i18n.W words (all in the lexicon, so they parse).
const ex = (hi, mr, en, gen) => ({ hi, mr, en, gen });

export const PERSONAS = {
  kirana: {
    key: 'kirana', icon: '🏪', color: '#B4540A',
    title: { en: 'Kirana shop', hi: 'किराना दुकान', mr: 'किराणा दुकान' },
    personWord: { en: 'customer', hi: 'ग्राहक', mr: 'ग्राहक' },
    detect: ['kirana', 'kiryana', 'kirane', 'dukaan', 'dukan', 'shop', 'store', 'general store', 'grocery', 'dukandar', 'vyapari', 'kirani',
      'किराना', 'किराणा', 'दुकान', 'दुकानदार', 'स्टोअर', 'स्टोर', 'व्यापारी', 'दोकान', 'দোকান', 'মুদি', 'கடை', 'மளிகை', 'కిరాణా', 'దుకాణం', 'షాప్',
      'ಕಿರಾಣಿ', 'ಅಂಗಡಿ', 'കട', 'പലചരക്ക്', 'કરિયાણા', 'દુકાન', 'ਦੁਕਾਨ', 'ਕਰਿਆਨਾ', 'ଦୋକାନ', 'دکان', 'کریانہ'],
    registers: [
      { key: 'udhaar', kind: 'ledger', icon: '📒', concepts: ['credit', 'paid'],
        example: ex('Ramesh 250 udhaar', 'रमेश 250 उधार', 'Ramesh 250 credit', (w) => `${w.name} 250 ${w.credit}`) },
      { key: 'stock', kind: 'quantity', icon: '📦', concepts: ['stock'], defaultUnit: 'piece',
        example: ex('Chawal 20 kilo aaya', 'तांदूळ 20 किलो आला', 'Rice 20 kg came', () => 'Rice 20 kg') },
      { key: 'sales', kind: 'money', moneyType: 'income', icon: '💵', concepts: ['sales'],
        example: ex('Aaj ki bikri 4500', 'आजची विक्री 4500', "Today's sales 4500", (w) => `${w.today} ${w.sales} 4500`) },
    ],
    quick: [
      ex('Ramesh ka kitna baaki?', 'रमेशचे किती बाकी?', 'How much does Ramesh owe?', (w) => `${w.name} ${w.how} ${w.due}?`),
      ex('Aaj ki bikri kitni?', 'आजची विक्री किती?', 'How much were sales today?', (w) => `${w.today} ${w.sales} ${w.how}?`),
      ex('Total udhaar kitna?', 'एकूण उधारी किती?', 'Total credit how much?', (w) => `${w.credit} ${w.how}?`),
      ex('Ramesh ka hisaab PDF banao', 'रमेशचा हिशोब PDF बनवा', 'Make Ramesh hisaab PDF', (w) => `${w.name} PDF`),
    ],
  },

  construction: {
    key: 'construction', icon: '🏗️', color: '#8A6400',
    title: { en: 'Construction site', hi: 'कंस्ट्रक्शन साइट', mr: 'बांधकाम साइट' },
    personWord: { en: 'labourer', hi: 'मजदूर', mr: 'मजूर' },
    detect: ['construction', 'thekedar', 'thekedaar', 'theke', 'contractor', 'site', 'builder', 'mukadam', 'bandhkam', 'civil', 'mistri',
      'ठेकेदार', 'कंस्ट्रक्शन', 'बांधकाम', 'कॉन्ट्रॅक्टर', 'कॉन्ट्रैक्टर', 'साइट', 'बिल्डर', 'मुकादम', 'निर्माण', 'नির্মাণ', 'নির্মাণ', 'ঠিকাদার',
      'கட்டுமான', 'கான்ட்ராக்டர்', 'மேஸ்திரி', 'నిర్మాణ', 'కాంట్రాక్టర్', 'మేస్త్రీ', 'ಕಟ್ಟಡ', 'ಗುತ್ತಿಗೆದಾರ', 'ಕಾಂಟ್ರಾಕ್ಟರ್', 'നിർമ്മാണ', 'കോൺട്രാക്ടർ',
      'બાંધકામ', 'કોન્ટ્રાક્ટર', 'ਠੇਕੇਦਾਰ', 'ਉਸਾਰੀ', 'ଠିକାଦାର', 'ٹھیکیدار', 'تعمیر', 'ঠিকাদাৰ'],
    registers: [
      { key: 'labour', kind: 'attendance', mode: 'both', icon: '👷', concepts: ['labourer', 'hour', 'halfday', 'overtime', 'fullday'],
        example: ex('Aaj 12 mazdoor aaye', 'आज 12 मजूर आले', '12 labourers came today', (w) => `${w.today} 12 ${w.labourer} ${w.came}`) },
      { key: 'material', kind: 'quantity', icon: '🧱', concepts: ['material', 'u_bag', 'u_truck', 'u_brass'], defaultUnit: 'bag',
        example: ex('Cement 40 bori', 'सिमेंट 40 गोणी', 'Cement 40 bags', (w) => `cement 40 ${w.bag}`) },
      { key: 'expenses', kind: 'money', moneyType: 'expense', icon: '🧾', concepts: ['expense'],
        example: ex('Diesel 800 kharcha', 'डिझेल 800 खर्च', 'Diesel 800 expense', (w) => `diesel 800 ${w.expense}`) },
    ],
    settings: { labour: { hours_per_day: 8, half_day_factor: 0.5 } },
    quick: [
      ex('Is hafte kitne mazdoor aaye?', 'या आठवड्यात किती मजूर आले?', 'How many labourers came this week?', (w) => `${w.labourer} ${w.how}?`),
      ex('Is hafte ka labour bill banao', 'या आठवड्याचे मजूर बिल बनवा', "Make this week's labour bill", (w) => `${w.labourer} PDF`),
      ex('Is mahine kharcha kitna?', 'या महिन्यात खर्च किती?', 'Expenses this month?', (w) => `${w.month} ${w.expense} ${w.how}?`),
      ex('Material ka PDF do', 'साहित्याचा PDF द्या', 'Material PDF', () => 'cement PDF'),
    ],
  },

  tailor: {
    key: 'tailor', icon: '🧵', color: '#9C2160',
    title: { en: 'Tailoring & boutique', hi: 'टेलर / बुटीक', mr: 'शिवणकाम / बुटीक' },
    personWord: { en: 'customer', hi: 'ग्राहक', mr: 'ग्राहक' },
    detect: ['tailor', 'darzi', 'darji', 'silai', 'boutique', 'sewing', 'stitching', 'shimpi', 'shivan', 'shilai', 'टेलर', 'दर्जी', 'सिलाई', 'बुटीक',
      'शिवण', 'शिंपी', 'शिलाई', 'शिवणकाम', 'দর্জি', 'টেইলার', 'தையல்', 'டெய்லர்', 'దర్జీ', 'టైలర్', 'ದರ್ಜಿ', 'ಟೈಲರ್', 'തയ്യൽ', 'ടെയ്‌ലർ', 'દરજી',
      'ટેલર', 'ਦਰਜ਼ੀ', 'ਟੇਲਰ', 'ଦରଜି', 'درزی', 'ٹیلر', 'দৰ্জী'],
    registers: [
      { key: 'measurements', kind: 'measure', icon: '📏', concepts: ['m_chest', 'm_waist', 'm_sleeve', 'm_length', 'm_shoulder', 'm_neck', 'm_hip', 'measure_word'],
        example: ex('Meena chhati 34 kamar 28 baah 14', 'मीना छाती 34 कंबर 28 बाही 14', 'Meena chest 34 waist 28 sleeve 14',
          (w) => `${w.name} ${w.chest} 34 ${w.waist} 28`) },
      { key: 'orders', kind: 'order', icon: '👗', concepts: ['garment', 'delivery', 'advance'],
        example: ex('Meena blouse delivery Shukravaar 500 rupaye 200 advance', 'मीना ब्लाउज डिलिव्हरी शुक्रवार 500 रुपये 200 ॲडव्हान्स',
          'Meena blouse delivery Friday 500 rupees 200 advance', (w) => `${w.name} blouse 500 ${w.money} 200 ${w.advance}`) },
      { key: 'payments', kind: 'payment', icon: '💰', concepts: ['paid'],
        example: ex('Meena ne 300 diye', 'मीनाने 300 दिले', 'Meena paid 300', (w) => `${w.name} 300 ${w.paid}`) },
    ],
    quick: [
      ex('Meena ka naap batao', 'मीनाचे माप सांगा', "Show Meena's measurements", (w) => `${w.name} ${w.chest}?`),
      ex('Delivery kab hai?', 'डिलिव्हरी कधी आहे?', 'When are the deliveries?', (w) => `${w.delivery}?`),
      ex('Meena ka bill banao', 'मीनाचे बिल बनवा', "Make Meena's bill", (w) => `${w.name} PDF`),
    ],
  },

  dairy: {
    key: 'dairy', icon: '🐄', color: '#1E7F5C',
    title: { en: 'Dairy farm', hi: 'डेयरी / पशुपालन', mr: 'दुग्ध व्यवसाय' },
    personWord: { en: 'dairy', hi: 'डेयरी', mr: 'डेअरी' },
    detect: ['gaay', 'gay', 'gai', 'bhains', 'bhais', 'cow', 'cows', 'buffalo', 'pashu', 'pashupalan', 'dairy farmer', 'doodh bechta', 'gotha', 'mhais',
      'dairy', 'doodh', 'dudh', 'milk', 'गाय', 'भैंस', 'म्हैस', 'म्हशी', 'गायी', 'पशु', 'पशुपालन', 'गोठा', 'डेअरी', 'डेयरी', 'दूध', 'দুধ', 'গরু', 'மாடு', 'பால்',
      'పశువులు', 'పాలు', 'ಹಸು', 'ಹಾಲು', 'പശു', 'പാൽ', 'ગાય', 'દૂધ', 'ਗਾਂ', 'ਦੁੱਧ', 'ଗାଈ', 'କ୍ଷୀର', 'گائے', 'دودھ', 'গৰু', 'গাখীৰ'],
    registers: [
      { key: 'milk', kind: 'quantity', icon: '🥛', concepts: ['milk', 'u_litre', 'morning', 'evening', 'fat'], defaultUnit: 'litre', defaultItem: 'milk',
        example: ex('Subah 6 litre fat 4.2', 'सकाळी 6 लिटर फॅट 4.2', 'Morning 6 litre fat 4.2', (w) => `${w.morning} 6 ${w.litre} ${w.fat} 4.2`) },
      { key: 'money_received', kind: 'money', moneyType: 'income', icon: '💵', concepts: ['income'], words: ['dairy', 'डेअरी', 'डेयरी'],
        example: ex('Dairy se 4000 mile', 'डेअरीकडून 4000 मिळाले', 'Received 4000 from dairy', (w) => `dairy 4000 ${w.received}`) },
      { key: 'feed', kind: 'money', moneyType: 'expense', icon: '🌾', concepts: ['feed', 'expense'],
        example: ex('Chara 500 kharcha', 'चारा 500 खर्च', 'Feed 500 expense', (w) => `${w.feed} 500`) },
    ],
    quick: [
      ex('Is mahine kitna doodh?', 'या महिन्यात किती दूध?', 'How much milk this month?', (w) => `${w.month} ${w.milk} ${w.how}?`),
      ex('Average fat kitna?', 'सरासरी फॅट किती?', 'What is the average fat?', (w) => `${w.fat} ${w.how}?`),
      ex('Dairy se kitne paise mile?', 'डेअरीकडून किती पैसे मिळाले?', 'How much money received?', (w) => `${w.received} ${w.how}?`),
    ],
  },

  milkcentre: {
    key: 'milkcentre', icon: '🏭', color: '#1F5FA8',
    title: { en: 'Milk collection centre', hi: 'दूध संकलन केंद्र', mr: 'दूध संकलन केंद्र' },
    personWord: { en: 'farmer', hi: 'किसान', mr: 'शेतकरी' },
    detect: ['collection', 'collect', 'centre', 'center', 'sankalan', 'kendra', 'sangh', 'dairy chalata', 'dairy chalavto', 'dairy chalate', 'milk centre',
      'kisano se', 'kisanon se', 'farmers', 'संकलन', 'केंद्र', 'केन्द्र', 'संघ', 'डेअरी चालवतो', 'डेयरी चलाता', 'किसानों से', 'शेतकऱ्यांकडून', 'दूध खरीदता',
      'दूध विकत घेतो', 'সংগ্রহ', 'சேகரிப்பு', 'సేకరణ', 'ಸಂಗ್ರಹ', 'സംഭരണ', 'ડેરી ચલાવું', 'એકત્રીકરણ', 'ਕੇਂਦਰ', 'ସଂଗ୍ରହ', 'مرکز'],
    registers: [
      { key: 'milk', kind: 'quantity', icon: '🥛', concepts: ['milk', 'u_litre', 'morning', 'evening', 'fat', 'farmer'], defaultUnit: 'litre', defaultItem: 'milk',
        personField: true, personRequired: true,
        example: ex('Shankar subah 6 litre fat 4.2', 'शंकर सकाळी 6 लिटर फॅट 4.2', 'Shankar morning 6 litre fat 4.2',
          (w) => `${w.farmer} ${w.morning} 6 ${w.litre} ${w.fat} 4.2`) },
      { key: 'farmer_payments', kind: 'payment', icon: '💸', concepts: ['paid'],
        example: ex('Shankar ko 2000 diye', 'शंकरला 2000 दिले', 'Paid Shankar 2000', (w) => `${w.farmer} 2000 ${w.paid}`) },
    ],
    quick: [
      ex('Shankar ka is mahine ka hisaab', 'शंकरचा या महिन्याचा हिशोब', "Shankar's account this month", (w) => `${w.farmer} ${w.month} ${w.how}?`),
      ex('Aaj kitna doodh aaya?', 'आज किती दूध आलं?', 'How much milk today?', (w) => `${w.today} ${w.milk} ${w.how}?`),
      ex('Shankar ka is mahine ka PDF banao', 'शंकरचा या महिन्याचा PDF बनवा', "Make Shankar's PDF for this month", (w) => `${w.farmer} PDF`),
    ],
  },

  household: {
    key: 'household', icon: '🏠', color: '#5B3E99',
    title: { en: 'Home accounts', hi: 'घर का हिसाब', mr: 'घरचा हिशोब' },
    personWord: { en: 'person', hi: 'कौन', mr: 'कोण' },
    detect: ['ghar', 'gharelu', 'household', 'homemaker', 'housewife', 'grihini', 'gruhini', 'house', 'home', 'griha', 'गृहिणी', 'घर', 'घरेलू', 'हाउसवाइफ',
      'गृहस्थी', 'गृहिणी', 'গৃহিণী', 'বাড়ি', 'இல்லத்தரசி', 'வீடு', 'గృహిణి', 'ఇల్లు', 'ಗೃಹಿಣಿ', 'ಮನೆ', 'വീട്ടമ്മ', 'വീട്', 'ગૃહિણી', 'ઘર', 'ਘਰ', 'ਗ੍ਰਹਿਣੀ',
      'ଘର', 'ଗୃହିଣୀ', 'گھر', 'خاتون', 'ঘৰ'],
    registers: [
      { key: 'milk', kind: 'quantity', icon: '🥛', concepts: ['milk', 'u_litre'], defaultUnit: 'litre', defaultItem: 'milk',
        example: ex('Aaj 2 litre doodh aaya', 'आज 2 लिटर दूध आलं', '2 litre milk came today', (w) => `${w.today} 2 ${w.litre} ${w.milk}`) },
      { key: 'maid', kind: 'attendance', mode: 'people', defaultPerson: 'Bai', icon: '🧹', concepts: ['maid', 'absent', 'salary'],
        example: ex('Bai aaj nahi aayi', 'बाई आज आली नाही', 'Maid did not come today', (w) => `${w.maid} ${w.today} ${w.absent}`) },
      { key: 'expenses', kind: 'money', moneyType: 'expense', icon: '🧾', concepts: ['expense'],
        example: ex('Sabzi 200 kharcha', 'भाजी 200 खर्च', 'Vegetables 200 expense', (w) => `${w.expense} 200`) },
    ],
    settings: { milk: { rate: 60 } },
    quick: [
      ex('Doodhwale ko kitna dena hai?', 'दूधवाल्याला किती द्यायचे?', 'How much to pay the milkman?', (w) => `${w.milk} ${w.how}?`),
      ex('Bai kitne din nahi aayi?', 'बाई किती दिवस आली नाही?', 'How many days was the maid absent?', (w) => `${w.maid} ${w.how}?`),
      ex('Is mahine kharcha kitna?', 'या महिन्यात खर्च किती?', 'Expenses this month?', (w) => `${w.month} ${w.expense} ${w.how}?`),
    ],
  },
};

// Detection order: most specific first.
const DETECT_ORDER = ['milkcentre', 'tailor', 'construction', 'household', 'kirana', 'dairy'];

function matchesAny(norm, words) {
  const toks = tokenize(norm);
  const padded = ` ${norm} `;
  for (const w of words) {
    const nw = normalize(w);
    if (!nw) continue;
    if (nw.includes(' ')) { if (padded.includes(` ${nw} `)) return true; continue; }
    if (toks.some((t) => t === nw || (nw.length >= 4 && t.startsWith(nw)))) return true;
  }
  return false;
}

/** Detect persona from an onboarding answer like "Main kirana dukaan chalata hoon". Returns a persona key or null. */
export function detectPersona(text) {
  const norm = normalize(text);
  // "dairy" + "chalata/chalavto" (runs a dairy) = collection centre; a dairy with cows = farmer.
  for (const key of DETECT_ORDER) {
    if (key === 'household' && matchesAny(norm, PERSONAS.kirana.detect)) continue; // "ghar ke paas dukaan" → kirana
    if (key === 'kirana' && matchesAny(norm, PERSONAS.tailor.detect)) continue;
    if (matchesAny(norm, PERSONAS[key].detect)) return key;
  }
  return null;
}

/** Example sentence for a register / quick question in a language. */
export function exampleText(exObj, lang) {
  if (!exObj) return '';
  if (exObj[lang]) return exObj[lang];
  if (W[lang] && exObj.gen) return exObj.gen(W[lang]);
  return exObj.en;
}

/** Resolve a register title in a language (custom registers carry their own title). */
export function registerTitle(reg, lang) {
  return reg.title || label(reg.key, lang);
}

/** Build a workspace (the user's own app config) from a persona. */
export function createWorkspace(personaKey, { lang = 'hi', name = '' } = {}) {
  const p = PERSONAS[personaKey];
  if (!p) throw new Error(`unknown persona ${personaKey}`);
  const settings = {};
  for (const r of p.registers) settings[r.key] = { ...((p.settings || {})[r.key] || {}) };
  return {
    persona: p.key, lang, name: name || (p.title[lang] || p.title.en), icon: p.icon, color: p.color,
    registers: p.registers.map((r) => ({ ...r, example: undefined, exampleText: exampleText(r.example, lang) })),
    quick: p.quick.map((q) => exampleText(q, lang)),
    personWord: p.personWord[lang] || p.personWord.en,
    settings, people: {},
  };
}

// ---------------------------------------------------------------- custom personas

/** Guess a register kind from the word the user said ("payment" → payment, "attendance" → attendance …). */
function guessKind(text) {
  const a = analyze(text);
  if (has(a, 'credit')) return { kind: 'ledger' };
  if (has(a, 'advance') || has(a, 'paid')) return { kind: 'payment' };
  if (has(a, 'expense') || has(a, 'feed')) return { kind: 'money', moneyType: 'expense' };
  if (has(a, 'sales') || has(a, 'income')) return { kind: 'money', moneyType: 'income' };
  if (has(a, 'labourer') || has(a, 'maid') || has(a, 'present') || has(a, 'absent')) return { kind: 'attendance', mode: 'both' };
  if (has(a, 'milk') || has(a, 'stock') || has(a, 'material')) return { kind: 'quantity' };
  if (['m_chest', 'm_waist', 'measure_word'].some((c) => has(a, c))) return { kind: 'measure' };
  if (has(a, 'garment') || has(a, 'delivery')) return { kind: 'order' };
  return { kind: 'record' };
}

const ICONS = { ledger: '📒', payment: '💰', money: '💵', attendance: '🗓️', quantity: '📦', measure: '📏', order: '🧾', record: '📝' };

/**
 * Build a custom workspace from the answer to "Aap roz kya-kya likhte ho?" — one register per item
 * ("Shoot, payment, advance" → three registers).
 */
export function buildCustomWorkspace(itemsText, { lang = 'hi', name = '', work = '' } = {}) {
  const conj = ['aur', 'and', 'ani', 'aani', 'और', 'आणि', 'তথা', 'এবং', 'மற்றும்', 'మరియు', 'ಮತ್ತು', 'અને', 'ਅਤੇ', 'ଏବଂ', 'اور', 'আৰু', ','].map(normalize);
  const parts = [];
  let cur = [];
  for (const tok of String(itemsText).replace(/[,،।]/g, ' , ').split(/\s+/).filter(Boolean)) {
    const n = normalize(tok);
    if (!n || conj.includes(n)) { if (cur.length) parts.push(cur.join(' ')); cur = []; continue; }
    cur.push(tok);
  }
  if (cur.length) parts.push(cur.join(' '));
  const seen = new Set();
  const registers = [];
  parts.slice(0, 6).forEach((p, i) => {
    const title = displayName(p.trim());
    const key = (normalize(p).replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || `r${i + 1}`).slice(0, 24);
    if (seen.has(key)) return;
    seen.add(key);
    const g = guessKind(p);
    registers.push({ key, title, words: [normalize(p)], concepts: [], icon: ICONS[g.kind], ...g, exampleText: `${title} 500` });
  });
  if (!registers.length) registers.push({ key: 'notes', title: 'Notes', kind: 'record', words: [], concepts: [], icon: '📝', exampleText: 'Ramesh 500' });
  const settings = Object.fromEntries(registers.map((r) => [r.key, {}]));
  return {
    persona: 'custom', lang, name: name || displayName(work || 'My SpeakBook'), icon: '✨', color: '#0F766E', registers,
    quick: registers.slice(0, 3).map((r) => `${r.title} total?`), personWord: '', settings, people: {},
  };
}

export const PERSONA_KEYS = Object.keys(PERSONAS);
export { LANG_CODES };
