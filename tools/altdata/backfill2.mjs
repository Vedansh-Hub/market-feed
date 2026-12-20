// Round 2 of the one-off history (20 Dec): Vahan with only the year parameters (empty ones = HTTP 400),
// a try at Vahan kinds, and CEA's monthly dashboard for past months (all-India energy = sum of states).
import { readFileSync, writeFileSync } from "node:fs";
const out = process.argv[2], pts = JSON.parse(readFileSync(`${out}/backfill.json`, "utf8")).filter(p => p[0] !== "vehicles"), log = [];
const UA = "Mozilla/5.0 (compatible; MKTFlashCheck/1.0)";
const say = (...a) => { const s = a.map(x => typeof x === "string" ? x : JSON.stringify(x)).join(" "); log.push(s); console.log(s.slice(0, 400)); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const get = async u => { const r = await fetch(u, { headers: { "User-Agent": UA, Accept: "*/*" }, signal: AbortSignal.timeout(60000) }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.text(); };
const dim = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const V = "https://analytics.parivahan.gov.in/analytics/publicdashboard/vahandashboard/vahanYearWiseRegistrationComparisonChart?";
try {
  const j = JSON.parse(await get(V + "fromYear=2024&toYear=2026"));
  for (const [y, arr] of Object.entries(j)) arr.forEach((v, i) => { const p = `${y}-${String(i + 1).padStart(2, "0")}`; if (p <= "2026-11" && v > 0) pts.push(["vehicles", `${p}-15`, Math.round(v / dim(+y, i + 1))]); });
  say("VAHAN total", j);
} catch (e) { say("VAHAN FAIL", e.message); }
for (const q of ["vehicleCategoryGroup=TWO%20WHEELER", "vehicleSubCategories=TWO%20WHEELER(NT)", "vehicleClasses=M-Cycle/Scooter", "vehicleType=TRANSPORT", "stateCode=DL"]) {
  await sleep(800); try { say("VAHAN try", q, (await get(V + "fromYear=2026&toYear=2026&" + q)).slice(0, 140)); } catch (e) { say("VAHAN try", q, e.message); }
}
for (const u of ["energy-supply-position?month=10-2025", "energy-supply-position?month=2025-10", "energy-supply-position/10-2025", "energy-supply-position?date=2025-10-01", "energy-supply-position?monthYear=10-2025", "power-sector-performance"]) {
  await sleep(800);
  try { const t = await get("https://cea.nic.in/api/dashboard/" + u); say("CEA", u, t.slice(0, 80), "| series1Data sum", (JSON.parse(t).series1Data || []).reduce((a, b) => a + +b, 0)); } catch (e) { say("CEA", u, e.message); }
}
const by = {}; for (const [s] of pts) by[s] = (by[s] || 0) + 1; say("POINTS", by);
writeFileSync(`${out}/backfill.json`, JSON.stringify(pts)); writeFileSync(`${out}/log2.md`, log.join("\n\n"));
