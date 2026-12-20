# Round 10 (20 Dec): raw samples of the sources being built into Signals, so the readers can be written and tested.
import sys, os, urllib.request
UA = {"User-Agent": "Mozilla/5.0 (compatible; MKTFlashCheck/1.0)", "Accept": "*/*"}
d = sys.argv[1]; os.makedirs(d, exist_ok=True)
for name, u in [
    ("iex-dam.html", "https://www.iexindia.com/market-data/day-ahead-market/market-snapshot"),
    ("ibja.html", "https://ibjarates.com/"),
    ("nse-fiidii.json", "https://www.nseindia.com/api/fiidiiTradeReact"),
    ("rbi-rss.xml", "https://rbi.org.in/pressreleases_rss.xml"),
    ("vahan-cat.json", "https://analytics.parivahan.gov.in/analytics/publicdashboard/vahandashboard/categoriesdonutchart"),
    ("vahan-fuel.json", "https://analytics.parivahan.gov.in/analytics/publicdashboard/vahandashboard/fueltypedonutchart"),
]:
    try:
        r = urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=30)
        b = r.read(3_000_000); print(name, r.status, len(b))
    except Exception as e:
        b = ("ERROR " + str(e)).encode(); print(name, e)
    open(os.path.join(d, name), "wb").write(b)
