// One-off probe (PIB thread, 19 Dec): can we read PIB's past days and release pages?
// Run on GitHub Actions (this cloud machine can't reach pib.gov.in).
const BASE = "https://www.pib.gov.in/allRel.aspx?reg=3&lang=1";
const UA = "Mozilla/5.0 (compatible; MKTFlash/1.0; +https://mktflash.in)";
const field = (html, name) => { const m = html.match(new RegExp(`name="${name.replace(/\$/g, "\\$")}"[^>]*value="([^"]*)"`)); return m ? m[1] : ""; };
const list = html => [...html.matchAll(/<h3 class='font104'>([^<]*)<\/h3>|PRID=(\d+)'[^>]*>([^<]*)<\/a>/g)].map(m => m[1] ? `## ${m[1]}` : `${m[2]} ${m[3].trim()}`);
const count = html => (html.match(/PRID=\d+/g) || []).length;
const shown = html => (html.match(/Displaying\s+(\d+)\s+Press Releases/) || [])[1];

const r0 = await fetch(BASE, { headers: { "User-Agent": UA } });
const html0 = await r0.text(), cookie = (r0.headers.getSetCookie?.() || []).map(c => c.split(";")[0]).join("; ");
console.log("today:", r0.status, count(html0), "releases; cookies:", cookie.slice(0, 80));
const keep = ["__VIEWSTATE", "__VIEWSTATEGENERATOR", "__EVENTVALIDATION", "__VIEWSTATEENCRYPTED", "ctl00$ContentPlaceHolder1$hydregionid", "ctl00$ContentPlaceHolder1$hydLangid", "ctl00$Bar1$ddlLang", "ctl00$Bar1$ddlregion"];
async function day(d, m, y, target) {
  const f = new URLSearchParams();
  for (const k of keep) f.set(k, field(html0, k));
  f.set("ctl00$Bar1$ddlLang", "1"); f.set("ctl00$Bar1$ddlregion", "3");
  f.set("__EVENTTARGET", target); f.set("__EVENTARGUMENT", "");
  f.set("ctl00$ContentPlaceHolder1$ddlMinistry", "0");
  f.set("ctl00$ContentPlaceHolder1$ddlday", String(d)); f.set("ctl00$ContentPlaceHolder1$ddlMonth", String(m)); f.set("ctl00$ContentPlaceHolder1$ddlYear", String(y));
  const t = Date.now();
  const r = await fetch(BASE, { method: "POST", body: f, headers: { "User-Agent": UA, "Content-Type": "application/x-www-form-urlencoded", Cookie: cookie, Referer: BASE } });
  const h = await r.text();
  return { status: r.status, n: count(h), shown: shown(h), ms: Date.now() - t, html: h };
}
for (const target of ["ctl00$ContentPlaceHolder1$ddlday", "ctl00$ContentPlaceHolder1$ddlYear", ""]) {
  const a = await day(17, 12, 2026, target);
  console.log(`17 Dec 2026 target=${target || "(none)"}: HTTP ${a.status}, ${a.n} links, page says ${a.shown}, ${a.ms} ms`);
}
for (const [d, m, y] of [[18, 12, 2026], [16, 12, 2026], [15, 9, 2026], [20, 9, 2026], [1, 1, 2025]]) {
  const a = await day(d, m, y, "ctl00$ContentPlaceHolder1$ddlday");
  console.log(`\n${d}/${m}/${y}: HTTP ${a.status}, ${a.n} links, page says ${a.shown}, ${a.ms} ms`);
  if (d === 18 || d === 15) console.log(list(a.html).slice(0, 40).join("\n"));
}
// A release page: time, text, ministry
const id = (html0.match(/PRID=(\d+)/) || [])[1];
for (const p of [id, "2351828"]) {
  const r = await fetch(`https://www.pib.gov.in/PressReleasePage.aspx?PRID=${p}`, { headers: { "User-Agent": UA } });
  const h = await r.text();
  console.log(`\n=== release ${p}: HTTP ${r.status}, ${h.length} chars`);
  console.log("posted:", (h.match(/Posted On:[^<]*/i) || [])[0], "|", (h.match(/ReleaseDateSubHeaddateTime[^>]*>([^<]*)/) || [])[1]);
  const ps = [...h.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/g)].map(m => m[1].replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").trim()).filter(x => x.length > 60);
  console.log(ps.slice(0, 4).join("\n---\n").slice(0, 1500));
  const i = h.indexOf("Posted On"); console.log("around posted:", h.slice(Math.max(0, i - 300), i + 300).replace(/\s+/g, " "));
}
