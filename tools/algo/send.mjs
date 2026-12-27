// Put algorithm texts into the database (D1 table `algo`, worker/feedalgo.js + worker/algos.js): node tools/algo/send.mjs <label> file.json
//   [{name, v, at, state: "live" | "old", text, note, info}] = versions. The same name and v again = replaced.
//   {"notes": [{"name": "radar.read", "v": 7, "note": "Why it changed.", "test": "What the test showed."}]} = the reason and test of a
//     version that is already there. SEND THIS AFTER EVERY CHANGE of an AI's instruction: the version itself is saved about two
//     minutes after the deploy; https://api.mktflash.in/reads/status → algos names the ones without a reason.
// Never commit the file: the repository is public. The texts are locked before they leave this machine, like a checkup report.
// Up to about 45,000 characters a time, each with its own label. It arrived when /reads/status → feedAlgo / algos or the Console shows it.
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { seal } from "../../worker/checkup.js";
const [label, file] = process.argv.slice(2), d = label && file && JSON.parse(readFileSync(file, "utf8")), rows = Array.isArray(d) ? d : [], notes = d?.notes || [];
if (!/^[\w-]{3,60}$/.test(label || "") || !(rows.length || notes.length || d.ready) || !rows.every(r => r.name && Number.isInteger(r.v) && Number.isInteger(r.at) && ["live", "old"].includes(r.state) && r.text) || !notes.every(n => n.name && Number.isInteger(n.v) && n.note)) { console.error("usage: send.mjs <label> file.json, see the top of this file"); process.exit(1); }
const { key } = JSON.parse(execFileSync("curl", ["-sf", "https://api.mktflash.in/checkup/key"], { encoding: "utf8" }));
const sealed = await seal(key, label, d);
if (sealed.length > 60000) { console.error("Too long for one go: split it."); process.exit(1); }
execFileSync("gh", ["api", "-X", "POST", "repos/vedansh-hub/market-feed/actions/workflows/checkup-save.yml/dispatches", "--input", "-"], { input: JSON.stringify({ ref: "main", inputs: { day: label, sealed, what: "algo" } }) });
console.log("Sent:", [...rows, ...notes].map(r => `${r.name} ${r.v}`).join(", ") || "ready");
