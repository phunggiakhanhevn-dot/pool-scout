# Pool Scout demo video (v2)

Built from real screenshots of the live app, so every figure on screen is a figure the app showed, and every number in the narration is read from `cap/data.json` (the live API at capture time).

1. `node capture.cjs` then `node capture2.cjs`: Playwright + system Chrome, 1280x720 at 3x, saves `cap/*.png`, `cap/meta.json` (element boxes) and `cap/data.json` (live numbers).
2. `python3 gen_vo.py` writes `vo.json` from `cap/data.json` (asserts that every cited figure exists in the data), then `python3 tts2.py` makes the voice-over (edge-tts, en-US-AndrewNeural) and timings.
3. `python3 render.py info|still <t>...` previews; `./render_all.sh` renders 6 parallel chunks (run it with `nohup setsid`).
4. `./final.sh` joins the chunks, adds the voice-over, caps the file under 15 MB and writes a contact sheet.

Scratch files live in `tmp/` (gitignored). No keys are used: the capture only reads the public site and API.
