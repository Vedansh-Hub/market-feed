# Round 6 (20 Dec): Vahan monthly table params, PPAC flash-report archive, CEA monthly power-supply PDFs.
import re, sys, json, urllib.request, urllib.parse
UA = {"User-Agent": "Mozilla/5.0 (compatible; MKTFlashCheck/1.0)", "Accept": "application/json, text/html, */*", "X-Requested-With": "XMLHttpRequest"}
out = []
def get(u, t=40):
    r = urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=t); return r.status, r.read()
def say(*a): out.append(" ".join(str(x) for x in a))
P = "https://analytics.parivahan.gov.in/analytics/publicdashboard/vahandashboard/durationWiseRegistrationTable?"
base = dict(stateCode="", rtoCode="0", toYear="2026", fromYear="2025", vehicleClasses="", vehicleMakers="", vehicleSubCategories="", vehicleEmissions="", vehicleFuels="", timePeriod="3", vehicleCategoryGroup="", evType="", vehicleStatus="", vehicleOwnerType="", fitnessCheck="", vehicleType="", archiveTypeAC="", archiveTypeANC="", archiveTypePA="", archiveTypeTA="", archiveTypeNA="")
for extra in [{}, {"calendarType": "1"}, {"calendarType": "C"}, {"timePeriod": "M"}, {"fromYear": "2026"}, {"calendarType": "1", "fromYear": "2024"}, {"calendarType": "1", "vehicleFuels": "ELECTRIC(BOV)"}]:
    q = {**base, **extra}
    try: s, b = get(P + urllib.parse.urlencode(q)); say("DUR", extra, s, b[:1500])
    except Exception as e: say("DUR", extra, "FAIL", repr(e), getattr(e, "read", lambda: b"")()[:200])
try:
    s, b = get("https://analytics.parivahan.gov.in/analytics/publicdashboard/vahan"); h = b.decode("utf8", "ignore")
    i = h.find("function loadTable"); say("\nLOADTABLE", h[i:i+3500])
    i = h.find("switchTable"); j = h.find("function switchTable"); say("\nSWITCH", h[j:j+1500])
    for m in list(re.finditer(r"loadTable\(", h))[:6]: say("\nCALL", h[max(0, m.start()-400):m.start()+300])
except Exception as e: say("VAHAN FAIL", repr(e))
for u in ["https://ppac.gov.in/archives/reports", "https://ppac.gov.in/archives/reports?page=1", "https://ppac.gov.in/archives/impnews"]:
    try:
        s, b = get(u); h = b.decode("utf8", "ignore")
        links = re.findall(r'href=["\']([^"\']+\.pdf[^"\']*)', h)
        say(f"\nPPAC {u}: {s} {len(links)} pdf links: {[l for l in links if re.search('flash|FLASH|Flash|Consum|consum', l)][:60]}")
        say("text:", re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", h))[2000:4500])
    except Exception as e: say(f"\nPPAC {u}: FAIL {e!r}")
for u in ["https://cea.nic.in/power-supply-position/?lang=en", "https://cea.nic.in/psp-energy/?lang=en", "https://cea.nic.in/monthly-reports/?lang=en", "https://cea.nic.in/gm-division-reports/?lang=en", "https://cea.nic.in/executive-summary-report/?lang=en"]:
    try:
        s, b = get(u); h = b.decode("utf8", "ignore")
        links = sorted(set(re.findall(r'(?:href|src)=["\']([^"\']*(?:PSP|psp|Energy|power_supply)[^"\']*)', h)))
        say(f"\nCEA {u}: {s} {len(h)} {links[:50]}")
    except Exception as e: say(f"\nCEA {u}: FAIL {e!r}")
try:
    s, b = get("https://cea.nic.in/?lang=en"); h = b.decode("utf8", "ignore")
    say("\nCEA menu links:", sorted(set(l for l in re.findall(r'href=["\']([^"\']+)', h) if re.search(r"supply|psp|report|executive", l, re.I)))[:80])
except Exception as e: say("CEA home FAIL", repr(e))
open(sys.argv[1], "w").write("# Round 6\n" + "\n".join(out) + "\n")
