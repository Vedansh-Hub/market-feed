// Alt-data page (worker/altdata.js): Excel reader, e-way bill / GST / fuel / power / vehicle numbers, the timer's
// schedule and the /alt answer. Runs on node:sqlite with made-up files; no network.
import { DatabaseSync } from "node:sqlite";
import { OWNER_HIST, OWNER_HIST_V } from "../worker/owner-history.js";
import { BACKFILL, BACKFILL_V } from "../worker/hist-backfill.js";
import { readXlsx, ewbPoints, gstPoints, readFuel, fuelLinks, powerPoints, vahanYtd, vehicleDays, vehicleFix, readPulse, PULSE_V, editionMonth, latest,
  monthly, altTick, altAnswer, altStatus, altSchemaReset, altSchema, savePoints, altLast, ewbUrl, gstUrl, SERIES, vahanMix, evShare, iexPoints,
  nsePoints, rbiPoints, pibKind, readPibFigures, pibPageText, PIB_KINDS, rbiKind, rbiItems, newsPmiLines, readNewsFigures, readHist, HIST_JOBS, mospiPoints, ispPoint, mospiUrls } from "../worker/altdata.js";
let fails = 0;
const ok = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) fails++; };
const nodeDb = raw => ({
  all: async (sql, ...p) => raw.prepare(sql).all(...p).map(r => ({ ...r })),
  run: async sql => { raw.exec(sql); },
  batch: async stmts => { raw.exec("BEGIN"); try { for (const [sql, p] of stmts) raw.prepare(sql).run(...p); raw.exec("COMMIT"); } catch (e) { raw.exec("ROLLBACK"); throw e; } },
});

// A tiny xlsx writer (stored zip, no compression) for made-up workbooks.
function zip(files) {
  const enc = new TextEncoder(), parts = [], cen = []; let off = 0;
  for (const [name, text] of Object.entries(files)) {
    const n = enc.encode(name), d = enc.encode(text), h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint32(18, d.length, true); h.setUint32(22, d.length, true); h.setUint16(26, n.length, true);
    parts.push(new Uint8Array(h.buffer), n, d);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint32(20, d.length, true); c.setUint32(24, d.length, true); c.setUint16(28, n.length, true); c.setUint32(42, off, true);
    cen.push(new Uint8Array(c.buffer), n); off += 30 + n.length + d.length;
  }
  const csize = cen.reduce((s, x) => s + x.length, 0), e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, Object.keys(files).length, true); e.setUint16(10, Object.keys(files).length, true); e.setUint32(12, csize, true); e.setUint32(16, off, true);
  const all = [...parts, ...cen, new Uint8Array(e.buffer)], out = new Uint8Array(all.reduce((s, x) => s + x.length, 0));
  let p = 0; for (const x of all) { out.set(x, p); p += x.length; } return out;
}
const L = i => String.fromCharCode(65 + i);
function xlsx(sheets) {
  const strs = [], si = s => { let i = strs.indexOf(s); if (i < 0) { strs.push(s); i = strs.length - 1; } return i; };
  const files = {}, names = Object.keys(sheets);
  names.forEach((name, k) => {
    files[`xl/worksheets/sheet${k + 1}.xml`] = `<worksheet><sheetData>${sheets[name].map((r, ri) => `<row r="${ri + 1}">${r.map((c, ci) => c == null ? "" : typeof c === "number" ? `<c r="${L(ci)}${ri + 1}"><v>${c}</v></c>` : `<c r="${L(ci)}${ri + 1}" t="s"><v>${si(c)}</v></c>`).join("")}</row>`).join("")}</sheetData></worksheet>`;
  });
  files["xl/workbook.xml"] = `<workbook><sheets>${names.map((n, k) => `<sheet name="${n}" sheetId="${k + 1}" r:id="rId${k + 1}"/>`).join("")}</sheets></workbook>`;
  files["xl/_rels/workbook.xml.rels"] = `<Relationships>${names.map((n, k) => `<Relationship Id="rId${k + 1}" Type="x" Target="worksheets/sheet${k + 1}.xml"/>`).join("")}</Relationships>`;
  files["xl/sharedStrings.xml"] = `<sst>${strs.map(s => `<si><t>${s.replace(/&/g, "&amp;")}</t></si>`).join("")}</sst>`;
  return zip(files);
}

// 1. Excel reader + e-way bills (within-state + outgoing, all states).
const ewbBook = xlsx({ "2026-27": [
  ["State Code", "State", "Year", "Month", "Sup", "Bills", "Value", "Sup", "Bills", "Value", "Sup", "Bills", "Value"],
  [27, "Maharashtra", 2026, 10, 1, 6e6, 2e5, 1, 2e6, 1e5, 1, 9, 9],
  [29, "Karnataka & Goa", 2026, 10, 1, 3e6, 1e5, 1, 1e6, 5e4, 1, 9, 9],
  [27, "Maharashtra", 2025, 10, 1, 5e6, 1e5, 1, 1e6, 5e4, 1, 9, 9],
  ["Total", null, null, null, 1, 1, 1],
] });
const sh = await readXlsx(ewbBook);
ok(sh["2026-27"][2][1] === "Karnataka & Goa", "Excel reader: text + entities");
const ew = Object.fromEntries(ewbPoints(sh).map(([s, p, v]) => [`${s} ${p}`, v]));
ok(Math.abs(ew["ewb 2026-10"] - 1.2) < 1e-9, "e-way bills Oct 2026 = 1.2 crore (6+2+3+1 million)");
ok(Math.abs(ew["ewb_value 2026-10"] - 4.5) < 1e-9, "e-way value Oct 2026 = ₹4.5 lakh crore");
ok(ew["ewb 2025-10"] === 0.6 && Object.keys(ew).length === 4, "other month kept apart, total row ignored");

