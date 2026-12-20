// Prints the header rows + key rows of the real GST / e-way bill files (checks column meanings).
import { readXlsx, ewbUrl, gstUrl } from "../../worker/altdata.js";
import { writeFileSync } from "node:fs";
const out = [];
const get = async u => new Uint8Array(await (await fetch(u, { headers: { "User-Agent": "Mozilla/5.0 (compatible; MKTFlashCheck/1.0)" } })).arrayBuffer());
for (const [u, kind] of [[gstUrl(2020), "gst"], [gstUrl(2025), "gst"], [gstUrl(2026), "gst"], [ewbUrl(2025), "ewb"]]) {
  const s = await readXlsx(await get(u));
  out.push(`\n## ${u}\nsheets: ${Object.keys(s).join(" | ")}`);
  for (const [name, rows] of Object.entries(s)) {
    out.push(`### ${name} (${rows.length} rows)`);
    rows.slice(0, 8).forEach((r, i) => out.push(`${i}: ${JSON.stringify(r).slice(0, 700)}`));
    rows.forEach((r, i) => { if (r && r.some(c => /gross|total|grand|all india/i.test(String(c ?? "")))) out.push(`${i}*: ${JSON.stringify(r).slice(0, 900)}`); });
  }
}
writeFileSync(process.argv[2], out.join("\n"));
