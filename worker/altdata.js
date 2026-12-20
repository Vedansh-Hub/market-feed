// Alt data (20 Dec, owner picked design C "pulse board"): free Indian government numbers most investors never
// look at, on their own page (/altdata). NOT part of the live feed: nothing here touches the hub.
//
//   Worker's minute timer --(one source per hour slot, see altTick)--> table `alt` in the archive's D1
//   (series, period, value) --> once a day Claude Sonnet writes the "economy pulse" (verdict + one line per
//   signal) --> GET /alt --> docs/altdata.html
//
// Sources (probed 19-20 Dec from GitHub and from Cloudflare; tools/altdata/ on the research branch):
//   e-way bills + GST collections  gst.gov.in Excel files (one per financial year, back to 2018-19), monthly
//   petrol / diesel / ATF / LPG    PPAC: monthly "flash report" + "Industry Consumption Report" PDFs; Claude
//                                  Haiku reads the PDF (each gives the month AND the same month a year before)
//   power demand + solar share     CEA's own chart data (2-minute values; only the last day or two exist, so
//                                  history builds up from the day this went live)
//   vehicle registrations          Parivahan analytics: registrations so far this year; a daily snapshot,
//                                  so daily/monthly counts also build up from go-live
// We read with an honest automated name and slowly (one file per run). Never disguise the reader.
// Everything takes the small `db` helper from archive.js (D1 in the Worker, node:sqlite in tests).
// Only functions and frozen objects are exported (a plain exported string/number would break the Worker).

const UA = "Mozilla/5.0 (compatible; MKTFlashCheck/1.0)";
const TIMEOUT = 25e3;
const PDF_MODEL = "claude-haiku-5-5";     // reads the fuel PDFs (~20 one-off for history, then ~2 a month)
const PULSE_MODEL = "claude-sonnet-5-5";  // the daily pulse (one call a day, only when a number changed)
const PDF_DAY_MAX = 12;                   // cost guard: PDFs read by AI a day
const FUEL_BACK_MONTHS = 20;              // history of fuel reports to read once

// One entry per line of the pulse board. kind: m = monthly value, d = daily value. agg: how a month is made
// from daily values (sum / avg / max). Order = the board's order (owner can reorder here).
export const SERIES = Object.freeze([
  { id: "power", name: "Power demand", unit: "MU/day", group: "Energy", kind: "d", agg: "avg", src: "CEA", dp: 0 },
  { id: "power_peak", name: "Peak power demand", unit: "GW", group: "Energy", kind: "d", agg: "max", src: "CEA", dp: 1 },
  { id: "solar", name: "Solar share of power", unit: "%", group: "Energy", kind: "d", agg: "avg", src: "CEA", dp: 1, share: true },
  { id: "diesel", name: "Diesel sales", unit: "thousand t", group: "Fuel", kind: "m", src: "PPAC", dp: 0 },
  { id: "petrol", name: "Petrol sales", unit: "thousand t", group: "Fuel", kind: "m", src: "PPAC", dp: 0 },
  { id: "atf", name: "Jet fuel (ATF) sales", unit: "thousand t", group: "Fuel", kind: "m", src: "PPAC", dp: 0 },
  { id: "lpg", name: "LPG sales", unit: "thousand t", group: "Fuel", kind: "m", src: "PPAC", dp: 0 },
  { id: "vehicles", name: "Vehicle registrations", unit: "per day", group: "Consumption", kind: "d", agg: "avg", src: "Vahan", dp: 0 },
  { id: "ewb", name: "E-way bills", unit: "crore", group: "Trade & tax", kind: "m", src: "GSTN", dp: 2 },
  { id: "ewb_value", name: "E-way bill value", unit: "₹ lakh crore", group: "Trade & tax", kind: "m", src: "GSTN", dp: 2 },
  { id: "gst", name: "GST collections (gross)", unit: "₹ lakh crore", group: "Trade & tax", kind: "m", src: "GSTN", dp: 2 },
].map(Object.freeze));