// 2. GST: header row of month dates (Excel day numbers), column names under it, "Gross Revenue" row. Old files
// have CESS before TOTAL (5 columns a month), new ones 4.
const oct = 46296, nov = 46327; // 1 Oct 2026, 1 Nov 2026
const gs = gstPoints(await readXlsx(xlsx({ "Collections-Statewise": [["Gross Revenue", 7]], "GST_Revenue-All_India": [
  ["All India"],
  [null, "Financial Year", null, null, null, oct, null, null, null, nov],
  [null, "CGST", "SGST", "IGST", "TOTAL", "CGST", "SGST", "IGST", "TOTAL", "CGST", "SGST", "IGST", "TOTAL"],
  ["Gross Revenue", 1, 1, 1, 9e5, 1, 1, 1, 195000, 1, 1, 1, 0],
] })));
ok(gs.length === 1 && gs[0][1] === "2026-10" && Math.abs(gs[0][2] - 1.95) < 1e-9, "GST Oct 2026 = ₹1.95 lakh crore; year-so-far and empty Nov skipped");
const gsOld = gstPoints(await readXlsx(xlsx({ "GST_Revenue-All_India": [
  [null, "FY", null, null, null, null, 43922],
  [null, "CGST", "SGST", "IGST", "CESS", "TOTAL", "CGST", "SGST", "IGST", "CESS", "TOTAL"],
  ["Gross Revenue", 1, 1, 1, 1, 1136805, 5066, 5950, 20029, 1125, 32172],
] })));
ok(gsOld.length === 1 && gsOld[0][1] === "2020-04" && Math.abs(gsOld[0][2] - 0.32172) < 1e-9, "GST, old 5-column file: Apr 2020 = ₹0.32 lakh crore");
ok(ewbUrl(2026).endsWith("ewb-data-2026-27.xlsx") && gstUrl(2018).endsWith("statewise_GST_collection_2018-19.xlsx"), "file names per year");

// 3. Fuel: AI answer → points (this month + a year before), misread numbers dropped.
const f = readFuel('Here: {"month":"2026-11","rows":{"petrol":[3858.7,3517.2],"diesel":[8281.4,8556],"atf":[770.5,null],"lpg":[2467.2,99999]}}');
ok(f.month === "2026-11" && f.points.length === 6, "fuel: 6 good figures of 8");
ok(f.points.some(p => p[0] === "petrol" && p[1] === "2025-11" && p[2] === 3517.2), "fuel: year-ago month");
ok(readFuel("no idea") === null && readFuel('{"month":"Nov"}') === null, "fuel: bad answers ignored");
ok(fuelLinks('<a href="download.php?file=rep_studies/1_ICR_Oct26.pdf">x</a><a href="/x/PPAC_FLASH_REPORT_Nov26.pdf">y</a><a href="/other.pdf">z</a>').length === 2, "fuel: report links only");

// 4. Power: needs a full day; MU = average MW × 24 / 1000; solar share of generation.
const day = Array.from({ length: 700 }, (_, i) => ({ valueOfData: 200000 + (i === 300 ? 50000 : 0) }));
const gen = [...Array.from({ length: 700 }, () => ({ nameOfData: "SOLAR GENERATION", valueOfData: 30000 })), ...Array.from({ length: 700 }, () => ({ nameOfData: "THERMAL GENERATION", valueOfData: 170000 }))];
const pw = Object.fromEntries(powerPoints("2026-12-19", day, gen).map(([s, , v]) => [s, v]));
ok(Math.abs(pw.power - (200000 + 50000 / 700) * 24 / 1000) < 1e-6 && pw.power_peak === 250, "power: MU/day + peak GW");
ok(Math.abs(pw.solar - 15) < 1e-9, "power: solar share 15%");
ok(powerPoints("2026-12-20", day.slice(0, 300), gen).length === 1, "power: part day not stored (solar still full)");

// 5. Vehicles: year-so-far figure; days from first snapshots, never across a new year.
ok(vahanYtd({ labels: [2025, 2026], data: [100, 200] }, 2026) === 200 && vahanYtd({ labels: [2025], data: [1] }, 2026) === null, "vahan: this year's figure");
const vd = vehicleDays([["2026-12-29", 1000], ["2026-12-30", 1100], ["2026-12-31", 1250], ["2027-01-01", 5], ["2027-01-03", 400]]);
ok(JSON.stringify(vd) === JSON.stringify([["vehicles", "2026-12-29", 100], ["vehicles", "2026-12-30", 150]]), "vahan: daily counts, gaps and new year skipped");

// 6. Monthly roll-up + latest y/y (share series = point difference).
const rows = [
  ...["2025-11-01", "2025-11-02"].map((p, i) => ({ series: "power", period: p, value: 4000 + i * 100 })),
  ...["2026-11-01", "2026-11-02"].map((p, i) => ({ series: "power", period: p, value: 4200 + i * 100 })),
  { series: "solar", period: "2025-11-01", value: 10 }, { series: "solar", period: "2026-11-01", value: 13 },
  { series: "gst", period: "2025-10", value: 1.8 }, { series: "gst", period: "2026-10", value: 1.98 },
];
const lt = latest(rows);
ok(Math.abs(lt.power.yoy - (4250 / 4050 - 1) * 100) < 1e-9 && Math.abs(lt.gst.yoy - 10) < 1e-9, "latest: y/y on the month");
ok(Math.abs(lt.solar.yoy - 3) < 1e-9, "latest: solar share in points");
ok(monthly([["2026-11-01", 1], ["2026-11-02", 3]], "max").get("2026-11") === 3, "monthly: max");
const pu = readPulse('{"verdict":"Firm","line":"Steady growth.","notes":{"gst":"Up 10%.","x":"ignored"}}', ["gst"]);
ok(pu.verdict === "Firm" && pu.notes.gst === "Up 10%." && !pu.notes.x, "pulse: read and trimmed");
ok(readPulse('{"verdict":"Great","line":"x"}', []) === null, "pulse: unknown verdict refused");

