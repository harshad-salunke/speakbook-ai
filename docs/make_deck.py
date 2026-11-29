"""Builds docs/pitch-deck.pdf — a text-first deck (judges read the text). Run: python docs/make_deck.py"""
from pathlib import Path

from fpdf import FPDF

ROOT = Path(__file__).resolve().parent.parent
FONTS = ROOT / "backend" / "fonts"
ACCENT = (232, 119, 46)
INK = (31, 42, 68)
PAPER = (251, 246, 236)

SLIDES = [
    ("SpeakBook AI", "Speak your work. Get your own app.", [
        "A voice-first notebook for India's workers and small businesses — in 13 Indian languages.",
        "Theme: Livelihoods & small business · Build for Bharat / India Runs on Voice (Scaler × Wispr Flow)",
        "Built by voice with Wispr Flow.",
    ]),
    ("1. Problem", "India talks. Apps make people type.", [
        "About a third of search queries in India are spoken (Google, via Inc42).",
        "1 in 3 Indians cannot send an email/SMS, 38% cannot copy-paste, 1 in 2 cannot make an online banking transaction "
        "(Comprehensive Modular Survey: Telecom 2025, via IndiaSpend / The News Minute).",
        "1 in 5 households using digital services still needs help from someone outside the household (IHDS 2022-24, Down To Earth).",
        "Millions of shopkeepers still keep a paper khata; ledger-app adoption is low — a behaviour problem, not a technology problem.",
        "Existing apps are single-purpose and form-based (milk app, maid app, labour app). Voice-to-sheet tools don't speak Indian languages.",
    ]),
    ("1. Solution", "Keep the notebook habit — replace the pen with the voice.", [
        "Tell SpeakBook AI by voice what work you do → it builds your own app (registers, cards, questions, bills) for that work.",
        "Speak to log: \"Ramesh 250 udhaar\" → read back \"Ramesh, ₹250 उधार. सही है?\" → \"haan\" → saved.",
        "Ask by voice: \"Ramesh ka kitna baaki?\" → \"₹150 बाकी (250 − 100)\". The maths is always spoken and shown.",
        "Calculations + PDF bills + Excel + WhatsApp — all by voice. A two-way assistant that asks for what's missing.",
    ]),
    ("How it works — the core flow", "One tap, then only voice.", [
        "1. Tap your language (or say it): Hindi, Marathi, English, Bengali, Tamil, Telugu, Kannada, Malayalam, Gujarati, Punjabi, Odia, Urdu, Assamese.",
        "2. \"Aap kya kaam karte hain?\" → \"Main kirana dukaan chalata hoon\" → business name → the app builds itself.",
        "3. Speak entries — several registers in one sentence: \"Ramesh ne 100 diye aur aaj ki bikri 4500\".",
        "4. Ask questions — balances, totals per day/week/month, milk × rate, man-days × wage, maid salary pro-rata.",
        "5. \"Is month ka bill banao\" → \"Kiska? Ramesh, Suresh ya sabka?\" → \"Ghante ka ya din ka?\" → total → PDF.",
        "6. \"WhatsApp pe bhejo\" → number by voice, read back digit by digit → WhatsApp opens with the hisaab + PDF.",
    ]),
    ("2. Who it is for — and how many", "Anyone who runs their work on a notebook.", [
        "Tailors and boutiques — about 1.2 crore tailors (PLFS 2023-24).",
        "Kirana shops — crores of small shops keep udhaar khata; construction contractors and site supervisors (labour + material).",
        "Dairy farmers and village milk collection centres (farmer-wise litres, fat, rate, monthly statements).",
        "Households — milkman and maid accounts. And any custom persona (\"Main photographer hoon\").",
        "First market: Maharashtra + Hindi belt (Hindi, Marathi), then the other 11 languages already supported.",
    ]),
    ("3. What it depends on", "And what happens if it gets costly or stops working.", [
        "Speech-to-text: the browser's Web Speech API (Google, Chrome/Android) — free. Fallback: typing in the same pipeline; "
        "swap to Sarvam / Bhashini / open-source Whisper if needed.",
        "Text-to-speech: 1) browser voices (free, offline) 2) gTTS on our server (free) 3) optional premium (Sarvam Bulbul, key).",
        "Understanding: our own offline multilingual parser + dialogue manager — works with ZERO keys. "
        "Gemini is optional (long sentences, custom personas, free-form questions, AI report designs) and replaceable by open models.",
        "Calculations never depend on AI: every total is computed by our code and re-checked; PDFs show the formula.",
        "Backend: FastAPI + SQLite + WeasyPrint/openpyxl in one Docker container — cheap to host, no vendor lock-in.",
    ]),
    ("4. Launch plan", "Start small, grow persona by persona.", [
        "Pilot: 200 users in Pune via kirana associations, tailoring classes, self-help groups (SHGs) and construction suppliers.",
        "WhatsApp-first onboarding: share a link, the app sets itself up by voice in under a minute.",
        "Pricing: free for individuals; ₹99/month for shops that want Excel/GST exports and multi-device sync.",
        "Grow: add persona templates every month (config, not code); measure onboarding >= 90%, entry accuracy >= 95%, "
        "< 10 s per entry, week-4 retention >= 40%.",
    ]),
    ("Roadmap", "From prototype to a daily habit.", [
        "Flutter mobile app (finale) on the same API · offline speech recognition · more languages and dialects.",
        "UPI payment reminders on WhatsApp · GST-ready bills · students: voice notes and explain-back.",
        "Team: built during the hackathon — by voice with Wispr Flow.",
    ]),
]


