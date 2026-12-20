// Insights round 5 (20 Dec): for each live-feed site, read its home/section pages, list the article links,
// drop every link the live feed already gave us (our archive, last 8 days), and check how fresh the rest are
// (article page date). Report: test/offfeed-result.md.   node test/probe-offfeed.mjs
import { readFile, writeFile } from "node:fs/promises";
const UA = "Mozilla/5.0 (compatible; MKTFlashCheck/1.0)", DAY = 864e5, now = Date.now();
const sleep = ms => new Promise(r => setTimeout(r, ms));
const get = async (u, t = 20000) => { const r = await fetch(u, { headers: { "User-Agent": UA, "Accept-Language": "en" }, redirect: "follow", signal: AbortSignal.timeout(t) }); return { status: r.status, text: await r.text(), final: r.url }; };
const norm = u => { try { const x = new URL(u); return (x.host.replace(/^www\./, "") + x.pathname).replace(/\/+$/, "").replace(/\.cms$/, "").toLowerCase(); } catch { return ""; } };
const idOf = u => (/(\d{6,})/.exec(u) || [])[1];
const decode = s => s.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#x27;|&#0?39;|&rsquo;|&#8217;/g, "’").replace(/&quot;|&#8220;|&#8221;/g, "\"").replace(/&nbsp;/g, " ").replace(/&#\d+;/g, "").replace(/\s+/g, " ").trim();
// 1. Everything the live feed gave us in the last 8 days.
const known = new Set(), knownIds = new Set(), knownTitles = new Set();
let after = null, pages = 0, oldestSeen = null;
const from = new Date(now - 8 * DAY).toISOString();
while (pages < 120) {
  const u = `https://api.mktflash.in/archive?from=${encodeURIComponent(from)}${after ? "&after=" + encodeURIComponent(JSON.stringify(after)) : ""}`;
  let j; try { j = JSON.parse((await get(u)).text); } catch (e) { console.log("archive error", e.message); break; }
  for (const it of j.items || []) { known.add(norm(it.link)); const id = idOf(it.link || ""); if (id) knownIds.add(id); knownTitles.add((it.title || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().slice(0, 60)); oldestSeen = it.published; }
  pages++; if (!j.after || !(j.items || []).length) break; after = j.after; await sleep(1100);
}
console.log(`archive: ${known.size} links in ${pages} pages, back to ${oldestSeen}`);
const inFeed = (link, title) => known.has(norm(link)) || (idOf(link) && knownIds.has(idOf(link))) || knownTitles.has(title.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().slice(0, 60));
function links(html, base) {
  const host = new URL(base).host.replace(/^www\./, "").split(".").slice(-2).join("."), seen = new Set(), out = [];
  for (const m of html.matchAll(/<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    let u; try { u = new URL(m[1].replace(/&amp;/g, "&"), base); } catch { continue; }
    if (!u.host.replace(/^www\./, "").endsWith(host)) continue;
    const title = decode(m[2]), slug = u.pathname.split("/").filter(Boolean).pop() || "";
    if (title.length < 30 || title.length > 220 || (slug.match(/-/g) || []).length < 3) continue;
    const k = norm(u.href); if (seen.has(k)) continue; seen.add(k); out.push({ title, link: u.origin + u.pathname });
  }
  return out;
}
const dateOf = h => (/"datePublished"\s*:\s*"([^"]+)"/.exec(h) || /article:published_time"?\s+content="([^"]+)"/.exec(h) || /content="([^"]+)"\s+property="article:published_time"/.exec(h) || [])[1];
const { sites } = JSON.parse(await readFile("test/offfeed-sites.json", "utf8"));
const rep = [], sum = [];
for (const s of sites) {
  const all = new Map(); const notes = [];
  for (const p of s.pages) {
    try { const g = await get(p); const ls = links(g.text, g.final || p); notes.push(`${p} → HTTP ${g.status}, ${ls.length} article links`); for (const l of ls) if (!all.has(norm(l.link))) all.set(norm(l.link), l); }
    catch (e) { notes.push(`${p} → error ${e.message}`); }
    await sleep(900);
  }
  const list = [...all.values()], off = list.filter(l => !inFeed(l.link, l.title));
  // Freshness: open up to 8 off-feed articles.
  let fresh = 0, old = 0, nodate = 0, blocked = 0; const shown = [];
  for (const l of off.slice(0, 8)) {
    try { const a = await get(l.link, 15000); if (a.status !== 200) { blocked++; shown.push(`- (HTTP ${a.status}) ${l.title.slice(0, 110)}`); }
      else { const d = dateOf(a.text), t = d ? Date.parse(d) : NaN;
        if (isNaN(t)) nodate++; else if (now - t < 3 * DAY) fresh++; else old++;
        shown.push(`- ${isNaN(t) ? "no date" : Math.round((now - t) / 36e5) + " h old"} · ${l.title.slice(0, 110)}`); } }
    catch (e) { blocked++; shown.push(`- (error) ${l.title.slice(0, 110)}`); }
    await sleep(700);
  }
  const opened = Math.min(8, off.length);
  sum.push(`| ${s.site} | ${list.length} | ${list.length - off.length} | **${off.length}** | ${opened ? `${fresh}/${opened} fresh (<3 days), ${old} older, ${nodate} no date, ${blocked} blocked` : "-"} |`);
  rep.push(`\n## ${s.site}\n\n${notes.map(n => "- " + n).join("\n")}\n\nNot in our live feed: ${off.length} of ${list.length}. Sample (opened):\n\n${shown.join("\n") || "(none)"}\n\nOther not-in-feed titles:\n\n${off.slice(8, 20).map(l => "- " + l.title.slice(0, 110)).join("\n") || "(none)"}`);
}
const head = `# Insights round 5: articles on live-feed sites that never came through our feed (${new Date().toISOString().slice(0, 16)} UTC, from GitHub)\n\nLive feed archive used: ${known.size} links, last 8 days.\n\n| Site | Article links on its pages | Already in live feed | Not in feed | Freshness of up to 8 opened |\n|---|---|---|---|---|\n${sum.join("\n")}\n`;
await writeFile("test/offfeed-result.md", head + rep.join("\n") + "\n");
console.log(head);
