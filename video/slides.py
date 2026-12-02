from PIL import Image, ImageDraw, ImageFont, ImageFilter
def font(sz, bold=False):
    f = ImageFont.truetype("/usr/share/fonts/truetype/sand-box/google/Noto Sans/NotoSans-VariableFont_wdth,wght.ttf", sz)
    try: f.set_variation_by_name("Bold" if bold else "Regular")
    except Exception: pass
    return f
W, H = 1280, 720
def base():
    im = Image.new("RGB", (W, H), (11, 17, 24)); g = Image.new("RGB", (W, H), (0, 0, 0)); gd = ImageDraw.Draw(g)
    gd.ellipse((-200, -300, 600, 400), fill=(20, 130, 120)); gd.ellipse((800, 400, 1600, 1100), fill=(30, 60, 130))
    return Image.blend(im, g.filter(ImageFilter.GaussianBlur(160)), 0.35)
def center(d, y, text, f, fill):
    w = d.textlength(text, font=f); d.text(((W - w) / 2, y), text, font=f, fill=fill)
def logo(im, y):
    d = ImageDraw.Draw(im); cx = W // 2
    d.ellipse((cx-48, y, cx+48, y+96), outline=(94, 234, 212), width=6); d.ellipse((cx-26, y+22, cx+26, y+74), outline=(94, 234, 212), width=4)
    d.line([(cx, y+48), (cx+34, y+22)], fill=(94, 234, 212), width=7); d.ellipse((cx-6, y+42, cx+6, y+54), fill=(94, 234, 212))
im = base(); d = ImageDraw.Draw(im); logo(im, 110)
center(d, 240, "Pool Scout", font(76, True), (255, 255, 255))
center(d, 345, "An autonomous Solana agent that shows its work", font(34), (167, 243, 232))
center(d, 420, "Screens new pools every 30 minutes · every number is a citation · audited before publishing", font(24), (160, 175, 190))
center(d, 560, "Data by CoinGecko API · Solana RPC (read-only)", font(22), (138, 155, 171))
center(d, 600, "Long Tail hackathon · AI Agents track · VN Data Tools", font(22), (138, 155, 171))
im.save("work/slide_title.png")
im = base(); d = ImageDraw.Draw(im); logo(im, 60)
center(d, 180, "pool-scout.surge.sh", font(52, True), (94, 234, 212))
center(d, 255, "github.com/phunggiakhanhevn-dot/pool-scout", font(28), (230, 236, 247))
rows = [("CoinGecko API", "onchain megafilter · token info · top holders · hourly OHLCV · tokens/multi · pools"),
        ("Solana", "mint account over RPC: mint and freeze authority, Token-2022 extensions, transfer fee")]
y = 345
for k, v in rows:
    center(d, y, k, font(26, True), (255, 255, 255)); center(d, y + 40, v, font(20), (160, 175, 190)); y += 105
center(d, 560, "Cloudflare cron + KV · key stays server-side · no LLM, so no invented numbers · MIT", font(22), (138, 155, 171))
center(d, 596, "A screen of public data, not financial advice. Data by CoinGecko API.", font(20), (110, 125, 140))
im.save("work/slide_outro.png")
