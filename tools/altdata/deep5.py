# Round 7 (20 Dec): Vahan monthly table with a session cookie; CEA power-supply-position listing; PPAC report list.
import re, sys, json, urllib.request, urllib.parse, http.cookiejar
UA = {"User-Agent": "Mozilla/5.0 (compatible; MKTFlashCheck/1.0)", "Accept": "application/json, text/html, */*", "X-Requested-With": "XMLHttpRequest"}
out = []; say = lambda *a: out.append(" ".join(str(x) for x in a))
cj = http.cookiejar.CookieJar(); op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(cj))
def get(u, t=40, h=UA):
    r = op.open(urllib.request.Request(u, headers=h), timeout=t); return r.status, r.read()
V = "https://analytics.parivahan.gov.in/analytics/publicdashboard/"
try:
    s, b = get(V + "vahan"); say("cookies:", [c.name for c in cj])
    base = dict(stateCode="", rtoCode="0", toYear="2026", fromYear="2025", vehicleClasses="", vehicleMakers="", vehicleSubCategories="", vehicleEmissions="", vehicleFuels="", calendarType="3", timePeriod="1", vehicleCategoryGroup="", evType="", vehicleStatus="", vehicleOwnerType="", fitnessCheck="", vehicleType="", archiveTypeAC="", archiveTypeANC="", archiveTypePA="", archiveTypeTA="", archiveTypeNA="")
    for ex in [{}, {"timePeriod": "0"}, {"timePeriod": "2"}, {"timePeriod": "3"}, {"calendarType": "1", "timePeriod": "0"}, {"rtoCode": "", "timePeriod": ""}]:
        try: s, b = get(V + "vahandashboard/durationWiseRegistrationTable?" + urllib.parse.urlencode({**base, **ex}), h={**UA, "Referer": V + "vahan"}); say("DUR", ex, s, b[:1200])
        except Exception as e: say("DUR", ex, "FAIL", repr(e), getattr(e, "read", lambda: b"")()[-300:])
    h = b.decode("utf8", "ignore") if False else get(V + "vahan")[1].decode("utf8", "ignore")
    i = h.find("function getCommonParams"); say("\nPARAMS", h[i:i+2500])
    for nm in ["fromYear", "toYear", "yearType", "timePeriod"]:
        for m in list(re.finditer(r'(id|name)="%s"' % nm, h))[:2]: say(f"\nINPUT {nm}:", h[max(0, m.start()-200):m.start()+600].replace("\n", " "))
except Exception as e: say("VAHAN FAIL", repr(e))
try:
    s, b = get("https://cea.nic.in/?lang=en"); h = b.decode("utf8", "ignore")
    for m in re.finditer(r'<a[^>]+href=["\']([^"\']+)["\'][^>]*>\s*([^<]{3,80})</a>', h):
        if re.search(r"supply|PSP|Executive|Monthly|Energy", m.group(2), re.I): say("CEA link:", m.group(2).strip(), "->", m.group(1))
except Exception as e: say("CEA FAIL", repr(e))
try:
    s, b = get("https://ppac.gov.in/archives/reports"); h = b.decode("utf8", "ignore")
    links = re.findall(r'href=["\']([^"\']+\.pdf[^"\']*)', h)
    say("\nPPAC flash:", [l for l in links if re.search("flash", l, re.I)])
    say("\nPPAC ICR 2025-26:", [l for l in links if re.search(r"ICR|Industry_Consumption", l) and re.search(r"2025|2026|25|26", l)][:60])
except Exception as e: say("PPAC FAIL", repr(e))
open(sys.argv[1], "w").write("# Round 7\n" + "\n".join(out) + "\n")
