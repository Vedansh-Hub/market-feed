// Put algorithm texts into the database (D1 table `algo`, worker/feedalgo.js): node tools/algo/send.mjs <label> rows.json
// rows.json = [{name, v, at, state: "live" | "old", text, note, info}]; never commit it: the repository is public. The texts are
// locked before they leave this machine, like a checkup report. The same name and v again = replaced. Up to about 45,000
// characters a time. It arrived when /reads/status → feedAlgo shows it (feed-…) or the Console does.
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { seal } from "../../worker/checkup.js";
const [label, file] = process.argv.slice(2), rows = label && file && JSON.parse(readFileSync(file, "utf8"));
if (!/^[\w-]{3,60}$/.test(label || "") || !Array.isArray(rows) || !rows.every(r => r.name && Number.isInteger(r.v) && Number.isInteger(r.at) && ["live", "old"].includes(r.state) && r.text)) { console.error("usage: send.mjs <label> rows.json, see the top of this file"); process.exit(1); }
const { key } = JSON.parse(execFileSync("curl", ["-sf", "https://api.mktflash.in/checkup/key"], { encoding: "utf8" }));
const sealed = await seal(key, label, rows);
if (sealed.length > 60000) { console.error("Too long for one go: split it."); process.exit(1); }
execFileSync("gh", ["api", "-X", "POST", "repos/vedansh-hub/market-feed/actions/workflows/checkup-save.yml/dispatches", "--input", "-"], { input: JSON.stringify({ ref: "main", inputs: { day: label, sealed, what: "algo" } }) });
console.log("Sent:", rows.map(r => `${r.name} ${r.v}`).join(", "));
