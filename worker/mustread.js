// Must read (19 Dec, owner): analysis and explainers worth reading, NOT news, on their own page (/mustread).
// Part 1 = the 22 shortlisted sources that have a feed (owner: "part 1 only covers those that have feeds").
// Part 2 (19 Dec night) = 15 analysis/premium feeds of live-feed sites, 4 listing pages, Swarajya by a daily AI web search.
// Nothing here touches the live-feed hub.
//
//   Worker's minute timer --(one feed a minute, so each feed every 30 min)--> table `reads` in the archive's D1
//   --> clean-up rules (letters, round-ups, shopping lists) --> paywall check on the article's own page
//   --> Claude Opus scores it out of 10 on the owner's ten qualities --> stars (owner's cut-offs):
//       8.0+ = 3 stars · 7.0-7.9 = 2 · 6.0-6.9 = 1 · below 6 = hidden
//   --> GET /reads?d=YYYY-MM-DD --> docs/mustread.html
//
// Shown as soon as rated (owner: "why release all at 7 PM, why not as soon as you get it?").
// The score is stored, so the cut-offs (var READS_CUT "6,7,8") can move without rating again.
// Everything takes the small `db` helper from archive.js (D1 in the Worker, node:sqlite in tests).
// Only functions and frozen lists are exported (a plain exported string/number would break the Worker).

const UA = "Mozilla/5.0 (compatible; MKTFlashCheck/1.0)"; // honest automated name (same as PIB); never pose as a browser
const TIMEOUT = 10e3;
export const READS_MODEL = "claude-opus-5-5";
const RATE_PER_RUN = 4;     // pieces checked + rated per minute (≈ 40 new pieces a day; a backlog clears in minutes)
const RATE_DAY_MAX = 300;   // cost guard: ratings a day at most (≈ $0.004 each with Opus)
const MAX_AGE_DAYS = 3;     // pieces older than this when first seen are stored but never rated
// Raise READS_V when READS_SYSTEM changes: pieces of the last 3 days are scored again once (owner, 19 Dec:
// the first prompt was far too strict, 8 of 58 passed).
export const READS_V = 2;
const SLOTS = 30;           // minute of the day mod 30 → sources i, i+30, … are read: each source every 30 minutes