// 7. Timer: one source per minute slot; files fetched only then; unchanged values not rewritten.
altSchemaReset();
const db = nodeDb(new DatabaseSync(":memory:"));
await altSchema(db); await db.batch([["INSERT INTO meta (k, v) VALUES ('alt_owner_hist', ?)", [String(OWNER_HIST_V)]], ["INSERT INTO meta (k, v) VALUES ('alt_backfill', ?)", [String(BACKFILL_V)]]]); // owner history: own test below
const asked = [];
const fake = async (url, as) => {
  asked.push(url.split("?")[0].split("/").pop());
  if (url.includes("demand-met")) return day;
  if (url.includes("generation")) return gen;
  if (url.includes("vahanyearwise")) return { labels: [2026], data: [asked.length * 1000] };
  if (url.includes("ewb-data-2026")) return ewbBook;
  if (url.includes("ewb-data") || url.includes("statewise")) throw new Error("HTTP 404 " + url);
  throw new Error("unexpected " + url);
};
const T = (d, h, m) => new Date(`${d}T${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:00Z`);
await altTick(db, {}, T("2026-12-20", 3, 5), { fetchIt: fake });
ok(asked.length === 0, "minute 5: nothing read");
const l1 = await altTick(db, {}, T("2026-12-20", 3, 13), { fetchIt: fake });
ok(asked.filter(a => a === "demand-met").length === 2 && /saved/.test(l1.power), "minute 13: power for 2 days");
asked.length = 0; await altTick(db, {}, T("2026-12-20", 4, 13), { fetchIt: fake });
ok(asked.length === 0, "power: stored days not read again");
await altTick(db, {}, T("2026-12-20", 3, 23), { fetchIt: fake });
await altTick(db, {}, T("2026-12-20", 4, 23), { fetchIt: fake }); // same day: first snapshot kept
await altTick(db, {}, T("2026-12-20", 19, 23), { fetchIt: fake }); // 00:53 IST on 21 Dec
const snaps = await db.all("SELECT period, value FROM alt WHERE series = 'vehicles_snap' ORDER BY period");
const veh = await db.all("SELECT period, value FROM alt WHERE series = 'vehicles'");
ok(snaps.length === 2 && !veh.some(r => r.value === 0), "vehicles: a snapshot per India day, no day figures from them");
{ // Vahan not updated yet (20 Dec, a "0" day showed as -100%): no snapshot, no 0 day; the next change counts
  const vdb = nodeDb(new DatabaseSync(":memory:")); altSchemaReset(); await altSchema(vdb);
  await vdb.batch([["INSERT INTO meta (k, v) VALUES ('alt_owner_hist', ?)", [String(OWNER_HIST_V)]], ["INSERT INTO meta (k, v) VALUES ('alt_backfill', ?)", [String(BACKFILL_V)]]]);
  let ytd = 5000; const asked2 = [];
  const vf = async url => { asked2.push(url);
    if (url.includes("vahanyearwise")) return { labels: [2026], data: [ytd] };
    if (url.includes("ComparisonChart")) return url.includes("vehicleSubCategories=LIGHT%20MOTOR") ? { 2025: Array(12).fill(310), 2026: [...Array(11).fill(300), 200] }
      : url.includes("vehicleSubCategories") ? { 2025: Array(12).fill(0), 2026: Array(12).fill(0) } : { 2025: Array(12).fill(3100), 2026: [...Array(10).fill(3000), 3000, 1700] };
    throw new Error("unexpected"); };
  await altTick(vdb, {}, T("2026-12-20", 5, 23), { fetchIt: vf });
  const n0 = asked2.length; await altTick(vdb, {}, T("2026-12-20", 19, 23), { fetchIt: vf }); // 21 Dec IST, same figure
  const z = await vdb.all("SELECT period, value FROM alt WHERE series = 'vehicles_snap' OR series = 'vehicles' AND value = 0");
  ok(z.length === 1, "vehicles: unchanged Vahan figure = no new snapshot, no 0 day");
  ok(!asked2.slice(n0).some(u => u.includes("ComparisonChart")), "vehicles: month counts not read before Vahan updates that day");
  ytd = 5600; await altTick(vdb, {}, T("2026-12-20", 22, 23), { fetchIt: vf }); // Vahan updated later that night (21 Dec IST)
  const v2 = await vdb.all("SELECT series, period, value FROM alt WHERE series IN ('vehicles', 'veh_car') ORDER BY series, period");
  // like for like (owner, 21 Dec): December so far = 1,700 over 20 days = 85 a day; November whole = 3,000 / 30 = 100
  ok(JSON.stringify(v2.map(r => [r.series, r.period, r.value])) === JSON.stringify([["veh_car", "2026-11-15", 10], ["veh_car", "2026-12-20", 10], ["vehicles", "2026-11-15", 100], ["vehicles", "2026-12-20", 85]]),
    "vehicles: month so far ÷ days so far (per day), month before whole");
  const n = asked2.length; await altTick(vdb, {}, T("2026-12-20", 23, 23), { fetchIt: vf });
  ok(!asked2.slice(n).some(u => u.includes("ComparisonChart")), "vehicles: month counts read once a day");
  await vdb.batch([["INSERT INTO alt (series, period, value, at) VALUES ('vehicles_snap', '2026-12-22', 5600, 'x')", []], ["INSERT INTO alt (series, period, value, at) VALUES ('vehicles', '2026-12-21', 0, 'x')", []]]);
  ok(await vehicleFix(vdb) === 1 && !(await vdb.all("SELECT 1 FROM alt WHERE series = 'vehicles' AND value = 0")).length, "vehicles: one-off clean-up of 0 days");
}
const g1 = await altTick(db, {}, T("2026-12-20", 3, 33), { fetchIt: fake });
ok(/ewb2026: 4 points, 4 changed/.test(g1.gst), "minute 33: this year's e-way file");
const g2 = await altTick(db, {}, T("2026-12-20", 4, 33), { fetchIt: fake });
ok(/HTTP 404.*statewise_GST_collection_2026/.test(g2.error || ""), "next hour: GST file (404 here = error noted)");
const st = await altStatus(db);
ok(/2026/.test(st.alt_err_gst || "") && st.series.ewb, "status shows the error and the counts");
ok(await savePoints(db, [["ewb", "2026-10", 1.2]]) === 0, "unchanged value not rewritten");
await altTick(db, {}, T("2026-12-20", 3, 43), { fetchIt: fake });
ok(!asked.includes("products-wise"), "fuel needs the AI: skipped without it");
const ans = await altAnswer(db);
ok(ans.series.length === SERIES.length && SERIES.length === 40 && ans.series.find(s => s.id === "ewb").points.length === 2 && !ans.series.some(s => /_snap$/.test(s.id)), "/alt answer: 40 series, snapshots hidden");
ok(new Set(SERIES.map(s => s.id)).size === SERIES.length && SERIES.every((s, i) => i === 0 || s.group === SERIES[i - 1].group || !SERIES.slice(0, i).some(x => x.group === s.group)), "series ids unique, groups together");

