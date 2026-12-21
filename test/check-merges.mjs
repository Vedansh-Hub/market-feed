// Lists every merge the company-deal rule (in docs/index.html) would make on
// real headlines from the live archive, so each can be checked by eye.
//   node test/check-merges.mjs [pages]   (100 headlines per page, ~1 page/s)
import { readFile } from "node:fs/promises";
const html = await readFile("docs/index.html", "utf8");
const i = html.indexOf("  const STOP = new Set"), j = html.indexOf("  function regroup()");
const R = new Function(html.slice(i, j) + "; return { keyWords, SAME_WINDOW, SAME_MIN_WORDS, SAME_OVERLAP, DEAL_WORDS, DEAL_MIN_WORDS, DEAL_OVERLAP, distinctWords };")();
const PAGES = +process.argv[2] || 60;
const items = []; let after = null;
for (let p = 0; p < PAGES; p++) {
  const u = new URL("https://api.mktflash.in/archive"); u.searchParams.set("until", new Date().toISOString()); if (after) u.searchParams.set("after", JSON.stringify(after));
  const res = await fetch(u, { headers: { Origin: "https://mktflash.in" } }); if (!res.ok) { console.log("archive answered", res.status); break; }
  const d = await res.json(); items.push(...d.items); after = d.after; if (!after) break;
  await new Promise(r => setTimeout(r, 1100));
}
const all = items.filter(it => !it.dateOnly).map(it => ({ ...it, date: new Date(it.published), words: R.keyWords(it.title), deal: R.DEAL_WORDS.test(it.title) })).sort((a, b) => a.date - b.date);
console.log(`${all.length} headlines from ${all[0]?.published} to ${all.at(-1)?.published}`);
const firsts = []; let main = 0, deal = 0;
for (const it of all) {
  let best = null, bestScore = 0, how = "";
  for (let k = firsts.length - 1; k >= 0; k--) { const f = firsts[k]; if (it.date - f.date > R.SAME_WINDOW) break; if (f.siteSet.has(it.site)) continue;
    const fw = new Set(f.words); const sh = it.words.filter(w => fw.has(w)).length; const sc = sh / (it.words.length + f.words.length - sh);
    if (sh >= R.SAME_MIN_WORDS && sc >= R.SAME_OVERLAP && sc > bestScore) { best = f; bestScore = sc; how = "main"; } }
  if (!best && it.deal) for (let k = firsts.length - 1; k >= 0; k--) { const f = firsts[k]; if (it.date - f.date > R.SAME_WINDOW) break; if (!f.deal || f.siteSet.has(it.site)) continue;
    const fw = new Set(f.words); const sw = it.words.filter(w => fw.has(w)); const sc = sw.length / (it.words.length + f.words.length - sw.length);
    if (R.distinctWords(sw).length >= R.DEAL_MIN_WORDS && sc >= R.DEAL_OVERLAP && sc > bestScore) { best = f; bestScore = sc; how = "deal"; } }
  if (best) { best.siteSet.add(it.site); if (how === "deal") { deal++; console.log(`DEAL MERGE (${bestScore.toFixed(2)})\n   ${best.site}: ${best.title}\n   ${it.site}: ${it.title}`); } else main++; }
  else { it.siteSet = new Set([it.site]); firsts.push(it); }
}
console.log(`\nmerges by the main rule: ${main} | extra merges by the deal rule: ${deal}`);
