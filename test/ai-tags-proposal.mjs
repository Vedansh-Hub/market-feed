// Opus reviews the feed's topic tags on the newest ~1,000 real headlines and proposes a better set
// (owner, 18 Dec: "opus has looked at 1000 headlines, I want it to re-work tags"). Proposal only:
// nothing changes on the site. Runs in GitHub Actions ("Important AI check", models = "tags-proposal").
//   ANTHROPIC_API_KEY=… node test/ai-tags-proposal.mjs [count]
import { readFile, writeFile } from "node:fs/promises";
import { MODEL } from "../worker/rate.js";
const WANT = +(process.argv[2] || 1000);
const html = await readFile("docs/index.html", "utf8");
const start = html.indexOf("const TOPICS = [");
const block = html.slice(start, html.indexOf("];", start) + 2);
const TOPICS = eval(block.replace("const TOPICS =", "").replace(/;\s*$/, ""));
const tags = title => TOPICS.filter(([, re]) => re.test(title)).map(([l]) => l);
const groups = {};
for (const [l, , k] of TOPICS) (groups[k || "other"] ||= []).push(l);

const set = [], seen = new Set();
let after = null;
while (set.length < WANT) {
  const d = await (await fetch("https://api.mktflash.in/archive" + (after ? "?after=" + encodeURIComponent(JSON.stringify(after)) : ""), { headers: { Origin: "https://mktflash.in" } })).json();
  for (const it of d.items || []) {
    const k = it.title.trim().toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k); set.push({ title: it.title.trim(), site: it.site || "", level: it.ai?.l || "" });
    if (set.length >= WANT) break;
  }
  if (!d.after || !(d.items || []).length) break;
  after = d.after;
}
const tagged = set.map(it => ({ ...it, tags: tags(it.title) }));
const none = tagged.filter(t => !t.tags.length).length;
const counts = {};
for (const t of tagged) for (const g of t.tags) counts[g] = (counts[g] || 0) + 1;
console.log(`${set.length} headlines · ${none} with no tag · ${TOPICS.length} tags today`);

const system = `You are improving the topic tags of MKT FLASH, a free live news feed for Indian stock market investors (32 RSS feeds: CNBC-TV18, Economic Times, Livemint, Business Standard, Hindu BusinessLine, The Hindu, Business Today, Times of India, CNBC US, FT India, NDTV Profit, RBI, SEBI).
Today every headline gets tags from keyword rules on the HEADLINE ONLY. Tags are shown as small chips (at most 3 per headline) and readers filter the feed by them. Tags are grouped by colour (company events, sectors, macro, commodities, markets, global...).
The owner's rules: accuracy over coverage (a wrong tag is worse than a missing one); a tag must help an investor find news fast; keep the list short enough to scan on a phone; Global tags stay pink.

You get the current tag list (grouped), how often each tag fired, and ~1,000 real recent headlines with the tags they got (and the AI importance level, if any).
Write a proposal for a better tag set, in plain English the owner (not a programmer) can read:
1. What is wrong today: wrong tags, missed tags, tags that are too broad or too rare, overlaps. Quote real headlines from the list as evidence (short).
2. The proposed tag list, grouped by colour group: name (UPPER CASE, short), what goes in, what does not, and whether it is NEW / RENAMED / MERGED / SPLIT / KEPT. Say which current tags are DROPPED and why.
3. How each tag should be decided: keyword rules are instant and free but miss context; Claude can pick tags from the fixed list in the same call that already judges importance (about a second later, ~no extra cost). Recommend which tags stay on keywords and which should be AI-picked.
4. A table of 25 example headlines from the list: today's tags → proposed tags.
Use Markdown. Be concrete and brief.`;
const user = `CURRENT TAGS (${TOPICS.length}), by colour group:\n` + Object.entries(groups).map(([k, l]) => `- ${k}: ${l.join(", ")}`).join("\n") +
  `\n\nHOW OFTEN EACH FIRED on these ${set.length} headlines (${none} got no tag):\n` + Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(" · ") +
  `\n\nHEADLINES (tags | importance | source | headline):\n` + tagged.map(t => `${t.tags.join(", ") || "-"} | ${t.level || "-"} | ${t.site} | ${t.title}`).join("\n");
// Streamed (a long answer: thinking + the proposal).
const t0 = Date.now();
const r = await fetch("https://api.anthropic.com/v1/messages", { method: "POST",
  headers: { "x-api-key": process.env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" },
  body: JSON.stringify({ model: MODEL, max_tokens: 64000, stream: true, output_config: { effort: "medium" }, system, messages: [{ role: "user", content: user }] }) });
if (!r.ok) { console.log("API error", r.status, await r.text()); process.exit(1); }
let text = "", buf = "", stop = "", usage = {};
const dec = new TextDecoder();
for await (const chunk of r.body) {
  buf += dec.decode(chunk, { stream: true });
  let i;
  while ((i = buf.indexOf("\n\n")) >= 0) {
    const ev = buf.slice(0, i); buf = buf.slice(i + 2);
    const line = ev.split("\n").find(l => l.startsWith("data: "));
    if (!line) continue;
    const d = JSON.parse(line.slice(6));
    if (d.type === "content_block_delta" && d.delta.type === "text_delta") text += d.delta.text;
    if (d.type === "message_delta") { stop = d.delta.stop_reason; usage = { ...usage, ...d.usage }; }
    if (d.type === "message_start") usage = d.message.usage;
  }
}
const res = { stop_reason: stop, usage };
console.log(`stop: ${res.stop_reason} · ${Math.round((Date.now() - t0) / 1000)} s · tokens in ${res.usage?.input_tokens} out ${res.usage?.output_tokens}\n`);
console.log("=====PROPOSAL=====\n" + text + "\n=====END=====");