// The owner's shortlist (19 Dec), feeds found by the 19 Dec probe (test/reads-probe-result*.md on the probe branch).
export const READ_FEEDS = Object.freeze([
  { site: "Project Syndicate", url: "https://www.project-syndicate.org/rss" },
  { site: "Mint Opinion", url: "https://www.livemint.com/rss/opinion" },
  { site: "ET Opinion", url: "https://economictimes.indiatimes.com/opinion/rssfeeds/897228639.cms" },
  { site: "Business Standard Opinion", url: "https://www.business-standard.com/rss/opinion-105.rss" },
  { site: "BusinessLine Opinion", url: "https://www.thehindubusinessline.com/opinion/feeder/default.rss" },
  { site: "The Core", url: "https://www.thecore.in/google_feeds.xml" },
  { site: "Finshots", url: "https://finshots.in/rss/" },
  { site: "Zerodha Daily Brief", url: "https://thedailybrief.zerodha.com/feed" },
  { site: "Mining Technology", url: "https://www.mining-technology.com/features/feed/" },
  { site: "Alpha Defense", url: "https://alphadefense.in/feed/" },
  { site: "Carbon Brief", url: "https://www.carbonbrief.org/feed/" },
  { site: "JMK Research", url: "https://jmkresearch.com/feed/" },
  { site: "MIT Technology Review", url: "https://www.technologyreview.com/feed/" },
  { site: "Rest of World", url: "https://restofworld.org/feed/latest/" },
  { site: "SemiAnalysis", url: "https://newsletter.semianalysis.com/feed" },
  { site: "TechCrunch", url: "https://techcrunch.com/feed/" },
  { site: "ScienceAlert", url: "https://www.sciencealert.com/feed" },
  { site: "Interesting Engineering", url: "https://interestingengineering.com/feed/" },
  { site: "Popular Science", url: "https://www.popsci.com/feed/" },
  { site: "Vox", url: "https://www.vox.com/rss/index.xml" },                  // Atom
  { site: "McKinsey Insights", url: "https://www.mckinsey.com/insights/rss" },
  { site: "Noahpinion", url: "https://www.noahpinion.blog/feed" },
  // Part 2 (19 Dec, owner: "look at all live feeds' websites"; probe list test/candidate-reads-3.json). Premium
  // pieces are welcome (owner: "don't bother about paywall"); pay: "paid" = locked site, marked 🔒 when the
  // article page can't tell.
  { site: "ET Prime", url: "https://economictimes.indiatimes.com/prime/rssfeeds/69891145.cms", pay: "paid" },
  { site: "BusinessLine Explainer", url: "https://www.thehindubusinessline.com/blexplainer/feeder/default.rss" },
  { site: "BusinessLine Data", url: "https://www.thehindubusinessline.com/data-stories/feeder/default.rss" },
  { site: "BusinessLine Portfolio", url: "https://www.thehindubusinessline.com/portfolio/feeder/default.rss" },
  { site: "BusinessLine Columns", url: "https://www.thehindubusinessline.com/opinion/columns/feeder/default.rss" },
  { site: "Business Standard Columns", url: "https://www.business-standard.com/rss/opinion/columns-10502.rss" },
  { site: "CNBC-TV18 Opinion", url: "https://www.cnbctv18.com/commonfeeds/v1/cne/rss/opinion.xml" },
  { site: "ThePrint Opinion", url: "https://theprint.in/category/opinion/feed/" },
  { site: "The Hindu Lead", url: "https://www.thehindu.com/opinion/lead/feeder/default.rss" },
  { site: "The Hindu Data", url: "https://www.thehindu.com/data/feeder/default.rss" },
  { site: "FT Opinion", url: "https://www.ft.com/opinion?format=rss", pay: "paid" },
  { site: "FT Big Read", url: "https://www.ft.com/the-big-read?format=rss", pay: "paid" },
  { site: "Inc42 Features", url: "https://inc42.com/features/feed/" },
  { site: "Defense News Commentary", url: "https://www.defensenews.com/arc/outboundfeeds/rss/category/opinion/?outputType=xml" },
  { site: "RBI Speeches", url: "https://www.rbi.org.in/speeches_rss.xml" },
  // Pages without a feed: the listing page is read and article links are picked by `page` (a pattern). The
  // title is replaced by the article's own and too-old pieces are dropped when the article is opened (no AI).
  { site: "HBR", url: "https://hbr.org/the-latest", page: /^https:\/\/hbr\.org\/\d{4}\/\d{2}\/[a-z0-9-]+$/ },
  { site: "MiningVisuals", url: "https://www.miningvisuals.com/", page: /^https:\/\/www\.miningvisuals\.com\/post\/[a-z0-9-]+$/ },
  { site: "Ramp Economics Lab", url: "https://ramp.com/data", page: /^https:\/\/ramp\.com\/data\/(?!ai-index$|ai-jobs-impact$)[a-z0-9-]+$/ }, // owner, 20 Dec
  { site: "Mint Lounge", url: "https://www.livemint.com/mint-lounge", page: /^https:\/\/www\.livemint\.com\/mint-lounge\/(ideas|business-of-life)\/[a-z0-9-]+-\d+\.html$/ },
].map(Object.freeze));
const PAY_OF = Object.fromEntries(READ_FEEDS.filter(f => f.pay).map(f => [f.site, f.pay]));
const PAGE_SITES = new Set(READ_FEEDS.filter(f => f.page).map(f => f.site));
// Swarajya: its feed is empty and its pages are drawn by script, so once a day an AI web search lists its new
// analysis pieces (owner's shortlist, 19 Dec). ~2 cents a day.
export const SEARCH_SOURCES = Object.freeze([Object.freeze({ site: "Swarajya", domain: "swarajyamag.com", hourUtc: 13 })]);

const SCHEMA = [
  // id = hash of the link. day = India day it belongs to (its publish day, or the day we first saw it if later).
  // state: new (waiting for the check + rating) · done · skip (clean-up rule / too old) · fail (3 failed tries).
  // pay: "free" | "paid" | null (unclear). ai = {w: why, t: topic, m: minutes} once rated; score = 0-10.
  "CREATE TABLE IF NOT EXISTS reads (id TEXT PRIMARY KEY, site TEXT NOT NULL, title TEXT NOT NULL, link TEXT NOT NULL, descr TEXT, published TEXT, seen TEXT NOT NULL, day TEXT NOT NULL, pay TEXT, ai TEXT, score REAL, state TEXT NOT NULL DEFAULT 'new', tries INTEGER NOT NULL DEFAULT 0, why TEXT)",
  "CREATE INDEX IF NOT EXISTS reads_day ON reads (day, score)",
  "CREATE INDEX IF NOT EXISTS reads_state ON reads (state, published)",
  "CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT)",
];
let schemaDone = false;
export async function readsSchema(db) { if (schemaDone) return; for (const s of SCHEMA) await db.run(s); schemaDone = true; }
export function readsSchemaReset() { schemaDone = false; } // tests: a second, empty database

