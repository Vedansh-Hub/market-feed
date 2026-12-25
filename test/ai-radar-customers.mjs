// Radar with one more sentence about main customers (owner, 25 Dec: a Coal India story wasn't linked to Eimco Elecon), with the real AI (workflow "Important AI check",
// models = "radar-customers"): the same stories twice without and twice with it, so chance isn't taken for its effect. Report only; costs about $0.80.
import { readParams, readMatches } from "../worker/radar.js";
import { RADAR_SEED, RADAR_LONG } from "../worker/radar-seed.js";
import { apiClient } from "../worker/rate.js";
const NEW = "News about a main customer named in a company's description counts, also when it is about that customer's contracts, spending, accounts or investigations.";
const AT = "and catch the link that a quick reader would miss."; // the sentence goes right after this one
const client = apiClient(process.env.ANTHROPIC_API_KEY), from = new Date(Date.now() - 3 * 864e5).toISOString();
const get = async q => (await (await fetch("https://api.mktflash.in/archive" + q, { headers: { Origin: "https://mktflash.in" } })).json()).items || [];
const fresh = l => l.filter(x => !x.g && !x.ai?.off && x.seen > from && x.site !== "PIB");
const about = (await Promise.all(["CAG CIL", "Coal India", "coalfields", "coal companies", "Hindustan Zinc", "Power Grid", "Indian Railways", "CONCOR", "HPCL", "Siemens", "Airports Authority", "metro rail"].map(w => get("?q=" + encodeURIComponent(w))))).flatMap(l => fresh(l).slice(0, 7));
const pick = new Map(about.slice(0, 60).map(x => [x.id, x])); const named = pick.size; for (const x of fresh(await get(""))) if (pick.size < 140) pick.set(x.id, x);
const stories = [...pick.values()].map(x => ({ src: "h", site: x.site, title: x.title, body: (x.ai?.s || x.summary || "").slice(0, 600) }));
const long = new Map(RADAR_LONG), cos = RADAR_SEED.map((c, i) => ({ ...c, about: long.get(c.name) || c.about, cid: i + 1 })), cids = cos.map(c => c.cid);
console.log(`stories ${stories.length} (${named} about possible customers), companies ${cos.length}, long texts ${cos.filter(c => long.has(c.name)).length}`);
let busy = 0, usd = 0; const queue = [];
const ask = async p => { while (busy >= 4) await new Promise(r => queue.push(r)); busy++; try { for (let i = 0; ; i++) try { return await client.messages.create(p, { timeout: 180e3 }); } catch (e) { if (i >= 4) throw e; await new Promise(r => setTimeout(r, 15e3 * (i + 1))); } } finally { busy--; queue.shift()?.(); } };
const one = async (b, on) => {
  const st = stories.slice(b * 10, b * 10 + 10), p = readParams(st, cos); if (on) { const t = p.system[0].text; if (!t.includes(AT)) throw new Error("place not found"); p.system[0].text = t.replace(AT, AT + " " + NEW); }
  const r = await ask(p), u = r.usage; usd += (u.input_tokens * 4 + u.output_tokens * 20 + (u.cache_read_input_tokens || 0) * .2 + (u.cache_creation_input_tokens || 0) * 8) / 1e6;
  const m = readMatches((r.content || []).filter(x => x.type === "text").map(x => x.text).join(""), st.map((_, i) => "s" + (b * 10 + i)), cids); if (!m) console.log("UNREADABLE", b, on); return m || []; };
const run = async on => { const first = await one(0, on), rest = await Promise.all(Array.from({ length: Math.ceil(stories.length / 10) - 1 }, (_, b) => one(b + 1, on))); return [first, ...rest].flat(); }; // the first one alone: the others then reuse the remembered text
const two = async on => { const a = await run(on); return [a, await run(on)]; };
const [[o1, o2], [n1, n2]] = await Promise.all([two(false), two(true)]);
const key = m => m.k + "|" + m.cid, S = l => new Set(l.map(key)), [A, B, C, D] = [o1, o2, n1, n2].map(S), W = new Map([...o1, ...o2, ...n1, ...n2].map(m => [key(m), m]));
console.log(`MATCHES without ${o1.length} / ${o2.length}, with ${n1.length} / ${n2.length}; $${usd.toFixed(2)}`);
const line = (t, k) => { const m = W.get(k), i = +m.k.slice(1); console.log(`${t} ${stories[i].title.slice(0, 110)} → ${cos[m.cid - 1].name} [${m.t || m.c}]: ${m.w}`); };
for (const k of W.keys()) { const o = A.has(k) + B.has(k), n = C.has(k) + D.has(k); line(`${o}/${n} ${n > o ? "MORE" : n < o ? "LESS" : "same"}`, k); }
