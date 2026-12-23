// Radar's "Add stocks" list: every company with ordinary shares on NSE or BSE, SME companies included, from the exchanges' own
// lists. Run by the "Stock list" workflow (this container can't reach the exchanges) → docs/stocks.json:
//   {day, list: [[id, name, NSE symbol, BSE symbol, BSE number, where, other words]]}, the biggest company first.
// id = issuer code, the first 7 characters of the ISIN. The rest of an ISIN changes when a share is split; the issuer code doesn't.
// If a download fails or the list suddenly shrinks, nothing is written: the last good list stays.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { pathToFileURL } from "node:url";

const OUT = new URL("../../docs/stocks.json", import.meta.url), FIXES = new URL("fixes.json", import.meta.url);
const UA = "Mozilla/5.0 (compatible; MKTFlashCheck/1.0)";
const NSE = "https://nsearchives.nseindia.com/content/equities/EQUITY_L.csv", SME = "https://nsearchives.nseindia.com/emerge/corporates/content/SME_EQUITY_L.csv";
const BSE = "https://api.bseindia.com/BseIndiaAPI/api/ListofScripData/w?Group=&Scripcode=&industry=&segment=Equity&status=Active";

export const issuer = isin => /^INE[A-Z0-9]{4}01[A-Z0-9]{3}$/.test(isin) ? isin.slice(0, 7) : ""; // ordinary shares only: no funds, rights or bonds
const cells = l => [...l.matchAll(/("([^"]|"")*"|[^,]*)(,|$)/g)].map(m => m[1].replace(/^"|"$/g, "").replace(/""/g, '"').trim());
export function readCsv(text) { // → rows as {column: value}, column names in one spelling
  const [h, ...rows] = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter(l => l.trim()), k = cells(h).map(x => x.replace(/[ _]+/g, "_").toUpperCase());
  return rows.map(l => Object.fromEntries(cells(l).map((v, i) => [k[i], v])));
}
const KEEP = /^(of|and|the|for|in)$/i, tidy = n => n.replace(/[A-Z][A-Z']{3,}/g, w => w[0] + w.slice(1).toLowerCase());
const caps = n => { const w = n.match(/[A-Za-z]{4,}/g) || []; return n === n.toUpperCase() || w.length > 1 && w.every(x => x === x.toUpperCase()); }; // "HINDUSTHAN INSULATORS and INDUSTRIES" too
export const shown = n => { // "ABB INDIA LIMITED" → "ABB India"
  let s = String(n || "").replace(/\s+/g, " ").trim().replace(/[\s,.-]*\(?\b(limited|ltd)\b\.?\)?[\s.]*$/i, "").replace(/-\$$/, "").trim();
  if (caps(String(n))) s = tidy(s).split(" ").map((w, i) => i && KEEP.test(w) ? w.toLowerCase() : w).join(" ");
  return s;
};
export function merge(nse, sme, bse, fixes = {}) {
  const by = new Map(), at = id => by.get(id) || by.set(id, { id, names: [], nse: "", bse: "", no: "", on: new Set(), cap: 0 }).get(id);
  for (const [rows, on] of [[nse, "NSE"], [sme, "NSE SME"]]) for (const r of rows) {
    const id = issuer(r.ISIN_NUMBER); if (!id || !r.SYMBOL) continue;
    const c = at(id); c.nse ||= r.SYMBOL; c.names.push(r.NAME_OF_COMPANY); c.on.add(on);
  }
  for (const r of bse) {
    const id = issuer(String(r.ISIN_NUMBER || "").trim()); if (!id) continue;
    const c = at(id); c.bse ||= String(r.scrip_id || "").trim(); c.no ||= String(r.SCRIP_CD || ""); c.names.push(r.Issuer_Name, r.Scrip_Name);
    c.on.add(/^M/.test(String(r.GROUP || "").trim()) ? "BSE SME" : "BSE"); c.cap = Math.max(c.cap, +r.Mktcap || 0);
  }
  return [...by.values()].filter(c => !fixes[c.id]?.hide).map(c => {
    const names = c.names.filter(Boolean), f = fixes[c.id] || {};
    return { cap: c.cap, row: [c.id, f.name || shown(names.find(n => !caps(n)) || names[0]), c.nse, c.bse === c.nse ? "" : c.bse, c.no, [...c.on].sort().reverse().join(", "), ...(f.also ? [f.also] : [])] };
  }).filter(c => c.row[1]).sort((a, b) => b.cap - a.cap || a.row[1].localeCompare(b.row[1])).map(c => c.row);
}
export function refuse(list, before) { // why this list can't be trusted, or ""
  if (list.length < 4000) return `only ${list.length} companies`;
  if (before && list.length < before * 0.95) return `${list.length} companies, was ${before}`;
  for (const w of ["NSE", "NSE SME", "BSE", "BSE SME"]) if (list.filter(r => r[5].split(", ").includes(w)).length < 200) return `hardly any company from ${w}`;
  return "";
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  const get = async (u, h) => { for (let i = 0; ; i++) try { const r = await fetch(u, { headers: { "user-agent": UA, ...h }, signal: AbortSignal.timeout(30e3) }); if (!r.ok) throw new Error(`${r.status} from ${new URL(u).host}`); return await r.text(); } catch (e) { if (i === 2) throw e; await new Promise(d => setTimeout(d, 5000)); } };
  const [a, b, c] = await Promise.all([get(NSE), get(SME), get(BSE, { referer: "https://www.bseindia.com/" })]);
  const list = merge(readCsv(a), readCsv(b), JSON.parse(c), JSON.parse(readFileSync(FIXES, "utf8")).fix);
  const old = existsSync(OUT) ? JSON.parse(readFileSync(OUT, "utf8")).list : [], bad = refuse(list, old.length);
  if (bad) { console.error("Not used: " + bad); process.exit(1); }
  const was = new Set(old.map(r => r[0])), now = new Set(list.map(r => r[0]));
  console.log(`${list.length} companies; new: ${old.length ? list.filter(r => !was.has(r[0])).map(r => r[1]).join(", ") || "none" : "all"}; gone: ${old.filter(r => !now.has(r[0])).map(r => r[1]).join(", ") || "none"}`);
  if (JSON.stringify(old) === JSON.stringify(list)) console.log("Nothing changed");
  else writeFileSync(OUT, `{"day":"${new Date().toISOString().slice(0, 10)}","list":[\n${list.map(r => JSON.stringify(r)).join(",\n")}\n]}\n`);
}
