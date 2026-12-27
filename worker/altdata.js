import { OWNER_HIST, OWNER_HIST_V } from "./owner-history.js";
import { BACKFILL, BACKFILL_V } from "./hist-backfill.js";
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
//   vehicle registrations          Parivahan analytics: registrations so far this year (+ by kind and fuel); a daily
//                                  snapshot, so daily/monthly counts also build up from go-live
// Added 20 Dec (owner: "too little data"): IEX day-ahead power prices + volume, NSE FPI/DII net
// buying, RBI's weekly extract (forex reserves, bank credit + deposits), and monthly figures from
// PIB releases in our own PIB store (CPI, WPI, IIP, exports/imports, rail freight, coal) read by Haiku.
// We read with an honest automated name and slowly (one file per run). Never disguise the reader.
// Everything takes the small `db` helper from archive.js (D1 in the Worker, node:sqlite in tests).
// Only functions and frozen objects are exported (a plain exported string/number would break the Worker).

const UA = "Mozilla/5.0 (compatible; MKTFlashCheck/1.0)";
const TIMEOUT = 25e3;
const PDF_MODEL = "claude-haiku-5-5";     // reads the fuel PDFs (~20 one-off for history, then ~2 a month)
const PULSE_MODEL = "claude-sonnet-5-5";  // the daily pulse (one call a day, only when a number changed)
export const ALT_MODELS = Object.freeze({ pdf: PDF_MODEL, pulse: PULSE_MODEL });
const PDF_DAY_MAX = 12;                   // cost guard: PDFs read by AI a day
const FUEL_BACK_MONTHS = 20;              // history of fuel reports to read once
const PIB_DAY_MAX = 10;                   // cost guard: PIB releases read by AI a day (figures)
const PIB_BACK_DAYS = 200;                // how far back in our PIB store to look for figure releases

