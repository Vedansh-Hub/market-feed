# Round 11 (20 Dec): the owner's friend's site indiaemerges.com: which series and sources its pages show.
import sys, os, re, html, urllib.request, json
UA = {"User-Agent": "Mozilla/5.0 (compatible; MKTFlashCheck/1.0)", "Accept": "*/*"}
d = sys.argv[1]; os.makedirs(d, exist_ok=True); out = []
def get(u, n=4_000_000):
    try:
        r = urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=30); return r.status, r.read(n)
    except Exception as e: return 0, str(e).encode()
def text(b): return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", re.sub(r"(?is)<(script|style).*?</\1>", " ", b.decode("utf8", "ignore")))))
seen = set()
for p in ["prices", "national-accounts", "industry", "state-finances"]:
    s, b = get(f"https://indiaemerges.com/{p}/")
    open(f"{d}/ie-{p}.html", "wb").write(b)
    out.append(f"\n## {p} ({s}, {len(b)} bytes)\n" + text(b)[:6000])
    links = set(re.findall(rb'(?:src|href)="([^"]+)"', b)) | set(re.findall(rb'["\'](/[^"\'\s]+\.(?:json|csv|js))["\']', b)) | set(re.findall(rb'https?://[^"\'\s<>)]+\.(?:json|csv|xlsx?)', b))
    out.append("links: " + " ".join(sorted(l.decode("utf8", "ignore") for l in links))[:3000])
    for l in links:
        u = l.decode("utf8", "ignore")
        if not re.search(r"\.(json|csv|js)(\?|$)", u) or u in seen: continue
        seen.add(u); full = u if u.startswith("http") else "https://indiaemerges.com" + (u if u.startswith("/") else "/" + u)
        s2, b2 = get(full)
        name = re.sub(r"[^A-Za-z0-9._-]", "_", u)[-80:]
        open(f"{d}/asset-{name}", "wb").write(b2[:3_000_000])
        out.append(f"- asset {full} {s2} {len(b2)}: " + b2[:300].decode("utf8", "ignore").replace("\n", " "))
        # data / API urls mentioned inside scripts
        for m in set(re.findall(rb'["\'`](https?://[^"\'`\s]+|/api/[^"\'`\s]+|/data/[^"\'`\s]+)["\'`]', b2)):
            out.append("    url in script: " + m.decode("utf8", "ignore")[:200])
open(f"{d}/report.md", "w").write("# indiaemerges.com\n" + "\n".join(out) + "\n")
