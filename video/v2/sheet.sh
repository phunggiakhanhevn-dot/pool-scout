#!/bin/bash
# usage: sheet.sh out.png t1 t2 ... -> montage of stills (3 per row)
cd "$(dirname "$0")"; OUT=$1; shift
python3 render.py still "$@" >/dev/null
python3 - "$OUT" "$@" <<'PY'
import sys
from PIL import Image, ImageDraw
out=sys.argv[1]; ts=[float(x) for x in sys.argv[2:]]
cols=3; w,h=960,540; rows=(len(ts)+cols-1)//cols
g=Image.new('RGB',(cols*w+(cols+1)*8,rows*h+(rows+1)*8),(30,30,30))
for i,t in enumerate(ts):
    im=Image.open('tmp/still_%05.1f.png'%t).resize((w,h),Image.LANCZOS); d=ImageDraw.Draw(im); d.text((10,8),'%.1fs'%t,fill=(255,255,0))
    g.paste(im,(8+(i%cols)*(w+8),8+(i//cols)*(h+8)))
g.save(out)
PY
