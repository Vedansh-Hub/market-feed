// Tries feeds and reports whether each works with our reader.
//   node test/probe-feeds.mjs                    -> the real feeds in worker/worker.js
//   node test/probe-feeds.mjs some-list.json     -> a list of candidates
// Add --detail to print a raw item from each feed. Exits with an error if a
// real feed fails, so GitHub shows a red mark.
import { readFile } from "node:fs/promises";
import { FEEDS, parseFeed } from "../worker/worker.js";
import { pageStories } from "../worker/lists.js";

const file = process.argv.slice(2).find(a => !a.startsWith("--"));
const detail = process.argv.includes("--detail");
const feeds = file
  ? JSON.parse(await readFile(file, "utf8")).feeds.map(f => ({ ...f, section: f.section || f.name }))
  : FEEDS;
const now = Date.now();

async function probe(f) {
  const r = { f };
  try {
    const t0 = Date.now();
    const res = await fetch(f.url, { headers: { "User-Agent": f.ua || "Mozilla/5.0 (personal RSS reader)", ...(f.headers || {}) }, signal: AbortSignal.timeout(20000) });
    r.ms = Date.now() - t0;
    r.status = res.status;
    r.changeCheck = !!(res.headers.get("etag") || res.headers.get("last-modified"));
    r.cache = ["cache-control", "age", "expires"].map(h => res.headers.get(h) ? `${h}: ${res.headers.get(h)}` : "").filter(Boolean).join("; ").slice(0, 120);
    const xml = await res.text();
    r.kb = Math.round(xml.length / 1024);
    const items = parseFeed(f.page ? JSON.stringify(pageStories(xml, f.url)) : xml, f);
    r.items = items.length;
    const dated = items.filter(x => x.published).map(x => Date.parse(x.published)).sort((a, b) => b - a);
    r.newestMin = dated.length ? Math.round((now - dated[0]) / 60000) : null;
    r.last24h = dated.filter(t => now - t < 864e5).length;
    r.future = dated.filter(t => t - now > 10 * 60000).length;
    r.dateOnly = items.filter(x => x.dateOnly).length;
    r.sample = items[0]?.title?.slice(0, 90) || "";
    if (!items.length) r.head = xml.slice(0, 160).replace(/\s+/g, " ");
    // A web page (not a feed) with "find": print the text around that pattern
    if (f.find) { const m = new RegExp(f.find, "i").exec(xml.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ")); r.head = `found: ${m ? m[0] : "(not found)"} | lang=${/lang="(\w+)/i.exec(xml)?.[1] || "?"} | title: ${(/<title>([^<]{0,90})/i.exec(xml)?.[1] || "").trim()}`; }
    if (items.length && !dated.length) r.rawDates = [...new Set([...xml.matchAll(/<(pubDate|dc:date|published|updated)[^>]*>([^<]{0,80})/gi)].map(m => m[0]))].slice(0, 3).join("  ");
    if (detail) r.allDates = [...xml.matchAll(/<item\b[\s\S]*?<\/item>/gi)].slice(0, 10).map(m => {
      const d = /<pubDate>([^<]*)<\/pubDate>/i.exec(m[0])?.[1] || "?"; const t = (/<title>(?:<!\[CDATA\[)?([^<\]]*)/i.exec(m[0])?.[1] || "").slice(0, 60);
      return `${d}  |  ${t}`; });
    if (detail) r.raw = (/<item\b[\s\S]*?<\/item>/i.exec(xml)?.[0] || "").replace(/\s+/g, " ").slice(0, 500);
  } catch (e) { r.error = e.message; }
  r.ok = r.status === 200 && ((r.items > 0 && !r.future && r.newestMin !== null) || (!!f.pick && r.items === 0 && /<urlset/.test(r.head || ""))); // a whole-site list can be empty just after midnight; // no readable dates counts as a failure
  return r;
}
const rows = await Promise.all(feeds.map(probe));
// A site that hiccups for a moment shouldn't email the owner: try failed feeds
// once more after 15 s and keep the second answer.
if (rows.some(r => !r.ok)) {
  await new Promise(res => setTimeout(res, 15000));
  await Promise.all(rows.map(async (r, i) => { if (!r.ok) { const again = await probe(r.f); if (again.ok) console.log(`(retry) ${r.f.site} — ${r.f.section} failed once, fine on the second try`); rows[i] = again; } }));
}

for (const r of rows) {
  console.log(`${r.ok ? "OK  " : "FAIL"} | ${r.f.site} — ${r.f.section} | HTTP ${r.status ?? "-"} | ${r.items ?? "-"} items | newest ${r.newestMin ?? "-"} min ago | ${r.last24h ?? "-"} in 24h${r.dateOnly ? ` | ${r.dateOnly} date-only` : ""}${r.future ? ` | ${r.future} IN THE FUTURE` : ""} | ${r.ms ?? "-"} ms ${r.kb ?? "-"} KB | "changed since?" ${r.changeCheck ? "yes" : "no"}`);
  console.log(`       ${r.f.url}`);
  if (r.cache) console.log(`       cache: ${r.cache}`);
  if (r.sample) console.log(`       e.g. "${r.sample}"`);
  if (r.error) console.log(`       error: ${r.error}`);
  if (r.head) console.log(`       starts: ${r.head}`);
  if (r.raw) console.log(`       raw item: ${r.raw}`);
  for (const d of r.allDates || []) console.log(`       date: ${d}`);
  if (r.rawDates !== undefined) console.log(`       dates we couldn't read: ${r.rawDates || "(no date tags at all)"}`);
}
// A feed that fails from here (GitHub) but that the live Worker reads fine
// is only a warning: some sites block GitHub's servers but not Cloudflare's.
let workerErrors = null;
if (!file) {
  try {
    const html = await readFile("docs/index.html", "utf8");
    const live = /const LIVE_URL = "([^"]*)"/.exec(html)?.[1];
    if (live) workerErrors = (await (await fetch(live, { signal: AbortSignal.timeout(20000) })).json()).errors || [];
  } catch {}
}
const failed = rows.filter(r => !r.ok);
const serious = failed.filter(r => !workerErrors || workerErrors.includes(`${r.f.site} ${r.f.section}`));
for (const r of failed) if (!serious.includes(r))
  console.log(`WARN | ${r.f.site} — ${r.f.section}: fails from GitHub, but the live Worker reads it fine`);
console.log(`\n${rows.length - failed.length} of ${rows.length} feeds OK${failed.length > serious.length ? `, ${failed.length - serious.length} only blocked from GitHub` : ""}`);
if (!file && serious.length) process.exitCode = 1;