const SCHEMA = [
  // series = SERIES id (+ "vehicles_snap": the first Vahan year-so-far figure of each India day). period = YYYY-MM (monthly) or YYYY-MM-DD (daily).
  "CREATE TABLE IF NOT EXISTS alt (series TEXT NOT NULL, period TEXT NOT NULL, value REAL NOT NULL, at TEXT NOT NULL, PRIMARY KEY (series, period))",
  "CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT)",
];
let schemaDone = false;
export async function altSchema(db) { if (schemaDone) return; for (const s of SCHEMA) await db.run(s); schemaDone = true; }
export function altSchemaReset() { schemaDone = false; } // tests: a second, empty database

const getMeta = async (db, k) => (await db.all("SELECT v FROM meta WHERE k = ?", k))[0]?.v ?? null;
const setMeta = (db, k, v) => db.batch([["INSERT OR REPLACE INTO meta (k, v) VALUES (?, ?)", [k, String(v)]]]);
export const istDay = t => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(t);
const addDays = (day, n) => new Date(Date.parse(day + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);
const MON = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

// Save points [[series, period, value]]; unchanged values are not rewritten. Returns how many changed.
export async function savePoints(db, points, t = new Date()) {
  let changed = 0; const stmts = [];
  for (const [s, p, v] of points) {
    if (!Number.isFinite(v)) continue;
    const old = (await db.all("SELECT value FROM alt WHERE series = ? AND period = ?", s, p))[0];
    if (old && Math.abs(old.value - v) < 1e-9) continue;
    stmts.push(["INSERT OR REPLACE INTO alt (series, period, value, at) VALUES (?, ?, ?, ?)", [s, p, v, t.toISOString()]]); changed++;
  }
  if (stmts.length) await db.batch(stmts);
  if (changed) await setMeta(db, "alt_changed", t.toISOString());
  return changed;
}

async function get(url, as = "text") {
  const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "*/*" }, signal: AbortSignal.timeout(TIMEOUT) });
  if (!res.ok) throw new Error(`HTTP ${res.status} ${url.slice(0, 80)}`);
  return as === "bytes" ? new Uint8Array(await res.arrayBuffer()) : as === "json" ? res.json() : res.text();
}

