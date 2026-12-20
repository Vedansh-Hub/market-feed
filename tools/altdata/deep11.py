# Round 11 (20 Dec, owner: daily Signals rows are empty): sources that keep PAST months/days for
# IEX day-ahead, Vahan by month, FPI (NSDL) monthly, IBJA history, CEA power history, RBI liquidity.
import re, sys, json, os, urllib.request, urllib.parse
UA = {"User-Agent": "Mozilla/5.0 (compatible; MKTFlashCheck/1.0)", "Accept": "*/*"}
outdir = sys.argv[1]; os.makedirs(outdir, exist_ok=True); out = []
def get(u, t=45, h=None):
    r = urllib.request.urlopen(urllib.request.Request(u, headers={**UA, **(h or {})}), timeout=t); return r.status, r.read()
def say(*a): out.append(" ".join(str(x) for x in a)); print(out[-1][:300], flush=True)
def save(name, b): open(os.path.join(outdir, name), "wb").write(b)
def text(b): return re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", re.sub(r"<script[\s\S]*?</script>", " ", b.decode("utf8", "ignore"))))
# 1 IEX: the snapshot page takes interval / dp / fromDate / toDate in its address
IEX = "https://www.iexindia.com/market-data/day-ahead-market/market-snapshot?"
for q in [dict(interval="DAILY", dp="SELECT_RANGE", fromDate="01-11-2026", toDate="30-11-2026"),
          dict(interval="DAILY", dp="SELECT_RANGE", fromDate="01-12-2024", toDate="19-12-2026"),
          dict(interval="MONTHLY", dp="SELECT_RANGE", fromDate="01-12-2024", toDate="30-11-2026")]:
    try:
        s, b = get(IEX + urllib.parse.urlencode(q)); h = b.decode("utf8", "ignore")
        recs = re.findall(r'\\"date\\":\\"([^\\"]*)\\",\\"period\\":\\"([^\\"]*)\\",\\"purchase_bid\\":\\"[^\\"]*\\",\\"sell_bid\\":\\"[^\\"]*\\",\\"mcv\\":\\"([^\\"]*)\\",\\"final_scheduled_volume\\":\\"([^\\"]*)\\",\\"mcp\\":\\"?([^\\",]*)', h)
        sp = re.findall(r'searchParams\\":\{[^}]*\}', h)[:1]
        say("IEX", q, s, len(b), "records", len(recs), recs[:3], recs[-3:], sp)
        save(f"iex-{q['interval']}-{q['fromDate']}.html", b)
    except Exception as e: say("IEX", q, "FAIL", repr(e))
# 2 Vahan: the comparison chart's script names its parameters
for js in ["registrationLineChartComparisonView.js", "registrationLineChartComparison.js", "vahanyearwiseregistrationtrend.js"]:
    try:
        s, b = get("https://analytics.parivahan.gov.in/analytics/resources/js/analytics/public/vahan/" + js); h = b.decode("utf8", "ignore")
        say("VAHANJS", js, s, len(b)); save("vahan-" + js, b)
        for m in re.finditer(r"queryString|URLSearchParams|params\.append|\$\{[a-zA-Z]+\}", h): pass
        i = h.find("queryString"); say("  ctx", h[max(0, i-1500):i+600].replace("\n", " ")[:2200])
    except Exception as e: say("VAHANJS", js, "FAIL", repr(e))
V = "https://analytics.parivahan.gov.in/analytics/publicdashboard/vahandashboard/"
for q in ["vahanYearWiseRegistrationComparisonChart?fromYear=2025&toYear=2026", "vahanYearWiseRegistrationComparisonChart?fromYear=2024&toYear=2026&stateCode=&rtoCode=0",
          "vahanYearWiseRegistrationComparisonChart?years=2025,2026", "vahanYearWiseRegistrationComparisonChart",
          "vahanyearwiseregistrationtrend?fromYear=2026&toYear=2026&calendarType=M", "vehicleRegistration"]:
    try: s, b = get(V + q, h={"X-Requested-With": "XMLHttpRequest", "Accept": "application/json"}); say("VAHAN", q, s, b[:1200])
    except Exception as e: say("VAHAN", q, "FAIL", repr(e), (getattr(e, "read", lambda: b"")() or b"")[:150])
# 3 NSDL FPI monthly net investment
for u in ["https://www.fpi.nsdl.co.in/web/Reports/Yearwise.aspx?RptType=6", "https://www.fpi.nsdl.co.in/web/Reports/Monthly.aspx",
          "https://www.fpi.nsdl.co.in/web/Reports/Archive.aspx", "https://www.fpi.nsdl.co.in/web/Reports/Latest.aspx"]:
    try: s, b = get(u); t = text(b); say("NSDL", u, s, len(b), t[:200], "|", t[t.find("2025"):t.find("2025")+1500] if "2025" in t else t[1000:2500]); save("nsdl-" + u.split("/")[-1].split("?")[0] + ".html", b)
    except Exception as e: say("NSDL", u, "FAIL", repr(e))
# 4 IBJA: any history page?
for u in ["https://ibjarates.com/", "https://www.ibja.co/"]:
    try:
        s, b = get(u); h = b.decode("utf8", "ignore")
        say("IBJA", u, s, len(b), sorted(set(re.findall(r'href=["\']([^"\']*(?:[Hh]ist|[Aa]rchiv|[Pp]ast|[Rr]ates?)[^"\']*)', h)))[:40])
        say("  forms", re.findall(r'<(?:input|select)[^>]*(?:name|id)=["\']([^"\']+)', h)[:40])
    except Exception as e: say("IBJA", u, "FAIL", repr(e))
# 5 CEA: older days through the same API? other API names in its scripts
for d in ["2026-12-10", "2026-11-15", "2025-12-15"]:
    try: s, b = get(f"https://cea.nic.in/api/merit-india/demand-met?date={d}"); say("CEA", d, s, len(b), b[:200])
    except Exception as e: say("CEA", d, "FAIL", repr(e))
try:
    s, b = get("https://cea.nic.in/?lang=en"); h = b.decode("utf8", "ignore")
    say("CEA home apis", sorted(set(re.findall(r'["\'](/api/[^"\']+|https://cea\.nic\.in/api/[^"\']+)', h)))[:60])
    say("CEA links", sorted(set(re.findall(r'href=["\']([^"\']*(?:psp|PSP|power-supply|energy|executive|monthly)[^"\']*)', h)))[:40])
except Exception as e: say("CEA home FAIL", repr(e))
open(os.path.join(outdir, "report.md"), "w").write("\n\n".join(out))
