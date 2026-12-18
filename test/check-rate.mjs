// Important by Claude Opus (worker/rate.js + the hub): answers read safely, the owner's examples go into
// the instructions, the daily cap holds, headlines are delivered FIRST and rated after, the owner's
// marks win over Opus. No real AI calls: a stand-in client answers.
//   node test/check-rate.mjs
import { DatabaseSync } from "node:sqlite";
import { Hub } from "../worker/worker.js";
import { Rater, readAnswer, withExamples, SYSTEM_OWNER } from "../worker/rate.js";
process.removeAllListeners("warning");
let bad = 0;
const check = (ok, what) => { if (!ok) bad++; console.log((ok ? "ok    | " : "WRONG | ") + what); };

// 1. Reading answers
check(readAnswer('{"level":"major","why":"RBI hikes","sectors":[]}')?.l === "major", "a clean answer is read");
check(readAnswer('Sure: {"level":"notable","why":"x"} done')?.l === "notable", "text around the JSON is ignored");
check(readAnswer('{"level":"normal","why":"something"}').w === "", "normal has no why line");
check(readAnswer('{"level":"huge"}') === null && readAnswer("no json") === null, "anything unexpected = no rating (stays plain)");
check(withExamples([]) === SYSTEM_OWNER, "no owner marks: the owner's definition alone");
const ex = withExamples([{ title: "China bans tungsten exports", level: "major" }, { title: "Gold falls 0.2%", level: "normal" }]);
check(ex.includes("- major: China bans tungsten exports") && ex.includes("normal (not important): Gold falls 0.2%"), "owner marks are added as examples");

// 2. The Rater with a stand-in client and a cap of 3 a day
const store = new Map();
const state = { storage: { get: async k => store.get(k), put: async (k, v) => store.set(k, v) }, blockConcurrencyWhile: f => f() };
let calls = 0, inFlight = 0, maxInFlight = 0;
const rater = new Rater(state, { ANTHROPIC_API_KEY: "test", AI_DAILY_MAX: "3" });
rater.client = { messages: { create: async ({ messages }) => {
  calls++; inFlight++; maxInFlight = Math.max(maxInFlight, inFlight);
  await new Promise(r => setTimeout(r, 20)); inFlight--;
  const t = messages[0].content;
  return { stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ level: /war|ban/i.test(t) ? "major" : /rbi/i.test(t) ? "notable" : "normal", why: "w" }) }] };
} } };
const ask = list => rater.fetch(new Request("https://rater/rate", { method: "POST", body: JSON.stringify(list) })).then(r => r.json());
const out = await ask([{ id: "a", title: "War breaks out", site: "X" }, { id: "b", title: "RBI tweaks rule", site: "X" }, { id: "c", title: "Gold flat", site: "X" }, { id: "d", title: "China ban", site: "X" }, { id: "e", title: "x", site: "X" }]);
check(out.find(x => x.id === "a")?.ai.l === "major" && out.find(x => x.id === "b")?.ai.l === "notable" && out.find(x => x.id === "c")?.ai.l === "normal", "rated: important / notable / neither");
check(calls === 3 && out.length === 3, `daily cap: only 3 of 5 were sent to Opus (sent ${calls})`);
check(maxInFlight <= 4, "never more than 4 at once");
const st = await (await rater.fetch(new Request("https://rater/status"))).json();
check(st.today.n === 3 && st.cap === 3, "status shows today's count and the cap");
const nokey = new Rater(state, {});
check((await (await nokey.fetch(new Request("https://rater/rate", { method: "POST", body: "[]" }))).json()).length === 0, "no API key: nothing is rated");

// 3. The hub: delivered first, rated after; owner wins
function doSql(db) {
  return { exec(sql, ...params) {
    const s = db.prepare(sql); const rows = s.columns().length ? s.all(...params) : (s.run(...params), []);
    return { toArray: () => rows, [Symbol.iterator]: () => rows[Symbol.iterator]() };
  } };
}
const db = new DatabaseSync(":memory:");
const sent = [];
const sock = { readyState: 1, send: m => sent.push(JSON.parse(m)) };
let release; const gate = new Promise(r => release = r);
const env = { RATER: { idFromName: () => "id", get: () => ({ fetch: async (url, init) => {
  const list = JSON.parse(init.body); await gate;
  return new Response(JSON.stringify(list.map(it => ({ id: it.id, ai: { l: /war/i.test(it.title) ? "major" : "normal", w: "why" } }))));
} }) } };
let xml = "<rss><channel></channel></rss>";
globalThis.fetch = async url => new Response(url.includes("livemint") ? xml : "<rss><channel></channel></rss>", { status: 200 });
const hub = new Hub({ storage: { sql: doSql(db), getAlarm: async () => null, setAlarm: async () => {} }, blockConcurrencyWhile: f => f(), getWebSockets: () => [sock] }, env);
for (const f of hub.feeds) hub.feedState.set(f.url, { hash: "x", next: 0, known: true });
const seedXml = `<rss><channel><item><title>Old one</title><link>https://x/old</link><pubDate>${new Date(Date.now() - 7200e3).toUTCString()}</pubDate></item></channel></rss>`;
xml = seedXml; await hub.refresh(); // first headline makes the list non-empty (seen: null)
for (const f of hub.feeds) hub.feedState.get(f.url).next = 0;
xml = `<rss><channel><item><title>War breaks out in region</title><link>https://x/war</link><pubDate>${new Date().toUTCString()}</pubDate></item>` + seedXml.slice(14);
sent.length = 0;
await hub.refresh();
const first = sent.find(m => m.items?.some(i => i.link === "https://x/war"));
check(first && !first.items.find(i => i.link === "https://x/war").ai, "the headline is delivered at once, plain (no waiting for Opus)");
release(); await new Promise(r => setTimeout(r, 30));
const again = sent.filter(m => m.items?.some(i => i.link === "https://x/war")).at(-1);
check(again !== first && again.items[0].ai?.l === "major", "about a second later it is sent again marked important");
const stored = JSON.parse(db.prepare("SELECT json FROM items WHERE id = 'https://x/war'").get().json);
check(stored.ai?.l === "major", "the mark is stored (and copied to the Archive by its new change number)");
check(!hub.items.get("https://x/old").ai, "headlines that weren't seen arriving aren't sent to Opus");
const v = hub.v;
const r = await hub.fetch(new Request("https://hub/ai", { method: "POST", body: JSON.stringify([{ id: "https://x/war", ai: { l: "normal" } }]) }));
check((await r.json()).changed === 1 && hub.items.get("https://x/war").ai.by === "owner" && hub.items.get("https://x/war").ai.l === "normal", "the owner's mark replaces Opus's");
check(hub.v !== v, "…and changes the version code (pages that only poll pick it up)");
hub.applyAi([{ id: "https://x/war", ai: { l: "major" } }], false);
check(hub.items.get("https://x/war").ai.l === "normal", "a later Opus answer never overrides the owner");

console.log(bad ? `\n${bad} check(s) WRONG` : "\nAll Important (Opus) checks passed");
process.exit(bad ? 1 : 0);
