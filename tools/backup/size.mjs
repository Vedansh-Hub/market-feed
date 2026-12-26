// How big is the main database (Cloudflare D1 "mktflash-archive"), table by table? Read only; prints numbers, never contents.
// Run by the "Database size" workflow (by hand). Used to plan the backups (owner, 26 Dec).
import { gzipSync } from "node:zlib";
const acc = process.env.CLOUDFLARE_ACCOUNT_ID, head = { Authorization: `Bearer ${process.env.CLOUDFLARE_API_TOKEN}`, "Content-Type": "application/json" };
const api = "https://api.cloudflare.com/client/v4";
const call = async (path, body) => {
  const r = await fetch(api + path, { headers: head, method: body ? "POST" : "GET", body: body && JSON.stringify(body) });
  const j = await r.json();
  if (!r.ok || j.success === false) throw new Error(`${r.status} ${(j.errors || []).map(e => e.message).join("; ")}`);
  return j;
};
const mb = n => (n / 1e6).toFixed(2).padStart(9) + " MB";
const db = (await call(`/accounts/${acc}/d1/database?name=mktflash-archive`)).result[0];
const at = `/accounts/${acc}/d1/database/${db.uuid}`;
const q = async sql => (await call(at + "/query", { sql })).result[0].results;
console.log("Whole database on disk (with search index):", mb((await call(at)).result.file_size));

// Readers' own things and logins are only counted, never fetched.
const PRIVATE = /^(sync|chat_|meta$|x_)/;
const tables = (await q("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")).map(r => r.name)
  .filter(n => !/^(sqlite_|_cf_|search)/.test(n));
let raw = 0, packed = 0;
if (!process.argv.includes("--backups"))
for (const t of tables) {
  const cols = (await q(`SELECT name FROM pragma_table_info('${t}')`)).map(r => r.name);
  const len = cols.map(c => `COALESCE(LENGTH(CAST("${c}" AS BLOB)), 0)`).join(" + ");
  const { n, b } = (await q(`SELECT COUNT(*) AS n, COALESCE(SUM(${len}), 0) AS b FROM "${t}"`))[0];
  let ratio = 0.4, how = "assumed";
  if (n && !PRIVATE.test(t)) {
    const step = Math.max(1, Math.floor(n / 500));
    const s = JSON.stringify(await q(`SELECT * FROM "${t}" WHERE rowid % ${step} = 0 LIMIT 500`));
    if (s.length > 2000) {
      const bytes = (await q(`SELECT COALESCE(SUM(${len}), 0) AS b FROM (SELECT * FROM "${t}" WHERE rowid % ${step} = 0 LIMIT 500)`))[0].b;
      ratio = gzipSync(s).length / bytes; how = "measured";
    }
  }
  raw += b; packed += b * ratio;
  console.log(t.padEnd(14), String(n).padStart(8), "rows", mb(b), " compressed", mb(b * ratio), `(${how})`);
}
console.log("All tables:", mb(raw), " one compressed copy:", mb(packed));

console.log("\nGrowth, last 7 whole days (rows, size):");
for (const [t, c] of [["items", "published"], ["reads", "day"], ["pib", "day"], ["radar_story", "day"]]) try {
  const cols = (await q(`SELECT name FROM pragma_table_info('${t}')`)).map(r => r.name);
  const len = cols.map(x => `COALESCE(LENGTH(CAST("${x}" AS BLOB)), 0)`).join(" + ");
  const r = await q(`SELECT substr("${c}", 1, 10) AS d, COUNT(*) AS n, SUM(${len}) AS b FROM "${t}" WHERE "${c}" >= date('now', '-7 days') AND "${c}" < date('now') GROUP BY d ORDER BY d`);
  console.log(t.padEnd(14), r.map(x => `${x.d.slice(5)}: ${x.n} / ${(x.b / 1e6).toFixed(2)} MB`).join(" | "));
} catch (e) { console.log(t, e.message); }
console.log("oldest headline:", (await q("SELECT MIN(published) AS m FROM items"))[0].m);

// The separate stores (headline hub, chat room, visitor numbers…): Cloudflare's own figures, if the key may read them.
try {
  const since = new Date(Date.now() - 2 * 864e5).toISOString().slice(0, 10);
  const j = await call("/graphql", { query: `{viewer{accounts(filter:{accountTag:"${acc}"}){durableObjectsSqlStorageGroups(limit:100,filter:{date_geq:"${since}"}){max{storedBytes} dimensions{namespaceId}}}}}` });
  if (j.errors) throw new Error(j.errors.map(e => e.message).join("; "));
  const names = Object.fromEntries((await call(`/accounts/${acc}/workers/durable_objects/namespaces?per_page=100`)).result.map(x => [x.id, x.class || x.name]));
  console.log("\nSeparate stores:");
  for (const g of j.data.viewer.accounts[0].durableObjectsSqlStorageGroups) console.log((names[g.dimensions.namespaceId] || "?").padEnd(14), mb(g.max.storedBytes));
} catch (e) { console.log("\nSeparate stores: not readable:", e.message); }

// The backups' storage (R2): switched on, and may our key use it?
try { console.log("\nR2:", (await call(`/accounts/${acc}/r2/buckets`)).result.buckets.map(b => b.name).join(", ") || "no buckets yet"); }
catch (e) { console.log("\nR2: not usable yet:", e.message); }
try {
  const l = (await call(`/accounts/${acc}/r2/buckets/mktflash-backups/objects?per_page=1000`)).result;
  console.log("Backup files:", l.length, l.slice(-12).map(o => `${o.key} ${mb(+o.size).trim()}`).join(" | "));
  for (const r of await q("SELECT k, substr(v, 1, 700) AS v FROM meta WHERE k IN ('backup_run', 'backup_err', 'backup_last', 'backup_since')")) console.log(r.k, r.v);
} catch (e) { console.log("Backups:", e.message); }
