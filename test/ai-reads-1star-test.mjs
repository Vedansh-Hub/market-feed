// Insights 1-star rule (owner, 21 Dec): does the stricter rule + the owner's marks as examples separate what the owner
// kept from what they dropped? Report only, changes nothing.
// Input: test/reads-1star-21dec.json = that day's 88 one-star picks with the owner's keep/drop marks + the old prompt.
// Each piece is opened (paywall check / opening text, as the live chain does) and scored by Opus three ways:
//   A = the old prompt (as live until Worker code 160)
//   B = the new prompt (READS_SYSTEM now), no examples
//   C = the new prompt + the owner's marks as examples, 2-fold: pieces 1-44 see the marks of 45-88 and the other way
//       round, so no piece sees its own mark (a fair test of how marks teach NEW pieces).
// Shown = score ≥ 6. Good = owner's keeps still shown + drops now hidden. Also token use → cost per call.
// Workflow "Important AI check", models = "reads-1star-test".   ANTHROPIC_API_KEY=… node test/ai-reads-1star-test.mjs
import { readFileSync } from "node:fs";
import { apiClient } from "../worker/rate.js";
import { scoreParams, readScore, checkArticle, examplesText, READS_SYSTEM } from "../worker/mustread.js";

const MODEL = process.env.READS_MODEL || "claude-opus-5-5";
const { oldSystem, pieces } = JSON.parse(readFileSync(new URL("./reads-1star-21dec.json", import.meta.url), "utf8"));
const client = apiClient(process.env.ANTHROPIC_API_KEY);
const PRICE = { in: 4, out: 20, cr: 0.4, cw: 8 }; // $/M, Opus 5.5 full price (batch = half)
const use = {};

async function pool(list, n, fn) { let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < list.length) await fn(list[i++]); })); }
const f = x => x == null ? " -- " : x.toFixed(1).padStart(4);

// Opening text, as the live chain gets it before the batch.
await pool(pieces, 6, async p => { try { const a = await checkArticle(p.link); p.text = a.text || ""; } catch { p.text = ""; } });
console.log(`Opened ${pieces.filter(p => p.text).length}/${pieces.length} articles (others: title only, like a blocked site).`);

const half = pieces.length / 2;
const toEx = list => examplesText(list.map(p => ({ site: p.site, title: p.title, own: p.mark === "K" ? 1 : 0, ownr: p.reason || null })));
const exFor = [toEx(pieces.slice(half)), toEx(pieces.slice(0, half))];
const runs = {
  A: p => { const x = scoreParams(p, [], MODEL); x.system[0].text = oldSystem; return x; },
  B: p => scoreParams(p, [], MODEL),
  C: p => scoreParams(p, [], MODEL, exFor[pieces.indexOf(p) < half ? 0 : 1]),
  // D = the OLD prompt + the owner's marks (2-fold like C): the marks alone, no stricter rule.
  D: p => { const x = scoreParams(p, [], MODEL, exFor[pieces.indexOf(p) < half ? 0 : 1]); x.system[0].text = oldSystem; return x; },
};
const ONLY = (process.env.ONLY || "").split(",").filter(x => /^[A-D]$/.test(x));
for (const k of Object.keys(runs)) if (ONLY.length && !ONLY.includes(k)) delete runs[k];
console.log(`Examples block: ${exFor[0].length} chars (~${Math.round(exFor[0].length / 4)} tokens) for ${half} marks. Prompt changed: ${oldSystem !== READS_SYSTEM}`);
for (const [k, mk] of Object.entries(runs)) {
  const u = use[k] = { in: 0, out: 0, cr: 0, cw: 0, n: 0 };
  const one = async p => {
    for (let i = 0; i < 3; i++) {
      try {
        const res = await client.messages.create(mk(p));
        const s = res.usage || {}; u.in += s.input_tokens || 0; u.out += s.output_tokens || 0; u.cr += s.cache_read_input_tokens || 0; u.cw += s.cache_creation_input_tokens || 0; u.n++;
        p[k] = readScore((res.content || []).filter(b => b.type === "text").map(b => b.text).join(""))?.score ?? null; return;
      } catch (e) { if (i === 2) { console.log(k, p.n, "failed:", e.message.slice(0, 120)); p[k] = null; } else await new Promise(r => setTimeout(r, 3000)); }
    }
  };
  // First call of each fold alone (writes the cache), then the rest in parallel (read it).
  await one(pieces[0]); await one(pieces[half]);
  await pool(pieces.filter((_, i) => i !== 0 && i !== half), 6, one);
}

const K = pieces.filter(p => p.mark === "K"), D = pieces.filter(p => p.mark === "D");
console.log(`\nOwner: ${K.length} keep, ${D.length} drop. Live scores were all ≥ 6 (all shown today).`);
for (const k of Object.keys(runs)) {
  for (const cut of [6, 6.5]) {
    const kept = K.filter(p => p[k] >= cut).length, gone = D.filter(p => p[k] != null && p[k] < cut).length;
    console.log(`${k} cut ${cut}: keeps still shown ${kept}/${K.length} · drops hidden ${gone}/${D.length} · page would show ${pieces.filter(p => p[k] >= cut).length}/${pieces.length}`);
  }
  const u = use[k], usd = (u.in * PRICE.in + u.out * PRICE.out + u.cr * PRICE.cr + u.cw * PRICE.cw) / 1e6;
  console.log(`   tokens/call: in ${Math.round(u.in / u.n)} · cache read ${Math.round(u.cr / u.n)} · cache write ${Math.round(u.cw / u.n)} · out ${Math.round(u.out / u.n)} · $${(usd / u.n).toFixed(4)}/call at full price, run $${usd.toFixed(2)}`);
}
const avg = (l, k) => (l.reduce((a, p) => a + (p[k] ?? 0), 0) / l.length).toFixed(2);
console.log(`\nAverage score  keep: ${Object.keys(runs).map(k => k + " " + avg(K, k)).join(" ")}   drop: ${Object.keys(runs).map(k => k + " " + avg(D, k)).join(" ")}`);
console.log("\n #  mark live  " + Object.keys(runs).join("    ") + "   site · title");
for (const p of pieces) console.log(`${String(p.n).padStart(2)} ${p.mark} ${p.score.toFixed(1)} ${Object.keys(runs).map(k => f(p[k])).join(" ")}  ${p.site} · ${p.title.slice(0, 80)}${p.reason ? "  [" + p.reason + "]" : ""}`);
