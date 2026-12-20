// One-off history for the DAILY Signals rows (20 Dec, owner: "lot of empty blocks"). Run on GitHub
// (workflow "Alt-data probe"); writes <out>/backfill.json = [[series, period, value]] + <out>/log.md.
// Sources (all public, read slowly with our honest UA): IEX day-ahead daily range, Vahan month-by-month
// comparison chart, NSDL monthly FPI equity, CEA merit-india day by day (same reader as the Worker).
import { writeFileSync, mkdirSync } from "node:fs";
import { powerPoints } from "../../worker/altdata.js";
const out = process.argv[2]; mkdirSync(out, { recursive: true });
const UA = "Mozilla/5.0 (compatible; MKTFlashCheck/1.0)", pts = [], log = [];
const say = (...a) => { const s = a.map(x => typeof x === "string" ? x : JSON.stringify(x)).join(" "); log.push(s); console.log(s.slice(0, 400)); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const get = async (u, opt = {}) => { const r = await fetch(u, { ...opt, headers: { "User-Agent": UA, Accept: "*/*", ...(opt.headers || {}) }, signal: AbortSignal.timeout(60000) }); if (!r.ok) throw new Error(`HTTP ${r.status} ${u.slice(0, 90)}`); return r.text(); };
const dim = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const LAST = "2026-11"; // whole months only; December is being collected day by day

// 1 IEX: one request, every day of the last two years
try {
  const h = await get("https://www.iexindia.com/market-data/day-ahead-market/market-snapshot?interval=DAILY&dp=SELECT_RANGE&fromDate=01-12-2024&toDate=19-12-2026");
  const re = /\\"date\\":\\"(\d\d)-(\d\d)-(\d{4})\\",\\"purchase_bid\\":\\"[^\\]*\\",\\"sell_bid\\":\\"[^\\]*\\",\\"mcv\\":\\"([\d.]+)\\",\\"final_scheduled_volume\\":\\"[\d.]+\\",\\"mcp\\":\\"([\d.]+)\\"/g;
  let n = 0; for (const m of h.matchAll(re)) { const d = `${m[3]}-${m[2]}-${m[1]}`; pts.push(["iex_price", d, +m[5] / 1000], ["iex_volume", d, +m[4] / 1000]); n++; }
  say("IEX days", n);
  // check: does the daily "mcp" equal the plain average of the 96 blocks (what the Worker stores)?
  const t = await get("https://www.iexindia.com/market-data/day-ahead-market/market-snapshot?interval=ONE_FOURTH_HOUR&dp=SELECT_RANGE&fromDate=18-12-2026&toDate=18-12-2026");
  const blocks = [...t.matchAll(/\\"period\\":\\"\d\d:\d\d ?- ?\d\d:\d\d\\",\\"purchase_bid\\":\\"[^\\]*\\",\\"sell_bid\\":\\"[^\\]*\\",\\"mcv\\":\\"([\d.]+)\\",\\"final_scheduled_volume\\":\\"[\d.]+\\",\\"mcp\\":\\"([\d.]+)\\"/g)];
  const avg = blocks.reduce((s, m) => s + +m[2], 0) / blocks.length / 1000, vol = blocks.reduce((s, m) => s + +m[1], 0) * 0.25 / 1000;
  say("IEX check 18 Dec: blocks", blocks.length, "plain avg", avg.toFixed(3), "vol", vol.toFixed(1), "daily", JSON.stringify(pts.filter(p => p[1] === "2026-12-18")));
} catch (e) { say("IEX FAIL", e.message); }

// 2 Vahan: registrations per calendar month, 2024-2026 (all India); stored as the month's daily average on the 15th
const V = "https://analytics.parivahan.gov.in/analytics/publicdashboard/vahandashboard/vahanYearWiseRegistrationComparisonChart?";
const vq = extra => V + new URLSearchParams({ fromYear: 2024, toYear: 2026, stateCode: "", rtoCode: "0", vehicleClasses: "", vehicleSubCategories: "", timePeriod: "", vehicleCategoryGroup: "", vehicleType: "", ...extra });
const monthPts = (id, j) => { for (const [y, arr] of Object.entries(j)) arr.forEach((v, i) => { const p = `${y}-${String(i + 1).padStart(2, "0")}`; if (p <= LAST && v > 0) pts.push([id, `${p}-15`, v / dim(+y, i + 1)]); }); };
try { const j = JSON.parse(await get(vq({}))); monthPts("vehicles", j); say("VAHAN total", j); } catch (e) { say("VAHAN FAIL", e.message); }
// which parameter splits by kind? try a few, print the first months
for (const [k, v] of [["vehicleSubCategories", "TWO WHEELER(NT)"], ["vehicleClasses", "TWO WHEELER(NT)"], ["vehicleCategoryGroup", "TWO WHEELER"], ["vehicleCategoryGroup", "2W"], ["vehicleType", "TRANSPORT"], ["vehicleSubCategories", "LIGHT MOTOR VEHICLE"]]) {
  await sleep(800);
  try { const t = await get(vq({ [k]: v })); say("VAHAN try", k, v, t.slice(0, 160)); } catch (e) { say("VAHAN try", k, v, "FAIL", e.message); }
}

// 3 NSDL: monthly FPI net investment, equity (₹ crore), per calendar year (the year list is a postback)
try {
  const U = "https://www.fpi.nsdl.co.in/web/Reports/Yearwise.aspx?RptType=6";
  const readYear = (h, y) => {
    const txt = h.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ");
    const at = txt.indexOf(`Calendar Year - ${y}`); if (at < 0) return 0;
    const seg = txt.slice(at, at + 4000); let n = 0;
    ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"].forEach((mo, i) => {
      const m = seg.match(new RegExp(`${mo}( \\*\\*)? (-?\\d+)`)); const p = `${y}-${String(i + 1).padStart(2, "0")}`;
      if (m && !m[1] && p <= LAST) { pts.push(["fii", `${p}-15`, +m[2]]); n++; }
    });
    return n;
  };
  const h0 = await get(U); say("NSDL 2026 months", readYear(h0, 2026));
  const field = n => (h0.match(new RegExp(`name="${n}"[^>]*value="([^"]*)"`)) || h0.match(new RegExp(`id="${n}" value="([^"]*)"`)) || [])[1] || "";
  const opts = [...h0.matchAll(/<option[^>]*value="(\d{4})"/g)].map(m => m[1]); say("NSDL years offered", opts.slice(0, 8));
  for (const y of ["2025", "2024"]) {
    await sleep(1500);
    const body = new URLSearchParams({ __EVENTTARGET: "ddl", __EVENTARGUMENT: "", __LASTFOCUS: "", __VIEWSTATE: field("__VIEWSTATE"), __VIEWSTATEGENERATOR: field("__VIEWSTATEGENERATOR"), __EVENTVALIDATION: field("__EVENTVALIDATION"), ddl: y });
    const h = await get(U, { method: "POST", body, headers: { "Content-Type": "application/x-www-form-urlencoded" } });
    say("NSDL", y, "months", readYear(h, y));
  }
} catch (e) { say("NSDL FAIL", e.message); }

