# Submission guide — Build for Bharat Round 2 (deadline 30 Nov 2026, 11:59 pm IST)

Tick each box in order. You submit **once**, so do the final step only when every box above it is ticked.

## Step 1 — Public GitHub repo (≈10 min)
The local git repo is ready, with one commit. `.env`, `data/` and video renders are git-ignored, so your keys are not in it.

1. Go to https://github.com/new → name `speakbook-ai` → **Public** → do **not** add a README/.gitignore/licence → Create.
2. In VS Code terminal, in the project folder:
   ```bash
   git remote add origin https://github.com/<your-username>/speakbook-ai.git
   git push -u origin main
   ```
   A browser window opens to sign in to GitHub the first time (Git Credential Manager).
3. Open the repo page and check: `docker-compose.yml`, `.env.example`, `README.md` are visible, and **`.env` is NOT there**.

- [ ] Repo is public and `.env` is not in it

## Step 2 — Live link on Render (≈15 min, free)
1. https://render.com → sign up with GitHub.
2. **New → Blueprint** → pick `speakbook-ai` → Render reads `render.yaml` (Docker, free plan, health check `/api/health`).
3. It asks for the two secret values. Paste them from your local `.env`:
   - `GEMINI_API_KEY` — your Gemini key
   - `TTS_API_KEY` — your Sarvam key
4. **Apply** → wait for "Live" (first build ≈ 5–8 min) → copy the URL, e.g. `https://speakbook-ai.onrender.com`.
5. Test on your **phone in Chrome**: open the link → allow the microphone → onboarding → speak one entry.

Notes: the free plan sleeps after 15 min idle, so the first open takes ≈ 50 s. Open the link once just before you submit.
Free-plan data resets on redeploy; that is fine for a demo.
This Render build is also the Docker test, since Docker is not installed on this laptop. If Render goes "Live", `docker compose up` will work for the judges too.

- [ ] Live link works on a phone

## Step 3 — Pitch deck PDF
`docs/pitch-deck.pdf` is being rebuilt with researched India data. It has the 4 required sections as **text**:
problem & solution · who & how many · dependencies + what if they get costly or stop · launch plan.

- [ ] Deck reviewed

## Step 4 — Demo video (≤ 3:00)
1. Record the narration from `docs/video-narration.md` (one file per scene, `s01`–`s12`). Sarvam, ElevenLabs or your own voice all work.
2. Put the files in `docs/video/audio/` and tell Claude. Claude then times the animated phone-format film to your audio,
   mixes in light music and exports `docs/video/out/speakbook-demo.mp4`.
3. Upload to YouTube → **Unlisted** (or Public) → title: *SpeakBook AI — Speak your work, get your own app | Build for Bharat*.
   Shorts accepts vertical videos up to 3 min; if YouTube makes it a Short, the link still works.
4. Open the link in an incognito window to check that it plays.

- [ ] YouTube link plays when you are logged out, and the video is ≤ 3:00

## Step 5 — Final check, then push
```bash
git add -A && git commit -m "Final: deck, video assets, docs" && git push
```
- [ ] README top has the live link + YouTube link (Claude will add them once you have them)

## Step 6 — Submit (once)
Go to https://hackos.scaler.com/wispr/ → Round 2 submission. Fill in:

| Field | Value |
|---|---|
| Project name | SpeakBook AI |
| Theme | Livelihoods & small business |
| One-liner | Speak your work. Get your own app. A voice-first notebook for India's small businesses in 13 languages. |
| GitHub repo | `https://github.com/<you>/speakbook-ai` |
| Demo video | YouTube link |
| Pitch deck | upload `docs/pitch-deck.pdf` |
| Live link | Render URL |

Before you click Submit, read every field once more, because you can submit only once.
