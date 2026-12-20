// Round 3 (20 Dec): Vahan month by month PER KIND (vehicleSubCategories works), summed the same way as the
// Worker's daily kinds (VAHAN_KINDS): two-wheelers, cars (LMV), three-wheelers, goods vehicles.
import { readFileSync, writeFileSync } from "node:fs";
const out = process.argv[2], pts = JSON.parse(readFileSync(`${out}/backfill.json`, "utf8")).filter(p => !/^veh_/.test(p[0])), log = [];
const UA = "Mozilla/5.0 (compatible; MKTFlashCheck/1.0)";
const say = (...a) => { const s = a.map(x => typeof x === "string" ? x : JSON.stringify(x)).join(" "); log.push(s); console.log(s.slice(0, 300)); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const dim = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const KINDS = { veh_2w: /^TWO WHEELER/, veh_car: /^LIGHT MOTOR VEHICLE$/, veh_3w: /^THREE WHEELER/, veh_goods: /GOODS VEHICLE$/ };
const SUBS = ["TWO WHEELER(T)", "TWO WHEELER(NT)", "TWO WHEELER (Invalid Carriage)", "LIGHT MOTOR VEHICLE", "THREE WHEELER(NT)", "THREE WHEELER(T)",
  "THREE WHEELER (Invalid Carriage)", "LIGHT GOODS VEHICLE", "MEDIUM GOODS VEHICLE", "HEAVY GOODS VEHICLE"];
const sum = {};
for (const sub of SUBS) {
  await sleep(900);
  try {
    const r = await fetch("https://analytics.parivahan.gov.in/analytics/publicdashboard/vahandashboard/vahanYearWiseRegistrationComparisonChart?fromYear=2024&toYear=2026&vehicleSubCategories=" + encodeURIComponent(sub), { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(60000) });
    const j = await r.json(); say(sub, j["2025"]?.slice(0, 3));
    const kind = Object.keys(KINDS).find(k => KINDS[k].test(sub));
    for (const [y, arr] of Object.entries(j)) arr.forEach((v, i) => { const p = `${y}-${String(i + 1).padStart(2, "0")}`; if (p <= "2026-11") (sum[kind] ||= {})[p] = (sum[kind][p] || 0) + v; });
  } catch (e) { say(sub, "FAIL", e.message); }
}
for (const [k, m] of Object.entries(sum)) for (const [p, v] of Object.entries(m)) if (v > 0) pts.push([k, `${p}-15`, Math.round(v / dim(+p.slice(0, 4), +p.slice(5)))]);
const by = {}; for (const [s] of pts) by[s] = (by[s] || 0) + 1; say("POINTS", by);
writeFileSync(`${out}/backfill.json`, JSON.stringify(pts)); writeFileSync(`${out}/log3.md`, log.join("\n\n"));
