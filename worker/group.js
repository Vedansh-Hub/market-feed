// Same-story grouping (owner, 18 Dec: "start same story grouping"). When a new headline arrives, a free
// word filter picks up to 15 earlier headlines (last 24 h, other sites) that share at least two uncommon
// words with it. None = no AI call. Otherwise Claude Haiku says which one reports the SAME news event.
// The hub then stores `g` = the id of the first headline of that story, and the page shows the story once
// with "+N sources". Runs after delivery, like the importance rating: nothing waits for it.
// Test: workflow "Important AI check", models = group-test (test/ai-group-test.mjs).

export const GROUP_MODEL = "claude-haiku-5-5";
export const GROUP_WINDOW = 24 * 3600e3, GROUP_MAX_CAND = 15;

// Same words as the page's keyWords (docs/index.html).
const STOP = new Set(("a an the and or of to in on for at by with from as is are was were be been its it this that these those " +
  "after before over under into amid says said say will may can could would should new up down out than more most less via vs per " +
  "about against what why how who when where which while india indian").split(" "));
export const keyWords = title => [...new Set(String(title).toLowerCase().replace(/[’']/g, "").replace(/[^a-z0-9.%₹$ ]+/g, " ").split(/\s+/)
  .map(w => w.replace(/^\.+|\.+$/g, "")).filter(w => w.length > 1 && !STOP.has(w)))];

// Round-ups list many stories at once ("Top10@10", "Buzzing stocks…", "11:11 | …"): never grouped.
export const ROUNDUP = /\b(top ?\d+ ?@ ?\d+|buzzing stocks|stocks? to (watch|buy)|stocks in (news|focus|the news)|top (\d+|ten) (stocks|news|headlines|picks)|live updates?|live blog|check (the )?full list|full list|morning brief|evening brief|market wrap|news wrap|what changed today)\b|^\s*\d{1,2}:\d{2}\s*\|/i;

// A price-move headline ("X shares jump 11% after order", "Wall St rises as…") is only grouped with other
// price-move headlines, never with the news behind it (Haiku kept joining them in the 18 Dec test).
export const MOVE = /\b(shares?|stocks?|share price|scrip|wall st(reet)?|sensex|nifty|dow( jones)?|nasdaq|s&p|markets?)\b[^.;:|]*?\b(jump|surg|rall|fall|fell|slid|slip|drop|tank|gain|soar|zoom|plung|climb|rise|rose|declin|spike|crash|sink|sank|tumbl|skid|end (higher|lower))/i;

// Word counts over the recent headlines; build once per batch of new headlines.
const wordsOf = new WeakMap(); // cache without touching the stored headline objects
const wordsFor = o => { let w = wordsOf.get(o); if (!w) wordsOf.set(o, w = keyWords(o.title)); return w; };
export function groupIndex(recent) {
  const pool = recent.filter(o => o && o.title && !o.dateOnly && !ROUNDUP.test(o.title));
  const df = new Map();
  for (const o of pool) for (const w of wordsFor(o)) df.set(w, (df.get(w) || 0) + 1);
  return { pool, df, common: Math.max(8, pool.length * 0.02) }; // in >2% of headlines (nifty, stocks, rs…): too common
}

// Candidates for `it`: earlier headlines (last 24 h, other sites) sharing >= 2 uncommon words, best first.
// `later(o)`: may a headline published AFTER this one be a candidate too? (Filling in a story from earlier today: another
// site's copy is already on the feed.)
export function groupCandidates(it, idx, later = null) {
  if (!it || ROUNDUP.test(it.title)) return [];
  const t = Date.parse(it.published);
  const move = MOVE.test(it.title);
  const mine = new Set(keyWords(it.title).filter(w => (idx.df.get(w) || 0) <= idx.common));
  const out = [];
  for (const o of idx.pool) {
    if (o === it || o.id === it.id || o.site === it.site || MOVE.test(o.title) !== move) continue;
    const ot = Date.parse(o.published);
    if (!(ot <= t || later?.(o)) || Math.abs(t - ot) > GROUP_WINDOW) continue;
    const shared = wordsFor(o).filter(w => mine.has(w));
    if (shared.length >= 2) out.push({ o, score: shared.reduce((s, w) => s + 1 / Math.log(2 + (idx.df.get(w) || 0)), 0) });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, GROUP_MAX_CAND).map(c => c.o);
}

export const GROUP_SYSTEM = `You group news headlines for an Indian markets news feed. You get one NEW headline and a numbered list of EARLIER headlines from other news sites. Say which earlier headline reports the SAME news event as the new one: the same specific happening (the same announcement, deal, order, result, decision, ruling, incident or data release), only written by another site, maybe with other wording or rounded numbers.

NOT the same event:
- the same company, person or topic but a different development;
- a reaction to the event: a share price moving because of it ("X shares jump after order win" is not the same as "X wins order"), other stocks reacting, brokerage views;
- a follow-up, analysis, explainer, profile or "what it means" piece about an event;
- market updates from different times of day (an opening update and a closing report are different events) or different markets;
- a preview and the actual result; two different companies' results;
- round-ups that list several stories.

If unsure, answer 0. Answer with only the number of the matching earlier headline, or 0.`;

// Index (0-based) of the same-event candidate, or -1. `client` = apiClient(...) from rate.js.
export async function pickSame(client, it, cands, model = GROUP_MODEL, use) {
  if (!cands.length) return -1;
  const list = cands.map((o, n) => `${n + 1}. ${String(o.title).slice(0, 300)} (${o.site})`).join("\n");
  const r = await client.messages.create({
    model, max_tokens: 1000, output_config: { effort: "low" },
    system: GROUP_SYSTEM,
    messages: [{ role: "user", content: `NEW: ${String(it.title).slice(0, 300)} (${it.site})\n\nEARLIER:\n${list}` }],
  }, { timeout: 20e3, job: "group" });
  if (use && r.usage) { use.in += r.usage.input_tokens || 0; use.out += r.usage.output_tokens || 0; }
  if (r.stop_reason === "refusal") return -1;
  const n = parseInt((r.content || []).filter(b => b.type === "text").map(b => b.text).join("").trim().match(/\d+/)?.[0] || "0", 10);
  return n >= 1 && n <= cands.length ? n - 1 : -1;
}
