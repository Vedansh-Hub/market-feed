// Every story each live-feed site published in the last 48 hours, all sections (from its public news sitemaps), so it
// can be compared with our feed. Prints one gzip+base64 block. Workflow "Probe feeds", file = test/site-stories.mjs.
import { gzipSync } from "node:zlib";
const UA = "Mozilla/5.0 (compatible; MKTFlashCheck/1.0)", et = (h, n) => [`https://${h}.economictimes.indiatimes.com/jcms-sitemaps/${n || h}/48hours/sitemap-48hours.xml`];
const MAPS = {
  "CNBC-TV18": ["https://www.cnbctv18.com/commonfeeds/v1/cne/sitemap/google-news.xml"],
  "Economic Times": ["https://economictimes.indiatimes.com/etstatic/sitemaps/et/news/sitemap-today.xml", "https://economictimes.indiatimes.com/etstatic/sitemaps/et/news/sitemap-yesterday.xml"],
  "Livemint": ["https://www.livemint.com/sitemap/today.xml", "https://www.livemint.com/sitemap/yesterday.xml"],
  "Business Standard": ["https://www.business-standard.com/sitemap/news-sitemap.xml"],
  "Hindu BusinessLine": ["https://www.thehindubusinessline.com/sitemap/googlenews/all/all.xml"],
  "The Hindu": ["https://www.thehindu.com/sitemap/googlenews/all/all.xml"],
  "Business Today": ["https://www.businesstoday.in/rssfeeds/news-sitemap.xml"],
  "Times of India": ["https://timesofindia.indiatimes.com/sitemap/today", "https://timesofindia.indiatimes.com/sitemap/yesterday"],
  "CNBC (US)": ["https://www.cnbc.com/sitemap_news.xml"],
  "ThePrint": ["https://theprint.in/googlenews.xml"],
  "NDTV Profit": ["https://www.ndtvprofit.com/news_sitemap.xml"],
  "ET Now": ["https://www.etnownews.com/feeds/google-news-sitemap-etnow.xml"],
  "ETEnergyWorld": et("energy"), "ETBFSI": et("bfsi"), "ETInfra": et("infra"), "ETRealty": et("realty"), "ETRetail": et("retail"),
  "ETTelecom": et("telecom"), "ETPharma": et("pharma"), "ETGovernment": et("government"),
  "Mercom India": ["https://www.mercomindia.com/news-sitemap.xml"], "Inc42": ["https://inc42.com/news-sitemap.xml"],
  "Renewable Watch": ["https://renewablewatch.in/news-sitemap.xml"], "Powerline": ["https://powerline.net.in/news-sitemap.xml"],
  "Mining.com": ["https://www.mining.com/news-sitemap.xml"],
  "PV Magazine India": ["https://www.pv-magazine-india.com/sitemap_index.xml"], "MediaNama": ["https://www.medianama.com/sitemap_index.xml"],
  "Defense News": ["https://www.defensenews.com/sitemap_index.xml"], "T&D India": ["https://www.tndindia.com/sitemap_index.xml"],
  "India Mining Review": ["https://www.indiaminingreview.com/sitemap.xml"],
  "Indian Infrastructure": ["https://indianinfrastructure.com/sitemap.xml"],
};
const since = Date.now() - 48 * 36e5, val = (x, re) => { const m = x.match(re); return m ? m[1].replace(/<!\[CDATA\[|\]\]>/g, "").replace(/&amp;/g, "&").replace(/&#0?39;|&apos;/g, "'").replace(/&quot;/g, '"').trim() : ""; };
const get = async u => { const r = await fetch(u, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(40000) }); if (!r.ok) throw new Error("HTTP " + r.status); return r.text(); };
const out = {};
await Promise.all(Object.entries(MAPS).map(async ([site, urls]) => {
  const rows = new Map(), notes = [];
  const read = async (u, deep) => {
    let x; try { x = await get(u); } catch (e) { notes.push(`${u}: ${e.message}`); return; }
    if (/<sitemapindex/i.test(x)) {
      let subs = [...x.matchAll(/<sitemap>[\s\S]*?<\/sitemap>/gi)].map(m => ({ u: val(m[0], /<loc>([\s\S]*?)<\/loc>/i), t: Date.parse(val(m[0], /<lastmod>([\s\S]*?)<\/lastmod>/i)) }));
      if (subs.length > 4) subs = subs.filter(s => !/author|tag|category|image|video|page-|attachment|webstor/i.test(s.u)).sort((a, b) => (b.t || 0) - (a.t || 0)).slice(0, 3);
      if (deep < 2) for (const s of subs) await read(s.u, deep + 1);
      return;
    }
    let n = 0;
    for (const m of x.matchAll(/<url>[\s\S]*?<\/url>/gi)) {
      const loc = val(m[0], /<loc>([\s\S]*?)<\/loc>/i), title = val(m[0], /<(?:news|n):title>([\s\S]*?)<\/(?:news|n):title>/i);
      const d = val(m[0], /<(?:news|n):publication_date>([\s\S]*?)<\/(?:news|n):publication_date>/i) || val(m[0], /<lastmod>([\s\S]*?)<\/lastmod>/i), t = Date.parse(d);
      n++; if (!loc || !(t >= since)) continue;
      rows.set(loc, [loc, title, new Date(t).toISOString().slice(0, 16)]);
    }
    notes.push(`${u}: ${n}`);
  };
  for (const u of urls) await read(u, 0);
  out[site] = { notes, rows: [...rows.values()] };
}));
for (const [s, o] of Object.entries(out)) console.log(`${s}: ${o.rows.length} · ${o.notes.join(" · ")}`);
const b = gzipSync(JSON.stringify(out), { level: 9 }).toString("base64");
console.log("BEGIN"); for (let i = 0; i < b.length; i += 4000) console.log("B|" + b.slice(i, i + 4000)); console.log("END");
