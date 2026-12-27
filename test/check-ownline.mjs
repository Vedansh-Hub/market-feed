// The line under a headline in our own words (27 Dec): the publisher's description is never shown, sent or stored; Haiku's line is
// checked by our code and by a second Haiku; refused twice = the headline alone; Highlights replace it. The real Hub and the real
// Rater on node:sqlite, made-up feeds, a stand-in for Claude.
//   node --no-warnings test/check-ownline.mjs
import { DatabaseSync } from "node:sqlite";
import { Hub } from "../worker/worker.js";
import { Rater } from "../worker/rate.js";
import { worthLine, WRITE, CHECK } from "../worker/ownline.js";
import { searchText } from "../worker/archive.js";
let bad = 0;
const ok = (c, m) => { console.log((c ? "OK   " : "FAIL ") + m); if (!c) bad++; };
const wait = ms => new Promise(r => setTimeout(r, ms));
const until = async f => { for (let i = 0; i < 100 && !f(); i++) await wait(20); return f(); };

ok(worthLine("Sensex falls", "Banks led the losses as foreign funds sold shares") && !worthLine("Sensex falls as banks drop sharply today", "Sensex falls, as banks drop sharply today.") && !worthLine("X", "By PTI") && !worthLine("X", undefined), "empty, tiny and repeated descriptions need no line");

// Stories: [title, description, what the writer says on each try, what the checker finds wrong with a line]
const D = "The company said its board had approved the plan to raise Rs 500 crore through bonds within the next six months, PTI reported";
const S = {
  plain: ["Alpha Tools to raise money", D, ["Alpha plans a Rs 500 crore bond sale over half a year."]],
  fixed: ["Beta Mills board meets", D, ["Its board had approved the plan to raise Rs 500 crore through bonds.", "Beta wants Rs 500 crore from bonds."]],
  number: ["Gamma Pipes board meets", D, ["Gamma wants Rs 700 crore.", "Gamma may sell Rs 500 crore of bonds."]],
  refused: ["Delta Foods board meets", D, ["Delta will cut debt with bonds.", "Delta will cut debt soon."]],
  empty: ["Epsilon board clears bond plan", "Click here to read the full story on our website", [""]],
  red: ["War widens in the Gulf", D, ["A line for red."]],
  bare: ["War talks fail again", D, ["Talks ended without a deal."]],
  slow: ["Zeta Power board meets", D, ["Zeta wants Rs 500 crore."]],
  down: ["Kappa Steel board meets", D, [null]],
};
const key = t => Object.keys(S).find(k => t.includes(S[k][0])), tries = {}, seen = { write: 0, check: 0, sum: "" };
let slowGate = null, articles = "";
const claude = async ({ system, messages }) => {
  const sys = typeof system === "string" ? system : system[0].text, u = messages[0].content, k = key(u), say = t => ({ stop_reason: "end_turn", content: [{ type: "text", text: t }] });
  if (sys === WRITE) { seen.write++; const n = tries[k] = (tries[k] || 0) + 1; if (k === "slow") await slowGate; const l = S[k][2][n - 1]; if (k === "down") throw new Error("overloaded"); return say(JSON.stringify({ line: l })); }
  if (sys === CHECK) { seen.check++; return say(JSON.stringify({ wrong: /cut debt/.test(u.split("New line:")[1]) ? "cut debt: not said" : "" })); }
  if (/first pass/.test(sys)) return say(JSON.stringify({ screen: /War/.test(u) ? "major" : "routine", tags: [] }));
  if (/summary/i.test(sys)) { seen.sum += u; return k === "red" ? say("The Gulf conflict has spread to two more ports, and oil shipments are delayed. Refiners may pay more.") : say("SKIP"); }
  return say(JSON.stringify({ level: /War/.test(u) ? "major" : "normal", why: "w" }));
};
const doSql = db => ({ exec(sql, ...p) { const st = db.prepare(sql); const rows = st.columns().length ? st.all(...p) : (st.run(...p), []); return { toArray: () => rows, [Symbol.iterator]: () => rows[Symbol.iterator]() }; } });
const EMPTY = "<rss><channel></channel></rss>"; let xml = EMPTY, xmlPib = "";
globalThis.fetch = async u => new Response(String(u).includes("cnbctv18.com/common") || String(u).includes("cnbctv18.com") && !String(u).includes("/story-") ? xml : EMPTY, { status: 200 });
const story = k => `<item><title>${S[k][0]}</title><link>https://www.cnbctv18.com/market/story-${k}.htm</link><description>${S[k][1]}</description><pubDate>${new Date(Date.now() - 60e3).toUTCString()}</pubDate></item>`;
const make = (db, extra = {}) => {
  const st = new Map(), rater = new Rater({ storage: { get: async k => st.get(k), put: async (k, v) => st.set(k, v) }, blockConcurrencyWhile: f => f() }, { ANTHROPIC_API_KEY: "x", ...extra });
  rater.client = { messages: { create: claude } };
  const sent = [], hub = new Hub({ storage: { sql: doSql(db), getAlarm: async () => null, setAlarm: async () => {} }, blockConcurrencyWhile: f => f(), getWebSockets: () => [{ readyState: 1, send: m => sent.push(...(JSON.parse(m).items || []).map(i => structuredClone(i))) }] },
    { RATER: { idFromName: () => 1, get: () => ({ fetch: (u, o) => rater.fetch(new Request(u, o)) }) }, LINE_WAIT_MS: 150, SUM_RETRY_MS: "99999999", ...extra });
  for (const f of hub.feeds) hub.feedState.set(f.url, { hash: "x", next: 0, known: true });
  return { hub, rater, sent };
};
const db = new DatabaseSync(":memory:"); db.exec("CREATE TABLE items (id TEXT PRIMARY KEY, published TEXT, json TEXT)");
const t0 = new Date(Date.now() - 36e5).toISOString(); db.prepare("INSERT INTO items VALUES (?, ?, ?)").run("old", t0, JSON.stringify({ id: "old", title: "Old headline", link: "https://x/old", summary: "", site: "CNBC-TV18", sources: ["Markets"], published: t0, seen: t0, ai: { l: "normal", w: "" } }));
const { hub, rater, sent } = make(db);
const again = async h => { for (const f of h.feeds) h.feedState.get(f.url).next = 0; await h.refresh(); };
const at = k => [...hub.items.values()].find(i => i.title === S[k][0]), stored = () => db.prepare("SELECT json FROM items").all().map(r => r.json).join("\n"), pushes = k => sent.filter(i => i.title === S[k][0]);

