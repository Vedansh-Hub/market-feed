// Personal sync (worker/sync.js) on Node's built-in SQLite standing in for D1.
//   node test/check-sync.mjs
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { syncAnswer, syncTidy, goneAgain, syncProblem, mergeFields, mergePaper, SyncRoom } from "../worker/sync.js";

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
// Scripts and database commands (25 Dec, owner's question): a code that isn't a plain fingerprint is refused, text is only stored.
{
  const nasty = "'); DROP TABLE sync; -- <script>alert(1)</script> ${process.exit()}", n = () => sql.prepare("SELECT COUNT(*) AS n FROM sync").get().n, was = n();
  ok((await post({ k: nasty, create: true, f: {} }))[0] === 400 && (await get(0, nasty))[0] === 400, "a script or database command as the code → refused");
  await post({ k, f: { "nb:nasty": { v: { id: nasty, title: nasty }, t: 500 }, ["nb:" + nasty]: { v: nasty, t: 500 }, "__proto__": { v: 1, t: 500 } } });
  ok((await get(0))[1].f["nb:nasty"].v.title === nasty && n() === was, "the same inside a note → kept as plain text, table untouched");
  await post({ k, f: { "nb:nasty": { v: null, t: 501 }, ["nb:" + nasty]: { v: null, t: 501 } } });
}
// Stamps always rise, even within the same millisecond.
const before = (await get(0))[1].m;
await post({ k, f: { "set:a": { v: "1", t: 1 }, "set:b": { v: "2", t: 1 } } });
const after = await get(before);
ok(Object.keys(after[1].f).length === 2 && new Set(Object.values(after[1].f).map(f => f.s)).size === 2 && after[1].m > before, "two changes in one upload get two different rising stamps");
// Deleted bookmarks are forgotten after 90 days.
const doc = { f: { "nb:old": { v: null, t: 1, s: 1 } }, m: 1 };
mergeFields(doc, {}, Date.now());
ok(!doc.f["nb:old"], "deletes older than 90 days are dropped");
// Limits on NEW codes (25 Dec): everyone together per day, the total size, and a year without use.
{
  const make = async (key, o) => { const u = new URL("https://x/sync"); return (await syncAnswer(db, new Request(u, { method: "POST", body: JSON.stringify({ k: key, create: true, f: { "set:view": { v: "key", t: Date.now() } } }) }), u, o)).status; };
  ok(await make("1".repeat(64), { newPerDay: 1 }) === 429 && await make(k, { newPerDay: 1 }) === 200, "daily total reached: no new code, an existing one still works");
  ok(await make("1".repeat(64), { mayCreate: async () => false }) === 429 && await make("1".repeat(64)) === 200, "the Worker's per-address check decides on new codes");
  const old = Date.now() - 366 * 864e5, tenDays = Date.now() - 10 * 864e5, touched = key => sql.prepare("SELECT touched FROM sync WHERE k = ?").get(key)?.touched;
  sql.prepare("INSERT INTO sync VALUES (?, '{}', 1, ?, ?)").run("d".repeat(64), old, old);
  sql.prepare("UPDATE sync SET touched = ?, created = ? WHERE k = ?").run(tenDays, old, "1".repeat(64));
  await get(0, "1".repeat(64));
  ok(touched("1".repeat(64)) > Date.now() - 60e3, "only reading counts as use too");
  await syncTidy(db);
  ok(!touched("d".repeat(64)) && touched(k) && touched("1".repeat(64)), "a code unused for a year is deleted, others stay");
  // Throwaway codes: nothing saved + only used on the first day = gone after 30 days; anything else stays.
  {
    const D = 864e5, born = Date.now() - 31 * D, add = (key, f, created, used) => sql.prepare("INSERT INTO sync VALUES (?, ?, 1, ?, ?)").run(key, JSON.stringify({ f, m: 1 }), created, used), v = x => ({ v: x, t: 1, s: 1 });
    const set = { "set:theme": v("dark"), read: v({ lastSeen: 1 }) }, keys = ["e0", "e1", "e2", "e3", "e4", "e5"].map(x => x.repeat(32));
    add(keys[0], set, born, born + D / 2);                                    // junk
    add(keys[1], { ...set, "nb:x": v({ id: "x" }) }, born, born);              // a bookmark
    add(keys[2], { ...set, "set:chatCode": v("ABC") }, born, born);            // a chat member
    add(keys[3], set, born, born + 2 * D);                                     // came back on day 3
    add(keys[4], set, Date.now() - 29 * D, Date.now() - 29 * D);               // not 30 days yet
    add(keys[5], set, Date.now() - 2 * D, Date.now() - 2 * D);                 // opened again today
    await get(0, keys[5]);
    ok(touched(keys[5]) > Date.now() - 60e3, "the first use after day one is noted at once");
    await syncTidy(db);
    ok(keys.map(x => touched(x) ? 1 : 0).join("") === "011111", "only the empty code that was never used again is deleted after 30 days");
    for (const x of keys) sql.prepare("DELETE FROM sync WHERE k = ?").run(x);
  }
  ok(await syncProblem(db) === null, "small records: no warning");
  sql.exec("UPDATE meta SET v = '2000000000' WHERE k = 'sync_size'");
  ok(/sync records/.test(await syncProblem(db)) && await make("2".repeat(64)) === 200, "half full: a warning, still open");
  sql.exec("UPDATE meta SET v = '3000000001' WHERE k = 'sync_size'");
  ok(await make("3".repeat(64)) === 503 && await make(k) === 200, "full: no new codes (not called \"today\"), existing ones still work");
  sql.exec("DELETE FROM meta"); sql.prepare("DELETE FROM sync WHERE k <> ?").run(k);
}
// A save is flagged so the Worker can tell the room (with who made it).
{
  const r = await syncAnswer(db, new Request("https://x/sync", { method: "POST", body: JSON.stringify({ k, d: "phone1", f: { "set:view": { v: "large", t: Date.now() + 1000 } } }) }), new URL("https://x/sync"));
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
// Today's paper (23 Dec): two devices going through the same paper add up, nothing overwrites.
{
  const K = "b".repeat(64), P = "paper:2026-12-23";
  await post({ k: K, create: true, f: { [P]: { v: { at: "mint:c", p: 3, t: 100, r: { a: 90, b: 95 } }, t: 1000 }, paperDone: { v: ["2026-12-21"], t: 1000 } } });
  const [, r] = await post({ k: K, f: { [P]: { v: { at: "mint:b", p: 2, t: 80, r: { b: -96, x: 70 } }, t: 500 }, paperDone: { v: ["2026-12-22"], t: 400 } } });
  const v = r.f[P].v;
  ok(v.at === "mint:c" && v.p === 3, "the place is where you moved last, not who sent last");
  ok(v.r.a === 90 && v.r.x === 70 && v.r.b === -96, "stories read on both devices add up; a later undo wins");
  ok(r.f.paperDone.v.join() === "2026-12-21,2026-12-22", "finished days from both devices add up");
  const m = r.m;
  const [, again] = await post({ k: K, since: m, f: { [P]: { v: { r: { x: 70 }, p: 0, at: "", t: 0 }, t: 9e12 } } });
  ok(again.m === m && !Object.keys(again.f).length, "sending what's already known writes nothing");
  const many = {}; for (let i = 1; i <= 20; i++) many["paper:2026-11-" + String(i).padStart(2, "0")] = { v: { r: { a: 1 } }, t: 1 };
  await post({ k: K, f: many });
  const days = Object.keys((await get(0, K))[1].f).filter(n => n.startsWith("paper:"));
  ok(days.length === 14 && days.includes(P), "only the newest 14 papers are kept");
  ok(JSON.stringify(mergePaper({ r: { a: 1, b: 2 } }, { r: { c: 3 } })) === JSON.stringify(mergePaper({ r: { c: 3 } }, { r: { b: 2, a: 1 } })), "the order of merging makes no difference");
  ok(mergePaper(null, { pos: 4, read: ["a"] }).p === 4 && mergePaper(null, { pos: 4, read: ["a"] }).r.a === 1, "places saved before 23 Dec are understood");
  const body = f => readFileSync(new URL(f, import.meta.url), "utf8").match(/function mergePaper[\s\S]*?\n\s*return \{ \.\.\.later.*\n/)[0].replace(/^\s+/gm, "");
  ok(body("../worker/sync.js") === body("../docs/sync.js"), "worker/sync.js and docs/sync.js combine papers the same way");
}
// "Delete my synced data" (26 Dec): gone for good, on every device, also after an old backup is put back.
{ const K = "d".repeat(64), files = new Map(); let down = false;
  const bucket = { put: async (n, v) => { if (down) throw new Error("storage down"); files.set(n, { key: n, uploaded: new Date() }); }, delete: async l => { for (const n of l) files.delete(n); }, list: async ({ prefix }) => ({ objects: [...files.values()].filter(f => f.key.startsWith(prefix)), truncated: false }) };
  const ask = async body => { const r = await syncAnswer(db, new Request("https://x/sync", { method: "POST", body: JSON.stringify({ k: K, ...body }) }), new URL("https://x/sync"), { bucket }); return [r.status, await r.json(), r.headers]; };
  ok((await ask({ delete: true }))[0] === 404 && !files.size, "deleting a code that isn't there leaves nothing behind");
  await ask({ create: true, f: { "nb:p": { v: { id: "p", note: "private" }, t: 5 } } });
  const before = sql.prepare("SELECT * FROM sync WHERE k = ?").get(K);
  down = true; const f1 = await ask({ delete: true }).then(() => "", e => e.message); down = false;
  ok(f1 && sql.prepare("SELECT 1 FROM sync WHERE k = ?").get(K), "storage down = nothing deleted, the reader is told to try again");
  const [s1, , h] = await ask({ delete: true, d: "phone" });
  ok(s1 === 200 && h.get("X-Sync-Changed") && h.get("X-Sync-From") === "phone" && !sql.prepare("SELECT 1 FROM sync WHERE k = ?").get(K), "deleted at once, and the other devices are told");
  ok((await ask({ f: { "nb:p": { v: { id: "p" }, t: 9 } } }))[0] === 410 && (await ask({ create: true, f: {} }))[0] === 410 && (await get(0, K))[0] === 410, "no device can bring it back or make the code again");
  ok((await ask({ delete: true }))[0] === 200, "deleting twice is fine");
  sql.exec("DELETE FROM sync_gone"); sql.prepare("INSERT INTO sync (k, doc, rev, created, touched) VALUES (?, ?, ?, ?, ?)").run(before.k, before.doc, before.rev, before.created, before.touched);
  const others = sql.prepare("SELECT COUNT(*) AS n FROM sync").get().n;
  await goneAgain(db, bucket);
  ok((await get(0, K))[0] === 410 && sql.prepare("SELECT COUNT(*) AS n FROM sync").get().n === others - 1, "an old backup put back: deleted again, nobody else's touched");
  await goneAgain(db, bucket, Date.now() + 401 * 864e5); ok(!files.size, "the list itself is forgotten after 400 days"); }

console.log(bad ? `\n${bad} check(s) failed` : "\nAll sync checks passed");
process.exit(bad ? 1 : 0);
