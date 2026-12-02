# SpeakBook AI — *Speak your work. Get your own app.*

**Build for Bharat / "India Runs on Voice" hackathon (Scaler × Wispr Flow) · Theme: Livelihoods & small business**

SpeakBook AI replaces the paper notebook (khata / register / diary) that crores of Indian workers and small businesses still use.
You tell it **by voice** what work you do, it **configures its whole app for your work**, and from then on you just **speak** to log
entries, **ask questions**, get **calculations**, **PDF bills**, **Excel** and **WhatsApp** hisaab — in **13 Indian languages**
(Hindi, Marathi, English, Bengali, Tamil, Telugu, Kannada, Malayalam, Gujarati, Punjabi, Odia, Urdu, Assamese) and mixed speech.

> Built by voice with **Wispr Flow**.

| | |
|---|---|
| **Live app** (open on a phone in Chrome) | https://speakbook-ai.onrender.com |
| **Demo video** (2:38) | https://youtube.com/shorts/k6pgkL--Tl4 |
| **Pitch deck** | [docs/pitch-deck.pdf](docs/pitch-deck.pdf) |

The free Render plan sleeps when idle, so the first open can take about 50 seconds.

> **This is the web prototype, not the final app.** The live link is a working web version (a PWA that opens in Chrome on any
> phone), built during the hackathon to prove the full idea end to end: voice in 13 languages, the AI agents, bills, Excel and
> WhatsApp. **Next we are building native apps:** an **Android app first** (most of our users are on low-cost Android phones),
> then iOS and desktop. They will use the same backend API, and add offline speech recognition and phone notifications.

---

## Run it (one command, no keys)

```bash
git clone <this repo>
cd SpeekBook
docker compose up --build
```

Open **http://localhost:3000** — the app starts with **no `.env` and no API keys**. Use **Google Chrome** for voice (Web Speech API).
Typing works in every browser (same pipeline).

Optional AI: `cp .env.example .env` and set `GEMINI_API_KEY`. Without it, AI-only features say **"AI key not set"** and everything
core keeps working with the offline engine.

### Without Docker (dev)

```bash
pip install -r backend/requirements.txt
cd backend && uvicorn main:app --port 3000      # http://localhost:3000
```

### Tests

```bash
npm test                    # 30 node tests: parser, engine, 13 languages, two-way conversation
python -m pytest tests -q   # 20 API / calculation / PDF / Excel tests (numbers checked against hand calculations)
```

---

## The one core flow (all by voice after one tap)

1. **Language pick** — tap हिंदी / मराठी / English / বাংলা / தமிழ் … (or *say* "Tamil" / "தமிழ்").
2. **Voice onboarding** — *"नमस्ते! आप क्या काम करते हैं?"* → "Main kirana dukaan chalata hoon" → persona detected.
3. *"आपकी दुकान का नाम?"* → "Sai General Store" → **the app builds itself**: Udhaar 📒, Stock 📦, Sales 💵 cards.
4. **Speak an entry** — "Ramesh 250 udhaar" → *"Ramesh, ₹250 उधार. सही है?"* → "haan" → saved, card updates live.
5. **Several registers in one sentence** — "Ramesh ne 100 diye aur aaj ki bikri 4500".
6. **Ask** — "Ramesh ka kitna baaki hai?" → *"Ramesh का ₹150 बाकी है। (उधार ₹250 − जमा ₹100 = ₹150)"*.
7. **Act** — "Excel banao" → `.xlsx`; "Ramesh ka poora hisaab PDF banao" → PDF + *"WhatsApp पर भेजूं?"* → "haan" →
   *"किसको भेजूं? नंबर बोलिए"* → "98765 43210" → read back digit by digit → WhatsApp opens with the hisaab.
8. **Second persona** — "Business badlo" → "Main construction ka thekedaar hoon" → Labour / Material / Expenses →
   "Aaj 12 mazdoor aaye, cement 40 bori" → "इस month का bill बनाओ" → *"किसका? 3 मजदूर: Imran, Suresh, Ramesh या सबका?"* →
   "रमेश का" → *"रेट घंटे का है या पूरे दिन का?"* → "दिन का 700" → *"22 × ₹700 + 3 × ₹350 = ₹16,450. PDF बना दूं?"*