// 1. An ordinary headline
xml = `<rss><channel>${story("plain")}</channel></rss>`; await again(hub); await until(() => at("plain"));
ok(at("plain")?.summary === S.plain[2][0] && pushes("plain").length === 1 && pushes("plain")[0].summary === S.plain[2][0], "it comes out once, with our line already in it");
// 2. Each kind of trouble
for (const k of ["fixed", "number", "refused", "empty", "down"]) { xml = `<rss><channel>${story(k)}</channel></rss>`; await again(hub); await until(() => at(k)); await wait(40); }
ok(at("fixed").summary === S.fixed[2][1] && at("number").summary === S.number[2][1], "copied words and a wrong number are caught by our own check; the second try is shown");
ok(at("refused").summary === "" && at("refused").nl === 1 && tries.refused === 2, "refused twice by the second Haiku: the headline alone");
ok(at("empty").summary === "" && tries.empty === 1, "nothing beyond the headline: no line, asked once");
ok(at("down").summary === "" && !at("down").nl, "Claude down: the headline comes out alone");
// 3. Important: Highlights win; without them, our line stands in
xml = `<rss><channel>${story("red")}</channel></rss>`; await again(hub); await until(() => at("red")); await wait(40);
ok(at("red").ai.l === "major" && /two more ports/.test(at("red").ai.s), "an Important headline gets its Highlights");
ok(seen.sum.includes(D), "…and Highlights are still written from the publisher's description when the article can't be opened");
xml = `<rss><channel>${story("bare")}</channel></rss>`; await again(hub); await until(() => at("bare")); await wait(40);
ok(at("bare").ai.l === "major" && !at("bare").ai.s && at("bare").summary === S.bare[2][0] && pushes("bare")[0].summary === S.bare[2][0], "an Important headline without Highlights shows our line");
hub.applySummary([{ id: at("bare").id, s: "Highlights that came later, from the article itself." }]);
ok(/came later/.test(at("bare").ai.s), "…until they arrive");
// 4. A slow line never holds the headline for long
let open; slowGate = new Promise(r => open = r);
xml = `<rss><channel>${story("slow")}</channel></rss>`; await again(hub); await until(() => at("slow"));
ok(at("slow") && at("slow").summary === "" && at("slow").hw < 1500, "a slow line: the headline goes out without it");
open(); await until(() => at("slow").summary);
ok(at("slow").summary === S.slow[2][0] && pushes("slow").at(-1).summary === S.slow[2][0], "…and the line is added live");
// 5. The original is nowhere
const all = [stored(), JSON.stringify(sent), hub.answer(new URL("https://hub/")), JSON.parse(hub.changes(new URL("https://hub/changes?r=-1"))).rows.map(r => r.json + searchText(JSON.parse(r.json))).join()].join("\n");
ok(!/PTI reported|board had approved|Click here/i.test(all), "the publisher's description is in no answer, no push, no database row, not in the Archive's copy");
// 6. A restart, and the same feed again: nobody is asked twice
const w0 = seen.write, two = make(db); xml = `<rss><channel>${["refused", "empty", "plain"].map(story).join("")}</channel></rss>`; await again(two.hub); await wait(80);
ok(seen.write === w0 && !/PTI reported/.test(stored()), "after a restart no line is written again, and the original doesn't come back");
// 7. The day's limit
{ const d = new DatabaseSync(":memory:"), x = make(d, { AI_LINE_MAX: "1" }), b = o => new Request("https://rater/line", { method: "POST", body: JSON.stringify(o) }); tries.plain = 0;
  const one = await (await x.rater.fetch(b({ id: 1, title: S.plain[0], site: "X", summary: D }))).json(), n = await (await x.rater.fetch(b({ id: 2, title: S.plain[0], site: "X", summary: D }))).json(), s = await (await x.rater.fetch(new Request("https://rater/status"))).json();
  ok(one.s && n.s === undefined && s.today.nl === 1 && s.caps.line === 1, "over the day's limit: no line, and Console → Limits sees both numbers"); }
ok(rater.lines.ok >= 5 && rater.lines.hidden === 1 && rater.lines.empty === 1 && rater.lines.second === 2, "the desk counts how lines went " + JSON.stringify(rater.lines));

console.log(bad ? `\n${bad} FAILED` : "\nAll own-line checks passed");
process.exit(bad ? 1 : 0);
