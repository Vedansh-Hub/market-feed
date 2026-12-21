# Round 9 (20 Dec, owner: "too little data"): what's inside the new reachable sources.
import urllib.parse
import sys, re, json, urllib.request, html
UA = {"User-Agent": "Mozilla/5.0 (compatible; MKTFlashCheck/1.0)", "Accept": "*/*"}
out = []
def get(u, n=3_000_000):
    try:
        r = urllib.request.urlopen(urllib.request.Request(u, headers={**UA, **({"Origin": "https://mktflash.in"} if "api.mktflash.in" in u else {})}), timeout=30)
        return r.status, r.headers.get("content-type"), r.read(n)
    except Exception as e:
        return 0, str(e), b""
def text(b): return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", re.sub(r"(?is)<(script|style).*?</\1>", " ", b.decode("utf8", "ignore")))))
def sec(t): out.append("\n## " + t)
# 1 RBI RSS: every item title + date
sec("RBI press RSS items")
s, ct, b = get("https://rbi.org.in/pressreleases_rss.xml")
for m in re.finditer(rb"<item>.*?<title>(.*?)</title>.*?<pubDate>(.*?)</pubDate>", b, re.S):
    out.append("- " + m.group(2).decode()[:16] + " | " + re.sub(r"<!\[CDATA\[|\]\]>", "", m.group(1).decode("utf8", "ignore"))[:140])
sec("RBI RSS: money market / WSS snippets")
t = text(b)
for k in ["Money Market Operations", "Weekly Statistical Supplement", "Scheduled Banks", "Call Money", "Foreign Exchange Reserves", "Liquidity"]:
    i = t.find(k); out.append(f"- {k}: " + (t[i:i+700] if i >= 0 else "not found"))
# 2 PPAC crude page tables
sec("PPAC international crude prices page (tables)")
s, ct, b = get("https://ppac.gov.in/prices/international-prices-of-crude-oil")
t = text(b); i = t.find("Indian Basket", t.find("Who's Who")); out.append(t[i:i+1500])
for l in sorted(set(re.findall(rb'href="([^"]+\.(?:pdf|xlsx?)[^"]*)"', b)))[:40]: out.append("- link " + l.decode())
# 3 PPAC what's new (ICB daily?)
sec("PPAC what's new links")
s, ct, b = get("https://ppac.gov.in/whats-new")
for m in re.finditer(rb'href="([^"]+)"[^>]*>([^<]{5,140})<', b):
    if re.search(rb"download|pdf|xls", m.group(1), re.I): out.append("- " + m.group(2).decode("utf8","ignore").strip() + " | " + m.group(1).decode())
# 4 eaindustry (WPI + core)
sec("eaindustry.nic.in")
s, ct, b = get("https://eaindustry.nic.in/")
out.append(f"{s} {ct} {len(b)}"); out.append(text(b)[:1500])
for l in sorted(set(re.findall(rb'href="([^"]+\.(?:pdf|xlsx?)[^"]*)"', b)))[:30]: out.append("- link " + l.decode())
# 5 IEX RTM text
sec("IEX RTM")
s, ct, b = get("https://www.iexindia.com/market-data/real-time-market/market-snapshot")
t = text(b); i = t.find("MCP"); out.append(t[i-200:i+800])
# 6 Vahan categories + fuel labels
for name in ["categoriesdonutchart", "fueltypedonutchart"]:
    sec("Vahan " + name)
    s, ct, b = get("https://analytics.parivahan.gov.in/analytics/publicdashboard/vahandashboard/" + name)
    try:
        j = json.loads(b); out += [f"- {l}: {d}" for l, d in zip(j["labels"], j["data"])]
    except Exception as e: out.append(str(e) + str(b[:200]))
# 7 MKT Flash PIB store: monthly data releases we already have
sec("PIB store search (our own /pib?q=)")
for q in ["Consumer Price Index", "Index of Industrial Production", "Eight Core", "Wholesale Price", "merchandise exports", "freight loading", "coal production", "air traffic", "GST collection", "cargo traffic"]:
    s, ct, b = get("https://api.mktflash.in/pib?q=" + urllib.parse.quote(q))
    try:
        j = json.loads(b); out.append(f"- '{q}': total {j.get('total')} · " + " ; ".join(f"{x.get('day')} {x.get('title','')[:90]}" for x in (j.get('items') or [])[:4]))
    except Exception as e: out.append(f"- '{q}': {s} {b[:120]}")
# 8 CCIL data pages
sec("CCIL money market + govt securities pages")
for u in ["https://www.ccilindia.com/web/ccil/money-market-summary", "https://www.ccilindia.com/web/ccil/government-securities", "https://www.ccilindia.com/web/ccil/usd-inr"]:
    s, ct, b = get(u); t = text(b); out.append(f"- {u} {s} {len(b)}: " + t[t.find("Data &"):][:10] + " … " + t[-1200:-200])
# 9 AAI / MoCA monthly traffic
sec("AAI traffic news page")
s, ct, b = get("https://www.aai.aero/en/business-opportunities/aai-traffic-news")
for l in sorted(set(re.findall(rb'href="([^"]+)"', b)))[:60]: out.append("- " + l.decode("utf8","ignore"))
import urllib.parse
open(sys.argv[1], "w").write("# Round 9 (20 Dec)\n" + "\n".join(out) + "\n")
