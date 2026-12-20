// Alt-data page (worker/altdata.js): Excel reader, e-way bill / GST / fuel / power / vehicle numbers, the timer's
// schedule and the /alt answer. Runs on node:sqlite with made-up files; no network.
import { DatabaseSync } from "node:sqlite";
import { readXlsx, ewbPoints, gstPoints, readFuel, fuelLinks, powerPoints, vahanYtd, vehicleDays, readPulse, latest,
  monthly, altTick, altAnswer, altStatus, altSchemaReset, savePoints, ewbUrl, gstUrl } from "../worker/altdata.js";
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
ok(snaps.length === 2 && veh.length === 1 && veh[0].period === "2026-12-20" && veh[0].value === snaps[1].value - snaps[0].value, "vehicles: one day from two first snapshots");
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
ok(ans.series.length === 11 && ans.series.find(s => s.id === "ewb").points.length === 2 && !ans.series.some(s => s.id === "vehicles_snap"), "/alt answer: 11 series, snapshots hidden");

// 8. Fuel + pulse with a stand-in AI.
const ai = { messages: { create: async body => ({ content: [{ type: "text", text: body.system.includes("PPAC")
  ? '{"month":"2026-11","rows":{"petrol":[3858.7,3517.2],"diesel":[8281.4,8556],"atf":[770.5,788],"lpg":[2467.2,2843]}}'
  : '{"verdict":"Steady","line":"Mixed but steady.","notes":{"petrol":"Petrol up."}}' }] }) } };
const pages = { "products-wise": '<a href="/f/PPAC_FLASH_REPORT_Nov26.pdf">n</a>', reports: '<a href="download.php?file=rep_studies/1_ICR_Oct26.pdf">o</a>' };
const fake2 = async (url, as) => as === "bytes" ? new Uint8Array([37, 80, 68, 70]) : pages[url.split("/").pop()];
const fl = await altTick(db, {}, T("2026-12-20", 5, 43), { fetchIt: fake2, client: ai });
ok(/2026-11: 8 changed \(PPAC_FLASH_REPORT_Nov26.pdf\)/.test(fl.fuel), "fuel: newest report read first, 8 figures");
const fl2 = await altTick(db, {}, T("2026-12-20", 6, 43), { fetchIt: fake2, client: ai });
ok(/ICR_Oct26/.test(fl2.fuel), "fuel: then the next report");
const fl3 = await altTick(db, {}, T("2026-12-20", 7, 43), { fetchIt: fake2, client: ai });
ok(!fl3.fuel, "fuel: nothing left to read");
const p1 = await altTick(db, {}, T("2026-12-20", 1, 53), { client: ai });
ok(!p1.pulse, "pulse: not before 8 AM IST");
const p2 = await altTick(db, {}, T("2026-12-20", 3, 53), { client: ai });
const p3 = await altTick(db, {}, T("2026-12-20", 4, 53), { client: ai });
ok(p2.pulse === "Steady" && !p3.pulse, "pulse: once a day");
ok((await altAnswer(db)).pulse.notes.petrol === "Petrol up.", "/alt answer carries the pulse");

console.log(fails ? `\n${fails} FAILED` : "\nall ok");
process.exit(fails ? 1 : 0);
