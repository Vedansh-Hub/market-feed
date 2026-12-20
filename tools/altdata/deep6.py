# Round 8 (20 Dec): CEA monthly power-supply-position listing + one ICR PDF's text.
import re, sys, subprocess, urllib.request
UA = {"User-Agent": "Mozilla/5.0 (compatible; MKTFlashCheck/1.0)", "Accept": "*/*"}
out = []; say = lambda *a: out.append(" ".join(str(x) for x in a))
def get(u, t=40):
    r = urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=t); return r.status, r.read(), r.headers.get("content-type")
for u in ["https://cea.nic.in/reports/dashboardView?headingId=107&subHeadingId=1003&subSubHeadingId=10010&title=Power%20Supply%20Position%20-%20Energy&lang=en"]:
    try:
        s, b, ct = get(u); h = b.decode("utf8", "ignore")
        say("PSP page", s, len(h), ct)
        say("links:", sorted(set(re.findall(r'(?:href|src|url)\s*[:=]\s*["\']([^"\']*(?:pdf|api|xls)[^"\']*)', h, re.I)))[:80])
        for m in list(re.finditer(r"ajax|fetch\(|api/", h))[:6]: say("ctx:", h[max(0, m.start()-200):m.start()+500].replace("\n", " "))
    except Exception as e: say("PSP FAIL", repr(e))
for u in ["https://cea.nic.in/api/dashboardReports?headingId=107&subHeadingId=1003&subSubHeadingId=10010&lang=en", "https://cea.nic.in/api/dashboardReports/list?subSubHeadingId=10010"]:
    try: s, b, ct = get(u); say("API", u, s, ct, b[:1500])
    except Exception as e: say("API", u, "FAIL", repr(e))
try:
    s, b, ct = get("https://ppac.gov.in/download.php?file=menu/1795436709_ICR_Oct26.pdf"); open("/tmp/i.pdf", "wb").write(b)
    t = subprocess.run(["pdftotext", "-layout", "-l", "4", "/tmp/i.pdf", "-"], capture_output=True, text=True).stdout
    say("ICR Oct26", len(b), "\n", t[:5000])
except Exception as e: say("ICR FAIL", repr(e))
open(sys.argv[1], "w").write("# Round 8\n" + "\n".join(out) + "\n")
