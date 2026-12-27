// Same-story grouping (worker/group.js + Rater /group + hub applyGroup). No real AI calls.
//   node test/check-group.mjs
import { groupIndex, groupCandidates, ROUNDUP } from "../worker/group.js";
import { Rater } from "../worker/rate.js";
import { Hub } from "../worker/worker.js";
process.removeAllListeners("warning");
let bad = 0;
const check = (ok, what) => { if (!ok) bad++; console.log((ok ? "ok    | " : "WRONG | ") + what); };

// 1. Word filter
// Times are relative to now (was a fixed 18 Dec date: the 24-hour repeat window made this test fail from 19 Dec 05:00 UTC).
const BASE = Date.now() - 10 * 3600e3;
const t = h => new Date(BASE + h * 3600e3).toISOString();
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

// 4. Shown once final (owner, 18 Dec night): repeat check, then rating, then summary; one push each
{
  const mk = () => {
    const hub = Object.create(Hub.prototype);
    Object.assign(hub, { items: new Map(), held: new Map(), unsaved: new Map(), raw: new Map(), lining: new Map(), rev: 0, v: "", sql: { exec: () => ({ toArray: () => [] }) }, bump() {}, trimMemory() {}, pushed: [] });
    hub.push = l => hub.pushed.push(...l.map(x => ({ id: x.id, g: x.g, l: x.ai?.l, s: x.ai?.s })));
    return hub;
  };
  const head = { id: "h", title: "Canada to invest $250 billion in India over 15 years", site: "CNBC-TV18", published: t(5), seen: t(5), ai: { l: "major" } };
  const nh = o => ({ ...o, published: t(7), seen: t(7) });
  const rep = nh({ id: "r1", title: "India gets $250 billion FDI commitment from Canada", site: "Times of India", link: "https://x/r1" });
  const plain = nh({ id: "n1", title: "Gold flat in quiet trade", site: "Mint", link: "https://x/n1" });
  const red = nh({ id: "n2", title: "Canada $250 billion: what experts say about the 15 years plan", site: "Mint", link: "https://x/n2" });
  const hub = mk();
  for (const x of [...filler, head]) hub.items.set(x.id, x);
  for (const x of [rep, plain, red]) hub.held.set(x.id, x);
  const asked = { rate: [], summary: [] };
  hub.env = { HOLD_MAX_MS: "500", RATER: { idFromName: () => "id", get: () => ({ fetch: async (u, init) => {
    const b = JSON.parse(init.body);
    if (u.includes("group")) return new Response(JSON.stringify(b.filter(j => j.id === "r1").map(j => ({ id: j.id, same: "h" }))));
    if (u.endsWith("/rate")) { asked.rate.push(...b.map(x => x.id)); return new Response(JSON.stringify(b.map(x => ({ id: x.id, ai: { l: x.id === "n2" ? "major" : "normal", w: "" } })))); }
    asked.summary.push(...b.map(x => x.id)); return new Response(JSON.stringify(b.map(x => ({ id: x.id, s: "Summary " + x.id }))));
  } }) } };
  hub.holdUntilFinal([rep, plain, red]);
  check(hub.pushed.length === 0, "nothing is shown before its AI work is done");
  await new Promise(r => setTimeout(r, 30));
  const p = id => hub.pushed.filter(x => x.id === id);
  check(p("r1").length === 1 && p("r1")[0].g === "h" && !asked.rate.includes("r1"), "a repeat goes out once, already folded (g), and is never rated");
  check(p("n1").length === 1 && p("n1")[0].l === "normal" && !asked.summary.includes("n1"), "a plain headline goes out once, rated, no summary");
  check(p("n2").length === 1 && p("n2")[0].l === "major" && p("n2")[0].s === "Summary n2", "a red one goes out once, with its summary");
  check(!hub.held.size && hub.items.has("r1") && hub.items.get("n2").seen !== t(7), "nothing left waiting; seen = when readers got it");

  // No summary at release (brand-new article page not readable yet): asked again later, shown live
  {
    const hub3 = mk(); let tries = 0;
    hub3.items.set("h", head);
    const brz = nh({ id: "b1", title: "Japan warns of possible major earthquake", site: "CNBC-TV18", link: "https://x/b1" });
    hub3.held.set("b1", brz);
    hub3.env = { HOLD_MAX_MS: "500", SUM_RETRY_MS: "30,30", RATER: { idFromName: () => "id", get: () => ({ fetch: async (u, init) => {
      const b = JSON.parse(init.body);
      if (u.endsWith("/rate")) return new Response(JSON.stringify(b.map(x => ({ id: x.id, ai: { l: "notable", w: "" } }))));
      tries++; return new Response(JSON.stringify(tries < 2 ? [] : b.map(x => ({ id: x.id, s: "Later summary" }))));
    } }) } };
    hub3.applySummary = Hub.prototype.applySummary;
    hub3.holdUntilFinal([brz]);
    await new Promise(r => setTimeout(r, 20));
    check(hub3.pushed.length === 1 && hub3.pushed[0].l === "notable" && !hub3.pushed[0].s, "bronze with no summary yet: still shown once (not held longer)");
    await new Promise(r => setTimeout(r, 150));
    check(tries === 2 && hub3.pushed.length === 2 && hub3.pushed[1].s === "Later summary", `…and the summary is asked again later and arrives live (${tries} tries)`);
  }

  // Safety limit: the AI hangs → released plain after HOLD_MAX; a late answer then updates it live
  const hub2 = mk(); let late;
  hub2.items.set("h", head);
  const slow = nh({ id: "s1", title: "Quiet news item", site: "Mint" });
  hub2.held.set("s1", slow);
  hub2.env = { HOLD_MAX_MS: "40", RATER: { idFromName: () => "id", get: () => ({ fetch: async () => { await new Promise(r => late = r); return new Response(JSON.stringify([{ id: "s1", ai: { l: "normal", w: "" } }])); } }) } };
  hub2.holdUntilFinal([slow]);
  await new Promise(r => setTimeout(r, 80));
  check(hub2.pushed.length === 1 && hub2.pushed[0].id === "s1" && !hub2.pushed[0].l && !hub2.held.size, "AI too slow: released plain at the safety limit");
  late(); await new Promise(r => setTimeout(r, 20));
  check(hub2.pushed.length === 2 && hub2.pushed[1].l === "normal", "the late rating then updates it live");

  // Sport, entertainment, party politics (owner, 24 Dec): stored for the Archive, never on the live list
  {
    const hub4 = mk(), saved = [], told = [];
    hub4.sql = { exec: (q, ...a) => { if (/^INSERT/.test(q)) saved.push(a[0]); return { toArray: () => [] }; } };
    hub4.notifySoon = l => told.push(...l.map(x => x.id));
    let bumps = 0; hub4.bump = () => bumps++;
    const film = nh({ id: "f1x", title: "Film review: a dull thriller", site: "NDTV Profit" }), ok = nh({ id: "k1x", title: "Quarterly tyre exports climb", site: "Mint" });
    const answer = l => ({ HOLD_MAX_MS: "500", RATER: { idFromName: () => "id", get: () => ({ fetch: async (u, init) => new Response(JSON.stringify(JSON.parse(init.body).map(x => ({ id: x.id, ai: { l: "normal", w: "", t: [], ...(x.id === "f1x" ? { off: "off" } : {}) } })))) }) } });
    hub4.env = answer();
    hub4.holdUntilFinal([film, ok]);
    await new Promise(r => setTimeout(r, 30));
    check(saved.includes("f1x") && !hub4.items.has("f1x") && !hub4.pushed.some(x => x.id === "f1x") && !told.includes("f1x") && !hub4.held.has("f1x"), "off the feed: stored for the Archive, not listed, not pushed, no notification");
    check(hub4.items.has("k1x") && hub4.pushed.length === 1 && bumps === 1, "…and the headline next to it goes out as usual");
    hub4.holdUntilFinal([{ ...film }]);
    await new Promise(r => setTimeout(r, 30));
    check(bumps === 1 && hub4.pushed.length === 1, "only off headlines: nothing is sent to readers");
    hub4.items.set("f1x", { ...film, ai: undefined });
    hub4.applyAi([{ id: "f1x", ai: { l: "normal", w: "", off: "off" } }], false);
    check(hub4.items.has("f1x") && !hub4.items.get("f1x").ai.off, "an answer after the 30 s limit never takes away a headline readers already have");
  }

  // AI down: released (plain) as soon as the calls fail
  const hub3 = mk(); hub3.items.set("h", head);
  const down = nh({ id: "d1", title: "Another headline", site: "Mint" });
  hub3.held.set("d1", down);
  hub3.env = { HOLD_MAX_MS: "5000", RATER: { idFromName: () => "id", get: () => ({ fetch: async () => { throw new Error("down"); } }) } };
  hub3.holdUntilFinal([down]);
  await new Promise(r => setTimeout(r, 20));
  check(hub3.pushed.length === 1 && hub3.pushed[0].id === "d1", "AI down: released at once, plain");
}

console.log(bad ? `\n${bad} grouping check(s) WRONG` : "\nAll grouping checks passed");
process.exit(bad ? 1 : 0);
