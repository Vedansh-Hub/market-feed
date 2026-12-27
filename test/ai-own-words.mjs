// "Our own words, never the publisher's" (owner, 27 Dec). Real check with Claude, run in GitHub Actions (workflow "Important AI
// check", models = own-words). About $0.40. Three parts at the same time:
//  A. PREVIEW ONLY, not live: Haiku rewrites the publishers' descriptions of 3 weekdays (~1,300)
//  B. Highlights: old and new instructions on the same articles, longest row of words shared with the article
//  C. Insights Key points: the same
// Prints our texts and the short shared rows only, never whole articles or descriptions (this repository's logs are public).
import { apiClient, fetchArticle, SUMMARY_SYSTEM, SUMMARY_SHORT, SUMMARY_MODEL, SHORT_MODEL } from "../worker/rate.js";
import { pointsParams, readPoints, fetchArticleText } from "../worker/mustread.js";
import { OWN_WORDS, sharedRun } from "../worker/ownwords.js";

const client = apiClient(process.env.ANTHROPIC_API_KEY);
const API = "https://api.mktflash.in", H = { headers: { Origin: "https://mktflash.in" } };
const cost = {}, PRICE = { haiku: [0.1, 0.5], sonnet: [2, 10], opus: [4, 20] };
// Never more than 8 questions at once: the live site uses the same key (the first run, 27 Dec, asked ~80 at once and was refused).
let busy = 0; const queue = [];
const turn = async f => { if (busy >= 8) await new Promise(r => queue.push(r)); busy++; try { return await f(); } finally { busy--; queue.shift()?.(); } };
const ask = async (part, body) => {
  const r = await turn(() => client.messages.create(body, { timeout: 60e3 }));
  const p = PRICE[Object.keys(PRICE).find(k => body.model.includes(k))], u = r.usage;
  cost[part] = (cost[part] || 0) + ((u.input_tokens + (u.cache_read_input_tokens || 0) * .1 + (u.cache_creation_input_tokens || 0) * 2) * p[0] + u.output_tokens * p[1]) / 1e6;
  return r.content.filter(b => b.type === "text").map(b => b.text).join("").trim();
};
const pool = async (list, n, f) => { let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < list.length) { const x = list[i++]; try { await f(x); } catch (e) { console.log("ERROR", String(e.message).slice(0, 150)); } } })); };
const line = (k, o) => console.log("@@" + k + " " + JSON.stringify(o));
const stats = (name, v) => { v = v.slice().sort((a, b) => a - b); console.log(`${name}: ${v.length} texts, longest shared row: middle ${v[v.length >> 1]}, highest ${v.at(-1)}, 8+ words ${v.filter(x => x >= 8).length}, 6-7 words ${v.filter(x => x > 5 && x < 8).length}`); };

export const REWRITE = `You write the one short line under a headline on MKT FLASH, a live news feed read by Indian stock market investors. You get the headline and the news site's own description. Tell the reader the facts of the description in our own words.
- 1 or 2 sentences, at most 35 words, not longer than the description. Plain, natural English.
- ${OWN_WORDS}
- Use only facts from the description and headline: no background, no reasons, no guesses. Keep who claims or reports something, and keep doubt as doubt ("may", "plans to", "proposed", "alleged"). Keep business and legal terms exact (show-cause notice, term sheet, warrants, EBITDA margin).
- Give what the description adds to the headline, the most useful numbers first. Never talk about the article, report or coverage itself.
- If the description breaks off in the middle ("…"), use only the part that is complete.
Answer with only JSON: {"line": "..."}. Answer {"line": ""} only when the description holds no fact beyond the headline (a teaser, an advert, page text, the headline again). A description with any new number, name, date or reason always gets a line.`;

const get = async u => (await fetch(API + u, H)).json();
async function archive() {
  const out = [];
  await Promise.all([["2026-12-22", 5], ["2026-12-23", 5], ["2026-12-24", 5]].map(async ([day, n]) => {
    let after = "";
    for (let i = 0; i < n; i++) {
      const j = await get(`/archive?until=2026-12-27T06:00:00Z&from=${day}T03:00:00.000Z&to=${day}T14:30:00.000Z${after ? "&after=" + encodeURIComponent(JSON.stringify(after)) : ""}`);
      if (!j.items) { console.log("archive stopped", JSON.stringify(j).slice(0, 150)); break; }
      out.push(...j.items); after = j.after; if (!after) break;
    }
  }));
  return [...new Map(out.map(i => [i.id, i])).values()];
}
const get2 = async f => JSON.parse(await (await import("node:fs/promises")).readFile(new URL(f, import.meta.url), "utf8"));
const numbers = t => (String(t).replace(/(\d),(?=\d)/g, "$1").match(/\d+(?:\.\d+)?/g) || []);

