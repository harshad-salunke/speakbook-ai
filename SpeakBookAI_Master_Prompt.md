# MASTER PROMPT — Build "SpeakBook AI" for the Build for Bharat Hackathon (Round 2)

> Paste this whole prompt into your AI coding tool (Claude, Cursor, etc.) and speak your follow-ups with Wispr Flow. Work strictly phase by phase. After each phase: run it, test it, show me the result, and wait for my "next" before starting the following phase.

---

## 0. Context: what this is for

I am building a prototype for the **"India Runs on Voice" / "Build for Bharat" hackathon by Scaler × Wispr Flow** (https://hackos.scaler.com/wispr/). Round 2 asks for:

> "Build a working voice-first prototype for India. One core flow that works end to end. Not a full product. The main task in your product is done by speaking. Think of something people in India do today by typing, tapping or filling forms, and make it work by voice."

**Deadline:** submit once, by **30 Nov 2026, 11:59 pm IST**. Builds must be done by voice (I use Wispr Flow to speak my prompts).

### Chosen theme
**Livelihoods and small business** (one of the 5 official themes: Public infrastructure & civic services, Healthcare access, Inclusive education, Livelihoods & small business, Everyday access for all).

### Mandatory submission rules (must all pass — the organisers start our app from GitHub)
1. **Public GitHub repo.**
2. A **`docker-compose.yml`** that starts the whole app with one command: `docker compose up`.
3. The app must open on a **port defined in docker-compose.yml** (use `ports: - "3000:3000"`). Opening `http://localhost:3000` must show **our app**, not a default server page.
4. The app must **start and show its main screen without any secret keys** (no Gemini/OpenAI/Google key). Features that need a key must show a clear **"AI key not set"** message and keep working with the offline fallback.
5. If environment variables are used, include a **`.env.example`** with placeholder values. The app must start **without a `.env` file**.
6. **Our own code, written during the hackathon, ≥ 300 lines** (not a lightly-modified template).
7. **Demo video** on YouTube (public or unlisted), **≤ 3 minutes**, showing the product working.
8. **Pitch deck PDF** — judges read the TEXT, not pictures. It must cover: (1) Problem & solution, (2) Who it is for + how many users, (3) What it depends on (voice tools, AI models, services) and what happens if they get costly or stop working, (4) Launch plan.
9. **Live link** (optional bonus): anyone can open and try it.

---

## 1. Product summary

**Name:** SpeakBook AI — *"Speak your work. Get your own app."*

**One-line pitch:** SpeakBook AI replaces the paper notebook (register / khata / diary) that crores of Indian workers and small businesses still use. You tell it **by voice** what work you do, it **configures its whole app for your persona**, and from then on you just **speak** to log entries and **ask questions** — in Hindi, Marathi, English or a mix.

### The problem (use these facts in README and deck)
- India prefers talking to typing: about **a third of search queries in India are spoken** (Google, via Inc42: https://inc42.com/buzz/about-third-search-queries-india-spoken-top-google-exec).
- Typing and forms exclude millions: per the government's Comprehensive Modular Survey: Telecom 2025, **1 in 3 Indians cannot send an email/SMS**, **38% cannot copy-paste**, and **1 in 2 cannot make online banking transactions** (IndiaSpend / The News Minute: https://www.thenewsminute.com/news/why-india-needs-to-urgently-address-gender-gap-in-digital-skills).
- **One in five households using digital services still depends on help from someone outside the household** (IHDS 2022-24 report, Down To Earth: https://www.downtoearth.org.in/governance/the-true-measure-of-digital-inclusion-is-how-effectively-people-use-opportunities-offered).
- **Millions of small shopkeepers still rely on paper khata notebooks; adoption of ledger apps remains low — it's a behaviour problem, not just technology** (https://dev.to/yourmdsarfaraj/building-rupaya-khata-a-simple-credit-ledger-for-small-shopkeepers-20da).
- Existing apps are **single-purpose and form-based** (a milk app, a maid app, a labour-attendance app, a tailor app). Voice-to-spreadsheet tools exist (e.g. Voice Sheet) but need Google Sheets and **don't support Indian languages**.

### Our insight
People won't switch from the notebook to forms. So **keep the notebook habit and replace the pen with the voice** — and make one app that **shapes itself to any persona**.

---

## 2. Users / personas (each gets its own auto-configured app)

| Persona | Example user | Registers SpeakBook AI creates | Example speech |
|---|---|---|---|
| Kirana / shopkeeper | Ramesh, 45, Pune, Marathi + Hindi | Udhaar (credit ledger), Stock, Sales | "Ramesh 250 udhaar", "Ramesh ne 100 diye", "Aaj ki bikri 4500" |
| Construction contractor | Imran, 38, site supervisor, Hindi | Labour attendance (head count), Material, Expenses | "Aaj 12 mazdoor aaye, cement 40 bori", "Diesel 800 kharcha" |
| Tailor / boutique | Sunita, 34, home-based, Marathi | Measurements, Orders, Payments | "Meena, chhati 34, kamar 28, baah 14", "Meena blouse delivery Shukravaar, 500 rupaye, 200 advance" |
| Dairy farmer | Shankar, 50, village, Marathi | Milk collection (shift, litres, fat), Money received, Feed & expenses | "Subah 6 litre, fat 4.2", "Dairy se 4000 mile" |
| Milk collection centre (buys from many farmers) | Patil, 42, village dairy owner, Marathi | Milk per farmer (farmer, shift, litres, fat, rate), Payments to farmers | "Shankar subah 6 litre, fat 4.2", "Rate 45 rupaye litre", "Shankar ka is mahine ka PDF banao" |
| Household (micro-economy of daily services) | Priya, 40, homemaker, Hindi | Milk (with rate), Maid attendance (with salary), Expenses | "Aaj 2 litre doodh aaya", "Bai aaj nahi aayi" |
| Anything else (custom) | "Main photographer hoon" | Asks "Aap roz kya-kya likhte ho?" and builds registers from the answer | "Shoot, payment, advance" |

Languages: **Hindi, Marathi, English and mixed speech** (Hinglish / Manglish-Marathi), regional accents, numbers spoken as digits, English words ("thirty four"), Hindi/Marathi words ("chautees", "saade 14" = 14.5, "sava" = +0.25, "paune 15" = 14.75), and Devanagari script output from the speech engine.

---

## 3. PRD — Product Requirements Document

### 3.1 Goals
- G1: A user with no typing skill completes onboarding **only by voice** in under 60 seconds.
- G2: The app **configures its UI per persona** (home cards, registers, columns, example phrases, quick questions) — automatically, from the onboarding answer.
- G3: Logging an entry by voice takes **under 10 seconds**, with spoken read-back and "haan" confirmation.
- G4: Questions like "Ramesh ka kitna baaki?" or "Is mahine kitna doodh aaya?" are answered **by voice** with the correct number.
- G5: Works with **zero API keys**; Gemini (optional) makes it smarter.
- G6: **Calculations and reports by voice** — "Total karo", "Shankar ka is mahine ka hisaab banao", "PDF banao" — the app does the maths (totals, rate × quantity, days × wage, balances) and **creates a ready-to-share PDF statement/bill** for a person or a register, in the user's language.

### Non-goals (for this prototype)
- Native Android/iOS app (planned for the finale — Flutter), multi-user accounts, payments, cloud sync between devices, students/notes (listed as future vision).

### 3.2 Core flow (the ONE flow that must work end to end in the demo)
1. **Language pick** — three big buttons: हिंदी / मराठी / English (only tap in the whole flow).
2. **Voice onboarding** — app speaks: "नमस्ते! आप क्या काम करते हैं?" User: "Main kirana dukaan chalata hoon." App detects persona = kirana.
3. App asks: "आपकी दुकान का नाम?" User: "Sai General Store."
4. **App builds itself** — animated "Aapki SpeakBook AI ban rahi hai…" then the **persona home**: header "Sai General Store", cards for Udhaar 📒, Stock 📦, Sales 💵, each with "Boliye: 'Ramesh 250 udhaar'".
5. **Speak an entry** — "Ramesh 250 udhaar". App parses → read-back: "रमेश, 250 रुपये उधार। सही है?" User: "Haan" → saved, Udhaar card updates live.
6. **Multi-register sentence** — "Ramesh ne 100 diye aur aaj ki bikri 4500" → two entries in two registers, both read back.
7. **Ask** — "Ramesh ka kitna baaki hai?" → spoken answer: "रमेश का 150 रुपये बाकी है।"
8. **Act** — "Excel banao" → downloads `udhaar.xlsx`. "Ramesh ko hisaab bhejo" → opens WhatsApp with the pre-filled hisaab.
8b. **Calculate + PDF** — "Ramesh ka poora hisaab PDF banao" → app calculates every udhaar and payment, speaks "रमेश: कुल उधार 250, जमा 100, बाकी 150 रुपये। PDF तैयार है।" and downloads `Ramesh_hisaab.pdf` (shop name, date range, table of entries, total, balance), with a "Send on WhatsApp" button.
9. **Second persona proof** (demo): reset → "Main construction ka thekedaar hoon" → completely different home (Labour, Material, Expenses) → "Aaj 12 mazdoor aaye, cement 40 bori" → "Is hafte kitne mazdoor aaye?" → "Is hafte ka labour bill banao, ek mazdoor 700 rupaye roz" → spoken "52 मजदूर-दिन × ₹700 = ₹36,400" + `labour_bill.pdf`.

### 3.3 Functional requirements
**Onboarding & persona configuration**
- F1: Detect persona from keywords in any of the 3 languages (Latin + Devanagari): tailor/darzi/silai/टेलर/शिवण…, construction/thekedar/बांधकाम…, kirana/dukaan/किराणा…, dairy/gaay/bhains/डेअरी…, ghar/household/गृहिणी….
- F2: If no persona matches: ask "Aap roz kya-kya likhte ho?" and create one register per item spoken (split on commas / aur / और / आणि). With a Gemini key, ask Gemini to return a JSON workspace (registers, kinds, fields, example phrases).
- F3: Persona config drives the **entire UI**: title, colour accent, register cards, column names, example phrases, quick-question chips, and settings (e.g. milk rate ₹60/litre, maid salary).
- F4: "Business badlo" / "reset" restarts onboarding.

**Register kinds (engine)**
- `ledger` — person + amount; udhaar adds, payment ("diye/jama/दिले") subtracts; balance per person.
- `quantity` — item + quantity + unit (litre, kilo, bori, truck, brass, piece, dozen) + optional shift/fat; optional rate → amount.
- `attendance` — present/absent per person (maid) or head count (labour); optional salary → payable for the month.
- `money` — expense or income with note.
- `measure` — person + body measurements (chest, waist, sleeve, length, shoulder, neck, hip) with sanity ranges.
- `order` — person + item + delivery date ("Shukravaar", "kal", "5 din mein", "28 tareekh") + price + advance → balance.

**Voice input & output**
- F5: Big mic button (tap to start/stop). Live transcript under it. Language = selected language (`hi-IN`, `mr-IN`, `en-IN`), but mixed speech accepted.
- F6: Every reply is **spoken** (browser text-to-speech in the chosen language) and shown as large text.
- F7: **Read-back before saving** every entry: "…सही है?" → "haan/हो/yes" saves, "nahi" discards, "nahi, 300" corrects the number.
- F8: One sentence can create entries in several registers (split clauses, route each to the best register by keyword score; fall back to the last-used register).

**Questions (spoken answers)**
- F9: Totals by register and period: aaj / kal / is hafte / is mahine / this week / this month / आज / या महिन्यात.
- F10: Person balance ("Ramesh ka kitna baaki?"), total udhaar, maid absent days + payable salary, milk litres + amount ("Doodhwale ko kitna dena hai?" → "48 लीटर × ₹60 = ₹2,880"), labour total, last measurements of a person, upcoming deliveries.
- F11 (Gemini optional): any free-form question → Gemini answers from the user's own data only (send the register data as context). Without key → "AI key not set — try: 'Ramesh ka kitna baaki?'".

**Actions**
- F12: "Excel banao" / "Excel sheet do" → backend generates a real `.xlsx` per register (openpyxl) and the browser downloads it.
- F13: "Hisaab bhejo" / "<name> ko hisaab bhejo" → WhatsApp `https://wa.me/?text=…` with a summary in the user's language.
- F14: "Galat ho gaya / wapas karo / undo" → removes the last saved entry.
- F15: "Samjhao / phir se batao" → re-reads the last answer or today's summary.

**Calculations by voice (offline engine first, Gemini optional)**
- F16: **Built-in calculations, no key needed:** sum, count, average, minimum/maximum, rate × quantity, days × daily wage, salary pro-rata (salary × present days ÷ days in month), balance (charges − payments), per person, per item, per shift, per period (today / this week / this month / custom "1 se 15 tareekh").
- F17: **Rates and wages are set by voice and remembered:** "Doodh ka rate 45 rupaye litre", "Ek mazdoor 700 rupaye roz", "Bai ki salary 3000", "Cement 380 rupaye bori". Used automatically in every calculation and shown in settings.
- F18: **Spoken working, not just the answer:** the app says the maths so users trust it — "Shankar: 30 din, 186 litre × ₹45 = ₹8,370." The same working appears on screen.
- F19 (Gemini optional): **free-form maths questions** — "Pichhle mahine se is mahine kitna zyada doodh aaya?", "Sabse zyada udhaar kiska hai?", "Average fat kitna raha?" → Gemini receives the user's own register data as JSON and returns the answer plus the formula used; the backend re-checks numbers it can compute itself. Without key → "AI key not set" + suggested built-in questions.

**PDF reports and bills by voice**
- F20: Voice commands: "PDF banao", "<name> ka hisaab PDF banao", "Is mahine ka bill banao", "Labour bill banao", "Material ka PDF do", Marathi "PDF बनव / हिशोब PDF द्या".
- F21: **Persona-specific PDF templates:**
  - **Milk collection centre / dairy — farmer statement:** farmer name, month, day-by-day table (date, morning litres, evening litres, fat), total litres, rate per litre, **total amount**, payments already made, **amount due**, signature line.
  - **Household — milkman / maid bill:** days delivered or present, litres × rate or salary pro-rata, absent days, total payable.
  - **Construction — labour bill & material statement:** date-wise head count, man-days × daily wage = labour cost; material item, quantity, unit rate, amount; expenses; **grand total for the site/week/month**.
  - **Kirana — customer hisaab:** every udhaar and jama with dates, running balance, final balance due.
  - **Tailor — customer order slip / bill:** measurements, garment, delivery date, price, advance, balance.
- F22: PDF header shows the business name from onboarding, period, and "Generated by SpeakBook AI"; amounts in ₹ with Indian number format (1,23,456); text in the user's language (Devanagari must render correctly — use the **Noto Sans Devanagari** font).
- F23: After creating a PDF the app speaks the total, shows a preview, and offers **Download** and **Send on WhatsApp** (share the PDF via the Web Share API on mobile; fall back to download + WhatsApp text summary).

**Two-way voice conversation — the assistant speaks back and asks for what's missing**
- F24: SpeakBook AI is a **conversational voice assistant**, not one-shot dictation. Every turn: listen → understand → if anything needed is missing or unclear, **ask a short spoken follow-up question in the user's own language** → listen to the answer → continue → speak the final result.
- F25: **Slot filling with the user's own data.** Each action (entry, calculation, bill, PDF) has required slots (register/sheet, person, period, rate/wage type, quantity). If a slot is missing, the assistant asks, and **offers choices from existing data**:
  - User: "इस month का bill बनाओ" → Assistant: "किसका बिल बनाऊं? आपके पास 3 मजदूर हैं — रमेश, सुरेश और इमरान। या सबका?" → User: "रमेश का" → Assistant: "रमेश का रेट घंटे का है या पूरे दिन का?" → User: "दिन का 700" → Assistant: "रमेश ने इस महीने 22 पूरे दिन और 3 आधे दिन काम किया। 22 × ₹700 + 3 × ₹350 = ₹16,450। PDF बना दूं?" → User: "हाँ" → PDF created and spoken: "PDF तैयार है, WhatsApp पर भेजूं?"
  - User: "6 litre doodh" in a milk-centre workspace → Assistant: "ये किस किसान का दूध है? शंकर, गणेश या नया किसान?" → User: "गणेश" → saved.
  - User: "250 likh do" → Assistant: "ये उधार है, बिक्री है या खर्चा?" (asks which **register/sheet** when the routing is uncertain).
  - User: "Ramesh 250" with two Rameshes → "रमेश पाटिल या रमेश जोशी?"
- F26: **Charge types for labour and services:** per hour, per day (full day), half day, overtime, piece-rate. Voice examples: "Ramesh ne 6 ghante kaam kiya", "Suresh half day", "Imran 2 ghante overtime", "Ek ghante ka 90 rupaye", "Poore din ka 700". Calculation: hours × hourly rate; days × daily rate; half day = daily ÷ 2 (configurable); hours → days using an hours-per-day setting (default 8) when only a daily rate is known — and the assistant **says which rule it used**.
- F27: **Remembers context** within a conversation ("aur Suresh ka?" reuses month + bill type), and remembers answers as settings (rates, wage type, hours per day) so it asks only once.
- F28: **Confirms before anything irreversible or important** (saving money entries, making/sending a bill): reads back the numbers and waits for "haan / हो / yes"; "nahi" → asks what to change.
- F29: **Speaks in the user's language** (Hindi / Marathi / English) with the user's words for things (bori, litre, ghante, din), Indian number style ("सोलह हज़ार चार सौ पचास" or "16,450 रुपये").
- F30: Hands-free mode: after the assistant asks a question, the mic **turns on automatically** to hear the answer (with a visible "listening…" state and a 6-second timeout → "मैं सुन रही हूँ, बोलिए").
- F31: Gemini (optional) improves understanding of long or unusual sentences and generates natural follow-up questions; **without a key, the rule-based dialogue manager handles all flows above** using templates per action and slot.

**Persona-based conversations and actions (every persona gets its own assistant)**
- F32: The dialogue manager loads **persona-specific conversation packs** from the persona config: which slots each action needs, what to ask, which words to use, which choices to offer, and which actions/report types exist. Adding a new persona = adding a config, not new code. Custom personas (from onboarding or Gemini) get a generic pack built from their registers.

| Persona | Typical follow-up questions | Persona actions |
|---|---|---|
| Kirana | "उधार है या जमा?", "किस ग्राहक का? रमेश पाटिल या रमेश जोशी?" | Customer hisaab PDF, total udhaar, payment reminder on WhatsApp |
| Construction | "किसका बिल? रमेश, सुरेश या सबका?", "घंटे का रेट या दिन का?", "कौन सी साइट?" | Labour bill PDF, material statement, site expense total, send to client/owner |
| Milk centre / dairy | "किस किसान का दूध? शंकर, गणेश या नया?", "सुबह या शाम?", "फैट कितना था?" | Farmer monthly statement PDF, payment due list, send to each farmer |
| Tailor | "किस ग्राहक का नाप?", "कौन सा कपड़ा — ब्लाउज़ या कुर्ती?", "डिलीवरी कब?" | Order slip PDF, delivery reminder, "ready for pickup" message |
| Household | "दूधवाले का या बाई का बिल?", "बाई की सैलरी कितनी है?" | Milkman bill, maid salary slip, monthly expense summary |

- F33: **WhatsApp sending in every persona, by voice:** after any bill/PDF/summary the assistant asks "WhatsApp पर भेजूं?" → if yes and no number is saved: "किसको भेजूं? नंबर बोलिए" → reads the number back digit by digit → "हाँ" → opens WhatsApp to that number with the summary text and shares the PDF (Web Share API on mobile; else download + wa.me link). Numbers are saved to the person for next time ("रमेश को भेजूं? 98xxxxxx12 पर"). Bulk: "सब किसानों को उनका बिल भेजो" → one message per person, confirmed once.

**Changeable report design — HTML-based PDFs (priority: P2, nice-to-have)**
- F34: Every report is first generated as an **HTML page from a Jinja2 template + CSS theme**, previewed in the app, then converted to PDF (WeasyPrint). So the design is just HTML/CSS and can change without touching the calculation code.
- F35: **Change the look by voice:** "design badlo", "simple banao", "rangeen banao", "font bada karo", "logo lagao", "Marathi mein banao", "sirf total dikhao". Offline: switch between built-in themes (Classic, Modern, Compact, Big-text for elderly) and toggles (logo, colour, language, columns). Saved per workspace.
- F36 (Gemini optional): "Isko bill book jaisa banao, upar dukaan ka naam bada" → Gemini returns a new HTML/CSS template using only our data placeholders; the backend **sanitises it (no scripts, no external URLs)**, renders a preview, and asks "ये डिज़ाइन ठीक है?" before saving. Without key → offers the built-in themes.

### 3.4 When things go wrong (must be implemented)
- **Noise** (shop, site, sewing machine): if speech confidence < 0.45 or a number is missing after a field word → don't save; say "आवाज़ साफ़ नहीं आई, फिर से बोलिए" and highlight the unclear part.
- **Misheard numbers**: always read back; reject impossible values (chest 340, milk 900 litres for a household) → "900 लीटर? फिर से बोलिए".
- **Accents & mixed language**: parser handles Latin + Devanagari, Hindi/Marathi/English number words, fractions (saade/sava/paune/aadha), synonyms (kamar/kambar/waist).
- **Unclear intent**: ask one short question instead of guessing ("ये उधार है या जमा?").
- **Duplicate names**: "दो रमेश हैं — रमेश पाटिल या रमेश जोशी?"
- **No mic / unsupported browser** (Safari/Firefox): show "Use Chrome for voice" + a text box fallback that uses the same pipeline.
- **No AI key**: everything core still works via the offline parser.
- **Calculation safety**: every total is computed by our code (never only by AI); if a rate or wage is missing, ask for it ("Ek litre ka rate kya hai?") instead of guessing; PDFs show the formula and the period so anyone can check them.

### 3.5 Non-functional
- Mobile-first, large text (≥18px), high contrast, one-hand use, loads fast on a ₹8,000 Android phone.
- Data stays on our server's SQLite (per device id) — no third-party data sharing except optional Gemini calls.
- Privacy note on screen: "Your data stays in your SpeakBook AI."

### 3.6 Success metrics (for the deck)
- Onboarding completion by voice ≥ 90%; entry accuracy after read-back ≥ 95%; time per entry < 10 s; week-4 retention ≥ 40% in pilot.

---

## 4. Technical design

**Stack (one Docker service, one port):**
- **Backend:** Python 3.12 + **FastAPI** + Uvicorn, **SQLite** (via sqlite3 or SQLModel), **openpyxl** for Excel, **WeasyPrint + Jinja2 HTML templates + Noto Sans Devanagari font** for PDF reports (WeasyPrint shapes Hindi/Marathi text correctly; install its system libraries in the Dockerfile), a pure-Python **calculation module** (`calc.py`) for all totals, `httpx` for optional **Gemini** (`GEMINI_API_KEY`, model configurable via `GEMINI_MODEL`).
- **Frontend:** mobile-first **PWA** (HTML + CSS + vanilla JS modules), served by FastAPI as static files at `/`.
- **Speech-to-text:** browser **Web Speech API** (`webkitSpeechRecognition`, languages hi-IN / mr-IN / en-IN) — free, no key.
- **Text-to-speech (speak back), 3 layers so it always talks:**
  1. **Browser speechSynthesis** (default; free, instant, Hindi/Marathi/English voices on Android Chrome).
  2. **Server fallback `/api/tts`** in Python using **gTTS** (free, no key, supports `hi`, `mr`, `en`; needs internet) → returns MP3, cached per sentence. Used when the device has no voice for the language.
  3. **Optional premium voices with a key** (e.g. Sarvam AI Bulbul or Google Cloud TTS via `TTS_API_KEY`) for more natural Indian voices; "key not set" → layer 1/2.
- **Dialogue manager** (`dialogue.js` in the frontend, mirrored rules in `backend/dialogue.py` for tests): a slot-filling state machine per action (add entry, calculate, make bill/PDF, send) that decides what to ask next, offers choices from existing data, keeps context, and confirms before saving/sending.
- **Parsing:** our own rule-based multilingual parser (works offline, no key) → optional Gemini for custom personas and free-form questions.
- **Future (finale):** Flutter mobile app on the same FastAPI API.

**Folder structure**
```
speakbook/
  backend/
    main.py            # FastAPI app, routes, static serving
    db.py              # SQLite schema + helpers
    excel.py           # xlsx export
    calc.py            # totals, rate x qty, wages, balances, periods
    reports.py         # PDF statements/bills (WeasyPrint)
    templates/         # Jinja2 HTML templates per persona report
    themes/            # CSS themes: classic, modern, compact, bigtext
    fonts/NotoSansDevanagari-Regular.ttf
    gemini.py          # optional Gemini client ("key not set" if missing)
    tts.py             # /api/tts: gTTS fallback (hi/mr/en) + optional premium TTS key
    dialogue.py        # slot-filling rules (mirrors frontend) for tests
    requirements.txt
  frontend/
    index.html
    styles.css
    app.js             # UI, mic loop, TTS, onboarding, rendering
    parser.js          # multilingual numbers, fields, intents
    templates.js       # persona templates (registers, labels, examples)
    engine.js          # route utterance → entries / questions / actions
    dialogue.js        # conversation: ask follow-ups, fill missing slots, confirm
    manifest.json      # PWA
  tests/
    test_parser.mjs    # node tests for parser/engine
    test_api.py        # pytest for API
  Dockerfile
  docker-compose.yml   # ports: "3000:3000"
  .env.example         # GEMINI_API_KEY=your-key-here, GEMINI_MODEL=gemini-2.5-flash
  README.md
  docs/PRD.md
  docs/demo-script.md
  docs/pitch-deck.pdf
```

**API**
- `GET /` → app. `GET /api/health` → `{ok:true, ai:"on"|"key not set"}`.
- `POST /api/workspace` `{device_id, lang, persona, name, registers}` / `GET /api/workspace?device_id=`.
- `POST /api/entries` `{device_id, register_key, values, delta?, person?}` / `GET /api/entries?device_id=&register_key=` / `DELETE /api/entries/last?device_id=`.
- `GET /api/export.xlsx?device_id=&register_key=` → Excel file.
- `POST /api/calc` `{device_id, register_key?, person?, period, op, rate?}` → `{result, formula, rows}` (used for spoken answers).
- `POST /api/report.pdf` `{device_id, report_type, register_key?, person?, period}` → PDF file (farmer statement, labour bill, material statement, customer hisaab, maid/milk bill, tailor slip).
- `POST /api/settings` `{device_id, register_key, rate?, wage?, wage_type?, hours_per_day?, salary?}` → saves rates/wages set by voice.
- `GET /api/tts?text=&lang=hi|mr|en` → MP3 speech (gTTS fallback; optional premium key).
- `GET /api/people?device_id=&register_key=` → known names (and saved WhatsApp numbers), used to offer choices in follow-up questions.
- `POST /api/report.html` → same as report.pdf but returns the HTML preview.
- `POST /api/report/theme` `{device_id, theme?, options?, instruction?}` → switch built-in theme/toggles, or (with Gemini key) generate a sanitised custom template from a spoken instruction.
- `POST /api/ai/persona` `{text, lang}` → Gemini JSON workspace (or 503 "AI key not set").
- `POST /api/ai/ask` `{question, lang, data}` → Gemini answer (or 503).

**Data model:** `workspace(device_id PK, lang, persona, name, config_json, created_at)`, `entry(id, device_id, register_key, values_json, person, delta, created_at)`.

---

## 5. Build plan — phase by phase (stop after each phase, test, then continue)

- **Phase 1 — Engine:** `parser.js`, `templates.js`, `engine.js` + node tests covering ≥ 25 utterances in Hindi (Latin + Devanagari), Marathi and English, including fractions, multi-clause sentences, corrections and questions. ✅ All tests pass.
- **Phase 2 — Backend:** FastAPI, SQLite, entries CRUD, Excel export, health, optional Gemini with "key not set". ✅ pytest passes; app starts with no `.env`.
- **Phase 3 — Frontend onboarding + persona UI:** language pick, voice onboarding, persona detection, auto-built home (cards, examples, quick-question chips). ✅ Each of the 5 personas renders a different home.
- **Phase 4 — Voice loop:** mic, live transcript, read-back + confirm, multi-register entries, spoken answers, undo, noise/low-confidence handling, text fallback. ✅ Full core flow works in Chrome on Android.
- **Phase 5 — Actions:** Excel download, WhatsApp hisaab, "samjhao". ✅ Downloaded xlsx opens correctly.
- **Phase 5b — Calculations + PDF reports:** `calc.py` with unit tests (rate × qty, man-days × wage, pro-rata salary, balances, periods), rates/wages set by voice, spoken working, persona PDF templates (farmer statement, labour bill, customer hisaab, maid/milk bill, tailor slip) with correct Devanagari. ✅ "Shankar ka is mahine ka PDF banao" produces a correct PDF with totals that match a hand calculation.
- **Phase 5c — Two-way conversation:** dialogue manager with slot filling (person, register/sheet, period, wage type hourly/daily/half-day, rate), choices from existing data, context memory, confirmations, auto-listen after a question, 3-layer TTS. ✅ "इस month का bill बनाओ" → assistant asks "किसका?" → "रेट घंटे का या दिन का?" → correct total spoken → PDF; "6 litre doodh" with no name → asks which farmer.
- **Phase 5d — Persona packs + WhatsApp by voice:** conversation packs per persona (table in F32), "WhatsApp पर भेजूं?" → number by voice → read back → send; saved numbers; bulk send with one confirmation. ✅ Each persona asks its own questions; a bill reaches WhatsApp fully by voice.
- **Phase 5e (P2, only if time) — Changeable report design:** HTML preview, 4 built-in themes + voice toggles, optional Gemini custom template with sanitising. ✅ "rangeen banao" changes the PDF look.
- **Phase 6 — Packaging:** Dockerfile, `docker-compose.yml` (3000:3000), `.env.example`, README. ✅ Fresh clone → `docker compose up` → `http://localhost:3000` shows the app.
- **Phase 7 — Live link:** deploy the Docker image on Render (free web service, HTTPS so the mic works). ✅ Link works on a phone.
- **Phase 8 — Pitch deck PDF** (text-first, see section 7).
- **Phase 9 — Demo video script** (see section 6) + record.
- **Phase 10 — Final checklist** (section 8) → submit once.

---

### Priorities (if time runs short, cut from the bottom)
- **P0 (must work in the demo):** voice onboarding → persona UI, speak entries with read-back, spoken answers, follow-up questions for missing person/rate, one calculation + one PDF, Docker with no keys.
- **P1:** all 5 personas, WhatsApp by voice, Excel, undo, gTTS fallback, Gemini optional features, live link.
- **P2:** changeable report design (themes / Gemini templates), bulk WhatsApp.

## 6. Demo video (≤ 3:00) — script to produce in `docs/demo-script.md`
- **0:00–0:20 Hook:** "1.2 crore tailors, lakhs of kirana shops and contractors still run on paper notebooks — because every app asks them to type." Show a real notebook.
- **0:20–0:35 Solution:** "SpeakBook AI: speak your work, get your own app." Mention theme: Livelihoods & small business.
- **0:35–1:35 Live flow 1 (kirana):** language → "Main kirana dukaan chalata hoon" → app builds → "Ramesh 250 udhaar" → "haan" → "Ramesh ne 100 diye aur aaj ki bikri 4500" → "Ramesh ka kitna baaki?" → "Excel banao" → WhatsApp hisaab.
- **1:35–2:20 Live flow 2 (construction or milk centre):** reset → "Main construction ka thekedaar hoon" → different home → "Aaj 12 mazdoor aaye, cement 40 bori" → "Ek mazdoor 700 rupaye roz" → "Is hafte ka labour bill banao" → app speaks "52 × ₹700 = ₹36,400" and opens the PDF bill. (Alternative: milk centre → "Shankar ka is mahine ka PDF banao" → farmer statement PDF.)
- **2:20–2:40 Conversation + robustness:** "इस month का bill बनाओ" → assistant asks "किसका? रमेश, सुरेश या सब?" → "रमेश" → "घंटे का या दिन का?" → answers → total spoken; a misheard number → app asks again; one Marathi entry.
- **2:40–3:00 Close:** works with no keys, Gemini optional, built by voice with Wispr Flow; launch plan in one line.

## 7. Pitch deck — `docs/pitch-deck.pdf` (text-first slides)
1. Title — SpeakBook AI: Speak your work. Get your own app. (Theme: Livelihoods & small business)
2. Problem — paper notebooks + typing barrier, with the stats in section 1.
3. Solution — voice onboarding → persona-configured app → speak to log → ask by voice → automatic calculations → PDF bills/statements, Excel and WhatsApp.
4. How it works — the core flow in 6 steps.
5. Who it's for & how many — 1.2 crore tailors (PLFS 2023-24), crores of kirana shops, contractors, dairy farmers, households; first market: Maharashtra + Hindi belt.
6. What it depends on — browser speech recognition & TTS (Google/Android), gTTS server fallback for speaking back, optional Gemini and optional premium TTS (Sarvam/Google), SQLite/FastAPI. **If costly/unavailable:** offline rule-based parser keeps core working; swap STT to Sarvam/Bhashini/open-source Whisper; Gemini replaceable by open models; no vendor lock-in.
7. Launch plan — pilot with 200 users in Pune via kirana associations, tailoring classes, SHGs, construction suppliers; WhatsApp-first onboarding; free for individuals, paid ₹99/month for shops wanting Excel/GST exports; grow persona templates monthly.
8. Roadmap — Flutter app (finale), offline speech, more languages, students (voice notes & explain-back), UPI reminders.
9. Team + "Built by voice with Wispr Flow".

## 8. Final submission checklist
- [ ] Repo is **public**; fresh clone + `docker compose up` works on another machine (ask a friend).
- [ ] `http://localhost:3000` shows SpeakBook AI (not a default page).
- [ ] Starts with **no `.env`** and **no keys**; AI features show "AI key not set".
- [ ] `.env.example` present; README explains run, features, voice commands, languages, limitations (Chrome needed for voice), architecture, and "built by voice with Wispr Flow".
- [ ] ≥ 300 lines of our own code.
- [ ] Voice calculation + PDF works offline (no key): totals match a hand calculation, Hindi/Marathi text renders correctly in the PDF.
- [ ] Assistant speaks back in Hindi, Marathi and English, asks for missing person/sheet/rate, and auto-listens for the answer.
- [ ] Each persona asks its own follow-up questions; a bill can be sent on WhatsApp fully by voice.
- [ ] YouTube video ≤ 3 min, public/unlisted, shows live voice working.
- [ ] Pitch deck PDF with all 4 required sections as text.
- [ ] (Bonus) live link works on a phone.
- [ ] Submitted **once** before **30 Nov 2026, 11:59 pm IST**.

---

Start with **Phase 1** now. Keep code clean and commented, and tell me exactly what to test at the end of each phase.
