#!/bin/bash
# concat rendered chunks + voice-over -> final mp4 (<15 MB) + contact sheet
set -e
cd "$(dirname "$0")"
OUT=../pool-scout-demo-v2.mp4
ls tmp/chunk_*.mkv | sort | sed "s#^#file '$PWD/#; s#\$#'#" > tmp/concat.txt
python3 - <<'PY'
import json, importlib.util, sys
sys.argv = ['x', 'info']
spec = importlib.util.spec_from_file_location('r', 'render.py'); r = importlib.util.module_from_spec(spec); spec.loader.exec_module(r)
ins, filt = [], []
for i, s in enumerate(r.scenes):
    ms = int((s['start'] + s['lead']) * 1000)
    ins += ['-i', f"tmp/vo_{s['id']}.mp3"]; filt.append(f"[{i}:a]aresample=48000,adelay={ms}|{ms}[a{i}]")
n = len(r.scenes)
filt.append(''.join(f'[a{i}]' for i in range(n)) + f"amix=inputs={n}:normalize=0,loudnorm=I=-16:TP=-1.5:LRA=11,apad,atrim=0:{r.TOTAL:.3f}[aout]")
json.dump({'ins': ins, 'filt': ';'.join(filt), 'total': r.TOTAL}, open('tmp/audio.json', 'w'))
PY
ARGS=$(python3 -c "import json;d=json.load(open('tmp/audio.json'));print(' '.join(d['ins']))")
FILT=$(python3 -c "import json;print(json.load(open('tmp/audio.json'))['filt'])")
ffmpeg -y -v error $ARGS -filter_complex "$FILT" -map "[aout]" -c:a pcm_s16le tmp/vo_full.wav
ffmpeg -y -v error -f concat -safe 0 -i tmp/concat.txt -i tmp/vo_full.wav -map 0:v -map 1:a \
  -c:v libx264 -preset slow -profile:v high -pix_fmt yuv420p -crf 21 -maxrate 720k -bufsize 1500k -g 60 \
  -c:a aac -b:a 96k -ar 48000 -movflags +faststart -shortest "$OUT"
ffprobe -v error -show_entries format=duration,size:stream=codec_name,width,height,r_frame_rate -of compact "$OUT"
PY2=$(cat <<'PY'
import subprocess, json
from PIL import Image, ImageDraw
import importlib.util, sys
sys.argv = ['x', 'info']
spec = importlib.util.spec_from_file_location('r', 'render.py'); r = importlib.util.module_from_spec(spec); spec.loader.exec_module(r)
ts = [min(r.TOTAL - 0.5, s['start'] + s['T'] * 0.55) for s in r.scenes][:12]
ims = []
for t in ts:
    subprocess.run(['ffmpeg', '-y', '-v', 'error', '-ss', '%.2f' % t, '-i', '../pool-scout-demo-v2.mp4', '-frames:v', '1', 'tmp/cs_%.1f.png' % t], check=True)
    im = Image.open('tmp/cs_%.1f.png' % t).resize((640, 360), Image.LANCZOS); ImageDraw.Draw(im).text((8, 6), '%.1fs' % t, fill=(255, 255, 0)); ims.append(im)
cols = 3; rows = (len(ims) + cols - 1) // cols
g = Image.new('RGB', (cols * 650 + 10, rows * 370 + 10), (12, 15, 22))
for i, im in enumerate(ims): g.paste(im, (10 + (i % cols) * 650, 10 + (i // cols) * 370))
g.save('../pool-scout-demo-v2-contact.png')
PY
)
python3 -c "$PY2"
ls -la "$OUT" ../pool-scout-demo-v2-contact.png
