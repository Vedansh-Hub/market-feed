// Policy share cards (owner, 22 Dec): a short plain-English "Highlights" text + topic tags for every policy, written
// once by Claude Opus (owner, 22 Dec: a one-time job, so the best model) from the tracker's own words → docs/policy-highlights.json (read by docs/policy.html).
// Runs in the "Policy highlights" workflow (it holds the API key) whenever a policy/*.md file or this script is pushed.
// Texts are kept by a fingerprint of the row, so a new month only pays for rows that are new or whose wording changed.
//   node policy/highlights.mjs           → writes what is missing
//   (delete docs/policy-highlights.json before pushing a changed prompt = everything is written again, ~$2-3)
//   node policy/highlights.mjs --check   → no AI: every kept text passes the fact check, prints how many are missing
import { readFileSync, writeFileSync } from "node:fs";
import { build, plain } from "./build.mjs";
import { apiClient } from "../worker/rate.js";
import { TAGS, cleanTags } from "../worker/tags.js";

const OUT = new URL("../docs/policy-highlights.json", import.meta.url);
const MODEL = process.env.POLICY_MODEL || "claude-opus-5-5";
const SKIP = new Set(["0", "8", "9"]); // how-to, sources and framework tables have no Share button

// SAME FUNCTION as hlKey in docs/policy.html: change both together (cyrb53, public domain).
export function hlKey(parts) {
  const s = JSON.stringify(parts); let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}
export const entryKey = (c, p) => hlKey(["e", p || "", ...c]);
export const updateKey = r => hlKey(["u", r.p || "", r.name, ...r.fields.flatMap(f => [f.f, f.was, f.now])]);

const SYSTEM = `You write the "Highlights" text on a share picture for MKT FLASH, a news site read by Indian stock market investors. Each picture shows one entry of a tracker of Indian government policies. You get the entry in shorthand; you rewrite it as 2 to 3 plain, complete sentences (35 to 65 words) that someone who has never heard of the policy understands.

Rules:
- Use ONLY facts in the entry. Never add background, dates, figures, reasons or effects from your own knowledge. If the entry is thin, write ONE or two short sentences and stop. Never say what is missing or not given ("no figures are given", "no further details"), unless the entry itself makes a point of it (guidelines not yet issued, no floor price set).
- Say first what the policy does or what changed, then the most important figures and dates, then what it means for demand, spending or trade if the entry says so. Leave minor details out.
- Copy every figure exactly as the entry prints it, with its unit: do not convert, round, add up or work out percentages. A bare number in "Outlay" is in ₹ crore: write "₹11,000 crore" (a total such as 8,69,000 next to ₹ crore figures is in ₹ crore too). "BE" = one year's budget estimate. Keep FY27, FY2035-36 as printed. Write dates in full ("20 November 2026").
- Keep the entry's certainty: proposed, approved, pending, likely, reported and targeted things stay that way. The entry was compiled on the date given: never say "now", "today" or "recently", call later dates "due" or "from", and never count time from that date ("in 26 days", "within the week", "eleven months after"): give the date itself.
- Spell out shorthand (RfS = tender, discom = power distribution company). MTPA is "million tonnes a year" for coal, steel, ports and LNG, but for rare earth magnets, hydrogen and other small volumes (figures in the hundreds or thousands) it is just "tonnes a year". Name the policy in words a newcomer understands, not by initials alone. If you are not certain what an abbreviation stands for, leave it as it is.
- Never name a company, listed or not, state-owned or private (write "four bidders", "a state-owned miner"). Ministries, regulators and government bodies are fine. No advice, no opinion, no hype.
- No bold, no lists, no arrows, no semicolons, no dashes between clauses. The reader sees only your text: never mention the entry, the tracker, its wording, last month's version or its rating system, and never write "is described as", "is listed as" or "is rated".
- For an UPDATED entry you get last month's and this month's wording: report the new facts as news, the most important first. A comparison is fine when dated ("up from 171.05 GW at 30 September 2026").

Also pick 1 to 3 topic tags for the entry, spelled exactly as in this list (name: what goes in), most specific first. A wrong tag is worse than a missing one: only tags the policy is clearly about. BUDGET & TAX only for taxes, customs duties or the Budget itself, never just because a scheme has an outlay. PLI only for production-linked incentive schemes. DATA CENTRES only when data centres are the subject. Another commodity: "COMMODITY - NAME".
${TAGS.filter(t => !["idx", "fx"].includes(t[1])).map(([n, , i]) => `- ${n}: ${i}`).join("\n")}

Answer with JSON only: {"s": "the text", "t": ["TAG"]}`;

