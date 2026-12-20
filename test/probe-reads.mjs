// Must reads (19 Dec): tries every route in test/reads-sites.json from GitHub's servers and writes
// a report (test/reads-probe-result.md). feed = read with our RSS reader; page = pick article links
// out of a section page. For each working route, the first 2 articles are opened to look for
// paywall signs (schema.org isAccessibleForFree, content tier, "subscribe to read" wording).
//   node test/probe-reads.mjs [list.json] [out.md]
import { readFile, writeFile } from "node:fs/promises";
import { parseFeed } from "../worker/worker.js";

const list = process.argv[2] || "test/reads-sites.json", out = process.argv[3] || "test/reads-probe-result.md";
const { sites } = JSON.parse(await readFile(list, "utf8"));
const UA = "Mozilla/5.0 (compatible; MKTFlashCheck/1.0)";
const now = Date.now(), DAY = 864e5;
const ist = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", hour12: false });
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function get(url) {
  const t0 = Date.now();
  const res = await fetch(url, { headers: { "User-Agent": UA, "Accept-Language": "en" }, redirect: "follow", signal: AbortSignal.timeout(20000) });
  const text = await res.text();
  return { status: res.status, text, ms: Date.now() - t0, final: res.url };
}
const robotsCache = new Map();
async function robotsBlocks(url) {
  const u = new URL(url);
  if (!robotsCache.has(u.host)) {
    let rules = [];
    try {
      const r = await get(`${u.origin}/robots.txt`);
      if (r.status === 200) {
        let mine = false;
        for (const line of r.text.split(/\r?\n/)) {
          const [k, ...v] = line.split(":"); const key = k.trim().toLowerCase(), val = v.join(":").trim();
          if (key === "user-agent") mine = val === "*";
          else if (mine && key === "disallow" && val) rules.push(val);
        }
      }
    } catch {}
    robotsCache.set(u.host, rules);
  }
  const path = u.pathname + u.search;
  return robotsCache.get(u.host).find(r => path.startsWith(r.replace(/\*.*$/, ""))) || null;
}
const decode = s => s.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#0?39;|&rsquo;|&#8217;/g, "’").replace(/&quot;|&#8220;|&#8221;|&ldquo;|&rdquo;/g, "\"").replace(/&nbsp;/g, " ").replace(/&#\d+;/g, "").replace(/\s+/g, " ").trim();
function pageLinks(html, base) {
  const host = new URL(base).host.replace(/^www\./, ""), seen = new Set(), links = [];
  for (const m of html.matchAll(/<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    let u; try { u = new URL(m[1], base); } catch { continue; }
    if (!u.host.replace(/^www\./, "").endsWith(host)) continue;
    const text = decode(m[2]); const slug = u.pathname.split("/").filter(Boolean).pop() || "";
    if (text.length < 30 || text.length > 220 || (slug.match(/-/g) || []).length < 3) continue;
    const key = u.origin + u.pathname; if (seen.has(key)) continue;
    seen.add(key); links.push({ title: text, link: key });
  }
  return links;
}
function paywallSigns(html) {
  const s = [];
  if (/"isAccessibleForFree"\s*:\s*"?(false|False)"?/.test(html)) s.push("isAccessibleForFree=false");
  if (/"isAccessibleForFree"\s*:\s*"?(true|True)"?/.test(html)) s.push("isAccessibleForFree=true");
  const tier = /content[_-]tier["']?\s*(?:content=|:)\s*["']([a-z-]+)/i.exec(html); if (tier) s.push(`tier=${tier[1]}`);
  if (/subscribe to (read|continue|unlock)|subscribers only|premium (story|article)|already a subscriber|this (story|article) is for subscribers/i.test(decode(html.slice(0, 400000)))) s.push("subscribe-words");
  return s;
}

const report = [`# Must reads: site probe (${new Date().toISOString().slice(0, 16)} UTC, from GitHub)\n`];
const summary = [];
for (const s of sites) {
  report.push(`\n## ${s.site} (${s.group}${s.paywall ? ", known paywall" : ""})`);
  let best = null;
  // {home: url} = find the site's own feeds from its home page (<link rel="alternate">), else try /feed/; the
  // home page itself is also tried as a page route.
  const routes = [];
  for (const r of s.routes) {
    if (!r.home) { routes.push(r); continue; }
    try {
      const g = await get(r.home), base = g.final || r.home, found = [];
      for (const m of g.text.matchAll(/<link\b[^>]*>/gi)) {
        const tag = m[0];
        if (!/rel=["']?alternate/i.test(tag) || !/(rss|atom)\+xml/i.test(tag)) continue;
        const h = /href=["']([^"']+)/i.exec(tag)?.[1]; if (!h) continue;
        try { const u = new URL(h.replace(/&amp;/g, "&"), base).href; if (!found.includes(u) && !/comments/i.test(u)) found.push(u); } catch {}
      }
      report.push(`\nHome ${r.home}: HTTP ${g.status}, feeds found on the page: ${found.length ? found.slice(0, 3).join(" , ") : "none"}`);
      for (const f of found.slice(0, 3)) routes.push({ feed: f });
      if (!found.length) routes.push({ feed: new URL("/feed/", base).href });
      routes.push({ page: base });
    } catch (e) { report.push(`\nHome ${r.home}: error ${e.message}`); }
  }
  for (const r of routes) {
    const url = r.feed || r.page, kind = r.feed ? "feed" : "page";
    const row = { kind, url };
    try {
      row.robots = await robotsBlocks(url);
      const g = await get(url); row.status = g.status; row.ms = g.ms; row.kb = Math.round(g.text.length / 1024);
      let items = [];
      if (kind === "feed") {
        items = parseFeed(g.text, { site: s.site, section: "Reads", url }).map(x => ({ title: x.title, link: x.link, published: x.published, summary: x.summary }));
        if (!items.length && /<entry\b/i.test(g.text)) { row.atom = true; // Atom feed (our live reader only reads RSS)
          items = [...g.text.matchAll(/<entry\b[\s\S]*?<\/entry>/gi)].map(m => ({ title: decode((/<title[^>]*>([\s\S]*?)<\/title>/i.exec(m[0]) || [])[1] || "").replace(/^<!\[CDATA\[|\]\]>$/g, ""),
            link: (/<link[^>]*href=["']([^"']+)/i.exec(m[0]) || [])[1], published: (/<(?:published|updated)>([^<]+)/i.exec(m[0]) || [])[1],
            summary: decode((/<(?:summary|content)[^>]*>([\s\S]*?)<\/(?:summary|content)>/i.exec(m[0]) || [])[1] || "") })); }
        const dated = items.filter(x => x.published).map(x => Date.parse(x.published));
        row.week = dated.filter(t => now - t < 7 * DAY).length; row.day = dated.filter(t => now - t < DAY).length;
        row.newest = dated.length ? Math.round((now - Math.max(...dated)) / 3600000) : null;
        row.withSummary = items.filter(x => (x.summary || "").length > 60).length;
      } else items = pageLinks(g.text, g.final || url);
      row.items = items.length;
      row.ok = g.status === 200 && items.length > 0 && (kind === "page" || row.newest !== null);
      row.sample = items.slice(0, 8);
      if (row.ok) {
        row.paywall = [];
        for (const it of items.slice(0, 2)) {
          if (!it.link) continue;
          try { const a = await get(it.link); row.paywall.push(`${a.status} ${paywallSigns(a.text).join(",") || "no signs"}`); } catch (e) { row.paywall.push(`err ${e.message}`); }
          await sleep(500);
        }
      }
      if (!items.length) row.head = decode(g.text.slice(0, 600)).slice(0, 200);
    } catch (e) { row.error = e.message; }
    report.push(`\n**${row.ok ? "OK" : "FAIL"} · ${kind}${row.atom ? " (Atom)" : ""}** ${url}  \nHTTP ${row.status ?? "-"} · ${row.items ?? "-"} items${kind === "feed" && row.ok ? ` · ${row.day} in 24 h · ${row.week} in 7 days · newest ${row.newest} h ago · ${row.withSummary} with a summary` : ""} · ${row.ms ?? "-"} ms ${row.kb ?? "-"} KB${row.robots ? ` · robots.txt disallows (${row.robots})` : ""}${row.error ? ` · error: ${row.error}` : ""}`);
    if (row.paywall) report.push(`  \nArticle check: ${row.paywall.join(" | ")}`);
    if (row.head) report.push(`  \nStarts: ${row.head}`);
    for (const it of row.sample || []) report.push(`\n- ${it.published ? ist.format(new Date(it.published)) + " · " : ""}${it.title.slice(0, 120)}`);
    if (row.ok && (!best || (row.week ?? 0) > (best.week ?? -1))) best = row;
    await sleep(800);
  }
  summary.push(`| ${s.site} | ${s.group} | ${best ? `${best.kind}${best.kind === "feed" ? ` (${best.week}/week)` : ` (${best.items} links)`}` : "**none works**"} | ${best?.paywall?.join("; ") || "-"} |`);
}
const head = `\n## Summary\n\n| Site | Group | Best route | First 2 articles (HTTP + paywall signs) |\n|---|---|---|---|\n${summary.join("\n")}\n`;
report.splice(1, 0, head);
await writeFile(out, report.join("\n") + "\n");
console.log(report.join("\n"));
