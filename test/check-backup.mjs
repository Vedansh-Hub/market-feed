// The nightly backup (worker/backup.js) and putting it back (tools/backup/restore.mjs), on made-up databases.
//   node test/check-backup.mjs
import { DatabaseSync } from "node:sqlite";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { gunzipSync, gzipSync } from "node:zlib";
import { backupRead, backupTick, backupProblem, backupStatus, backupLink, backupFile, keepCopies, copyId, backupAsk } from "../worker/backup.js";
import { ensureSchema } from "../worker/archive.js";
let bad = 0; const ok = (c, m) => { console.log(`${c ? "OK  " : "FAIL"} ${m}`); if (!c) bad++; };

const wrap = s => { const all = async (q, ...p) => s.prepare(q).all(...p); return { all, run: async q => s.exec(q), batch: async l => { for (const [q, p] of l) s.prepare(q).run(...p); } }; };
const main = new DatabaseSync(":memory:"), db = wrap(main); await ensureSchema(db);
main.exec("CREATE TABLE sync (k TEXT PRIMARY KEY, doc TEXT NOT NULL, rev INTEGER NOT NULL, created INTEGER NOT NULL, touched INTEGER NOT NULL); CREATE INDEX sync_created ON sync (created)");
main.exec("CREATE TABLE alt (series TEXT NOT NULL, period TEXT NOT NULL, value REAL NOT NULL, at TEXT NOT NULL, PRIMARY KEY (series, period)); CREATE TABLE x_qpic (id INTEGER, part TEXT); CREATE TABLE chat_log (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER, note TEXT); CREATE TABLE empty_one (a TEXT)");
const put = main.prepare("INSERT INTO items (id, published, json, text) VALUES (?, ?, ?, ?)"), N = 9000;
main.exec("BEGIN");
for (let i = 0; i < N; i++) { const t = `RBI headline ${i} ₹5,000 crore "quoted" \\ back\nslash 😀 ${"x".repeat(i % 900)}`; put.run("i" + i, new Date(1.79e12 + i * 6e4).toISOString(), JSON.stringify({ title: t }), t.toLowerCase()); }
for (let i = 0; i < 40; i++) main.prepare("INSERT INTO sync VALUES (?, ?, 3, ?, ?)").run("k" + i, JSON.stringify({ note: "नोट ".repeat(i === 7 ? 250_000 : 500) }), 1.79e12 + i, i); // one very large Notebook
for (let i = 0; i < 50; i++) main.prepare("INSERT INTO alt VALUES ('gdp', ?, ?, 'x')").run("p" + i, i / 7);
main.exec("COMMIT; DELETE FROM items WHERE id = 'i5'; INSERT INTO chat_log (at, note) VALUES (5, NULL); INSERT INTO x_qpic VALUES (1, 'picture')");
for (const [k, v] of [["x_auth", '{"refresh":"SECRETTOKEN"}'], ["ready", "1"]]) main.prepare("INSERT INTO meta VALUES (?, ?)").run(k, v);
const chat = new DatabaseSync(":memory:"); chat.exec("CREATE TABLE msgs (id INTEGER PRIMARY KEY AUTOINCREMENT, text TEXT); INSERT INTO msgs (text) VALUES ('hello'), ('there')");
let chatDown = false;
const stores = [{ name: "main", read: o => backupRead(db.all, o) }, { name: "chat", read: async o => { if (chatDown && o.op === "page") throw new Error("chat: answer 500"); return JSON.parse(JSON.stringify(await backupRead(wrap(chat).all, o))); } }];

// A stand-in for R2.
const files = new Map(); let broken = false;
const bucket = {
  put: async (k, v) => { files.set(k, typeof v === "string" ? Buffer.from(v) : Buffer.from(broken ? v.slice(0, v.length - 9) : v)); },
  get: async k => files.has(k) ? { size: files.get(k).length, body: new Response(files.get(k)).body, text: async () => files.get(k).toString() } : null,
  delete: async k => { for (const x of [].concat(k)) files.delete(x); },
  list: async ({ prefix, delimiter }) => { const l = [...files.keys()].filter(k => k.startsWith(prefix)).sort(); return delimiter ? { delimitedPrefixes: [...new Set(l.map(k => prefix + k.slice(prefix.length).split("/")[0] + "/"))], truncated: false } : { objects: l.slice(0, 3).map(key => ({ key })), truncated: false }; },
};
const T0 = Date.parse("2026-12-26T08:00:00Z"), tick = (t, c) => backupTick(db, bucket, stores, t, c);