// Every figure in the text must be printed in the entry, else it is not used (₹11,000 → 11000; 1 Jan → 1).
const nums = t => (String(t).replace(/(\d),(?=\d)/g, "$1").match(/\d+(?:\.\d+)?/g) || []).map(x => String(+x));
export const strayNumbers = (text, source) => { const have = new Set(nums(source)); for (const m of String(source).matchAll(/\b(20)\d\d[–-](\d\d)\b/g)) have.add(m[1] + m[2]); /* 2022–25 → 2025 */ return nums(text).filter(n => !have.has(n)); };

export function jobs() {
  const files = Object.values(build()), out = new Map();
  const add = (k, src, name) => out.has(k) || out.set(k, { k, src, name });
  const row = (asOf, sec, sub, p, head, c) => [`Compiled: ${asOf}`, `Section: ${sec}${sub ? " / " + plain(sub) : ""}`, p ? `Part of: ${plain(p)}` : "", ...c.map((v, i) => plain(v) && plain(v) !== "—" ? `${plain(head[i])}: ${plain(v)}` : "")].filter(Boolean).join("\n");
  const D = files.find(f => f.sections), title = n => plain(D.sections.find(s => s.n === n)?.title || "");
  for (const s of D.sections) if (!SKIP.has(s.n)) for (const b of s.blocks) if (b.t === "table") for (const r of b.rows) add(entryKey(r.c, r.p), row(D.asOf, title(s.n), b.sub, r.p, b.head, r.c), plain(r.c[0]));
  for (const c of [D.changes, ...files.filter(f => !f.sections)]) if (c) {
    for (const a of c.added) if (!SKIP.has(a.s)) add(entryKey(a.c, a.p), row(c.asOf, title(a.s), a.sub, a.p, a.head, a.c), plain(a.c[0]));
    for (const r of c.revised) if (!SKIP.has(r.s)) add(updateKey(r), [`UPDATED entry. Compiled: ${c.asOf}`, `Section: ${title(r.s)}${r.sub ? " / " + plain(r.sub) : ""}`, r.p ? `Part of: ${plain(r.p)}` : "", `Name: ${plain(r.name)}`,
      ...r.fields.flatMap(f => [`${plain(f.f)}, last month: ${plain(f.was) || "(empty)"}`, `${plain(f.f)}, this month: ${plain(f.now) || "(empty)"}`])].filter(Boolean).join("\n"), plain(r.name));
  }
  return [...out.values()];
}
// Words that must not reach the picture: talk about the source, filler about missing details, company names, a wrong unit.
const COMPANY = /\b(IndianOil|Indian Oil|Coal India|NTPC|NHPC|SJVN|ONGC|GAIL|BHEL|HAL|BEL|RVNL|IRFC|ReNew|Prozeal|Midwest|Premier Energies|Avaada|Waaree|Adani|Reliance|Tata|Jio|Airtel|Starlink|OneWeb|Micron|Foxconn|Vedanta|Hindalco|JSW|L&T|Larsen|Siemens|Suzlon|Maruti|Mahindra|KRIBHCO|Matix|MFL|NFL)\b/;
export function badWords(s, src) {
  if (/\b(the|this|last month's|earlier) (entry|tracker|wording|text)\b/i.test(s)) return "it talks about the entry or its wording";
  if (/\bno (further |other |more )?(details?|figures?|costs?|numbers|information|dates?|rates?)\b[^.]{0,60}\b(given|stated|provided|listed|mentioned)\b|\b(is|are) not (stated|given|specified)\b/i.test(s)) return "it says what is missing";
  if (/\d{3} million tonnes/i.test(s) && /magnet|hydrogen|REPM/i.test(src)) return "MTPA here means tonnes a year, not million tonnes";
  if (/\b(in|within|leaving) (just |only )?\d+ days\b[^.]*\b(laps|expir|run)|\bruns? out in \d+|\bleaving \d+ days/i.test(s)) return "it counts days from the date the entry was compiled";
  if (/\b(is|are) (described|listed|rated) (as|plausible)\b/i.test(s)) return "it says how the entry describes or rates it";
  return s.match(COMPANY) ? "it names a company: " + s.match(COMPANY)[0] : "";
}
const load = () => { try { return JSON.parse(readFileSync(OUT, "utf8")); } catch { return {}; } };

async function write(client, j) {
  let note = "", why = "", last = "";
  for (let go = 0; go < 4; go++) {
    const res = await client.messages.create({ model: MODEL, max_tokens: 5000, output_config: { effort: "medium" },
      system: [{ type: "text", text: SYSTEM, cache_control: { type: "ephemeral" } }], messages: [{ role: "user", content: j.src + note }] }, { timeout: 90e3 });
    for (const k of ["input_tokens", "output_tokens", "cache_read_input_tokens", "cache_creation_input_tokens"]) use[k] = (use[k] || 0) + (res.usage?.[k] || 0);
    const text = (res.content || []).filter(c => c.type === "text").map(c => c.text).join("");
    last = `${res.stop_reason} ${text.slice(0, 200)}`;
    let a = null; try { a = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1)); }
    catch { const m = text.match(/"s":\s*"([^]*?)",\s*"t":\s*\[([^\]]*)\]/); if (m) a = { s: m[1].replace(/\\?"/g, "“").replace(/“([^“]*)“/g, "“$1”"), t: m[2].split(",").map(x => x.replace(/["\s]+/g, " ").trim()) }; } // a quote inside the text broke the JSON
    const s = String(a?.s || "").replace(/\s+/g, " ").trim(), stray = strayNumbers(s, j.src);
    why = !s ? "no answer" : stray.length ? "figures not in the entry: " + stray.join(", ") : s.split(" ").length > 90 ? "too long" : /\*\*|→/.test(s) ? "marks" : badWords(s, j.src);
    if (!why) return { s, t: cleanTags(a.t).slice(0, 3) };
    note = `\n\n(Your last text was refused: ${why}. Write it again within the rules.)`;
  }
  console.log(`GIVEN UP  ${j.name}: ${why} | ${last}`); return null;
}
const use = {};

