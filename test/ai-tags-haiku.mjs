// Tags by Haiku alone (owner, 18 Dec: "tagging can be done by Haiku"): tags the newest ~1,000 headlines with
// TAG_SYSTEM (worker/tags.js) on a model of choice and prints them, to compare with Opus's tags.
// Report only. Workflow "Important AI check", models = "tags-haiku".   ANTHROPIC_API_KEY=… node test/ai-tags-haiku.mjs [count] [model]
import { apiClient } from "../worker/rate.js";
import { TAG_SYSTEM, readTags } from "../worker/tags.js";
const WANT = +(process.argv[2] || 1000), MODEL = process.argv[3] || "claude-haiku-5-5";
const set = [], seen = new Set();
let after = null;
while (set.length < WANT) {
  const d = await (await fetch("https://api.mktflash.in/archive" + (after ? "?after=" + encodeURIComponent(JSON.stringify(after)) : ""), { headers: { Origin: "https://mktflash.in" } })).json();
  for (const it of d.items || []) {
    const k = it.title.trim().toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k); set.push({ title: it.title.trim(), site: it.site || "", opus: it.ai && it.ai.t });
    if (set.length >= WANT) break;
  }
  if (!d.after || !(d.items || []).length) break;
  after = d.after;
}
const client = apiClient(process.env.ANTHROPIC_API_KEY);
let i = 0, fails = 0, inTok = 0, cacheTok = 0, outTok = 0;
const ms = [];
async function lane() {
  while (i < set.length) {
    const it = set[i++];
    const t0 = Date.now();
    try {
      const res = await client.messages.create({ model: MODEL, max_tokens: 1000, output_config: { effort: "low" },
        system: [{ type: "text", text: TAG_SYSTEM, cache_control: { type: "ephemeral" } }],
        messages: [{ role: "user", content: `Source: ${it.site}\nHeadline: ${it.title}` }] });
      const u = res.usage || {}; inTok += (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0); cacheTok += u.cache_read_input_tokens || 0; outTok += u.output_tokens || 0;
      const t = readTags(res.content.filter(b => b.type === "text").map(b => b.text).join(""), it.site);
      if (t) it.tags = t; else fails++;
    } catch (e) { fails++; }
    ms.push(Date.now() - t0);
  }
}
await Promise.all(Array.from({ length: 16 }, lane));
ms.sort((a, b) => a - b);
console.log(`${MODEL}: tagged ${set.filter(x => x.tags).length}, failed ${fails}, median ${ms[ms.length >> 1]} ms, tokens in ${inTok} cached ${cacheTok} out ${outTok}`);
console.log("=====RAW=====\n" + JSON.stringify(set.filter(x => x.tags).map(x => [x.title, x.site, x.tags])) + "\n=====END=====");
