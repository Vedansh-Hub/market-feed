// Owner, 18 Dec: summaries for Notable (bronze) headlines too? Writes summaries for the newest Notable
// headlines with Haiku 5.5 and Sonnet 5.5 (Opus for reference), same instructions as the red ones, and
// measures tokens and cost. Report only. Workflow "Important AI check", models = "notable-summaries".
import { apiClient, fetchArticle, summarise } from "../worker/rate.js";
const LEVEL = process.argv[2] || "notable"; // "major" = red headlines (owner, 18 Dec: Sonnet for red summaries?)
const ALL = { "claude-haiku-5-5": [0.10, 0.50], "claude-sonnet-5-5": [2, 10], "claude-opus-5-5": [4, 20] };
let PRICE = LEVEL === "major" ? { "claude-sonnet-5-5": ALL["claude-sonnet-5-5"], "claude-opus-5-5": ALL["claude-opus-5-5"] } : { ...ALL }; // $ per million in/out
const base = apiClient(process.env.ANTHROPIC_API_KEY);
const feed = await (await fetch("https://api.mktflash.in/")).json();
// "missing" = Notable headlines that went out WITHOUT a summary: retry them exactly like the Worker (Haiku, short) and show why.
const MISSING = LEVEL === "missing";
const items = (feed.items || []).filter(it => MISSING ? it.ai?.l === "notable" && !it.ai.s : it.ai?.l === LEVEL).slice(0, 15);
if (MISSING) for (const k of Object.keys(PRICE)) if (k !== "claude-haiku-5-5") delete PRICE[k];
const tot = {};
console.log("=====REPORT=====");
for (const it of items) {
  let text = "";
  try { text = await fetchArticle(it.link); } catch {}
  console.log(`\n### ${it.title}\n_${it.site} · article text ${text.length} chars · feed description ${String(it.summary || "").length} chars_\n`);
  for (const m of Object.keys(PRICE)) {
    let use = null;
    const client = { messages: { create: async (b, o) => { const r = await base.messages.create(b, o); use = use && r.usage ? { ...r.usage, input_tokens: use.input_tokens + r.usage.input_tokens, output_tokens: use.output_tokens + r.usage.output_tokens } : r.usage; if (MISSING) console.log(`  (asked with ${b.messages[0].content.length} chars${b.tools ? ", WEB SEARCH" : ""}; searches ${r.usage?.server_tool_use?.web_search_requests || 0}; answer: ${JSON.stringify(r.content.filter(x => x.type === "text").map(x => x.text).join("")).slice(0, 300)} stop ${r.stop_reason})`); return r; } } };
    const t0 = Date.now();
    const s = await summarise(client, { title: it.title, site: it.site, link: it.link, summary: it.summary }, m, async () => (MISSING ? "" : text), MISSING, MISSING ? () => true : null).catch(e => "ERROR " + e.message);
    const [pi, po] = PRICE[m];
    const cost = (use?.server_tool_use?.web_search_requests || 0) * 0.01 + (use ? (use.input_tokens * pi + (use.cache_read_input_tokens || 0) * pi * 0.1 + (use.cache_creation_input_tokens || 0) * pi * 1.25 + use.output_tokens * po) / 1e6 : 0);
    const t = tot[m] ||= { n: 0, ok: 0, cost: 0, ms: 0 };
    t.n++; t.cost += cost; t.ms += Date.now() - t0;
    if (s && !String(s).startsWith("ERROR")) t.ok++;
    console.log(`- **${m.replace("claude-", "")}** ($${cost.toFixed(4)}, ${((Date.now() - t0) / 1000).toFixed(1)} s): ${s || "(no summary)"}`);
  }
}
console.log(`\n## Totals (${LEVEL === "major" ? "about 20 red headlines a day = 600" : "about 150 Notable headlines a day = 4,500"} a month)\n\n| Model | Summaries written | Avg cost each | Est. per month | Avg time |\n|---|---|---|---|---|`);
for (const [m, t] of Object.entries(tot)) console.log(`| ${m.replace("claude-", "")} | ${t.ok} of ${t.n} | $${(t.cost / t.n).toFixed(4)} | $${(t.cost / t.n * (LEVEL === "major" ? 600 : 4500)).toFixed(2)} | ${(t.ms / t.n / 1000).toFixed(1)} s |`);
console.log("=====END=====");
