// Insights: does the score change when Opus reads the whole article instead of its opening? (owner, 27 Dec)
// 60 free articles: scored on the opening, again on the opening (30 of them: how much a score moves by itself) and on
// the whole text. One half-price batch, ~$0.50. Changes nothing on the site. Reads rows from the file given (picked
// from the archive's database by the workflow). Workflow "Important AI check", models = reads-whole-test.
import { readFileSync } from "node:fs";
import { articleCheck, bodyOf, scoreParams, readScore, READS_MODEL } from "../worker/mustread.js";
import { apiClient } from "../worker/rate.js";
import { PRICE, useOf } from "../worker/aicost.js";
const N = 60, MARKED = 24, TWICE = 30, MAX_USD = 0.8;
const client = apiClient(process.env.ANTHROPIC_API_KEY);
const wait = ms => new Promise(r => setTimeout(r, ms));
const rows = JSON.parse(readFileSync(process.argv[2], "utf8"))[0].results;
const hash = s => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
rows.sort((a, b) => hash(a.id) - hash(b.id));

// Open the articles: one at a time per site, sites side by side; only free ones with a real text count.
const hosts = {};
for (const r of rows) (hosts[new URL(r.link).host] ||= []).push(r);
await Promise.all(Object.values(hosts).map(async list => {
  let bad = 0, got = 0;
  for (const r of list) {
    if (bad >= 3 || got >= 9) break;
    try {
      const res = await fetch(r.link, { signal: AbortSignal.timeout(10e3), headers: { "User-Agent": "Mozilla/5.0 (compatible; MKTFlash/1.0; +https://mktflash.in)" } });
      const html = res.ok ? await res.text() : "", a = articleCheck(res.status, html, r.site), full = bodyOf(html);
      if (a.pay === "free" && full.length >= 2500) { r.open = a.text; r.full = full.slice(0, 20000); got++; } else bad++;
    } catch { bad++; }
    await wait(400);
  }
}));
const ok = rows.filter(r => r.full), band = r => r.score >= 7 ? "7+" : r.score >= 6 ? "6-6.9" : r.score >= 5 ? "5-5.9" : "<5";
const take = (list, n, key) => { // the same number from each group, as far as they go
  const g = {}; for (const r of list) (g[key(r)] ||= []).push(r);
  const out = []; while (out.length < n && Object.values(g).some(x => x.length)) for (const x of Object.values(g)) if (x.length && out.length < n) out.push(x.shift());
  return out;
};
const marked = take(ok.filter(r => r.own != null), MARKED, r => r.own > 0 ? "keep" : "drop");
const picks = [...marked, ...take(ok.filter(r => r.own == null), N - marked.length, band)];
console.log(`${rows.length} rows, ${ok.length} free and readable, ${picks.length} picked (${marked.length} marked by the owner), sites: ${new Set(picks.map(p => p.site)).size}`);

const whole = r => { const p = scoreParams({ ...r, text: "" }); p.messages[0].content += `\nThe whole article: ${r.full}`; return p; };
const reqs = picks.flatMap((r, i) => [
  { custom_id: `a_${i}`, params: scoreParams({ ...r, text: r.open }) }, { custom_id: `w_${i}`, params: whole(r) },
  ...(i % 2 === 0 && i / 2 < TWICE ? [{ custom_id: `b_${i}`, params: scoreParams({ ...r, text: r.open }) }] : [])]);
const [pi, po, pc] = PRICE[READS_MODEL];
const guess = reqs.reduce((s, q) => s + (JSON.stringify(q.params).length / 4 * pi + 80 * po) / 1e6 / 2, 0);
console.log(`${reqs.length} questions to ${READS_MODEL}, at most about $${guess.toFixed(2)}`);
if (guess > MAX_USD || picks.length < 30) { console.log("STOPPED: too dear or too few articles"); process.exit(1); }
const b = await client.batches.create(reqs);
console.log("batch", b.id, new Date().toISOString());
let info; do { await wait(20e3); info = await client.batches.get(b.id); } while (info.processing_status !== "ended");
console.log("ended", new Date().toISOString());
const S = {}, usd = { a: 0, b: 0, w: 0 }, n = { a: 0, b: 0, w: 0 };
for (const line of (await client.batches.results(info.results_url)).split("\n").filter(Boolean)) {
  const x = JSON.parse(line), k = x.custom_id[0], m = x.result?.message;
  if (!m) { console.log("no answer:", x.custom_id, x.result?.type); continue; }
  const u = useOf(m.usage); n[k]++;
  usd[k] += (u.i * pi + u.o * po + u.cr * pc + u.cw5 * pi * 1.25 + u.cw1 * pi * 2) / 1e6 / 2;
  S[x.custom_id] = readScore(m.content.filter(c => c.type === "text").map(c => c.text).join(""));
}
const star = s => s >= 8 ? 3 : s >= 7 ? 2 : s >= 6 ? 1 : 0, avg = l => l.length ? l.reduce((a, c) => a + c, 0) / l.length : NaN;
const res = picks.map((r, i) => ({ r, a: S[`a_${i}`]?.score, b: S[`b_${i}`]?.score, w: S[`w_${i}`]?.score, why: S[`w_${i}`]?.w })).filter(x => x.a != null && x.w != null);
for (const x of res.sort((p, q) => (q.w - q.a) - (p.w - p.a))) console.log(JSON.stringify({ site: x.r.site, title: x.r.title, chars: x.r.full.length, was: x.r.score, open: x.a, again: x.b, whole: x.w, stars: `${star(x.a)}>${star(x.w)}`, why: x.why }));
const cmp = (list, p, q) => ({ n: list.length, avgMove: +avg(list.map(x => Math.abs(x[q] - x[p]))).toFixed(2), shift: +avg(list.map(x => x[q] - x[p])).toFixed(2), starsUp: list.filter(x => star(x[q]) > star(x[p])).length, starsDown: list.filter(x => star(x[q]) < star(x[p])).length, shownNow: list.filter(x => star(x[p]) === 0 && star(x[q]) > 0).length, hiddenNow: list.filter(x => star(x[p]) > 0 && star(x[q]) === 0).length });
console.log("SAME TEXT TWICE", JSON.stringify(cmp(res.filter(x => x.b != null), "a", "b")));
console.log("OPENING > WHOLE", JSON.stringify(cmp(res, "a", "w")), "same 30:", JSON.stringify(cmp(res.filter(x => x.b != null), "a", "w")));
for (const len of [[0, 5000], [5000, 9000], [9000, 1e9]]) console.log("length", len.join("-"), JSON.stringify(cmp(res.filter(x => x.r.full.length >= len[0] && x.r.full.length < len[1]), "a", "w")));
// Against the owner's marks: chance that a kept piece scores above a dropped one (0.5 = no better than a coin).
const K = res.filter(x => x.r.own > 0), D = res.filter(x => x.r.own === 0);
const sep = k => avg(K.flatMap(x => D.map(y => x[k] > y[k] ? 1 : x[k] === y[k] ? 0.5 : 0)));
console.log(`OWNER'S MARKS: ${K.length} kept, ${D.length} dropped; opening ${sep("a").toFixed(2)}, whole ${sep("w").toFixed(2)}`);
console.log(`COST $${(usd.a + usd.b + usd.w).toFixed(3)}; each: opening ${(100 * (usd.a + usd.b) / (n.a + n.b)).toFixed(3)} cents, whole ${(100 * usd.w / n.w).toFixed(3)} cents; article length avg ${Math.round(avg(res.map(x => x.r.full.length)))} characters`);
