import os
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "backend"))
os.environ.setdefault("DB_PATH", str(Path(tempfile.mkdtemp()) / "test.db"))
os.environ["SPEAKBOOK_NO_DOTENV"] = "1"  # tests run with no keys, like the judges
for _k in ("GEMINI_API_KEY", "TTS_API_KEY", "SARVAM_API_KEY"):
    os.environ.pop(_k, None)
