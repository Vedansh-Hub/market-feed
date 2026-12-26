// Suggested X post for a share picture (owner, 20 Dec; ADMIN-ONLY: the master key is checked by aiAnswer).
// The owner taps Share → X on any card; the menu asks POST /ai/tweet {k, card, fresh?, rejected?} and shows
// 2 lines to Copy or Reject. Owner's brief: no hashtags; succinct, precise, punchy and insightful; the picture
// goes out WITH the post, so the post must add to the card, never repeat it word for word.
// On demand only (nothing runs in the background), one Opus call (~$0.005). Saved per card for 12 h AND only while the
// card's text is exactly the same (owner: "things can change, so the tweet will also change": any change = a fresh one), Reject = a fresh one that differs from the rejected ones.
// Daily cap TWEET_MAX (var AI_TWEET_MAX, default 200). Model: var TWEET_MODEL. Cost line "X posts" in the Console.

export const TWEET_MODEL = "claude-opus-5-5"; // owner, 20 Dec: Opus (was Sonnet; ~$0.005 vs $0.0024 a post)
export const TWEET_MAX = 200;
const KEEP_MS = 12 * 3600e3; // owner, 20 Dec: never reuse old text for long (news and policies change)

// v2 (owner, 21 Dec: "the image is already a summary; another summary as a tweet is not what I want. I need a few lines
// which attract viewers' attention; only then will they read the image"): a HOOK, not a summary. The owner's own four
// posts are the examples below. Raise TWEET_V when the prompt changes (saved texts of older versions are not reused).
export const TWEET_V = 2;
export const TWEET_SYSTEM = `You write the text of ONE post on X (Twitter) for MKT Flash, a fast news feed for Indian markets.
The post goes out with a picture of a card (given below as CARD). The card already IS the summary: headline, numbers, details. So do NOT summarise it again.

Your only job is the HOOK: the line that stops someone scrolling, so they stop and read the picture.

How a good hook works:
- Frame the story as a bigger theme or trend, in a few vivid words ("El Niño wreaking havoc on agri-commodities.", "India's high-voltage T&D order inflows continue.").
- Or lead with the most surprising or striking concrete detail, often one the headline does not show ("…turned used cooking oil into SAF.", "…order book reaches an all-time high").
- Lively, confident verbs and images are welcome ("takes off", "lands the opener", "hammers", "wreaking havoc"). Sound like a sharp market editor, not a press release.
- Leave the full numbers and explanation to the picture: tease, don't tell everything.

Shape: line 1 = the hook, one short sentence (at most 12 words). Optional line 2 = ONE intriguing detail or "what's really going on" that makes the reader want to look at the card (one sentence, at most 20 words). Many good posts are line 1 alone. Separate two lines with one blank line. The whole post stays under 200 characters.

Examples written by the MKT Flash editor (this is the voice and the job):
CARD headline: India faces Rs 1.2 lakh crore crop loss as El Niño hammers rabi sowing (summary: rabi sowing down 8.7%, wheat −11%, pulses take the biggest hit, El Niño to last through March 2027, pressure on food prices)
POST: El Niño wreaking havoc on agri-commodities.

CARD headline: Air India operates first flight with indigenous SAF (summary: SAF made by Indian Oil at its Panipat refinery from used cooking oil; blending targets 1% by 2027…)
POST: Homegrown jet fuel takes off: Indian Oil's Panipat refinery turned used cooking oil into SAF.

CARD headline: ONGC to order 25 offshore vessels worth ₹7,000 crore from Indian shipyards (summary: first contract with Garden Reach Shipbuilders, four hybrid-electric vessels above ₹1,000 crore; ONGC aims to own ~30% of its offshore fleet by 2030)
POST: Garden Reach lands the opener: four hybrid-electric supply vessels above ₹1,000 crore.

ONGC is shifting from chartering to owning, targeting about 30% of its offshore fleet by 2030.

CARD headline: Skipper wins ₹1,520 crore orders across domestic, global T&D markets (summary: order book above ₹12,000 crore, a record; 765 kV and 400 kV lines at home, towers abroad)
POST: India's high-voltage T&D order inflows continue.

Skipper's order book reaches an all-time high, with fresh orders across 765 kV and 400 kV projects.

Facts: use ONLY what is on the card. Never invent numbers, quotes, reasons or outcomes. Never copy the card's headline or a summary sentence word for word.
Never: hashtags, cashtags ($TICKER), emoji, links, @mentions, quotation marks around the post, "Breaking", "Here's why", "You won't believe", questions to the reader, exclamation marks, "thread" or "🧵".
Never give buy, sell or hold advice, price targets or calls on where a share price will go (Indian SEBI rules).
Answer with the post only.`;

