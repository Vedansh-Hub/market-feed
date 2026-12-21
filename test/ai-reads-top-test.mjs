// Insights (owner, 21 Dec): does the stricter 1-star rule + the owner's 88 marks pull down pieces that are ★★/★★★ today?
// Takes the ★★ and ★★★ picks of 20 + 21 Dec from the live site and scores them with the new prompt, without and with the
// marks (all 88). Report only. Workflow "Important AI check", models = "reads-top-test".
import { readFileSync } from "node:fs";
import { apiClient } from "../worker/rate.js";
import { readFileSync as rf } from "node:fs";
import { scoreParams, readScore, checkArticle, examplesText, starsOf } from "../worker/mustread.js";
const oldSystem = JSON.parse(rf(new URL("./reads-1star-21dec.json", import.meta.url), "utf8")).oldSystem;
const { pieces: marked } = JSON.parse(readFileSync(new URL("./reads-1star-21dec.json", import.meta.url), "utf8"));
const ex = examplesText(marked.map(p => ({ site: p.site, title: p.title, own: p.mark === "K" ? 1 : 0, ownr: p.reason || null })));
const client = apiClient(process.env.ANTHROPIC_API_KEY), H = { Origin: "https://mktflash.in" };
const top = [];
for (const d of ["2026-12-20", "2026-12-21"]) top.push(...(await (await fetch(`https://api.mktflash.in/reads?d=${d}`, { headers: H })).json()).items.filter(i => i.stars >= 2));
console.log(`${top.length} pieces at ★★ or ★★★ on 20-21 Dec`);
const pool = async (l, n, fn) => { let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < l.length) await fn(l[i++]); })); };
await pool(top, 6, async p => { try { p.text = (await checkArticle(p.link)).text || ""; } catch { p.text = ""; } });
const score = async params => { for (let i = 0; i < 3; i++) { try { const r = await client.messages.create(params); return readScore(r.content.filter(b => b.type === "text").map(b => b.text).join(""))?.score ?? null; } catch { await new Promise(r => setTimeout(r, 3000)); } } return null; };
await pool(top, 6, async p => { p.B = await score(scoreParams(p, [], "claude-opus-5-5")); p.C = await score(scoreParams(p, [], "claude-opus-5-5", ex));
  const d = scoreParams(p, [], "claude-opus-5-5", ex); d.system[0].text = oldSystem; p.D = await score(d); });
const st = s => s == null ? "-" : "★".repeat(starsOf(s)) || "hidden";
for (const k of ["B", "C", "D"]) { const c = { same: 0, down1: 0, toOne: 0, hidden: 0 }; for (const p of top) { const n = starsOf(p[k]); if (n === p.stars) c.same++; else if (n === 0) c.hidden++; else if (n === 1) c.toOne++; else c.down1++; } console.log(k, JSON.stringify(c)); }
for (const p of top) console.log(`${"★".repeat(p.stars).padEnd(3)} ${p.score.toFixed(1)} → B ${p.B?.toFixed(1)} ${st(p.B)} · C ${p.C?.toFixed(1)} ${st(p.C)} · D ${p.D?.toFixed(1)} ${st(p.D)}  ${p.site} · ${p.title.slice(0, 80)}`);
