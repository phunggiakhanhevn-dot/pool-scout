# Pool Scout demo v2 renderer (same engine as the VND Wallet Lens v2 video): crisp 3x screenshots of the live app -> 1080p30 with camera moves,
# spotlights, captions and designed title/outro cards. Every number on screen comes from the captures.
import json, math, os, re, subprocess, sys
from functools import lru_cache
from PIL import Image, ImageDraw, ImageFont, ImageFilter, ImageChops
Image.MAX_IMAGE_PIXELS = None
W, H, FPS = 1920, 1080, 30
D = os.path.dirname(os.path.abspath(__file__)); CAP = D + '/cap/'
meta = json.load(open(CAP + 'meta.json')); DATA = json.load(open(CAP + 'data.json'))
VO = {s['id']: s for s in json.load(open(D + '/tmp/vo_timed.json'))}
FONT = '/usr/share/fonts/truetype/sand-box/google/Inter/Inter-VariableFont_opsz,wght.ttf'
MONO = '/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf'
GREEN = (94, 234, 212); VIOLET = (96, 140, 250); BG = (8, 12, 20)

@lru_cache(None)
def font(sz, wght=600):
    f = ImageFont.truetype(FONT, sz); f.set_variation_by_axes([max(14, min(32, sz)), wght]); return f

# ---------------------------------------------------------------- stage: background + browser window
WIN = (160, 64, 1760, 1016); BAR = 46
CR = (WIN[0], WIN[1] + BAR, WIN[2], WIN[3])      # content rect (1600 x 906) -> css 1280 x 724.8
K = (CR[2] - CR[0]) / 1280.0                     # stage px per css px = 1.25
VIEW_H = (CR[3] - CR[1]) / K                     # css px visible in the window