// ---- one copy ----
ok(await backupProblem(db, T0) === null, "before the first run /health says nothing");
let t = T0, r, n = 0; const slow = () => { let c = 0; return () => c += 15e3; }; // each file "takes" 15 s: two files a minute
do { r = await tick(t, slow()); t += 6e4; n++; } while (!r.done && n < 50);
ok(r.done && n > 1, `the first copy starts at once and is done in small steps (${n} minutes)`);
const id = copyId(T0), last = (await backupStatus(db, bucket)).last;
ok(id === "2026-12-26-1330" && last.id === id, "named after the Indian day and time");
const m = JSON.parse(files.get(`b/${id}/manifest.json`));
ok(m.rows["main.items"] === N - 1 && m.rows["main.sync"] === 40 && m.rows["chat.msgs"] === 2 && m.rows["main.empty_one"] === 0 && !("main.x_qpic" in m.rows), "every row counted, waiting pictures left out");
const whole = gunzipSync(Buffer.concat(Array.from({ length: m.parts }, (_, i) => files.get(`b/${id}/${String(i).padStart(4, "0")}.jsonl.gz`)))).toString();
ok(!whole.includes("SECRETTOKEN") && whole.includes('["ready"'), "the X login is never in a copy, other settings are");
ok(await tick(t) === null && await tick(Date.parse("2026-12-26T20:00:00Z")) === null, "nothing more that day, nor at 1:30 AM");

// ---- download: only with a fresh ticket ----
const ticket = await backupLink(db, bucket, id, T0), jobs = [];
ok(await backupFile(db, bucket, "0".repeat(48), () => {}, T0) === null && await backupFile(db, bucket, ticket, () => {}, T0 + 11 * 6e4) === null && await backupLink(db, bucket, "../x", T0) === null, "wrong, old or made-up links give nothing");
const file = Buffer.from(await (await backupFile(db, bucket, ticket, p => jobs.push(p), T0)).arrayBuffer()); await Promise.all(jobs);
ok(file.length === m.bytes && gunzipSync(file).toString() === whole, "the download is one whole .gz file");
ok((await backupStatus(db, bucket)).dl.id === id, "the Console knows it was downloaded");

// ---- putting it back ----
const dir = mkdtempSync("/tmp/backup-"); writeFileSync(dir + "/b.jsonl.gz", file);
const out = execFileSync(process.execPath, ["--no-warnings", new URL("../tools/backup/restore.mjs", import.meta.url).pathname, "--from", dir + "/b.jsonl.gz", "--to", dir + "/out", "--check"], { encoding: "utf8" });
ok(/same rows and the same contents/.test(out) && /Search works/.test(out), "restored: same rows, same contents, search works");
const back = new DatabaseSync(dir + "/out/main.sqlite");
ok(JSON.stringify(back.prepare("SELECT * FROM items ORDER BY id").all()) === JSON.stringify(main.prepare("SELECT * FROM items ORDER BY id").all()) && back.prepare("SELECT * FROM sync WHERE k = 'k7'").get().doc === main.prepare("SELECT * FROM sync WHERE k = 'k7'").get().doc, "headlines and a very large Notebook are exactly the same");
back.exec("INSERT INTO items VALUES ('new', '2027', '{}', 'zebra crossing')");
ok(back.prepare(`SELECT COUNT(*) AS n FROM search WHERE search MATCH '"zebra"'`).get().n === 1, "new headlines go into the restored search by themselves");