// 8. Fuel + pulse with a stand-in AI.
const ai = { messages: { create: async body => ({ content: [{ type: "text", text: body.system.includes("PPAC")
  ? '{"month":"2026-11","rows":{"petrol":[3858.7,3517.2],"diesel":[8281.4,8556],"atf":[770.5,788],"lpg":[2467.2,2843]}}'
  : '{"verdict":"Steady","head":"Prices are rising.","line":"Mixed but steady.","notes":{"petrol":"Petrol up."}}' }] }) } };
const pages = { "products-wise": '<a href="/f/PPAC_FLASH_REPORT_Nov26.pdf">n</a>', reports: '<a href="download.php?file=rep_studies/1_ICR_Oct26.pdf">o</a>' };
const fake2 = async (url, as) => as === "bytes" ? new Uint8Array([37, 80, 68, 70]) : pages[url.split("/").pop()];
const fl = await altTick(db, {}, T("2026-12-20", 5, 43), { fetchIt: fake2, client: ai });
ok(/2026-11: 8 changed \(PPAC_FLASH_REPORT_Nov26.pdf\)/.test(fl.fuel), "fuel: newest report read first, 8 figures");
const fl2 = await altTick(db, {}, T("2026-12-20", 6, 43), { fetchIt: fake2, client: ai });
ok(/ICR_Oct26/.test(fl2.fuel), "fuel: then the next report");
const fl3 = await altTick(db, {}, T("2026-12-20", 7, 43), { fetchIt: fake2, client: ai });
ok(!fl3.fuel, "fuel: nothing left to read");
const p1 = await altTick(db, {}, T("2026-12-20", 1, 53), { client: ai });
ok(!p1.pulse, "pulse: nothing before an edition exists");
const MON_IDS = SERIES.filter(s => s.kind === "m" && !s.q).map(s => s.id);
const p0 = await altTick(db, {}, T("2026-12-20", 2, 53), { client: ai });
ok(!p0.pulse && editionMonth(await db.all("SELECT series, period FROM alt")) !== "2026-11", "pulse: no edition while few monthly figures are in");
await savePoints(db, MON_IDS.slice(0, 13).map(id => [id, "2026-11", 5]), T("2026-12-20", 3, 0));
const p2 = await altTick(db, {}, T("2026-12-20", 3, 53), { client: ai });
const p3 = await altTick(db, {}, T("2026-12-21", 4, 53), { client: ai });
await savePoints(db, [["power", "2026-12-21", 4000]], T("2026-12-21", 5, 0));
const p3b = await altTick(db, {}, T("2026-12-21", 5, 53), { client: ai });
ok(p2.pulse === "2026-11 Steady" && !p3.pulse && !p3b.pulse, "pulse: once per edition month (new days and daily rows don't rewrite it)");
ok((await altAnswer(db)).pulse.month === "2026-11", "pulse: edition month saved");
await savePoints(db, MON_IDS.slice(0, 13).map(id => [id, "2026-12", 6]), T("2027-01-14", 3, 0));
const p5 = await altTick(db, {}, T("2027-01-14", 3, 53), { client: ai });
ok(p5.pulse === "2026-12 Steady", "pulse: next edition once its month is mostly in");
ok((await altAnswer(db)).pulse.notes.petrol === "Petrol up.", "/alt answer carries the pulse");
{ const pa = (await altAnswer(db)).pulse; ok(pa.head === "Prices are rising" && pa.v === PULSE_V, "pulse: headline kept (full stop dropped), version saved"); }
{ const s = (await altAnswer(db)).series.find(s => s.id === "cpi"); ok(s.seen === T("2027-01-14", 3, 0).toISOString(), "/alt answer: when the newest figure was stored"); }
{ // /alt?last=1 (live page's Signals icon): newest monthly figure; daily rows and older months filled in later don't count
  const l1 = (await altLast(db)).last;
  await savePoints(db, [["power", "2027-01-20", 4100]], T("2027-01-20", 5, 0));
  await savePoints(db, [[MON_IDS[0], "2025-01", 7]], T("2027-01-20", 6, 0));
  const l2 = (await altLast(db)).last;
  await savePoints(db, [[MON_IDS[0], "2027-01", 8]], T("2027-02-12", 6, 0));
  ok(l1 === T("2027-01-14", 3, 0).toISOString() && l2 === l1 && (await altLast(db)).last === T("2027-02-12", 6, 0).toISOString(), "/alt?last=1: only a new monthly figure moves it");
}
await db.batch([["UPDATE meta SET v = ? WHERE k = 'alt_pulse'", [JSON.stringify({ ...(await altAnswer(db)).pulse, v: PULSE_V - 1 })]]]);
const p4 = await altTick(db, {}, T("2027-01-14", 5, 53), { client: ai });
ok(p4.pulse === "2026-12 Steady", "pulse: older prompt version = written again");

