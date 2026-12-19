# Fetches each source's own icon once and saves a 64x64 PNG in docs/logos/ (run by the
# "Fetch source icons" workflow; news sites can't be reached from Claude's machine).
import io, json, re, sys, urllib.request, urllib.parse
from PIL import Image
SITES = json.load(open("tools/icon-sites.json"))
UA = {"User-Agent": "Mozilla/5.0 (MKT Flash icon fetch)"}
def get(url, n=3_000_000):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=20) as r:
        return r.read(n), r.geturl()
def candidates(home):
    out = []
    try:
        html, final = get(home, 600_000); html = html.decode("utf-8", "ignore")
        for m in re.finditer(r"<link\b[^>]*>", html, re.I):
            tag = m.group(0); rel = (re.search(r'rel=["\']([^"\']+)', tag, re.I) or [None, ""])[1].lower()
            href = (re.search(r'href=["\']([^"\']+)', tag, re.I) or [None, ""])[1]
            if "icon" not in rel or not href or href.endswith(".svg"): continue
            size = re.search(r'sizes=["\'](\d+)', tag); s = int(size.group(1)) if size else (180 if "apple" in rel else 32)
            out.append((s, urllib.parse.urljoin(final, href)))
    except Exception as e: print("  home failed:", e)
    p = urllib.parse.urlparse(home)
    out += [(180, f"{p.scheme}://{p.netloc}/apple-touch-icon.png"), (16, f"{p.scheme}://{p.netloc}/favicon.ico")]
    out = sorted(out, key=lambda x: -min(x[0], 256) if x[0] >= 48 else 1000 - x[0])
    # Last resort for sites that block plain downloads (Business Standard, NDTV Profit, FT): Google's favicon service, once.
    return out + [(128, f"https://www.google.com/s2/favicons?domain={p.netloc}&sz=128")]
import os
only = sys.argv[1:]
for slug, home in SITES.items():
    if only and slug not in only: continue
    print(slug, home)
    for size, url in candidates(home):
        try:
            data, _ = get(url)
            im = Image.open(io.BytesIO(data))
            if getattr(im, "n_frames", 1) > 1 or im.format == "ICO":
                best = max(range(getattr(im, "n_frames", 1)), key=lambda i: (im.seek(i), im.size[0])[1]); im.seek(best)
            im = im.convert("RGBA")
            if im.size[0] < 32: print("  too small", url, im.size); continue
            im.thumbnail((64, 64), Image.LANCZOS)
            canvas = Image.new("RGBA", (64, 64), (0, 0, 0, 0)); canvas.paste(im, ((64 - im.size[0]) // 2, (64 - im.size[1]) // 2))
            canvas.quantize(64, method=Image.FASTOCTREE).save(f"docs/logos/{slug}.png", optimize=True); print("  OK", url, im.size); break
        except Exception as e: print("  fail", url, str(e)[:80])
    else: print("  NONE")
