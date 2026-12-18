// Personal sync (worker/sync.js) on Node's built-in SQLite standing in for D1.
//   node test/check-sync.mjs
import { DatabaseSync } from "node:sqlite";
import { syncAnswer, mergeFields, SyncRoom } from "../worker/sync.js";

const sql = new DatabaseSync(":memory:");
const db = {
  all: async (q, ...p) => sql.prepare(q).all(...p),
  batch: async stmts => stmts.map(([q, p]) => ({ meta: { changes: Number(sql.prepare(q).run(...p).changes) } })),
};
let bad = 0;
const ok = (cond, msg) => { console.log(`${cond ? "OK  " : "FAIL"} ${msg}`); if (!cond) bad++; };
const k = "a".repeat(64);
const get = async (since, key = k) => { const r = await syncAnswer(db, new Request(`https://x/sync?k=${key}&since=${since}`), new URL(`https://x/sync?k=${key}&since=${since}`)); return [r.status, await r.json()]; };
const post = async body => { const r = await syncAnswer(db, new Request("https://x/sync", { method: "POST", body: JSON.stringify(body) }), new URL("https://x/sync")); return [r.status, await r.json()]; };

ok((await get(0))[0] === 404, "unknown code → 404");
ok((await get(0, "xyz"))[0] === 400, "malformed code → 400");
ok((await post({ k, f: { "set:theme": { v: "dark", t: 1 } } }))[0] === 404, "writing to an unknown code without create → 404");
let [st, a] = await post({ k, create: true, since: 0, f: { "set:theme": { v: "dark", t: 100 }, "nb:x1": { v: { id: "x1", title: "A" }, t: 100 } } });
ok(st === 200 && a.f["set:theme"].v === "dark" && a.m > 0, "turn on sync: record created with both fields");
const m1 = a.m;
// Device B joins and adds a bookmark; device A gets only what changed since m1.
[st, a] = await post({ k, since: m1, f: { "nb:x2": { v: { id: "x2", title: "B" }, t: 200 } } });
ok(Object.keys(a.f).join() === "nb:x2", "a device gets only the changes since its last stamp");
[st, a] = await get(0);
ok(Object.keys(a.f).length === 3, "a new device gets everything");
// Newer change wins, older loses, delete beats an older add.
await post({ k, f: { "set:theme": { v: "light", t: 50 } } });
ok((await get(0))[1].f["set:theme"].v === "dark", "an older theme change loses");
await post({ k, f: { "nb:x1": { v: null, t: 300 } } });
await post({ k, f: { "nb:x1": { v: { id: "x1" }, t: 250 } } });
ok((await get(0))[1].f["nb:x1"].v === null, "a newer delete beats an older add");
await post({ k, f: { "nb:x1": { v: { id: "x1", title: "again" }, t: 400 } } });
ok((await get(0))[1].f["nb:x1"].v?.title === "again", "saving again later brings it back");
// Bad field names are ignored; oversize bodies refused.
await post({ k, f: { "evil": { v: 1, t: 999 }, "set:<script>": { v: 1, t: 999 } } });
ok(!("evil" in (await get(0))[1].f), "unknown field names are ignored");
ok((await post({ k, f: { "set:x": { v: "y".repeat(400000), t: 1e15 } } }))[0] === 413, "too-big upload refused");
// Stamps always rise, even within the same millisecond.
const before = (await get(0))[1].m;
await post({ k, f: { "set:a": { v: "1", t: 1 }, "set:b": { v: "2", t: 1 } } });
const after = await get(before);
ok(Object.keys(after[1].f).length === 2 && new Set(Object.values(after[1].f).map(f => f.s)).size === 2 && after[1].m > before, "two changes in one upload get two different rising stamps");
// Deleted bookmarks are forgotten after 90 days.
const doc = { f: { "nb:old": { v: null, t: 1, s: 1 } }, m: 1 };
mergeFields(doc, {}, Date.now());
ok(!doc.f["nb:old"], "deletes older than 90 days are dropped");
// A save is flagged so the Worker can tell the room (with who made it).
{
  const r = await syncAnswer(db, new Request("https://x/sync", { method: "POST", body: JSON.stringify({ k, d: "phone1", f: { "set:view": { v: "large", t: Date.now() } } }) }), new URL("https://x/sync"));
  ok(r.headers.get("X-Sync-Changed") && r.headers.get("X-Sync-Key") === k && r.headers.get("X-Sync-From") === "phone1", "a save is flagged for the room (code + device)");
  const r2 = await syncAnswer(db, new Request(`https://x/sync?k=${k}&since=0`), new URL(`https://x/sync?k=${k}&since=0`));
  ok(!r2.headers.get("X-Sync-Changed"), "a plain check is not flagged");
}
// The room: tells every OTHER open device of that code "changed" (a stand-in for Cloudflare's state).
{
  globalThis.WebSocketRequestResponsePair ||= class {};
  const sent = { phone1: [], laptop: [], tab2: [] };
  const socks = Object.keys(sent).map(d => ({ d, send: m => sent[d].push(m) }));
  const room = new SyncRoom({ setWebSocketAutoResponse() {}, getWebSockets: () => socks, getTags: ws => [ws.d] });
  const n = await (await room.fetch(new Request("https://room/notify?m=42&from=phone1"))).text();
  ok(n === "2" && !sent.phone1.length && JSON.parse(sent.laptop[0]).type === "changed" && JSON.parse(sent.tab2[0]).m === 42,
    "the room tells the other devices, not the one that saved");
  // "ask" (where are you reading?): passed to the OTHER devices only, at most once per 3 s per socket.
  for (const k in sent) sent[k].length = 0;
  for (const s of socks) { let att = null; s.serializeAttachment = v => { att = v; }; s.deserializeAttachment = () => att; s.close = () => { s.closed = true; }; }
  room.webSocketMessage(socks[0], "ask");
  ok(!sent.phone1.length && sent.laptop[0] === '{"type":"ask"}' && sent.tab2[0] === '{"type":"ask"}', "an ask goes to the other open devices, not back to the asker");
  room.webSocketMessage(socks[0], "ask");
  ok(sent.laptop.length === 1, "a second ask within 3 s is ignored");
  room.webSocketMessage(socks[1], "hello");
  ok(socks[1].closed === true, "anything else still closes the connection");
  const many = new SyncRoom({ setWebSocketAutoResponse() {}, getWebSockets: () => new Array(20).fill({}), getTags: () => [] });
  ok((await many.fetch(new Request("https://room/?d=x", { headers: { Upgrade: "websocket" } }))).status === 429, "a room takes at most 20 devices");
}
console.log(bad ? `\n${bad} check(s) failed` : "\nAll sync checks passed");
process.exit(bad ? 1 : 0);
