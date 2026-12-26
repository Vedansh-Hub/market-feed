// Put a checkup report into the Console: node tools/checkup/send.mjs 2027-01-02 good|look "One-line result" report.md
// Same day again = replaces that day's report. The text is locked before it leaves this machine (worker/checkup.js).
// Never commit report.md: the repository is public. Text rules: "## heading", "- point", **bold**, [words](https://…).
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { seal, okDay } from "../../worker/checkup.js";
const [day, state, title, file] = process.argv.slice(2);
if (!okDay(day) || !["good", "look"].includes(state) || !title || !file) { console.error("usage: send.mjs YYYY-MM-DD good|look \"title\" file.md"); process.exit(1); }
const { key } = JSON.parse(execFileSync("curl", ["-sf", "https://api.mktflash.in/checkup/key"], { encoding: "utf8" }));
const sealed = await seal(key, day, { state, title, text: readFileSync(file, "utf8").trim() });
if (sealed.length > 60000) { console.error("The report is too long to send."); process.exit(1); }
execFileSync("gh", ["api", "-X", "POST", "repos/vedansh-hub/market-feed/actions/workflows/checkup-save.yml/dispatches", "--input", "-"], { input: JSON.stringify({ ref: "main", inputs: { day, sealed } }) });
console.log("Sent. In about a minute https://api.mktflash.in/reads/status → checkups should say", day);
