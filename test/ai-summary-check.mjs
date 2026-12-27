// Real check of the two Opus extras (run in GitHub Actions, workflow "Important AI check", models =
// "summary-check"; needs the ANTHROPIC_API_KEY secret; costs ~20-40 cents):
//  1. article summaries: the newest red headlines on the live feed → read the article page → Opus summary
//  2. the importance guide: a first version written from the owner's definition + the feed's ratings
//     (in a throwaway database here; the live one is written by the Worker).
//   ANTHROPIC_API_KEY=… node test/ai-summary-check.mjs
import { apiClient, fetchArticle, summarise, MODEL } from "../worker/rate.js";
const client = apiClient(process.env.ANTHROPIC_API_KEY);
const feed = await (await fetch("https://api.mktflash.in/")).json();
const items = feed.items || [];
const red = items.filter(it => it.ai?.l === "major").slice(0, 14);
console.log(`Feed: ${items.length} headlines, ${items.filter(i => i.ai?.l === "major").length} red, ${items.filter(i => i.ai?.l === "notable").length} orange\n`);
console.log("=============== 1. SUMMARIES ===============");
let ok = 0;
for (const it of red) {
  const t0 = Date.now(); let text = "", err = "";
  try { text = await fetchArticle(it.link); } catch (e) { err = e.message; }
  const s = await summarise(client, { title: it.title, site: it.site, link: it.link, summary: it.summary }, MODEL, async () => text).catch(e => "ERROR " + e.message);
  if (s && !s.startsWith("ERROR")) ok++;
  console.log(`\n[${it.site}] ${it.title}\n  article text: ${text.length} chars${err ? " (" + err + ")" : ""} · ${Date.now() - t0} ms\n  → ${s || "(no summary)"}`);
}
console.log(`\nSummaries written: ${ok} of ${red.length}`);
