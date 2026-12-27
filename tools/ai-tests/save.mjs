// The last step of every workflow that uses the AI key: stores what the run cost in D1 (table ai_test) for Console → AI costs →
// Test Runs. Runs after a failed test too (it was paid for all the same) and never fails the workflow itself.
//   TEST=<name> NOTE=<input> AI_TEST_USE=<file of meter.mjs> node tools/ai-tests/save.mjs      (--earlier rows.json = older runs, from their logs)
import { existsSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { costOf, testTable } from "../../worker/aicost.js";
const { env } = process, K = ["i", "o", "cr", "cw5", "cw1", "ws"];

// The file's lines → one row per model and way of asking.
export function rowsOf(text, { run, test, note, at }) {
  const by = new Map(), day = new Date(at + 5.5 * 3600e3).toISOString().slice(0, 10);
  for (const l of text.split("\n")) {
    if (!l.trim()) continue; const x = JSON.parse(l); if (!x.model) continue;
    const k = x.model + "|" + x.batch, r = by.get(k) || { run, test, note, at, day, model: x.model, batch: x.batch, n: 0, i: 0, o: 0, cr: 0, cw5: 0, cw1: 0, ws: 0, usd: null, est: 0 };
    r.n++; for (const c of K) r[c] += x[c] || 0; by.set(k, r);
  }
  return [...by.values()];
}
const COLS = ["run", "test", "note", "at", "day", "model", "batch", "n", ...K, "usd", "est"];
export const insert = r => ({ sql: `INSERT OR REPLACE INTO ai_test (${COLS.join(", ")}) VALUES (${COLS.map(() => "?").join(", ")})`, params: COLS.map(c => r[c] ?? null) });

async function main() {
  const acc = env.CLOUDFLARE_ACCOUNT_ID, token = env.CLOUDFLARE_API_TOKEN, earlier = process.argv[2] === "--earlier" && process.argv[3];
  const rows = earlier ? JSON.parse(readFileSync(earlier, "utf8")) : existsSync(env.AI_TEST_USE || "") ? rowsOf(readFileSync(env.AI_TEST_USE, "utf8"), { run: `${env.GITHUB_RUN_ID}.${env.GITHUB_RUN_ATTEMPT || 1}`, test: (env.TEST || "?").slice(0, 80), note: (env.NOTE || "").slice(0, 80), at: Date.now() }) : [];
  if (!rows.length) return console.log("No AI answers in this run: nothing to store");
  console.log(`This run: ${rows.reduce((n, r) => n + r.n, 0)} AI answers, $${rows.reduce((n, r) => n + costOf(r), 0).toFixed(3)}`);
  if (!acc || !token) return console.log("No Cloudflare key: not stored");
  const cf = async (path, body) => {
    const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${acc}/d1/database${path}`, { headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, method: body ? "POST" : "GET", body: body && JSON.stringify(body) }), j = await r.json();
    if (!r.ok || j.success === false) throw new Error(`${r.status} ${(j.errors || []).map(e => e.message).join("; ")}`);
    return j.result;
  };
  const db = (await cf("?name=mktflash-archive")).find(d => d.name === "mktflash-archive");
  await cf(`/${db.uuid}/query`, { sql: testTable });
  for (const r of rows) await cf(`/${db.uuid}/query`, insert(r));
  console.log("Stored for Console → AI costs → Test Runs");
}
if (import.meta.url === pathToFileURL(process.argv[1] || "").href) await main().catch(e => console.log("Not stored: " + e.message));