// 4 CEA: day by day backwards from 17 Dec until three empty days in a row (max 400 days)
let empty = 0, days = 0;
for (let i = 3; i < 403 && empty < 3; i++) {
  const day = new Date(Date.UTC(2026, 11, 20 - i)).toISOString().slice(0, 10);
  try {
    const d = JSON.parse(await get(`https://cea.nic.in/api/merit-india/demand-met?date=${day}`)); await sleep(500);
    const g = d.length ? JSON.parse(await get(`https://cea.nic.in/api/merit-india/generation?date=${day}`)) : [];
    const p = powerPoints(day, d, g); if (!p.length) { empty++; say("CEA empty", day, d.length); } else { empty = 0; days++; pts.push(...p); }
  } catch (e) { empty++; say("CEA FAIL", day, e.message); }
  await sleep(700);
}
say("CEA days", days);
for (const a of ["/api/dashboard/peak-demand", "/api/dashboard/energy-supply-position"]) { try { say("CEA", a, (await get("https://cea.nic.in" + a)).slice(0, 600)); } catch (e) { say("CEA", a, e.message); } }

const by = {}; for (const [s] of pts) by[s] = (by[s] || 0) + 1; say("POINTS", by);
writeFileSync(`${out}/backfill.json`, JSON.stringify(pts.map(([s, p, v]) => [s, p, Math.round(v * 1000) / 1000])));
writeFileSync(`${out}/log.md`, log.join("\n\n"));
