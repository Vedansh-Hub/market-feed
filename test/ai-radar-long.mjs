// Longer company descriptions for Radar, drafts only (workflow "Important AI check", models = "radar-long"): the same instructions as the
// live check, but ~120 words. Nothing is saved anywhere; the owner reads the drafts first (23 Dec). About 10 cents a company.
import { REVIEW_SYSTEM, jsonOf } from "../worker/radar.js";
import { RADAR_SEED } from "../worker/radar-seed.js";
import { apiClient } from "../worker/rate.js";
import { costOf, useOf } from "../worker/aicost.js";
const client = apiClient(process.env.ANTHROPIC_API_KEY), WORDS = 120, CHARS = 900;
const LIMIT = /at most 70 words and \d+ characters/;
if (!LIMIT.test(REVIEW_SYSTEM)) throw new Error("the live instructions changed: look at the length rule");
const system = REVIEW_SYSTEM.replace(LIMIT, `100 to ${WORDS} words and at most ${CHARS} characters`)
  + `\n\nThis time the present description is only a short first note: write it out fully. Leave out side businesses too small to matter to the company, and anything you are not sure of; shorter is better than padded. Add to the JSON "src": up to 3 names of the sources you relied on, and "unsure": what you could not confirm, at most 25 words, else empty.`;
let total = 0; const out = [];
const one = async c => {
  for (let i = 1; i <= 2; i++) try {
    const res = await client.messages.create({ model: "claude-opus-5-5", max_tokens: 8000, output_config: { effort: "low" }, system,
      messages: [{ role: "user", content: `Today: 2026-12-23\nCompany: ${c.name} (${c.place})\nLast check: never\nPresent description: ${c.about}\n\nReaders' suggestions:\n(none)\n\nHeadlines about it since the last check:\n(none)` }],
      tools: [{ type: "web_search_20250305", name: "web_search", max_uses: 2 }] }, { timeout: 180e3 });
    total += costOf({ model: res.model, batch: 0, n: 1, ...useOf(res.usage) });
    const o = jsonOf(res.content.filter(b => b.type === "text").map(b => b.text).join(""), "about"); if (!o?.about) throw new Error("unreadable answer");
    const about = String(o.about).replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();
    return out.push({ name: c.name, old: c.about, about, words: about.split(" ").length, chars: about.length, src: o.src, unsure: o.unsure, searches: res.usage?.server_tool_use?.web_search_requests || 0 });
  } catch (e) { if (i === 2) out.push({ name: c.name, error: e.message }); }
};
for (let i = 0; i < RADAR_SEED.length; i += 4) await Promise.all(RADAR_SEED.slice(i, i + 4).map(one));
for (const x of out.sort((a, b) => a.name.localeCompare(b.name))) console.log("DRAFT " + JSON.stringify(x));
console.log(`Total $${total.toFixed(2)}`);