const getMeta = async (db, k) => (await db.all("SELECT v FROM meta WHERE k = ?", k))[0]?.v ?? null;
const setMeta = (db, k, v) => db.batch([["INSERT OR REPLACE INTO meta (k, v) VALUES (?, ?)", [k, String(v)]]]);
export const istDay = t => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(t);

// ---- reading a feed (RSS 2.0 and Atom) ---------------------------------------------------------------------
const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const unent = s => s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) => e[0] === "#"
  ? String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENT[e.toLowerCase()] ?? m);
const uncdata = s => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1");
// Tags out, entities decoded, then tags out again (Atom's type="html" titles carry escaped tags: &lt;b&gt;).
export const clean = s => unent(uncdata(String(s || "")).replace(/<[^>]+>/g, " ")).replace(/<\/?[a-z][^>]*>/gi, "").replace(/\s+/g, " ").replace(/ ([.,;:!?])/g, "$1").trim();
const tag = (xml, names) => { for (const n of names) { const m = xml.match(new RegExp(`<${n}\\b[^>]*>([\\s\\S]*?)</${n}>`, "i")); if (m) return m[1]; } return ""; };
const words = s => (s.match(/\S+/g) || []).length;

// → [{ title, link, published (ISO or null), descr (≤600 chars), words (of the full text in the feed, if any) }]
export function parseReads(xml) {
  const out = [];
  const isAtom = !/<item\b/i.test(xml) && /<entry\b/i.test(xml);
  for (const m of xml.matchAll(isAtom ? /<entry\b[\s\S]*?<\/entry>/gi : /<item\b[\s\S]*?<\/item>/gi)) {
    const x = m[0];
    const title = clean(tag(x, ["title"]));
    let link = "";
    if (isAtom) link = (x.match(/<link\b[^>]*rel=["']alternate["'][^>]*href=["']([^"']+)/i) || x.match(/<link\b[^>]*href=["']([^"']+)/i) || [])[1] || "";
    else link = clean(tag(x, ["link"])) || (x.match(/<guid\b[^>]*isPermaLink=["']true["'][^>]*>([^<]+)/i) || [])[1] || "";
    link = unent(link.trim());
    const when = clean(tag(x, isAtom ? ["published", "updated"] : ["pubDate", "dc:date", "published", "updated"]));
    const t = when ? Date.parse(when) : NaN;
    const full = clean(tag(x, ["content:encoded", "content"]));
    const descr = clean(tag(x, isAtom ? ["summary", "content"] : ["description", "content:encoded"]));
    if (!title || !/^https?:\/\//i.test(link)) continue;
    out.push({ title: title.slice(0, 300), link: link.slice(0, 600), published: Number.isFinite(t) ? new Date(t).toISOString() : null,
      descr: descr.slice(0, 600), words: words(full) });
  }
  return out;
}

// A listing page → the same shape as parseReads. Title = the link's text (or the slug) until the article is opened;
// a date in the link's text ("December 14, 2026", MiningVisuals) is used, otherwise published = null.
export function parsePage(html, base, rule) {
  const out = [], seen = new Set();
  for (const m of String(html).matchAll(/<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    let link; try { link = new URL(unent(m[1]), base).toString().replace(/\/$/, ""); } catch { continue; }
    link = link.replace(/\?.*$/, "");
    if (!rule.test(link)) continue;
    const text = clean(m[2]);
    const d = text.match(/\b(January|February|March|April|May|June|July|August|September|October|November|December) \d{1,2}, \d{4}\b/);
    const t = d ? Date.parse(d[0] + " 12:00 GMT+0530") : NaN;
    let title = text.replace(d ? d[0] : "", "").replace(/\s+/g, " ").trim();
    if (title.length < 20) title = (link.split("/").pop() || "").replace(/-\d+\.html$|\.html$/, "").replace(/-/g, " ");
    const prev = out.find(x => x.link === link);
    if (prev) { if (title.length > prev.title.length) prev.title = title.slice(0, 300); continue; }
    if (seen.size >= 60) break;
    seen.add(link);
    out.push({ title: title.slice(0, 300), link, published: Number.isFinite(t) ? new Date(t).toISOString() : null, descr: "", words: 0, page: true });
  }
  return out;
}

// A stable id from the link (tracking bits removed): two 32-bit FNV-1a hashes = 16 hex characters.
export function readId(link) {
  let u = link; try { const x = new URL(link); for (const k of [...x.searchParams.keys()]) if (/^(utm_|ref$|source$|from$)/i.test(k)) x.searchParams.delete(k); x.hash = ""; u = x.toString(); } catch {}
  let a = 2166136261, b = 5381;
  for (const c of u) { const n = c.charCodeAt(0); a = Math.imul(a ^ n, 16777619) >>> 0; b = (Math.imul(b, 33) ^ n) >>> 0; }
  return a.toString(16).padStart(8, "0") + b.toString(16).padStart(8, "0");
}

// Clean-up (owner: "anything below is left out"; these never need the AI): letters, daily round-ups, deals and
// shopping lists, quizzes, newsletters' housekeeping, podcasts/videos without text.
const SKIP = /letters? to the editor|^letters\b|reading list|weekly tidbits|quick edit|\bquiz\b|crossword|horoscope|\bdeals?\b.*\b(today|sale|off)\b|\bbest .{0,40}\b(to buy|deals|gifts?)\b|\b\d+ (things|gifts|best|products)\b|gift guide|\bsponsored\b|\bpodcast\b|\bvideo:|^watch:|\bwebinar\b|\bevent calendar\b|\bjob(s)? board\b|this week in pictures|^(bullion cues|crude check|index outlook|movers (&|and) shakers|f&o strategy|bandu|tax query|us market outlook|stock picks?|stocks to buy|big trade|mutual fund (corner|query)|investment query|technical analysis)\b|^chart of the week/i;
export const skipTitle = title => SKIP.test(title);

// Save a feed's pieces. Known ones are left alone (the first sighting decides the day).
export async function saveReads(db, site, items, now = new Date(), baseline = false) {
  await readsSchema(db);
  if (!items.length) return 0;
  const withId = items.slice(0, 120).map(it => ({ ...it, id: readId(it.link) }));
  const known = new Set();
  for (let i = 0; i < withId.length; i += 90) { // D1 takes at most 100 values per query
    const part = withId.slice(i, i + 90);
    for (const r of await db.all(`SELECT id FROM reads WHERE id IN (${part.map(() => "?").join(",")})`, ...part.map(x => x.id))) known.add(r.id);
  }
  const fresh = [], seenIds = new Set();
  for (const it of withId) { if (known.has(it.id) || seenIds.has(it.id)) continue; seenIds.add(it.id); fresh.push(it); }
  if (!fresh.length) return 0;
  const iso = now.toISOString(), oldest = now.getTime() - MAX_AGE_DAYS * 864e5;
  let added = 0;
  await db.batch(fresh.map(it => {
    const pt = it.published ? Date.parse(it.published) : NaN;
    const when = Number.isFinite(pt) && pt <= now.getTime() ? pt : now.getTime(); // no date or a future one = when we saw it
    const old = Number.isFinite(pt) && pt < oldest;
    const state = baseline || old || skipTitle(it.title) ? "skip" : "new";
    if (state === "new") added++;
    const why = baseline ? "first" : old ? "old" : state === "skip" ? "rule" : null;
    const ai = it.words >= 300 ? JSON.stringify({ fw: it.words }) : null; // words of the full text in the feed (Substack etc.)
    return ["INSERT INTO reads (id, site, title, link, descr, published, seen, day, state, why, ai) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      [it.id, site, it.title, it.link, it.descr || "", new Date(when).toISOString(), iso, istDay(new Date(when)), state, why, ai]];
  }));
  return added;
}

async function get(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT), redirect: "follow", headers: { "User-Agent": UA, Accept: "text/html,application/xhtml+xml,application/xml,application/rss+xml;q=0.9,*/*;q=0.8" } });
  return { status: res.status, ok: res.ok, text: res.ok ? await res.text() : "" };
}
export async function fetchFeed(url, f = {}) {
  const r = await get(url);
  if (!r.ok) { const e = new Error(`answered ${r.status}`); e.status = r.status; throw e; }
  return f.page ? parsePage(r.text, url, f.page) : parseReads(r.text);
}

// ---- the paywall check (the article's own page, opened once) -------------------------------------------------
// → { pay: "free" | "paid" | null, text (the article's opening, ≤1,500 chars), words (null if unknown) }
export function articleCheck(status, html) {
  if (status === 401 || status === 402) return { pay: "paid", text: "", words: null };
  if (!html) return { pay: null, text: "", words: null };
  const og = (html.match(/<meta\b[^>]*property=["']og:title["'][^>]*content=["']([^"']+)/i) || html.match(/<meta\b[^>]*content=["']([^"']+)["'][^>]*property=["']og:title["']/i) || [])[1];
  const pd = (html.match(/<meta\b[^>]*property=["']article:published_time["'][^>]*content=["']([^"']+)/i) || html.match(/"datePublished"\s*:\s*"([^"]+)"/) || [])[1];
  const pt = pd ? Date.parse(pd) : NaN;
  let body = "";
  for (const m of html.matchAll(/"articleBody"\s*:\s*"((?:[^"\\]|\\.)*)"/g)) { try { body += JSON.parse(`"${m[1]}"`) + " "; } catch {} }
  if (body.length < 400) {
    const ps = [];
    for (const m of html.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)) { const t = clean(m[1]); if (t.length >= 40) ps.push(t); }
    body = ps.join(" ");
  }
  body = clean(body);
  const free = html.match(/"isAccessibleForFree"\s*:\s*"?(true|false)"?/i);
  const lockWords = /subscribe to (read|continue)|subscribers? only|subscriber-only|premium (article|story|content)|to continue reading|already a subscriber|unlock this (article|story)|this (article|story) is for (paid )?subscribers/i.test(html);
  let pay = null;
  if (free) pay = free[1].toLowerCase() === "true" ? "free" : "paid";
  else if (lockWords && body.length < 2500) pay = "paid";
  else if (body.length >= 2500) pay = "free";
  const n = words(body);
  return { pay, text: body.slice(0, 1500), words: pay === "free" && n >= 300 ? n : null,
    title: og ? clean(og).slice(0, 300) : null, published: Number.isFinite(pt) ? new Date(pt).toISOString() : null };
}
export async function checkArticle(link) {
  try { const r = await get(link); return articleCheck(r.status, r.text); }
  catch { return { pay: null, text: "", words: null }; }
}

// ---- the score (Claude Opus) -----------------------------------------------------------------------------------
export const READS_SYSTEM = `You pick "must reads" for MKT FLASH, a site read by Indian stock market investors: analysis, explainers, research and big ideas worth an investor's time. Not news.

Score the piece from 0 to 10. 10 = a super, one-of-a-kind piece. Judge it on these ten qualities:
1. Interesting: a reader would want to read it to the end.
2. Knowledge-rich: facts, data or explanation the reader didn't have before.
3. Eye-opening: it changes how you see a company, sector, market, policy or the economy.
4. Forward-looking: it says what is coming next, not just what happened.
5. Trend-catching: it spots a shift early (a new technology, a policy turn, a move in money flows).
6. Original data or research: its own numbers, surveys, field reporting or charts, not a summary of others' work.
7. Contrarian with evidence: it challenges what most people believe and backs that up with facts.
8. Connects the dots: it links things across sectors, countries or time.
9. Expert voice: written by someone who really knows the field (practitioner, researcher, insider).
10. Clarity: it explains something complex in simple words.

Scale (the site shows 8.0+ as 3 stars, 7.0-7.9 as 2 stars, 6.0-6.9 as 1 star, below 6 is hidden):
- 8.0-10: a big idea or original insight you won't find in the news; strong on most qualities; you'd forward it to a friend.
- 7.0-7.9: a clear explainer or a well-argued view backed by facts; you learn something real.
- 6.0-6.9: a decent analysis, opinion or explainer on a topic that matters to business, the economy, markets, policy, energy, technology, science or defence, even on familiar ground.
- below 6: a plain news report (who said or did what today), a product launch or review, shopping or deals, how-to or consumer tips, celebrity, sport, health or lifestyle advice, politics with no economic or business angle, or anything with nothing to learn.
How to calibrate: the sources were hand-picked by the site owner for quality, so a typical analysis, explainer or opinion piece from them deserves 6-7, and a good one 7-8. For example, "Why does India's biggest state discom want to go public?" (a plain explainer of discom finances) ≈ 7.2; "Trade deals won't save India from the China shock, but here's what might" (an argued column with facts) ≈ 7.5; "Is the US running out of people to build datacenters?" (original research on a new bottleneck) ≈ 8.2. Judge the piece itself, not how well the title is written. Keep 8+ for the clearly special. Relevance to Indian markets, companies or policy counts in a piece's favour. A paywall never changes the score. If it repeats a story already shown today (listed below the piece), score it lower unless it adds something clearly new.

Answer with only JSON: {"score": <0-10, one decimal>, "why": "<only if score >= 6: one plain sentence, at most 22 words, on what the reader will learn or why it matters; no hype, never 'this article'>", "topic": "<only if score >= 6: 1-3 words, e.g. AI, Power, Trade, Defence, Mining, Markets, Banking, Climate>"}`;

export function readScore(text) {
  const m = String(text).match(/\{[\s\S]*\}/);
  if (!m) return null;
  let x; try { x = JSON.parse(m[0]); } catch { return null; }
  const s = Number(x?.score);
  if (!Number.isFinite(s) || s < 0 || s > 10) return null;
  const score = Math.round(s * 10) / 10;
  if (score < 6) return { score };
  return { score, w: String(x.why || "").trim().slice(0, 220), t: String(x.topic || "").trim().slice(0, 30) };
}
export async function scoreOne(client, piece, shownToday = [], model = READS_MODEL) {
  const lines = [`Source: ${piece.site}`, `Title: ${piece.title}`];
  if (piece.descr) lines.push(`Description: ${piece.descr}`);
  if (piece.text) lines.push(`Opening of the article: ${piece.text.slice(0, 1200)}`);
  if (shownToday.length) lines.push("", "Already shown today:", ...shownToday.slice(0, 30).map(t => `- ${t}`));
  const res = await client.messages.create({
    model, max_tokens: 1500, output_config: { effort: "low" },
    system: [{ type: "text", text: READS_SYSTEM, cache_control: { type: "ephemeral", ttl: "1h" } }],
    messages: [{ role: "user", content: lines.join("\n") }],
  });
  if (res.stop_reason === "refusal") return { score: 0 };
  return readScore(res.content.filter(b => b.type === "text").map(b => b.text).join(""));
}

// Stars from the score. cut = "6,7,8" (var READS_CUT): lowest score for 1, 2, 3 stars.
export function cuts(env = {}) {
  const c = String(env.READS_CUT || "6,7,8").split(",").map(Number);
  return c.length === 3 && c.every(Number.isFinite) ? c : [6, 7, 8];
}
export const starsOf = (score, c = [6, 7, 8]) => score == null ? 0 : score >= c[2] ? 3 : score >= c[1] ? 2 : score >= c[0] ? 1 : 0;

// Rate up to `n` waiting pieces, newest first. Never throws.
export async function ratePending(db, client, opts = {}) {
  const { n = RATE_PER_RUN, model = READS_MODEL, t = new Date(), check = checkArticle, c = [6, 7, 8], dayMax = RATE_DAY_MAX } = opts;
  await readsSchema(db);
  const key = `reads_ai_${istDay(t)}`;
  let used = +(await getMeta(db, key)) || 0, done = 0;
  // A few extra rows: pieces found too old when opened are dropped without the AI and don't count.
  const rows = await db.all("SELECT id, site, title, link, descr, ai FROM reads WHERE state = 'new' ORDER BY published DESC LIMIT ?", n + 6);
  let tried = 0;
  for (const r of rows) {
    if (tried >= n) break;
    if (used >= dayMax) { await setMeta(db, "reads_capped", t.toISOString()); break; }
    const art = await check(r.link);
    if (!art.pay && PAY_OF[r.site]) art.pay = PAY_OF[r.site];
    const pt = art.published ? Date.parse(art.published) : NaN;
    if (Number.isFinite(pt) && pt < t.getTime() - MAX_AGE_DAYS * 864e5) {
      await db.batch([["UPDATE reads SET state = 'skip', why = 'old' WHERE id = ?", [r.id]]]);
      continue;
    }
    if (PAGE_SITES.has(r.site) || SEARCH_SOURCES.some(s => s.site === r.site)) { // found on a page: the article's own title and date
      if (art.title) r.title = art.title.replace(/\s+[|–—-]\s+(Mint|Livemint|HBR|Harvard Business Review|Moneycontrol|MiningVisuals|Swarajya)\s*$/i, "");
      const sets = [["UPDATE reads SET title = ? WHERE id = ?", [r.title, r.id]]];
      if (Number.isFinite(pt) && pt <= t.getTime()) sets.push(["UPDATE reads SET published = ?, day = ? WHERE id = ?", [new Date(pt).toISOString(), istDay(new Date(pt)), r.id]]);
      await db.batch(sets);
      if (skipTitle(r.title)) { await db.batch([["UPDATE reads SET state = 'skip', why = 'rule' WHERE id = ?", [r.id]]]); continue; }
    }
    tried++;
    const since = new Date(t.getTime() - 24 * 3600e3).toISOString();
    const shown = (await db.all("SELECT title FROM reads WHERE state = 'done' AND score >= ? AND seen >= ? ORDER BY score DESC LIMIT 30", c[0], since)).map(x => x.title);
    let got = null, err = "";
    try { got = await scoreOne(client, { ...r, text: art.text }, shown, model); if (!got) err = "unreadable answer"; } catch (e) { err = e.message; }
    used++;
    if (got) {
      const old = r.ai ? JSON.parse(r.ai) : {};
      const mins = art.words ? Math.max(1, Math.round(art.words / 230)) : old.fw ? Math.max(1, Math.round(old.fw / 230)) : null;
      const ai = { ...(got.w ? { w: got.w } : {}), ...(got.t ? { t: got.t } : {}), ...(mins ? { m: mins } : {}) };
      await db.batch([["UPDATE reads SET state = 'done', score = ?, pay = ?, ai = ? WHERE id = ?", [got.score, art.pay, JSON.stringify(ai), r.id]]]);
      done++;
      if (got.score >= c[0]) await setMeta(db, "reads_last_shown", `${t.toISOString()}|${r.id}`);
    } else {
      await db.batch([["UPDATE reads SET tries = tries + 1, state = CASE WHEN tries + 1 >= 3 THEN 'fail' ELSE state END WHERE id = ?", [r.id]]]);
      await setMeta(db, "reads_ai_error", `${t.toISOString()} ${err.slice(0, 160)}`);
      if (/\b(401|403|credit|billing)\b/i.test(err)) break;
    }
  }
  await setMeta(db, key, used);
  if (done) await setMeta(db, "reads_last_rated", t.toISOString());
  return done;
}

// ---- the timer's job (every minute) ----------------------------------------------------------------------------
// ---- a source without a usable feed or page: one AI web search a day ----------------------------------------------
export const SEARCH_MODEL = "claude-haiku-5-5";
export const SEARCH_SYSTEM = `You list new articles from one website. Use web search (site: the given domain) to find ANALYSIS, OPINION, EXPLAINER or long-form pieces that the site published in the last 2 days on the economy, business, markets, policy, infrastructure, energy, defence, technology or science. Leave out plain news reports, live blogs, videos, galleries and anything older. Answer with only JSON: {"items": [{"title": "<the article's exact title>", "url": "<the article's own address on that domain>", "date": "<YYYY-MM-DD if known, else empty>"}]} with at most 10 items; {"items": []} if none.`;
export function readSearchList(text, domain) {
  const m = String(text).match(/\{[\s\S]*\}/);
  let x; try { x = JSON.parse(m?.[0] || ""); } catch { return []; }
  const out = [];
  for (const it of Array.isArray(x?.items) ? x.items.slice(0, 10) : []) {
    const url = String(it?.url || ""), title = clean(it?.title || "");
    let host = ""; try { host = new URL(url).hostname; } catch {}
    if (!title || !(host === domain || host.endsWith("." + domain))) continue;
    const t = /^\d{4}-\d{2}-\d{2}$/.test(it?.date || "") ? Date.parse(it.date + "T12:00:00+05:30") : NaN;
    out.push({ title: title.slice(0, 300), link: url.slice(0, 600), published: Number.isFinite(t) ? new Date(t).toISOString() : null, descr: "", words: 0, page: true });
  }
  return out;
}
export async function searchSource(client, s, t = new Date(), model = SEARCH_MODEL) {
  const res = await client.messages.create({
    model, max_tokens: 2000,
    system: SEARCH_SYSTEM,
    tools: [{ type: "web_search_20250305", name: "web_search", max_uses: 2, allowed_domains: [s.domain] }],
    messages: [{ role: "user", content: `Website: ${s.domain}\nToday (India): ${istDay(t)}` }],
  });
  return readSearchList((res.content || []).filter(b => b.type === "text").map(b => b.text).join(""), s.domain);
}

// Minute of the day mod 30 picks the sources (i, i+30, …; each read every 30 min); then up to 4 pieces are checked and rated.
export async function readsTick(db, env, t = new Date(), opts = {}) {
  const { client = null, fetch: fetchIt = fetchFeed, feeds = READ_FEEDS } = opts;
  await readsSchema(db);
  const log = { at: t.toISOString() };
  if (+(await getMeta(db, "reads_v")) !== READS_V) {   // new prompt: score the last 3 days again, once
    const from = istDay(new Date(t.getTime() - MAX_AGE_DAYS * 864e5));
    await db.batch([["UPDATE reads SET state = 'new', tries = 0 WHERE state IN ('done', 'fail') AND day >= ?", [from]]]);
    await setMeta(db, "reads_v", READS_V);
    log.rescore = from;
  }
  if (!(await getMeta(db, "reads_fix_pages"))) { // one-off (19 Dec): the first page reads scored old pieces; hide them
    await db.batch([["UPDATE reads SET state = 'skip', why = 'first' WHERE site IN ('MiningVisuals', 'Mint Lounge', 'Moneycontrol Opinion')", []]]);
    await setMeta(db, "reads_fix_pages", t.toISOString());
  }
  const slot = (t.getUTCHours() * 60 + t.getUTCMinutes()) % SLOTS;
  for (const f of feeds.filter((_, i) => i % SLOTS === slot)) {
    log.feed = (log.feed ? log.feed + ", " : "") + f.site;
    try {
      const items = await fetchIt(f.url, f);
      log.found = (log.found || 0) + items.length;
      // A listing page's first read is only a baseline: its links carry no dates, and the page shows weeks of
      // old pieces (19 Dec: MiningVisuals' 34 old charts were all scored). Only links that appear later count.
      const first = f.page && !(await db.all("SELECT 1 FROM reads WHERE site = ? LIMIT 1", f.site)).length;
      log.added = (log.added || 0) + await saveReads(db, f.site, items, t, first);
      await setMeta(db, `reads_feed_${f.site}`, `${t.toISOString()} ok ${items.length}`);
    } catch (e) {
      log.error = e.message.slice(0, 120);
      await setMeta(db, `reads_feed_${f.site}`, `${t.toISOString()} FAIL ${log.error}`).catch(() => {});
    }
  }
  if (client && t.getUTCMinutes() === 7) for (const s of opts.searchSources || SEARCH_SOURCES) {
    if (t.getUTCHours() !== s.hourUtc) continue;
    try {
      const items = await searchSource(client, s, t, opts.searchModel || env.READS_SEARCH_MODEL || SEARCH_MODEL);
      log.searched = s.site; log.found = (log.found || 0) + items.length;
      log.added = (log.added || 0) + await saveReads(db, s.site, items, t);
      await setMeta(db, `reads_feed_${s.site}`, `${t.toISOString()} ok ${items.length} (AI search)`);
    } catch (e) { await setMeta(db, `reads_feed_${s.site}`, `${t.toISOString()} FAIL ${e.message.slice(0, 120)}`).catch(() => {}); }
  }
  if (client) try {
    log.rated = await ratePending(db, client, { t, model: env.READS_MODEL || READS_MODEL, c: cuts(env), check: opts.check || checkArticle, dayMax: +env.READS_DAY_MAX || RATE_DAY_MAX });
  } catch (e) { log.aiError = e.message.slice(0, 160); }
  return log;
}

// ---- the page's question ----------------------------------------------------------------------------------------
// GET /reads?d=YYYY-MM-DD (default: the newest day with picks) →
//   { day, items: [{ id, site, title, link, published, pay, score, stars, w, t, m }], days: [[day, picks, threeStar]], cut, updated }
export async function readsAnswer(db, params, env = {}) {
  await readsSchema(db);
  const c = cuts(env);
  // ?last=1: only "when did the newest pick appear" (the main page's dot on the Must read button; tiny answer).
  if (params.has("last")) return { last: await getMeta(db, "reads_last_shown") };
  const days = (await db.all("SELECT day, COUNT(*) AS n, SUM(CASE WHEN score >= ? THEN 1 ELSE 0 END) AS top FROM reads WHERE state = 'done' AND score >= ? GROUP BY day ORDER BY day DESC LIMIT 400", c[2], c[0]))
    .map(r => [r.day, r.n, r.top || 0]);
  const want = params.get("d");
  const day = /^\d{4}-\d{2}-\d{2}$/.test(want || "") ? want : days[0]?.[0] || istDay(new Date());
  const items = (await db.all("SELECT id, site, title, link, published, pay, score, ai FROM reads WHERE day = ? AND state = 'done' AND score >= ? ORDER BY score DESC, published DESC LIMIT 100", day, c[0]))
    .map(r => { const a = r.ai ? JSON.parse(r.ai) : {}; return { id: r.id, site: r.site, title: r.title, link: r.link, published: r.published, pay: r.pay, score: r.score, stars: starsOf(r.score, c), w: a.w || "", t: a.t || "", m: a.m || null }; });
  const waiting = (await db.all("SELECT COUNT(*) AS n FROM reads WHERE state = 'new'"))[0]?.n || 0;
  return { day, today: istDay(new Date()), items, days, cut: c, waiting, sources: READ_FEEDS.length + SEARCH_SOURCES.length, updated: await getMeta(db, "reads_last_rated") };
}
// For checks (no secrets): counts, each feed's last read, last AI error.
export async function readsStatus(db) {
  await readsSchema(db);
  const n = (await db.all("SELECT state, COUNT(*) AS n FROM reads GROUP BY state")).reduce((o, r) => (o[r.state] = r.n, o), {});
  const shown = (await db.all("SELECT COUNT(*) AS n FROM reads WHERE state = 'done' AND score >= 6"))[0].n;
  const m = Object.fromEntries((await db.all("SELECT k, v FROM meta WHERE k LIKE 'reads_%' ORDER BY k")).map(r => [r.k, r.v]));
  const recent = (await db.all("SELECT score, site, title FROM reads WHERE state = 'done' ORDER BY rowid DESC LIMIT 40")).map(r => [r.score, r.site, r.title.slice(0, 90)]);
  return { ...n, shown, ...m, recent };
}
