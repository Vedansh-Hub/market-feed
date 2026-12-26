// US FED on the wrong stories (26 Dec, owner): the AI tagged US FDA and Trump stories "US FED". The first pass (Haiku,
// SCREEN_SYSTEM) tags the same headlines with the wording before and after, twice each. Report only, ~$0.30.
// Workflow "Important AI check", models = "fed-test".
import { apiClient, screenOne, SCREEN_SYSTEM } from "../worker/rate.js";
import { TAGS } from "../worker/tags.js";
const now = TAGS.find(t => t[0] === "US FED"), line = t => `- ${t[0]}: ${t[2]}; NOT: ${t[3]}`;
const was = ["US FED", "pol", "US Federal Reserve, FOMC, Fed chair Powell, US rate expectations", "people named Powell outside the Fed"];
if (!SCREEN_SYSTEM.includes(line(now))) throw new Error("US FED line not found in the instructions");
const OLD = SCREEN_SYSTEM.replace(line(now), line(was));
const NO = ["Unannounced inspections of Indian pharma plants by US FDA hit 87%", "World@2026: A year of global turbulence as Trump tests the limits of power",
  "Elon Musk's brain chip could restore sight to blind people; first human implant awaits FDA approval", "Peychecks in Bengaluru, pink slips in Nashville: Donald Trump takes aim at India's GCC boom",
  "US Congress passes bill to tighten AI chip exports to China; Europe raises objections, senator warns Nvidia over national security",
  "USFDA issues Form 483 with four observations to Lupin's Goa plant", "Trump threatens 25% tariff on Indian steel", "White House says shutdown talks have stalled", "Sun Pharma gets USFDA nod for generic cancer drug"];
const O = { headers: { Origin: "https://mktflash.in" } }, got = new Map();
for (const q of ["fed rate", "us fed", "powell", "us inflation"]) for (const i of (await (await fetch("https://api.mktflash.in/archive?q=" + encodeURIComponent(q), O)).json()).items || [])
  if (/\bfed\b|powell|fomc|us inflation/i.test(i.title)) got.set(i.title.trim(), "YES");
const yes = [...got].slice(0, 40), rest = (await (await fetch("https://api.mktflash.in/archive", O)).json()).items.filter(i => !/fed|powell|fomc|inflation|yield|fda|trump/i.test(i.title)).slice(0, 40).map(i => [i.title.trim(), "OTHER"]);
const set = [...NO.map(t => [t, "NO"]), ...yes, ...rest], client = apiClient(process.env.ANTHROPIC_API_KEY);
const jobs = set.flatMap(([title, want]) => [["old", OLD], ["new", SCREEN_SYSTEM]].flatMap(([v, sys]) => [0, 1].map(() => ({ title, want, v, sys }))));
let k = 0; const usage = {};
await Promise.all(Array.from({ length: 10 }, async () => { while (k < jobs.length) { const j = jobs[k++]; try { const r = await screenOne(client, j.title, "", undefined, j.sys); j.r = r; for (const u in r?.usage || {}) if (typeof r.usage[u] === "number") usage[u] = (usage[u] || 0) + r.usage[u]; } catch (e) { j.e = e.message; } } }));
for (const want of ["NO", "YES", "OTHER"]) for (const v of ["old", "new"]) { const a = jobs.filter(j => j.want === want && j.v === v && j.r); console.log(`${want} ${v}: US FED on ${a.filter(j => j.r.t.includes("US FED")).length} of ${a.length}, avg tags ${(a.reduce((s, j) => s + j.r.t.length, 0) / a.length).toFixed(2)}, routine ${a.filter(j => j.r.screen === "routine").length}`); }
for (const [t, want] of set) { const f = v => jobs.filter(j => j.title === t && j.v === v).map(j => j.r?.t.includes("US FED") ? 1 : 0).join(""); if (want === "NO" || f("old") !== f("new")) console.log(want, f("old"), "->", f("new"), t.slice(0, 120)); }
console.log("failed", jobs.filter(j => !j.r).length, JSON.stringify(usage));
