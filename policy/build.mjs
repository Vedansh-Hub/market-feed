// Policy tracker: turns the owner's monthly master file (policy/YYYY-MM.md, made in the owner's own
// "Govt. policy tracker" Claude project; YYYY-MM = the month it COVERS, 1st to last day, e.g. the file
// built on 5 Dec 2026 is 2026-11.md) into the data the /policy page reads (docs/policy.json).
// It also compares the newest month with the one before it ("What changed"): rows are matched on the
// first column of each table, the same rule the owner's own change report uses.
//
//   node policy/build.mjs          → writes docs/policy.json (+ docs/policy-changes/YYYY-MM.json for older months)
//   node policy/build.mjs --check  → fails if those files are out of date (used by the tests)
import { readFileSync, writeFileSync, readdirSync, mkdirSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, "..", "docs", "policy.json");
const OUT_DIR = join(HERE, "..", "docs", "policy-changes"); // older months' changes, one file each
// "What's new" starts with November 2026 (owner, 19 Dec: from then on one file per calendar month).
// Earlier files stay in policy/ only as the starting point for that first comparison.
const FIRST_SHOWN = "2026-11";

// One line of a markdown table → its cells (outer pipes dropped, spaces trimmed).
const cells = line => line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map(c => c.trim());
const isSep = line => /^\|?\s*:?-{3,}/.test(line.trim()) && /^[\s|:-]+$/.test(line.trim());
// The words used to match a row between months: first column without bold/italic marks.
export const plain = s => String(s ?? "").replace(/\*\*|__/g, "").replace(/(^|\W)\*(\S[^*]*?)\*(?=\W|$)/g, "$1$2").trim();
export const rowKey = s => plain(s).replace(/\s+/g, " ").toLowerCase();

