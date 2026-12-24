// Which news sitemaps does each live-feed site offer? (a news sitemap lists every story of the last ~2 days, all sections)
// Run on GitHub: workflow "Probe feeds" from this branch, file = test/site-sitemaps.mjs.
const UA = "Mozilla/5.0 (compatible; MKTFlashCheck/1.0)";
const SITES = {
  "CNBC-TV18": "www.cnbctv18.com", "Economic Times": "economictimes.indiatimes.com", "Livemint": "www.livemint.com",
  "Business Standard": "www.business-standard.com", "BusinessLine": "www.thehindubusinessline.com", "The Hindu": "www.thehindu.com",
  "Business Today": "www.businesstoday.in", "Times of India": "timesofindia.indiatimes.com", "CNBC (US)": "www.cnbc.com",
  "Financial Times": "www.ft.com", "ThePrint": "theprint.in", "NDTV Profit": "www.ndtvprofit.com", "ET Now": "www.etnownews.com",
  "ETEnergyWorld": "energy.economictimes.indiatimes.com", "ETBFSI": "bfsi.economictimes.indiatimes.com", "ETInfra": "infra.economictimes.indiatimes.com",
  "ETRealty": "realty.economictimes.indiatimes.com", "ETRetail": "retail.economictimes.indiatimes.com", "ETTelecom": "telecom.economictimes.indiatimes.com",
  "ETPharma": "pharma.economictimes.indiatimes.com", "ETGovernment": "government.economictimes.indiatimes.com",
  "Mercom India": "www.mercomindia.com", "Inc42": "inc42.com", "PV Magazine India": "www.pv-magazine-india.com", "MediaNama": "www.medianama.com",
  "Renewable Watch": "renewablewatch.in", "Powerline": "powerline.net.in", "Defense News": "www.defensenews.com", "India Mining Review": "www.indiaminingreview.com",
  "T&D India": "www.tndindia.com", "Indian Infrastructure": "indianinfrastructure.com", "Mining Technology": "www.mining-technology.com",
  "Mining.com": "www.mining.com", "Indian Express": "indianexpress.com", "Financial Express": "www.financialexpress.com",
  "RBI": "www.rbi.org.in", "SEBI": "www.sebi.gov.in",
};
const get = async u => { try { const r = await fetch(u, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(25000) }); return { s: r.status, t: r.ok ? await r.text() : "" }; } catch (e) { return { s: e.name, t: "" }; } };
const GUESS = ["/news-sitemap.xml", "/news_sitemap.xml", "/sitemap-news.xml", "/sitemap_news.xml", "/sitemap/news.xml", "/sitemap.xml"];
const lines = await Promise.all(Object.entries(SITES).map(async ([site, host]) => {
  const out = [`\n### ${site}`], rb = await get(`https://${host}/robots.txt`);
  const maps = [...rb.t.matchAll(/^\s*sitemap:\s*(\S+)/gim)].map(m => m[1]);
  out.push(`robots ${rb.s}; sitemaps ${maps.length}: ${maps.slice(0, 25).join(" ")}`);
  const cand = [...new Set([...maps.filter(u => /news|latest|today|google/i.test(new URL(u, "https://" + host).pathname)), ...GUESS.map(p => `https://${host}${p}`)])].slice(0, 16);
  for (const u of cand) {
    const r = await get(u);
    if (r.s !== 200) { out.push(`  ${r.s} ${u}`); continue; }
    const subs = /<sitemapindex/i.test(r.t) ? [...r.t.matchAll(/<loc>\s*(?:<!\[CDATA\[)?\s*([^<\]\s]+)/gi)].map(m => m[1]) : null;
    const locs = [...r.t.matchAll(/<url>[\s\S]*?<\/url>/gi)].length, news = [...r.t.matchAll(/<news:publication_date>\s*(?:<!\[CDATA\[)?\s*([^<\]]+)/gi)].map(m => Date.parse(m[1])).filter(Number.isFinite).sort();
    out.push(`  200 ${u} ${Math.round(r.t.length / 1024)} KB urls ${locs} news ${news.length}${news.length ? ` oldest ${new Date(news[0]).toISOString()} newest ${new Date(news.at(-1)).toISOString()}` : ""}${subs ? ` INDEX of ${subs.length}: ${subs.slice(0, 6).join(" ")} … ${subs.slice(-3).join(" ")}` : ""}`);
  }
  return out.join("\n");
}));
console.log(lines.join("\n"));
