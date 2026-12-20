# Round 4 (19 Dec): try the JSON endpoints found behind the power and vehicle dashboards.
import re, sys, urllib.request
UA = {"User-Agent": "Mozilla/5.0 (compatible; MKTFlashCheck/1.0)", "Accept": "application/json, text/plain, */*", "X-Requested-With": "XMLHttpRequest"}
out = []
def raw(u, n=1800, ctx=None):
    out.append(f"\n## {u}")
    try:
        r = urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=40); b = r.read(); s = b.decode("utf8", "ignore")
        if ctx: s = "\n---\n".join(s[max(0, m.start()-500):m.start()+900] for m in list(re.finditer(ctx, s))[:4])
        out.append(f"HTTP {r.status} {len(b)} bytes {r.headers.get('content-type')}\n```\n{s[:n]}\n```")
    except Exception as e: out.append(f"FAILED {e!r} {getattr(e, 'read', lambda: b'')()[:300]!r}")
C = "https://cea.nic.in"
raw(C + "/?lang=en", 6000, r"merit-india|peak-demand|energy-supply")
for q in ["2026-12-18", "18-12-2026", "18/12/2026"]: raw(f"{C}/api/merit-india/demand-met?date={q}", 1200)
raw(C + "/api/merit-india/generation?date=2026-12-18", 1200)
raw(C + "/api/dashboard/peak-demand", 1500); raw(C + "/api/dashboard/energy-supply-position", 1500); raw(C + "/api/dashboard/installed-capacity", 800)
P = "https://analytics.parivahan.gov.in/analytics/publicdashboard"
raw(P + "/vahan", 5000, r"durationWiseRegistrationTable|vahanyearwiseregistrationtrend")
for e in ["vahandashboard/vahanyearwiseregistrationtrend", "vahandashboard/durationWiseRegistrationTable", "vahandashboard/top5Makerchart", "vahandashboard/categoriesdonutchart", "vahandashboard/fueltypedonutchart", "vahan/revenue/dashboardcount"]:
    raw(f"{P}/{e}", 1500)
raw("https://analytics.parivahan.gov.in/analytics/resources/js/analytics/public/vahan/vahanyearwiseregistrationtrend.js", 3000, r"queryString")
raw("https://esankhyiki.mospi.gov.in/llms.txt", 3000)
raw("https://npp.gov.in/resources/bmap/js/web-db.js", 2500)
raw("https://www.iexindia.com/market-data/day-ahead-market/market-snapshot", 2500, r"api|\.json")
open(sys.argv[1], "w").write("# Alt-data round 4: dashboard APIs (from GitHub)\n" + "\n".join(out) + "\n")
