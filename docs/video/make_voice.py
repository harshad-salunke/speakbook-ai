"""Generate the demo-video voiceover with Sarvam Bulbul and write docs/video/audio/sNN.wav + cues.json.

Three voices:
  N  narrator         bulbul:v4-flash  shubh_en_narration   (English documentary voice)
  U  business owner   bulbul:v4-flash  aditya_hi_conversational (speaks to the app, Hindi/Hinglish in Devanagari)
  A  SpeakBook app    bulbul:v3        priya                 (the same voice the live app replies with)

Cues: a line can carry a cue id; the film uses the cue's time to show the matching "You say" bubble exactly when it is heard.
Run:  python docs/video/make_voice.py            (reads TTS_API_KEY from .env)
"""
import base64, io, json, os, sys, wave
from pathlib import Path

import httpx

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
OUT = HERE / "audio"
RATE = 24000

VOICES = {
    "N": ("bulbul:v4-flash", "shubh_en_narration", "en-IN", 1.08),
    "U": ("bulbul:v4-flash", "aditya_hi_conversational", "hi-IN", 1.0),
    "A": ("bulbul:v3", "priya", "hi-IN", 1.05),
}

# (voice, text, cue-id or None, pause-after in seconds)
SCRIPT = [
    # s01 — hook: every business, one notebook
    [("N", "Walk into any small business in India. A kirana shop, a tailor, a construction site, a dairy.", "books", .3),
     ("N", "You'll find the same thing. A notebook. Every rupee, written by hand.", None, 0)],
    # s02 — scale
    [("N", "Over seven crore small businesses. Nine in ten workers in the informal economy.", None, .25),
     ("N", "Most of them still run on paper, or on memory.", None, 0)],
    # s03 — barrier
    [("N", "Why not an app? Because apps make you type, fill forms, and read English.", "form", .25),
     ("N", "Only one in ten Indians speaks English. But ninety-eight percent of internet users go online in their own language.", None, 0)],
    # s04 — cost
    [("N", "And paper has a price. No records means no credit.", None, .25),
     ("N", "Small businesses face a thirty lakh crore rupee credit gap.", None, 0)],
    # s05 — solution
    [("N", "So we built SpeakBook AI.", None, .3),
     ("N", "Speak your work. Get your own app. In thirteen Indian languages.", None, 0)],
    # s06 — onboarding
    [("N", "Pick a language. Then just say what you do.", None, .3),
     ("U", "मैं किराना दुकान चलाता हूँ।", "onb_say", .4),
     ("N", "In seconds, SpeakBook designs your app, made for your work.", "onb_built", 0)],
    # s07 — any business
    [("N", "Run a construction site instead?", None, .25),
     ("U", "मैं construction का ठेकेदार हूँ।", "biz_say", .4),
     ("N", "Now it's labour, material and bills. Tailor, dairy, salon, clinic, or anything else. The Architect agent designs the pages.", "biz_built", 0)],
    # s08 — speak entries
    [("N", "Now, just talk.", None, .25),
     ("U", "आज बारह मज़दूर आए, और cement चालीस बोरी आया।", "ent_say", .4),
     ("N", "One sentence, two pages. Saved instantly. No forms, no typing.", "ent_saved", 0)],
    # s09 — ask & act
    [("N", "Ask anything.", None, .2),
     ("U", "रमेश का कितना बाकी है?", "ask_say", .3),
     ("A", "रमेश का एक सौ पचास रुपये बाकी है।", "ask_ans", .35),
     ("N", "The maths is done by code. Never guessed.", None, .25),
     ("U", "रमेश का PDF बनाओ।", "pdf_say", .35),
     ("N", "A PDF bill, ready for WhatsApp.", "pdf_done", 0)],
    # s10 — agents
    [("N", "Behind one voice, a team of AI agents.", None, .25),
     ("N", "A Router understands you. A Scribe files entries. An Analyst checks the maths. A Planner tracks what's next. And an Architect builds new pages.", "agents", 0)],
    # s11 — built for Bharat
    [("N", "Sarvam voices reply in your language, and the core works offline.", None, .25),
     ("N", "We start with two hundred businesses in Pune. Shops, tailors, contractors and self-help groups.", None, 0)],
    # s12 — close
    [("N", "India runs on voice. Now its businesses can too.", None, .35),
     ("N", "SpeakBook AI. Built by voice, with Wispr Flow.", None, 0)],
]


def key() -> str:
    k = os.environ.get("TTS_API_KEY") or os.environ.get("SARVAM_API_KEY")
    if not k and (ROOT / ".env").exists():
        for line in (ROOT / ".env").read_text(encoding="utf-8").splitlines():
            if line.startswith("TTS_API_KEY="):
                k = line.split("=", 1)[1].strip()
    if not k:
        sys.exit("TTS_API_KEY not set")
    return k


def tts(k: str, voice: str, text: str) -> bytes:
    model, speaker, lang, pace = VOICES[voice]
    body = {"text": text, "language_code": lang, "model": model, "speaker": speaker, "pace": pace,
            "speech_sample_rate": RATE, "output_audio_codec": "wav"}
    if voice == "N":
        body["temperature"] = 0.55
    for _ in range(3):
        r = httpx.post("https://api.sarvam.ai/text-to-speech", headers={"api-subscription-key": k}, json=body, timeout=90)
        if r.status_code == 200:
            return base64.b64decode(r.json()["audios"][0])
        print("  retry:", r.status_code, r.text[:160])
    sys.exit(f"Sarvam failed for: {text}")


def pcm(wav_bytes: bytes) -> bytes:
    with wave.open(io.BytesIO(wav_bytes)) as w:
        assert w.getframerate() == RATE and w.getnchannels() == 1 and w.getsampwidth() == 2, (w.getframerate(), w.getnchannels())
        return w.readframes(w.getnframes())


def main():
    k = key()
    OUT.mkdir(exist_ok=True)
    cues = {}
    for i, scene in enumerate(SCRIPT, 1):
        buf, t = bytearray(), 0.0
        for voice, text, cue, pause in scene:
            data = pcm(tts(k, voice, text))
            if cue:
                cues[cue] = {"scene": i - 1, "t": round(t, 2)}
            buf += data
            t += len(data) / 2 / RATE
            gap = int(pause * RATE) * 2
            buf += b"\0" * gap
            t += pause
        with wave.open(str(OUT / f"s{i:02d}.wav"), "wb") as w:
            w.setnchannels(1); w.setsampwidth(2); w.setframerate(RATE); w.writeframes(bytes(buf))
        print(f"s{i:02d}.wav  {t:5.1f}s")
    (OUT / "cues.json").write_text(json.dumps(cues, indent=1))
    print("cues:", len(cues))


if __name__ == "__main__":
    main()
