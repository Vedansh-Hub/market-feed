// Insights key points: Haiku 5.5 vs Sonnet 5.5 side by side (owner, 20 Dec: "test it, show me 15 of today's starred
// articles"). Report only: nothing on the site changes. Takes today's starred picks from /reads (yesterday's too if
// needed), reads each FREE article's whole text the same way the Worker does (fetchArticleText), and asks both models
// with the live instructions (pointsParams = BULLETS_SYSTEM, effort low). Prints a markdown report between
// =====REPORT===== and =====END=====.   Workflow "Important AI check", models = "points-test".
import { apiClient } from "../worker/rate.js";
import { pointsParams, readPoints, fetchArticleText } from "../worker/mustread.js";
const WANT = +(process.argv[2] || 15);
const MODELS = ["claude-sonnet-5-5", "claude-haiku-5-5"];
const PRICE = { "claude-haiku-5-5": [0.10, 0.50], "claude-sonnet-5-5": [2, 10] };

const get = async d => (await fetch("https://api.mktflash.in/reads" + (d ? "?d=" + d : ""))).json();
const first = await get();
let picks = [...(first.items || [])];
if (picks.length < WANT * 2) {
  const prev = (first.days || []).map(x => x[0]).filter(d => d < first.day)[0];
  if (prev) picks.push(...((await get(prev)).items || []));
}
picks = picks.filter(p => p.pay !== "paid");
console.log(`day ${first.day}: ${picks.length} free starred picks to try`);

const set = [];
for (const p of picks) {
  if (set.length >= WANT) break;
  const full = await fetchArticleText(p.link);
  if (full.length < 800) { console.log(`skip (text ${full.length} chars): ${p.site} · ${p.title.slice(0, 70)}`); continue; }
  set.push({ ...p, full });
}
console.log(`${set.length} articles with readable text`);

const client = apiClient(process.env.ANTHROPIC_API_KEY);
const cost = Object.fromEntries(MODELS.map(m => [m, 0])), ms = Object.fromEntries(MODELS.map(m => [m, []]));
for (const it of set) {
  it.out = {};
  await Promise.all(MODELS.map(async m => {
    const t = Date.now();
    try {
      const r = await client.messages.create(pointsParams(it, m), { timeout: 90e3 });
      const u = r.usage || {}, [pi, po] = PRICE[m];
      cost[m] += ((u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) * 1.25 + (u.cache_read_input_tokens || 0) * 0.1) * pi / 1e6 + (u.output_tokens || 0) * po / 1e6;
      ms[m].push(Date.now() - t);
      const text = (r.content || []).filter(b => b.type === "text").map(b => b.text).join("");
      it.out[m] = readPoints(text) || ["(unreadable answer) " + text.slice(0, 200)];
    } catch (e) { it.out[m] = ["(error) " + e.message.slice(0, 150)]; }
  }));
  console.log(`done: ${it.title.slice(0, 70)}`);
}

const words = s => s.split(/\s+/).length;
const L = [];
L.push(`# Insights key points: Sonnet 5.5 vs Haiku 5.5`, "");
L.push(`${set.length} starred Insights articles from ${first.day} (and the day before where needed), free articles only, whole text as the site reads it. Same instructions as live (3-5 points, ≤28 words each, only what the article says). Nothing on the site changed.`, "");
L.push(`| | Sonnet 5.5 (today) | Haiku 5.5 |`, `|---|---|---|`);
const avgPts = m => (set.reduce((a, x) => a + (x.out[m] || []).length, 0) / Math.max(1, set.length)).toFixed(1);
const avgW = m => { const p = set.flatMap(x => x.out[m] || []); return (p.reduce((a, s) => a + words(s), 0) / Math.max(1, p.length)).toFixed(0); };
const med = a => a.length ? a.slice().sort((x, y) => x - y)[a.length >> 1] : 0;
L.push(`| points per article | ${avgPts(MODELS[0])} | ${avgPts(MODELS[1])} |`);
L.push(`| words per point | ${avgW(MODELS[0])} | ${avgW(MODELS[1])} |`);
L.push(`| cost of this test (normal price) | $${cost[MODELS[0]].toFixed(3)} | $${cost[MODELS[1]].toFixed(3)} |`);
L.push(`| per article, batch half price | ${(cost[MODELS[0]] / Math.max(1, set.length) * 50).toFixed(2)}¢ | ${(cost[MODELS[1]] / Math.max(1, set.length) * 50).toFixed(2)}¢ |`);
L.push(`| median answer time | ${(med(ms[MODELS[0]]) / 1000).toFixed(1)} s | ${(med(ms[MODELS[1]]) / 1000).toFixed(1)} s |`, "");
set.forEach((it, n) => {
  L.push(`## ${n + 1}. ${it.title}`, `${it.site} · ${"★".repeat(it.stars)} · [article](${it.link})`, "");
  for (const m of MODELS) {
    L.push(`**${m === MODELS[0] ? "Sonnet" : "Haiku"}**`, ...(it.out[m] || []).map(p => `- ${p}`), "");
  }
});
console.log("=====REPORT=====\n" + L.join("\n") + "\n=====END=====");