export function parse(md) {
  const lines = md.replace(/\r\n?/g, "\n").split("\n");
  const doc = { title: "", subtitle: "", note: "", sections: [] };
  let sec = null, sub = null, list = null, nTables = 0, nRows = 0;
  const start = (n, title) => { sec = { n, title, blocks: [] }; doc.sections.push(sec); sub = null; };
  const push = b => { if (!sec) start("0", "How to use this tracker"); sec.blocks.push(b); };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i], t = line.trim();
    if (t !== "" && !/^([-*]|\d+\.)\s/.test(t)) list = null;
    if (!t || /^-{3,}$/.test(t)) continue;
    let m;
    if ((m = t.match(/^#\s+SECTION\s+(\d+)\s*[—–-]\s*(.+)$/i))) { start(m[1], m[2].trim()); continue; }
    if ((m = t.match(/^#\s+(.+)$/))) { if (!doc.title) doc.title = plain(m[1]); continue; }
    if ((m = t.match(/^##\s+(.+)$/))) {
      const title = m[1].trim(), id = (title.match(/^(\d+[A-Z])\./) || [])[1] || "";
      if (!sec) start("0", plain(title));
      else { sub = { id, title: id ? title.replace(/^\d+[A-Z]\.\s*/, "") : title }; push({ t: "h", id, title: sub.title }); }
      continue;
    }
    if (t.startsWith("|")) {
      const head = cells(t);
      if (!isSep(lines[i + 1] || "")) throw new Error(`line ${i + 1}: table without a separator row`);
      i += 1;
      const rows = [];
      let parent = null;
      while (i + 1 < lines.length && lines[i + 1].trim().startsWith("|")) {
        i += 1;
        const c = cells(lines[i]);
        while (c.length < head.length) c.push("");
        if (c.length > head.length) throw new Error(`line ${i + 1}: ${c.length} cells, header has ${head.length}`);
        const first = plain(c[0]);
        const row = { c, key: rowKey(c[0]) };
        if (/^[—–]\s/.test(first)) { if (parent) row.p = plain(parent.c[0]); } else parent = row;
        rows.push(row);
      }
      nTables++; nRows += rows.length;
      push({ t: "table", id: `${sec ? sec.n : "0"}/${sub ? (sub.id || sub.title) : ""}/${nTables}`, sub: sub ? sub.title : "", head, rows });
      continue;
    }
    if ((m = t.match(/^([-*]|\d+\.)\s+(.+)$/))) {
      const ordered = /\d/.test(m[1]);
      if (!list || list.t !== (ordered ? "ol" : "ul")) { list = { t: ordered ? "ol" : "ul", items: [] }; push(list); }
      list.items.push(m[2]);
      continue;
    }
    if (!doc.subtitle && !sec && /^\*\*.*\*\*$/.test(t)) { doc.subtitle = t; continue; }
    if (!doc.note && !sec) { doc.note = t; continue; }
    push({ t: "p", md: t });
  }
  // The table key used for matching between months must not depend on how many tables came before
  // (a new table in section 1 would rename every later one): use section + sub-heading + nth table under it.
  const seen = {};
  for (const s of doc.sections) for (const b of s.blocks) if (b.t === "table") {
    const base = `${s.n}/${b.sub}`;
    seen[base] = (seen[base] || 0) + 1;
    b.id = seen[base] > 1 ? `${base}#${seen[base]}` : base;
  }
  const asOf = (doc.subtitle.match(/as of ([0-9]{1,2} [A-Za-z]+ [0-9]{4})/i) || [])[1] || "";
  return { ...doc, asOf, tables: nTables, rows: nRows };
}

// Compare two parsed months. Same rule as the owner's change report: a row is "added" when its
// first-column value is new in that table, "removed" when it's gone, "revised" when any cell changed.
export function diff(prev, cur) {
  const tables = d => {
    const out = new Map();
    for (const s of d.sections) for (const b of s.blocks) if (b.t === "table") out.set(b.id, { s, b });
    return out;
  };
  const P = tables(prev), C = tables(cur);
  const added = [], revised = [], removed = [];
  const where = (s, b) => ({ s: s.n, sub: b.sub });
  for (const [id, { s, b }] of C) {
    const old = P.get(id);
    const oldRows = new Map((old ? old.b.rows : []).map(r => [r.key, r]));
    for (const r of b.rows) {
      const o = oldRows.get(r.key);
      if (!o) { added.push({ ...where(s, b), head: b.head, c: r.c, p: r.p }); continue; }
      const fields = [];
      b.head.forEach((h, k) => {
        if (k === 0) return;
        const oi = old.b.head.indexOf(h);
        const was = oi >= 0 ? (o.c[oi] ?? "") : "";
        if (plain(was) !== plain(r.c[k])) fields.push({ f: h, was, now: r.c[k] });
      });
      if (fields.length) revised.push({ ...where(s, b), name: r.c[0], p: r.p, fields });
    }
    if (old) {
      const now = new Set(b.rows.map(r => r.key));
      for (const r of old.b.rows) if (!now.has(r.key)) removed.push({ ...where(s, b), head: old.b.head, c: r.c, p: r.p });
    }
  }
  for (const [id, { s, b }] of P) if (!C.has(id)) for (const r of b.rows) removed.push({ ...where(s, b), head: b.head, c: r.c, p: r.p });
  return { added, revised, removed };
}

export function build(dir = HERE) {
  const months = readdirSync(dir).filter(f => /^\d{4}-\d{2}\.md$/.test(f)).sort();
  if (!months.length) throw new Error("no policy/YYYY-MM.md file");
  const parsed = months.map(f => ({ month: f.slice(0, 7), d: parse(readFileSync(join(dir, f), "utf8")) }));
  const cur = parsed.at(-1);
  // Every month's changes against the month before it (newest first). The newest goes inside policy.json;
  // older ones are separate small files the page loads only when a reader picks that month.
  const history = [];
  for (let i = parsed.length - 1; i > 0 && parsed[i].month >= FIRST_SHOWN; i--) {
    const c = diff(parsed[i - 1].d, parsed[i].d);
    history.push({ month: parsed[i].month, from: parsed[i - 1].month, asOf: parsed[i].d.asOf, ...c, n: c.added.length + c.revised.length + c.removed.length });
  }
  const main = { v: 1, month: cur.month, ...cur.d,
    history: history.map(h => ({ month: h.month, from: h.from, asOf: h.asOf, n: h.n })), changes: history[0] || null };
  const files = { [OUT]: main };
  for (const h of history.slice(1)) files[join(OUT_DIR, h.month + ".json")] = h;
  return files;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const files = build();
  const want = Object.fromEntries(Object.entries(files).map(([f, d]) => [f, JSON.stringify(d) + "\n"]));
  const old = (() => { try { return readdirSync(OUT_DIR).filter(f => f.endsWith(".json")).map(f => join(OUT_DIR, f)); } catch { return []; } })();
  if (process.argv.includes("--check")) {
    let bad = old.filter(f => !(f in want));
    for (const [f, json] of Object.entries(want)) { let have = ""; try { have = readFileSync(f, "utf8"); } catch {} if (have !== json) bad.push(f); }
    if (bad.length) { console.error("Out of date: " + bad.join(", ") + "\nRun:  node policy/build.mjs"); process.exit(1); }
    console.log(`policy data is up to date (${Object.keys(want).length} files)`);
  } else {
    mkdirSync(OUT_DIR, { recursive: true });
    for (const f of old) if (!(f in want)) rmSync(f);
    for (const [f, json] of Object.entries(want)) writeFileSync(f, json);
    const d = files[OUT];
    console.log(`docs/policy.json: ${d.month}, ${d.sections.length} sections, ${d.tables} tables, ${d.rows} rows, ${Math.round(want[OUT].length / 1024)} KB`);
    for (const h of d.history) console.log(`  changes ${h.month}: ${h.n}`);
    if (d.changes) console.log(`  newest vs ${d.changes.from}: ${d.changes.added.length} added, ${d.changes.revised.length} revised, ${d.changes.removed.length} removed`);
  }
}
