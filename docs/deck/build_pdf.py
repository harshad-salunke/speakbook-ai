"""Print docs/deck/deck.html to docs/pitch-deck.pdf (text stays selectable). Needs: pip install playwright + Google Chrome."""
from pathlib import Path
from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
OUT = HERE.parent / "pitch-deck.pdf"

with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome")
    page = b.new_page(viewport={"width": 1920, "height": 1080})
    page.goto((HERE / "deck.html").as_uri(), wait_until="networkidle")
    page.evaluate("document.fonts.ready")
    page.pdf(path=str(OUT), width="1920px", height="1080px", print_background=True, prefer_css_page_size=True)
    b.close()
print("wrote", OUT)