const istDay = (t = Date.now()) => new Date(t + 5.5 * 3600e3).toISOString().slice(0, 10);

// Clean the model's answer: no wrapping quotes, no hashtags/cashtags/links, at most 2 lines (a blank line between them,
// like the owner's own posts), ≤ 280 characters.
export function cleanTweet(s) {
  let t = String(s || "").replace(/\r/g, "").trim().replace(/^["“'‘]+|["”'’]+$/g, "").trim();
  t = t.replace(/https?:\/\/\S+/g, "").replace(/(^|\s)[#$][A-Za-z][\w&-]*/g, "$1");
  const lines = t.split("\n").map(l => l.replace(/[ \t]+/g, " ").trim()).filter(Boolean).slice(0, 2);
  t = lines.join("\n\n");
  if (t.length > 280) t = t.slice(0, 280).replace(/\s+\S*$/, "") + "…";
  return t;
}

// FNV-1a of the card text: a changed card (updated policy, new summary, new numbers) never gets the old text.
const hashOf = t => { let x = 0x811c9dc5; for (let i = 0; i < t.length; i++) { x ^= t.charCodeAt(i); x = Math.imul(x, 0x01000193); } return (x >>> 0).toString(36) + ":" + t.length; };

let ready = null;
function tables(db) {
  return (ready ||= db.batch([
    db.prepare("CREATE TABLE IF NOT EXISTS x_tweet2 (k TEXT PRIMARY KEY, h TEXT NOT NULL, text TEXT NOT NULL, at INTEGER NOT NULL)"),
    db.prepare("CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT)"),
  ]).catch(e => { ready = null; throw e; }));
}

// body = {k: card key (link or title), card: the card's text, fresh: true = don't use the saved one, rejected: [texts]}
export async function tweetAnswer(body, env, client) {
  const k = String(body?.k || "").trim().slice(0, 500);
  const card = String(body?.card || "").trim().slice(0, 4000);
  if (!k || card.length < 10) return [{ error: "k and card needed" }, 400];
  if (!client) return [{ error: "AI not set up" }, 503];
  const db = env.ARCHIVE || null, h = "v" + TWEET_V + ":" + hashOf(card);
  if (db) await tables(db);
  if (db && !body.fresh) {
    const row = await db.prepare("SELECT h, text, at FROM x_tweet2 WHERE k = ?").bind(k).first();
    if (row && row.h === h && Date.now() - row.at < KEEP_MS) return [{ text: row.text, saved: true }, 200];
  }
  const max = +env.AI_TWEET_MAX || TWEET_MAX, day = "tweet_n_" + istDay();
  if (db) {
    const used = +(await db.prepare("SELECT v FROM meta WHERE k = ?").bind(day).first())?.v || 0;
    if (used >= max) return [{ error: `Today's limit of ${max} suggestions is used up` }, 429];
  }
  const rejected = (Array.isArray(body.rejected) ? body.rejected : []).map(r => String(r).slice(0, 300)).filter(Boolean).slice(-5);
  const ask = "CARD:\n" + card + (rejected.length ? "\n\nAlready rejected (write a clearly different take, not a rewording of these):\n" + rejected.map(r => "- " + r.replace(/\n/g, " / ")).join("\n") : "");
  const res = await client.messages.create({
    model: env.TWEET_MODEL || TWEET_MODEL, max_tokens: 2000, // room for Opus's own thinking (400 left one answer empty in the test)
    output_config: { effort: "low" },
    system: [{ type: "text", text: TWEET_SYSTEM }], messages: [{ role: "user", content: ask }],
  }, { job: "tweet" });
  const text = cleanTweet((res.content || []).filter(b => b.type === "text").map(b => b.text).join("\n"));
  if (!text) return [{ error: "The AI gave no text, try Reject for a new one" }, 502];
  if (db) await db.batch([
    db.prepare("INSERT INTO x_tweet2 (k, h, text, at) VALUES (?, ?, ?, ?) ON CONFLICT(k) DO UPDATE SET h = excluded.h, text = excluded.text, at = excluded.at").bind(k, h, text, Date.now()),
    db.prepare("INSERT INTO meta (k, v) VALUES (?, '1') ON CONFLICT(k) DO UPDATE SET v = CAST(v AS INTEGER) + 1").bind(day),
    db.prepare("DELETE FROM x_tweet2 WHERE at < ?").bind(Date.now() - KEEP_MS),
  ]);
  return [{ text }, 200];
}
