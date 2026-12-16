// Prints the start of any web address as GitHub's servers see it (for checking
// feeds/sitemaps this cloud machine can't reach). Usage: node test/peek-url.mjs <url> [chars]
// For a robots.txt it lists the Sitemap: lines.
const url = process.argv[2], chars = +process.argv[3] || 3000;
const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 (compatible; MKTFlashCheck/1.0)", "Accept-Encoding": "gzip" } });
const text = await res.text();
console.log(`HTTP ${res.status} · ${res.headers.get("content-type")} · ${text.length} chars · cache: ${res.headers.get("cache-control")}`);
if (url.endsWith("robots.txt")) console.log(text.split("\n").filter(l => /sitemap/i.test(l)).join("\n"));
else console.log(text.slice(0, chars));
