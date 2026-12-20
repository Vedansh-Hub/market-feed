# Round 12 (20 Dec): MoSPI's open data API (api.mospi.gov.in, used by indiaemerges.com and MoSPI's own MCP server).
import sys, os, json, ssl, urllib.request, time
UA = {"User-Agent": "Mozilla/5.0 (compatible; MKTFlashCheck/1.0)", "Accept": "*/*"}
d = sys.argv[1]; os.makedirs(d, exist_ok=True); out = []
for name, u, _ in (time.sleep(2) or x for x in json.load(open(sys.argv[2] if len(sys.argv) > 2 else "tools/altdata/candidates-5.json"))):
    for label, ctx in [("strict", ssl.create_default_context()), ("lax", ssl._create_unverified_context())]:
        try:
            r = urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=40, context=ctx); b = r.read(2_000_000)
            out.append(f"## {name} [{label}] {r.status} {len(b)}\n{u}\n" + b[:2500].decode("utf8", "ignore")); 
            open(f"{d}/{name.replace(' ', '_')}.json", "wb").write(b); break
        except Exception as e:
            out.append(f"## {name} [{label}] ERROR {e}\n{u}")
open(f"{d}/report.md", "w").write("\n\n".join(out) + "\n")
