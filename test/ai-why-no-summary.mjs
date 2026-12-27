// Why did these headlines get no Highlights? Runs the Worker's own steps on each Important / Notable headline without a
// summary and says which one stopped it: page not opened, text too short, the AI's answer (SKIP…), or our own check.
//   node test/ai-why-no-summary.mjs [tries]     (workflow "Important AI check", models = why-no-summary, a few cents)
import { apiClient, fetchArticle, articleText, summarise, metaSentence } from "../worker/rate.js";
const TRIES = +process.argv[2] || 3, base = apiClient(process.env.ANTHROPIC_API_KEY);
const feed = await (await fetch("https://api.mktflash.in/")).json();
const hot = feed.items.filter(it => it.ai?.l === "major" || it.ai?.l === "notable"), items = hot.filter(it => !it.ai.s).slice(0, 12);
console.log(`${hot.length} Important / Notable, ${hot.filter(it => !it.ai.s).length} without Highlights`);
for (const it of items) {
  console.log(`\n### ${it.site} · ${it.title}\n${it.link}`);
  let html = "", text = "";
  try {
    const r = await fetch(it.link, { signal: AbortSignal.timeout(8e3), headers: { "User-Agent": "Mozilla/5.0 (compatible; MKTFlash/1.0; +https://mktflash.in)", Accept: "text/html,application/xhtml+xml" } });
    html = await r.text();
    text = articleText(html);
    const body = [...html.matchAll(/"articleBody"\s*:\s*"((?:[^"\\]|\\.)*)"/g)].map(m => m[1].length);
    console.log(`page: HTTP ${r.status} ${r.redirected ? "-> " + r.url : ""} · ${html.length} chars · articleBody ${body.join("/") || "none"} · <p> ${(html.match(/<p\b/gi) || []).length} · OUR TEXT ${text.length} chars`);
    console.log(`  starts: ${text.slice(0, 160)}\n  ends: ${text.slice(-120)}`);
  } catch (e) { console.log("page: ERROR " + e.message); }
  for (let i = 0; i < TRIES; i++) {
    const log = [];
    const client = { messages: { create: async (b, o) => {
      const r = await base.messages.create(b, o), out = r.content.filter(x => x.type === "text").map(x => x.text).join("").trim();
      log.push(`${b.tools ? "SEARCH" : "ARTICLE"} stop ${r.stop_reason}, ${r.usage?.output_tokens} tokens, dropped sentences ${out.split(/(?<=[.!?])\s+/).filter(metaSentence).length}, answer: ${JSON.stringify(out.slice(0, 500))}`);
      return r; } } };
    const s = await summarise(client, { title: it.title, site: it.site, link: it.link, summary: it.summary }, it.ai.l === "major" ? "claude-sonnet-5-5" : "claude-haiku-5-5", async () => text, it.ai.l !== "major", () => true).catch(e => (log.push("ERROR " + e.message), null));
    console.log(`  try ${i + 1}: ${s ? "SUMMARY" : "NOTHING"} · ${log.join(" | ")}`);
  }
}
