// Runs worker/altdata.js against the REAL sources (from GitHub's servers), as the Worker's timer would over a
// few simulated hours, then writes the /alt answer + status. Used to check the readers and to make sample data
// for the page. Usage: node tools/altdata/real-run.mjs <out dir> [fuel PDFs to read]
import { DatabaseSync } from "node:sqlite";
import { writeFileSync, mkdirSync } from "node:fs";
import { altTick, altAnswer, altStatus } from "../../worker/altdata.js";
import { apiClient } from "../../worker/rate.js";
const [out = "tools/altdata/out", nPdf = "4"] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const raw = new DatabaseSync(":memory:");
const db = {
  all: async (sql, ...p) => raw.prepare(sql).all(...p).map(r => ({ ...r })),
  run: async (sql, ...p) => { if (p.length) raw.prepare(sql).run(...p); else raw.exec(sql); },
  batch: async stmts => { raw.exec("BEGIN"); try { for (const [sql, p] of stmts) raw.prepare(sql).run(...p); raw.exec("COMMIT"); } catch (e) { raw.exec("ROLLBACK"); throw e; } },
};
const client = process.env.ANTHROPIC_API_KEY ? apiClient(process.env.ANTHROPIC_API_KEY) : null;
const logs = [];
const base = Math.floor(Date.now() / 36e5) * 36e5, at = (h, m) => new Date(base + h * 36e5 + m * 6e4);
const run = async (t, force) => { const l = await altTick(db, {}, t, { client, force }); logs.push(l); console.log(JSON.stringify(l)); };
await run(at(0, 13)); // power
await run(at(0, 23)); // vehicles
for (let h = 0; h < 18; h++) await run(at(h, 33)); // e-way bills + GST, one file per "hour"
for (let h = 0; h < +nPdf; h++) await run(at(h, 43)); // fuel PDFs (AI)
await run(at(9, 53), "pulse");
const ans = await altAnswer(db);
writeFileSync(`${out}/real-alt.json`, JSON.stringify(ans));
writeFileSync(`${out}/real-run.md`, "# Real run\n\n```\n" + logs.map(l => JSON.stringify(l)).join("\n") + "\n```\n\n## Status\n```\n" + JSON.stringify(await altStatus(db), null, 1) + "\n```\n\n## Latest points\n```\n" +
  ans.series.map(s => `${s.id}: ${s.points.length} pts, ${JSON.stringify(s.points.slice(0, 2))} … ${JSON.stringify(s.points.slice(-3))}`).join("\n") + "\n```\n\n## Pulse\n```\n" + JSON.stringify(ans.pulse, null, 1) + "\n```\n");
