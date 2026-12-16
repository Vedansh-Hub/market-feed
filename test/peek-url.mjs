// Prints the start of any web address as GitHub's servers see it (for checking
// feeds/sitemaps this cloud machine can't reach).
//   node test/peek-url.mjs <url> [chars]          raw start of the page
//   node test/peek-url.mjs "<url> <url> …" titles  every headline of each feed, with IST time
// For a robots.txt it lists the Sitemap: lines.
import { parseFeed } from "../worker/worker.js";
const urls = process.argv[2].split(/\s+/).filter(Boolean), mode = process.argv[3] || "3000";
const ist = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", hour12: false });
for (const url of urls) {
  const res = await fetch(url, { headers: { "User-Agent": process.env.PEEK_UA || "Mozilla/5.0 (compatible; MKTFlashCheck/1.0)" } });
  const text = await res.text();
  console.log(`\n=== ${url}\nHTTP ${res.status} · ${res.headers.get("content-type")} · ${text.length} chars · etag ${res.headers.get("etag")} · last-modified ${res.headers.get("last-modified")} · cache ${res.headers.get("cache-control")}`);
  if (url.endsWith("robots.txt")) console.log(text.split("\n").filter(l => /sitemap/i.test(l)).join("\n"));
  else if (mode === "titles") {
    const items = parseFeed(text, { site: "", section: "", url });
    for (const it of items) console.log(`${it.published ? ist.format(new Date(it.published)) : "no date"} | ${it.title}${it.summary ? "  —  " + it.summary.slice(0, 140) : ""}`);
    console.log(`(${items.length} headlines)`);
  } else console.log(text.slice(0, +mode || 3000));
}
