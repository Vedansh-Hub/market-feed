// Put a backup back (worker/backup.js makes them; steps in README.md here).
//   node tools/backup/restore.mjs --from <file.jsonl.gz | r2:latest | r2:<id>> --to <folder | d1:<database name>> [--check]
// A folder = one SQLite file per store (main, chat, stats), to look at on any computer. d1:<name> = the main database, into
// an EMPTY Cloudflare database (made if it isn't there); it refuses the live one and any that already holds tables.
// --check reads everything back and compares it with the backup. Prints numbers only, never contents.
import { gunzipSync } from "node:zlib";
import { createHash } from "node:crypto";
import { readFileSync, mkdirSync, existsSync } from "node:fs";
const arg = k => { const i = process.argv.indexOf("--" + k); return i < 0 ? null : process.argv[i + 1]; };
const from = arg("from"), to = arg("to"), check = process.argv.includes("--check");
if (!from || !to) { console.log("Needs --from and --to, see the top of this file."); process.exit(1); }
const LIVE = "mktflash-archive", BUCKET = "mktflash-backups";
const acc = process.env.CLOUDFLARE_ACCOUNT_ID, api = `https://api.cloudflare.com/client/v4/accounts/${acc}`, auth = { Authorization: `Bearer ${process.env.CLOUDFLARE_API_TOKEN}` };
const cf = async (path, body, method) => {
  for (let i = 0; ; i++) {
    const r = await fetch(api + path, { method: method || (body ? "POST" : "GET"), headers: { ...auth, "Content-Type": "application/json" }, body: body && JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (r.ok && j.success !== false) return j;
    if (i < 3 && (r.status === 429 || r.status >= 500)) { await new Promise(f => setTimeout(f, 2000 * 2 ** i)); continue; }
    throw new Error(`${path.split("?")[0].replace(/[0-9a-f-]{36}/, "…")}: ${r.status} ${(j.errors || []).map(e => e.message).join("; ")}`);
  }
};
const obj = async key => { const r = await fetch(`${api}/r2/buckets/${BUCKET}/objects/${encodeURIComponent(key).replace(/%2F/g, "/")}`, { headers: auth }); if (!r.ok) throw new Error(`${key}: ${r.status}`); return Buffer.from(await r.arrayBuffer()); };

// ---------- The backup, file by file ----------
let parts, count = null;
if (from.startsWith("r2:")) {
  let id = from.slice(3);
  if (id === "latest") {
    const keys = []; let cur = "";
    do { const j = await cf(`/r2/buckets/${BUCKET}/objects?per_page=1000&prefix=b/${cur ? "&cursor=" + encodeURIComponent(cur) : ""}`); keys.push(...j.result.map(o => o.key)); cur = j.result_info?.is_truncated ? j.result_info.cursor : ""; } while (cur);
    id = keys.filter(k => k.endsWith("/manifest.json")).sort().at(-1)?.split("/")[1];
    if (!id) throw new Error("no finished backup in the storage");
  }
  const m = JSON.parse(await obj(`b/${id}/manifest.json`)); count = m.rows;
  console.log(`Backup ${id}: ${m.parts} files, ${(m.bytes / 1e6).toFixed(1)} MB`);
  parts = async function* () { for (let i = 0; i < m.parts; i++) yield gunzipSync(await obj(`b/${id}/${String(i).padStart(4, "0")}.jsonl.gz`)).toString("utf8"); };
} else parts = async function* () { yield gunzipSync(readFileSync(from)).toString("utf8"); };

// ---------- Where it goes: run(sql, params) ----------
const dbs = {};
if (to.startsWith("d1:")) {
  const name = to.slice(3);
  if (name === LIVE) throw new Error("That is the live database. Restore into a new one, then switch over (README.md).");
  let d = (await cf(`/d1/database?name=${encodeURIComponent(name)}`)).result.find(x => x.name === name);
  if (!d) d = (await cf("/d1/database", { name, primary_location_hint: "apac" })).result;
  dbs.main = async (sql, params) => (await cf(`/d1/database/${d.uuid}/query`, { sql, params: params || [] })).result[0].results;
  if ((await dbs.main("SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '\\_cf\\_%' ESCAPE '\\' AND name NOT LIKE 'sqlite\\_%' ESCAPE '\\'"))[0].n) throw new Error(`"${name}" isn't empty: nothing was changed`);
} else {
  const { DatabaseSync } = await import("node:sqlite"); mkdirSync(to, { recursive: true });
  for (const s of ["main", "chat", "stats"]) {
    if (existsSync(`${to}/${s}.sqlite`)) throw new Error(`${to}/${s}.sqlite is already there: nothing was changed`);
    const db = new DatabaseSync(`${to}/${s}.sqlite`); db.exec("PRAGMA synchronous = OFF");
    dbs[s] = async (sql, params) => { const st = db.prepare(sql); return st.columns().length ? st.all(...(params || [])) : (st.run(...(params || [])), []); };
  }
}

// ---------- Load ----------
const q = s => '"' + s.replace(/"/g, '""') + '"', MAX = 800e3;
const rows = {}, sums = {}, cols = {}; let schema = null, jobs = [];
const digest = r => createHash("sha256").update(JSON.stringify(r)).digest();
const add = (k, r) => { const h = digest(r), s = sums[k] ??= Buffer.alloc(32); for (let i = 0; i < 32; i++) s[i] ^= h[i]; };   // order doesn't matter
const send = async f => { jobs.push(f()); if (jobs.length >= 4) { await Promise.all(jobs); jobs = []; } };
for await (const text of parts()) {
  let h = null, buf = [], size = 0;
  const flush = async () => {
    if (!buf.length) return;
    const { s, t, c } = h, b = buf; buf = []; size = 0;
    if (!dbs[s]) return;
    const into = `INSERT INTO ${q(t)} (${c.map(q).join(", ")}) `;
    if (b.length === 1) return send(() => dbs[s](into + `VALUES (${c.map(() => "?").join(", ")})`, JSON.parse(b[0])));
    return send(() => dbs[s](into + `SELECT ${c.map((_, i) => `json_extract(value, '$[${i}]')`).join(", ")} FROM json_each(?)`, [`[${b.join(",")}]`]));
  };
  for (const line of text.split("\n")) {
    if (!line) continue;
    if (line[0] === "{") {
      await flush(); const o = JSON.parse(line);
      if (o.schema) { schema = o.schema; for (const [s, l] of Object.entries(schema)) if (dbs[s]) for (const x of l) if (x.type === "table" && !/^\s*CREATE VIRTUAL/i.test(x.sql)) await dbs[s](x.sql); }
      else { h = o; cols[`${o.s}.${o.t}`] = o.c; }
      continue;
    }
    const k = `${h.s}.${h.t}`; rows[k] = (rows[k] || 0) + 1; if (check) add(k, JSON.parse(line));
    if (size + line.length > MAX) await flush();
    buf.push(line); size += line.length + 1;
  }
  await flush();
}
await Promise.all(jobs);
if (!schema) throw new Error("this is not an MKT Flash backup");
// Indexes, the search index and what keeps it in step come last (faster, and every headline goes in once).
for (const [s, l] of Object.entries(schema)) if (dbs[s]) {
  const later = l.filter(x => x.type !== "table" || /^\s*CREATE VIRTUAL/i.test(x.sql));
  for (const x of later.filter(x => x.type === "table")) { await dbs[s](x.sql); await dbs[s](`INSERT INTO ${q(x.name)}(${q(x.name)}) VALUES ('rebuild')`); }
  for (const x of later.filter(x => x.type !== "table")) await dbs[s](x.sql);
}
console.log("Loaded:", Object.entries(rows).filter(([k]) => dbs[k.split(".")[0]]).map(([k, n]) => `${k} ${n}`).join(", "));

// ---------- Check ----------
if (check) {
  let bad = 0; const no = m => { console.log("WRONG:", m); bad++; };
  if (count) for (const [k, n] of Object.entries(count)) if ((rows[k] || 0) !== n) no(`${k}: ${rows[k] || 0} rows in the files, ${n} expected`);
  for (const k of Object.keys(rows)) {
    const i = k.indexOf("."), s = k.slice(0, i), t = k.slice(i + 1); if (!dbs[s]) continue;
    const want = sums[k]; sums[k] = Buffer.alloc(32); let after = 0, n = 0;
    const step = Math.max(1, Math.min(1000, (await dbs[s](`SELECT CAST(1e6 / (1 + MAX(b)) AS INTEGER) AS n FROM (SELECT ${cols[k].map(x => `COALESCE(LENGTH(${q(x)}), 0)`).join(" + ")} AS b FROM ${q(t)})`))[0].n * 4));
    for (;;) {
      const l = await dbs[s](`SELECT rowid AS "_r", * FROM ${q(t)} WHERE rowid > ? ORDER BY rowid LIMIT ${step}`, [after]);
      if (!l.length) break;
      for (const r of l) add(k, cols[k].map(c => r[c]));
      n += l.length; after = l.at(-1)._r;
    }
    if (n !== rows[k]) no(`${k}: ${n} rows, ${rows[k]} expected`); else if (!want.equals(sums[k])) no(`${k}: the contents differ`);
  }
  if (rows["main.items"]) {
    const a = (await dbs.main(`SELECT COUNT(*) AS n FROM search WHERE search MATCH '"rbi"'`))[0].n, b = (await dbs.main("SELECT COUNT(*) AS n FROM items WHERE text LIKE '%rbi%'"))[0].n;
    if (a !== b || !b) no(`the search finds ${a} headlines, ${b} expected`); else console.log(`Search works: "rbi" finds ${a} headlines`);
  }
  console.log(bad ? `${bad} problems` : "Checked: every table has the same rows and the same contents as the backup.");
  process.exitCode = bad ? 1 : 0;
}
