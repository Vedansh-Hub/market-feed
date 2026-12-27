// The line under a headline in our own words (worker/ownline.js, live since 27 Dec), tried on real headlines.
// write → our own check (copied words, numbers) → second Haiku reads original + line: anything added? → one more try → else no line.
// The same 114 headlines as the first test + a fresh day. Also: does the second check catch the first test's mistakes?
// Workflow "Important AI check", models = line-check. About $0.15. Prints our texts only (public logs).
import { readFileSync } from "node:fs";
import { apiClient } from "../worker/rate.js";
import { ownLine, checkLine } from "../worker/ownline.js";

const api = apiClient(process.env.ANTHROPIC_API_KEY), H = { headers: { Origin: "https://mktflash.in" } };
const cost = {}, times = {};
let busy = 0; const queue = []; // at most 8 questions at once: the live site shares this key
const turn = async f => { if (busy >= 8) await new Promise(r => queue.push(r)); busy++; try { return await f(); } finally { busy--; queue.shift()?.(); } };
const client = { messages: { create: (body, opt) => turn(async () => {
  const t = Date.now(), r = await api.messages.create(body, { timeout: 60e3 }), u = r.usage, c = cost[opt.job] ||= [0, 0];
  (times[opt.job] ||= []).push(Date.now() - t); c[0]++; c[1] += (u.input_tokens * .1 + u.output_tokens * .5) / 1e6; return r;
}) } };
const one = async it => { const r = await ownLine(client, it); return { o: r.line, w: r.w, log: r.log }; };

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
{ const w = await Promise.all(first.filter(i => old.get(i.id)).map(async it => [it.id, await checkLine(client, it, old.get(it.id)).catch(e => "ERR " + e.message.slice(0, 60))])); for (const [id, y] of w) if (y) console.log("@@O " + JSON.stringify({ id, y })); console.log(`OLD lines: ${w.length} checked, ${w.filter(x => x[1]).length} refused`); }
for (const [k, [n, d]] of Object.entries(cost)) { const t = times[k].sort((x, y) => x - y); console.log(`COST ${k}: ${n} questions, $${d.toFixed(4)}, $${(d / n).toFixed(6)} each, middle ${t[t.length >> 1]} ms, slowest 5% ${t[Math.floor(t.length * .95)]} ms`); }