const readLine = t => { try { return String(JSON.parse(t.match(/\{[\s\S]*\}/)[0]).line || "").replace(/\s+/g, " ").trim(); } catch { return ""; } };
async function partA(items) {
  // 160: half about smaller listed companies (beyond the 500 biggest), half anything.
  const small = (await get2("../docs/stocks.json")).list.slice(500).map(c => c[1]).filter(n => n.length > 5 && /[ A-Z].*[a-z]/.test(n));
  const all = items.filter(i => i.summary && i.site !== "PIB");
  const isSmall = i => small.some(n => i.title.includes(n + " ") || i.title.includes(n + "'") || i.title.includes(n + "’"));
  const s1 = all.filter(isSmall), rest = all.filter(i => !isSmall(i)), every = Math.ceil(rest.length / 80);
  const list = [...s1.slice(0, 80), ...rest.filter((_, k) => k % every === 0)], runs = [];
  console.log(`A. ${s1.length} of ${all.length} descriptions are about smaller listed companies`);
  let skip = 0, again = 0, hidden = 0; const ms = [];
  await pool(list, 5, async it => {
    const src = `${it.title} ${it.summary}`, user = `Headline: ${it.title}\nSource: ${it.site}\nDescription: ${it.summary}`;
    const messages = [{ role: "user", content: user }];
    let out = "", why = "", first = "";
    for (let k = 0; k < 2; k++) {
      const t0 = Date.now();
      out = readLine(await ask("A", { model: "claude-haiku-5-5", max_tokens: 1000, output_config: { effort: "low" }, system: REWRITE, messages })); ms.push(Date.now() - t0);
      if (!out) { why = "skip"; break; }
      const r = sharedRun(out, it.summary), stray = numbers(out).filter(n => !numbers(src).includes(n));
      why = r.n > 6 ? `copied "${r.text}"` : stray.length ? `number ${stray.join(", ")} is not in the text` : "";
      if (!why) break;
      if (!k) { again++; first = why; messages.push({ role: "assistant", content: JSON.stringify({ line: out }) }, { role: "user", content: `Not good enough: ${why}. Write it again, fixing that. Only the JSON.` }); }
    }
    if (why === "skip") skip++; else if (why) hidden++; else runs.push(sharedRun(out, it.summary).n);
    line("A", { id: it.id, o: why && why !== "skip" ? "" : out, w: why, f: first });
  });
  ms.sort((a, b) => a - b);
  console.log(`A. ${list.length} descriptions: ${runs.length} rewritten, ${skip} left out (added nothing), ${again} asked twice, ${hidden} still failed the check. Time: middle ${ms[ms.length >> 1]} ms, slowest 5% ${ms[Math.floor(ms.length * .95)]} ms`);
  stats("A. rewritten", runs);
}

async function partB(items) {
  const old = s => s.replace(" " + OWN_WORDS, ""), rows = { red: [[], []], bronze: [[], []] }, live = [];
  for (const [kind, level, model, sys] of [["red", "major", SUMMARY_MODEL, SUMMARY_SYSTEM], ["bronze", "notable", SHORT_MODEL, SUMMARY_SHORT]]) {
    if (!sys.includes(OWN_WORDS)) throw new Error("rule missing in " + kind);
    let left = kind === "red" ? 9 : 16;
    await pool(items.filter(i => i.ai?.l === level && i.ai.s).slice(0, 60), 8, async it => {
      const text = await fetchArticle(it.link).catch(() => ""); if (text.length < 500) return;
      const src = text + "\n" + (it.summary || "");
      const l = sharedRun(it.ai.s, src); live.push(l.n);
      if (left-- <= 0) return;
      const [a, b] = await Promise.all([old(sys), sys].map(s => ask("B", { model, max_tokens: 3000, output_config: { effort: "low" }, system: s, messages: [{ role: "user", content: `Headline: ${it.title}\nSource: ${it.site}\n\nArticle text:\n${text}` }] })));
      const ra = sharedRun(a, src), rb = sharedRun(b, src);
      rows[kind][0].push(ra.n); rows[kind][1].push(rb.n);
      line("B", { kind, id: it.id, t: it.title, old: a, new: b, ro: ra, rn: rb });
    });
  }
  stats("B. Highlights already on the site, against the article", live);
  for (const k of ["red", "bronze"]) { stats(`B. ${k} old instructions`, rows[k][0]); stats(`B. ${k} new instructions`, rows[k][1]); }
}

async function partCD() {
  const picks = (await Promise.all(["2026-12-26", "2026-12-24", "2026-12-23"].map(d => get("/reads?d=" + d)))).flatMap(j => j.items || []).filter(p => p.b?.length);
  const live = [[], []], c = [[], []], left = process.env.ONLY === "C" ? [4, 6] : [9, 9];
  await pool(picks.slice(0, 90), 8, async p => {
    const full = await fetchArticleText(p.link).catch(() => ""); if (full.length < 800) return;
    // What the AI really got: a paywalled piece's free opening, else the whole text (prepPoints in mustread.js).
    const given = p.bp ? "FREE PREVIEW (paywalled article; only this part is public):\nOpening: " + full.slice(0, 2500) : full;
    for (const b of p.b) live[p.bp ? 1 : 0].push(sharedRun(b, full).n);
    if (left[p.bp ? 1 : 0]-- > 0) {
      const body = pointsParams({ ...p, full: given });
      if (!body.system[0].text.includes(OWN_WORDS)) throw new Error("rule missing in key points");
      const pts = readPoints(await ask("C", { ...body, system: [{ type: "text", text: body.system[0].text }] })) || [], rows = pts.map(x => sharedRun(x, full));
      for (const r of rows) c[p.bp ? 1 : 0].push(r.n);
      line("C", { t: p.title, site: p.site, bp: p.bp || 0, old: p.b, new: pts, rn: rows.filter(r => r.n > 5).map(r => r.n + " " + r.text) });
    }
  });
  for (const [k, name] of [[0, "whole article"], [1, "free preview"]]) { stats(`C. single key points on the site, ${name}`, live[k]); stats(`C. new instructions, ${name}`, c[k]); }
}

const items = await archive();
console.log(`${items.length} archive headlines`);
const only = process.env.ONLY && process.env.ONLY !== "0" ? process.env.ONLY : "ABC"; // workflow input "compare", e.g. C
await Promise.all([only.includes("A") && partA(items), only.includes("B") && partB(items), only.includes("C") && partCD()].filter(Boolean).map(p => p.catch(e => { console.log("PART FAILED", e.message); process.exitCode = 1; })));
console.log("Cost, $:", Object.entries(cost).map(([k, v]) => `${k} ${v.toFixed(3)}`).join("  "));
