// One-off (20 Dec): can ET's free article pages be read (for AI summaries on /paper)? Writes tools/paper/et-articles.txt.
import fs from "node:fs";
import { articleText } from "../../worker/rate.js";
const html = fs.readFileSync("tools/paper/et-print-2026-12-20.html", "utf8");
const links = [...new Set([...html.matchAll(/https:\/\/economictimes\.indiatimes\.com\/[^"]*articleshow\/\d+\.cms/g)].map(m => m[0]))].slice(0, 8);
const out = [];
for (const ua of ["Mozilla/5.0 (compatible; MKTFlash/1.0; +https://mktflash.in)", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"]) {
  out.push("UA " + ua);
  for (const l of links) {
    try {
      const r = await fetch(l, { headers: { "User-Agent": ua }, redirect: "follow", signal: AbortSignal.timeout(10e3) });
      const h = await r.text(), t = articleText(h);
      out.push(`${r.status} html ${h.length} text ${t.length} paywall ${/isAccessibleForFree"\s*:\s*"?false/i.test(h)} | ${r.url.slice(0, 120)}\n   ${t.slice(0, 200)}`);
    } catch (e) { out.push("ERR " + e.message + " " + l); }
    await new Promise(r => setTimeout(r, 1500));
  }
}
fs.writeFileSync("tools/paper/et-articles.txt", out.join("\n"));
console.log(out.join("\n"));
