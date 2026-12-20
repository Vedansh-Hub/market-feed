# Alt-data research round 3 (19 Dec): download data files and show what's inside (first rows of every
# sheet / PDF text), and dig API addresses out of JavaScript-driven dashboards. Writes out/deep.md.
import re, io, sys, json, subprocess, urllib.request, urllib.parse
UA = {"User-Agent": "Mozilla/5.0 (compatible; MKTFlashCheck/1.0)", "Accept": "*/*"}
out = []
def get(u, t=40):
    r = urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=t)
    return r.read(), r.headers.get("content-type", "")
def sheets(name, u):
    out.append(f"\n## {name}\n{u}")
    try:
        b, ct = get(u); out.append(f"{len(b)} bytes, {ct}")
        import pandas as pd
        xs = pd.read_excel(io.BytesIO(b), sheet_name=None, header=None)
        for sn, df in list(xs.items())[:6]:
            df = df.dropna(how="all").dropna(axis=1, how="all")
            out.append(f"### sheet '{sn}' {df.shape}\n```\n{df.head(14).to_string(max_colwidth=28)[:3500]}\n...\n{df.tail(4).to_string(max_colwidth=28)[:1500]}\n```")
    except Exception as e: out.append(f"FAILED {e!r}")
def pdf(name, u):
    out.append(f"\n## {name}\n{u}")
    try:
        b, ct = get(u); open("/tmp/x.pdf", "wb").write(b)
        t = subprocess.run(["pdftotext", "-layout", "-l", "3", "/tmp/x.pdf", "-"], capture_output=True, text=True).stdout
        out.append(f"{len(b)} bytes\n```\n{t[:4500]}\n```")
    except Exception as e: out.append(f"FAILED {e!r}")
def apis(name, u):
    out.append(f"\n## {name} (API hunt)\n{u}")
    try:
        b, _ = get(u); s = b.decode("utf8", "ignore")
        found = set(re.findall(r"""["'`]((?:https?://[^"'`\s]*)?/?(?:api|api2|rest|ws|services?)/[A-Za-z0-9_./?=&{}-]{3,120})["'`]""", s))
        found |= set(re.findall(r"""(?:url|fetch|get|post)\s*[:(]\s*["'`]([^"'`\s]{6,160})["'`]""", s))
        js = [urllib.parse.urljoin(u, x) for x in re.findall(r"""<script[^>]+src=["']([^"']+)""", s)]
        out.append(f"scripts: {' | '.join(js[:25])}\nin page: {' | '.join(sorted(found)[:60])}")
        for j in js:
            if any(k in j for k in ("jquery", "bootstrap", "google", "gtag", "font")): continue
            try:
                jb, _ = get(j, 25); jt = jb.decode("utf8", "ignore")
                f2 = set(re.findall(r"""["'`]((?:https?://[^"'`\s]*)?/?(?:api|api2|rest|ws|services?)/[A-Za-z0-9_./?=&{}-]{3,120})["'`]""", jt))
                f2 |= set(re.findall(r"""(?:url|fetch|\.get|\.post)\s*[:(]\s*["'`]([^"'`\s]{6,160})["'`]""", jt))
                if f2: out.append(f"- {j} ({len(jb)} b): {' | '.join(sorted(f2)[:60])}")
            except Exception as e: out.append(f"- {j}: FAILED {e!r}")
    except Exception as e: out.append(f"FAILED {e!r}")
def raw(name, u, n=1500):
    out.append(f"\n## {name}\n{u}")
    try: b, ct = get(u); out.append(f"{len(b)} bytes {ct}\n```\n{b[:n].decode('utf8','ignore')}\n```")
    except Exception as e: out.append(f"FAILED {e!r}")
G = "https://tutorial.gst.gov.in/offlineutilities/gst_statistics/"
sheets("E-way bills FY26-27", G + "ewb-data-2026-27.xlsx")
sheets("E-way bills FY25-26", G + "ewb-data-2025-26.xlsx")
sheets("GST state collections FY26-27", G + "statewise_GST_collection_2026-27.xlsx")
sheets("PPAC consumption xls", "https://ppac.gov.in/consumption/1789369843_PT_Consumption_English.xls")
sheets("AMFI monthly Nov 2026", "https://portal.amfiindia.com/spages/amnov2026repo.xls")
sheets("RBI payment indicators", "https://rbidocs.rbi.org.in/rdocs/PSI/DOCs/PSIAPRIL20264698663F001B48E79616722DDB88CF38.XLSX")
pdf("PPAC flash report Nov 26", "https://ppac.gov.in/download.php?file=menu/1796124665_WEB_UPLOAD_FLASH_REPORT_NOV26.pdf")
apis("CEA home", "https://cea.nic.in/?lang=en")
apis("National Power Portal", "https://npp.gov.in/landing-home")
apis("Parivahan analytics", "https://analytics.parivahan.gov.in/analytics/publicdashboard/vahan")
apis("Civil aviation home", "https://www.civilaviation.gov.in/")
raw("eSankhyiki AI catalog", "https://esankhyiki.mospi.gov.in/ai-catalog.json", 4000)
raw("data.gov.in lists", "https://api.data.gov.in/lists?format=json&offset=0&limit=1", 1500)
open(sys.argv[1], "w").write("# Alt-data deep probe (from GitHub)\n" + "\n".join(out) + "\n")
print("\n".join(out)[:3000])