// ---- Excel (.xlsx) reader: a zip of XML files. Built-in DecompressionStream, no library. -------------------
async function inflate(bytes) {
  const ds = new DecompressionStream("deflate-raw");
  const out = new Response(new Blob([bytes]).stream().pipeThrough(ds));
  return new Uint8Array(await out.arrayBuffer());
}
export async function unzip(buf, want = () => true) {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength), files = {};
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 70000); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error("not a zip file");
  let p = dv.getUint32(eocd + 16, true); const n = dv.getUint16(eocd + 10, true);
  const dec = new TextDecoder();
  for (let k = 0; k < n; k++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true);
    const nl = dv.getUint16(p + 28, true), el = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
    const name = dec.decode(buf.subarray(p + 46, p + 46 + nl));
    p += 46 + nl + el + cl;
    if (!want(name)) continue;
    const start = off + 30 + dv.getUint16(off + 26, true) + dv.getUint16(off + 28, true);
    const data = buf.subarray(start, start + csize);
    files[name] = dec.decode(method === 0 ? data : await inflate(data));
  }
  return files;
}
const xmlText = s => s.replace(/<[^>]+>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
const colNum = ref => { let n = 0; for (const ch of ref.replace(/\d+/g, "")) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
// → { sheetName: [[cell, …], …] } (numbers as numbers, text as text, empty = null)
export async function readXlsx(bytes) {
  const f = await unzip(bytes, n => /^xl\/(workbook\.xml|sharedStrings\.xml|_rels\/workbook\.xml\.rels|worksheets\/[^/]+\.xml)$/.test(n));
  const strings = [...(f["xl/sharedStrings.xml"] || "").matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m => xmlText(m[1].replace(/<rPh[\s\S]*?<\/rPh>/g, "")));
  const rels = Object.fromEntries([...(f["xl/_rels/workbook.xml.rels"] || "").matchAll(/<Relationship [^>]*?Id="([^"]+)"[^>]*?Target="([^"]+)"/g)].map(m => [m[1], m[2]]));
  const relsB = Object.fromEntries([...(f["xl/_rels/workbook.xml.rels"] || "").matchAll(/<Relationship [^>]*?Target="([^"]+)"[^>]*?Id="([^"]+)"/g)].map(m => [m[2], m[1]]));
  const out = {};
  for (const m of (f["xl/workbook.xml"] || "").matchAll(/<sheet [^>]*?name="([^"]+)"[^>]*?r:id="([^"]+)"/g)) {
    const target = (rels[m[2]] || relsB[m[2]] || "").replace(/^\/?xl\//, "");
    const xml = f["xl/" + target]; if (!xml) continue;
    const rows = [];
    for (const r of xml.matchAll(/<row [^>]*?r="(\d+)"[^>]*>([\s\S]*?)<\/row>/g)) {
      const row = [];
      for (const c of r[2].matchAll(/<c ([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const ref = (c[1].match(/r="([A-Z]+\d+)"/) || [])[1]; if (!ref) continue;
        const t = (c[1].match(/t="(\w+)"/) || [])[1], v = ((c[2] || "").match(/<v>([\s\S]*?)<\/v>/) || [])[1];
        let val = null;
        if (t === "s") val = strings[+v] ?? null;
        else if (t === "inlineStr") val = xmlText((c[2].match(/<is>([\s\S]*?)<\/is>/) || [])[1] || "");
        else if (t === "str") val = v != null ? xmlText(v) : null;
        else if (v != null && v !== "") val = Number(v);
        row[colNum(ref)] = val;
      }
      rows[+r[1] - 1] = row;
    }
    out[xmlText(m[1])] = rows;
  }
  return out;
}

// ---- e-way bills: one sheet per financial year, one row per state per month --------------------------------
// Columns: State Code, State name, Year, Month, within-state (suppliers, bills, value), outgoing (…), incoming (…).
// All India = within-state + outgoing for every state (incoming is the same trips seen from the other side).
// Value columns are in ₹ crore.
export function ewbPoints(sheets) {
  const tot = {};
  for (const rows of Object.values(sheets)) for (const r of rows) {
    if (!r || typeof r[2] !== "number" || typeof r[3] !== "number" || r[2] < 2017 || r[3] < 1 || r[3] > 12) continue;
    const p = `${r[2]}-${String(r[3]).padStart(2, "0")}`, t = tot[p] ||= { n: 0, v: 0 };
    t.n += (+r[5] || 0) + (+r[8] || 0); t.v += (+r[6] || 0) + (+r[9] || 0);
  }
  return Object.entries(tot).filter(([, t]) => t.n > 0).flatMap(([p, t]) => [["ewb", p, t.n / 1e7], ["ewb_value", p, t.v / 1e5]]);
}
// GST: sheet "GST_Revenue-All_India" (the national figure, imports included), a header row of month dates (Excel
// day numbers), under it the column names of each month's block: CGST, SGST, IGST, (CESS until 2025,) TOTAL, in
// ₹ crore. The row "Gross Revenue" holds the numbers. The first block is the year so far (no date): skipped.
const excelMonth = n => { const d = new Date(Date.UTC(1899, 11, 30) + n * 864e5); return d.toISOString().slice(0, 7); };
const isDate = c => typeof c === "number" && c > 40000 && c < 60000;
export function gstPoints(sheets) {
  const rows = sheets["GST_Revenue-All_India"] || sheets["Collections-Statewise"] || [];
  const hi = rows.findIndex(r => r && r.some(isDate)), head = rows[hi], sub = rows[hi + 1] || [];
  const gross = rows.find(r => r && r.some(c => /^\s*gross revenue\s*$/i.test(String(c ?? ""))));
  if (!head || !gross) return [];
  const out = [];
  head.forEach((c, i) => {
    if (!isDate(c)) return;
    let j = i; while (j < sub.length && !/^\s*total\s*$/i.test(String(sub[j] ?? ""))) j++;
    const v = gross[j];
    if (j - i <= 5 && typeof v === "number" && v > 0) out.push(["gst", excelMonth(c), v / 1e5]);
  });
  return out;
}
const fyOf = t => { const d = istDay(t); const y = +d.slice(0, 4), m = +d.slice(5, 7); return m >= 4 ? y : y - 1; };
const fyName = (y, long) => long ? `${y}-${y + 1}` : `${y}-${String(y + 1).slice(2)}`;
const GSTS = "https://tutorial.gst.gov.in/offlineutilities/gst_statistics/";
export const ewbUrl = y => `${GSTS}ewb-data-${fyName(y)}.xlsx`;
export const gstUrl = y => `${GSTS}statewise_GST_collection_${fyName(y)}.xlsx`;

// ---- PPAC fuel PDFs: Haiku reads the PDF and answers with numbers --------------------------------------------
const FUEL_SYSTEM = `You read one monthly report from PPAC (India's Petroleum Planning & Analysis Cell) about consumption (sales) of petroleum products in India.
Find the ALL-INDIA consumption, in thousand metric tonnes (TMT), of: Petrol (MS), Diesel (HSD), ATF and LPG, for the report's main month AND for the same month one year earlier.
Use the monthly figures, never the cumulative (April-to-date) ones. If the report gives a figure in another unit, convert to TMT.
Answer with only JSON: {"month": "YYYY-MM", "rows": {"petrol": [this_month, same_month_last_year], "diesel": [...], "atf": [...], "lpg": [...]}}. Use null for any figure the report does not give.`;
export function readFuel(text) {
  const m = String(text).match(/\{[\s\S]*\}/); if (!m) return null;
  let x; try { x = JSON.parse(m[0]); } catch { return null; }
  if (!/^\d{4}-\d{2}$/.test(x?.month || "")) return null;
  const prev = `${+x.month.slice(0, 4) - 1}${x.month.slice(4)}`, out = [];
  // Sanity limits (thousand tonnes a month, India): a misread number is dropped, not stored.
  const LIM = { petrol: [1500, 8000], diesel: [4000, 14000], atf: [300, 1500], lpg: [1200, 4500] };
  for (const [k, [lo, hi]] of Object.entries(LIM)) {
    const [a, b] = Array.isArray(x.rows?.[k]) ? x.rows[k] : [];
    if (Number.isFinite(+a) && a !== null && +a >= lo && +a <= hi) out.push([k, x.month, +a]);
    if (Number.isFinite(+b) && b !== null && +b >= lo && +b <= hi) out.push([k, prev, +b]);
  }
  return { month: x.month, points: out };
}
const b64 = bytes => { let s = ""; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(s); };
export async function fuelFromPdf(client, bytes, model = PDF_MODEL) {
  const res = await client.messages.create({
    model, max_tokens: 400, system: FUEL_SYSTEM,
    messages: [{ role: "user", content: [{ type: "document", source: { type: "base64", media_type: "application/pdf", data: b64(bytes) } }, { type: "text", text: "Give the JSON." }] }],
  }, { timeout: 90e3 });
  return readFuel((res.content || []).filter(b => b.type === "text").map(b => b.text).join(""));
}
// Report links: the newest flash report (consumption page) + the Industry Consumption Reports (archive page).
export function fuelLinks(html) {
  const links = [...new Set([...html.matchAll(/href=["']([^"']+\.pdf)["']/gi)].map(m => m[1].replace(/&amp;/g, "&")))];
  return links.filter(l => /FLASH_REPORT|ICR[_ ]|Industry_Consumption_Report/i.test(l)).map(l => new URL(l, "https://ppac.gov.in/").href);
}

// ---- CEA power: 2-minute all-India demand met (MW) and generation by fuel for one India day -------------------
export function powerPoints(day, demand, gen) {
  const out = [];
  const v = (demand || []).map(x => +x.valueOfData).filter(x => Number.isFinite(x) && x > 50000);
  if (v.length >= 600) { // a full day has ~700 two-minute values; a part day is not stored
    out.push(["power", day, v.reduce((a, b) => a + b, 0) / v.length * 24 / 1000]); // average MW × 24 h = MWh → MU (GWh)
    out.push(["power_peak", day, Math.max(...v) / 1000]);
  }
  const by = {};
  for (const x of gen || []) if (Number.isFinite(+x.valueOfData)) (by[x.nameOfData] ||= []).push(+x.valueOfData);
  const avg = a => a.reduce((s, x) => s + x, 0) / a.length;
  const total = Object.values(by).reduce((s, a) => s + avg(a), 0), solar = by["SOLAR GENERATION"];
  if (solar?.length >= 600 && total > 0) out.push(["solar", day, avg(solar) / total * 100]);
  return out;
}

// ---- Vahan: registrations so far this year (all of India) ----------------------------------------------------
export function vahanYtd(j, year) {
  const i = (j?.labels || []).indexOf(year);
  return i >= 0 && Number.isFinite(+j.data[i]) ? +j.data[i] : null;
}
// Daily counts from the first snapshot of each day: count(day before) = snapshot(day) − snapshot(day before).
export function vehicleDays(snaps) {
  const m = new Map(snaps), out = [];
  for (const [day, v] of snaps) {
    const prev = m.get(addDays(day, -1));
    if (prev != null && day.slice(0, 4) === addDays(day, -1).slice(0, 4) && v >= prev) out.push(["vehicles", addDays(day, -1), v - prev]);
  }
  return out;
}

// ---- the daily pulse (Sonnet) ---------------------------------------------------------------------------------
const PULSE_SYSTEM = `You write the "economy pulse" for MKT FLASH, a site for Indian stock market investors. You get the latest readings of free government data (alt data) with their change versus the same period a year earlier.
Answer with only JSON: {"verdict": one of "Strong", "Firm", "Steady", "Mixed", "Soft", "Weak", "line": one plain sentence (max 22 words) on what the signals together say about India's economy right now, "notes": {"<signal id>": one plain sentence (max 18 words) on what that signal's latest reading means for investors}}.
Rules: use only the numbers given, never invent figures; mention the month or day a figure is for when it matters; no buy/sell advice; plain words, no jargon.`;
export function readPulse(text, ids) {
  const m = String(text).match(/\{[\s\S]*\}/); if (!m) return null;
  let x; try { x = JSON.parse(m[0]); } catch { return null; }
  const verdicts = ["Strong", "Firm", "Steady", "Mixed", "Soft", "Weak"];
  if (!verdicts.includes(x?.verdict) || typeof x.line !== "string") return null;
  const notes = {};
  for (const id of ids) if (typeof x.notes?.[id] === "string") notes[id] = x.notes[id].trim().slice(0, 200);
  return { verdict: x.verdict, line: x.line.trim().slice(0, 220), notes };
}
// Latest reading + its change vs a year before, per series (monthly values for monthly series; for daily ones
// the latest full month's daily average when a year-old month exists, else the latest day).
export function latest(rows) {
  const by = {}; for (const r of rows) (by[r.series] ||= []).push([r.period, r.value]);
  const out = {};
  for (const s of SERIES) {
    const pts = (by[s.id] || []).sort((a, b) => a[0] < b[0] ? -1 : 1); if (!pts.length) continue;
    const months = s.kind === "m" ? new Map(pts) : monthly(pts, s.agg);
    const ms = [...months.keys()].sort(), lastM = ms[ms.length - 1];
    const yAgo = lastM && `${+lastM.slice(0, 4) - 1}${lastM.slice(4)}`;
    const last = pts[pts.length - 1];
    out[s.id] = { name: s.name, unit: s.unit, last: last[0], value: last[1], month: lastM, monthValue: months.get(lastM),
      yoy: months.has(yAgo) ? (s.share ? months.get(lastM) - months.get(yAgo) : (months.get(lastM) / months.get(yAgo) - 1) * 100) : null };
  }
  return out;
}
export function monthly(pts, agg = "avg") {
  const g = {}; for (const [d, v] of pts) (g[d.slice(0, 7)] ||= []).push(v);
  return new Map(Object.entries(g).map(([m, a]) => [m, agg === "sum" ? a.reduce((s, x) => s + x, 0) : agg === "max" ? Math.max(...a) : a.reduce((s, x) => s + x, 0) / a.length]));
}
export async function writePulse(client, rows, model = PULSE_MODEL) {
  const l = latest(rows);
  const lines = Object.entries(l).map(([id, x]) => `${id} | ${x.name} | latest ${x.last}: ${x.value.toFixed(2)} ${x.unit}` + (x.yoy != null ? ` | ${x.month} vs a year before: ${x.yoy >= 0 ? "+" : ""}${x.yoy.toFixed(1)}${SERIES.find(s => s.id === id).share ? " points" : "%"}` : " | no year-ago figure yet"));
  if (!lines.length) return null;
  const res = await client.messages.create({ model, max_tokens: 900, system: PULSE_SYSTEM, messages: [{ role: "user", content: lines.join("\n") }] }, { timeout: 60e3 });
  return readPulse((res.content || []).filter(b => b.type === "text").map(b => b.text).join(""), Object.keys(l));
}

// ---- the timer -------------------------------------------------------------------------------------------------
// Each source has its own minute of the hour, so a run does at most one source's work:
//   :13 power (yesterday's full India day, until stored)   :23 vehicles snapshot   :33 e-way bills + GST (one file)
//   :43 fuel (one PDF)   :53 pulse (once a day after 8 AM IST, only if a number changed since the last one)
export async function altTick(db, env = {}, t = new Date(), opts = {}) {
  const { client = null, fetchIt = get } = opts;
  await altSchema(db);
  const min = t.getUTCMinutes(), log = { at: t.toISOString() };
  const fail = async (k, e) => { log.error = `${k}: ${e.message}`.slice(0, 160); await setMeta(db, `alt_err_${k}`, `${t.toISOString()} ${e.message.slice(0, 160)}`).catch(() => {}); };
  const ok = (k, v) => setMeta(db, `alt_ok_${k}`, `${t.toISOString()} ${v}`);
  if (min === 13 || opts.force === "power") try {
    for (const day of [addDays(istDay(t), -1), addDays(istDay(t), -2)]) {
      if ((await db.all("SELECT 1 FROM alt WHERE series = 'power' AND period = ?", day)).length) continue;
      const base = "https://cea.nic.in/api/merit-india/";
      const [d, g] = [await fetchIt(`${base}demand-met?date=${day}`, "json"), await fetchIt(`${base}generation?date=${day}`, "json")];
      const pts = powerPoints(day, d, g);
      log.power = `${day}: ${await savePoints(db, pts, t)} saved`; await ok("power", log.power);
    }
  } catch (e) { await fail("power", e); }
  if (min === 23 || opts.force === "vehicles") try {
    const year = +istDay(t).slice(0, 4);
    const j = await fetchIt(`https://analytics.parivahan.gov.in/analytics/publicdashboard/vahandashboard/vahanyearwiseregistrationtrend?fromYear=${year}&toYear=${year}`, "json");
    const ytd = vahanYtd(j, year);
    if (ytd == null) throw new Error("no figure for this year");
    // The day's FIRST snapshot (~00:53 India time) is kept, never overwritten: registrations of day D =
    // first snapshot of D+1 − first snapshot of D (same calendar year only).
    await db.batch([["INSERT OR IGNORE INTO alt (series, period, value, at) VALUES ('vehicles_snap', ?, ?, ?)", [istDay(t), ytd, t.toISOString()]]]);
    const snaps = (await db.all("SELECT period, value FROM alt WHERE series = 'vehicles_snap' ORDER BY period")).map(r => [r.period, r.value]);
    log.vehicles = `${ytd} so far this year; ${await savePoints(db, vehicleDays(snaps), t)} days`;
    await ok("vehicles", log.vehicles);
  } catch (e) { await fail("vehicles", e); }
  if (min === 33 || opts.force === "gst") try {
    // Current financial year once every 6 hours; older years once each (back to 2018-19), one file per run.
    const fy = fyOf(t), done = JSON.parse((await getMeta(db, "alt_gst_done")) || "{}");
    const due = [];
    for (let y = fy; y >= 2018; y--) for (const kind of ["ewb", "gst"]) {
      const k = `${kind}${y}`;
      if (y === fy || y === fy - 1 && +istDay(t).slice(5, 7) <= 5) { if (!done[k] || t.getTime() - Date.parse(done[k]) > 6 * 36e5 || opts.force) due.push([kind, y, k]); }
      else if (!done[k]) due.push([kind, y, k]);
    }
    const [kind, y, k] = due[0] || [];
    if (kind) {
      let bytes;
      try { bytes = await fetchIt(kind === "ewb" ? ewbUrl(y) : gstUrl(y), "bytes"); }
      catch (e) { if (/HTTP 404/.test(e.message) && y < fy) { done[k] = "missing"; await setMeta(db, "alt_gst_done", JSON.stringify(done)); } throw e; }
      const sheets = await readXlsx(bytes);
      const pts = kind === "ewb" ? ewbPoints(sheets) : gstPoints(sheets);
      if (!pts.length) throw new Error(`${k}: no numbers found`);
      log.gst = `${k}: ${pts.length} points, ${await savePoints(db, pts, t)} changed`;
      done[k] = t.toISOString(); await setMeta(db, "alt_gst_done", JSON.stringify(done)); await ok("gst", log.gst);
    }
  } catch (e) { await fail("gst", e); }
  if ((min === 43 || opts.force === "fuel") && client) try {
    const used = JSON.parse((await getMeta(db, "alt_pdf_used")) || "{}"), today = istDay(t);
    if ((used[today] || 0) < PDF_DAY_MAX) {
      const read = JSON.parse((await getMeta(db, "alt_fuel_read")) || "{}");
      const links = [...fuelLinks(await fetchIt("https://ppac.gov.in/consumption/products-wise")), ...fuelLinks(await fetchIt("https://ppac.gov.in/archives/reports"))];
      // Pages list newest first: only the newest FUEL_BACK_MONTHS reports are ever read (each also gives the
      // same month a year before, so ~3 years of months).
      // The same report is sometimes uploaded twice ("1795436709_ICR_Oct26.pdf", "1795436874_ICR_Oct26.pdf"): one read.
      const key = l => l.split("/").pop().replace(/^(\d+_)+/, "").toLowerCase();
      const done = new Set(Object.keys(read).map(key));
      const next = [...new Set(links)].slice(0, FUEL_BACK_MONTHS + 1).find(l => !read[l] && !done.has(key(l)));
      if (next) {
        used[today] = (used[today] || 0) + 1; await setMeta(db, "alt_pdf_used", JSON.stringify({ [today]: used[today] }));
        const r = await fuelFromPdf(client, await fetchIt(next, "bytes"), env.ALT_PDF_MODEL || PDF_MODEL);
        read[next] = r ? r.month : "none"; await setMeta(db, "alt_fuel_read", JSON.stringify(read));
        log.fuel = r ? `${r.month}: ${await savePoints(db, r.points, t)} changed (${next.split("/").pop()})` : `nothing read from ${next.split("/").pop()}`;
        await ok("fuel", log.fuel);
      }
    }
  } catch (e) { await fail("fuel", e); }
  if ((min === 53 || opts.force === "pulse") && client) try {
    const hourIst = +new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", hour12: false }).format(t);
    const last = JSON.parse((await getMeta(db, "alt_pulse")) || "null"), changed = await getMeta(db, "alt_changed");
    if (opts.force === "pulse" || hourIst >= 8 && (!last || last.day !== istDay(t)) && (!last || changed > last.at)) {
      const rows = await db.all("SELECT series, period, value FROM alt WHERE series != 'vehicles_snap'");
      const p = await writePulse(client, rows, env.ALT_PULSE_MODEL || PULSE_MODEL);
      if (p) { await setMeta(db, "alt_pulse", JSON.stringify({ ...p, at: t.toISOString(), day: istDay(t) })); log.pulse = p.verdict; await ok("pulse", p.verdict); }
    }
  } catch (e) { await fail("pulse", e); }
  return log;
}

// ---- the page's question ---------------------------------------------------------------------------------------
// GET /alt → { series: [{ id, name, unit, group, kind, agg, src, dp, share, points: [[period, value]] }], pulse, updated }
// Monthly series: all months. Daily series: the last 800 days.
export async function altAnswer(db) {
  await altSchema(db);
  const rows = await db.all("SELECT series, period, value FROM alt WHERE series != 'vehicles_snap' ORDER BY series, period");
  const by = {}; for (const r of rows) (by[r.series] ||= []).push([r.period, Math.round(r.value * 1e4) / 1e4]);
  const series = SERIES.map(s => ({ ...s, points: s.kind === "d" ? (by[s.id] || []).slice(-800) : by[s.id] || [] }));
  return { series, pulse: JSON.parse((await getMeta(db, "alt_pulse")) || "null"), updated: await getMeta(db, "alt_changed") };
}
export async function altStatus(db) {
  await altSchema(db);
  const n = Object.fromEntries((await db.all("SELECT series, COUNT(*) AS n, MIN(period) AS a, MAX(period) AS b FROM alt GROUP BY series")).map(r => [r.series, `${r.n} (${r.a} … ${r.b})`]));
  const m = Object.fromEntries((await db.all("SELECT k, v FROM meta WHERE k LIKE 'alt_ok_%' OR k LIKE 'alt_err_%' OR k = 'alt_changed' OR k = 'alt_pdf_used'")).map(r => [r.k, r.v]));
  return { series: n, ...m };
}