if (process.argv[1]?.endsWith("highlights.mjs")) {
  const all = jobs(), have = load(), missing = all.filter(j => !have[j.k]);
  if (process.argv.includes("--check")) {
    const bad = all.filter(j => have[j.k] && (strayNumbers(have[j.k].s, j.src).length || badWords(have[j.k].s, j.src)));
    console.log(`${all.length - missing.length} of ${all.length} policy cards have Highlights; ${missing.length} show the plain fields`);
    if (bad.length) { console.error("Refused texts (stray figures, company names, talk about the source): " + bad.map(b => b.name).join(", ")); process.exit(1); }
  } else {
    const client = apiClient(process.env.ANTHROPIC_API_KEY), out = {}, q = [...missing];
    let failed = 0;
    console.log(`${all.length} cards, ${missing.length} to write (${MODEL})`);
    const work = async () => { for (let j; (j = q.shift());) { try { const r = await write(client, j); if (r) have[j.k] = r; else failed++; } catch (e) { failed++; console.log(`ERROR ${j.name}: ${e.message}`); } } };
    if (q.length) { const first = q.shift(); try { const r = await write(client, first); if (r) have[first.k] = r; } catch (e) { console.log("ERROR " + e.message); process.exit(1); } } // fills the prompt cache
    await Promise.all(Array.from({ length: 8 }, work));
    for (const j of all) if (have[j.k]) out[j.k] = have[j.k]; // rows no longer in the tracker are dropped
    writeFileSync(OUT, JSON.stringify(out).replace(/\},"/g, '},\n"') + "\n");
    console.log(`written: ${Object.keys(out).length}, failed: ${failed}, tokens ${JSON.stringify(use)}`);
  }
}
