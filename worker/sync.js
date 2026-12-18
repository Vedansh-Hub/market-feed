// Personal sync (18 Dec, owner): your Notebook, settings and "where you left" on every device,
// with no login. A device makes a random sync code (80 bits, e.g. K7QF-2M9X-PR4T-8HZW); the
// page sends only a SHA-256 fingerprint of it (`k`), never the code itself, so this database
// can't tell anyone's code. Lives in the archive's D1 database (table `sync`), answered by
// the Worker's front door: the headline hub is never involved.
//
// A synced record is a set of named fields, each { v: value, t: when it was changed on a
// device, s: server stamp }. The newest t wins per field (a deleted bookmark is v = null,
// so a newer delete beats an older add). The page asks "what changed since stamp N?"
// (GET /sync?k=…&since=N) and sends its own changes (POST /sync, body {k, since, f, create}).
//
// Only functions are exported (a plain exported value would break the Worker).

const SCHEMA = "CREATE TABLE IF NOT EXISTS sync (k TEXT PRIMARY KEY, doc TEXT NOT NULL, rev INTEGER NOT NULL, created INTEGER NOT NULL, touched INTEGER NOT NULL)";
const MAX_BODY = 300_000;          // one upload (characters)
const MAX_DOC = 1_500_000;         // a whole synced record (~2,000 bookmarks)
const KEEP_DELETED_DAYS = 90;      // forgotten bookmarks are remembered this long, so old copies can't bring them back
const FIELD = /^(set:[a-zA-Z]{1,30}|nb:.{1,600}|read)$/;

let schemaReady = false;
async function ensure(db) {
  if (!schemaReady) { await db.batch([[SCHEMA, []]]); schemaReady = true; }
}

// Merge a device's changes into the record. Returns true if anything changed.
export function mergeFields(doc, patch, now) {
  let changed = false;
  doc.f ||= {};
  let s = Math.max(now, (doc.m || 0) + 1);
  for (const [name, p] of Object.entries(patch || {})) {
    if (!FIELD.test(name) || !p || typeof p.t !== "number" || !isFinite(p.t)) continue;
    const old = doc.f[name];
    if (old && !(p.t > old.t)) continue;                       // an older (or same) change loses
    doc.f[name] = { v: p.v === undefined ? null : p.v, t: p.t, s: s++ };
    changed = true;
  }
  if (changed) doc.m = s - 1;
  const cut = now - KEEP_DELETED_DAYS * 864e5;
  for (const [name, f] of Object.entries(doc.f)) if (f.v === null && f.s < cut) { delete doc.f[name]; changed = true; }
  return changed;
}
// The fields stamped after `since` (what another device hasn't seen yet).
export function changesSince(doc, since) {
  const out = {};
  for (const [name, f] of Object.entries(doc.f || {})) if (f.s > since) out[name] = f;
  return out;
}

const reply = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });

// GET /sync?k=&since=  ·  POST /sync  {k, since, f, create}
export async function syncAnswer(db, request, url) {
  await ensure(db);
  let k, since, patch = null, create = false;
  if (request.method === "POST") {
    const text = await request.text();
    if (text.length > MAX_BODY) return reply({ error: "too big" }, 413);
    let b; try { b = JSON.parse(text); } catch { return reply({ error: "bad request" }, 400); }
    k = b.k; since = +b.since || 0; patch = b.f && typeof b.f === "object" ? b.f : {}; create = b.create === true;
  } else if (request.method === "GET") {
    k = url.searchParams.get("k"); since = +url.searchParams.get("since") || 0;
  } else return reply({ error: "method" }, 405);
  if (!/^[0-9a-f]{64}$/.test(k || "")) return reply({ error: "bad code" }, 400);

  for (let attempt = 0; attempt < 4; attempt++) {
    const row = (await db.all("SELECT doc, rev FROM sync WHERE k = ?", k))[0];
    if (!row && !create) return reply({ error: "not found" }, 404);
    const doc = row ? JSON.parse(row.doc) : { f: {}, m: 0 };
    const now = Date.now();
    if (patch && Object.keys(patch).length || !row) {
      const changed = mergeFields(doc, patch || {}, now);
      if (changed || !row) {
        const text = JSON.stringify(doc);
        if (text.length > MAX_DOC) return reply({ error: "too big" }, 413);
        if (!row) {
          const r = await db.batch([["INSERT OR IGNORE INTO sync (k, doc, rev, created, touched) VALUES (?, ?, 1, ?, ?)", [k, text, now, now]]]);
          if (!(r?.[0]?.meta?.changes ?? r?.changes ?? 1)) continue; // another device created it at the same moment: merge again
        } else {
          // Only if nobody else wrote in between (compare-and-swap on rev); otherwise read again and merge.
          const r = await db.batch([["UPDATE sync SET doc = ?, rev = rev + 1, touched = ? WHERE k = ? AND rev = ?", [text, now, k, row.rev]]]);
          if (!(r?.[0]?.meta?.changes ?? r?.changes ?? 1)) continue;
        }
      }
    }
    return reply({ m: doc.m || 0, f: changesSince(doc, since) });
  }
  return reply({ error: "busy, try again" }, 503);
}