// 9. New sources (20 Dec): readers on cut-down copies of the real pages.
const td = s => `<td class="x">${s}</td>`;
const iexRow = (i, d) => `<tr>${i === 0 ? td(d) + td("1") : ""}${td(`${String(Math.floor(i / 4)).padStart(2, "0")}:${String(i % 4 * 15).padStart(2, "0")} - 00:15`)}${td("13391.40")}${td("12423.60")}${td(String(4000 + i))}${td("5589.40")}${td(String(4000 + i * 10))}</tr>`;
const iexHtml = `<table><thead><tr><th>Date</th></tr></thead><tbody>${Array.from({ length: 96 }, (_, i) => iexRow(i, "20-12-2026")).join("")}</tbody></table>`;
const iex = iexPoints(iexHtml);
ok(iex[0][1] === "2026-12-20" && Math.abs(iex[0][2] - (4000 + 475) / 1000) < 1e-9 && Math.abs(iex[1][2] - (4000 * 96 + 4560) * 0.25 / 1000) < 1e-9, "IEX: day price ₹/kWh + volume MU");
ok(iexPoints(Array.from({ length: 50 }, (_, i) => iexRow(i, "20-12-2026")).join("")).length === 0, "IEX: part day not stored");
const nse = nsePoints([{ category: "DII", date: "18-Dec-2026", netValue: "-150.79" }, { category: "FII/FPI", date: "8-Dec-2026", netValue: "4126.17" }, { category: "x" }]);
ok(JSON.stringify(nse) === JSON.stringify([["dii", "2026-12-18", -150.79], ["fii", "2026-12-08", 4126.17]]), "NSE: FPI + DII net per day");
const mix = vahanMix({ labels: ["TWO WHEELER(NT)", "TWO WHEELER(T)", "LIGHT MOTOR VEHICLE", "THREE WHEELER(T)", "HEAVY GOODS VEHICLE", "LIGHT GOODS VEHICLE", "LIGHT PASSENGER VEHICLE"], data: [100, 10, 50, 7, 3, 4, 9] },
  { labels: ["PETROL", "ELECTRIC(BOV)", "PURE EV", "STRONG HYBRID EV"], data: [150, 5, 20, 8] });
ok(mix.veh_2w === 110 && mix.veh_car === 50 && mix.veh_3w === 7 && mix.veh_goods === 7 && mix.ev === 25 && mix.evall === 183, "Vahan mix: kinds and EVs");
ok(JSON.stringify(evShare([["ev", "2026-12-20", 30]], [["evall", "2026-12-20", 300], ["evall", "2026-12-21", 10]])) === JSON.stringify([["ev_share", "2026-12-20", 10]]), "EV share of a day");
const wss = `Weekly Statistical Supplement – Extract 2. Foreign Exchange Reserves* Item As on December 11, 2026 Variation over Week End-March 2026 Year ₹ Cr. US$ Mn. 1 2 3 4 5 6 7 8 1 Total Reserves 6490232 702042 -5416 3454 -63630 10934 260848 13092 1.1 Foreign Currency Assets # 5396173 583709 4. Scheduled Commercial Banks - Business in India (&#8377; Crore) Item Outstanding as on Nov. 30, 2026 Variation over Fortnight 2025-26 2026-27 2025 2026 1 2 3 4 5 6 2 Liabilities to Others 2.1 Aggregate Deposits 28335254 288328 1678898 2106467 2242033 4075755 2.1a Growth (Per cent) 1.0 7.4 7 Bank Credit 23488536 376995 1285471 2128639 2020488 3959093 7.1a Growth 8. Liquidity Operations by RBI (₹ Crore) Date Repo 1 2 3 4 5 6 7 8 9 10 07-Dec-26 - - 70169 - 1564 134181 - - - -62448 08-Dec-26 - - 100016 - 702 130445 -430 - - -30157 SDF: Standing`;
const rss = `<rss><channel><item><title>Other</title><description>x</description></item><item><title><![CDATA[Reserve Bank of India – Bulletin Weekly Statistical Supplement – Extract]]></title><description><![CDATA[<table><tr><td>${wss.replace(/ /g, "</td> <td>")}</td></tr></table>]]></description></item></channel></rss>`;
const rb = rbiPoints(rss), rp = Object.fromEntries(rb.points.map(p => [p[0] + " " + p[1], p[2]])), ra = Object.fromEntries(rb.ago.map(p => [p[0] + " " + p[1], p[2]]));
ok(rp["fx_reserves 2026-12-11"] === 702.042 && Math.abs(ra["fx_reserves 2025-12-12"] - 688.95) < 1e-9, "RBI: forex reserves US$ bn + the year before");
ok(Math.abs(rp["bank_credit 2026-11-30"] - 234.88536) < 1e-9 && Math.abs(ra["deposits 2025-11-30"] - 242.59499) < 1e-9, "RBI: bank credit + deposits ₹ lakh crore + the year before");
ok(!rb.points.some(p => p[0] === "liquidity") && rb.points.length === 3, "RBI: liquidity row removed (owner, 20 Dec)");
ok(rbiPoints("<rss></rss>").points.length === 0, "RBI: no extract this week = nothing");
ok(!pibKind("PRESS RELEASE OF CONSUMER PRICE INDEX ON BASE 2024=100 FOR NOVEMBER, 2026") && !pibKind("Data Users Conference on the New Series of GDP, Consumer Price Index")
  && pibKind("Indian Railways Records 140.63 MT Freight Loading in November 2026")?.k === "rail" && !pibKind("Monthly Production and Dispatch from Captive and Commercial Mines in October 2026")
  && pibKind("India’s Coal Sector Records Strong Growth in November 2026: Production Up 4.2%")?.k === "coal", "PIB: release titles → kinds");
const trade = PIB_KINDS.find(k => k.k === "trade");
const fig = readPibFigures('ok {"month":"2026-11","values":{"exports":[38.1,33.9],"imports":[64.2,null],"cpi":[4]}}', trade);
ok(fig.month === "2026-11" && fig.points.length === 3 && fig.points.some(p => p[0] === "exports" && p[1] === "2025-11" && p[2] === 33.9), "PIB figures: month + year before, unasked ids ignored");
ok(readPibFigures('{"month":"2026-11","values":{"exports":[3800,1]}}', trade) === null && readPibFigures('{"month":null}', trade) === null, "PIB figures: out-of-range and empty answers ignored");
ok(pibPageText("<html><script>x</script><h2>Menu</h2><h2>Rail Freight Up</h2><table><tr><td>Nov</td><td>140.6</td></tr></table></html>", "Rail Freight Up") === "Rail Freight Up Nov 140.6 ", "PIB page text from the title, tables kept");

