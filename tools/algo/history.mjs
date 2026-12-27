// Send something to the version history in the Console (worker/algos.js), locked on this machine: the repository and its logs are public.
//   node tools/algo/history.mjs file.json      file = {"notes": [{"name": "radar.read", "v": 3, "note": "Why it changed.", "test": "What the test showed."}]}
//   or {"rows": [{name, v, at, state, text, note, info}]} = versions from before the history existed; {"ready": true} = they are all in.
// After EVERY change of an AI's instruction: a new version appears by itself within a minute of the deploy, then send its note
// (plain words, no source text). https://api.mktflash.in/reads/status → algos names the versions that still have no reason.
// Never commit the file.
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { seal } from "../../worker/checkup.js";
const LOCK = "algo"; // the same word as in worker/algos.js
const d = JSON.parse(readFileSync(process.argv[2], "utf8")), MAX = 58000;
const { key } = JSON.parse(execFileSync("curl", ["-sf", "https://api.mktflash.in/checkup/key"], { encoding: "utf8" }));
const parts = []; let l = [];
for (const r of d.rows || []) { if (l.length && Buffer.byteLength(JSON.stringify([...l, r])) > MAX * .7) { parts.push({ rows: l }); l = []; } l.push(r); }
parts.push({ rows: l, notes: d.notes || [], ready: !!d.ready });
for (const [i, p] of parts.entries()) {
  const sealed = await seal(key, LOCK, p); if (sealed.length > 60000) throw new Error("one version is too long to send");
  execFileSync("gh", ["api", "-X", "POST", "repos/vedansh-hub/market-feed/actions/workflows/checkup-save.yml/dispatches", "--input", "-"], { input: JSON.stringify({ ref: "main", inputs: { day: LOCK, sealed } }) });
  console.log(`sent ${i + 1} of ${parts.length}`);
}
