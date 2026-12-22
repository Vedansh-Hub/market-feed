// One-off: PIB's own list per date vs what /pib has stored. Slow on purpose (PIB blocks fast readers).
import { fetchPibDay } from "../worker/pib.js";
const wait = ms => new Promise(r => setTimeout(r, ms));
for (const day of ["2026-12-21", "2026-12-20", "2026-12-19", "2026-12-18", "2026-12-17", "2026-12-16", "2026-12-15"]) {
  try {
    const pib = (await fetchPibDay(day)).items;
    const ours = (await (await fetch(`https://api.mktflash.in/pib?d=${day}`, { headers: { Origin: "https://mktflash.in" } })).json()).items;
    const a = new Set(pib.map(i => i.id)), b = new Set(ours.map(i => i.id));
    console.log(`RESULT ${day}: PIB ${a.size}, ours ${b.size}`);
    for (const i of pib) if (!b.has(i.id)) console.log(`  MISSING ${i.id} | ${i.ministry} | ${i.title}`);
    for (const i of ours) if (!a.has(i.id)) console.log(`  EXTRA ${i.id} seen ${i.seen} | ${i.ministry} | ${i.title}`);
  } catch (e) { console.log(`RESULT ${day}: ${e.message}`); }
  await wait(12000);
}
