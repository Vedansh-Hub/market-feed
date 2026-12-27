// PREVIEW ONLY, not live (owner, 27 Dec): Haiku's own line in place of a publisher's description, with a second Haiku check.
// write → our own check (copied words, numbers) → second Haiku reads original + line: anything added? → one more try → else no line.
// The same 114 headlines as the first test + a fresh day. Also: does the second check catch the first test's mistakes?
// Workflow "Important AI check", models = line-check. About $0.15. Prints our texts only (public logs).
import { readFileSync } from "node:fs";
import { apiClient } from "../worker/rate.js";
import { OWN_WORDS, sharedRun } from "../worker/ownwords.js";

const client = apiClient(process.env.ANTHROPIC_API_KEY), H = { headers: { Origin: "https://mktflash.in" } };
const cost = {}, times = {};
let busy = 0; const queue = []; // at most 8 questions at once: the live site shares this key
const turn = async f => { if (busy >= 8) await new Promise(r => queue.push(r)); busy++; try { return await f(); } finally { busy--; queue.shift()?.(); } };
async function ask(part, system, messages, effort = "low") {
  const r = await turn(async () => { const t = Date.now(), x = await client.messages.create({ model: "claude-haiku-5-5", max_tokens: 1500, output_config: { effort }, system, messages }, { timeout: 60e3 }); (times[part] ||= []).push(Date.now() - t); return x; });
  const u = r.usage, c = cost[part] ||= [0, 0]; c[0]++; c[1] += (u.input_tokens * .1 + u.output_tokens * .5) / 1e6;
  const t = r.content.filter(b => b.type === "text").map(b => b.text).join("");
  try { return JSON.parse(t.match(/\{[\s\S]*\}/)[0]); } catch { return null; }
}
const clean = t => String(t || "").replace(/\s+/g, " ").trim();
const numbers = t => (String(t).replace(/(\d),(?=\d)/g, "$1").match(/\d+(?:\.\d+)?/g) || []);

export const WRITE = `You write the one short line under a headline on MKT FLASH, a live news feed read by Indian stock market investors. You get the headline and the news site's own description. Say what the description says, in our own words.
- One sentence, about 20 words, never more than 28 and never longer than the description. Plain, natural English.
- ${OWN_WORDS}
- ONLY RESTATE. Every single thing in your line must be written in the description or headline. Never explain a term, never say what something means, leads to or is meant for, never make a vague word precise ("affected" stays "affected", not "stopped"). If the text is vague, stay just as vague.
- Keep who claims or reports something, and keep doubt as doubt ("may", "plans to", "proposed", "alleged"). Keep business and legal terms exact (letter of intent, show-cause notice, term sheet, warrants, EBITDA margin). Keep each number with the thing it belongs to.
- Give what the description adds to the headline, most useful first. Leave out the rest. Never talk about the article, report or coverage itself.
- If the description breaks off in the middle, use only the part that is complete.
Answer with only JSON: {"line": "..."}. Use {"line": ""} only when the description tells nothing beyond the headline: a teaser, an advert, an author's or broker's name alone, page text, or the headline again. If it holds any number, name, date, place, reason or plan that the headline lacks, write a line.`;

export const CHECK = `You check one line before it is shown to investors. You get a headline, the original description, and a new line written from them by someone else. Go through the new line claim by claim and compare each with the headline and description.
A claim is WRONG when it:
- says something neither of them says: an explanation, a meaning, a cause, a purpose, a result, a judgement, background knowledge (even if it is true);
- is more certain or more exact than the original (the original says rules are "affected", the line says they "stop"; the original says "may", the line says "will");
- changes who did or said it, or puts a number, date or name with the wrong thing;
- turns a claim or forecast of somebody into a plain fact.
Fine, not wrong: other words with the same meaning, another order, shorter, leaving things out, a rounded unit that is equal, a fact that is in the headline only.
Answer with only JSON: {"wrong": "the wrong words of the line, then why in a few words"} or {"wrong": ""} when every claim is supported.`;

const userOf = it => `Headline: ${it.title}\nSource: ${it.site}\nDescription: ${it.summary}`;
const second = (it, o, part, effort) => ask(part, CHECK, [{ role: "user", content: `Headline: ${it.title}\nDescription: ${it.summary}\n\nNew line: ${o}` }], effort).then(j => j ? clean(j.wrong) : "no answer");
// An empty answer is asked again when the description clearly holds more than the headline.
const holdsMore = it => { const h = it.title.toLowerCase(), d = it.summary.replace(/(\d),(?=\d)/g, "$1"); return numbers(d).some(n => !numbers(it.title).includes(n)) || (d.toLowerCase().match(/\p{L}{4,}/gu) || []).filter(w => !h.includes(w)).length >= 7; };