// ---- trouble ----
const next = Date.parse("2026-12-26T21:00:00Z"); // 2:30 AM on the 27th
chatDown = true; let e1 = ""; for (let i = 0; i < 6; i++) await tick(next + i * 6e4).catch(e => e1 = e.message);
ok(/chat/.test(e1) && !files.has(`b/${copyId(next)}/manifest.json`), "a store that doesn't answer = not finished, tried again");
ok(await backupProblem(db, T0 + 20 * 36e5) === null && /no complete backup for 31 hours \(chat: answer 500\)/.test(await backupProblem(db, T0 + 31 * 36e5)), "/health speaks up after 30 hours without a copy, with the reason");
chatDown = false; for (let i = 6; i < 12; i++) { r = await tick(next + i * 6e4); if (r?.done) break; }
ok(r?.done && JSON.parse(files.get(`b/${copyId(next)}/manifest.json`)).rows["main.items"] === N - 1, "then it goes on where it was, nothing twice");
broken = true; let e2 = ""; await backupAsk(db); await tick(next + 36e5).catch(e => e2 = e.message || "x"); broken = false;
ok(e2 !== "", "a file that can't be opened again is refused");
main.exec("DELETE FROM meta WHERE k IN ('backup_run', 'backup_ask')");
main.exec("DELETE FROM sync WHERE k <> 'k7'"); const third = Date.parse("2026-12-27T21:00:00Z");
for (let i = 0; i < 6; i++) { r = await tick(third + i * 6e4); if (r?.done) break; }
ok(r.lost?.[0] === "main.sync" && /far fewer rows/.test(await backupProblem(db, third)) && files.has(`b/${id}/manifest.json`), "readers' data suddenly gone = alarm, and no old copy is deleted");

main.exec("DELETE FROM meta WHERE k IN ('backup_last', 'backup_err')");
const deaf = [{ name: "main", read: async () => { throw new Error("no answer"); } }]; await backupTick(db, bucket, deaf, third).catch(() => {});
ok(/no answer/.test(await backupProblem(db, third + 400 * 36e5)), "a copy that can't even start is noticed too");

// ---- readers' synced data leaves a copy after 8 weeks (26 Dec) ----
{ const read = i => gunzipSync(Buffer.concat(Array.from({ length: JSON.parse(files.get(`b/${i}/manifest.json`)).parts }, (_, p) => files.get(`b/${i}/${String(p).padStart(4, "0")}.jsonl.gz`)))).toString();
  main.exec("INSERT INTO sync (k, doc, rev, created, touched) SELECT 'z' || value, '{\"private\":1}', 1, 1, 1 FROM json_each('[1,2,3]')");
  const run = async t => { for (let i = 0; i < 9; i++) { r = await tick(t + i * 6e4); if (r?.done) return copyId(t); } };
  const had = read(id).split("\n"), at55 = await run(T0 + 55 * 864e5);
  ok(read(id).split("\n").length === had.length && files.has(`b/${id}/manifest.json`), "a copy of 55 days still has it");
  const at57 = await run(T0 + 57 * 864e5), now = read(id), mm = JSON.parse(files.get(`b/${id}/manifest.json`));
  ok(mm.noSync && mm.rows["main.sync"] === 0 && !now.includes('["k7"') && mm.bytes === [...files].filter(([k]) => k.startsWith(`b/${id}/`) && k.endsWith(".gz")).reduce((n, [, v]) => n + v.length, 0), "after 57 days it is gone from the copy");
  ok(had.filter(x => !now.split("\n").includes(x)).length === 41 && now.split("\n").length === had.length - 41, "only those 40 rows and their heading went");
  ok(read(at55).includes('["z1"') && read(at57).includes('["z1"'), "newer copies keep it");
  const d2 = mkdtempSync("/tmp/backup-"); writeFileSync(d2 + "/b.jsonl.gz", gzipSync(now));
  const o2 = execFileSync(process.execPath, ["--no-warnings", new URL("../tools/backup/restore.mjs", import.meta.url).pathname, "--from", d2 + "/b.jsonl.gz", "--to", d2 + "/out", "--check"], { encoding: "utf8" });
  ok(/same rows and the same contents/.test(o2) && new DatabaseSync(d2 + "/out/main.sqlite").prepare("SELECT COUNT(*) AS n FROM sync").get().n === 0, "and it can still be put back"); }

// ---- which copies stay ----
const have = new Set(); for (let d = 0; d < 800; d++) { have.add(copyId(T0 + d * 864e5)); const k = keepCopies(have); for (const x of have) if (!k.has(x)) have.delete(x); }
const l = [...have].sort();
ok(l.length <= 27 && l.length >= 24 && keepCopies(l).size === l.length, `after 800 nights ${l.length} copies are kept`);
ok(new Set(l.map(x => x.slice(0, 7))).size >= 12 && l.slice(-7).every((x, i) => x.startsWith(new Date(T0 + (793 + i) * 864e5).toISOString().slice(0, 10))), "the last 7 days and 12 different months are there");
console.log(bad ? `\n${bad} FAILED` : "\nAll good"); process.exit(bad ? 1 : 0);