// One entry per line of the pulse board. kind: m = monthly value, d = daily value. agg: how a month is made
// from daily values (sum / avg / max). Order = the board's order (owner can reorder here).
export const SERIES = Object.freeze([
  { id: "power", name: "Power demand", unit: "MU/day", group: "Energy", kind: "d", agg: "avg", src: "CEA", dp: 0 },
  { id: "power_peak", name: "Peak power demand", unit: "GW", group: "Energy", kind: "d", agg: "max", src: "CEA", dp: 1 },
  { id: "solar", name: "Solar share of power", unit: "%", group: "Energy", kind: "d", agg: "avg", src: "CEA", dp: 1, share: true },
  { id: "iex_price", name: "Power exchange price", unit: "₹/kWh", group: "Energy", kind: "d", agg: "avg", src: "IEX", dp: 2 },
  { id: "iex_volume", name: "Power traded day-ahead", unit: "MU/day", group: "Energy", kind: "d", agg: "avg", src: "IEX", dp: 0 },
  { id: "renewables", name: "Renewable power capacity", unit: "GW", group: "Energy", kind: "m", src: "MNRE (MoSPI)", dp: 1 },
  { id: "coal", name: "Coal production", unit: "million t", group: "Energy", kind: "m", src: "Coal Ministry (PIB)", dp: 1 },
  { id: "diesel", name: "Diesel sales", unit: "thousand t", group: "Fuel", kind: "m", src: "PPAC", dp: 0 },
  { id: "petrol", name: "Petrol sales", unit: "thousand t", group: "Fuel", kind: "m", src: "PPAC", dp: 0 },
  { id: "atf", name: "Jet fuel (ATF) sales", unit: "thousand t", group: "Fuel", kind: "m", src: "PPAC", dp: 0 },
  { id: "lpg", name: "LPG sales", unit: "thousand t", group: "Fuel", kind: "m", src: "PPAC", dp: 0 },
  { id: "vehicles", name: "Vehicle registrations", unit: "per day", group: "Vehicles", kind: "d", agg: "avg", src: "Vahan", dp: 0 },
  { id: "veh_2w", name: "Two-wheelers", unit: "per day", group: "Vehicles", kind: "d", agg: "avg", src: "Vahan", dp: 0 },
  { id: "veh_car", name: "Cars (light motor vehicles)", unit: "per day", group: "Vehicles", kind: "d", agg: "avg", src: "Vahan", dp: 0 },
  { id: "veh_3w", name: "Three-wheelers", unit: "per day", group: "Vehicles", kind: "d", agg: "avg", src: "Vahan", dp: 0 },
  { id: "veh_goods", name: "Goods vehicles", unit: "per day", group: "Vehicles", kind: "d", agg: "avg", src: "Vahan", dp: 0 },
  { id: "ev_share", name: "Electric share of new vehicles", unit: "%", group: "Vehicles", kind: "d", agg: "avg", src: "Vahan", dp: 1, share: true },
  { id: "ewb", name: "E-way bills", unit: "crore", group: "Trade & transport", kind: "m", src: "GSTN", dp: 2 },
  { id: "ewb_value", name: "E-way bill value", unit: "₹ lakh crore", group: "Trade & transport", kind: "m", src: "GSTN", dp: 2 },
  { id: "gst", name: "GST collections (gross)", unit: "₹ lakh crore", group: "Trade & transport", kind: "m", src: "GSTN", dp: 2 },
  { id: "exports", name: "Merchandise exports", unit: "US$ bn", group: "Trade & transport", kind: "m", src: "Commerce Ministry (PIB)", dp: 1 },
  { id: "imports", name: "Merchandise imports", unit: "US$ bn", group: "Trade & transport", kind: "m", src: "Commerce Ministry (PIB)", dp: 1 },
  { id: "current_account", name: "Current account balance", unit: "US$ bn a quarter", group: "Trade & transport", kind: "m", src: "RBI", dp: 1, mode: "flow", q: true },
  { id: "rail_freight", name: "Rail freight loading", unit: "million t", group: "Trade & transport", kind: "m", src: "Railways (PIB)", dp: 1 },
  // mode "rate": the figure is itself a yearly rate (inflation, growth); the board shows it, coloured by its change in points.
  { id: "gdp", name: "Real GDP growth", unit: "% a year", group: "Prices & output", kind: "m", src: "MoSPI", dp: 1, mode: "rate", q: true },
  { id: "cpi", name: "Retail inflation (CPI)", unit: "% a year", group: "Prices & output", kind: "m", src: "MoSPI", dp: 2, mode: "rate" },
  { id: "cpi_food", name: "Food inflation (CPI)", unit: "% a year", group: "Prices & output", kind: "m", src: "MoSPI", dp: 2, mode: "rate" },
  { id: "wpi", name: "Wholesale inflation (WPI)", unit: "% a year", group: "Prices & output", kind: "m", src: "MoSPI", dp: 2, mode: "rate" },
  { id: "iip", name: "Industrial output growth (IIP)", unit: "% a year", group: "Prices & output", kind: "m", src: "MoSPI", dp: 1, mode: "rate" },
  { id: "isp", name: "Services output growth (ISP)", unit: "% a year", group: "Prices & output", kind: "m", src: "MoSPI", dp: 1, mode: "rate" },
  { id: "core", name: "Core industries growth", unit: "% a year", group: "Prices & output", kind: "m", src: "Commerce Ministry (PIB)", dp: 1, mode: "rate" },
  { id: "pmi_mfg", name: "Manufacturing PMI", unit: "index (50 = no change)", group: "Prices & output", kind: "m", src: "S&P Global, via news", dp: 1, mode: "rate", mid: 50 },
  { id: "pmi_services", name: "Services PMI", unit: "index (50 = no change)", group: "Prices & output", kind: "m", src: "S&P Global, via news", dp: 1, mode: "rate", mid: 50 },
  { id: "unemployment", name: "Unemployment rate", unit: "%", group: "Prices & output", kind: "m", src: "MoSPI PLFS (PIB)", dp: 1, mode: "rate" },
  // mode "flow": money in (+) or out (−); the board shows the month's figure, coloured by its sign.
  { id: "fii", name: "Foreign investors (FPI) net buying", unit: "₹ crore", group: "Money & markets", kind: "d", agg: "sum", src: "NSE", dp: 0, mode: "flow" },
  { id: "dii", name: "Domestic institutions net buying", unit: "₹ crore", group: "Money & markets", kind: "d", agg: "sum", src: "NSE", dp: 0, mode: "flow" },
  { id: "fx_reserves", name: "Forex reserves", unit: "US$ bn", group: "Money & markets", kind: "d", agg: "avg", src: "RBI", dp: 1 },
  { id: "bank_credit", name: "Bank credit", unit: "₹ lakh crore", group: "Money & markets", kind: "d", agg: "avg", src: "RBI", dp: 1 },
  { id: "deposits", name: "Bank deposits", unit: "₹ lakh crore", group: "Money & markets", kind: "d", agg: "avg", src: "RBI", dp: 1 },
  { id: "m3", name: "Money supply (M3)", unit: "₹ lakh crore", group: "Money & markets", kind: "d", agg: "avg", src: "RBI", dp: 1 },
].map(Object.freeze));
// Rows the owner removed (20 Dec: "whatever we have to approximate, delete those categories"): no monthly history
// without approximating. Their stored figures are deleted once (meta alt_dropped) and never saved again.
const DROPPED = ["liquidity", "gold", "silver"];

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
// keep = true: only fill gaps (a figure worked out from a "change over the year" never replaces a real one).
export async function savePoints(db, points, t = new Date(), keep = false) {
  let changed = 0; const stmts = [];
  for (const [s, p, v] of points) {
    if (!Number.isFinite(v)) continue;
    const old = (await db.all("SELECT value FROM alt WHERE series = ? AND period = ?", s, p))[0];
    if (old && (keep || Math.abs(old.value - v) < 1e-9)) continue;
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
export const FUEL_SYSTEM = `You read one monthly report from PPAC (India's Petroleum Planning & Analysis Cell) about consumption (sales) of petroleum products in India.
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
  }, { timeout: 90e3, job: "fuel" });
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
export function vehicleDays(snaps, id = "vehicles") {
  const m = new Map(snaps), out = [];
  for (const [day, v] of snaps) {
    const prev = m.get(addDays(day, -1));
    // v > prev: an unchanged figure means Vahan hadn't updated yet (20 Dec: a "0" day showed as −100%), never a real 0
    if (prev != null && day.slice(0, 4) === addDays(day, -1).slice(0, 4) && v > prev) out.push([id, addDays(day, -1), v - prev]);
  }
  return out;
}
// A year-so-far figure is a new snapshot only if it is higher than the newest stored one (or a new year began).
async function snapIsNew(db, series, day, v) {
  const last = (await db.all("SELECT period, value FROM alt WHERE series = ? AND period < ? ORDER BY period DESC LIMIT 1", series, day))[0];
  return !last || last.period.slice(0, 4) !== day.slice(0, 4) || v > last.value;
}
// One-off (20 Dec): remove the "0" days and the unchanged snapshots behind them.
export async function vehicleFix(db) {
  const kinds = ["vehicles", "veh_2w", "veh_car", "veh_3w", "veh_goods", "ev", "evall"];
  let n = 0;
  for (const k of kinds) {
    const snaps = (await db.all("SELECT period, value FROM alt WHERE series = ? ORDER BY period", k + "_snap"));
    for (let i = 1; i < snaps.length; i++) if (snaps[i].period.slice(0, 4) === snaps[i - 1].period.slice(0, 4) && snaps[i].value <= snaps[i - 1].value) {
      await db.batch([["DELETE FROM alt WHERE series = ? AND period = ?", [k + "_snap", snaps[i].period]]]); n++;
    }
  }
  await db.batch([[`DELETE FROM alt WHERE series IN ('vehicles','veh_2w','veh_car','veh_3w','veh_goods') AND length(period) = 10 AND value = 0`, []]]);
  return n;
}
// Vahan's two "so far this year" donut charts → year-so-far counts per kind (each kept as "<id>_snap" per day).
const VAHAN_KINDS = { veh_2w: /^TWO WHEELER/, veh_car: /^LIGHT MOTOR VEHICLE$/, veh_3w: /^THREE WHEELER/, veh_goods: /GOODS VEHICLE$/ };
export function vahanMix(cat, fuel) {
  const sum = (j, re) => (j?.labels || []).reduce((s, l, i) => s + (re.test(String(l).trim()) && Number.isFinite(+j.data[i]) ? +j.data[i] : 0), 0);
  const out = {};
  for (const [id, re] of Object.entries(VAHAN_KINDS)) { const v = sum(cat, re); if (v > 0) out[id] = v; }
  const ev = sum(fuel, /^(ELECTRIC\(BOV\)|PURE EV)$/), all = sum(fuel, /./);
  if (ev > 0 && all > 0) { out.ev = ev; out.evall = all; }
  return out;
}
// Vahan's month-by-month chart ({"2025": [12 months], "2026": [...]}) summed per row → [row, period, per day] for the
// month of `upto` (days so far, dated `upto`) and the month before (whole month, dated the 15th like the history).
const VAHAN_SUBS = ["TWO WHEELER(T)", "TWO WHEELER(NT)", "TWO WHEELER (Invalid Carriage)", "LIGHT MOTOR VEHICLE", "THREE WHEELER(NT)",
  "THREE WHEELER(T)", "THREE WHEELER (Invalid Carriage)", "LIGHT GOODS VEHICLE", "MEDIUM GOODS VEHICLE", "HEAVY GOODS VEHICLE"];
export function vahanMonthPoints(charts, upto) {
  const cur = upto.slice(0, 7), prevDay = addDays(cur + "-01", -1), prev = prevDay.slice(0, 7), out = [];
  const count = (list, m) => { let n = 0, any = false; for (const j of list) { const v = +j?.[m.slice(0, 4)]?.[+m.slice(5) - 1]; if (Number.isFinite(v)) { n += v; any = true; } } return any ? n : null; };
  for (const [k, list] of Object.entries(charts)) {
    const c = count(list, cur), p = count(list, prev);
    if (c > 0) out.push([k, upto, Math.round(c / +upto.slice(8))]);
    if (p > 0) out.push([k, prev + "-15", Math.round(p / +prevDay.slice(8))]);
  }
  return out;
}
// EV share of a day = EVs registered that day ÷ all registered that day (both from the fuel chart's snapshots).
export function evShare(evDays, allDays) {
  const all = new Map(allDays.map(([, d, v]) => [d, v]));
  return evDays.filter(([, d]) => all.get(d) > 0).map(([, d, v]) => ["ev_share", d, v / all.get(d) * 100]);
}

// ---- IEX day-ahead market: 96 quarter-hour blocks of one delivery day --------------------------------------------
const cellText = h => h.replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").trim();
export function iexPoints(html) {
  let day = null; const mcp = [], mcv = [];
  for (const tr of html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const r = [...tr[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map(c => cellText(c[1]));
    const d = r.find(c => /^\d\d-\d\d-\d{4}$/.test(c));
    if (d) { const iso = `${d.slice(6)}-${d.slice(3, 5)}-${d.slice(0, 2)}`; if (day && iso !== day) break; day = iso; }
    const ti = r.findIndex(c => /^\d\d:\d\d\s*-\s*\d\d:\d\d$/.test(c)); if (ti < 0 || !day) continue;
    const n = r.slice(ti + 1).map(x => +x.replace(/,/g, ""));
    if (n.length < 5 || n.slice(0, 5).some(x => !Number.isFinite(x))) continue;
    mcv.push(n[2]); mcp.push(n[4]); // purchase bid, sell bid, cleared volume (MW), scheduled volume, price (₹/MWh)
  }
  if (!day || mcp.length < 96) return []; // a full day only
  const p = mcp.slice(0, 96), v = mcv.slice(0, 96);
  return [["iex_price", day, p.reduce((a, b) => a + b, 0) / 96 / 1000], ["iex_volume", day, v.reduce((a, b) => a + b, 0) * 0.25 / 1000]];
}

// ---- NSE: yesterday's FPI and DII net buying (₹ crore) ---------------------------------------------------------
export function nsePoints(j) {
  const out = [];
  for (const x of Array.isArray(j) ? j : []) {
    const m = String(x.date || "").match(/^(\d{1,2})-([A-Za-z]{3})-(\d{4})$/), mi = m ? MON.indexOf(m[2].toLowerCase()) : -1;
    const id = /FII|FPI/i.test(x.category) ? "fii" : /DII/i.test(x.category) ? "dii" : null, v = +String(x.netValue).replace(/,/g, "");
    if (m && mi >= 0 && id && Number.isFinite(v)) out.push([id, `${m[3]}-${String(mi + 1).padStart(2, "0")}-${m[1].padStart(2, "0")}`, v]);
  }
  return out;
}

// ---- RBI: the weekly statistical supplement extract in RBI's press-release RSS (every Friday) -------------------
// Forex reserves (weekly), bank credit + deposits (fortnightly). The year's
// change is printed too, so each figure also gives the one a year before ("ago": saved only where we have none).
const mdate = (mon, d, y) => { const i = MON.indexOf(String(mon).slice(0, 3).toLowerCase()); return i < 0 ? null : `${y}-${String(i + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`; };
const nums = (t, n) => { const m = t.match(new RegExp(`^((?:\\s+-?[\\d.]+(?=\\s|$)){${n}})`)); return m ? m[1].trim().split(/\s+/).map(Number) : null; };
export function rbiPoints(xml) {
  const items = [...String(xml).matchAll(/<item>([\s\S]*?)<\/item>/g)].map(m => m[1]);
  const it = items.find(x => /Weekly Statistical Supplement/i.test((x.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || ""));
  if (!it) return { points: [], ago: [] };
  const desc = (it.match(/<description>([\s\S]*?)<\/description>/) || [])[1] || "";
  const t = desc.replace(/<!\[CDATA\[|\]\]>/g, "").replace(/<[^>]+>/g, " ").replace(/&#8377;/g, "₹").replace(/&nbsp;|&amp;/g, " ").replace(/\s+/g, " ");
  const points = [], ago = [];
  const fx = t.match(/Foreign Exchange Reserves[^]*?As on (\w+) (\d{1,2}), (\d{4})[^]*?Total Reserves((?: -?[\d.]+)+)/);
  if (fx) { const d = mdate(fx[1], fx[2], fx[3]), n = nums(fx[4], 8);
    if (d && n && n[1] > 1e5) { points.push(["fx_reserves", d, n[1] / 1000]); ago.push(["fx_reserves", addDays(d, -364), (n[1] - n[7]) / 1000]); } }
  const sc = t.match(/Scheduled Commercial Banks[^]*?Outstanding as on (\w+)\.? (\d{1,2}), (\d{4})/);
  if (sc) { const d = mdate(sc[1], sc[2], sc[3]), rest = t.slice(sc.index);
    for (const [id, re] of [["deposits", /Aggregate Deposits((?: -?[\d.]+)+)/], ["bank_credit", /\d Bank Credit((?: -?[\d.]+)+)/]]) {
      const m = rest.match(re), n = m && nums(m[1], 6);
      if (d && n && n[0] > 1e6) { points.push([id, d, n[0] / 1e5]); ago.push([id, `${+d.slice(0, 4) - 1}${d.slice(4)}`, (n[0] - n[5]) / 1e5]); }
    } }
  // Money supply (M3), outstanding on the 15th / last day of a month: "… 2025 2026 Mar. 31 Nov. 30 Amount … M3 <Mar 31> <now>
  // <fortnight amt %> <FY so far ×2> <year-on-year ×2: last pair = this year>".
  const ms = t.match(/Money Stock[^]*?(\d{4}) Mar\. 31 (\w{3})\.? (\d{1,2}) Amount[^]*?\bM3((?: -?[\d.]+)+)/);
  if (ms) { const d = mdate(ms[2], ms[3], ms[1]), n = nums(ms[4], 12);
    if (d && n && n[1] > 1e6) { points.push(["m3", d, n[1] / 1e5]); ago.push(["m3", `${+d.slice(0, 4) - 1}${d.slice(4)}`, (n[1] - n[10]) / 1e5]); } }
  return { points, ago };
}

// ---- MoSPI's open data service (api.mospi.gov.in; no key; found via the owner's friend's site indiaemerges.com) ----
// Official numbers with their history: CPI (base 2024: All India, Combined; general + food), WPI (2022-23: the index,
// inflation worked out from it), IIP (2022-23: general growth), ISP (services, FY months), GDP (quarterly, constant
// prices, growth worked out), MNRE renewable capacity (MW, All India).
const MOSPI = "https://api.mospi.gov.in/api/";
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const ym = (y, month) => { const i = MONTHS.indexOf(String(month).trim().toLowerCase()); return i < 0 || !(+y > 1990) ? null : `${y}-${String(i + 1).padStart(2, "0")}`; };
const rows = j => Array.isArray(j?.data) ? j.data : [];
const yAgoM = m => `${+m.slice(0, 4) - 1}${m.slice(4)}`;
export const mospiUrls = Object.freeze({
  cpi: y => `${MOSPI}cpi/getCPIData?base_year=2024&year=${y - 1},${y}&state_code=1&sector_code=3&division_code=0,1&Format=JSON&limit=100`,
  wpi: () => `${MOSPI}wpi/getWpiRecords?base_year=2022-23&major_group_code=1000000000&Format=JSON&limit=200`,
  iip: () => `${MOSPI}iip/getIipData?base_year=2022-23&frequency=Monthly&type=General&Format=JSON&limit=200`,
  gdp: () => `${MOSPI}nas/getNASData?base_year=2022-23&series=Current&frequency_code=Quarterly&indicator_code=5&Format=JSON&limit=200`,
  renew: () => `${MOSPI}mnre/getDataByEnergy?type_of_renewable_energy_code=5&state_code=36&Format=JSON&limit=200`,
  isp: (fy, mc) => `${MOSPI}isp/getISPRecords?frequency_code=2&year=${fy}&month_code=${mc}&Format=JSON&limit=50`,
});
export function mospiPoints(kind, j) {
  const out = [], num = v => { const n = +String(v ?? "").replace(/,/g, ""); return String(v ?? "").trim() !== "" && Number.isFinite(n) ? n : null; };
  if (kind === "cpi") for (const r of rows(j)) {
    if (r.state !== "All India" || r.sector !== "Combined" || r.group) continue;
    const id = r.division === "CPI (General)" ? "cpi" : r.division === "Food and beverages" ? "cpi_food" : null, m = ym(r.year, r.month), v = num(r.inflation);
    if (id && m && v != null && v > -30 && v < 50) out.push([id, m, v]);
  }
  if (kind === "wpi") {
    const idx = new Map();
    for (const r of rows(j)) if (r.major_group === "Wholesale Price Index" && !r.group) { const m = ym(r.year, r.month), v = num(r.index_value); if (m && v > 0) idx.set(m, v); }
    for (const [m, v] of idx) if (idx.has(yAgoM(m))) out.push(["wpi", m, (v / idx.get(yAgoM(m)) - 1) * 100]);
  }
  if (kind === "iip") for (const r of rows(j)) {
    if (r.type !== "General" || r.category !== "General" || r.sub_category) continue;
    const m = ym(r.year, r.month), v = num(r.growth_rate); if (m && v != null && Math.abs(v) < 80) out.push(["iip", m, v]);
  }
  if (kind === "gdp") {
    const q = new Map(); // quarter-end month → GDP at constant prices
    for (const r of rows(j)) {
      const fy = +String(r.year).slice(0, 4), qi = ["Q1", "Q2", "Q3", "Q4"].indexOf(r.quarter), v = num(r.constant_price);
      if (r.indicator !== "Gross Domestic Product" || !(fy > 2000) || qi < 0 || !(v > 0)) continue;
      const end = [[fy, 6], [fy, 9], [fy, 12], [fy + 1, 3]][qi]; q.set(`${end[0]}-${String(end[1]).padStart(2, "0")}`, v);
    }
    for (const [m, v] of q) if (q.has(yAgoM(m))) out.push(["gdp", m, (v / q.get(yAgoM(m)) - 1) * 100]);
  }
  if (kind === "renew") for (const r of rows(j)) {
    if (r.state !== "All India" || !/^Total Power$/i.test(String(r.type_of_renewable_energy).trim())) continue;
    const m = ym(r.year, r.month), v = num(r.value); if (m && v > 1000) out.push(["renewables", m, v / 1000]);
  }
  return out;
}
// ISP rows carry no month: the month is the one asked for (FY "2026-27", month_code 1 = April … 12 = March).
export function ispPoint(j, fy, mc) {
  const r = rows(j).find(x => /All India ISP/i.test(String(x.broad_sub_sector))), v = r ? +r.growth_rate : NaN;
  if (!Number.isFinite(v) || String(r.growth_rate).trim() === "") return null;
  const y = +fy.slice(0, 4) + (mc >= 10 ? 1 : 0), mo = (mc + 2) % 12 + 1;
  return ["isp", `${y}-${String(mo).padStart(2, "0")}`, v];
}

// ---- Monthly figures from PIB press releases (our own PIB store, worker/pib.js), read by Haiku -----------------
// Each kind: which release titles carry it, and what to read. The AI also gives the same month a year before.
export const PIB_KINDS = Object.freeze([
  { k: "trade", re: /cumulative exports|merchandise (exports|trade)|India['’]s (foreign|overall|merchandise) trade/i, not: /conference/i, want: { exports: "India's merchandise exports in the month, US$ billion (not services, not cumulative)", imports: "India's merchandise imports in the month, US$ billion (not services, not cumulative)" } },
  { k: "rail", re: /freight loading/i, want: { rail_freight: "Indian Railways' total freight loading in the month, million tonnes" } },
  { k: "core", re: /eight core industries|core (sector|industries) (growth|output|index)/i, not: /conference|workshop/i, want: { core: "Growth of the Index of Eight Core Industries (ICI) in the month versus the same month a year before, percent (the year-before figure = that month's growth a year earlier)" } },
  { k: "plfs", re: /Periodic Labour Force Survey|\bPLFS\b/i, not: /annual|quarterly bulletin|conference|workshop/i, want: { unemployment: "Unemployment rate in current weekly status (CWS), persons aged 15 years and above, rural + urban combined, all India, in percent" } },
  { k: "coal", re: /coal (sector|production)|production up/i, not: /captive|commercial mines|consultation|WCL|SECL|MCL|subsidiar/i, want: { coal: "India's total coal production in the month (all producers), million tonnes" } },
].map(Object.freeze));
const PIB_RANGE = { exports: [5, 150], imports: [5, 200], rail_freight: [50, 300], coal: [30, 250], unemployment: [1, 25], core: [-30, 40],
  current_account: [-80, 60] };
// RBI press releases (from its RSS, full text inside) read the same way: the quarterly current account ("month" = the
// quarter's last month).
export const RBI_KINDS = Object.freeze([
  { k: "bop", re: /Developments in India['’]s Balance of Payments/i, want: { current_account: "India's current account balance for the quarter, US$ billion (a deficit is negative); month = the quarter's last month (Q1 April-June = June)" } },
].map(Object.freeze));
export const rbiKind = title => RBI_KINDS.find(x => x.re.test(title)) || null;
// RBI RSS items: [{title, link, text}] (text = the release without tags, ≤14,000 characters).
export function rbiItems(xml) {
  return [...String(xml).matchAll(/<item>([\s\S]*?)<\/item>/g)].map(m => {
    const g = tag => ((m[1].match(new RegExp(`<${tag}>([\\s\\S]*?)<\\/${tag}>`)) || [])[1] || "").replace(/<!\[CDATA\[|\]\]>/g, "");
    return { title: g("title").trim(), link: g("link").trim(), text: pibPageText(g("description")) };
  });
}
export const pibKind = title => PIB_KINDS.find(x => x.re.test(title) && !(x.not && x.not.test(title))) || null;
export const PIB_FIG_SYSTEM = `You read Indian government and RBI press releases and pull out official monthly or quarterly figures.
Answer with only JSON: {"month": "YYYY-MM" (the month the figures are for), "values": {"<id>": [figure for that month, figure for the same month a year before or null]}}.
Use only numbers printed in the release; never calculate or guess. If the release does not give a wanted figure, leave that id out. If it gives none, answer {"month": null}.`;
export function readPibFigures(text, kind) {
  const m = String(text).match(/\{[\s\S]*\}/); if (!m) return null;
  let x; try { x = JSON.parse(m[0]); } catch { return null; }
  if (!/^\d{4}-\d{2}$/.test(x?.month || "")) return null;
  const ago = `${+x.month.slice(0, 4) - 1}${x.month.slice(4)}`, points = [];
  for (const id of Object.keys(kind.want)) {
    const v = x.values?.[id]; if (!Array.isArray(v)) continue;
    const [lo, hi] = PIB_RANGE[id], good = n => typeof n === "number" && Number.isFinite(n) && n >= lo && n <= hi;
    if (good(v[0])) points.push([id, x.month, v[0]]);
    if (good(v[1])) points.push([id, ago, v[1]]);
  }
  return points.length ? { month: x.month, points } : null;
}
// The release page as plain text, from its title on (tables included: the figures are often in them).
export function pibPageText(html, title = "") {
  const t = String(html).replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&#39;|&rsquo;/g, "'").replace(/\s+/g, " ");
  const i = title ? t.indexOf(title.slice(0, 40)) : -1;
  return t.slice(i >= 0 ? i : 0, (i >= 0 ? i : 0) + 14000);
}
export async function pibFigures(client, kind, title, text, model = PDF_MODEL) {
  const ask = Object.entries(kind.want).map(([id, d]) => `- ${id}: ${d}`).join("\n");
  const res = await client.messages.create({ model, max_tokens: 300, system: PIB_FIG_SYSTEM,
    messages: [{ role: "user", content: `Wanted figures:\n${ask}\n\nRelease title: ${title}\n\nRelease text:\n${text}` }] }, { timeout: 60e3, job: "figures" });
  return readPibFigures((res.content || []).filter(b => b.type === "text").map(b => b.text).join(""), kind);
}

// ---- figures only reported in the news (PMI): read from our own archive's headlines --------------------------
// S&P Global's HSBC India PMI isn't published by any government office; its free monthly press release is reported by
// the news sites we already read. Haiku reads the India readings from those headlines (titles + summaries).
export const NEWS_SYSTEM = `You read Indian business news headlines and pull out India's PMI readings (HSBC India PMI, compiled by S&P Global).
Answer with only JSON: {"pmi_mfg": {"YYYY-MM": value}, "pmi_services": {"YYYY-MM": value}} with the month each reading is for.
Use only numbers printed in the headlines or summaries; never calculate or guess. Ignore other countries' PMIs and the composite PMI. If a month has both a flash and a final reading, use the final one. Leave out anything not given.`;
export function newsPmiLines(rows) {
  return rows.map(r => { try { return { ...JSON.parse(r.json), id: r.id }; } catch { return null; } })
    .filter(x => x && /\bPMI\b|purchasing managers/i.test(`${x.title} ${x.summary || ""}`) && /India|HSBC/i.test(`${x.title} ${x.summary || ""}`)
      && !/\b(China|Caixin|Eurozone|Euro zone|Japan|US|U\.S\.|UK|Germany)\b/.test(x.title.replace(/India[^]*$/, "")))
    .slice(0, 30)
    .map(x => `${String(x.published).slice(0, 10)} | ${x.title}${x.summary ? ` | ${String(x.summary).slice(0, 300)}` : ""}`);
}
export function readNewsFigures(text) {
  const m = String(text).match(/\{[\s\S]*\}/); if (!m) return [];
  let x; try { x = JSON.parse(m[0]); } catch { return []; }
  const out = [];
  for (const id of ["pmi_mfg", "pmi_services"]) for (const [mo, v] of Object.entries(x?.[id] || {}))
    if (/^20\d\d-(0[1-9]|1[0-2])$/.test(mo) && typeof v === "number" && v >= 30 && v <= 75) out.push([id, mo, v]);
  return out;
}

// One-off history fill for series that only start when MKT Flash started (no official archive we can read):
// the AI searches the web for the original releases / news reports, month by month. Trading Economics is excluded
// (their terms forbid copying). Saved with keep = true: never replaces a figure read from the source.
export const HIST_JOBS = Object.freeze({
  pmi_mfg: "HSBC India Manufacturing PMI (S&P Global), final reading of each month",
  pmi_services: "HSBC India Services PMI (S&P Global), final reading of each month",
  core: "growth of India's Index of Eight Core Industries versus the same month a year before, percent, as last published (revised figure where given)",
});
export const HIST_SYSTEM = `You fill in the history of an Indian economic series for a data board. Search for the official press releases and news reports that published each monthly figure.
Answer with only JSON: {"YYYY-MM": value, ...} for the months asked, using only figures you found in search results (never estimate or interpolate). Leave out months you could not find.`;
export function readHist(text, id) {
  const m = String(text).match(/\{[\s\S]*\}/); if (!m) return [];
  let x; try { x = JSON.parse(m[0]); } catch { return []; }
  const [lo, hi] = id === "core" ? [-30, 40] : [30, 75];
  return Object.entries(x || {}).filter(([mo, v]) => /^20\d\d-(0[1-9]|1[0-2])$/.test(mo) && typeof v === "number" && v >= lo && v <= hi).map(([mo, v]) => [id, mo, v]);
}

// ---- the daily pulse (Sonnet) ---------------------------------------------------------------------------------
// PULSE_V: raise when the pulse prompt changes = the pulse is written again at the next :53 run (after 8 AM IST).
// 2 (20 Dec, owner picked top-section draft H): + "head" headline, longer line, big-picture first.
// 3 (20 Dec, owner: "monthly edition"): written once per edition month (see editionMonth), not daily.
export const PULSE_V = 3;
// The edition = the newest month for which at least 60% of the monthly (non-quarterly) rows have a figure.
// The pulse is written once when a new edition month is reached; daily rows never trigger it.
const MONTHLY = SERIES.filter(s => s.kind === "m" && !s.q).map(s => s.id);
export function editionMonth(rows) {
  const n = {}; for (const r of rows) if (MONTHLY.includes(r.series) && r.period.length === 7) n[r.period] = (n[r.period] || 0) + 1;
  const need = Math.ceil(MONTHLY.length * 0.6);
  return Object.keys(n).filter(m => n[m] >= need).sort().pop() || null;
}
export const PULSE_SYSTEM = `You write the "economy pulse" for MKT FLASH, a site for Indian stock market investors. You get the latest readings of free government data (alt data) with their change versus the same period a year earlier.
Answer with only JSON: {"verdict": one of "Strong", "Firm", "Steady", "Mixed", "Soft", "Weak", "head": an eye-catching headline (max 8 words, plain words, no figures, at most one "!") that sums up where the economy is this month, like "Economy running hot" or "Growth cools as prices bite", "line": a short summary (2-3 plain sentences, max 55 words) explaining WHY, citing the key indicators and their figures, "notes": {"<signal id>": one plain sentence (max 18 words) on what that signal's latest reading means for investors}}.
Rules: lead with what matters most to investors: growth (GDP, industrial output, core industries, PMI), inflation (CPI, WPI), spending (vehicles, fuel, GST, e-way bills, power), money (bank credit, foreign and domestic investor flows) and trade; a small or minor series never makes the headline on its own; use only the numbers given, never invent figures; inflation and growth rates are already yearly rates (their change is in points); money flows (FPI, DII) have no year-ago comparison, read their sign; mention the month or day a figure is for when it matters; no buy/sell advice; plain words, no jargon.`;
export function readPulse(text, ids) {
  const m = String(text).match(/\{[\s\S]*\}/); if (!m) return null;
  let x; try { x = JSON.parse(m[0]); } catch { return null; }
  const verdicts = ["Strong", "Firm", "Steady", "Mixed", "Soft", "Weak"];
  if (!x || typeof x.line !== "string" || !x.line.trim()) return null;
  if (!verdicts.includes(x.verdict)) { if (typeof x.head !== "string" || !x.head.trim()) return null; x.verdict = "Mixed"; } // the page shows head + line; verdict is only a fallback word
  const notes = {};
  for (const id of ids) if (typeof x.notes?.[id] === "string") notes[id] = x.notes[id].trim().slice(0, 200);
  const head = typeof x.head === "string" ? x.head.trim().replace(/\.$/, "").slice(0, 120) : "";
  return { verdict: x.verdict, ...(head ? { head } : {}), line: x.line.trim().slice(0, 300), notes };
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
      yoy: s.mode === "flow" || !months.has(yAgo) ? null : s.share || s.mode === "rate" ? months.get(lastM) - months.get(yAgo) : (months.get(lastM) / months.get(yAgo) - 1) * 100 };
  }
  return out;
}
export function monthly(pts, agg = "avg") {
  const g = {}; for (const [d, v] of pts) (g[d.slice(0, 7)] ||= []).push(v);
  return new Map(Object.entries(g).map(([m, a]) => [m, agg === "sum" ? a.reduce((s, x) => s + x, 0) : agg === "max" ? Math.max(...a) : a.reduce((s, x) => s + x, 0) / a.length]));
}
export async function writePulse(client, rows, model = PULSE_MODEL, edition = null) {
  const l = latest(rows);
  const lines = Object.entries(l).map(([id, x]) => { const s = SERIES.find(s => s.id === id);
    return `${id} | ${x.name} | latest ${x.last}: ${x.value.toFixed(2)} ${x.unit}` + (s.mode === "flow" ? ` | ${x.month} ${s.agg === "sum" ? "total so far" : "average"}: ${x.monthValue.toFixed(2)} ${x.unit}`
      : x.yoy != null ? ` | ${x.month} vs a year before: ${x.yoy >= 0 ? "+" : ""}${x.yoy.toFixed(1)}${s.share || s.mode === "rate" ? " points" : "%"}` : " | no year-ago figure yet"); });
  if (!lines.length) return null;
  if (edition) lines.unshift(`This is the ${new Date(edition + "-15T00:00:00Z").toLocaleString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" })} edition: build the headline on that month's figures (other rows give context).`);
  const res = await client.messages.create({ model, max_tokens: 6000, system: PULSE_SYSTEM, messages: [{ role: "user", content: lines.join("\n") }] }, { timeout: 90e3, job: "edition" });
  const text = (res.content || []).filter(b => b.type === "text").map(b => b.text).join("");
  const p = readPulse(text, Object.keys(l));
  // an unreadable answer used to vanish without a trace (20 Dec, 19:53 UTC): say why in alt_err_pulse
  if (!p && edition) throw new Error(`unreadable answer (stop ${res.stop_reason || "?"}, ${text.length} chars): ${text.slice(0, 80)}`);
  return p;
}

// ---- the timer -------------------------------------------------------------------------------------------------
// Each source has its own minute of the hour, so a run does at most one source's work:
//   :13 power (yesterday's full India day, until stored)   :23 vehicles snapshot   :33 e-way bills + GST (one file)
//   :43 fuel (one PDF)   :53 pulse (once per edition month, any hour: see editionMonth)
export async function altTick(db, env = {}, t = new Date(), opts = {}) {
  const { client = null, fetchIt = get } = opts;
  await altSchema(db);
  const min = t.getUTCMinutes(), log = { at: t.toISOString() };
  const fail = async (k, e) => { log.error = `${k}: ${e.message}`.slice(0, 160); await setMeta(db, `alt_err_${k}`, `${t.toISOString()} ${e.message.slice(0, 160)}`).catch(() => {}); };
  const ok = (k, v) => setMeta(db, `alt_ok_${k}`, `${t.toISOString()} ${v}`);
  // The owner's hand-copied history (worker/owner-history.js): once per version, gaps only.
  if ((await getMeta(db, "alt_dropped")) !== DROPPED.join()) try {
    await db.batch([[`DELETE FROM alt WHERE series IN (${DROPPED.map(() => "?").join()})`, DROPPED]]);
    await setMeta(db, "alt_dropped", DROPPED.join()); log.dropped = DROPPED.join(); await setMeta(db, "alt_changed", t.toISOString());
  } catch (e) { await fail("dropped", e); }
  if ((await getMeta(db, "alt_vehfix")) !== "1") try {
    log.vehfix = `${await vehicleFix(db)} unchanged snapshots removed`; await setMeta(db, "alt_vehfix", "1"); await setMeta(db, "alt_changed", t.toISOString());
  } catch (e) { await fail("vehfix", e); }
  if ((await getMeta(db, "alt_owner_hist")) !== String(OWNER_HIST_V)) try {
    const n = await savePoints(db, OWNER_HIST.filter(x => !DROPPED.includes(x[0])).map(x => [...x]), t, true);
    await setMeta(db, "alt_owner_hist", OWNER_HIST_V); log.owner = `${n} of ${OWNER_HIST.length} filled`; await ok("owner", log.owner);
  } catch (e) { await fail("owner", e); }
  if ((await getMeta(db, "alt_backfill")) !== String(BACKFILL_V)) try {
    const pts = Object.entries(BACKFILL).flatMap(([s, a]) => a.map(([p, v]) => [s, p, v]));
    const n = await savePoints(db, pts, t, true);
    await setMeta(db, "alt_backfill", BACKFILL_V); log.backfill = `${n} of ${pts.length} filled`; await ok("backfill", log.backfill);
  } catch (e) { await fail("backfill", e); }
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
    // Vahan updates its count in a batch, not live: a figure no higher than the last snapshot is not stored, so the
    // day's snapshot is the first one taken after Vahan's update (the run every hour tries again).
    if (await snapIsNew(db, "vehicles_snap", istDay(t), ytd))
      await db.batch([["INSERT OR IGNORE INTO alt (series, period, value, at) VALUES ('vehicles_snap', ?, ?, ?)", [istDay(t), ytd, t.toISOString()]]]);
    const snaps = (await db.all("SELECT period, value FROM alt WHERE series = 'vehicles_snap' ORDER BY period")).map(r => [r.period, r.value]);
    log.vehicles = `${ytd} so far this year`; // the month figures come from Vahan's own month counts (block below)
    await ok("vehicles", log.vehicles);
  } catch (e) { await fail("vehicles", e); }
  if (min === 23 || opts.force === "vehicles") try {
    // The mix (two-wheelers, cars, three-wheelers, goods vehicles, EVs): two more charts, once a day (first run).
    const day = istDay(t);
    if (!(await db.all("SELECT 1 FROM alt WHERE series = 'veh_2w_snap' AND period = ?", day)).length) {
      const base = "https://analytics.parivahan.gov.in/analytics/publicdashboard/vahandashboard/";
      const mix = vahanMix(await fetchIt(base + "categoriesdonutchart", "json"), await fetchIt(base + "fueltypedonutchart", "json"));
      if (!mix.veh_2w) throw new Error("no vehicle mix");
      if (!(await snapIsNew(db, "veh_2w_snap", day, mix.veh_2w))) { log.mix = "Vahan not updated yet"; await ok("mix", log.mix); }
      else await db.batch(Object.entries(mix).map(([k, v]) => ["INSERT OR IGNORE INTO alt (series, period, value, at) VALUES (?, ?, ?, ?)", [k + "_snap", day, v, t.toISOString()]]));
      const snaps = async k => (await db.all("SELECT period, value FROM alt WHERE series = ? ORDER BY period", k + "_snap")).map(r => [r.period, r.value]);
      const pts = [];
      pts.push(...evShare(vehicleDays(await snaps("ev"), "ev"), vehicleDays(await snaps("evall"), "evall")));
      log.mix = `${await savePoints(db, pts, t)} changed`; await ok("mix", log.mix);
    }
  } catch (e) { await fail("mix", e); }
  if ((min === 23 || opts.force === "vehicles") && (await getMeta(db, "alt_vahan_mtd")) !== istDay(t)
    && (await db.all("SELECT 1 FROM alt WHERE series = 'vehicles_snap' AND period = ?", istDay(t))).length) try {
    // Vahan updated today (a new year-so-far snapshot exists): its month-by-month counts now run to yesterday.
    // Owner, 21 Dec: a part month must compare like for like, so each month = registrations ÷ days counted (per day),
    // this month = days so far; the month before is redone with its full count. One point per month per row.
    const upto = addDays(istDay(t), -1), y = +upto.slice(0, 4);
    const base = "https://analytics.parivahan.gov.in/analytics/publicdashboard/vahandashboard/vahanYearWiseRegistrationComparisonChart";
    const charts = { vehicles: [await fetchIt(`${base}?fromYear=${y - 1}&toYear=${y}`, "json")] };
    for (const sub of VAHAN_SUBS) { const k = Object.keys(VAHAN_KINDS).find(k => VAHAN_KINDS[k].test(sub));
      (charts[k] ||= []).push(await fetchIt(`${base}?fromYear=${y - 1}&toYear=${y}&vehicleSubCategories=${encodeURIComponent(sub)}`, "json")); }
    const pts = vahanMonthPoints(charts, upto);
    if (!pts.length) throw new Error("no month figures");
    const stmts = [];
    for (const [k, p] of pts) stmts.push(["DELETE FROM alt WHERE series = ? AND substr(period, 1, 7) = ? AND period != ?", [k, p.slice(0, 7), p]]);
    await db.batch(stmts);
    log.vahanMonths = `${await savePoints(db, pts, t)} changed, to ${upto}`; await ok("vahan_months", log.vahanMonths);
    await setMeta(db, "alt_vahan_mtd", istDay(t)); await setMeta(db, "alt_changed", t.toISOString());
  } catch (e) { await fail("vahan_months", e); }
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
  const hourIst = +new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", hour12: false }).format(t);
  if (min === 3 || opts.force === "iex") try {
    // IEX day-ahead prices: the page shows today's delivery day, and tomorrow's from ~1 PM India time.
    const last = (await db.all("SELECT MAX(period) AS p FROM alt WHERE series = 'iex_price'"))[0]?.p || "";
    if (opts.force || last < istDay(t) || last === istDay(t) && hourIst >= 14) {
      const pts = iexPoints(await fetchIt("https://www.iexindia.com/market-data/day-ahead-market/market-snapshot"));
      if (!pts.length) throw new Error("no full day in the table");
      log.iex = `${pts[0][1]}: ${await savePoints(db, pts, t)} changed`; await ok("iex", log.iex);
    }
  } catch (e) { await fail("iex", e); }
  if ((min === 28 && [9, 19, 21, 23].includes(hourIst)) || opts.force === "nse") try {
    const pts = nsePoints(await fetchIt("https://www.nseindia.com/api/fiidiiTradeReact", "json"));
    if (!pts.length) throw new Error("no flows found");
    log.nse = `${pts[0][1]}: ${await savePoints(db, pts, t)} changed`; await ok("nse", log.nse);
  } catch (e) { await fail("nse", e); }
  if ((min === 38 && hourIst % 2 === 0) || opts.force === "rbi") try {
    // RBI's RSS keeps only its 10 newest releases, so it is read every 2 hours (the extract comes on Fridays).
    const xml = await fetchIt("https://rbi.org.in/pressreleases_rss.xml"), r = { ...rbiPoints(xml), xml };
    if (r.points.length) {
      log.rbi = `${await savePoints(db, r.points, t)} changed, ${await savePoints(db, r.ago, t, true)} year-ago`; await ok("rbi", log.rbi);
    }
    // One new current-account release a run, read by Haiku (shares the PIB daily cap).
    const used = JSON.parse((await getMeta(db, "alt_pibfig_used")) || "{}"), today = istDay(t);
    const read = JSON.parse((await getMeta(db, "alt_rbi_read")) || "{}");
    const next = client && (used[today] || 0) < PIB_DAY_MAX ? rbiItems(r.xml).find(x => rbiKind(x.title) && !read[x.link || x.title]) : null;
    if (next) {
      used[today] = (used[today] || 0) + 1; await setMeta(db, "alt_pibfig_used", JSON.stringify({ [today]: used[today] }));
      const kind = rbiKind(next.title), f = next.text.length > 200 ? await pibFigures(client, kind, next.title, next.text, env.ALT_PDF_MODEL || PDF_MODEL) : null;
      read[next.link || next.title] = f ? f.month : "none";
      const keep = Object.fromEntries(Object.entries(read).slice(-60)); await setMeta(db, "alt_rbi_read", JSON.stringify(keep));
      log.rbiAi = f ? `${kind.k} ${f.month}: ${await savePoints(db, f.points, t)} changed` : `nothing read from "${next.title.slice(0, 60)}"`;
      await ok("rbi", log.rbiAi);
    }
  } catch (e) { await fail("rbi", e); }
  if ((min === 48 || opts.force === "pib") && client) try {
    // One PIB release a run (newest first) that carries a monthly figure; Haiku reads the numbers.
    const used = JSON.parse((await getMeta(db, "alt_pibfig_used")) || "{}"), today = istDay(t);
    if ((used[today] || 0) < PIB_DAY_MAX) {
      const read = JSON.parse((await getMeta(db, "alt_pib_read")) || "{}");
      const rows = await db.all("SELECT id, title, day FROM pib WHERE day >= ? ORDER BY id DESC LIMIT 2000", addDays(today, -PIB_BACK_DAYS));
      const next = rows.find(r => !read[r.id] && pibKind(r.title));
      if (next) {
        used[today] = (used[today] || 0) + 1; await setMeta(db, "alt_pibfig_used", JSON.stringify({ [today]: used[today] }));
        const kind = pibKind(next.title);
        const text = pibPageText(await fetchIt(`https://www.pib.gov.in/PressReleasePage.aspx?PRID=${next.id}`), next.title);
        const r = text.length > 200 ? await pibFigures(client, kind, next.title, text, env.ALT_PDF_MODEL || PDF_MODEL) : null;
        read[next.id] = r ? r.month : "none";
        await setMeta(db, "alt_pib_read", JSON.stringify(read));
        log.pib = r ? `${kind.k} ${r.month}: ${await savePoints(db, r.points, t)} changed (PRID ${next.id})` : `nothing read from PRID ${next.id}`;
        await ok("pib", log.pib);
      }
    }
  } catch (e) { await fail("pib", e); }
  if (min === 18 || opts.force === "mospi") try {
    // One MoSPI job a run, in turn by the hour: cpi, wpi, iip, isp, gdp, renewables (each every 6 hours).
    // First pass (jobs never tried, meta alt_mospi_tried): up to 3 a run, so every row fills within ~2 hours.
    const JOBS = ["cpi", "wpi", "iip", "isp", "gdp", "renew"], tried = JSON.parse((await getMeta(db, "alt_mospi_tried")) || "{}");
    const fresh = JOBS.filter(j => !tried[j]).slice(0, 3);
    const jobs = opts.job ? [opts.job] : fresh.length ? fresh : [JOBS[t.getUTCHours() % 6]];
    const logs = [];
    for (const job of jobs) {
    if (!tried[job]) { tried[job] = 1; await setMeta(db, "alt_mospi_tried", JSON.stringify(tried)); }
    let pts = [];
    if (job === "isp") {
      // Services: one request per FY month (this FY and the last): months we don't have yet, newest first, then the
      // newest month we have (revised later); at most 6 requests a run.
      const fy0 = fyOf(t), have = new Set((await db.all("SELECT period FROM alt WHERE series = 'isp'")).map(r => r.period));
      const all = [], nowM = istDay(t).slice(0, 7);
      for (const fy of [fy0, fy0 - 1]) for (let mc = 12; mc >= 1; mc--) {
        const m = `${fy + (mc >= 10 ? 1 : 0)}-${String((mc + 2) % 12 + 1).padStart(2, "0")}`;
        if (m < nowM) all.push([`${fy}-${String(fy + 1).slice(2)}`, mc, m]);
      }
      const want = [...all.filter(x => !have.has(x[2])), ...all.filter(x => have.has(x[2])).slice(0, 1)];
      for (const [fy, mc] of want.slice(0, 6)) { const p = ispPoint(await fetchIt(mospiUrls.isp(fy, mc), "json"), fy, mc); if (p) pts.push(p); }
    } else pts = mospiPoints(job, await fetchIt(mospiUrls[job](+istDay(t).slice(0, 4)), "json"));
    logs.push(`${job}: ${pts.length} figures, ${await savePoints(db, pts, t)} changed`);
    }
    log.mospi = logs.join("; "); await ok("mospi", log.mospi);
  } catch (e) { await fail("mospi", e); }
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
  if (((min === 58 && hourIst % 3 === 0) || opts.force === "news") && client) try {
    // PMI from our archive's headlines (last 45 days); the AI is asked only when the set of PMI headlines changed.
    const rows = await db.all("SELECT id, published, json FROM items WHERE published >= ? AND text LIKE '%pmi%' ORDER BY published DESC LIMIT 200",
      new Date(t.getTime() - 45 * 864e5).toISOString());
    const lines = newsPmiLines(rows), key = lines.join("\n").length + ":" + lines.slice(0, 3).join("|");
    if (lines.length && key !== (await getMeta(db, "alt_news_key"))) {
      const res = await client.messages.create({ model: env.ALT_PDF_MODEL || PDF_MODEL, max_tokens: 400, system: NEWS_SYSTEM,
        messages: [{ role: "user", content: `Headlines (date | title | summary):\n${lines.join("\n")}` }] }, { timeout: 60e3, job: "pmi" });
      const pts = readNewsFigures((res.content || []).filter(b => b.type === "text").map(b => b.text).join(""));
      await setMeta(db, "alt_news_key", key);
      log.news = `PMI: ${lines.length} headlines, ${pts.length} figures, ${await savePoints(db, pts, t)} changed`; await ok("news", log.news);
    }
  } catch (e) { await fail("news", e); }
  if (((min === 58 && hourIst % 3 !== 0) || opts.force === "hist") && client) try {
    const done = JSON.parse((await getMeta(db, "alt_hist")) || "{}"), id = opts.job || Object.keys(HIST_JOBS).find(k => (done[k] || 0) < 2);
    if (id) {
      const to = istDay(t).slice(0, 7), from = `${+to.slice(0, 4) - 2}${to.slice(4)}`;
      const res = await client.messages.create({ model: env.ALT_PULSE_MODEL || PULSE_MODEL, max_tokens: 1500, system: HIST_SYSTEM,
        tools: [{ type: "web_search_20250305", name: "web_search", max_uses: 8, blocked_domains: ["tradingeconomics.com"] }],
        messages: [{ role: "user", content: `Series: ${HIST_JOBS[id]}\nMonths wanted: ${from} to ${to} (the latest ones may not be out yet).` }] }, { timeout: 120e3, job: "hist" });
      const pts = readHist((res.content || []).filter(b => b.type === "text").map(b => b.text).join(""), id);
      done[id] = pts.length >= 12 ? 2 : (done[id] || 0) + 1; await setMeta(db, "alt_hist", JSON.stringify(done));
      log.hist = `${id}: ${pts.length} months found, ${await savePoints(db, pts, t, true)} added`; await ok("hist", log.hist);
    }
  } catch (e) { await fail("hist", e); }
  if ((min === 53 || opts.force === "pulse") && client) try {
    const last = JSON.parse((await getMeta(db, "alt_pulse")) || "null");
    { // any hour: a new edition is written at the next :53 (the old 8 AM rule was for the daily pulse)
      const rows = await db.all("SELECT series, period, value FROM alt WHERE substr(series, -5) != '_snap'");
      const ed = editionMonth(rows);
      if (opts.force === "pulse" || ed && (!last || last.month !== ed || last.v !== PULSE_V)) {
        const p = await writePulse(client, rows, env.ALT_PULSE_MODEL || PULSE_MODEL, ed);
        if (p) { await setMeta(db, "alt_pulse", JSON.stringify({ ...p, v: PULSE_V, month: ed, at: t.toISOString(), day: istDay(t) })); log.pulse = `${ed} ${p.verdict}`; await ok("pulse", log.pulse); }
      }
    }
  } catch (e) { await fail("pulse", e); }
  return log;
}

// ---- the page's question ---------------------------------------------------------------------------------------
// GET /alt → { series: [{ id, name, unit, group, kind, agg, src, dp, share, points: [[period, value]], seen }], pulse, updated }
// Monthly series: all months. Daily series: the last 800 days.
export async function altAnswer(db) {
  await altSchema(db);
  const rows = await db.all("SELECT series, period, value, at FROM alt WHERE substr(series, -5) != '_snap' ORDER BY series, period");
  const by = {}, seen = {}; for (const r of rows) { (by[r.series] ||= []).push([r.period, Math.round(r.value * 1e4) / 1e4]); seen[r.series] = r.at; }
  // seen = when the newest figure was stored (the page's "Just out" list).
  const series = SERIES.map(s => ({ ...s, points: s.kind === "d" ? (by[s.id] || []).slice(-800) : by[s.id] || [], ...(seen[s.id] ? { seen: seen[s.id] } : {}) }));
  return { series, pulse: JSON.parse((await getMeta(db, "alt_pulse")) || "null"), updated: await getMeta(db, "alt_changed") };
}
// GET /alt?last=1 (21 Dec, owner: the live page's Signals icon moves for 5 s when a new figure lands): when the
// newest figure of any monthly/quarterly series was stored (history filled in for older months doesn't count).
export async function altLast(db) {
  await altSchema(db);
  const ids = SERIES.filter(s => s.kind === "m").map(s => s.id);
  if (!ids.length) return { last: null };
  const r = await db.all(`SELECT MAX(a.at) AS last FROM alt a JOIN (SELECT series, MAX(period) AS p FROM alt GROUP BY series) b ON a.series = b.series AND a.period = b.p WHERE a.series IN (${ids.map(() => "?").join(",")})`, ...ids);
  return { last: r[0]?.last || null };
}
export async function altStatus(db) {
  await altSchema(db);
  const n = Object.fromEntries((await db.all("SELECT series, COUNT(*) AS n, MIN(period) AS a, MAX(period) AS b FROM alt GROUP BY series")).map(r => [r.series, `${r.n} (${r.a} … ${r.b})`]));
  const m = Object.fromEntries((await db.all("SELECT k, v FROM meta WHERE k LIKE 'alt_ok_%' OR k LIKE 'alt_err_%' OR k = 'alt_changed' OR k = 'alt_pdf_used' OR k = 'alt_pibfig_used'")).map(r => [r.k, r.v]));
  return { series: n, ...m };
}