async function one(it) {
  const src = it.title + " " + it.summary, messages = [{ role: "user", content: userOf(it) }], log = [];
  for (let k = 0; k < 2; k++) {
    const o = clean((await ask("write", WRITE, messages))?.line);
    let why = "";
    if (!o) { if (k || !holdsMore(it)) return { o: "", w: "empty", log }; why = "you left it empty, but the description holds facts the headline lacks"; }
    else {
      const r = sharedRun(o, it.summary), stray = numbers(o).filter(n => !numbers(src).includes(n));
      why = r.n > 6 ? `these words are copied: "${r.text}"` : stray.length ? `the number ${stray.join(", ")} is not in the text` : await second(it, o, "check", "low");
      if (!why) return { o, w: "", log };
    }
    log.push([o, why]);
    messages.push({ role: "assistant", content: JSON.stringify({ line: o }) }, { role: "user", content: `Not good enough: ${why}. Write it again without that. Only the JSON.` });
  }
  return { o: "", w: "hidden", log };
}

const get = async (from, to, pages) => { const out = []; let after = ""; for (let i = 0; i < pages; i++) { const j = await (await fetch(`https://api.mktflash.in/archive?until=2026-12-27T06:00:00Z&from=${from}&to=${to}${after ? "&after=" + encodeURIComponent(JSON.stringify(after)) : ""}`, H)).json(); if (!j.items) { console.log("archive stopped", JSON.stringify(j).slice(0, 120)); break; } out.push(...j.items); after = j.after; if (!after) break; } return out; };
const day = (d, n) => get(d + "T03:00:00.000Z", d + "T14:30:00.000Z", n);
const old = new Map(JSON.parse(readFileSync(new URL("line-check-set.json", import.meta.url))));
const [a, b, c, f] = await Promise.all([day("2026-12-22", 5), day("2026-12-23", 5), day("2026-12-24", 5), day("2026-12-21", 6)]);
const first = [...new Map([...a, ...b, ...c].filter(i => old.has(i.id)).map(i => [i.id, i])).values()];
const names = JSON.parse(readFileSync(new URL("../docs/stocks.json", import.meta.url))).list.slice(500).map(c => c[1]).filter(n => n.length > 5 && /[ A-Z].*[a-z]/.test(n));
const small = i => names.some(n => i.title.includes(n + " ") || i.title.includes(n + "'") || i.title.includes(n + "’"));
const pool = [...new Map(f.filter(i => i.summary && i.site !== "PIB" && !i.g).map(i => [i.title, i])).values()], s = pool.filter(small).slice(0, 45), rest = pool.filter(i => !small(i)), step = Math.max(1, Math.floor(rest.length / 75));
const fresh = [...s, ...rest.filter((_, k) => k % step === 0).slice(0, 75)];
console.log(`first ${first.length} of ${old.size}, fresh ${fresh.length} (${s.length} smaller companies) of ${pool.length}`);

const run = (set, list) => Promise.all(list.map(async it => { try { const r = await one(it); console.log("@@L " + JSON.stringify({ set, id: it.id, ...r })); return r; } catch (e) { console.log("ERROR", String(e.message).slice(0, 150)); return null; } }));
const sum = (n, r) => { r = r.filter(Boolean); console.log(`${n}: ${r.length} headlines, ${r.filter(x => x.o).length} lines, ${r.filter(x => x.w === "empty").length} empty, ${r.filter(x => x.w === "hidden").length} hidden after two tries, ${r.filter(x => x.o && x.log.length).length} fixed at the second try`); };
sum("FIRST", await run("first", first)); sum("FRESH", await run("fresh", fresh));
// The second check on the first test's lines (two of them are known to be wrong).
for (const effort of ["low", "medium"]) { const w = await Promise.all(first.filter(i => old.get(i.id)).map(async it => [it.id, await second(it, old.get(it.id), "old-" + effort, effort).catch(e => "ERR " + e.message.slice(0, 60))])); for (const [id, y] of w) if (y) console.log("@@O " + JSON.stringify({ effort, id, y })); console.log(`OLD lines, ${effort}: ${w.length} checked, ${w.filter(x => x[1]).length} refused`); }
for (const [k, [n, d]] of Object.entries(cost)) { const t = times[k].sort((x, y) => x - y); console.log(`COST ${k}: ${n} questions, $${d.toFixed(4)}, $${(d / n).toFixed(6)} each, middle ${t[t.length >> 1]} ms, slowest 5% ${t[Math.floor(t.length * .95)]} ms`); }
