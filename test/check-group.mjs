// Same-story grouping (worker/group.js + Rater /group + hub applyGroup). No real AI calls.
//   node test/check-group.mjs
import { groupIndex, groupCandidates, ROUNDUP } from "../worker/group.js";
import { Rater } from "../worker/rate.js";
import { Hub } from "../worker/worker.js";
process.removeAllListeners("warning");
let bad = 0;
const check = (ok, what) => { if (!ok) bad++; console.log((ok ? "ok    | " : "WRONG | ") + what); };

// 1. Word filter
const t = h => new Date(Date.UTC(2026, 11, 18, h)).toISOString();
const filler = Array.from({ length: 60 }, (_, i) => ({ id: "f" + i, title: `Nifty stocks market update number ${i} filler`, site: "S" + (i % 5), published: t(1) }));
const a = { id: "a", title: "Canada to invest $250 billion in India over 15 years: Goyal", site: "CNBC-TV18", published: t(5) };
const b = { id: "b", title: "India gets $250 billion FDI commitment from Canada", site: "Times of India", published: t(7) };
const c = { id: "c", title: "Canada invests $250 billion pledge repeated", site: "CNBC-TV18", published: t(6) }; // same site as a
const old = { id: "o", title: "Canada $250 billion plan first floated", site: "Mint", published: new Date(Date.UTC(2026, 11, 16, 5)).toISOString() };
const later = { id: "l", title: "Canada $250 billion deal: what it means", site: "Mint", published: t(9) };
const round = { id: "r", title: "Top10@10: Canada $250 billion, PSU banks and more", site: "CNBC-TV18", published: t(6) };
const idx = groupIndex([...filler, a, b, c, old, later, round]);
const cands = groupCandidates(b, idx).map(o => o.id);
check(cands.includes("a") && cands.includes("c"), "earlier headlines sharing uncommon words are candidates");
check(!cands.includes("o"), "older than 24 hours: not a candidate");
check(!cands.includes("l"), "published later: not a candidate");
check(!cands.includes("r") && ROUNDUP.test(round.title) && ROUNDUP.test("11:11 | Premier, Waaree fall; BOJ hike") && ROUNDUP.test("Buzzing Stocks On Friday: Black Box surges"), "round-ups are never grouped");
check(groupCandidates({ ...b, site: "CNBC-TV18" }, idx).every(o => o.site !== "CNBC-TV18"), "same site: not a candidate");
check(groupCandidates({ id: "z", title: "Gold flat in quiet trade", site: "X", published: t(8) }, idx).length === 0, "nothing in common: no AI call");
check(!("_w" in a), "the stored headline objects are not changed");

// 2. Rater /group with a stand-in client
const store = new Map();
const state = { storage: { get: async k => store.get(k), put: async (k, v) => store.set(k, v) }, blockConcurrencyWhile: f => f() };
const rater = new Rater(state, { ANTHROPIC_API_KEY: "test", AI_GROUP_MAX: "2" });
let calls = 0;
rater.client = { messages: { create: async ({ model, messages }) => {
  calls++; check(model === "claude-haiku-5-5", "grouping uses Haiku");
  return { stop_reason: "end_turn", content: [{ type: "text", text: /Canada/.test(messages[0].content.split("\n")[0]) ? "2" : "0" }] };
} } };
const ask = list => rater.fetch(new Request("https://rater/group", { method: "POST", body: JSON.stringify(list) })).then(r => r.json());
const out = await ask([
  { id: "b", title: b.title, site: b.site, cands: [{ id: "x", title: "x", site: "Y" }, { id: "a", title: a.title, site: a.site }] },
  { id: "q", title: "Gold flat", site: "X", cands: [{ id: "a", title: a.title, site: a.site }] },
  { id: "n", title: "No candidates", site: "X", cands: [] },
  { id: "d", title: "Canada again", site: "X", cands: [{ id: "a", title: a.title, site: a.site }, { id: "b", title: b.title, site: b.site }] },
]);
check(out.length === 1 && out[0].id === "b" && out[0].same === "a", "answer number 2 = the second candidate's id; 0 = no group");
check(calls === 2, `no candidates = no call; daily cap of 2 holds (calls ${calls})`);

// 3. Hub applyGroup: stores g = the story's first headline, never a loop
const items = new Map([["a", { id: "a" }], ["b", { id: "b", g: undefined }], ["c", { id: "c" }], ["d", { id: "d", g: "a" }]]);
const pushed = [];
const fake = { items, rev: 0, sql: { exec: () => ({}) }, bump() {}, push: l => pushed.push(...l) };
const n = Hub.prototype.applyGroup.call(fake, [{ id: "b", same: "a" }, { id: "c", same: "d" }, { id: "a", same: "b" }, { id: "zz", same: "a" }]);
check(items.get("b").g === "a" && items.get("c").g === "a", "linked to a headline that is itself grouped = joins that story's first headline");
check(!items.get("a").g, "a story's first headline never points back into its own story");
check(n === 2 && pushed.length === 2, "changed headlines are pushed again");

// 4. Repeat check first, then Opus (owner, 18 Dec): no candidates = rated at once; a repeat is never rated
{
  const head = { id: "h", title: "Canada to invest $250 billion in India over 15 years", site: "CNBC-TV18", published: t(5), seen: t(5) };
  const rep = { id: "r1", title: "India gets $250 billion FDI commitment from Canada", site: "Times of India", published: t(7), seen: t(7) };
  const fresh = { id: "n1", title: "Gold flat in quiet trade", site: "Mint", published: t(7), seen: t(7) };
  const other = { id: "n2", title: "Canada $250 billion: what experts say about the 15 years plan", site: "Mint", published: t(7), seen: t(7) };
  const items = new Map([...filler, head, rep, fresh, other].map(x => [x.id, x]));
  const rated = [];
  let release; const gate = new Promise(r => release = r);
  const hub = { items, rev: 0, sql: { exec: () => ({}) }, bump() {}, push() {}, rateSoon: l => rated.push(l.map(x => x.id)),
    applyGroup: Hub.prototype.applyGroup,
    env: { RATER: { idFromName: () => "id", get: () => ({ fetch: async (u, init) => { await gate; return new Response(JSON.stringify(JSON.parse(init.body).filter(j => j.id === "r1").map(j => ({ id: j.id, same: "h" })))); } }) } } };
  Hub.prototype.groupThenRate.call(hub, [rep, fresh, other]);
  check(rated.length === 1 && rated[0].join() === "n1", "no possible match: rated at once, before the repeat check answers");
  release(); await new Promise(r => setTimeout(r, 20));
  check(rep.g === "h", "the repeat folds into its story");
  check(rated.length === 2 && rated[1].join() === "n2", "after the check: only the non-repeat is rated; the repeat never goes to Opus");
}

console.log(bad ? `\n${bad} grouping check(s) WRONG` : "\nAll grouping checks passed");
process.exit(bad ? 1 : 0);
