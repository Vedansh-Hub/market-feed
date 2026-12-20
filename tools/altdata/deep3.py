# Round 5 (20 Dec, build prep): history depth of CEA, PPAC report archive, Vahan monthly endpoint, e-way file names.
import re, sys, json, urllib.request
UA = {"User-Agent": "Mozilla/5.0 (compatible; MKTFlashCheck/1.0)", "Accept": "application/json, text/html, */*"}
out = []
def get(u, t=40):
    r = urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=t); return r.status, r.read()
def say(*a): out.append(" ".join(str(x) for x in a))
C = "https://cea.nic.in/api/merit-india/"
for d in ["2026-12-19", "2026-06-15", "2025-12-18", "2024-12-18", "2023-12-18", "2022-01-10"]:
    try:
        s, b = get(C + "demand-met?date=" + d); j = json.loads(b); v = [x["valueOfData"] for x in j]
        say(f"demand {d}: {len(j)} pts first {j[0]['timeStamp'] if j else '-'} last {j[-1]['timeStamp'] if j else '-'} max {max(v) if v else '-'} mean {sum(v)/len(v) if v else '-'}")
    except Exception as e: say(f"demand {d}: FAIL {e!r}")
try:
    s, b = get(C + "generation?date=2026-12-18"); j = json.loads(b)
    names = {}
    for x in j: names.setdefault(x["nameOfData"], []).append(x["valueOfData"])
    say("generation names:", {k: (len(v), round(sum(v)/len(v))) for k, v in names.items()})
except Exception as e: say("generation FAIL", repr(e))
for u in ["https://ppac.gov.in/", "https://ppac.gov.in/consumption/products-wise", "https://ppac.gov.in/archives", "https://ppac.gov.in/reports-and-analysis/ppac-flash-report", "https://ppac.gov.in/ppac-reports/ppac-flash-report", "https://ppac.gov.in/archive"]:
    try:
        s, b = get(u); h = b.decode("utf8", "ignore")
        links = sorted(set(re.findall(r'href=["\']([^"\']*(?:flash|FLASH|Flash|archive|Archive)[^"\']*)', h)))
        say(f"\nPPAC {u}: {s} {len(h)} links: {links[:40]}")
    except Exception as e: say(f"\nPPAC {u}: FAIL {e!r}")
P = "https://analytics.parivahan.gov.in/analytics/"
try:
    s, b = get(P + "publicdashboard/vahan"); h = b.decode("utf8", "ignore")
    for m in list(re.finditer(r"durationWise|Monthly|monthWise|timePeriod", h))[:8]: say("\nVAHAN page ctx:", h[max(0, m.start()-300):m.start()+500].replace("\n", " "))
    js = re.findall(r'src="(/analytics/resources/js/analytics/public/vahan/[^"]+)"', h); say("vahan js:", js)
    for j in js:
        s, b = get("https://analytics.parivahan.gov.in" + j); t = b.decode("utf8", "ignore")
        if re.search(r"durationWise|Monthly|growth", t, re.I): say(f"\n--- {j}\n", t[:2500])
except Exception as e: say("VAHAN FAIL", repr(e))
for q in ["?fromYear=2026&toYear=2026&timePeriod=M", "?timePeriod=M", "?fromYear=2025&toYear=2026", "?fromYear=2026&toYear=2026&vehicleFuels=ELECTRIC(BOV)"]:
    try: s, b = get(P + "publicdashboard/vahandashboard/vahanyearwiseregistrationtrend" + q); say("trend", q, b[:400])
    except Exception as e: say("trend", q, "FAIL", repr(e))
for q in ["?timePeriod=M", "?selectedYear=2026&timePeriod=M", "?fromYear=2026&toYear=2026&timePeriod=Monthly"]:
    try: s, b = get(P + "publicdashboard/vahandashboard/durationWiseRegistrationTable" + q); say("duration", q, b[:800])
    except Exception as e: say("duration", q, "FAIL", repr(e))
G = "https://tutorial.gst.gov.in/offlineutilities/gst_statistics/"
for f in ["ewb-data-2018-19.xlsx", "ewb-data-2022-23.xlsx", "ewb-data-2024-25.xlsx"]:
    try: s, b = get(G + f); say("ewb", f, s, len(b), b[:2])
    except Exception as e: say("ewb", f, "FAIL", repr(e))
open(sys.argv[1], "w").write("# Round 5\n" + "\n".join(out) + "\n")
