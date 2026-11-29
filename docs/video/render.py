"""Render docs/video/film.html to MP4 (1080x1920, 30 fps), optionally with narration.

  python docs/video/render.py                      # silent film, default timings
  python docs/video/render.py --audio docs/video/audio   # times each scene to s01..s12 audio and mixes it in
  python docs/video/render.py --stills 5,30,80     # just a few PNG frames for review

Needs: pip install playwright imageio-ffmpeg  (uses the installed Google Chrome).
"""
import argparse, json, subprocess, sys, re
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


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--audio", type=Path)
    ap.add_argument("--music", type=Path, help="optional background music, mixed quietly")
    ap.add_argument("--stills")
    ap.add_argument("--links", default="")
    ap.add_argument("--out", type=Path, default=HERE / "out" / "speakbook-demo.mp4")
    a = ap.parse_args()

    durs, clips = DEFAULT[:], []
    if a.audio:
        clips = scene_audio(a.audio)
        # each scene = its narration + breathing room (fade in / out of the scene)
        durs = [round(clip_len(c) + (1.6 if i in (5, 6, 7, 8) else 1.0), 2) for i, c in enumerate(clips)]
    total = sum(durs)
    print("scene lengths:", durs, "total", round(total, 1), "s")
    if total > 179:
        print("WARNING: longer than 3:00 — trim the narration")

    url = (HERE / "film.html").as_uri() + "?render=1&dur=" + ",".join(map(str, durs))
    if a.links:
        url += "&links=" + a.links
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
        n = int(total * FPS)
        enc = subprocess.Popen([FF, "-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", str(FPS), "-c:v", "mjpeg", "-i", "-",
                                "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p", str(silent)], stdin=subprocess.PIPE)
        for f in range(n):
            page.evaluate(f"seek({f / FPS})")
            enc.stdin.write(page.screenshot(type="jpeg", quality=92))
            if f % (FPS * 10) == 0:
                print(f"frame {f}/{n}", flush=True)
        enc.stdin.close(); enc.wait()
        b.close()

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
