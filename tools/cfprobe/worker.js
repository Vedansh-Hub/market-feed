// Temporary: can Cloudflare read these public news lists? Deployed for a minute by the "Probe feeds" workflow from a branch, then deleted.
const UA = "Mozilla/5.0 (compatible; MKTFlashCheck/1.0)";
const et = h => `https://${h}.economictimes.indiatimes.com/jcms-sitemaps/${h}/48hours/sitemap-48hours.xml`;
const URLS = ["https://economictimes.indiatimes.com/etstatic/sitemaps/et/news/sitemap-today.xml", "https://economictimes.indiatimes.com/etstatic/sitemaps/et/news/sitemap-yesterday.xml",
  "https://www.livemint.com/sitemap/today.xml", "https://www.livemint.com/sitemap/yesterday.xml", "https://www.business-standard.com/sitemap/news-sitemap.xml",
  "https://www.thehindubusinessline.com/sitemap/googlenews/all/all.xml", "https://www.businesstoday.in/rssfeeds/news-sitemap.xml",
  "https://timesofindia.indiatimes.com/staticsitemap/toi/news/sitemap-today-1.xml", "https://timesofindia.indiatimes.com/staticsitemap/toi/news/sitemap-today-2.xml",
  "https://www.mining.com/news-sitemap.xml", ...["energy", "bfsi", "infra", "realty", "retail", "telecom", "pharma", "government"].map(et)];
export default { async fetch() {
  const out = await Promise.all(URLS.map(async u => { const t = Date.now(); try {
    const r = await fetch(u, { headers: { "User-Agent": UA }, cache: "no-store", signal: AbortSignal.timeout(8000) }); const x = await r.text(), etag = r.headers.get("etag"), lm = r.headers.get("last-modified");
    let again = null; if (etag || lm) { const h = { "User-Agent": UA }; if (etag) h["If-None-Match"] = etag; if (lm) h["If-Modified-Since"] = lm; again = (await fetch(u, { headers: h, cache: "no-store", signal: AbortSignal.timeout(8000) })).status; }
    const d = [...x.matchAll(/<(?:news|n):publication_date>([\s\S]*?)<\//g)].map(m => Date.parse(m[1].replace(/<!\[CDATA\[|\]\]>/g, "").trim())).filter(Number.isFinite);
    return { u, s: r.status, kb: x.length >> 10, n: (x.match(/<url>/g) || []).length, newest: d.length ? new Date(Math.max(...d)).toISOString() : null, first: d.length ? new Date(d[0]).toISOString() : null, again, ms: Date.now() - t, age: r.headers.get("age"), cc: r.headers.get("cache-control"), head: x.slice(0, 60), one: (x.match(/<url>[\s\S]*?<\/url>/) || [""])[0].slice(0, 700) };
  } catch (e) { return { u, err: String(e) }; } }));
  return Response.json(out);
} };