def make_bg(scale=2):
    w, h = W * scale, H * scale
    im = Image.new('RGB', (w, h), BG)
    glow = Image.new('RGB', (w // 8, h // 8), (0, 0, 0)); g = ImageDraw.Draw(glow)
    g.ellipse((-40, -60, 110, 70), fill=(8, 78, 80)); g.ellipse((150, 70, 300, 200), fill=(28, 36, 105))
    glow = glow.filter(ImageFilter.GaussianBlur(30)).resize((w, h), Image.BICUBIC)
    im = ImageChops.add(im, glow)
    return im

def rr(d, box, r, **kw): d.rounded_rectangle(box, r, **kw)

def make_base():
    s = 2; im = make_bg(s)
    sh = Image.new('L', im.size, 0); ImageDraw.Draw(sh).rounded_rectangle([c * s for c in (WIN[0], WIN[1] + 18, WIN[2], WIN[3] + 26)], 22 * s, fill=200)
    sh = sh.filter(ImageFilter.GaussianBlur(28 * s))
    im.paste((0, 0, 0), (0, 0), sh)
    d = ImageDraw.Draw(im)
    rr(d, [c * s for c in WIN], 18 * s, fill=(11, 15, 23), outline=(44, 54, 76), width=2 * s)
    # title bar
    rr(d, [WIN[0] * s, WIN[1] * s, WIN[2] * s, (WIN[1] + BAR) * s], 18 * s, fill=(17, 22, 34))
    d.rectangle([WIN[0] * s + 2, (WIN[1] + BAR - 16) * s, WIN[2] * s - 2, (WIN[1] + BAR) * s], fill=(17, 22, 34))
    d.line([WIN[0] * s, (WIN[1] + BAR) * s, WIN[2] * s, (WIN[1] + BAR) * s], fill=(36, 44, 62), width=2)
    for i, c in enumerate([(255, 95, 87), (254, 188, 46), (40, 200, 64)]):
        cx, cy = WIN[0] + 28 + i * 22, WIN[1] + BAR / 2
        d.ellipse([(cx - 6.5) * s, (cy - 6.5) * s, (cx + 6.5) * s, (cy + 6.5) * s], fill=c)
    url = 'pool-scout.surge.sh'; f = font(17 * s, 500)
    tw = d.textlength(url, font=f); pw = tw + 70 * s; cx = (WIN[0] + WIN[2]) / 2 * s; cy = (WIN[1] + BAR / 2) * s
    rr(d, [cx - pw / 2, cy - 15 * s, cx + pw / 2, cy + 15 * s], 15 * s, fill=(10, 14, 22), outline=(40, 50, 70), width=s)
    lx = cx - pw / 2 + 22 * s  # lock icon
    d.rounded_rectangle([lx - 6 * s, cy - 2 * s, lx + 6 * s, cy + 8 * s], 2 * s, fill=(140, 150, 170))
    d.arc([lx - 4.5 * s, cy - 9 * s, lx + 4.5 * s, cy + 2 * s], 180, 360, fill=(140, 150, 170), width=2 * s)
    d.text((lx + 16 * s, cy), url, font=f, fill=(200, 208, 222), anchor='lm')
    return im

BASE = None; BGIMG = None
def base():
    global BASE
    if BASE is None:
        p = D + '/tmp/base2x.png'
        if os.path.exists(p): BASE = Image.open(p).convert('RGB')
        else: BASE = make_base(); BASE.save(p)
    return BASE
def bgimg():
    global BGIMG
    if BGIMG is None: BGIMG = make_bg(1)
    return BGIMG

# ---------------------------------------------------------------- page images (lazy, cropped)
_pages = {}
def page(name):
    if name not in _pages:
        if len(_pages) > 3: _pages.clear()
        im = Image.open(CAP + name + '.png').convert('RGB')
        _pages[name] = im
    return _pages[name]
def pinfo(name):
    m = meta.get(name, {}); oy = m.get('oy', 0)
    im = page(name); return oy, im.height / 3.0
def B(pg, key, pad=0):
    b = meta[pg]['boxes'][key]
    if b is None: raise KeyError(pg + ':' + key)
    return (b['x'] - pad, b['y'] - pad, b['w'] + 2 * pad, b['h'] + 2 * pad)
def union(*bs):
    x0 = min(b[0] for b in bs); y0 = min(b[1] for b in bs); x1 = max(b[0] + b[2] for b in bs); y1 = max(b[1] + b[3] for b in bs)
    return (x0, y0, x1 - x0, y1 - y0)

# ---------------------------------------------------------------- easing / camera
def ease(u): u = max(0.0, min(1.0, u)); return u * u * (3 - 2 * u) if u < 1 else 1.0
def ease2(u): u = max(0.0, min(1.0, u)); return 4 * u ** 3 if u < .5 else 1 - (-2 * u + 2) ** 3 / 2
def lerp(a, b, u): return a + (b - a) * u

def cam_from(pg, box, zoom):
    """box in css page coords -> (scrollY, focus stage point, zoom)"""
    oy, ph = pinfo(pg)
    x, y, w, h = box
    if zoom == 'fit':
        zoom = min(W * 0.84 / (w * K), H * 0.66 / (h * K)); zoom = max(1.0, min(2.35, zoom))
    top = max(oy, min(oy + ph - VIEW_H, y + h / 2 - VIEW_H / 2))
    fx = CR[0] + (x + w / 2) * K; fy = CR[1] + (y + h / 2 - top) * K
    return [top, fx, fy, zoom]

def cam_at(keys, t):
    """keys: list of (time, pg, box, zoom); returns (pg, scrollY, Cx, Cy, z) eased between keys"""
    pts = [(k[0], cam_from(k[1], k[2], k[3]) if k[2] is not None else [pinfo(k[1])[0], 960, (CR[1] + CR[3]) / 2, 1.0]) for k in keys]
    if t <= pts[0][0]: c = pts[0][1]
    elif t >= pts[-1][0]: c = pts[-1][1]
    else:
        for i in range(len(pts) - 1):
            if pts[i][0] <= t <= pts[i + 1][0]:
                u = ease2((t - pts[i][0]) / max(1e-6, pts[i + 1][0] - pts[i][0])); a, b = pts[i][1], pts[i + 1][1]
                c = [lerp(a[j], b[j], u) for j in range(4)]; break
    top, fx, fy, z = c
    m = min(1.0, max(0.0, (z - 1.0) / 0.5))
    cx = lerp(960, fx, m); cy = lerp(540, fy, m)
    cx = max(960 / z, min(W - 960 / z, cx)); cy = max(540 / z, min(H - 540 / z, cy))
    return top, cx, cy, z

def to_out(x, y, top, cx, cy, z):
    sx = CR[0] + x * K; sy = CR[1] + (y - top) * K
    return (sx - cx) * z + W / 2, (sy - cy) * z + H / 2

def render_window(pg, top, cx, cy, z, alpha_pages=None):
    vx0, vy0 = cx - W / 2 / z, cy - H / 2 / z; vx1, vy1 = cx + W / 2 / z, cy + H / 2 / z
    frame = base().resize((W, H), Image.BICUBIC, box=(vx0 * 2, vy0 * 2, vx1 * 2, vy1 * 2))
    paste_content(frame, pg, top, cx, cy, z)
    if alpha_pages:
        for (pg2, a) in alpha_pages:
            if a <= 0: continue
            f2 = frame.copy(); paste_content(f2, pg2, top, cx, cy, z); frame = Image.blend(frame, f2, a)
    return frame

def paste_content(frame, pg, top, cx, cy, z):
    oy, ph = pinfo(pg); im = page(pg)
    # content rect in output coords
    ox0, oy0 = to_out(0, top, top, cx, cy, z); ox1, oy1 = to_out(1280, top + VIEW_H, top, cx, cy, z)
    ix0, iy0, ix1, iy1 = max(0, ox0), max(0, oy0), min(W, ox1), min(H, oy1)
    if ix1 <= ix0 or iy1 <= iy0: return
    a = K * z
    # only the rows this image actually has (clipped captures start at oy)
    iy0 = max(iy0, oy0 + (oy - top) * a); iy1 = min(iy1, oy0 + (oy + ph - top) * a)
    if iy1 - iy0 < 1: return
    sx0 = (ix0 - ox0) / a; sy0 = top + (iy0 - oy0) / a; sx1 = (ix1 - ox0) / a; sy1 = top + (iy1 - oy0) / a
    ix0r, iy0r, ix1r, iy1r = int(round(ix0)), int(round(iy0)), int(round(ix1)), int(round(iy1))
    if iy1r <= iy0r or ix1r <= ix0r: return
    box = (sx0 * 3, max(0, (sy0 - oy) * 3), sx1 * 3, min(im.height, (sy1 - oy) * 3))
    crop = im.resize((ix1r - ix0r, iy1r - iy0r), Image.LANCZOS if a * 1 < 3 else Image.BICUBIC, box=box)
    r = 18 * z
    mask = Image.new('L', crop.size, 255); md = ImageDraw.Draw(mask)
    # round the bottom corners of the window content
    bx0, by1 = ox0 - ix0r, oy1 - iy0r; bx1 = ox1 - ix0r
    if by1 <= crop.size[1] + r:
        mm = Image.new('L', crop.size, 0); ImageDraw.Draw(mm).rounded_rectangle([bx0, -1000, bx1 - 1, by1 - 1], r, fill=255); mask = mm
    frame.paste(crop, (ix0r, iy0r), mask)

# ---------------------------------------------------------------- overlays
def spotlight(frame, rects, alpha):
    """rects: output-space boxes to keep bright; alpha 0..1"""
    if alpha <= 0.01 or not rects: return frame
    ov = Image.new('RGBA', (W, H), (3, 6, 12, int(150 * alpha)))
    m = Image.new('L', (W, H), 255); md = ImageDraw.Draw(m)
    for (x0, y0, x1, y1) in rects: md.rounded_rectangle([x0, y0, x1, y1], 14, fill=0)
    ov.putalpha(ImageChops.multiply(ov.getchannel('A'), m))
    frame = Image.alpha_composite(frame.convert('RGBA'), ov)
    d = ImageDraw.Draw(frame)
    for (x0, y0, x1, y1) in rects:
        for wdt, al in ((9, 40), (6, 70), (3, 255)):
            d.rounded_rectangle([x0 - wdt / 2 + 1.5, y0 - wdt / 2 + 1.5, x1 + wdt / 2 - 1.5, y1 + wdt / 2 - 1.5], 14 + wdt / 2, outline=GREEN + (int(al * alpha),), width=int(wdt) if wdt == 3 else 3)
    return frame.convert('RGB')

def box_out(pg, key, top, cx, cy, z, pad=8):
    x, y, w, h = B(pg, key) if isinstance(key, str) else key
    x0, y0 = to_out(x, y, top, cx, cy, z); x1, y1 = to_out(x + w, y + h, top, cx, cy, z)
    return (x0 - pad, y0 - pad, x1 + pad, y1 + pad)

@lru_cache(None)
def text_pill(text, size=38, wght=560, maxw=1560):
    f = font(size, wght); d = ImageDraw.Draw(Image.new('RGB', (10, 10)))
    words = text.split(); lines = []; cur = ''
    for w_ in words:
        tryl = (cur + ' ' + w_).strip()
        if d.textlength(tryl, font=f) > maxw and cur: lines.append(cur); cur = w_
        else: cur = tryl
    if cur: lines.append(cur)
    lh = int(size * 1.32); tw = int(max(d.textlength(l, font=f) for l in lines)); padx, pady = 30, 16
    im = Image.new('RGBA', (tw + 2 * padx, lh * len(lines) + 2 * pady), (0, 0, 0, 0)); dd = ImageDraw.Draw(im)
    dd.rounded_rectangle([0, 0, im.width - 1, im.height - 1], 18, fill=(6, 9, 16, 218), outline=(255, 255, 255, 26), width=1)
    for i, l in enumerate(lines):
        dd.text((im.width / 2, pady + lh * i + lh / 2), l, font=f, fill=(245, 248, 252), anchor='mm')
    return im

@lru_cache(None)
def chip_img(num, label):
    f = font(30, 650); fn = font(24, 800); d = ImageDraw.Draw(Image.new('RGB', (10, 10)))
    tw = d.textlength(label, font=f); h = 58; nb = 40 if num else 0
    im = Image.new('RGBA', (int(tw + 52 + (nb + 14 if num else 0)), h), (0, 0, 0, 0)); dd = ImageDraw.Draw(im)
    dd.rounded_rectangle([0, 0, im.width - 1, h - 1], 29, fill=(6, 9, 16, 225), outline=GREEN + (90,), width=2)
    x = 22
    if num:
        dd.ellipse([12, 9, 12 + nb, 9 + nb], fill=GREEN); dd.text((12 + nb / 2, 9 + nb / 2), str(num), font=fn, fill=(4, 17, 11), anchor='mm'); x = 12 + nb + 14
    dd.text((x, h / 2), label, font=f, fill=(255, 255, 255), anchor='lm')
    return im

def put(frame, img, x, y, alpha=1.0):
    if alpha <= 0.01: return frame
    if alpha < 1:
        img = img.copy(); img.putalpha(img.getchannel('A').point(lambda v: int(v * alpha)))
    fr = frame.convert('RGBA'); fr.alpha_composite(img, (int(x), int(y))); return fr.convert('RGB')


CAPFIXES = [tuple(x) for x in json.load(open(D + '/tmp/capfix.json'))]
def capfix(s):
    for a, b in CAPFIXES: s = re.sub(r'\b' + re.escape(a) + r'\b', b, s, flags=re.I)
    return s

def cue_chunks(cues, maxc=64):
    out = []
    for a, b, text in cues:
        text = capfix(text); words = text.split(); parts = []; cur = []
        for w_ in words:
            cur.append(w_)
            if len(' '.join(cur)) > maxc or (w_.endswith((',', ':')) and len(' '.join(cur)) > 34): parts.append(' '.join(cur)); cur = []
        if cur:
            if parts and len(' '.join(cur)) < 14: parts[-1] += ' ' + ' '.join(cur)
            else: parts.append(' '.join(cur))
        tot = sum(len(p) for p in parts); t = a
        for p in parts:
            dd = (b - a) * len(p) / tot; out.append((t, t + dd, p)); t += dd
    return out


# ---------------------------------------------------------------- cards
def logo(size):
    S4 = size * 4; im = Image.new('RGBA', (S4, S4), (0, 0, 0, 0)); d = ImageDraw.Draw(im); s = S4 / 32.0
    teal = (94, 234, 212, 255)
    d.ellipse([3 * s, 3 * s, 29 * s, 29 * s], outline=teal, width=int(2 * s))
    d.ellipse([9 * s, 9 * s, 23 * s, 23 * s], outline=(94, 234, 212, 150), width=int(1.5 * s))
    d.line([(16 * s, 16 * s), (26 * s, 9 * s)], fill=teal, width=int(2.2 * s))
    d.ellipse([14 * s, 14 * s, 18 * s, 18 * s], fill=teal)
    return im.resize((size, size), Image.LANCZOS)

def _timg(text, size, wght, fill=(255, 255, 255)):
    f = font(size, wght); d0 = ImageDraw.Draw(Image.new('RGB', (1, 1))); bb = d0.textbbox((0, 0), text, font=f, anchor='lt')
    im = Image.new('RGBA', (bb[2] + 8, bb[3] + 12), (0, 0, 0, 0)); ImageDraw.Draw(im).text((4, 2), text, font=f, fill=fill, anchor='lt'); return im

def _wrap(d, text, f, maxw):
    lines = []; cur = ''
    for w_ in text.split():
        t_ = (cur + ' ' + w_).strip()
        if d.textlength(t_, font=f) > maxw and cur: lines.append(cur); cur = w_
        else: cur = t_
    if cur: lines.append(cur)
    return lines

LOOP = [('Perceive', 'CoinGecko megafilter: Solana pools created in the last 72 hours'),
        ('Screen', 'Simple rules drop junk: thin liquidity, low volume, few trades'),
        ('Investigate', 'CoinGecko token info, top holders, hourly candles + the Solana mint account'),
        ('Write', 'Rules turn evidence into findings. Every number is a claim with a source'),
        ('Audit', 'Re-derive every claim from the stored evidence. Any failure blocks the memo'),
        ('Publish', 'The memo goes live in the feed, with its evidence attached'),
        ('Follow up', 'Re-read price and liquidity 6 h and 24 h later to score the call')]
def loop_times(T):
    c = VO['loop']['cues']; lead = 0.12
    def at(i, fr): return lead + c[i][0] + fr * (c[i][1] - c[i][0])
    return [at(1, 0.15), at(1, 0.6), at(2, 0.1), at(3, 0.18), at(3, 0.38), at(3, 0.58), at(3, 0.8)]

def phone_img(name, h):
    scr = Image.open(CAP + name + '.png').convert('RGB'); w = int(scr.width * h / scr.height)
    scr = scr.resize((w, h), Image.LANCZOS); bez = 14
    ph = Image.new('RGBA', (w + 2 * bez, h + 2 * bez), (0, 0, 0, 0)); d = ImageDraw.Draw(ph)
    d.rounded_rectangle([0, 0, ph.width - 1, ph.height - 1], 50, fill=(18, 20, 26, 255), outline=(70, 78, 96, 255), width=3)
    m = Image.new('L', scr.size, 0); ImageDraw.Draw(m).rounded_rectangle([0, 0, w - 1, h - 1], 38, fill=255); ph.paste(scr, (bez, bez), m)
    d.rounded_rectangle([ph.width / 2 - 46, bez + 9, ph.width / 2 + 46, bez + 32], 12, fill=(0, 0, 0, 255))
    sh = Image.new('RGBA', (ph.width + 120, ph.height + 120), (0, 0, 0, 0)); ImageDraw.Draw(sh).rounded_rectangle([60, 70, ph.width + 60, ph.height + 70], 50, fill=(0, 0, 0, 170))
    sh = sh.filter(ImageFilter.GaussianBlur(24)); sh.alpha_composite(ph, (60, 60)); return sh
_PH = {}

def card_frame(kind, t, T):
    frame = bgimg().copy(); d = ImageDraw.Draw(frame)
    def fade(t0, dur=0.5): return ease((t - t0) / dur)
    def ctext(img, y, a, dy=18):
        nonlocal frame
        frame = put(frame, img, (W - img.width) / 2, y + (1 - a) * dy, a)
    timg = _timg
    if kind == 'title':
        ctext(logo(120), 176, fade(0.0))
        ctext(timg('Pool Scout', 112, 800), 318, fade(0.15))
        ctext(timg('An autonomous Solana agent that shows its work', 44, 500, (185, 255, 240)), 468, fade(0.35))
        pills = ['Screens new pools every 30 min', 'Every number is a citation', 'Audits itself']
        f = font(30, 600); widths = [d.textlength(p, font=f) + 64 for p in pills]; gap = 22; x = (W - sum(widths) - gap * 2) / 2
        for i, p in enumerate(pills):
            a = fade(0.7 + i * 0.18)
            im = Image.new('RGBA', (int(widths[i]), 64), (0, 0, 0, 0)); dd = ImageDraw.Draw(im)
            dd.rounded_rectangle([0, 0, im.width - 1, 63], 32, fill=(14, 22, 34, 255), outline=GREEN + (120,), width=2); dd.text((im.width / 2, 32), p, font=f, fill=(235, 242, 250), anchor='mm')
            frame = put(frame, im, x, 590 + (1 - a) * 16, a); x += widths[i] + gap
        ctext(timg('Data by CoinGecko API  ·  Built on Solana  ·  Long Tail hackathon, AI Agents', 28, 500, (150, 162, 184)), 760, fade(1.3))
        ctext(timg('VN Data Tools', 26, 600, (110, 122, 145)), 980, fade(1.5))
    elif kind == 'loop':
        ctext(timg('The autonomous loop', 64, 780), 70, fade(0.0))
        ctext(timg('A Cloudflare Worker cron job runs it every 30 minutes. No human in the loop, and no language model.', 29, 500, (185, 255, 240)), 160, fade(0.25))
        n = len(LOOP); cw, gap = 240, 26; x0 = (W - (n * cw + (n - 1) * gap)) / 2; y0 = 270; ch = 440
        times = loop_times(T)
        ff = font(28, 520); ft = font(38, 760); fn = font(26, 800)
        for i, (ttl, sub) in enumerate(LOOP):
            a = ease((t - times[i]) / 0.45); x = x0 + i * (cw + gap)
            im = Image.new('RGBA', (cw, ch), (0, 0, 0, 0)); dd = ImageDraw.Draw(im)
            dd.rounded_rectangle([0, 0, cw - 1, ch - 1], 22, fill=(14, 22, 34, 255), outline=GREEN + (150,), width=2)
            dd.ellipse([18, 18, 18 + 44, 18 + 44], fill=GREEN); dd.text((40, 40), str(i + 1), font=fn, fill=(4, 24, 22), anchor='mm')
            dd.text((18, 94), ttl, font=ft, fill=(255, 255, 255), anchor='lt')
            yy = 156
            for l in _wrap(dd, sub, ff, cw - 36): dd.text((18, yy), l, font=ff, fill=(170, 182, 200), anchor='lt'); yy += 38
            frame = put(frame, im, x, y0 + (1 - a) * 22, a)
            if i < n - 1 and a > 0.01:
                ar = Image.new('RGBA', (gap, 40), (0, 0, 0, 0)); ImageDraw.Draw(ar).polygon([(5, 6), (gap - 3, 20), (5, 34)], fill=GREEN + (255,)); frame = put(frame, ar, x + cw, y0 + ch / 2 - 20, a)
        # loop-back line
        a = ease((t - times[-1] - 0.4) / 0.6)
        if a > 0.01:
            lb = Image.new('RGBA', (W, 120), (0, 0, 0, 0)); dd = ImageDraw.Draw(lb)
            xa = x0 + cw / 2; xb = x0 + (n - 1) * (cw + gap) + cw / 2; yb = 64
            dd.line([(xb, 0), (xb, yb), (xa, yb), (xa, 8)], fill=GREEN + (200,), width=4, joint='curve'); dd.polygon([(xa - 11, 18), (xa + 11, 18), (xa, 2)], fill=GREEN + (230,))
            frame = put(frame, lb, 0, y0 + ch, a)
            ctext(timg('repeat, 24 hours a day', 28, 600, (185, 255, 240)), y0 + ch + 80, a, dy=8)
        lr = DATA['lastRun']; rej = sum(lr['rejected'].values())
        s_ = f"Latest run: {lr['seen']} new pools seen  ·  {rej} rejected  ·  {len(lr['memos'])} memos published  ·  {len(lr['blocked'])} blocked by audit  ·  {lr['toolCalls']} tool calls ({lr['toolFailures']} failed)"
        ctext(timg(s_, 29, 560, (200, 208, 222)), 850, ease((t - times[-1] - 0.9) / 0.6), dy=10)
    elif kind == 'phone':
        names = [('phone_feed', 'Feed'), ('phone_memo', 'A memo and its sources'), ('phone_rec', 'Track record')]
        h = 800; xs = []
        for i, (nm, lab) in enumerate(names):
            if nm not in _PH: _PH[nm] = phone_img(nm, h)
            p = _PH[nm]; xs.append(p.width)
        gap = 70; tot = sum(xs) - 120 * len(xs) + gap * (len(xs) - 1); x = (W - tot) / 2 - 60
        for i, (nm, lab) in enumerate(names):
            a = ease((t - 0.15 - i * 0.18) / 0.5); p = _PH[nm]
            frame = put(frame, p, x + (1 - a) * 0, 70 + (1 - a) * 40, a)
            lt = timg(lab, 30, 620, (200, 208, 222)); frame = put(frame, lt, x + 60 + (p.width - 120 - lt.width) / 2, 70 + 60 + p.height - 120 + 18, a)
            x += p.width - 120 + gap
    elif kind == 'outro':
        ctext(logo(104), 100, fade(0.0))
        ctext(timg('Pool Scout', 88, 800), 226, fade(0.1))
        ctext(timg('Try it now', 34, 500, (170, 180, 200)), 360, fade(0.3))
        u = timg('pool-scout.surge.sh', 76, 750, GREEN); ctext(u, 410, fade(0.4))
        rows = [('Data by CoinGecko API', 'megafilter new pools, token info, top holders, hourly candles, price and liquidity follow-ups'),
                ('Built on Solana', 'mint accounts read over RPC: authorities and Token-2022 extensions. Read-only, no wallet')]
        y = 570
        for i, (k_, v) in enumerate(rows):
            a = fade(0.8 + i * 0.25); ctext(timg(k_, 36, 700), y, a); ctext(timg(v, 26, 450, (150, 162, 184)), y + 50, a); y += 120
        ctext(timg('Open source (MIT): github.com/phunggiakhanhevn-dot/pool-scout', 27, 500, (200, 208, 222)), 840, fade(1.4))
        ctext(timg('VN Data Tools  ·  Rule-based screen of public data, not financial advice', 24, 500, (110, 122, 145)), 985, fade(1.6))
    return frame

def hook_overlay(frame, s, tt):
    a0 = ease(tt / 0.5)
    frame = Image.blend(frame, Image.new('RGB', (W, H), (5, 8, 14)), 0.62 * a0)
    c = s['vo']['cues']; lead = s['lead']
    def ct(i, off=0.0): return lead + c[i][0] + off
    s6, cc6, ac6 = DATA['scored6'], DATA['collapsed6'], DATA['avoidCollapsed6']
    tiles = [(str(s6), 'new tokens followed up', 'after 6 hours', GREEN, ct(0, 0.9)), (str(cc6), 'collapsed within 6 hours', 'price or liquidity down 80% or more', (248, 113, 113), ct(1, 0.9)),
             (str(ac6), 'of those marked AVOID', 'before it happened', (251, 191, 36), ct(2, 0.8))]
    tw, th, gap = 520, 360, 40; x0 = (W - (3 * tw + 2 * gap)) / 2; y0 = 300
    fh = font(30, 560); fb = font(210, 820); fl = font(38, 700); fs = font(26, 500)
    t_in = ease((tt - 0.1) / 0.5)
    frame = put(frame, _timg('Live track record  ·  pool-scout.surge.sh', 30, 560, (150, 162, 184)), (W - _timg('Live track record  ·  pool-scout.surge.sh', 30, 560).width) / 2, 170, t_in)
    for i, (num_, lab, sub, col, tin) in enumerate(tiles):
        a = ease((tt - tin) / 0.45)
        if a <= 0.01: continue
        im = Image.new('RGBA', (tw, th), (0, 0, 0, 0)); dd = ImageDraw.Draw(im)
        dd.rounded_rectangle([0, 0, tw - 1, th - 1], 30, fill=(12, 19, 30, 245), outline=col + (170,), width=3)
        dd.text((tw / 2, 130), num_, font=fb, fill=col, anchor='mm'); dd.text((tw / 2, 262), lab, font=fl, fill=(240, 246, 252), anchor='mm'); dd.text((tw / 2, 312), sub, font=fs, fill=(150, 162, 184), anchor='mm')
        frame = put(frame, im, x0 + i * (tw + gap), y0 + (1 - a) * 30, a)
    return frame

# ---------------------------------------------------------------- scenes
def S(id_, kind, keys=None, lights=(), chip=None, swaps=(), extra=None, pad=0.3, lead=0.12):
    return dict(id=id_, kind=kind, keys=keys or [], lights=list(lights), chip=chip, swaps=list(swaps), extra=extra, pad=pad, lead=lead)

TYPE_N = meta['type']['n']
def typing_swaps(t0, t1):
    return [(t0 + (t1 - t0) * i / TYPE_N, 'type_%02d' % i, 0) for i in range(TYPE_N)]

def col6():
    th, thc, tb = B('rec', 'th6'), B('rec', 'thc6'), B('rec', 'table')
    return (th[0] - 4, tb[1], thc[0] + thc[2] - th[0] + 8, tb[3])

scenes = []
R = 'rec'
scenes.append(S('hook', 'page', keys=[(0, R, B(R, 'table', 10), 1.25), (12.5, R, B(R, 'table', 10), 1.4)], extra='hook', lead=0.15, pad=0.45))
scenes.append(S('title', 'card', pad=0.35))
scenes.append(S('loop', 'card', pad=0.9))
scenes.append(S('log', 'page', keys=[(0, R, union(B(R, 'logP'), B(R, 'run0')), 1.4), (2.6, R, B(R, 'run0', 14), 1.85), (11.5, R, B(R, 'run0', 14), 1.85)],
                lights=[(2.9, 10.6, ['run0'], R)], chip=(1, 'The agent log, public')))
scenes.append(S('feed', 'page', keys=[(0, 'home', union(B('home', 'h1'), B('home', 'status')), 1.5), (3.2, 'home', union(B('home', 'feedH'), B('home', 'card0'), B('home', 'card2')), 1.45), (12.0, 'home', union(B('home', 'feedH'), B('home', 'card0'), B('home', 'card2')), 1.45)],
                lights=[(3.6, 7.0, ['card0', 'card1', 'card2'], 'home')], chip=(2, 'Memos with verdicts')))
scenes.append(S('later', 'page', keys=[(0, 'later', union(B('later', 'card'), B('later', 'card2'), B('later', 'card3')), 1.5), (6.0, 'later', union(B('later', 'card'), B('later', 'card2'), B('later', 'card3')), 1.5)],
                lights=[(0.5, 3.8, ['card', 'card2', 'card3'], 'later')], chip=(2, 'It follows up on its own calls')))
scenes.append(S('memo', 'page', keys=[(0, 'memo', union(B('memo', 'head'), B('memo', 'headline')), 1.55), (2.6, 'memo', union(B('memo', 'head'), B('memo', 'headline')), 1.55), (3.4, 'memo', union(B('memo', 'fHold'), B('memo', 'fBig')), 'fit'), (9.5, 'memo', union(B('memo', 'fHold'), B('memo', 'fBig')), 'fit')],
                lights=[(0.3, 2.6, ['head'], 'memo'), (3.2, 6.4, ['fHold'], 'memo'), (6.6, 9.4, ['fBig'], 'memo')], chip=(3, 'A memo, red flags first')))
scenes.append(S('evidence', 'page', keys=[(0, 'memo_sp', B('memo_sp', 'fBig', 8), 1.75), (3.7, 'memo_sp', B('memo_sp', 'fBig', 8), 1.75), (5.4, 'memo_ev', B('memo_ev', 'ev', 14), 'fit'), (10.5, 'memo_ev', B('memo_ev', 'ev', 14), 'fit')],
                swaps=[(3.9, 'memo_ev', 0.3)], lights=[(2.6, 4.0, ['claimOn'], 'memo_sp'), (5.8, 7.6, ['evUrl'], 'memo_ev'), (7.8, 10.4, ['hl'], 'memo_ev')], chip=(4, 'Every number is a citation')))
scenes.append(S('chain', 'page', keys=[(0, 'chain_sp', union(B('chain_sp', 'head'), B('chain_sp', 'headline')), 1.5), (2.4, 'chain_sp', union(B('chain_sp', 'head'), B('chain_sp', 'headline')), 1.5), (3.8, 'chain_ev', B('chain_ev', 'ev', 14), 'fit'), (7.4, 'chain_ev', B('chain_ev', 'ev', 14), 'fit'),
                                       (8.4, 'chain_ev', union(B('chain_ev', 'fMint'), B('chain_ev', 'fMatch')), 'fit'), (13.5, 'chain_ev', union(B('chain_ev', 'fMint'), B('chain_ev', 'fMatch')), 'fit')],
                swaps=[(2.7, 'chain_ev', 0.3)], lights=[(4.0, 5.7, ['evUrl'], 'chain_ev'), (5.9, 7.7, ['hl'], 'chain_ev'), (8.6, 13.0, ['fMatch'], 'chain_ev')], chip=(5, 'Solana: the second witness')))
scenes.append(S('audit', 'page', keys=[(0, 'memo_ev', B('memo_ev', 'audit', 16), 1.8), (9.0, 'memo_ev', B('memo_ev', 'audit', 16), 1.8)],
                lights=[(0.5, 8.8, ['audit'], 'memo_ev')], chip=(6, 'It audits itself')))
scenes.append(S('tamper', 'page', keys=[(0, 'memo_tamper', B('memo_tamper', 'auditAll', 14), 1.55), (8.0, 'memo_tamper', B('memo_tamper', 'auditAll', 14), 1.55)],
                lights=[(0.5, 6.4, ['audit'], 'memo_tamper')], chip=(6, 'Tamper test: it catches it')))
scenes.append(S('outcome', 'page', keys=[(0, 'memo_ev', B('memo_ev', 'next', 16), 1.85), (7.8, 'memo_ev', B('memo_ev', 'next', 16), 1.85)],
                lights=[(1.2, 7.4, ['next'], 'memo_ev')], chip=(7, 'Then it checks its own call')))
scenes.append(S('check', 'page', keys=[(0, 'type_00', B('check_0', 'form', 34), 1.5), (3.3, 'type_00', B('check_0', 'form', 34), 1.5), (4.5, 'live', union(B('live', 'head'), B('live', 'headline')), 1.45), (5.9, 'live', B('live', 'audit', 16), 1.7), (8.0, 'live', B('live', 'audit', 16), 1.7)],
                swaps=typing_swaps(0.5, 2.9) + [(3.2, 'load_0', 0.15), (4.6, 'live', 0.3)], lights=[(0.3, 3.2, ['form'], 'check_0'), (6.2, 7.8, ['audit'], 'live')], chip=(8, 'Check any token live')))
scenes.append(S('record', 'page', keys=[(0, R, B(R, 'table', 10), 'fit'), (7.4, R, B(R, 'table', 10), 'fit'), (8.4, R, union(B(R, 'table'), B(R, 'recP')), 'fit'), (12.5, R, union(B(R, 'table'), B(R, 'recP')), 'fit')],
                lights=[(2.0, 7.9, [col6()], R), (8.4, 12.2, ['recP'], R)], chip=(9, 'A public track record')))
scenes.append(S('phone', 'card', pad=1.6, lead=0.1))
scenes.append(S('outro', 'card', pad=0.8))


# timing
t = 0.0
for s in scenes:
    s['start'] = t; s['vo'] = VO[s['id']]; s['T'] = s['lead'] + s['vo']['dur'] + s['pad']; t += s['T']
TOTAL = t
XF = 0.35  # crossfade between scenes

def light_rects(s, tt, top, cx, cy, z):
    rects = []; alpha = 0
    for (a, b, keys, pg) in s['lights']:
        if a - 0.3 <= tt <= b + 0.3:
            al = min(ease((tt - a + 0.3) / 0.3), ease((b + 0.3 - tt) / 0.3))
            if al > alpha: alpha = al; rects = [box_out(pg, k if isinstance(k, str) else k, top, cx, cy, z) for k in keys]
    return rects, alpha

def current_page(s, tt, default):
    pg = default; blend = None
    for (ts, p, dur) in s['swaps']:
        if tt >= ts + dur: pg = p; blend = None
        elif tt >= ts and dur > 0: blend = (p, (tt - ts) / dur)
    return pg, blend

def scene_frame(s, tt, with_caption=True):
    if s['kind'] == 'card':
        frame = card_frame(s['id'], tt, s['T'])
    else:
        top, cx, cy, z = cam_at(s['keys'], tt)
        default = s['keys'][0][1]
        pg, blend = current_page(s, tt, default)
        frame = render_window(pg, top, cx, cy, z, [(blend[0], ease(blend[1]))] if blend else None)
        rects, al = light_rects(s, tt, top, cx, cy, z)
        frame = spotlight(frame, rects, al)
        if s['extra'] == 'hook': frame = hook_overlay(frame, s, tt)
        if False:
            k = ease((tt - 0.5) / 0.8) * (1 - ease((tt - 3.2) / 0.7))
            if k > 0.001:
                p = phone_img(); sc = 1 - 0.30 * k
                small = frame.resize((int(W * sc), int(H * sc)), Image.LANCZOS)
                comp = bgimg().copy(); comp.paste(small, (int(lerp(0, 40, k)), int((H - small.height) / 2)))
                frame = put(comp, p, W - p.width - 30 + (1 - k) * 700, (H - p.height) / 2 + 8, 1.0)
    if s['chip'] and s['kind'] == 'page':
        c = chip_img(*s['chip']); a = min(ease((tt - 0.25) / 0.4), ease((s['T'] - tt) / 0.3))
        frame = put(frame, c, 56 + (1 - a) * -20, 40, a)
    if with_caption and (s['kind'] != 'card' or s['id'] == 'loop') :
        for (a, b, text) in cue_chunks(s['vo']['cues']):
            a += s['lead']; b += s['lead']
            if a - 0.05 <= tt <= b + 0.12:
                im = text_pill(text, 46 if s['id'] == 'hook' else 38); al = min(1, ease((tt - a + 0.05) / 0.15))
                frame = put(frame, im, (W - im.width) / 2, H - 70 - im.height, al); break
    return frame

def frame_at(t):
    for i, s in enumerate(scenes):
        if s['start'] <= t < s['start'] + s['T'] or i == len(scenes) - 1:
            tt = t - s['start']; f = scene_frame(s, tt)
            if i > 0 and tt < XF:
                p = scenes[i - 1]; f0 = scene_frame(p, p['T'] - 1.0 / FPS, with_caption=False)
                f = Image.blend(f0, f, ease(tt / XF))
            if i == 0 and tt < 0.5: f = Image.blend(Image.new('RGB', (W, H), BG), f, ease(tt / 0.5))
            if i == len(scenes) - 1 and tt > s['T'] - 0.6: f = Image.blend(f, Image.new('RGB', (W, H), BG), ease((tt - (s['T'] - 0.6)) / 0.6))
            return f

if __name__ == '__main__':
    cmd = sys.argv[1]
    if cmd == 'info':
        print('total', round(TOTAL, 2)); [print(s['id'], round(s['start'], 2), round(s['T'], 2)) for s in scenes]
    elif cmd == 'still':
        for x in sys.argv[2:]:
            t = float(x); frame_at(t).save(D + '/tmp/still_%05.1f.png' % t)
    elif cmd == 'chunk':
        i, n = int(sys.argv[2]), int(sys.argv[3]); N = int(math.ceil(TOTAL * FPS))
        a, b = N * i // n, N * (i + 1) // n
        base()
        p = subprocess.Popen(['ffmpeg', '-y', '-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-',
                              '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '8', '-pix_fmt', 'yuv444p', D + f'/tmp/chunk_{i:02d}.mkv'], stdin=subprocess.PIPE)
        for k in range(a, b):
            p.stdin.write(frame_at(k / FPS).tobytes())
            if (k - a) % 150 == 0: print(i, k - a, '/', b - a, flush=True)
        p.stdin.close(); p.wait()