// 10. The new timer slots.
altSchemaReset();
const db3 = nodeDb(new DatabaseSync(":memory:"));
await altSchema(db3); await db3.batch([["INSERT INTO meta (k, v) VALUES ('alt_owner_hist', ?)", [String(OWNER_HIST_V)]], ["INSERT INTO meta (k, v) VALUES ('alt_backfill', ?)", [String(BACKFILL_V)]]]); // owner history: own test below
db3.batch([["CREATE TABLE pib (id INTEGER PRIMARY KEY, day TEXT NOT NULL, title TEXT NOT NULL, ministry TEXT NOT NULL, seen TEXT NOT NULL, ai TEXT, tries INTEGER NOT NULL DEFAULT 0)", []],
  ["INSERT INTO pib (id, day, title, ministry, seen) VALUES (2001, '2026-12-14', 'The cumulative exports (merchandise & services) during April-November 2026-27 are estimated', 'Commerce', 'x'), (2002, '2026-12-15', 'PM greets the nation', 'PMO', 'x'), (1990, '2026-12-05', 'Indian Railways Records 140.63 MT Freight Loading in November 2026', 'Railways', 'x')", []]]);
const got = [];
const fake3 = async url => {
  got.push(url);
  if (url.includes("iexindia")) return iexHtml;
  if (url.includes("fiidii")) return [{ category: "FII/FPI", date: "18-Dec-2026", netValue: "4126.17" }];
  if (url.includes("rbi.org.in")) return rss;
  if (url.includes("vahanyearwise")) return { labels: [2026], data: [got.length * 1000] };
  if (url.includes("categoriesdonut")) return { labels: ["TWO WHEELER(NT)"], data: [got.length * 100] };
  if (url.includes("fueltypedonut")) return { labels: ["PETROL", "PURE EV"], data: [got.length * 90, got.length * 10] };
  if (url.includes("PressReleasePage")) return `<p>${url.includes("2001") ? "The cumulative exports" : "Indian Railways Records"} … November 2026 figures …</p>`.repeat(10);
  throw new Error("unexpected " + url);
};
const ai3 = { messages: { create: async body => ({ content: [{ type: "text", text: body.messages[0].content.includes("exports:")
  ? '{"month":"2026-11","values":{"exports":[38.1,33.9],"imports":[64.2,60.1]}}' : '{"month":"2026-11","values":{"rail_freight":[140.63,135.7]}}' }] }) } };
const x1 = await altTick(db3, {}, T("2026-12-20", 3, 3), { fetchIt: fake3 });
ok(/2026-12-20: 2 changed/.test(x1.iex) && got.length === 1, "minute 3: IEX day stored");
got.length = 0; await altTick(db3, {}, T("2026-12-20", 4, 3), { fetchIt: fake3 });
ok(got.length === 0, "IEX: today stored, not read again before 2 PM IST");
got.length = 0; await altTick(db3, {}, T("2026-12-20", 3, 8), { fetchIt: fake3 }); // 8:38 IST
const g8 = await altTick(db3, {}, T("2026-12-20", 7, 8), { fetchIt: fake3 }); // 12:38 → hour 12... 13:38 IST = 8:08 UTC
const g9 = await altTick(db3, {}, T("2026-12-20", 8, 8), { fetchIt: fake3 });
ok(!g8.ibja && !g9.ibja, "minute 8: IBJA no longer read (row removed)");
const n1 = await altTick(db3, {}, T("2026-12-20", 13, 28), { fetchIt: fake3 }); // 18:58 IST: not yet
const n2 = await altTick(db3, {}, T("2026-12-20", 14, 28), { fetchIt: fake3 }); // 19:58 IST
ok(!n1.nse && /2026-12-18: 1 changed/.test(n2.nse), "minute 28: NSE flows in the evening");
const r1 = await altTick(db3, {}, T("2026-12-20", 4, 38), { fetchIt: fake3 }); // 10:08 IST (even hour)
ok(/3 changed, 3 year-ago/.test(r1.rbi), "minute 38: RBI extract + year-ago figures");
await savePoints(db3, [["fx_reserves", "2025-12-12", 690]]);
const r2 = await altTick(db3, {}, T("2026-12-20", 6, 38), { fetchIt: fake3 });
ok(/0 changed, 0 year-ago/.test(r2.rbi) && (await db3.all("SELECT value FROM alt WHERE series = 'fx_reserves' AND period = '2025-12-12'"))[0].value === 690, "RBI: a real figure is never replaced by a worked-out one");
await altTick(db3, {}, T("2026-12-20", 3, 23), { fetchIt: fake3 });
await altTick(db3, {}, T("2026-12-20", 19, 23), { fetchIt: fake3 }); // next India day
const v2 = await db3.all("SELECT series, value FROM alt WHERE series IN ('veh_2w', 'ev_share')");
ok(v2.length === 1 && v2.find(r => r.series === "ev_share").value === 10, "minute 23: EV share from two snapshots");
const p48 = await altTick(db3, {}, T("2026-12-20", 3, 48), { fetchIt: fake3 });
ok(!p48.pib, "minute 48: needs the AI");
const q1 = await altTick(db3, {}, T("2026-12-20", 4, 48), { fetchIt: fake3, client: ai3 });
const q2 = await altTick(db3, {}, T("2026-12-20", 5, 48), { fetchIt: fake3, client: ai3 });
const q3 = await altTick(db3, {}, T("2026-12-20", 6, 48), { fetchIt: fake3, client: ai3 });
ok(/trade 2026-11: 4 changed \(PRID 2001\)/.test(q1.pib) && /rail 2026-11: 2 changed \(PRID 1990\)/.test(q2.pib) && !q3.pib, "PIB figures: newest release first, others skipped, each read once");
const a3 = await altAnswer(db3), sv = id => a3.series.find(s => s.id === id).points;
ok(sv("exports").length === 2 && sv("fii").length === 1 && !a3.series.some(s => ["gold", "silver", "liquidity"].includes(s.id)) && sv("iex_price").length === 1 && !a3.series.some(s => /_snap/.test(s.id)), "/alt answer has the new series");
const lt3 = latest(await db3.all("SELECT series, period, value FROM alt"));
ok(Math.abs(lt3.exports.yoy - (38.1 / 33.9 - 1) * 100) < 1e-9 && lt3.fii.yoy === null, "latest: % for exports, none for flows");
ok(Math.abs(latest([{ series: "cpi", period: "2026-11", value: 4.2 }, { series: "cpi", period: "2025-11", value: 5.5 }]).cpi.yoy - (-1.3)) < 1e-9, "latest: rates change in points");

