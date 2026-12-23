// What a page gets on opening (owner, 24 Dec): the newest 300 headlines, plus every Important and Notable
// one of today and the 2 days before (IST) with its copies; `allFrom` says where the complete list ends.
//   node test/check-opening.mjs
import { DatabaseSync } from "node:sqlite";
import { Hub } from "../worker/worker.js";
process.removeAllListeners("warning");
let bad = 0;
const check = (ok, what) => { if (!ok) bad++; console.log((ok ? "ok    | " : "WRONG | ") + what); };
const doSql = db => ({ exec(sql, ...p) { const st = db.prepare(sql); const rows = st.columns().length ? st.all(...p) : (st.run(...p), []); return { toArray: () => rows, [Symbol.iterator]: () => rows[Symbol.iterator]() }; } });
const hubWith = list => {
  const db = new DatabaseSync(":memory:");
  db.exec("CREATE TABLE items (id TEXT PRIMARY KEY, published TEXT, json TEXT)");
  for (const it of list) db.prepare("INSERT INTO items VALUES (?, ?, ?)").run(it.id, it.published, JSON.stringify(it));
  return new Hub({ storage: { sql: doSql(db), getAlarm: async () => null, setAlarm: async () => {} }, blockConcurrencyWhile: f => f(), getWebSockets: () => [] }, {});
};
const now = Date.now(), IST = 330 * 60e3, DAY = 864e5;
const from = (Math.floor((now + IST) / DAY) - 2) * DAY - IST; // midnight IST two days ago
// One headline every 90 s for just under 3 days; every 20th Notable, every 100th Important; "k+7" repeats some of them.
const mk = n => Array.from({ length: n }, (_, k) => {
  const at = new Date(now - 60e3 - k * 90e3).toISOString();
  const l = k % 100 === 50 ? "major" : k % 20 === 10 ? "notable" : "normal";
  return { id: "h" + k, title: "Headline " + k, link: "https://x/" + k, summary: "text " + k, site: "Livemint", sources: ["Markets"], published: at, seen: at,
    ...(k % 40 === 3 ? { g: "h" + (k + 7) } : { ai: { l, w: "", s: "Short summary.", sv: 3, sk: 1 } }) };
});
const all = mk(2800), open = u => JSON.parse(hubWith(all).answer(new URL("https://hub/" + (u || ""))));
const a = open(), ids = new Set(a.items.map(x => x.id));
check(a.items.slice(0, 300).every((it, i) => it.id === "h" + i), "the newest 300 come first, none missing");
const hot = all.slice(300).filter(it => it.ai && it.ai.l !== "normal" && Date.parse(it.published) >= from);
check(hot.length > 20 && hot.every(it => ids.has(it.id)), `all ${hot.length} older Important / Notable ones of 3 days are there`);
const rest = a.items.slice(300);
check(rest.every(it => Date.parse(it.published) >= from), "nothing from before midnight IST two days ago");
const copies = rest.filter(it => it.g);
check(copies.length > 5 && copies.every(it => ids.has(it.g) && !it.summary) && rest.length === hot.length + copies.length, `beyond the 300 only those and their ${copies.length} copies (without summary)`);
check(a.allFrom === all[300].published, "allFrom = the newest headline left out");
check(a.items.every((it, i) => !i || a.items[i - 1].published >= it.published), "still newest first");
check(all[43].summary && hubWith(all).items.get("h343").summary, "the hub's own headlines keep their summary");
const small = JSON.parse(hubWith(mk(120)).answer(new URL("https://hub/")));
check(small.items.length === 120 && !small.allFrom, "fewer than 300: everything, no allFrom");
const s = open("?since=" + encodeURIComponent(all[900].published));
check(s.items.length === 900 && !s.allFrom, "?since is unchanged: everything after that time");
let ws = ""; hubWith(all).webSocketMessage({ deserializeAttachment: () => null, serializeAttachment() {}, send: m => ws = m }, "{}");
await 0; ws = JSON.parse(ws);
check(ws.items.length === a.items.length && ws.allFrom === a.allFrom, "live connection without a time: the same list");
console.log(bad ? `${bad} opening checks wrong` : "All opening checks passed");
process.exit(bad ? 1 : 0);
