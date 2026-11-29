# SpeakBook AI — Product Requirements (v2)

**One line:** the voice-first business OS for Bharat. One book for every business: say what happened, in your language, and a
team of AI agents files it into the right page, answers your questions, reminds you what is next and builds new pages when
your work changes. No typing, no forms, no fixed templates.

**Positioning:** what Notion is for teams who type, SpeakBook is for the 60+ million small businesses who talk. Notion gives you
blank pages and databases you design yourself; SpeakBook designs the pages *for* you, from your voice, and keeps them filled.

**Theme:** Livelihoods & small business · **Hackathon:** Build for Bharat / India Runs on Voice (Scaler × Wispr Flow)

## Problem
- About **a third of search queries in India are spoken** (Google, via Inc42).
- Per the government's Comprehensive Modular Survey: Telecom 2025, **1 in 3 Indians cannot send an email/SMS**, **38% cannot copy-paste**,
  **1 in 2 cannot make an online banking transaction** (IndiaSpend / The News Minute).
- **One in five households** using digital services still depends on someone outside the household for help (IHDS 2022-24, Down To Earth).
- Millions of shopkeepers still use paper **khata**; ledger-app adoption stays low. It is a **behaviour** problem, not a technology problem.
- Existing apps are single-purpose and form-based (a khata app, a milk app, a labour app, a salon app …). A business that does
  three things needs three apps. Voice-to-sheet tools don't speak Indian languages.

**Insight:** keep the notebook habit, replace the pen with the voice, and let *one* app shape itself to *any* business.

## Users
Kirana shopkeeper (Ramesh, Pune), construction contractor (Imran), home tailor (Sunita), dairy farmer (Shankar), milk collection
centre (Patil), household (Priya), and every business that is not on that list: salon, clinic, mechanic, tuition centre,
transport / tempo, restaurant, farmer, pharmacy, electrician, photographer, hardware shop, vegetable vendor.

## Product principles
1. **Speak, don't fill.** Every action starts with the microphone. Typing is a fallback, never a requirement.
2. **Understand, don't template.** Entries are flexible JSON shaped by what the user said, not by a fixed form.
3. **Talk only when it matters.** SpeakBook speaks when it needs an answer, asks a question or answers one. A save is confirmed
   with a chime and a card, not a speech. (Voice replies: Smart · Always · Muted.)
4. **Show the maths.** Every number has its formula; totals are re-computed by code, never trusted blindly from the model.
5. **Never break.** With no key, no internet or an AI rate limit, the on-device rules engine keeps the book working.

## Architecture: one microphone, a team of agents
```
 You speak ──► Router ──┬─► Scribe      logs anything into the right page (flexible JSON, any business)
                        │      └─► Architect   creates a page when nothing fits ("generator ka diesel…")
                        ├─► Analyst     answers questions from your own data; code re-checks the number
                        ├─► Planner     "kal Sharma ji ko bill bhejna hai" → task with due date
                        ├─► Architect   "site visits ke liye naya page banao"
                        └─► Rules engine  bills, PDF, Excel, WhatsApp, undo (offline, instant)
                 Insights agent → daily brief on the dashboard
```
- Each agent is one narrow Gemini call with a strict JSON contract (`backend/agents.py`). The orchestrator executes the plan
  (saves entries, creates pages, adds tasks) and returns a **trace** the UI shows (Router 0.9 s › Scribe 1.4 s).
- **Model pool:** free-tier keys allow ~5 requests/minute per model, so calls rotate across Gemini models and skip a model that
  answers 429/503 until it recovers (`gemini.py`). Fast agents use flash-lite models (~1 s); Analyst/Insights use flash.
- **Pages = databases.** A page has a kind (ledger, quantity, attendance, money, measure, order, payment, record, task) and,
  for AI-built pages, its own fields. Entries store free-form `values` JSON, so any business fits.
- **Offline engine** (`engine.js`, `dialogue.js`, `calc.js`): parser and slot-filling dialogue in 13 languages; used for
  confirmations, bills/PDF/WhatsApp, and as the fallback whenever AI is unavailable.

