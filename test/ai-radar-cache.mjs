// Radar's remembered instructions (1-hour prompt cache) with the real AI (workflow "Important AI check", models = "radar-cache").
// 1) how long the repeated part is; 2) what the live site's Radar requests of the last 40 hours really used, batch by batch;
// 3) unless "live" is given: 6 small batches, 6 minutes apart, to see how often the remembered text is reused. About $0.10, ~35 min.
import { readParams } from "../worker/radar.js";
import { RADAR_SEED } from "../worker/radar-seed.js";
import { apiClient } from "../worker/rate.js";
const key = process.env.ANTHROPIC_API_KEY, client = apiClient(key);
const H = { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" };
const api = async (p, body) => (await fetch("https://api.anthropic.com/v1/" + p, body ? { method: "POST", headers: H, body: JSON.stringify(body) } : { headers: H })).json();
const wait = ms => new Promise(r => setTimeout(r, ms));
const cos = RADAR_SEED.map((c, i) => ({ ...c, cid: i + 1 }));
const items = (await (await fetch("https://api.mktflash.in/archive", { headers: { Origin: "https://mktflash.in" } })).json()).items;
const stories = items.map(x => ({ src: "h", site: x.site, title: x.title, body: (x.ai?.s || x.summary || "").slice(0, 600) }));
const { model, system } = readParams(stories.slice(0, 10), cos);
const count = async sys => (await api("messages/count_tokens", { model, ...(sys && { system: sys }), messages: [{ role: "user", content: "x" }] })).input_tokens;
console.log("REPEATED PART (17 seed companies):", await count(system) - await count(null), "tokens");

const usd = u => { // batch price = half
  const w = u.cache_creation_input_tokens || 0, w1 = u.cache_creation?.ephemeral_1h_input_tokens || 0;
  return (u.input_tokens * 4 + u.output_tokens * 20 + (u.cache_read_input_tokens || 0) * 0.2 + w1 * 8 + (w - w1) * 5) / 2e6;
};
const lines = async url => (await (await fetch(url, { headers: H })).text()).split("\n").filter(Boolean).map(l => JSON.parse(l));
const one = u => `new ${u.input_tokens} read ${u.cache_read_input_tokens || 0} write ${u.cache_creation_input_tokens || 0} out ${u.output_tokens}`;
const line = (tag, b, us) => console.log(`${tag} ${b.created_at.slice(5, 16)} to ${(b.ended_at || "").slice(11, 16)} | ${us.map(one).join(" ; ")} | $${us.reduce((n, u) => n + usd(u), 0).toFixed(4)}`);
const usages = rows => rows.map(x => x.result?.message?.usage).filter(Boolean);

const all = [], from = Date.now() - 40 * 3600e3;
for (let page = 0, after = "", more = true; more && page < 20; page++) {
  const r = await api("messages/batches?limit=100" + after);
  for (const b of r.data || []) {
    if (Date.parse(b.created_at) < from) { more = false; break; }
    if (!b.results_url) continue;
    const rows = await lines(b.results_url);
    if (!/^r\d/.test(rows[0]?.custom_id || "")) continue;
    const us = usages(rows); all.push(...us); line("LIVE", b, us);
  }
  more &&= r.has_more; after = "&after_id=" + r.last_id;
}
const S = f => all.reduce((n, u) => n + (f(u) || 0), 0);
console.log(`LIVE TOTAL ${all.length} requests, new ${S(u => u.input_tokens)}, read ${S(u => u.cache_read_input_tokens)}, write ${S(u => u.cache_creation_input_tokens)}, out ${S(u => u.output_tokens)}, $${S(usd).toFixed(3)}`);

if (process.argv[2] !== "live") {
  const sent = []; let at = 0;
  for (const n of [1, 1, 3, 1, 2, 1]) {
    if (sent.length) await wait(6 * 60e3);
    const reqs = [];
    for (let i = 0; i < n; i++, at += 10) reqs.push({ custom_id: "test" + i, params: readParams(stories.slice(at, at + 10), cos) });
    sent.push(await client.batches.create(reqs));
  }
  for (const s of sent) {
    let b = s;
    for (let i = 0; i < 40 && b.processing_status !== "ended"; i++) { if (i) await wait(30e3); b = await client.batches.get(s.id); }
    if (b.results_url) line("TEST", b, usages(await lines(b.results_url))); else console.log("TEST not finished", b.id);
  }
}