## Personas (each gets its own app, its own questions, its own bills)

| Persona | Registers | Say | Bills / PDFs |
|---|---|---|---|
| Kirana 🏪 | Udhaar, Stock, Sales | "Ramesh 250 udhaar", "Aaj ki bikri 4500" | Customer hisaab (running balance) |
| Construction 🏗️ | Labour, Material, Expenses | "Aaj 12 mazdoor aaye", "Suresh half day", "Imran 2 ghante overtime" | Labour bill + site statement with grand total |
| Tailor 🧵 | Measurements, Orders, Payments | "Meena chhati 34 kamar 28 baah saade 14", "Meena blouse delivery Shukravaar 500 rupaye 200 advance" | Order slip / bill |
| Dairy farmer 🐄 | Milk (shift, fat), Money received, Feed | "Subah 6 litre fat 4.2" | Milk statement |
| Milk centre 🏭 | Milk per farmer, Payments to farmers | "Shankar subah 6 litre fat 4.2", "Rate 45 rupaye litre" | Farmer statement: day-wise, litres × rate − paid = due |
| Household 🏠 | Milk, Maid, Expenses | "Aaj 2 litre doodh aaya", "Bai aaj nahi aayi" | Milk bill, maid salary slip (pro-rata) |
| Anything else ✨ | Built from "Aap roz kya-kya likhte ho?" (Gemini designs it if a key is set) | "Shoot, payment, advance" | Statement |

## Voice commands (examples)

| Intent | Hindi / Hinglish | Marathi | English |
|---|---|---|---|
| Entry | Ramesh 250 udhaar · Ramesh ne 100 diye | रमेशला 500 उधार · रमेशने 200 दिले | Ramesh 250 credit · Ramesh paid 100 |
| Question | Ramesh ka kitna baaki? · Is mahine kitna doodh? | रमेशचे किती बाकी? · सरासरी फॅट किती? | How much does Ramesh owe? |
| Rates | Doodh ka rate 45 rupaye litre · Ek mazdoor 700 rupaye roz · Bai ki salary 3000 · Cement 380 rupaye bori | | |
| Bill / PDF | Shankar ka is mahine ka PDF banao · Is hafte ka labour bill banao | या आठवड्याचे मजूर बिल बनवा | Make Ramesh hisaab PDF |
| Excel | Excel banao | एक्सेल बनवा | Excel |
| WhatsApp | Ramesh ko hisaab bhejo · Sab kisanon ko bhejo | शंकरला पाठवा | Send to Ramesh |
| Undo / repeat | Galat ho gaya · Samjhao | चूक झाली · पुन्हा सांगा | Undo · Repeat |
| PDF design | Rangeen banao · Simple banao · Font bada karo · Sirf total dikhao · Logo lagao | | |
| Reset | Business badlo | | Reset |

Numbers: digits in **every Indian script** (२५०, ২৫০, ௨௫௦ …), number words, **saade 14 = 14.5, sava = +¼, paune = −¼, dedh, dhai,
aadha**, "पाचशे", "do hazaar paanch sau". Names match **across scripts** ("रमेश" = "Ramesh" = "রমেশ" = "ரமேஷ்").

## When things go wrong (implemented)

