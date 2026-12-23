// Radar's wording rule with the real AI (workflow "Important AI check", models = "radar-wording"): the same stories with and without
// WORDING, to see that the reasons read as news tracking and that no matches are lost. Report only; costs about $0.70.
import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { readParams, readMatches, policyStories, whatIf, profile, radarSchema, addCompanies, WORDING } from "../worker/radar.js";
import { RADAR_SEED } from "../worker/radar-seed.js";
import { apiClient } from "../worker/rate.js";
const client = apiClient(process.env.ANTHROPIC_API_KEY), a = [];
const r = await (await fetch("https://api.mktflash.in/archive", { headers: { Origin: "https://mktflash.in" } })).json(); a.push(...r.items);
const J = f => JSON.parse(fs.readFileSync("docs/" + f)), pol = policyStories(J("policy.json"), J("policy-highlights.json"));
const stories = [...a.slice(0, 80).map(x => ({ src: "h", site: x.site, title: x.title, body: (x.ai?.s || x.summary || "").slice(0, 600) })), ...pol.filter((_, i) => i % Math.ceil(pol.length / 40) === 0).slice(0, 40).map(x => ({ src: "policy", title: x.title, body: x.body }))];
const cos = RADAR_SEED.map((c, i) => ({ ...c, cid: i + 1 })), cids = cos.map(c => c.cid);
console.log("stories", stories.length, "companies", cos.length);
const ADVICE = /\b(buy|sell|hold|target price|price target|upside|downside|bullish|bearish|positive|negative|good (news )?for|bad (news )?for|help(s|ed|ing)?|hurt(s|ing)?|benefit\w*|favou?r\w*|boost\w*|lift(s|ing)?)\b/i;
// Few at a time: the live site uses the same key, and the account has a limit on requests at once.
let busy = 0; const queue = [];
const ask = async p => { while (busy >= 4) await new Promise(r => queue.push(r)); busy++; try { for (let i = 0; ; i++) try { return await client.messages.create(p, { timeout: 180e3 }); } catch (e) { if (i >= 4) throw e; await new Promise(r => setTimeout(r, 15e3 * (i + 1))); } } finally { busy--; queue.shift()?.(); } };
async function run(name, off) {
  const out = await Promise.all(Array.from({ length: Math.ceil(stories.length / 10) }, async (_, b) => {
    const st = stories.slice(b * 10, b * 10 + 10), p = readParams(st, cos); if (off) p.system[0].text = p.system[0].text.replace(WORDING + "\n", "");
    const res = await ask(p);
    const m = readMatches((res.content || []).filter(x => x.type === "text").map(x => x.text).join(""), st.map((_, i) => b * 10 + i), cids); if (!m) console.log("UNREADABLE", name, b); return m || []; }));
  const m = out.flat(); console.log(`RUN ${name}: ${m.length} matches, ${m.filter(x => ADVICE.test(x.w)).length} with flagged words`); return m;
}
const [o1, o2, n1] = await Promise.all([run("old A", true), run("old B", true), run("new", false)]);
const key = m => m.k + "|" + m.cid, S = l => new Set(l.map(key)), both = (x, y) => [...S(x)].filter(k => S(y).has(k)).length;
console.log(`SAME old A/old B ${both(o1, o2)}, old A/new ${both(o1, n1)}, old B/new ${both(o2, n1)}`);
const show = (t, m) => console.log(`${t} ${ADVICE.test(m.w) ? "!! " : ""}${stories[m.k].title.slice(0, 70)} → ${cos[m.cid - 1].name}: ${m.w}`);
for (const m of n1) show("NEW", m);
for (const m of o1.filter(x => ADVICE.test(x.w))) show("OLD", m);
for (const m of o1.filter(x => S(o2).has(key(x)) && !S(n1).has(key(x)))) show("LOST", m);
const raw = new DatabaseSync(":memory:"), db = { all: async (q, ...p) => raw.prepare(q).all(...p).map(r => ({ ...r })), run: async q => { raw.exec(q); }, batch: async l => { for (const [q, p] of l) raw.prepare(q).run(...p); } };
await radarSchema(db); await addCompanies(db, RADAR_SEED, new Date(), 0);
for (const q of ["copper prices double", "the government bans Chinese CCTV and drone parts"]) for (const m of (await whatIf(db, client, q)).m || []) console.log("IF", q, "→", cos[m.cid - 1]?.name, ADVICE.test(m.w) ? "!!" : "", m.w);
for (const c of (await db.all("SELECT cid, name, place, about FROM radar_co LIMIT 3"))) await profile(db, client, c);
for (const c of await db.all("SELECT name, moves, sig FROM radar_co WHERE moves IS NOT NULL")) console.log("MOVES", JSON.stringify(c));