def build(out: Path) -> None:
    pdf = FPDF(orientation="L", format=(190.5, 338.7))  # 16:9
    pdf.set_auto_page_break(False)
    for f in ["NotoSans", "NotoSansDevanagari", "NotoSansBengali", "NotoSansTamil", "NotoSansTelugu", "NotoSansKannada",
              "NotoSansMalayalam", "NotoSansGujarati", "NotoSansGurmukhi", "NotoSansOriya", "NotoNaskhArabic"]:
        pdf.add_font(f, "", str(FONTS / f"{f}-Regular.ttf"))
        pdf.add_font(f, "B", str(FONTS / f"{f}-Bold.ttf"))
    pdf.set_fallback_fonts(["NotoSansDevanagari", "NotoSansBengali", "NotoSansTamil", "NotoSansTelugu", "NotoSansKannada", "NotoSansMalayalam",
                            "NotoSansGujarati", "NotoSansGurmukhi", "NotoSansOriya", "NotoNaskhArabic"], exact_match=False)
    pdf.set_text_shaping(True)
    W, H = pdf.w, pdf.h
    for i, (title, sub, bullets) in enumerate(SLIDES):
        pdf.add_page()
        pdf.set_fill_color(*PAPER); pdf.rect(0, 0, W, H, "F")
        pdf.set_fill_color(*ACCENT); pdf.rect(0, 0, W, 9, "F")
        pdf.set_draw_color(217, 83, 79); pdf.set_line_width(0.6); pdf.line(18, 9, 18, H)
        pdf.set_text_color(*ACCENT)
        pdf.set_xy(26, 22 if i else 50)
        pdf.set_font("NotoSans", "B", 40 if i == 0 else 30)
        pdf.cell(W - 50, 16, title, new_x="LMARGIN", new_y="NEXT")
        pdf.set_text_color(*INK)
        pdf.set_x(26)
        pdf.set_font("NotoSans", "B", 20 if i == 0 else 17)
        pdf.cell(W - 50, 12, sub, new_x="LMARGIN", new_y="NEXT")
        pdf.ln(6)
        pdf.set_font("NotoSans", "", 15 if i == 0 else 13.5)
        for b in bullets:
            pdf.set_x(26)
            pdf.multi_cell(W - 52, 8.2, ("" if i == 0 else "•  ") + b.replace("→", "»").replace("≥", ">="), new_x="LMARGIN", new_y="NEXT", align="L")
            pdf.ln(2.5)
        pdf.set_font("NotoSans", "", 9)
        pdf.set_text_color(125, 131, 153)
        pdf.set_xy(26, H - 12)
        pdf.cell(W - 52, 6, f"SpeakBook AI · {i + 1}/{len(SLIDES)}", align="R")
    pdf.output(str(out))


if __name__ == "__main__":
    out = ROOT / "docs" / "pitch-deck.pdf"
    build(out)
    print(out)