// MoSPI open data (minute 18)
const C = { state: "All India", sector: "Combined", group: "" };
const cpiJ = { data: [
  { ...C, year: 2026, month: "November", division: "CPI (General)", inflation: "6.17", index: "110" },
  { ...C, year: 2026, month: "November", division: "Food and beverages", inflation: "8.64", index: "112" },
  { ...C, sector: "Rural", year: 2026, month: "November", division: "CPI (General)", inflation: "9", index: "1" },
  { ...C, year: 2026, month: "October", division: "CPI (General)", inflation: "5.9", index: "109" }] };
const cp = Object.fromEntries(mospiPoints("cpi", cpiJ).map(p => [p[0] + " " + p[1], p[2]]));
ok(cp["cpi 2026-11"] === 6.17 && cp["cpi_food 2026-11"] === 8.64 && cp["cpi 2026-10"] === 5.9, "MoSPI CPI: headline + food inflation per month");
const iipJ = { data: [{ year: 2026, month: "October", type: "General", category: "General", sub_category: "", growth_rate: "13.2", index: "126.3" },
  { year: 2026, month: "October", type: "General", category: "Mining", sub_category: "", growth_rate: "2", index: "1" }] };
ok(JSON.stringify(mospiPoints("iip", iipJ)) === JSON.stringify([["iip", "2026-10", 13.2]]), "MoSPI IIP: growth rate of the month");
ok(mospiPoints("cpi", { data: [] }).length === 0 && mospiPoints("wpi", null).length === 0, "MoSPI: empty answers = nothing");
const ispJ = { data: [{ broad_sub_sector: "Trade", growth_rate: "3" }, { broad_sub_sector: "All India ISP", growth_rate: "7.4" }] };
ok(JSON.stringify(ispPoint(ispJ, "2026-27", 7)) === JSON.stringify(["isp", "2026-10", 7.4]) && ispPoint(ispJ, "2025-26", 11)[1] === "2026-02", "MoSPI ISP: month code → month (April = 1)");
ok(typeof mospiUrls.cpi(2026) === "string" && /api\.mospi\.gov\.in/.test(mospiUrls.iip(2026)), "MoSPI: addresses");
altSchemaReset(); const db4 = nodeDb(new DatabaseSync(":memory:"));
await altSchema(db4); await db4.batch([["INSERT INTO meta (k, v) VALUES ('alt_owner_hist', ?)", [String(OWNER_HIST_V)]], ["INSERT INTO meta (k, v) VALUES ('alt_backfill', ?)", [String(BACKFILL_V)]]]); // owner history: own test below
const r18 = await altTick(db4, {}, T("2026-12-20", 0, 18), { fetchIt: async () => cpiJ });
ok(/cpi: 3 figures, 3 changed/.test(r18.mospi) && /wpi: .*iip: /.test(r18.mospi) && !/isp/.test(r18.mospi), "minute 18: first pass = 3 MoSPI jobs a run");
const r18b = await altTick(db4, {}, T("2026-12-20", 1, 18), { fetchIt: async () => ({ data: [] }) });
ok(/^isp: .*gdp: .*renew: /.test(r18b.mospi), "minute 18: second run = the other 3 jobs");
const r18c = await altTick(db4, {}, T("2026-12-20", 2, 18), { fetchIt: async () => ({ data: [] }) });
ok(/^iip: 0 figures/.test(r18c.mospi), "minute 18: then one job a run by the hour (IIP at 02 UTC)");
ok(["cpi", "wpi", "iip", "gdp", "renew"].every(k => +mospiUrls[k](2026).match(/limit=(\d+)/)[1] <= (k === "cpi" ? 100 : 200)), "MoSPI: limit ≤ 200 (the API refuses more; CPI ≤ 100)");

// Money supply, unemployment, current account
const realRss = (await import("node:fs")).readFileSync(new URL("../tools/altdata/out/raw/rbi-rss.xml", import.meta.url), "utf8");
const rr = rbiPoints(realRss), m3 = rr.points.find(p => p[0] === "m3"), m3a = rr.ago.find(p => p[0] === "m3");
ok(m3 && m3[1] === "2026-11-30" && Math.abs(m3[2] - 339.24024) < 1e-9 && m3a[1] === "2025-11-30" && Math.abs(m3a[2] - 291.36157) < 1e-9, "RBI: M3 money supply + the year before (real release)");
ok(pibKind("Periodic Labour Force Survey (PLFS) Monthly Bulletin [November 2026]")?.k === "plfs" && !pibKind("PLFS Quarterly Bulletin July-September 2026"), "PIB: monthly PLFS bulletin = unemployment");
ok(rbiKind("Developments in India’s Balance of Payments during the Second Quarter (July-September) of 2026-27")?.k === "bop" && !rbiKind("Auction of State Government Securities"), "RBI: balance of payments release");
const bopRss = `<rss><channel><item><title>Auction</title><link>a</link><description>x</description></item><item><title><![CDATA[Developments in India’s Balance of Payments during the Second Quarter (July-September) of 2026-27]]></title><link>https://rbi/bop</link><description><![CDATA[<p>${"India’s current account recorded a deficit of US$ 12.3 billion in Q2 2026-27 compared with US$ 20.8 billion a year ago. ".repeat(4)}</p>]]></description></item></channel></rss>`;
ok(rbiItems(bopRss).length === 2 && rbiItems(bopRss)[1].link === "https://rbi/bop" && /deficit of US\$ 12.3/.test(rbiItems(bopRss)[1].text), "RBI RSS items: title, link, text");
let askedB = 0;
const aiB = { messages: { create: async () => { askedB++; return { content: [{ type: "text", text: '{"month":"2026-09","values":{"current_account":[-12.3,-20.8]}}' }] }; } } };
const b1 = await altTick(db4, {}, T("2026-12-20", 4, 38), { fetchIt: async () => bopRss, client: aiB });
const b2 = await altTick(db4, {}, T("2026-12-20", 6, 38), { fetchIt: async () => bopRss, client: aiB });
const ca = await db4.all("SELECT period, value FROM alt WHERE series = 'current_account' ORDER BY period");
ok(/bop 2026-09: 2 changed/.test(b1.rbiAi) && !b2.rbiAi && askedB === 1 && ca.length === 2 && ca[1].value === -12.3, "minute 38: current account read once by the AI");

