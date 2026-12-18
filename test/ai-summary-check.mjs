// Real check of the two Opus extras (run in GitHub Actions, workflow "Important AI check", models =
// "summary-check"; needs the ANTHROPIC_API_KEY secret; costs ~20-40 cents):
//  1. article summaries: the newest red headlines on the live feed → read the article page → Opus summary
//  2. the importance guide: a first version written from the owner's definition + the feed's ratings
//     (in a throwaway database here; the live one is written by the Worker).
//   ANTHROPIC_API_KEY=… node test/ai-summary-check.mjs
import { DatabaseSync } from "node:sqlite";
import { apiClient, fetchArticle, summarise, rewriteGuide, MODEL } from "../worker/rate.js";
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
  const s = text.length >= 500 ? await summarise(client, { title: it.title, site: it.site, link: it.link }, MODEL, async () => text).catch(e => "ERROR " + e.message) : null;
  if (s && !s.startsWith("ERROR")) ok++;
  console.log(`\n[${it.site}] ${it.title}\n  article text: ${text.length} chars${err ? " (" + err + ")" : ""} · ${Date.now() - t0} ms\n  → ${s || "(no summary)"}`);
}
console.log(`\nSummaries written: ${ok} of ${red.length}`);
console.log("\n=============== 2. FIRST IMPORTANCE GUIDE (draft) ===============");
const g = new DatabaseSync(":memory:");
const D1 = { prepare(sql) { const st = g.prepare(sql); let a = []; const o = { bind: (...x) => { a = x; return o; }, first: async () => st.all(...a)[0] ?? null, all: async () => ({ results: st.all(...a) }), run: async () => st.run(...a) }; return o; } };
g.exec("CREATE TABLE items (id TEXT PRIMARY KEY, published TEXT, json TEXT, text TEXT)");
const ins = g.prepare("INSERT OR IGNORE INTO items VALUES (?, ?, ?, '')");
for (const it of items) ins.run(it.id, new Date().toISOString(), JSON.stringify(it));
const t0 = Date.now();
const r = await rewriteGuide(D1, client, MODEL);
console.log(JSON.stringify(r), `${Date.now() - t0} ms\n`);
console.log(g.prepare("SELECT text FROM ai_guide ORDER BY v DESC LIMIT 1").get()?.text || "(none)");
