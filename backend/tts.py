"""SpeakBook AI — natural text-to-speech for 13 Indian languages.

Voice chain (first one that works wins, result cached per (voice, sentence)):
  1. Sarvam AI Bulbul v3      — most natural Indian voices. Needs TTS_API_KEY.
  2. Microsoft neural voices  — via the free `edge-tts` package, no key (hi mr bn ta te kn ml gu ur en).
  3. gTTS                     — free Google voice, last resort.
The browser's own speechSynthesis is only used by the frontend when the server cannot be reached.
"""
from __future__ import annotations

import asyncio
import base64
import hashlib
import io
import os
from pathlib import Path

import httpx

CACHE = Path(os.environ.get("TTS_CACHE", Path(__file__).resolve().parent.parent / "data" / "tts_cache"))

SARVAM_LANG = {"hi": "hi-IN", "mr": "mr-IN", "en": "en-IN", "bn": "bn-IN", "ta": "ta-IN", "te": "te-IN", "kn": "kn-IN", "ml": "ml-IN",
               "gu": "gu-IN", "pa": "pa-IN", "or": "od-IN", "as": "bn-IN", "ur": "hi-IN"}
EDGE_VOICE = {"hi": "hi-IN-SwaraNeural", "mr": "mr-IN-AarohiNeural", "en": "en-IN-NeerjaExpressiveNeural", "bn": "bn-IN-TanishaaNeural",
              "ta": "ta-IN-PallaviNeural", "te": "te-IN-ShrutiNeural", "kn": "kn-IN-SapnaNeural", "ml": "ml-IN-SobhanaNeural",
              "gu": "gu-IN-DhwaniNeural", "ur": "ur-IN-GulNeural", "as": "bn-IN-TanishaaNeural", "pa": "hi-IN-SwaraNeural", "or": "hi-IN-SwaraNeural"}
GTTS_LANG = {"hi": "hi", "mr": "mr", "en": "en", "bn": "bn", "ta": "ta", "te": "te", "kn": "kn", "ml": "ml", "gu": "gu", "pa": "pa",
             "ur": "ur", "as": "bn", "or": "hi"}


def _sarvam_key() -> str:
    return (os.environ.get("TTS_API_KEY") or os.environ.get("SARVAM_API_KEY") or "").strip()


def premium_status() -> str:
    return "on" if _sarvam_key() else "key not set"


def engine_name() -> str:
    if _sarvam_key():
        return "sarvam"
    try:
        import edge_tts  # noqa: F401
        return "neural"
    except ImportError:
        return "gtts"


def _sarvam(text: str, lang: str) -> bytes | None:
    k = _sarvam_key()
    if not k or lang not in SARVAM_LANG:
        return None
    try:
        r = httpx.post("https://api.sarvam.ai/text-to-speech", headers={"api-subscription-key": k},
                       json={"text": text[:900], "target_language_code": SARVAM_LANG[lang],
                             "speaker": os.environ.get("TTS_VOICE", "priya"), "model": os.environ.get("TTS_MODEL", "bulbul:v3"),
                             "pace": float(os.environ.get("TTS_PACE", "1.05"))}, timeout=20)
        if r.status_code == 200:
            audio = (r.json().get("audios") or [None])[0]
            return base64.b64decode(audio) if audio else None
    except Exception:
        return None
    return None


def _edge(text: str, lang: str) -> bytes | None:
    voice = EDGE_VOICE.get(lang)
    if not voice:
        return None
    try:
        import edge_tts
    except ImportError:
        return None

    async def run() -> bytes:
        buf = bytearray()
        async for chunk in edge_tts.Communicate(text[:900], voice, rate="+4%").stream():
            if chunk.get("type") == "audio":
                buf.extend(chunk["data"])
        return bytes(buf)

    try:
        try:
            loop = asyncio.get_running_loop()
        except RuntimeError:
            loop = None
        if loop and loop.is_running():  # called from inside an event loop: run in a fresh one on a worker thread
            import concurrent.futures
            with concurrent.futures.ThreadPoolExecutor(1) as ex:
                data = ex.submit(lambda: asyncio.run(run())).result(timeout=20)
        else:
            data = asyncio.run(run())
        return data or None
    except Exception:
        return None


def _gtts(text: str, lang: str) -> bytes | None:
    try:
        from gtts import gTTS
        buf = io.BytesIO()
        gTTS(text=text[:500], lang=GTTS_LANG.get(lang, "hi"), tld="co.in" if lang == "en" else "com").write_to_fp(buf)
        return buf.getvalue()
    except Exception:
        return None


def mime(audio: bytes) -> str:
    return "audio/wav" if audio[:4] == b"RIFF" else "audio/mpeg"


def speak(text: str, lang: str) -> tuple[bytes | None, str]:
    """Return (audio bytes, engine) — engine is 'sarvam', 'neural', 'gtts', 'cache' or 'none'."""
    text = (text or "").strip()
    if not text:
        return None, "none"
    h = hashlib.sha1(f"v3|{lang}|{engine_name()}|{text}".encode()).hexdigest()
    CACHE.mkdir(parents=True, exist_ok=True)
    f = CACHE / f"{h}.audio"
    if f.exists():
        return f.read_bytes(), "cache"
    for engine, fn in (("sarvam", _sarvam), ("neural", _edge), ("gtts", _gtts)):
        audio = fn(text, lang)
        if audio:
            f.write_bytes(audio)
            return audio, engine
    return None, "none"
