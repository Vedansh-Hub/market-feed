// Suggested X post (worker/tweet.js, admin-only): cleaning, saved copy, Reject = fresh + told what was rejected,
// daily cap, bad input. Run: node test/check-tweet.mjs
import { DatabaseSync } from "node:sqlite";
import { tweetAnswer, cleanTweet, TWEET_SYSTEM } from "../worker/tweet.js";

let fails = 0;
const ok = (c, m) => { console.log((c ? "ok  " : "FAIL") + "  " + m); if (!c) fails++; };

const sq = new DatabaseSync(":memory:");
const stmt = q => { const st = sq.prepare(q); let p = []; const o = {
  bind: (...a) => { p = a; return o; },
  run: async () => { st.run(...p); return {}; },
  all: async () => ({ results: st.all(...p) }),
  first: async () => st.get(...p) ?? null, _run: () => st.run(...p) }; return o; };
const db = { prepare: stmt, batch: async list => { for (const s of list) s._run(); return []; } };

// 1. Cleaning the model's answer.
ok(cleanTweet('"Line one.\nLine two."') === "Line one.\n\nLine two.", "wrapping quotes removed, two lines kept with a blank line between");
ok(!/#|\$RELI/.test(cleanTweet("RBI holds at 6.5% #RBI\nWatch $RELIANCE and banks")), "hashtags and cashtags removed");
ok(cleanTweet("Costs $5 billion\nok").includes("$5 billion"), "money amounts kept");
ok(cleanTweet("a\nb\nc") === "a\n\nb", "at most 2 lines");
ok(!cleanTweet("Read https://x.com/a now\nok").includes("http"), "links removed");
ok(cleanTweet("x".repeat(400)).length <= 281, "≤ 280 characters");
ok(/HOOK/.test(TWEET_SYSTEM) && /do NOT summarise/.test(TWEET_SYSTEM), "prompt v2: a hook, not another summary");
ok(/hashtags/i.test(TWEET_SYSTEM) && /word for word/.test(TWEET_SYSTEM) && /SEBI/.test(TWEET_SYSTEM), "prompt: no hashtags, no echo of the card, no advice");

// 2. Calls.
const asks = [];
let reply = "RBI keeps rates on hold for a 4th time.\n\nBanks' margins get breathing room; watch the March review.";
const client = { messages: { create: async b => { asks.push(b); return { content: [{ type: "text", text: reply }] }; } } };
const env = { ARCHIVE: db };
const card = "Label: IMPORTANT\nRBI · 20 Dec, 10:05 AM\nRBI holds repo rate at 6.5%\nThe MPC voted 5-1 ...";
let [o, st] = await tweetAnswer({ k: "https://x/1", card }, env, client);
ok(st === 200 && o.text === reply && asks.length === 1, "first ask = one AI call, answer returned");
ok(asks[0].model === "claude-opus-5-5" && asks[0].messages[0].content.startsWith("CARD:\n" + card), "Opus 5.5, card sent");
[o, st] = await tweetAnswer({ k: "https://x/1", card }, env, client);
ok(o.saved && o.text === reply && asks.length === 1, "same card again = saved copy, no AI call");
reply = "A different take.\n\nSecond line.";
[o, st] = await tweetAnswer({ k: "https://x/1", card, fresh: true, rejected: ["RBI keeps rates on hold for a 4th time.\nBanks…"] }, env, client);
ok(o.text === reply && asks.length === 2 && asks[1].messages[0].content.includes("Already rejected") && asks[1].messages[0].content.includes("4th time"), "Reject = fresh call told what was rejected");
[o] = await tweetAnswer({ k: "https://x/1", card }, env, client);
ok(o.text === reply && asks.length === 2, "the newest one is now the saved copy");

// Changed card = fresh text (owner: policies change), and old text expires.
reply = "Changed card take.\n\nok.";
[o] = await tweetAnswer({ k: "https://x/1", card: card + " Update: MPC now votes 6-0." }, env, client);
ok(!o.saved && o.text === reply && asks.length === 3, "same card key but changed text = fresh call");
sq.prepare("UPDATE x_tweet2 SET at = at - 13 * 3600e3").run();
reply = "Expired take.\n\nok.";
[o] = await tweetAnswer({ k: "https://x/1", card: card + " Update: MPC now votes 6-0." }, env, client);
ok(!o.saved && o.text === reply && asks.length === 4, "saved text older than 12 h = fresh call");

// 3. Cap and bad input.
[o, st] = await tweetAnswer({ k: "https://x/2", card }, { ARCHIVE: db, AI_TWEET_MAX: "4" }, client);
ok(st === 429 && asks.length === 4, "daily cap reached = no AI call, 429");
[o, st] = await tweetAnswer({ k: "", card }, env, client);
ok(st === 400, "no key = 400");
[o, st] = await tweetAnswer({ k: "https://x/3", card }, env, null);
ok(st === 503, "no AI key = 503");
reply = "   ";
[o, st] = await tweetAnswer({ k: "https://x/4", card }, env, client);
ok(st === 502, "empty answer = error, nothing saved");
ok(!sq.prepare("SELECT 1 FROM x_tweet2 WHERE k = 'https://x/4'").get(), "empty answer not saved");

console.log(fails ? `\n${fails} FAILED` : "\nAll tweet checks passed");
process.exit(fails ? 1 : 0);
