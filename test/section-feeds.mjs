// Like probe-feeds, but prints every story address of each feed in test/candidate-sections.json (one JSON line per feed).
import { readFile } from "node:fs/promises";
import { parseFeed } from "../worker/worker.js";
const { feeds } = JSON.parse(await readFile("test/candidate-sections.json", "utf8"));
await Promise.all(feeds.map(async f => {
  let o = { site: f.site, section: f.section, url: f.url };
  try { const r = await fetch(f.url, { headers: { "User-Agent": "Mozilla/5.0 (compatible; MKTFlashCheck/1.0)" }, signal: AbortSignal.timeout(25000) }); o.s = r.status; o.lm = r.headers.get("last-modified"); const x = await r.text(); o.final = r.url;
    const it = parseFeed(x, f); o.raw = (x.match(/<item\b/gi) || []).length; o.items = it.map(i => [i.link, i.title, i.published]);
    if (!it.length) o.rss = [...new Set([...x.matchAll(/https?:\/\/[^"'\s<>]*rss[^"'\s<>]*/gi)].map(m => m[0]))].slice(0, 150); }
  catch (e) { o.err = e.message; }
  console.log("F|" + JSON.stringify(o));
}));
