// Prints the start of any web address as GitHub's servers see it (for checking
// feeds/sitemaps this cloud machine can't reach).
//   node test/peek-url.mjs <url> [chars]          raw start of the page
//   node test/peek-url.mjs "<url> <url> …" titles  every headline of each feed, with IST time
//   node test/peek-url.mjs <hub url> "find:<regex>"  matching headlines in a hub answer, with published/seen
// For a robots.txt it lists the Sitemap: lines.
import { parseFeed } from "../worker/worker.js";
const urls = process.argv[2].split(/\s+/).filter(Boolean), mode = process.argv[3] || "3000";
const ist = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", hour12: false });
for (const url of urls) {
  const res = await fetch(url, { headers: { "User-Agent": process.env.PEEK_UA || "Mozilla/5.0 (compatible; MKTFlashCheck/1.0)" } });
  const text = await res.text();
  console.log(`\n=== ${url}\nHTTP ${res.status} · ${res.headers.get("content-type")} · ${text.length} chars · etag ${res.headers.get("etag")} · last-modified ${res.headers.get("last-modified")} · cache ${res.headers.get("cache-control")}`);
  if (url.endsWith("robots.txt")) console.log(text.split("\n").filter(l => /sitemap/i.test(l)).join("\n"));
  else if (mode.startsWith("find:")) { // a hub answer: show headlines whose title matches, with their times
    const re = new RegExp(mode.slice(5), "i"); const d = JSON.parse(text);
    console.log(`hub code: ${d.code}`);
    for (const it of d.items || []) if (re.test(it.title)) console.log(`published ${it.published} | seen ${it.seen} | ${it.site} | ${it.title.slice(0, 70)}`);
  }
  else if (mode === "links") { // a section page: every same-site article link with its text, + path shapes
    const host = new URL(res.url || url).host, seen = new Map();
    for (const m of text.matchAll(/<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
      let u; try { u = new URL(m[1].replace(/&amp;/g, "&"), res.url || url); } catch { continue; }
      if (u.host !== host) continue;
      const t = m[2].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
      const k = u.origin + u.pathname;
      if (!seen.has(k) || (t.length > (seen.get(k) || "").length)) seen.set(k, t);
    }
    const shapes = {};
    for (const k of seen.keys()) { const sh = new URL(k).pathname.split("/").slice(0, 3).join("/"); shapes[sh] = (shapes[sh] || 0) + 1; }
    console.log("path shapes:", JSON.stringify(Object.entries(shapes).sort((a, b) => b[1] - a[1]).slice(0, 15)));
    for (const [k, t] of seen) if (t.length > 25) console.log(k, "|", t.slice(0, 110));
    console.log("ld+json blocks:", (text.match(/application\/ld\+json/g) || []).length, "· __NEXT_DATA__:", text.includes("__NEXT_DATA__"), "· feed links:", [...text.matchAll(/<link[^>]+type=["']application\/(?:rss|atom)\+xml["'][^>]*>/gi)].map(x => (x[0].match(/href=["']([^"']+)/) || [])[1]).join(" "));
  }
  else if (mode === "titles") {
    const items = parseFeed(text, { site: "", section: "", url });
    for (const it of items) console.log(`${it.published ? ist.format(new Date(it.published)) : "no date"} | ${it.title}${it.summary ? "  —  " + it.summary.slice(0, 140) : ""}`);
    console.log(`(${items.length} headlines)`);
  } else console.log(text.slice(0, +mode || 3000));
}