- **Always reads back** before saving; "nahi, 300" corrects the number; "nahi" discards.
- **Impossible values** are rejected: chest 340, 900 litres for a household → *"…? ये सही नहीं लगता। फिर से बोलिए।"*
- **Field without a number** ("chhati … kamar 28") or low speech confidence (< 0.45) → *"आवाज़ साफ़ नहीं आई"*.
- **Unclear intent** → one short question: *"उधार है या जमा?"*, *"ये उधार, स्टॉक या बिक्री?"*.
- **Duplicate names** → *"Ramesh Patil या Ramesh Joshi?"*.
- **Missing rate / wage / salary** → asks for it once and remembers it (never guesses).
- **No mic / Safari / Firefox** → "Voice needs Google Chrome" + a text box using the same pipeline.
- **Device can't recognise a language** (e.g. Odia) → falls back to Hindi voice typing, keeps the chosen UI language.
- **No AI key** → everything above still works; AI-only actions answer **"AI key not set"**.
- **Calculation safety** — every total is computed by our code (`calc.js` / `calc.py`), PDFs show the formula and the period.
  Gemini answers are re-checked by the server when they are simple aggregates.

## Architecture

```
Browser (PWA, vanilla JS modules)                         FastAPI (Python 3.12) — one container, port 3000
 ├─ voice.js     Web Speech API (STT) + 3-layer TTS ───────▶ /api/tts      gTTS fallback (+ optional premium voice)
 ├─ parser.js    13-language normaliser, numbers, dates      /api/entries  SQLite (per device id)
 ├─ lexicon.js   multilingual vocabulary                     /api/calc     calc.py  (all maths + formulas)
 ├─ templates.js persona configs (registers, examples…)      /api/report.pdf|html  Jinja2 + CSS themes → WeasyPrint
 ├─ engine.js    route → entries / questions / actions                      (fpdf2 + HarfBuzz fallback)
 ├─ calc.js      the same maths, offline, for instant answers /api/export.xlsx  openpyxl
 ├─ dialogue.js  slot-filling conversation state machine     /api/ai/*     optional Gemini ("AI key not set")
 └─ app.js       screens, effects (save / PDF / WhatsApp)    /api/report/theme  built-in themes / sanitised AI design
```

- **STT:** browser Web Speech API (`hi-IN`, `mr-IN`, `ta-IN`, … 13 locales) — free, no key.
- **TTS:** 1) browser speechSynthesis → 2) `/api/tts` gTTS (free) → 3) optional Sarvam Bulbul with `TTS_API_KEY`.
- **Understanding:** our own rule-based multilingual parser (offline). Gemini (optional) for long/unusual sentences,
  custom personas, free-form questions and new report designs.
- **Data:** SQLite on our server, per device id. No third-party sharing except optional Gemini calls.

| Folder | What |
|---|---|
| `frontend/` | PWA: `index.html`, `styles.css`, `app.js`, `voice.js`, `parser.js`, `lexicon.js`, `i18n.js`, `templates.js`, `engine.js`, `calc.js`, `dialogue.js` |
| `backend/` | `main.py` (routes), `db.py`, `calc.py`, `reports.py`, `excel.py`, `gemini.py`, `tts.py`, `dialogue.py`, `pdf_i18n.py`, `templates/`, `themes/`, `fonts/` (Noto, 11 scripts) |
| `tests/` | `test_parser.mjs`, `test_dialogue.mjs` (node), `test_api.py` (pytest) |
| `docs/` | `PRD.md`, `demo-script.md`, `pitch-deck.pdf` |

## API

`GET /api/health` · `POST|GET|DELETE /api/workspace` · `POST|GET /api/entries` · `DELETE /api/entries/last` · `DELETE /api/entries/{id}` ·
`GET /api/export.xlsx` · `POST /api/calc` · `POST /api/report.pdf` · `POST /api/report.html` · `POST /api/report/theme` ·
`POST /api/settings` · `GET|POST /api/people` · `GET /api/tts` · `POST /api/dialogue/next` · `POST /api/ai/persona|ask|parse`

## Limitations

- Voice input needs **Chrome** (Android/desktop); some Chrome builds don't recognise Odia/Assamese → Hindi voice typing is used.
- Offline understanding is deepest for Hindi, Marathi and English; other languages cover the core words — Gemini widens it.
- Single device per workspace (no login / cloud sync yet). Flutter app planned for the finale.

## Live link

Deploy with the included `render.yaml` (Render → New → Blueprint → this repo). HTTPS is required for the microphone on phones.
