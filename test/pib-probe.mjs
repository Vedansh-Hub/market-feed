// One-off probe (PIB thread, 19 Dec): the Worker's own PIB reader (worker/pib.js), slowly:
// today's page, then ONE past day a minute later. Runs on GitHub Actions (this machine can't reach PIB).
import { fetchPibToday, fetchPibDay } from "../worker/pib.js";
const show = (what, p) => { console.log(`${what}: page date ${p.day}, ${p.items.length} releases (page says ${p.shown})`); for (const it of p.items.slice(0, 8)) console.log(`  ${it.id} | ${it.ministry} | ${it.title}`); };
try { show("today", await fetchPibToday()); } catch (e) { console.log("today failed:", e.message); process.exit(0); }
await new Promise(r => setTimeout(r, 60e3));
try { show("past day 2026-11-20", await fetchPibDay("2026-11-20")); } catch (e) { console.log("past day failed:", e.message); }
