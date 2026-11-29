"""Render docs/video/film.html to MP4 (1080x1920, 30 fps), optionally with narration.

  python docs/video/render.py                      # silent film, default timings
  python docs/video/render.py --audio docs/video/audio   # times each scene to s01..s12 audio and mixes it in
  python docs/video/render.py --stills 5,30,80     # just a few PNG frames for review

Needs: pip install playwright imageio-ffmpeg  (uses the installed Google Chrome).
"""
import argparse, json, subprocess, sys, re
from urllib.parse import quote
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import imageio_ffmpeg
from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
FF = imageio_ffmpeg.get_ffmpeg_exe()
FPS = 30
DEFAULT = [10, 16, 18, 12, 9, 18, 20, 20, 12, 18, 14, 9]


def clip_len(p: Path) -> float:
    out = subprocess.run([FF, "-i", str(p)], capture_output=True, text=True).stderr
    h, m, s = re.search(r"Duration: (\d+):(\d+):([\d.]+)", out).groups()
    return int(h) * 3600 + int(m) * 60 + float(s)


def scene_audio(folder: Path):
    files = []
    for i in range(1, 13):
        f = next((x for x in sorted(folder.glob(f"s{i:02d}.*"))), None)
        if not f:
            sys.exit(f"missing narration clip s{i:02d}.* in {folder}")
        files.append(f)
    return files


CHROME_ARGS = ["--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows"]


def grab(page, t: float, tries: int = 4) -> bytes:
    for k in range(tries):
        try:
            page.evaluate(f"seek({t})")
            return page.screenshot(type="jpeg", quality=92, timeout=120000)
        except Exception as e:  # a busy machine can stall one screenshot; just retry it
            print(f"retry frame t={t:.2f}: {str(e)[:80]}", flush=True)
    raise RuntimeError(f"frame at t={t} failed {tries} times")


def render_chunk(url: str, f0: int, f1: int, out: str) -> str:
    with sync_playwright() as p:
        b = p.chromium.launch(channel="chrome", args=CHROME_ARGS)
        page = b.new_page(viewport={"width": 1080, "height": 1920}, device_scale_factor=1)
        page.set_default_timeout(120000)
        page.goto(url, wait_until="networkidle")
        page.evaluate("window.ready")
        enc = subprocess.Popen([FF, "-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", str(FPS), "-c:v", "mjpeg", "-i", "-",
                                "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p", "-r", str(FPS), out],
                               stdin=subprocess.PIPE)
        for f in range(f0, f1):
            enc.stdin.write(grab(page, f / FPS))
            if (f - f0) % (FPS * 15) == 0:
                print(f"[{f0}-{f1}] frame {f}", flush=True)
        enc.stdin.close(); enc.wait()
        b.close()
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--audio", type=Path)
    ap.add_argument("--music", type=Path, help="optional background music, mixed quietly")
    ap.add_argument("--stills")
    ap.add_argument("--links", default="")
    ap.add_argument("--workers", type=int, default=5)
    ap.add_argument("--out", type=Path, default=HERE / "out" / "speakbook-demo.mp4")
    a = ap.parse_args()

    durs, clips, cues = DEFAULT[:], [], {}
    if a.audio:
        clips = scene_audio(a.audio)
        # each scene = its narration + breathing room (fade in / out of the scene)
        durs = [round(clip_len(c) + (1.6 if i in (5, 6, 7, 8) else 1.0), 2) for i, c in enumerate(clips)]
        cf = a.audio / "cues.json"
        cues = {k: round(v["t"] + 0.5, 2) for k, v in json.loads(cf.read_text()).items()} if cf.exists() else {}
    total = sum(durs)
    print("scene lengths:", durs, "total", round(total, 1), "s")
    if total > 179:
        print("WARNING: longer than 3:00 — trim the narration")

    url = (HERE / "film.html").as_uri() + "?render=1&dur=" + ",".join(map(str, durs))
    if a.links:
        url += "&links=" + quote(a.links)
    if cues:
        url += "&cues=" + quote(json.dumps(cues))
    a.out.parent.mkdir(parents=True, exist_ok=True)
    silent = a.out.with_name(a.out.stem + "_silent.mp4")

    with sync_playwright() as p:
        b = p.chromium.launch(channel="chrome")
        page = b.new_page(viewport={"width": 1080, "height": 1920}, device_scale_factor=1)
        page.goto(url, wait_until="networkidle")
        page.evaluate("window.ready")
        if a.stills:
            for t in a.stills.split(","):
                page.evaluate(f"seek({float(t)})")
                page.screenshot(path=str(a.out.parent / f"still_{float(t):06.1f}.png"))
                print("still", t)
            b.close(); return
        b.close()

    # frames are independent (seek is deterministic), so render chunks in parallel Chrome instances and join them
    n = int(total * FPS)
    W = max(1, a.workers)
    bounds = [(n * k // W, n * (k + 1) // W) for k in range(W)]
    parts = [silent.with_name(f"part{k:02d}.mp4") for k in range(W)]
    with ProcessPoolExecutor(W) as ex:
        list(ex.map(render_chunk, [url] * W, [b0 for b0, _ in bounds], [b1 for _, b1 in bounds], map(str, parts)))
    lst = silent.with_name("parts.txt")
    lst.write_text("".join(f"file '{p.name}'\n" for p in parts))
    subprocess.run([FF, "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", str(lst), "-c", "copy", str(silent)], check=True)
    for p_ in parts:
        p_.unlink()
    lst.unlink()

    if not clips:
        silent.replace(a.out); print("wrote", a.out); return

    # narration: each clip starts 0.5 s into its scene
    starts = [sum(durs[:i]) + 0.5 for i in range(len(durs))]
    inputs, filters = ["-i", str(silent)], []
    for i, (c, s) in enumerate(zip(clips, starts)):
        inputs += ["-i", str(c)]
        filters.append(f"[{i + 1}:a]aresample=48000,adelay={int(s * 1000)}|{int(s * 1000)}[n{i}]")
    mix = "".join(f"[n{i}]" for i in range(len(clips)))
    filters.append(f"{mix}amix=inputs={len(clips)}:normalize=0[voice]")
    last = "voice"
    if a.music:
        inputs += ["-stream_loop", "-1", "-i", str(a.music)]
        k = len(clips) + 1
        filters.append(f"[{k}:a]volume=0.12,afade=t=out:st={total - 3}:d=3[bg]")
        filters.append("[voice][bg]amix=inputs=2:normalize=0:duration=first[mx]")
        last = "mx"
    filters.append(f"[{last}]loudnorm=I=-16:TP=-1.5,apad[aout]")
    cmd = [FF, "-y", "-loglevel", "error", *inputs, "-filter_complex", ";".join(filters), "-map", "0:v", "-map", "[aout]",
           "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-shortest", str(a.out)]
    subprocess.run(cmd, check=True)
    print("wrote", a.out)


if __name__ == "__main__":
    main()
