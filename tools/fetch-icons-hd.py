# Insights logos (20 Dec, owner: "logos quality should be high"): for each source, find the LARGEST icon the
# site offers (link rel icons incl. SVG, web app manifest icons, apple-touch-icon, Google's favicon service as last
# resort), render it to a 192x192 PNG in docs/logos/hd/, and write docs/logos/hd/report.txt + sheet.png to review.
import io, json, re, sys, os, urllib.request, urllib.parse
from PIL import Image, ImageDraw
try:
    import cairosvg
except Exception:
    cairosvg = None
SITES = json.load(open(os.environ.get("ICON_SITES", "tools/icon-sites-hd.json")))
UA = {"User-Agent": "Mozilla/5.0 (compatible; MKTFlashCheck/1.0)"}
GOOGLE_FIRST = set(os.environ.get("GOOGLE_FIRST", "").split())
OUT = os.environ.get("ICON_OUT", "docs/logos/hd"); S = int(os.environ.get("ICON_SIZE", "192")); REP = os.environ.get("ICON_REPORT", "tools/logos-hd")
os.makedirs(OUT, exist_ok=True); os.makedirs(REP, exist_ok=True)
def get(url, n=4_000_000):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=20) as r:
        return r.read(n), r.geturl()
def attr(tag, name):
    m = re.search(name + r'\s*=\s*["\']([^"\']+)', tag, re.I); return m.group(1) if m else ""
def candidates(home):
    out = []
    p = urllib.parse.urlparse(home); root = f"{p.scheme}://{p.netloc}"
    try:
        html, final = get(home, 800_000); html = html.decode("utf-8", "ignore")
        for m in re.finditer(r"<link\b[^>]*>", html, re.I):
            tag = m.group(0); rel = attr(tag, "rel").lower(); href = attr(tag, "href")
            if not href: continue
            url = urllib.parse.urljoin(final, href)
            if "manifest" in rel:
                try:
                    man = json.loads(get(url, 300_000)[0].decode("utf-8", "ignore"))
                    for ic in man.get("icons", []):
                        sz = max([int(x.split("x")[0]) for x in ic.get("sizes", "0x0").split() if "x" in x] or [0])
                        out.append((sz, urllib.parse.urljoin(url, ic.get("src", "")), "manifest"))
                except Exception as e: print("  manifest failed", str(e)[:60])
                continue
            if "icon" not in rel: continue
            sz = re.search(r"(\d+)x", attr(tag, "sizes"))
            s = 1000 if href.lower().split("?")[0].endswith(".svg") else int(sz.group(1)) if sz else (180 if "apple" in rel else 32)
            out.append((s, url, rel))
    except Exception as e: print("  home failed:", str(e)[:80])
    out += [(180, root + "/apple-touch-icon.png", "guess"), (32, root + "/favicon.ico", "guess")]
    out.sort(key=lambda x: -x[0])
    if p.netloc in GOOGLE_FIRST: out.insert(0, (256, f"https://www.google.com/s2/favicons?domain={p.netloc}&sz=256", "google"))
    return out + [(256, f"https://www.google.com/s2/favicons?domain={p.netloc}&sz=256", "google")]
def load(data, url):
    head = data[:400].lstrip().lower()
    if url.lower().split("?")[0].endswith(".svg") or head.startswith(b"<svg") or (head.startswith(b"<?xml") and b"<svg" in data[:2000].lower()):
        if not cairosvg: raise Exception("no svg renderer")
        data = cairosvg.svg2png(bytestring=data, output_width=S * 2)
    im = Image.open(io.BytesIO(data))
    if getattr(im, "n_frames", 1) > 1 or im.format == "ICO":
        best = max(range(getattr(im, "n_frames", 1)), key=lambda i: (im.seek(i), im.size[0])[1]); im.seek(best)
    return im.convert("RGBA")
def trim(im):
    bb = im.getchannel("A").getbbox()
    if bb: im = im.crop(bb)
    # A logo drawn small on a white square (BusinessLine, The Hindu, ET): cut the white border, keep a 10% margin.
    px = im.load(); w, h = im.size
    if all(px[x, y][3] > 250 and min(px[x, y][:3]) > 245 for x, y in [(0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1)]):
        from PIL import ImageChops
        bg = Image.new("RGBA", im.size, (255, 255, 255, 255))
        bb = ImageChops.difference(im, bg).convert("L").point(lambda v: 255 if v > 18 else 0).getbbox()
        if bb and (bb[2] - bb[0]) < w * 0.8 and (bb[3] - bb[1]) < h * 0.8:
            im = im.crop(bb); m = int(max(im.size) * 0.12)
            c = Image.new("RGBA", (max(im.size) + 2 * m,) * 2, (255, 255, 255, 255))
            c.paste(im, ((c.size[0] - im.size[0]) // 2, (c.size[1] - im.size[1]) // 2)); im = c
    return im
only = sys.argv[1:]; report = []
for slug, home in SITES.items():
    if only and slug not in only: continue
    print(slug, home); got = None
    for size, url, kind in candidates(home):
        try:
            data, _ = get(url); im = trim(load(data, url))
            w = min(im.size)
            if w < 48: print("  too small", url, im.size); continue
            got = (im, url, kind, im.size); break
        except Exception as e: print("  fail", url, str(e)[:80])
    if not got: print("  NONE"); report.append(f"{slug}\tNONE"); continue
    im, url, kind, size = got
    r = S / max(im.size); im = im.resize((max(1, round(im.size[0] * r)), max(1, round(im.size[1] * r))), Image.LANCZOS)
    c = Image.new("RGBA", (S, S), (0, 0, 0, 0)); c.paste(im, ((S - im.size[0]) // 2, (S - im.size[1]) // 2))
    c.save(f"{OUT}/{slug}.png", optimize=True)
    report.append(f"{slug}\t{size[0]}x{size[1]}\t{kind}\t{url}"); print("  OK", url, size)
open(f"{REP}/report.txt", "w").write("\n".join(report) + "\n")
files = sorted(f for f in os.listdir(OUT) if f.endswith(".png") and (only or f[:-4] in SITES) and (not only or f[:-4] in only))
cols = 6; cell = S + 28; sheet = Image.new("RGB", (cols * cell, ((len(files) + cols - 1) // cols) * (cell + 24)), "white"); d = ImageDraw.Draw(sheet)
for i, f in enumerate(files):
    x, y = (i % cols) * cell, (i // cols) * (cell + 24)
    d.rectangle([x + 13, y + 13, x + 13 + S + 1, y + 13 + S + 1], outline=(220, 220, 220))
    im = Image.open(f"{OUT}/{f}"); sheet.paste(im, (x + 14, y + 14), im); d.text((x + 14, y + S + 18), f[:-4], fill="black")
sheet.save(f"{REP}/sheet.png")