## Voice
- **Speech-to-text:** Web Speech API in the user's language, live transcript, tap the mic once and it listens.
- **Text-to-speech chain:** Sarvam AI **Bulbul v3** (most natural Indian voices, needs `TTS_API_KEY`) → **Microsoft neural voices**
  via the free `edge-tts` package (hi, mr, bn, ta, te, kn, ml, gu, ur, en) → gTTS → browser voice (last resort). Audio is cached.
- **Voice policy (Smart, default):** speak questions, confirmations and answers; stay silent on successful saves. Users can
  switch to Always or Muted from the top bar.

## Goals
| # | Goal | How |
|---|---|---|
| G1 | Set up in < 60 s | Welcome → language → business (6 templates + 12 one-tap "any business" chips, AI designs the pages) → name |
| G2 | Works for any business | AI persona design + Architect agent adds pages later by voice |
| G3 | Entry by voice in < 5 s | Router + Scribe ≈ 2 s; saved instantly with an Undo button |
| G4 | Correct numbers | Analyst answer + formula, re-checked by `calc.py` / `calc.js` |
| G5 | Works with zero keys | full offline engine; agents and premium voice switch on when keys exist |
| G6 | Feels like a product, not a form | dashboard: voice hero, live agent trace, KPIs, AI brief, tasks, activity, page cards |

## Features (built)
- **Onboarding:** welcome screen, 3-step flow with stepper and live preview of the book; "any other business" chips.
- **Home / command center:** big mic, live transcript, agent trace, KPI cards (today's entries, money this month, udhaar due or
  pages, open tasks), AI daily brief with suggested commands, tasks & reminders (tick to complete), recent activity, page cards
  (AI-built pages marked "AI"), conversation with result cards and Undo.
- **Logging:** any statement → entries in the right page; several entries from one sentence; dates resolved ("kal", weekdays).
- **Questions:** totals, balances, counts, who owes, deliveries, in the user's language with the formula.
- **Tasks & reminders:** Planner agent; due dates, amounts, people; overdue / today highlighting.
- **Pages by voice:** "X ke liye naya page banao", or automatically when a statement fits nothing.
- **Reports:** persona PDFs (labour bill, customer hisaab, milk bill, maid slip, tailor slip), 4 themes + AI-designed templates,
  Excel export, WhatsApp share and bulk reminders.
- **13 languages** across UI, voice in and voice out.

## Roadmap (next)
| Priority | Feature | Why it matters |
|---|---|---|
| P1 | **Proactive voice reminders**: morning call-out of today's tasks and overdue udhaar | turns the book into an assistant |
| P1 | **WhatsApp collections agent**: drafts polite reminders per customer with balance + UPI link | money in faster |
| P1 | **UPI QR on bills** and payment status by voice ("Ramesh ne GPay kiya") | closes the loop from bill to cash |
| P2 | **Photo + voice**: snap a bill / delivery challan, the Scribe reads it (Gemini vision) | supplier bills without typing |
| P2 | **Inventory agent**: low-stock alerts, reorder lists from sales velocity | kirana, pharmacy, hardware |
| P2 | **Staff & payroll**: attendance → monthly wages, advances deducted, salary slips | construction, salons, shops |
| P2 | **Multi-user book**: owner + munim + site supervisor speak into one book, with roles | small teams |
| P3 | **GST-ready exports** and simple P&L by month | growth stage |
| P3 | **Offline voice** (on-device ASR) for low connectivity | rural reach |
| P3 | **Credit score from the book** (with consent) for micro-loans | financial inclusion |

## When things go wrong
Missing number → the Scribe asks one short question and listens · nothing fits → Architect builds a page · duplicate / wrong
entry → Undo on the card or "galat ho gaya" · AI rate-limited or offline → on-device engine, shown in the trace · no mic → Chrome
hint + text box · totals always recomputed by code.

## Non-functional
Mobile-first PWA, large tap targets, high contrast, works on low-end Android Chrome; SQLite per device; keys only on the server;
`.env` optional; ~2 s per spoken command with AI, instant offline.

## Success metrics (pilot)
Setup completion ≥ 90% · entries logged without correction ≥ 95% · < 5 s per entry · ≥ 3 pages per business in week 1 ·
week-4 retention ≥ 40% · ≥ 1 question asked per user per day.