// PMI from our own headlines, core industries, one-off history
ok(pibKind("Index of Eight Core Industries (Base: 2022-23=100) for November, 2026")?.k === "core", "PIB: eight core industries release");
const nrow = (id, title, summary = "") => ({ id, published: "2026-12-01T05:00:00Z", json: JSON.stringify({ title, summary, published: "2026-12-01T05:00:00Z" }) });
const nl = newsPmiLines([nrow("a", "India's manufacturing PMI rises to 58.2 in November: HSBC"), nrow("b", "China's Caixin PMI slips to 49.8"),
  nrow("c", "Services activity strong", "The HSBC India Services PMI stood at 59.1 in November."), nrow("d", "Paytm shares jump 5%")]);
ok(nl.length === 2 && /58\.2/.test(nl[0]) && /59\.1/.test(nl[1]), "PMI headlines: India only, summaries count");
const nf = readNewsFigures('x {"pmi_mfg":{"2026-11":58.2,"2026-1":1},"pmi_services":{"2026-11":59.1,"2026-10":99}}');
ok(JSON.stringify(nf) === JSON.stringify([["pmi_mfg", "2026-11", 58.2], ["pmi_services", "2026-11", 59.1]]), "PMI answer: bad months and values dropped");
ok(readHist('{"2025-01": 4.6, "2025-02": 99, "bad": 1}', "core").length === 1 && readHist('{"2025-01": 57.7}', "pmi_mfg").length === 1, "history answer: ranges per series");
await db4.run("CREATE TABLE IF NOT EXISTS items (id TEXT PRIMARY KEY, published TEXT NOT NULL, json TEXT NOT NULL, text TEXT NOT NULL)");
await db4.batch([["INSERT INTO items VALUES (?, ?, ?, ?)", ["a", "2026-12-01T05:00:00Z", nrow("a", "India's manufacturing PMI rises to 58.2 in November: HSBC").json, "india's manufacturing pmi rises to 58.2"]]]);
let askedN = 0;
const aiN = { messages: { create: async body => { askedN++; return { content: [{ type: "text", text: body.tools ? '{"2025-01": 57.7, "2025-02": 56.3}' : '{"pmi_mfg":{"2026-11":58.2}}' }] }; } } };
const n58 = await altTick(db4, {}, T("2026-12-20", 6, 58), { client: aiN }); // 12:28 IST, hour 12 % 3 = 0
const n58b = await altTick(db4, {}, T("2026-12-20", 9, 58), { client: aiN }); // 15:28 IST: same headlines = no AI
ok(/1 headlines, 1 figures, 1 changed/.test(n58.news) && !n58b.news && askedN === 1, "minute 58: PMI read from headlines, only when they change");
const h1 = await altTick(db4, {}, T("2026-12-20", 7, 58), { client: aiN }); // 13:28 IST
ok(/pmi_mfg: 2 months found, 2 added/.test(h1.hist) && Object.keys(HIST_JOBS).length === 3, "minute 58: one-off history by web search, one series a run");

// The owner's hand-copied history: loaded once, fills gaps only, never replaces our own figures
altSchemaReset(); const db5 = nodeDb(new DatabaseSync(":memory:")); await altSchema(db5);
await savePoints(db5, [["cpi", "2025-06", 9.99]], T("2026-12-20", 1, 0));
const o1 = await altTick(db5, {}, T("2026-12-20", 9, 1), {});
const o2 = await altTick(db5, {}, T("2026-12-20", 9, 2), {});
const cpiJun = (await db5.all("SELECT value FROM alt WHERE series = 'cpi' AND period = '2025-06'"))[0]?.value;
const have = new Set((await db5.all("SELECT series, period FROM alt")).map(r => r.series + "|" + r.period));
const nAll = OWNER_HIST.filter(([a, b]) => have.has(a + "|" + b)).length;
const caO = (await db5.all("SELECT value FROM alt WHERE series = 'current_account' AND period = '2025-09'"))[0]?.value;
const okSeries = OWNER_HIST.every(([s, p]) => SERIES.some(x => x.id === s) && (SERIES.find(x => x.id === s).kind === "d" ? /^\d{4}-\d{2}-\d{2}$/ : /^\d{4}-\d{2}$/).test(p));
ok(o1.owner === `${OWNER_HIST.length - 1} of ${OWNER_HIST.length} filled` && !o2.owner && cpiJun === 9.99 && nAll === OWNER_HIST.length && caO === -18.8 && okSeries,
  "owner's history: loaded once, gaps only, known series, right period shapes");

const bf = Object.entries(BACKFILL), nBf = bf.reduce((s, [, a]) => s + a.length, 0);
ok(/^\d+ of \d+ filled$/.test(o1.backfill || "") && parseInt(o1.backfill.split(" of ")[1]) === nBf && bf.every(([s, a]) => { const x = SERIES.find(x => x.id === s);
  return x && x.kind === "d" && a.every(([p, v]) => /^\d{4}-\d{2}-\d{2}$/.test(p) && p <= "2026-12-19" && Number.isFinite(v)); }), "daily rows' history: loaded once, known daily series, dates before 20 Dec");
const vm = monthly((await db5.all("SELECT period, value FROM alt WHERE series = 'vehicles'")).map(r => [r.period, r.value]));
ok(vm.size >= 30 && vm.get("2025-10") > 100000 && vm.get("2025-10") < 200000, "vehicles: a month figure per month (per-day average)");

console.log(fails ? `\n${fails} FAILED` : "\nall ok");
process.exit(fails ? 1 : 0);
