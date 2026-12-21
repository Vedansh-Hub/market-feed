// Owner, 20 Dec: suggested X posts (worker/tweet.js) on real cards. Takes the newest Important + Notable headlines
// from the live feed, builds the card text the way share.js does for a headline card, asks Sonnet 5.5 (no database)
// and prints each post with its length and cost. Report only. Workflow "Important AI check", models = "tweet-test".
import { apiClient } from "../worker/rate.js";
import { tweetAnswer } from "../worker/tweet.js";
const base = apiClient(process.env.ANTHROPIC_API_KEY);
let use = null;
const client = { messages: { create: async (b, o) => { const r = await base.messages.create(b, o); use = r.usage; return r; } } };
const feed = await (await fetch("https://api.mktflash.in/")).json();
const items = feed.items || [];
const OWNER = [/crop loss as El Ni/i, /first flight with indigenous SAF/i, /ONGC to order 25 offshore/i, /Skipper wins/i]; // owner's own 4 posts (21 Dec), to compare
const mine = OWNER.map(r => items.find(it => r.test(it.title))).filter(Boolean);
const pick = [...mine, ...items.filter(it => it.ai?.l === "major").slice(0, 8), ...items.filter(it => it.ai?.l === "notable").slice(0, 6), ...items.filter(it => !it.ai?.l && it.summary).slice(0, 2)];
const TZ = "Asia/Kolkata";
let tot = 0, n = 0;
console.log("=====REPORT=====");
for (const it of pick) {
  const d = new Date(it.published), ai = it.ai || {};
  const when = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, day: "numeric", month: "short" }).format(d) + ", " + new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" }).format(d);
  const sum = ai.s && ai.sv >= 2 ? ai.s : it.summary && it.summary !== it.title ? it.summary : "";
  const card = [ai.l === "major" ? "Label: IMPORTANT" : ai.l === "notable" ? "Label: NOTABLE" : "", `${it.site} · ${when}`, it.title, (ai.t || it.tags || []).slice(0, 4).join(" · "), sum].filter(Boolean).join("\n");
  const t0 = Date.now(); use = null;
  const [o, st] = await tweetAnswer({ k: it.id, card }, {}, client).catch(e => [{ error: e.message }, 0]);
  const cost = use ? (use.input_tokens * 4 + use.output_tokens * 20) / 1e6 : 0;
  tot += cost; n++;
  console.log(`\n### ${mine.includes(it) ? "[owner wrote one] " : ""}${it.title}\n_${it.site} · ${ai.l || "normal"} · card ${card.length} chars_\n\n${o.text ? o.text.split("\n").map(l => "> " + l).join("\n") : "ERROR " + o.error}\n\n_${o.text?.length || 0} chars · $${cost.toFixed(4)} · ${((Date.now() - t0) / 1000).toFixed(1)} s · in ${use?.input_tokens} out ${use?.output_tokens}_`);
}
console.log(`\n**Average cost: $${(tot / n).toFixed(4)} per post (${n} posts)**`);
console.log("=====END=====");
