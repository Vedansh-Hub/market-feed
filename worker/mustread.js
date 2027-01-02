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
export const RATE_DAY_MAX = 600;   // cost guard: Opus scores a day at most (≈ $0.002 each at batch price; was 300 before the site sweep)
// The chain (owner, 20 Dec): whole-site pages → Haiku sifts titles → Opus scores (batch, half price) → Sonnet writes
// 3-5 key points for every starred piece (batch). Hand-picked feed sources skip the Haiku step.
export const SIFT_MODEL = "claude-haiku-5-5";
export const BULLET_MODEL = "claude-sonnet-5-5";
export const SIFT_DAY_MAX = 2000;  // Haiku calls a day (≤40 titles each ≈ 80,000 titles; owner: "limit not necessary, I will add 100s of sources"; only a runaway guard)
const SIFT_SIZE = 40;       // titles per Haiku call
export const BULLET_DAY_MAX = 250; // Sonnet key-point sets a day
// The second look (owner, 27 Dec): a FREE piece whose opening scores WHOLE_FROM or more is scored again on its whole text,
// and that score counts. Test: 12 of 60 pieces got other stars, all with an opening of 5.6+ (test/ai-reads-whole-test.mjs).
export const WHOLE_FROM = 5.5;
export const WHOLE_DAY_MAX = 200;  // second looks a day (≈ $0.0046 each, ~60-80 on a weekday)
const WHOLE_CHARS = 20000;  // of the article, as in the test
const WHOLE_WAIT_H = 3;     // no answer by then = the opening's score stands
const PREP_PER_RUN = 6;     // article pages opened a minute (paywall check, opening text) before the batch
const BATCH_MAX = 100;      // requests per batch
const MAX_AGE_DAYS = 3;     // pieces older than this when first seen are stored but never rated
// Raise READS_V when READS_SYSTEM changes: pieces of the last 3 days are scored again once (owner, 19 Dec:
// the first prompt was far too strict, 8 of 58 passed).
export const READS_V = 2;
const SLOTS = 30;           // minute of the day mod 30 → sources i, i+30, … are read: each source every 30 minutes

// The owner's shortlist (19 Dec), feeds found by the 19 Dec probe (test/reads-probe-result*.md on the probe branch).
// Google News' public search feed for one site (q = "site:host[/path]"), the last 2 days, Indian edition.
export const gnewsUrl = q => `https://news.google.com/rss/search?q=${encodeURIComponent(q + " when:2d").replace(/%20/g, "+")}&hl=en-IN&gl=IN&ceid=IN:en`;
export const isGnews = link => /^https:\/\/news\.google\.com\//.test(String(link || ""));
// Bing News' public RSS for one site (works from Cloudflare; Google News answers it 503). Its links carry the real
// article address (url=…), which is what we store.
export const bingUrl = q => `https://www.bing.com/news/search?q=${encodeURIComponent(q)}&format=rss`;
export function parseBing(xml) {
  const out = [];
  for (const m of String(xml).matchAll(/<item\b[\s\S]*?<\/item>/gi)) {
    const x = m[0], title = clean(tag(x, ["title"])), raw = unent(clean(tag(x, ["link"])));
    let link = raw; try { const u = new URL(raw); if (u.searchParams.get("url")) link = u.searchParams.get("url"); } catch {}
    const t = Date.parse(clean(tag(x, ["pubDate"])));
    if (!title || !/^https?:\/\//.test(link) || words(title) < 5) continue;
    out.push({ title: title.slice(0, 300), link: link.slice(0, 600), published: Number.isFinite(t) ? new Date(t).toISOString() : null, descr: clean(tag(x, ["description"])).slice(0, 600), words: 0 });
  }
  return out;
}
import { OWN_WORDS } from "./ownwords.js";
import { cleanAuthor, pageAuthor } from "./author.js";
import { SEED_21DEC } from "./reads-seed.js";
import { pageData } from "./rate.js";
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
  // Owner, 20 Dec: "lots of good stories sit on FT's home page". FT's pages block our reader, but each section has its
  // own feed (?format=rss, same as FT Opinion). These are news-heavy, so like the whole-site pages they go through
  // Haiku's title check first (sift) and links the live feed already gave us are dropped. One name on the page.
  ...["https://www.ft.com/?format=rss", "https://www.ft.com/world?format=rss", "https://www.ft.com/companies?format=rss",
    "https://www.ft.com/markets?format=rss", "https://www.ft.com/technology?format=rss", "https://www.ft.com/climate-capital?format=rss",
    "https://www.ft.com/world/asia-pacific/india?format=rss"].map(url => ({ site: "Financial Times", url, pay: "paid", sift: true })),
  // Swarajya (owner's shortlist): its RSS is empty and its pages are drawn by script, but its Google news sitemap lists
  // every story with title + time (20 Dec; replaced the once-a-day AI web search, which had not run yet).
  { site: "Swarajya", url: "https://swarajyamag.com/news_sitemap.xml", sitemap: true, sift: true },
  // Down To Earth (owner, 23 Dec): climate, water, farming, energy and policy. Its RSS feed lists only the
  // newest story or two and is often empty (23 Dec), so its Google news sitemap is read: every story of the last 2-3 days
  // with its time. Plenty of daily news in it (weather, wildlife, health), so Haiku's strict title check comes first.
  { site: "Down To Earth", url: "https://www.downtoearth.org.in/news_sitemap.xml", sitemap: true, sift: true },
  // Industry Outlook (owner, 24 Dec): trade magazine (manufacturing, machinery, energy, defence), ~5-6 a day. Mostly plain
  // news and some filler ("5 Best Places to Buy Bolts Online"), so Haiku's strict title check comes first.
  { site: "Industry Outlook", url: "https://www.theindustryoutlook.com/rss.xml", sift: true },
  // (20 Dec: Mining.com, Moneycontrol, Financial Express, Indian Express and ETAuto were added here through Google News,
  // which then refused Cloudflare's servers (503). Mining.com, Indian Express and Financial Express went into the LIVE feed
  // instead (owner: "these belong to the live feed"); Moneycontrol and ETAuto wait for the owner's pick.)
].map(Object.freeze));
const PAY_OF = Object.fromEntries(READ_FEEDS.filter(f => f.pay).map(f => [f.site, f.pay]));
const PAGE_SITES = new Set(READ_FEEDS.filter(f => f.page).map(f => f.site));
// Sources read only by a once-a-day AI web search (Swarajya moved to its news sitemap, 20 Dec). The same search
// is the LAST fallback for a source whose own reads AND its Google News list both fail (see `fallback`).
export const SEARCH_SOURCES = Object.freeze([ // owner, 20 Dec: sites that block us everywhere = AI search, Insights only
  // owner, 21 Dec: 3 times a day (9:37 AM, 1:37 PM, 6:37 PM IST) instead of once, so pieces arrive the same morning/afternoon
  // Moneycontrol removed 21 Dec (owner): Claude's web search refuses moneycontrol.com ("domains are not accessible").
  { site: "ETAuto", domain: "auto.economictimes.indiatimes.com", hourUtc: [4, 8, 13] },
].map(Object.freeze));

// Whole-site sweep (owner, 20 Dec: "read everything ... we don't leave anything"): the home and section pages of
// every live-feed site. Article links the live feed already gave us are dropped (the archive's `items`), the rest
// go through Haiku (title: analysis or plain news?) before Opus. Each page is read every 30 minutes; a site's first
// read is only a baseline. Probe: test/offfeed-result.md on branch claude/reads-probe-4 (from GitHub; some pages
// that showed no links there may read differently from Cloudflare: /reads/status shows each page's count).
export const SWEEP_SITES = Object.freeze([
  { site: "Business Today", pages: ["https://www.businesstoday.in/", "https://www.businesstoday.in/latest/economy", "https://www.businesstoday.in/latest/corporate", "https://www.businesstoday.in/opinion", "https://www.businesstoday.in/magazine"] },
  { site: "Livemint", pages: ["https://www.livemint.com/", "https://www.livemint.com/economy", "https://www.livemint.com/companies", "https://www.livemint.com/industry"] },
  { site: "Business Standard", pages: ["https://www.business-standard.com/", "https://www.business-standard.com/economy", "https://www.business-standard.com/companies", "https://www.business-standard.com/industry"] },
  { site: "ET Now", pages: ["https://www.etnownews.com/", "https://www.etnownews.com/economy", "https://www.etnownews.com/companies"] },
  { site: "NDTV Profit", pages: ["https://www.ndtvprofit.com/", "https://www.ndtvprofit.com/economy-finance", "https://www.ndtvprofit.com/business"] },
  { site: "CNBC", pages: ["https://www.cnbc.com/world/"] },
  { site: "Economic Times", pages: ["https://economictimes.indiatimes.com/", "https://economictimes.indiatimes.com/news/economy", "https://economictimes.indiatimes.com/industry"] },
  { site: "BusinessLine", pages: ["https://www.thehindubusinessline.com/", "https://www.thehindubusinessline.com/economy/", "https://www.thehindubusinessline.com/companies/"] },
  { site: "The Hindu Business", pages: ["https://www.thehindu.com/business/", "https://www.thehindu.com/business/Industry/", "https://www.thehindu.com/business/Economy/"] },
  { site: "CNBC-TV18", pages: ["https://www.cnbctv18.com/", "https://www.cnbctv18.com/business/", "https://www.cnbctv18.com/economy/"] },
  { site: "Times of India Business", pages: ["https://timesofindia.indiatimes.com/business", "https://timesofindia.indiatimes.com/blogs/business/"] },
  { site: "ThePrint", pages: ["https://theprint.in/category/economy/", "https://theprint.in/category/defence/"] },
  { site: "Inc42", pages: ["https://inc42.com/", "https://inc42.com/features/"] },
  { site: "MediaNama", pages: ["https://www.medianama.com/"] },
  { site: "Mercom India", pages: ["https://www.mercomindia.com/"] },
  { site: "PV Magazine India", pages: ["https://www.pv-magazine-india.com/"] },
  { site: "Renewable Watch", pages: ["https://renewablewatch.in/", "https://renewablewatch.in/category/interviews/"] },
  { site: "Powerline", pages: ["https://powerline.net.in/"] },
  { site: "Indian Infrastructure", pages: ["https://indianinfrastructure.com/", "https://indianinfrastructure.com/category/interviews/"] },
  { site: "T&D India", pages: ["https://www.tndindia.com/"] },
  { site: "India Mining Review", pages: ["https://www.indiaminingreview.com/"] },
  { site: "Mining Technology", pages: ["https://www.mining-technology.com/"] }, // its features feed is a source too: same name, one row on the page
  { site: "ETEnergyWorld", pages: ["https://energy.economictimes.indiatimes.com/"] },
  { site: "ETBFSI", pages: ["https://bfsi.economictimes.indiatimes.com/"] },
  { site: "ETInfra", pages: ["https://infra.economictimes.indiatimes.com/"] },
  { site: "ETGovernment", pages: ["https://government.economictimes.indiatimes.com/"] },
  { site: "Defense News", pages: ["https://www.defensenews.com/"] },
].map(x => Object.freeze({ ...x, pages: Object.freeze(x.pages) })));
// One entry per page (each read every 30 minutes, after the feeds' own slots).
const SWEEP_PAGES = SWEEP_SITES.flatMap(s => s.pages.map(url => Object.freeze({ site: s.site, url, sweep: true })));
for (const s of SWEEP_SITES) { if (s.pay) PAY_OF[s.site] = s.pay; PAGE_SITES.add(s.site); }
export const allSources = () => [...new Set([...READ_FEEDS.map(f => f.site), ...SEARCH_SOURCES.map(s => s.site), ...SWEEP_SITES.map(s => s.site)])];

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
// Added 20 Dec (the chain): txt = the article's opening (kept for the Opus batch), bst = key-points state
// (null = not asked · ready · b:<batch id> · done · prev (from the free preview) · none · fail), full = article text waiting for Sonnet, bul = key points (JSON).
// Added 21 Dec (owner's marks): own = the owner's own stars (0 = hidden, 1-3), wins over the score; owna = when
// (au, 25 Dec = who wrote it, from the feed or the article page; for share pictures.)
// marked (newest marks become Opus's examples); ownr = the owner's reason for hiding, if given.
const COLUMNS = ["txt TEXT", "bst TEXT", "full TEXT", "bul TEXT", "own INTEGER", "owna TEXT", "ownr TEXT", "au TEXT"];
export async function readsSchema(db) {
  if (schemaDone) return;
  for (const s of SCHEMA) await db.run(s);
  const have = new Set((await db.all("PRAGMA table_info(reads)")).map(r => r.name));
  for (const c of COLUMNS) if (!have.has(c.split(" ")[0])) await db.run(`ALTER TABLE reads ADD COLUMN ${c}`);
  await db.run("CREATE INDEX IF NOT EXISTS reads_bst ON reads (bst)");
  await db.run("CREATE INDEX IF NOT EXISTS reads_owna ON reads (owna)");
  schemaDone = true;
}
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
    const by = [...x.matchAll(/<(dc:creator|author)\b[^>]*>([\s\S]*?)<\/\1>/gi)].map(a => tag(a[2], ["name"]) || a[2]); // Atom: <author><name>
    out.push({ title: title.slice(0, 300), link: link.slice(0, 600), published: Number.isFinite(t) ? new Date(t).toISOString() : null,
      descr: descr.slice(0, 600), words: words(full), ...(by.length ? { by } : {}) });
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

// A whole-site page (home / section) → article links on the same site: link text 30-220 characters and an
// address that reads like a story (a part with 3+ hyphens). Photo/video/live/sport/lifestyle sections are left out.
const SWEEP_SKIP = /\/(photos?|photo-?gallery|gallery|videos?|video-news|web-?stories|webstories|visual-?stories|shorts|podcasts?|live|live-?blog|liveblog|live-?updates|sports?|cricket|football|entertainment|bollywood|movies?|tv|celebrity|lifestyle|fashion|beauty|travel|food|recipes?|astrology|horoscope|religion|relationships?|parenting|health-?fitness|wellness|education|jobs?|careers?|games?|quiz|puzzles?|tags?|topics?|author|authors|profile|newsletters?|subscribe|events?|awards?|brand-?(post|connect|stories)|spotlight|sponsored|partner-?content|press-?release)(\/|$)|live-?updates?|-live-|\/amp\/|[?&]utm_/i;
export function parseSweep(html, base) {
  let host; try { host = new URL(base).host.replace(/^www\./, "").split(".").slice(-2).join("."); } catch { return []; }
  const out = [], seen = new Set();
  for (const m of String(html).matchAll(/<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    let u; try { u = new URL(unent(m[1]), base); } catch { continue; }
    if (!/^https?:$/.test(u.protocol) || !u.host.replace(/^www\./, "").endsWith(host)) continue;
    const link = u.origin + u.pathname;
    if (SWEEP_SKIP.test(u.pathname)) continue;
    const longest = u.pathname.split("/").reduce((a, b) => b.length > a.length ? b : a, "");
    if ((longest.match(/-/g) || []).length < 3) continue;
    const title = clean(m[2]);
    if (title.length < 30 || title.length > 220) continue;
    const k = link.replace(/\/$/, "").toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({ title: title.slice(0, 300), link: link.slice(0, 600), published: null, descr: "", words: 0, page: true });
    if (out.length >= 80) break;
  }
  return out;
}
// Google News list → the same shape as parseReads. Titles end with " - <site>" (cut off); its description is only a
// link, so none is kept. Tag pages, "Page 26" listings and other non-articles are dropped (job ads etc.: Haiku).
const GN_JUNK = /%20|\bpage \d+\b|^more from\b|ecosystem profile|^datalabs by\b|^(opinion|latest news|news)\b.*\|/i;
export function parseGnews(xml) {
  const out = [];
  for (const m of String(xml).matchAll(/<item\b[\s\S]*?<\/item>/gi)) {
    const x = m[0], src = clean(tag(x, ["source"]));
    let title = clean(tag(x, ["title"]));
    if (src && title.endsWith(" - " + src)) title = title.slice(0, -(src.length + 3)).trim();
    const link = unent(clean(tag(x, ["link"])).trim()), t = Date.parse(clean(tag(x, ["pubDate"])));
    if (!title || !/^https?:\/\//.test(link) || words(title) < 5 || GN_JUNK.test(title) || title === src) continue;
    out.push({ title: title.slice(0, 300), link: link.slice(0, 600), published: Number.isFinite(t) ? new Date(t).toISOString() : null, descr: "", words: 0 });
  }
  return out;
}
// A Google news sitemap (<news:title>, <news:publication_date>) → the same shape. Stories the site itself labels
// "News Brief" are plain news: left out (why "brief").
export function parseNewsSitemap(xml) {
  const out = [];
  for (const m of String(xml).matchAll(/<url\b[\s\S]*?<\/url>/gi)) {
    const x = m[0], link = unent(clean(tag(x, ["loc"]))), title = clean(tag(x, ["news:title"]));
    const t = Date.parse(clean(tag(x, ["news:publication_date"]))), kw = clean(tag(x, ["news:keywords"]));
    if (!title || !/^https?:\/\//.test(link)) continue;
    out.push({ title: title.slice(0, 300), link: link.slice(0, 600), published: Number.isFinite(t) ? new Date(t).toISOString() : null,
      descr: "", words: 0, ...(/\bnews brief\b/i.test(kw) ? { why: "brief" } : {}) });
    if (out.length >= 120) break;
  }
  return out;
}

// Did the live feed already give us this article? Links (and long story numbers, and titles) of the last 4 days of
// the archive's `items` table, loaded at most every 5 minutes, only when there's something new to check.
const linkKey = u => { try { const x = new URL(u); return (x.host.replace(/^www\./, "") + x.pathname).replace(/\/+$/, "").replace(/\.(cms|ece|html?)$/, "").toLowerCase(); } catch { return ""; } };
const numOf = u => (/(\d{6,})/.exec(u) || [])[1] || "";
const titleKey = t => String(t || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().slice(0, 60);
let feedCache = { at: 0, links: null, nums: null, titles: null };
export function feedCacheReset() { feedCache = { at: 0, links: null, nums: null, titles: null }; }
export async function feedKnown(db, t = new Date()) {
  if (feedCache.links && t.getTime() - feedCache.at < 5 * 60e3) return feedCache;
  const links = new Set(), nums = new Set(), titles = new Set();
  try {
    const rows = await db.all("SELECT json_extract(json, '$.link') AS l, json_extract(json, '$.title') AS ti FROM items WHERE published >= ?", new Date(t.getTime() - 4 * 864e5).toISOString());
    for (const r of rows) { if (r.l) { links.add(linkKey(r.l)); const n = numOf(r.l); if (n) nums.add(n); } if (r.ti) titles.add(titleKey(r.ti)); }
  } catch {} // no archive table (tests, a fresh database): nothing is known
  feedCache = { at: t.getTime(), links, nums, titles };
  return feedCache;
}
export const inFeed = (k, it) => k.links.has(linkKey(it.link)) || (numOf(it.link) && k.nums.has(numOf(it.link))) || k.titles.has(titleKey(it.title));

// A stable id from the link (tracking bits removed): two 32-bit FNV-1a hashes = 16 hex characters.
export function readId(link) {
  let u = link; try { const x = new URL(link); for (const k of [...x.searchParams.keys()]) if (/^(utm_|ref$|source$|from$)/i.test(k)) x.searchParams.delete(k); x.hash = ""; u = x.toString(); } catch {}
  let a = 2166136261, b = 5381;
  for (const c of u) { const n = c.charCodeAt(0); a = Math.imul(a ^ n, 16777619) >>> 0; b = (Math.imul(b, 33) ^ n) >>> 0; }
  return a.toString(16).padStart(8, "0") + b.toString(16).padStart(8, "0");
}

// Clean-up (owner: "anything below is left out"; these never need the AI): letters, daily round-ups, deals and
// shopping lists, quizzes, newsletters' housekeeping, podcasts/videos without text.
const SKIP = /letters? to the editor|^letters\b|reading list|weekly tidbits|quick edit|\bquiz\b|crossword|horoscope|\bdeals?\b.*\b(today|sale|off)\b|\bbest .{0,40}\b(to buy|deals|gifts?)\b|\b\d+ (things|gifts|best|products)\b|gift guide|\bsponsored\b|\bpodcast\b|\bvideo:|^watch:|\bwebinar\b|\bevent calendar\b|\bjob(s)? board\b|this week in pictures|^(bullion cues|crude check|index outlook|movers (&|and) shakers|f&o strategy|bandu|tax query|us market outlook|stock picks?|stocks to buy|big trade|mutual fund (corner|query)|investment query|technical analysis)\b|^chart of the week|^daily weather tracker\b|^simply put:/i; // last two: Down To Earth's weather log and cartoons
// Not in English (owner, 21 Dec: Hindi pieces from Business Today's site): a title with Indian-script words.
const NOT_ENGLISH = /[\u0900-\u0DFF]{2,}/;
export const skipTitle = title => SKIP.test(title) || NOT_ENGLISH.test(title);

// Save a feed's pieces. Known ones are left alone (the first sighting decides the day).
// sift = whole-site pieces: they wait for Haiku's title check (state "sift") before the usual "new";
// sift "lenient" = analysis feeds/pages: Haiku's lenient check with the description (state "siftl").
// A NEW source's first day (owner, 20 Dec): only pieces published that same IST day count; anything earlier is
// "old". From its second day the normal 3-day rule applies. meta "reads_start_<site>" = the IST day the source was
// first read ("-" = it was already being read before this rule).
const startCache = new WeakMap(); // db → Map(site → start)
export async function siteStart(db, site, now = new Date()) {
  if (!startCache.has(db)) startCache.set(db, new Map());
  const cache = startCache.get(db);
  if (cache.has(site)) return cache.get(site);
  const k = `reads_start_${site}`;
  let v = await getMeta(db, k);
  if (v == null) {
    const had = (await db.all("SELECT 1 AS x FROM reads WHERE site = ? LIMIT 1", site)).length > 0;
    v = had ? "-" : istDay(now);
    await setMeta(db, k, v);
  }
  cache.set(site, v);
  return v;
}
// true when a piece published at ms `pt` is too old for this source on `now`.
async function tooOld(db, site, pt, now) {
  if (!Number.isFinite(pt)) return false;
  if (pt < now.getTime() - MAX_AGE_DAYS * 864e5) return true;
  const today = istDay(now);
  return (await siteStart(db, site, now)) === today && istDay(new Date(pt)) < today;
}

export async function saveReads(db, site, items, now = new Date(), baseline = false, sift = false) {
  await readsSchema(db);
  if (!items.length) return 0;
  const firstDay = (await siteStart(db, site, now)) === istDay(now);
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
    const old = Number.isFinite(pt) && (pt < oldest || (firstDay && istDay(new Date(pt)) < istDay(now)));
    const state = baseline || old || it.why || skipTitle(it.title) ? "skip" : sift === "lenient" ? "siftl" : sift ? "sift" : "new";
    if (state !== "skip") added++;
    const why = baseline ? "first" : old ? "old" : it.why || (state === "skip" ? "rule" : null);
    const ai = it.words >= 300 ? JSON.stringify({ fw: it.words }) : null; // words of the full text in the feed (Substack etc.)
    return ["INSERT INTO reads (id, site, title, link, descr, published, seen, day, state, why, ai, au) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      [it.id, site, it.title, it.link, it.descr || "", new Date(when).toISOString(), iso, istDay(now), state, why, ai, cleanAuthor(it.by || "", site) || null]];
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
  return f.bing ? parseBing(r.text) : f.gnews ? parseGnews(r.text) : f.sitemap ? parseNewsSitemap(r.text) : f.sweep ? parseSweep(r.text, url) : f.page ? parsePage(r.text, url, f.page) : parseReads(r.text);
}

// The article's text: JSON-LD articleBody, else its paragraphs (≥40 characters each), else the page's own data
// (ET's sector sites have neither: until 27 Dec their pieces were scored on the title alone and got no key points).
export function bodyOf(html) {
  let body = "";
  for (const m of String(html).matchAll(/"articleBody"\s*:\s*"((?:[^"\\]|\\.)*)"/g)) { try { body += JSON.parse(`"${m[1]}"`) + " "; } catch {} }
  if (body.length < 400) {
    const ps = [];
    for (const m of String(html).matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)) { const t = clean(m[1]); if (t.length >= 40) ps.push(t); }
    body = ps.join(" ");
  }
  if (body.length < 500) { const d = pageData(String(html)); if (d.length > body.length) body = d; }
  return clean(body);
}
// For the key points: the whole text (≤12,000 characters ≈ 2,500 words). "" when the page can't be read.
const POINTS_CHARS = 12000;
export async function fetchArticleText(link, max = POINTS_CHARS) {
  try { const r = await get(link); return r.ok ? bodyOf(r.text).slice(0, max) : ""; } catch { return ""; }
}
// ---- the paywall check (the article's own page, opened once) -------------------------------------------------
// → { pay: "free" | "paid" | null, text (the article's opening, ≤1,500 chars), words (null if unknown) }
export function articleCheck(status, html, site = "") {
  if (status === 401 || status === 402) return { pay: "paid", text: "", words: null };
  if (!html) return { pay: null, text: "", words: null };
  const og = (html.match(/<meta\b[^>]*property=["']og:title["'][^>]*content=["']([^"']+)/i) || html.match(/<meta\b[^>]*content=["']([^"']+)["'][^>]*property=["']og:title["']/i) || [])[1];
  const pd = (html.match(/<meta\b[^>]*property=["']article:published_time["'][^>]*content=["']([^"']+)/i) || html.match(/"datePublished"\s*:\s*"([^"]+)"/) || [])[1];
  const pt = pd ? Date.parse(pd) : NaN;
  const body = bodyOf(html);
  const free = html.match(/"isAccessibleForFree"\s*:\s*"?(true|false)"?/i);
  const lockWords = /subscribe to (read|continue)|subscribers? only|subscriber-only|premium (article|story|content)|to continue reading|already a subscriber|unlock this (article|story)|this (article|story) is for (paid )?subscribers/i.test(html);
  let pay = null;
  if (free) pay = free[1].toLowerCase() === "true" ? "free" : "paid";
  else if (lockWords && body.length < 2500) pay = "paid";
  else if (body.length >= 2500) pay = "free";
  const n = words(body);
  return { pay, text: body.slice(0, 1500), words: pay === "free" && n >= 300 ? n : null,
    title: og ? clean(og).slice(0, 300) : null, published: Number.isFinite(pt) ? new Date(pt).toISOString() : null, au: pageAuthor(html, site) };
}
export async function checkArticle(link, site = "") {
  try { const r = await get(link); return articleCheck(r.status, r.text, site); }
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

Answer with only JSON: {"score": <0-10, one decimal>, "why": "<only if score >= 6: one plain sentence, at most 22 words, on what the reader will learn or why it matters; no hype, never 'this article'; in your own words, never a phrase copied from the title, description or article>", "topic": "<only if score >= 6: 1-3 words, e.g. AI, Power, Trade, Defence, Mining, Markets, Banking, Climate>"}`;

// The stricter 1-star rule tried on 21 Dec (test/ai-reads-1star-test.mjs): it hid half of what the owner dropped but
// also half of what they kept, and pulled most 2-star picks down to 1. NOT used; kept for a later test.
export const READS_SYSTEM_STRICT = `You pick "must reads" for MKT FLASH, a site read by Indian stock market investors: analysis, explainers, research and big ideas worth an investor's time. Not news.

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
- 6.0-6.9: a solid piece on business, the economy, markets, policy, energy, technology, science or defence that gives an investor at least ONE thing the day's headlines don't: its own data or numbers, a clear argument backed by facts, expert or insider knowledge, or a link between separate events. A competent piece on familiar ground with none of these is below 6.
- below 6: a plain news report (who said or did what today), even with a few lines of background or "what it means" added (a regulator's move, a company's plan, fund flows, a market or crypto outlook, an outage, a court ruling); a recap of a known event; an interview or quote story where an executive, fund manager or official mostly gives views or an outlook; a generic essay ("the way to…", "how India can…", "a test for 2027", "X needs to…") with no new facts and no sharp argument; a social or workplace trend story with no investing angle; a product launch or review, shopping or deals, how-to or consumer tips, celebrity, sport, health or lifestyle advice, politics with no economic or business angle; a piece not in English; or anything with nothing to learn.
How to calibrate: the sources were hand-picked by the site owner for quality, so a real analysis or explainer from them that teaches something deserves 6-7, and a good one 7-8; a news story written up as analysis deserves 5-5.9. The owner's own marks (when listed below these rules) show their taste: follow them. For example, "Why does India's biggest state discom want to go public?" (a plain explainer of discom finances) ≈ 7.2; "Trade deals won't save India from the China shock, but here's what might" (an argued column with facts) ≈ 7.5; "Is the US running out of people to build datacenters?" (original research on a new bottleneck) ≈ 8.2. Judge the piece itself, not how well the title is written. Keep 8+ for the clearly special. Relevance to Indian markets, companies or policy counts in a piece's favour. A paywall never changes the score. If it repeats a story already shown today (listed below the piece), score it lower unless it adds something clearly new.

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
// The owner's newest marks as examples for Opus (21 Dec, like the live feed's Important flags): one line each, after the
// fixed rules, in the cached part. ON since 21 Dec evening (owner: "all my clicks go to the AI, acting from the next
// day"): only marks made BEFORE today's IST midnight count, so a day's ratings use a fixed set and the owner can judge
// each day against the last. Var READS_TEACH="0" = pause. (Test 21 Dec, 88 marks: little separation, lowered some 2-star picks.)
export const EXAMPLES_MAX = 120;
const MARK_WORD = ["HIDDEN", "1 STAR", "2 STARS", "3 STARS"];
export function examplesText(rows) {
  if (!rows?.length) return "";
  return ["The site owner's own marks on recent pieces. They show their taste for similar pieces; every piece is still judged by itself. HIDDEN = not worth showing; STARS = what it deserves:",
    ...rows.map(r => `- ${MARK_WORD[Math.max(0, Math.min(3, r.own))]}${r.own === 0 && r.ownr ? ` (${r.ownr})` : ""}: ${r.site} · ${r.title}`)].join("\n");
}
export const dayStartIst = t => new Date(`${istDay(t)}T00:00:00+05:30`).toISOString();
export async function teachRows(db, n = EXAMPLES_MAX, t = null) {
  const cut = t ? dayStartIst(t) : "9999";
  try { return await db.all("SELECT site, title, own, ownr FROM reads WHERE own IS NOT NULL AND owna < ? ORDER BY owna DESC LIMIT ?", cut, n); } catch { return []; }
}
// The taste guide (owner, 21 Dec: "it should just learn patterns"): every night after IST midnight Opus reads ALL the
// owner's marks made before that midnight once and writes a short guide of the patterns (table reads_guide, every version
// kept, readable in the Console). Scoring then gets that guide + the newest TEACH_RECENT marks, not hundreds of raw lines.
export const TEACH_RECENT = 20, TASTE_MARKS = 400;
// Owner, 27 Dec: moved again, to Monday 4 Jan. Owner, 22 Dec: moved to Monday 28 Dec (more time to rate). Owner, 21 Dec evening: "start from the next day, so I get time to go through 100s of articles" (rating 17-22 Dec first).
// No guide and no flags in the scoring before this IST day; the first guide is written just after its midnight.
// Var READS_TEACH_FROM (YYYY-MM-DD) moves it.
export const TEACH_FROM = "2027-01-04";
// Owner, 27 Dec: the AI's own judgement comes first; what we give it are only extra checks, for any piece, and they must stay short.
export const TASTE_WRITER = `You keep the "taste guide" for Insights, a page on MKT FLASH (a site for Indian stock market investors) that lists analysis worth reading, not news. Another AI reads this guide before it scores every new piece 0-10 (6-6.9 = 1 star, 7-7.9 = 2 stars, 8+ = 3 stars, below 6 = not shown). That AI has judgement of its own and uses it first. The guide only adds what it could not know by itself: where this owner's taste differs from what a sensible reader would expect. It is never a complete rule book.

You get the scoring rules, the current guide (if any) and the site owner's own marks: for each piece the stars the owner gave (HIDDEN = should not have been shown) and the score the AI had given before. Rewrite the WHOLE guide:
- Look for the patterns behind the marks, above all where the AI's score and the owner disagree. One mark alone is not a pattern: leave it out unless several point the same way. If the marks are few or mixed, say what is still unclear instead of guessing.
- Write each lesson as a general check for a kind of piece, with the reason behind it, so that it also helps with pieces nobody has seen yet. Never repeat what the scoring rules already say or what any good judge would do anyway.
- A source alone never decides a score: every piece is judged by itself. Name a source only when many marks show the same thing about it, as a hint to look closer.
- No lists of past titles, no names of single companies.
- Keep it short. Before adding a check, see whether an existing one can be sharpened, joined with another or dropped. Drop what the marks no longer support.
- Plain text, short bullets under three headings: Score higher than you might, Score lower than you might, Tricky or still unclear. At most 400 words. Write only the guide.`;
async function tasteTable(db) {
  await db.run("CREATE TABLE IF NOT EXISTS reads_guide (v INTEGER PRIMARY KEY AUTOINCREMENT, day TEXT, at INTEGER, model TEXT, text TEXT, marks INTEGER, note TEXT)");
}
// The guide in force on the IST day of t (the newest one written on or before that day).
export async function tasteGuide(db, t = new Date()) {
  try { await tasteTable(db); return (await db.all("SELECT v, day, at, model, text, marks, note FROM reads_guide WHERE day <= ? ORDER BY v DESC LIMIT 1", istDay(t)))[0] || null; }
  catch { return null; }
}
export const TASTE_HEAD = "THE SITE OWNER'S TASTE (extra checks learned from their marks). They add to your own judgement and never replace it. The list is not complete: a piece it doesn't cover is judged by the rules above:";
// What scoring gets: the guide + the newest marks made before today's IST midnight.
export async function teachText(db, t = new Date()) {
  const g = await tasteGuide(db, t), rows = await teachRows(db, TEACH_RECENT, t);
  const parts = [];
  if (g?.text) parts.push(TASTE_HEAD + "\n" + g.text);
  if (rows.length) parts.push(examplesText(rows));
  return parts.join("\n\n");
}
// Once a day, at the first tick after IST midnight: write today's guide from every mark made before that midnight.
export async function writeTaste(db, client, { t = new Date(), model = READS_MODEL } = {}) {
  await tasteTable(db);
  const day = istDay(t), cut = dayStartIst(t);
  if ((await db.all("SELECT v FROM reads_guide WHERE day = ?", day)).length) return { ok: false, reason: "done" };
  const tryK = `reads_taste_try_${day}`, tries = (await getMeta(db, tryK) || "").split(",").filter(Boolean);
  if (tries.length >= 3 || (tries.length && t.getTime() - Date.parse(tries.at(-1)) < 15 * 60e3)) return { ok: false, reason: "waiting" };
  const marks = await db.all("SELECT site, title, own, ownr, score FROM reads WHERE own IS NOT NULL AND owna < ? ORDER BY owna DESC LIMIT ?", cut, TASTE_MARKS);
  if (!marks.length) return { ok: false, reason: "no marks" };
  const changed = (await db.all("SELECT COUNT(*) AS n FROM reads WHERE own IS NOT NULL AND owna < ?", cut))[0]?.n || 0;
  const prev = (await db.all("SELECT day, text, marks FROM reads_guide ORDER BY v DESC LIMIT 1"))[0];
  if (prev && prev.marks === changed && !(await db.all("SELECT id FROM reads WHERE own IS NOT NULL AND owna >= ? AND owna < ? LIMIT 1", dayStartIst(new Date(`${prev.day}T12:00:00+05:30`)), cut)).length)
    return { ok: false, reason: "no new marks" }; // no flags since the last guide: it stays in force, no AI call
  await setMeta(db, tryK, [...tries, t.toISOString()].join(","));
  const word = ["HIDDEN", "1 star", "2 stars", "3 stars"];
  const user = [
    "THE SCORING RULES (fixed):\n" + READS_SYSTEM,
    "THE CURRENT GUIDE:\n" + (prev ? prev.text : "(none yet: write the first version)"),
    `THE OWNER'S MARKS (${marks.length}, newest first; "AI" = the AI's score before the owner's mark):\n` +
      marks.map(m => `- ${word[Math.max(0, Math.min(3, m.own))]}${m.own === 0 && m.ownr ? ` (${m.ownr})` : ""} | AI ${m.score == null ? "?" : Number(m.score).toFixed(1)} | ${m.site} · ${m.title}`).join("\n"),
  ].join("\n\n");
  let res;
  try { res = await client.messages.create({ model, max_tokens: 8000, output_config: { effort: "medium" }, system: TASTE_WRITER, messages: [{ role: "user", content: user }] }, { timeout: 180e3, job: "taste" }); }
  catch (e) { await setMeta(db, "reads_taste_error", `${t.toISOString()} ${e.message.slice(0, 150)}`); return { ok: false, reason: e.message.slice(0, 80) }; }
  const text = textOf(res).trim();
  if (res.stop_reason === "refusal" || text.length < 200) { await setMeta(db, "reads_taste_error", `${t.toISOString()} answer too short`); return { ok: false, reason: "answer too short" }; }
  await db.batch([["INSERT INTO reads_guide (day, at, model, text, marks, note) VALUES (?, ?, ?, ?, ?, ?)", [day, t.getTime(), model, text.slice(0, 12000), changed, prev ? "nightly" : "first version"]]]);
  return { ok: true, day, marks: changed, words: text.split(/\s+/).length };
}
// Console: GET /ai/reads/guide (?v=) = that version + the list.
export async function tasteAnswer(db, v = 0) {
  await tasteTable(db);
  const g = v ? (await db.all("SELECT v, day, at, model, text, marks, note FROM reads_guide WHERE v = ?", v))[0] : (await db.all("SELECT v, day, at, model, text, marks, note FROM reads_guide ORDER BY v DESC LIMIT 1"))[0];
  const versions = await db.all("SELECT v, day, at, marks, note FROM reads_guide ORDER BY v DESC LIMIT 60");
  const marks = (await db.all("SELECT COUNT(*) AS n FROM reads WHERE own IS NOT NULL"))[0]?.n || 0;
  return { guide: g || null, versions, marks, error: await getMeta(db, "reads_taste_error") };
}
export function scoreParams(piece, shownToday = [], model = READS_MODEL, examples = "") {
  const lines = [`Source: ${piece.site}`, `Title: ${piece.title}`];
  if (piece.descr) lines.push(`Description: ${piece.descr}`);
  if (piece.whole) lines.push(`The whole article: ${piece.whole}`);
  else if (piece.text) lines.push(`Opening of the article: ${piece.text.slice(0, 1200)}`);
  if (shownToday.length) lines.push("", "Already shown today:", ...shownToday.slice(0, 30).map(t => `- ${t}`));
  return {
    model, max_tokens: 1500, output_config: { effort: "low" },
    // The fixed instructions are cached (owner, 20 Dec: "caching"): repeat calls pay ~1/10 for that part.
    system: examples
      ? [{ type: "text", text: READS_SYSTEM }, { type: "text", text: examples, cache_control: { type: "ephemeral", ttl: "1h" } }]
      : [{ type: "text", text: READS_SYSTEM, cache_control: { type: "ephemeral", ttl: "1h" } }],
    messages: [{ role: "user", content: lines.join("\n") }],
  };
}
const textOf = res => (res?.content || []).filter(b => b.type === "text").map(b => b.text).join("");
export async function scoreOne(client, piece, shownToday = [], model = READS_MODEL, examples = "") {
  const res = await client.messages.create(scoreParams(piece, shownToday, model, examples), { job: "score" });
  if (res.stop_reason === "refusal") return { score: 0 };
  return readScore(textOf(res));
}

// Stars from the score. cut = "6,7,8" (var READS_CUT): lowest score for 1, 2, 3 stars.
export function cuts(env = {}) {
  const c = String(env.READS_CUT || "6,7,8").split(",").map(Number);
  return c.length === 3 && c.every(Number.isFinite) ? c : [6, 7, 8];
}
export const starsOf = (score, c = [6, 7, 8]) => score == null ? 0 : score >= c[2] ? 3 : score >= c[1] ? 2 : score >= c[0] ? 1 : 0;
// The owner's marks (21 Dec, owner: "a toggle which lets you make any change, drop, promote, demote"): own = 0 hides a
// piece, 1-3 = its stars, whatever Opus scored; null = the score decides. SHOWN = "is on the page" (bind c[0]).
// Sources that need more than 1 star to show (owner's marks of 21 Dec: of the 19 one-star pieces found on Economic
// Times' own site, 16 were dropped). Their 2- and 3-star pieces show as usual. Owner's marks still win.
// Per-site minimum score, e.g. { "Economic Times": 7 }. Empty: the owner chose flags instead (21 Dec).
export const SITE_MIN = Object.freeze({});
const siteMinSql = Object.entries(SITE_MIN).map(([k, v]) => ` AND (site <> '${k.replace(/'/g, "''")}' OR score >= ${+v})`).join("");
export const SHOWN = `(own >= 1 OR (own IS NULL AND score >= ?${siteMinSql}))`;
export const starsFor = (r, c = [6, 7, 8]) => r.own != null ? Math.max(0, Math.min(3, r.own)) : r.score < (SITE_MIN[r.site] ?? 0) ? 0 : starsOf(r.score, c);
// One pick as the page gets it. o = the owner's mark (only when set: the admin's page shows it as "your mark").
function pickOut(r, c) {
  const a = r.ai ? JSON.parse(r.ai) : {}; let b = []; try { b = r.bul ? JSON.parse(r.bul) : []; } catch {}
  return { id: r.id, site: r.site, title: r.title, link: r.link, published: r.published, pay: r.pay, score: r.score, stars: starsFor(r, c),
    w: a.w || "", t: a.t || "", m: a.m || null, ...(r.au ? { au: r.au } : {}), ...(r.own != null ? { o: r.own } : {}), ...(b.length ? { b } : {}), ...(b.length && r.bst === "prev" ? { bp: 1 } : {}) };
}

// Open the article once: paywall mark, opening text, and for page/search pieces the article's own title and date.
// → the check's answer, or null when the piece was dropped here (too old, or its real title is a clean-up rule).
async function prepRow(db, r, t, check) {
    if (isGnews(r.link)) return { pay: PAY_OF[r.site] || null, text: "", words: null }; // the site blocks us: title only
    const art = await check(r.link, r.site);
    if (!art.pay && PAY_OF[r.site]) art.pay = PAY_OF[r.site];
    const pt = art.published ? Date.parse(art.published) : NaN;
    if (await tooOld(db, r.site, pt, t)) {
      await db.batch([["UPDATE reads SET state = 'skip', why = 'old' WHERE id = ?", [r.id]]]);
      return null;
    }
    if (PAGE_SITES.has(r.site) || SEARCH_SOURCES.some(s => s.site === r.site)) { // found on a page: the article's own title and date
      if (art.title) r.title = art.title.replace(/\s+[|–—-]\s+(Mint|Livemint|HBR|Harvard Business Review|Moneycontrol|MiningVisuals|Swarajya|Business Today|Business Standard|BusinessToday|ET Now|NDTV Profit|CNBC|CNBC-TV18|The Economic Times|Economic Times|ETEnergyWorld|ETBFSI|ETInfra|ETGovernment|The Hindu|BusinessLine|Times of India|ThePrint|Inc42( Media)?|MEDIANAMA|Mercom India|pv magazine India|Renewable Watch|Powerline|Indian Infrastructure|T&D India|India Mining Review|Mining Technology|Defense News|Financial Times)\s*$/i, "");
      const sets = [["UPDATE reads SET title = ? WHERE id = ?", [r.title, r.id]]];
      // The page shows a piece on the day WE FOUND it (owner, 20 Dec: a late find filed under its old date is never
      // seen), with its real publish date ("Published 17 Dec") when that is an earlier day.
      if (Number.isFinite(pt) && pt <= t.getTime()) sets.push(["UPDATE reads SET published = ? WHERE id = ?", [new Date(pt).toISOString(), r.id]]);
      await db.batch(sets);
      if (skipTitle(r.title)) { await db.batch([["UPDATE reads SET state = 'skip', why = 'rule' WHERE id = ?", [r.id]]]); return null; }
    }
    if (art.au) await db.batch([["UPDATE reads SET au = COALESCE(au, ?) WHERE id = ?", [art.au, r.id]]]); // the feed didn't name the author, the page does
    return art;
}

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
    const art = await prepRow(db, r, t, check);
    if (!art) continue;
    tried++;
    const since = new Date(t.getTime() - 24 * 3600e3).toISOString();
    const shown = (await db.all(`SELECT title FROM reads WHERE state = 'done' AND ${SHOWN} AND seen >= ? ORDER BY score DESC LIMIT 30`, c[0], since)).map(x => x.title);
    let got = null, err = "";
    try { got = await scoreOne(client, { ...r, text: art.text }, shown, model, opts.teach ? await teachText(db, opts.t || new Date()) : ""); if (!got) err = "unreadable answer"; } catch (e) { err = e.message; }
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

// ---- the chain (owner, 20 Dec): Haiku sifts → Opus scores in a batch → Sonnet key points in a batch ------------------
// Batch mode = Anthropic's Message Batches: a pile of requests sent at once, answered within minutes to a few hours
// (at most 24 h) at HALF the normal price. Insights isn't about speed, so the scoring and key points use it.
// Var READS_BATCH="0" = the old way (scored one by one in the minute job, full price).

// 1. Haiku: titles of whole-site pieces → keep (may be analysis) or drop (plain news). A bit strict; unsure = keep.
export const SIFT_SYSTEM = `You sort article titles from Indian business and industry websites for the "Insights" page of MKT FLASH, a site for Indian stock market investors. Insights shows pieces worth reading for what you LEARN: analysis, explainers, opinion and columns, interviews with experts or business leaders, data stories, features and investigations, deep looks at a company, sector, policy, the economy, technology, energy, infrastructure, mining or defence, and trend pieces.

For each numbered title decide KEEP or DROP.
DROP (be a little strict) when the title is clearly:
- plain news of the day: who said or did what, results figures, an order won, a launch, an appointment, a deal or fund-raise announced, a court or regulator order, an accident or crime;
- market updates and tips: share price moves, "stocks to buy", targets, IPO subscription status, gold/fuel rates today, NFO alerts;
- personal finance how-tos, tax filing tips, product reviews, shopping;
- lifestyle, entertainment, sport, travel, food, health tips, astrology, celebrity;
- politics with no economic or business angle; local city news; weather.
KEEP everything else, and KEEP whenever you genuinely can't tell from the title (the next step reads the piece).

Answer with only JSON: {"keep": [the numbers of the titles to keep]}`;
// For the analysis sections, listing pages and Swarajya (owner, 20 Dec: "anything fed to Opus should be first filtered
// by Haiku"). Tested on 276 pieces Opus had scored (test/ai-sift-feeds-test.mjs): with the description it dropped 54
// (20% fewer Opus calls) and lost 0 of 122 starred; today's strict prompt would have lost 4.
export const SIFT_LENIENT = `You sort pieces from the opinion, analysis and feature sections of Indian business and industry websites (and a few research blogs) for the "Insights" page of MKT FLASH, a site for Indian stock market investors. Insights shows pieces worth reading for what you LEARN: analysis, explainers, opinion and columns, interviews, data stories, features, deep looks at a company, sector, policy, the economy, technology, energy, infrastructure, mining or defence, and trend pieces.

Most pieces from these sections belong on Insights. For each numbered piece decide KEEP or DROP.
DROP only when it is OBVIOUSLY one of these:
- a plain news report of the day with nothing to learn beyond the fact (results figures, an appointment, an order won);
- market tips or updates: "stocks to buy", targets, share price moves, rates today, IPO subscription status;
- personal finance how-tos, tax filing tips, product reviews, shopping;
- lifestyle, entertainment, sport, travel, food, health tips, astrology, celebrity;
- quizzes, puzzles, letters to the editor, event or webinar notices, podcasts with no topic.
KEEP everything else, and KEEP whenever you can't tell (the next step reads the piece).

Answer with only JSON: {"keep": [the numbers of the pieces to keep]}`;
export function readSift(text, n) {
  const m = String(text).match(/\{[\s\S]*\}/);
  let x; try { x = JSON.parse(m?.[0] || ""); } catch { return null; }
  if (!Array.isArray(x?.keep)) return null;
  return new Set(x.keep.map(Number).filter(k => Number.isInteger(k) && k >= 1 && k <= n));
}
// One Haiku call for up to 40 waiting titles, when 15+ wait or the oldest has waited 10 minutes. Never throws.
export async function siftPending(db, client, opts = {}) {
  const { t = new Date(), model = SIFT_MODEL, dayMax = SIFT_DAY_MAX, size = SIFT_SIZE } = opts;
  const key = `reads_sift_${istDay(t)}`;
  let done = 0;
  for (const [st, system, withDescr] of [["sift", SIFT_SYSTEM, false], ["siftl", SIFT_LENIENT, true]]) {
    const used = +(await getMeta(db, key)) || 0;
    if (used >= dayMax) { await setMeta(db, "reads_sift_capped", t.toISOString()); return done; }
    const rows = await db.all("SELECT id, site, title, descr, seen FROM reads WHERE state = ? ORDER BY seen LIMIT ?", st, size);
    if (!rows.length) continue;
    if (rows.length < 15 && Date.parse(rows[0].seen) > t.getTime() - 10 * 60e3) continue;
    let keep = null, err = "";
    try {
      const res = await client.messages.create({
        model, max_tokens: 2000, output_config: { effort: "low" },
        system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
        messages: [{ role: "user", content: rows.map((r, i) => `${i + 1}. [${r.site}] ${r.title}` + (withDescr && r.descr ? `\n   ${String(r.descr).replace(/\s+/g, " ").slice(0, 220)}` : "")).join("\n") }],
      }, { job: "sift", units: rows.length });
      keep = readSift(textOf(res), rows.length);
      if (!keep) err = "unreadable sift answer";
    } catch (e) { err = e.message; }
    await setMeta(db, key, used + 1);
    if (!keep) { await setMeta(db, "reads_sift_error", `${t.toISOString()} ${err.slice(0, 160)}`); continue; }
    await db.batch(rows.map((r, i) => keep.has(i + 1)
      ? ["UPDATE reads SET state = 'new' WHERE id = ? AND state = ?", [r.id, st]]
      : ["UPDATE reads SET state = 'skip', why = 'sift' WHERE id = ? AND state = ?", [r.id, st]]));
    done += rows.length;
  }
  return done;
}

// 2a. Open the waiting pieces' articles (paywall, opening text, real title/date) → state "ready" for the batch.
export async function prepPending(db, opts = {}) {
  const { t = new Date(), check = checkArticle, n = PREP_PER_RUN } = opts;
  const rows = await db.all("SELECT id, site, title, link, descr, ai FROM reads WHERE state = 'new' ORDER BY published DESC LIMIT ?", n);
  let ready = 0;
  for (const r of rows) {
    const art = await prepRow(db, r, t, check);
    if (!art) continue;
    const old = r.ai ? JSON.parse(r.ai) : {};
    const ai = { ...old, ...(art.words ? { aw: art.words } : {}) };
    await db.batch([["UPDATE reads SET state = 'ready', pay = ?, txt = ?, ai = ? WHERE id = ?", [art.pay, art.text || "", JSON.stringify(ai), r.id]]]);
    ready++;
  }
  return ready;
}
// Open batches: meta "reads_batches" = [{ id, k: "s" (scores) | "b" (key points), at, n }].
const openBatches = async db => { try { return JSON.parse(await getMeta(db, "reads_batches") || "[]"); } catch { return []; } };
// 2b. Every 10 minutes: the ready pieces (newest first, within the day's cap) go to Opus as one batch.
export async function submitScores(db, client, opts = {}) {
  const { t = new Date(), model = READS_MODEL, c = [6, 7, 8], dayMax = RATE_DAY_MAX } = opts;
  const key = `reads_ai_${istDay(t)}`;
  const used = +(await getMeta(db, key)) || 0, room = Math.min(BATCH_MAX, dayMax - used);
  if (room <= 0) { await setMeta(db, "reads_capped", t.toISOString()); return 0; }
  const rows = await db.all("SELECT id, site, title, descr, txt FROM reads WHERE state = 'ready' ORDER BY published DESC LIMIT ?", room);
  if (!rows.length) return 0;
  const since = new Date(t.getTime() - 24 * 3600e3).toISOString();
  const shown = (await db.all(`SELECT title FROM reads WHERE state = 'done' AND ${SHOWN} AND seen >= ? ORDER BY score DESC LIMIT 30`, c[0], since)).map(x => x.title);
  const ex = opts.teach ? await teachText(db, opts.t || new Date()) : "";
  let b;
  try {
    b = await client.batches.create(rows.map(r => ({ custom_id: "s_" + r.id, params: scoreParams({ ...r, text: r.txt }, shown.filter(x => x !== r.title), model, ex) })));
  } catch (e) { await setMeta(db, "reads_ai_error", `${t.toISOString()} batch: ${e.message.slice(0, 150)}`); return 0; }
  const list = await openBatches(db);
  list.push({ id: b.id, k: "s", at: t.toISOString(), n: rows.length });
  await db.batch([
    ...rows.map(r => ["UPDATE reads SET state = 'batch', why = ? WHERE id = ?", [b.id, r.id]]),
    ["INSERT OR REPLACE INTO meta (k, v) VALUES (?, ?)", ["reads_batches", JSON.stringify(list)]],
    ["INSERT OR REPLACE INTO meta (k, v) VALUES (?, ?)", [key, String(used + rows.length)]],
  ]);
  return rows.length;
}

// 2c. The second look, on the whole text: free pieces whose opening did well (state "whole", see applyScores).
// ai.s1 = { s, at }: the opening's score and when. Whatever goes wrong here, that score stands: no piece gets lost.
const settle = async (db, rows, t, c, by = {}) => { // rows [{ id, ai, txt }] → done; by[id] = the whole text's score, if there is one
  const sets = [];
  let shownId = null;
  for (const r of rows) {
    const { s1, ...ai } = r.ai ? JSON.parse(r.ai) : {}, got = by[r.id];
    const score = got ? got.score : s1?.s ?? 0;
    if (got) { delete ai.w; delete ai.t; if (got.w) ai.w = got.w; if (got.t) ai.t = got.t; }
    // The text is already here: a starred piece's key points are written from it, without opening the page again.
    const keep = got && score >= c[0] && r.txt?.length >= 800 ? r.txt.slice(0, POINTS_CHARS) : null;
    sets.push(["UPDATE reads SET state = 'done', why = NULL, score = ?, ai = ?, txt = NULL, bst = COALESCE(?, bst), full = COALESCE(?, full) WHERE id = ?", [score, JSON.stringify(ai), keep ? "ready" : null, keep, r.id]]);
    if (score >= c[0]) shownId = r.id;
  }
  if (!sets.length) return 0;
  await db.batch(sets);
  await setMeta(db, "reads_last_rated", t.toISOString());
  if (shownId) await setMeta(db, "reads_last_shown", `${t.toISOString()}|${shownId}`);
  return sets.length;
};
// Every minute: fetch the waiting ones' whole text. off = the switch READS_WHOLE="0": what waits gets its first score.
export async function prepWhole(db, opts = {}) {
  const { t = new Date(), c = [6, 7, 8], n = PREP_PER_RUN, text = fetchArticleText, off = false } = opts;
  const late = new Date(t.getTime() - WHOLE_WAIT_H * 3600e3).toISOString();
  await settle(db, await db.all("SELECT id, ai FROM reads WHERE state IN ('whole', 'whole2') AND (? OR json_extract(ai, '$.s1.at') < ?) LIMIT 100", off ? 1 : 0, late), t, c);
  if (off) return 0;
  const rows = await db.all("SELECT id, link, ai, txt FROM reads WHERE state = 'whole' ORDER BY published DESC LIMIT ?", n);
  for (const r of rows) {
    const full = await text(r.link, WHOLE_CHARS);
    if (full.length > 1200) await db.batch([["UPDATE reads SET state = 'whole2', txt = ? WHERE id = ?", [full, r.id]]]);
    else await settle(db, [r], t, c); // nothing more to read than Opus already saw
  }
  return rows.length;
}
// Every 5 minutes: those go to Opus as one batch, with their own day's limit; used up = the first score stands.
export async function submitWhole(db, client, opts = {}) {
  const { t = new Date(), model = READS_MODEL, c = [6, 7, 8], dayMax = WHOLE_DAY_MAX } = opts;
  const key = `reads_whole_${istDay(t)}`, used = +(await getMeta(db, key)) || 0;
  const rows = await db.all("SELECT id, site, title, descr, txt, ai FROM reads WHERE state = 'whole2' ORDER BY published DESC LIMIT ?", BATCH_MAX);
  if (!rows.length) return 0;
  const go = rows.slice(0, Math.max(0, dayMax - used)), rest = rows.slice(go.length);
  if (rest.length) await settle(db, rest, t, c);
  if (!go.length) return 0;
  const since = new Date(t.getTime() - 24 * 3600e3).toISOString();
  const shown = (await db.all(`SELECT title FROM reads WHERE state = 'done' AND ${SHOWN} AND seen >= ? ORDER BY score DESC LIMIT 30`, c[0], since)).map(x => x.title);
  const ex = opts.teach ? await teachText(db, t) : "";
  let b;
  try { b = await client.batches.create(go.map(r => ({ custom_id: "w_" + r.id, params: scoreParams({ ...r, whole: r.txt }, shown.filter(x => x !== r.title), model, ex) }))); }
  catch (e) { await setMeta(db, "reads_ai_error", `${t.toISOString()} whole batch: ${e.message.slice(0, 140)}`); return 0; }
  const list = await openBatches(db);
  list.push({ id: b.id, k: "w", at: t.toISOString(), n: go.length });
  await db.batch([
    ...go.map(r => ["UPDATE reads SET state = 'batch', why = ? WHERE id = ?", [b.id, r.id]]),
    ["INSERT OR REPLACE INTO meta (k, v) VALUES (?, ?)", ["reads_batches", JSON.stringify(list)]],
    ["INSERT OR REPLACE INTO meta (k, v) VALUES (?, ?)", [key, String(used + go.length)]],
  ]);
  return go.length;
}
async function applyWhole(db, batchId, got, t, c) {
  const rows = await db.all("SELECT id, ai, txt FROM reads WHERE state = 'batch' AND why = ?", batchId), by = {};
  for (const r of rows) {
    const res = got.get("w_" + r.id), msg = res?.type === "succeeded" && res.message.stop_reason !== "refusal" ? res.message : null;
    const sc = msg && readScore(textOf(msg));
    if (sc) by[r.id] = sc;
  }
  const missed = rows.length - Object.keys(by).length;
  if (missed) await setMeta(db, "reads_ai_error", `${t.toISOString()} ${missed} whole-article answers missing: the opening's score stands`);
  return settle(db, rows, t, c, by);
}

// 3. Key points (owner, 20 Dec: "bullet points for all" starred pieces): Sonnet reads the whole article.
export const BULLETS_SYSTEM = `You write the key points of an article for the "Insights" page of MKT FLASH, read by Indian investors.
From the article text, write 3 to 5 bullet points with its most important insights: the core argument, the key numbers or findings, what it means, and what to watch next. Each point is one plain sentence of at most 28 words. Use only what the article says (never add outside facts or your own opinion). No hype. Never write "the article", "the author", "the writer", "the preview" or "the piece".
${OWN_WORDS}
If the text is marked FREE PREVIEW (the opening of a paywalled article and its description), write only 2 or 3 points, strictly from what the preview says.
Answer with only JSON: {"points": ["...", "..."]}. If the text is not a real article (a paywall notice, a cookie or login page, a list of links, a video page), answer {"points": []}.`;
export function readPoints(text) {
  const m = String(text).match(/\{[\s\S]*\}/);
  let x; try { x = JSON.parse(m?.[0] || ""); } catch { return null; }
  if (!Array.isArray(x?.points)) return null;
  return x.points.map(p => clean(p).slice(0, 260)).filter(p => p.length >= 12).slice(0, 5);
}
export function pointsParams(piece, model = BULLET_MODEL) {
  return {
    model, max_tokens: 1500, output_config: { effort: "low" },
    system: [{ type: "text", text: BULLETS_SYSTEM, cache_control: { type: "ephemeral", ttl: "1h" } }],
    messages: [{ role: "user", content: `Source: ${piece.site}\nTitle: ${piece.title}\n\n${String(piece.full).startsWith(PREVIEW) ? piece.full : "Article text:\n" + piece.full}` }],
  };
}
// 3a. Starred pieces of the last 3 days without key points: fetch the whole text. Paywalled or short (owner, 20 Dec:
// "a few bullet points can be added"): what any visitor sees for free (the page's opening + the feed's description) goes
// as a FREE PREVIEW → 2-3 points, shown as "From the free preview". Never anything behind the paywall. Too little = none.
const PREVIEW = "FREE PREVIEW (paywalled article; only this part is public):";
export async function prepPoints(db, opts = {}) {
  const { t = new Date(), c = [6, 7, 8], n = 3, text = fetchArticleText } = opts;
  const from = istDay(new Date(t.getTime() - MAX_AGE_DAYS * 864e5));
  const rows = await db.all(`SELECT id, link, pay, descr FROM reads WHERE state = 'done' AND ${SHOWN} AND bst IS NULL AND day >= ? ORDER BY COALESCE(own, 0) DESC, score DESC, published DESC LIMIT ?`, c[0], from, n);
  for (const r of rows) {
    const full = isGnews(r.link) ? "" : await text(r.link);
    if (r.pay !== "paid" && full.length >= 800) { await db.batch([["UPDATE reads SET bst = 'ready', full = ? WHERE id = ?", [full, r.id]]]); continue; }
    const d = clean(r.descr || ""), body = full.slice(0, 2500);
    const prev = [d && !body.includes(d.slice(0, 60)) ? `Description: ${d}` : "", body ? `Opening: ${body}` : ""].filter(Boolean).join("\n");
    await db.batch([prev.length >= 250
      ? ["UPDATE reads SET bst = 'ready', full = ? WHERE id = ?", [`${PREVIEW}\n${prev}`, r.id]]
      : ["UPDATE reads SET bst = 'none' WHERE id = ?", [r.id]]]);
  }
  return rows.length;
}
// 3b. Every 10 minutes (5 minutes after the scores): the ready ones go to Sonnet as one batch.
export async function submitPoints(db, client, opts = {}) {
  const { t = new Date(), model = BULLET_MODEL, dayMax = BULLET_DAY_MAX } = opts;
  const key = `reads_pts_${istDay(t)}`;
  const used = +(await getMeta(db, key)) || 0, room = Math.min(BATCH_MAX, dayMax - used);
  if (room <= 0) { await setMeta(db, "reads_pts_capped", t.toISOString()); return 0; }
  const rows = await db.all("SELECT id, site, title, full FROM reads WHERE bst = 'ready' ORDER BY score DESC LIMIT ?", room);
  if (!rows.length) return 0;
  let b;
  try { b = await client.batches.create(rows.map(r => ({ custom_id: "b_" + r.id, params: pointsParams(r, model) }))); }
  catch (e) { await setMeta(db, "reads_pts_error", `${t.toISOString()} batch: ${e.message.slice(0, 150)}`); return 0; }
  const list = await openBatches(db);
  list.push({ id: b.id, k: "b", at: t.toISOString(), n: rows.length });
  await db.batch([
    ...rows.map(r => ["UPDATE reads SET bst = ? WHERE id = ?", ["b:" + b.id, r.id]]),
    ["INSERT OR REPLACE INTO meta (k, v) VALUES (?, ?)", ["reads_batches", JSON.stringify(list)]],
    ["INSERT OR REPLACE INTO meta (k, v) VALUES (?, ?)", [key, String(used + rows.length)]],
  ]);
  return rows.length;
}

// 4. Every 2 minutes: ask about open batches; a finished one's answers are applied (the stars show up then).
// A request that failed goes back to waiting (3 tries); a batch still open after 26 h is given up and re-queued.
export async function pollBatches(db, client, opts = {}) {
  const { t = new Date(), c = [6, 7, 8], whole = false } = opts;
  const list = await openBatches(db);
  if (!list.length) return { open: 0, applied: 0 };
  const keep = [];
  let applied = 0;
  for (const bt of list) {
    let info;
    try { info = await client.batches.get(bt.id); } catch (e) { await setMeta(db, "reads_ai_error", `${t.toISOString()} batch get: ${e.message.slice(0, 140)}`); keep.push(bt); continue; }
    const stale = Date.parse(bt.at) < t.getTime() - 26 * 3600e3;
    if (info.processing_status !== "ended" && !stale) { keep.push(bt); continue; }
    const got = new Map();
    if (info.processing_status === "ended" && info.results_url) {
      let text = "";
      try { text = await client.batches.results(info.results_url); } catch (e) { keep.push(bt); await setMeta(db, "reads_ai_error", `${t.toISOString()} batch results: ${e.message.slice(0, 140)}`); continue; }
      for (const line of text.split("\n")) { if (!line.trim()) continue; try { const x = JSON.parse(line); got.set(x.custom_id, x.result); } catch {} }
    }
    applied += await (bt.k === "b" ? applyPoints(db, bt.id, got, t) : bt.k === "w" ? applyWhole(db, bt.id, got, t, c) : applyScores(db, bt.id, got, t, c, whole));
    await setMeta(db, "reads_last_batch", `${t.toISOString()} ${bt.k} ${bt.n} ${info.processing_status}`);
  }
  await setMeta(db, "reads_batches", JSON.stringify(keep));
  return { open: keep.length, applied };
}
async function applyScores(db, batchId, got, t, c, whole) {
  const rows = await db.all("SELECT id, ai, pay, link FROM reads WHERE state = 'batch' AND why = ?", batchId);
  const sets = [];
  let done = 0, shownId = null, err = "";
  for (const r of rows) {
    const res = got.get("s_" + r.id);
    const msg = res?.type === "succeeded" ? res.message : null;
    const sc = msg ? (msg.stop_reason === "refusal" ? { score: 0 } : readScore(textOf(msg))) : null;
    if (!sc) {
      err = res?.type === "errored" ? JSON.stringify(res.error).slice(0, 140) : res ? (res.type === "succeeded" ? "unreadable answer" : res.type) : "missing from the batch";
      sets.push(["UPDATE reads SET why = NULL, tries = tries + 1, state = CASE WHEN tries + 1 >= 3 THEN 'fail' ELSE 'ready' END WHERE id = ?", [r.id]]);
      continue;
    }
    const old = r.ai ? JSON.parse(r.ai) : {};
    const w = old.aw || old.fw;
    const ai = { ...(sc.w ? { w: sc.w } : {}), ...(sc.t ? { t: sc.t } : {}), ...(w ? { m: Math.max(1, Math.round(w / 230)) } : {}) };
    if (whole && r.pay === "free" && sc.score >= WHOLE_FROM && !isGnews(r.link)) { // not shown yet: the whole text decides
      sets.push(["UPDATE reads SET state = 'whole', why = NULL, ai = ?, txt = NULL WHERE id = ?", [JSON.stringify({ ...ai, s1: { s: sc.score, at: t.toISOString() } }), r.id]]);
      continue;
    }
    sets.push(["UPDATE reads SET state = 'done', why = NULL, score = ?, ai = ?, txt = NULL WHERE id = ?", [sc.score, JSON.stringify(ai), r.id]]);
    done++;
    if (sc.score >= c[0]) shownId = r.id;
  }
  if (sets.length) await db.batch(sets);
  if (err) await setMeta(db, "reads_ai_error", `${t.toISOString()} ${err}`);
  if (done) await setMeta(db, "reads_last_rated", t.toISOString());
  if (shownId) await setMeta(db, "reads_last_shown", `${t.toISOString()}|${shownId}`);
  return done;
}
async function applyPoints(db, batchId, got, t) {
  const rows = await db.all("SELECT id, substr(full, 1, 20) AS f FROM reads WHERE bst = ?", "b:" + batchId);
  const sets = [];
  let done = 0;
  for (const r of rows) {
    const res = got.get("b_" + r.id);
    const msg = res?.type === "succeeded" ? res.message : null;
    const pts = msg && msg.stop_reason !== "refusal" ? readPoints(textOf(msg)) : null;
    if (pts) { sets.push(["UPDATE reads SET bst = ?, bul = ?, full = NULL WHERE id = ?", [!pts.length ? "none" : String(r.f || "").startsWith("FREE PREVIEW") ? "prev" : "done", JSON.stringify(pts), r.id]]); done++; }
    else sets.push(["UPDATE reads SET bst = 'fail', full = NULL WHERE id = ?", [r.id]]);
  }
  if (sets.length) await db.batch(sets);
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
  }, { job: "search" });
  return readSearchList((res.content || []).filter(b => b.type === "text").map(b => b.text).join(""), s.domain);
}

// ---- when a source stops working (owner, 20 Dec: "a good fallback for all websites that might not work in future") --
// A feed or page that has failed for an hour (error, block, or 0 links) is read through Google News instead (one read
// per 30 min per search); if Google News has nothing for it either, the daily AI web search (13:07 UTC, ≤5 a day)
// looks for its new pieces. Everything goes through Haiku's title check like the whole-site pages. As soon as the
// source answers again its own reads count and the fallback stops. Meta: reads_fail_<url> = failing since,
// reads_gn_<search> = the Google News read's status line.
const FALL_AFTER = 60 * 60e3;
// Which news list the fallback reads first: "bing", "google" (refuses Cloudflare, 503, 20 Dec) or "none" (straight to the AI
// search). Var READS_FALLBACK overrides. "none" until the owner picks (Bing's RSS terms say personal, non-commercial use).
const FALLBACK = "none";
const FALL_SEARCH_MAX = 5;
export function gnQuery(f) {
  let u; try { u = new URL(f.url); } catch { return ""; }
  const path = f.sweep ? u.pathname.replace(/\/+$/, "") : ""; // a section page: its section; a feed: the whole site
  return "site:" + u.host.replace(/^www\./, "") + path;
}
// Google News items not already stored under the same title (they come with Google's own links).
async function newTitles(db, items) {
  const have = new Set();
  for (let i = 0; i < items.length; i += 90) {
    const part = items.slice(i, i + 90);
    for (const r of await db.all(`SELECT title FROM reads WHERE title IN (${part.map(() => "?").join(",")})`, ...part.map(x => x.title))) have.add(r.title);
  }
  return items.filter(x => !have.has(x.title));
}
async function saveGnews(db, site, items, t) {
  let keep = await newTitles(db, items);
  if (keep.length) { const k = await feedKnown(db, t); keep = keep.map(it => inFeed(k, it) ? { ...it, why: "feed" } : it); }
  return saveReads(db, site, keep, t, false, true);
}
// Switched off (owner, 2 Jan): Business Standard, once it has refused us for a day, is asked once a week only, and the AI search
// doesn't look for it either. The first good answer clears reads_fail_ and brings the normal reads back.
const WEEKLY = /^https:\/\/www\.business-standard\.com\//;
async function resting(db, f, t) { const since = WEEKLY.test(f.url) && await getMeta(db, `reads_fail_${f.url}`); return !!since && t.getTime() - Date.parse(since) > 864e5; }
async function skipRead(db, f, t, key) {
  if (!await resting(db, f, t)) return false;
  const last = Date.parse((await getMeta(db, key) || "").slice(0, 24));
  return t.getTime() - last < 7 * 864e5 - 60e3;
}
async function sourceOk(db, f) { const k = `reads_fail_${f.url}`; if (await getMeta(db, k)) await setMeta(db, k, ""); }
async function fallback(db, f, t, fetchIt, log, how = FALLBACK) {
  if (f.gnews || f.bing) return;
  const fk = `reads_fail_${f.url}`, since = await getMeta(db, fk);
  if (!since) { await setMeta(db, fk, t.toISOString()); return; }
  if (t.getTime() - Date.parse(since) < FALL_AFTER) return;
  if (how !== "bing" && how !== "google") return; // the daily AI search takes it (searchFallbacks)
  const q = how === "bing" ? gnQuery({ url: f.url }) : gnQuery(f), gk = `reads_gn_${q}`, last = await getMeta(db, gk);
  if (!q || (last && t.getTime() - Date.parse(last.slice(0, 24)) < 25 * 60e3)) return;
  try {
    const items = await fetchIt(how === "bing" ? bingUrl(q) : gnewsUrl(q), how === "bing" ? { bing: true } : { gnews: true });
    const added = await saveGnews(db, f.site, items, t);
    log.fallback = (log.fallback ? log.fallback + ", " : "") + `${f.site} ${items.length}`;
    await setMeta(db, gk, `${t.toISOString()} ok ${items.length} new ${added} (for ${f.site})`);
  } catch (e) { await setMeta(db, gk, `${t.toISOString()} FAIL ${e.message.slice(0, 100)} (for ${f.site})`).catch(() => {}); }
}
// The last resort: sources failing for an hour whose Google News read also found nothing (or failed).
export async function searchFallbacks(db, sources, t = new Date()) {
  const out = [], hosts = new Set();
  for (const f of sources) {
    if (f.gnews || out.length >= FALL_SEARCH_MAX) continue;
    const since = await getMeta(db, `reads_fail_${f.url}`);
    if (!since || t.getTime() - Date.parse(since) < FALL_AFTER || await resting(db, f, t)) continue;
    const gn = await getMeta(db, `reads_gn_${gnQuery(f)}`) || "";
    if (gn && !/ FAIL | ok 0 /.test(gn + " ")) continue;
    let host = ""; try { host = new URL(f.url).host.replace(/^www\./, ""); } catch { continue; }
    if (hosts.has(host)) continue;
    hosts.add(host);
    out.push({ site: f.site, domain: host, hourUtc: 13, fb: true });
  }
  return out;
}

// Minute of the day mod 30 picks the sources (i, i+30, …; each read every 30 min); then up to 4 pieces are checked and rated.
export async function readsTick(db, env, t = new Date(), opts = {}) {
  const { client = null, fetch: fetchIt = fetchFeed, feeds = READ_FEEDS } = opts;
  await readsSchema(db);
  const log = { at: t.toISOString() };
  const lenient = env.READS_SIFT_FEEDS === "0" ? false : "lenient"; // analysis feeds through Haiku's lenient check
  if (+(await getMeta(db, "reads_v")) !== READS_V) {   // new prompt: score the last 3 days again, once
    const from = istDay(new Date(t.getTime() - MAX_AGE_DAYS * 864e5));
    await db.batch([["UPDATE reads SET state = 'new', tries = 0 WHERE state IN ('done', 'fail') AND day >= ?", [from]]]);
    await setMeta(db, "reads_v", READS_V);
    log.rescore = from;
  }
  try { const n = await seedMarks(db); if (n) log.seeded = n; } catch (e) { log.seedError = e.message.slice(0, 120); }
  if (!(await getMeta(db, "reads_pts_prev"))) { // one-off (20 Dec): pieces that got no key points before the free-preview rule try again
    await db.batch([["UPDATE reads SET bst = NULL WHERE bst = 'none' AND day >= ?", [istDay(new Date(t.getTime() - MAX_AGE_DAYS * 864e5))]]]);
    await setMeta(db, "reads_pts_prev", t.toISOString());
  }
  if (!(await getMeta(db, "reads_pts_et"))) { // one-off (27 Dec): starred pieces of ET's sector sites, now readable, try again for key points
    await db.batch([["UPDATE reads SET bst = NULL WHERE bst IN ('none', 'prev') AND site IN ('ETEnergyWorld', 'ETBFSI', 'ETInfra', 'ETGovernment') AND day >= ?", [istDay(new Date(t.getTime() - MAX_AGE_DAYS * 864e5))]]]);
    await setMeta(db, "reads_pts_et", t.toISOString());
  }
  if (!(await getMeta(db, "reads_fix_pages"))) { // one-off (19 Dec): the first page reads scored old pieces; hide them
    await db.batch([["UPDATE reads SET state = 'skip', why = 'first' WHERE site IN ('MiningVisuals', 'Mint Lounge', 'Moneycontrol Opinion')", []]]);
    await setMeta(db, "reads_fix_pages", t.toISOString());
  }
  const slot = (t.getUTCHours() * 60 + t.getUTCMinutes()) % SLOTS;
  for (const f of feeds.filter((_, i) => i % SLOTS === slot)) {
    if (await skipRead(db, f, t, `reads_feed_${f.site}`)) continue;
    log.feed = (log.feed ? log.feed + ", " : "") + f.site;
    try {
      const items = await fetchIt(f.url, f);
      log.found = (log.found || 0) + items.length;
      // A listing page's first read is only a baseline: its links carry no dates, and the page shows weeks of
      // old pieces (19 Dec: MiningVisuals' 34 old charts were all scored). Only links that appear later count.
      const first = f.page && !(await db.all("SELECT 1 FROM reads WHERE site = ? LIMIT 1", f.site)).length;
      if (f.gnews) log.added = (log.added || 0) + await saveGnews(db, f.site, items, t);
      else {
        let keep = items;
        if (f.sift && items.length) { const k = await feedKnown(db, t); keep = items.map(it => inFeed(k, it) ? { ...it, why: "feed" } : it); }
        log.added = (log.added || 0) + await saveReads(db, f.site, keep, t, first, f.sift ? true : lenient);
      }
      await setMeta(db, `reads_feed_${f.site}`, `${t.toISOString()} ok ${items.length}`);
      if (items.length) await sourceOk(db, f); else await fallback(db, f, t, fetchIt, log, env.READS_FALLBACK || FALLBACK);
    } catch (e) {
      log.error = e.message.slice(0, 120);
      await setMeta(db, `reads_feed_${f.site}`, `${t.toISOString()} FAIL ${log.error}`).catch(() => {});
      await fallback(db, f, t, fetchIt, log, env.READS_FALLBACK || FALLBACK).catch(() => {});
    }
  }
  // Whole-site pages (each every 30 minutes, 2-3 a minute): links the live feed already gave us are kept as "feed"
  // (never rated); the rest wait for Haiku. A page's first read is a baseline (everything on it then is old news).
  for (const f of (opts.sweep || SWEEP_PAGES).filter((_, i) => i % SLOTS === slot)) {
    const pk = `reads_page_${f.site}|${f.url.replace(/^https?:\/\/(www\.)?/, "")}`;
    if (await skipRead(db, f, t, pk)) continue;
    try {
      const items = (await fetchIt(f.url, f)).map(it => ({ ...it, id: readId(it.link) }));
      // A whole-site page's first read is NOT a baseline any more (owner, 20 Dec: good fresh pieces were lost):
      // its links go through the same feed check + Haiku; pieces older than 3 days are dropped when opened.
      const first = !(await getMeta(db, pk));
      let fresh = items;
      if (items.length) {
        const known = new Set();
        for (let i = 0; i < items.length; i += 90) {
          const part = items.slice(i, i + 90);
          for (const r of await db.all(`SELECT id FROM reads WHERE id IN (${part.map(() => "?").join(",")})`, ...part.map(x => x.id))) known.add(r.id);
        }
        fresh = items.filter(it => !known.has(it.id));
        if (fresh.length) { const k = await feedKnown(db, t); fresh = fresh.map(it => inFeed(k, it) ? { ...it, why: "feed" } : it); }
      }
      const added = await saveReads(db, f.site, fresh, t, false, true);
      log.swept = (log.swept || 0) + items.length; log.sifting = (log.sifting || 0) + added;
      await setMeta(db, pk, `${t.toISOString()} ok ${items.length}${first ? " (first read)" : ` new ${added}, in feed ${fresh.filter(x => x.why === "feed").length}`}`);
      if (items.length) await sourceOk(db, f); else await fallback(db, f, t, fetchIt, log, env.READS_FALLBACK || FALLBACK);
    } catch (e) {
      log.error = e.message.slice(0, 120);
      await setMeta(db, pk, `${t.toISOString()} FAIL ${log.error}`).catch(() => {});
      await fallback(db, f, t, fetchIt, log, env.READS_FALLBACK || FALLBACK).catch(() => {});
    }
  }
  if (client && t.getUTCMinutes() === 7) for (const s of opts.searchSources || [...SEARCH_SOURCES, ...(t.getUTCHours() === 13 ? await searchFallbacks(db, [...feeds, ...(opts.sweep || SWEEP_PAGES)], t) : [])]) {
    if (![].concat(s.hourUtc).includes(t.getUTCHours())) continue;
    try {
      const items = await searchSource(client, s, t, opts.searchModel || env.READS_SEARCH_MODEL || SEARCH_MODEL);
      log.searched = s.site; log.found = (log.found || 0) + items.length;
      log.added = (log.added || 0) + await saveReads(db, s.site, items, t, false, s.fb ? true : lenient);
      await setMeta(db, `reads_${s.fb ? "search" : "feed"}_${s.site}`, `${t.toISOString()} ok ${items.length} (AI search${s.fb ? ", fallback" : ""})`);
    } catch (e) { await setMeta(db, `reads_${s.fb ? "search" : "feed"}_${s.site}`, `${t.toISOString()} FAIL ${e.message.slice(0, 120)}`).catch(() => {}); }
  }
  // One-off (20 Dec): pieces the whole-site pages' first reads set aside as "first" (last 36 h) get their
  // feed check + Haiku after all.
  if (!opts.sweep && !(await getMeta(db, "reads_first_requeue"))) {
    await setMeta(db, "reads_first_requeue", t.toISOString());
    const names = [...new Set(SWEEP_SITES.map(x => x.site))];
    const rows = await db.all("SELECT id, title, link FROM reads WHERE state = 'skip' AND why = 'first' AND seen >= ? AND site IN (" + names.map(() => "?").join(",") + ")",
      new Date(t.getTime() - 36 * 3600e3).toISOString(), ...names);
    if (rows.length) {
      const k = await feedKnown(db, t);
      for (let i = 0; i < rows.length; i += 80) await db.batch(rows.slice(i, i + 80).map(r => inFeed(k, r)
        ? ["UPDATE reads SET why = 'feed' WHERE id = ?", [r.id]]
        : ["UPDATE reads SET state = 'sift', why = NULL WHERE id = ?", [r.id]]));
    }
    log.requeued = rows.length;
  }
  // One-off (owner, 20 Dec 13:21 UTC: "yes"): Swarajya's first-day rule set aside its stories from the days before;
  // catch up its last 3 days once: from now it follows the normal 3-day rule, and those pieces get the check + Haiku.
  if (!opts.sweep && !(await getMeta(db, "reads_swarajya_catchup"))) {
    await setMeta(db, "reads_swarajya_catchup", t.toISOString());
    await setMeta(db, "reads_start_Swarajya", "-");
    if (startCache.has(db)) startCache.get(db).delete("Swarajya");
    const rows = await db.all("SELECT id, title, link FROM reads WHERE site = 'Swarajya' AND state = 'skip' AND why = 'old' AND published >= ?",
      new Date(t.getTime() - MAX_AGE_DAYS * 864e5).toISOString());
    if (rows.length) {
      const k = await feedKnown(db, t);
      for (let i = 0; i < rows.length; i += 80) await db.batch(rows.slice(i, i + 80).map(r => inFeed(k, r)
        ? ["UPDATE reads SET why = 'feed' WHERE id = ?", [r.id]]
        : ["UPDATE reads SET state = 'sift', why = NULL WHERE id = ?", [r.id]]));
    }
    log.swarajyaCatchup = rows.length;
  }
  if (!client) return log;
  const c = cuts(env), check = opts.check || checkArticle, m = t.getUTCMinutes();
  const teachOn = env.READS_TEACH !== "0" && istDay(t) >= (env.READS_TEACH_FROM || TEACH_FROM);
  if (teachOn) { // the nightly taste guide (first tick after IST midnight; retries 15 min apart, 3 tries)
    try { const g = await writeTaste(db, client, { t, model: env.READS_MODEL || READS_MODEL }); if (g.ok) log.taste = g; } catch (e) { log.tasteError = e.message.slice(0, 160); }
  }
  try { log.sifted = await siftPending(db, client, { t, model: env.READS_SIFT_MODEL || SIFT_MODEL, dayMax: +env.READS_SIFT_MAX || SIFT_DAY_MAX }); }
  catch (e) { log.siftError = e.message.slice(0, 160); }
  if (env.READS_BATCH === "0" || !client.batches) { // the old way: one by one, full price
    try { log.rated = await ratePending(db, client, { t, model: env.READS_MODEL || READS_MODEL, c, check, dayMax: +env.READS_DAY_MAX || RATE_DAY_MAX, teach: teachOn }); }
    catch (e) { log.aiError = e.message.slice(0, 160); }
    return log;
  }
  try {
    const whole = env.READS_WHOLE !== "0";
    log.prepped = await prepPending(db, { t, check });
    if (m % 10 === 4) log.batched = await submitScores(db, client, { t, model: env.READS_MODEL || READS_MODEL, c, dayMax: +env.READS_DAY_MAX || RATE_DAY_MAX, teach: teachOn });
    if (env.READS_POINTS !== "0") {
      log.points = await prepPoints(db, { t, c, text: opts.text || fetchArticleText });
      if (m % 10 === 9) log.pointsBatched = await submitPoints(db, client, { t, model: env.READS_POINTS_MODEL || BULLET_MODEL, dayMax: +env.READS_POINTS_MAX || BULLET_DAY_MAX });
    }
    if (m % 2 === 0) log.polled = await pollBatches(db, client, { t, c, whole });
    log.whole = await prepWhole(db, { t, c, text: opts.text || fetchArticleText, off: !whole });
    if (whole && m % 5 === 4) log.wholeBatched = await submitWhole(db, client, { t, model: env.READS_MODEL || READS_MODEL, c, dayMax: +env.READS_WHOLE_MAX || WHOLE_DAY_MAX, teach: teachOn });
  } catch (e) { log.aiError = e.message.slice(0, 160); }
  return log;
}

// ---- the owner's marks (21 Dec) ----------------------------------------------------------------------------------
// POST /ai/reads/mark {id, own, r} (master key): own null = back to the AI's stars, 0 = hidden, 1-3 = stars; r = the
// reason for hiding (optional, ≤40 chars). The newest marks become Opus's examples (teachRows).
export async function markRead(db, body = {}, t = new Date()) {
  await readsSchema(db);
  const { id, own, r } = body;
  if (typeof id !== "string" || !/^[0-9a-f]{16}$/.test(id)) return { error: "bad id" };
  const v = own === null || own === undefined || own === "ai" ? null : Number(own);
  if (v !== null && !(Number.isInteger(v) && v >= 0 && v <= 3)) return { error: "bad mark" };
  const row = (await db.all("SELECT id, day FROM reads WHERE id = ?", id))[0];
  if (!row) return { error: "not found" };
  const why = v === 0 && r ? String(r).replace(/\s+/g, " ").trim().slice(0, 40) || null : null;
  await db.batch([["UPDATE reads SET own = ?, owna = ?, ownr = ? WHERE id = ?", [v, v === null ? null : t.toISOString(), why, id]]]);
  return { ok: true, id, own: v, day: row.day };
}
export const SEED_LEN = SEED_21DEC.length;
async function seedMarks(db) {
  if (await getMeta(db, "reads_seed_21dec")) return 0;
  const sets = SEED_21DEC.map(([id, own, r], i) => ["UPDATE reads SET own = ?, owna = ?, ownr = ? WHERE id = ? AND own IS NULL",
    [own, new Date(Date.UTC(2026, 11, 21, 11, 20, 0, i)).toISOString(), own === 0 && r ? r : null, id]]);
  await db.batch([...sets, ["INSERT OR REPLACE INTO meta (k, v) VALUES (?, ?)", ["reads_seed_21dec", String(sets.length)]]]);
  return sets.length;
}

// ---- the page's question ----------------------------------------------------------------------------------------
// GET /reads?d=YYYY-MM-DD (default: the newest day with picks) →
//   { day, items: [{ id, site, title, link, published, pay, score, stars, w, t, m }], days: [[day, picks, threeStar]], cut, updated }
export async function readsAnswer(db, params, env = {}) {
  await readsSchema(db);
  const c = cuts(env);
  // ?last=1: only "when did the newest pick appear" (the main page's dot on the Must read button; tiny answer).
  if (params.has("last")) return { last: await getMeta(db, "reads_last_shown") };
  if (params.has("q")) return readsSearch(db, params.get("q"), c);
  const days = (await db.all(`SELECT day, COUNT(*) AS n, SUM(CASE WHEN own = 3 OR (own IS NULL AND score >= ?) THEN 1 ELSE 0 END) AS top FROM reads WHERE state = 'done' AND ${SHOWN} GROUP BY day ORDER BY day DESC LIMIT 400`, c[2], c[0]))
    .map(r => [r.day, r.n, r.top || 0]);
  const want = params.get("d");
  const day = /^\d{4}-\d{2}-\d{2}$/.test(want || "") ? want : days[0]?.[0] || istDay(new Date());
  const items = (await db.all(`SELECT id, site, title, link, published, pay, score, own, ai, bul, bst, au FROM reads WHERE day = ? AND state = 'done' AND ${SHOWN} ORDER BY COALESCE(own, 0) DESC, score DESC, published DESC LIMIT 150`, day, c[0]))
    .map(r => pickOut(r, c)).sort((a, b) => b.stars - a.stars || b.score - a.score).slice(0, 100);
  const waiting = (await db.all("SELECT COUNT(*) AS n FROM reads WHERE state IN ('sift', 'siftl', 'new', 'ready', 'batch', 'whole', 'whole2')"))[0]?.n || 0;
  return { day, today: istDay(new Date()), items, days, cut: c, waiting, sources: allSources().length, feeds: READ_FEEDS.length + SWEEP_SITES.length + SEARCH_SOURCES.length, updated: await getMeta(db, "reads_last_rated") };
}
// Search (owner, 21 Dec: "no search for previous articles on Insights"): every SHOWN pick of every day whose title,
// source, one-line note, topic or key points hold EVERY word (2+ letters, ≤8 words). Plain LIKE over D1, no AI.
// Newest day first, then score; ≤READS_SEARCH_CAP rows + the total. The scraping guard (Origin + limits) covers /reads.
const READS_SEARCH_CAP = 100;
export async function readsSearch(db, q, c) {
  const ws = [...new Set(String(q || "").slice(0, 100).toLowerCase().split(/\s+/).filter(w => w.length >= 2))].slice(0, 8);
  if (!ws.length) return { q: "", items: [], total: 0, cap: READS_SEARCH_CAP };
  const esc = w => "%" + w.replace(/[\\%_]/g, x => "\\" + x) + "%";
  const one = "(LOWER(title) LIKE ? ESCAPE '\\' OR LOWER(site) LIKE ? ESCAPE '\\' OR LOWER(CASE WHEN json_valid(ai) THEN COALESCE(json_extract(ai, '$.w'), '') || ' ' || COALESCE(json_extract(ai, '$.t'), '') ELSE '' END) LIKE ? ESCAPE '\\' OR LOWER(COALESCE(bul, '')) LIKE ? ESCAPE '\\')";
  const where = `state = 'done' AND ${SHOWN} AND ` + ws.map(() => one).join(" AND ");
  const args = [c[0], ...ws.flatMap(w => [esc(w), esc(w), esc(w), esc(w)])];
  const total = (await db.all(`SELECT COUNT(*) AS n FROM reads WHERE ${where}`, ...args))[0]?.n || 0;
  const items = (await db.all(`SELECT id, day, site, title, link, published, pay, score, own, ai, bul, bst, au FROM reads WHERE ${where} ORDER BY day DESC, COALESCE(own, 0) DESC, score DESC, published DESC LIMIT ${READS_SEARCH_CAP}`, ...args))
    .map(r => ({ day: r.day, ...pickOut(r, c) }));
  return { q: ws.join(" "), items, total, cap: READS_SEARCH_CAP };
}
// For checks (no secrets): counts, each feed's last read, last AI error.
// `full` = the asker has the Console's key; without it only the short answer (25 Dec: the long one gave away every score).
export async function readsStatus(db, params, full = true) {
  await readsSchema(db);
  // ?q=words: look up pieces by title (any state), to explain why one was dropped or how it scored.
  const q = (params && params.get && params.get("q") || "").trim().slice(0, 80);
  // ?scored=1: every piece Opus scored in the last 14 days (site, title, start of the description, score), for tests.
  if (full && params && params.get && params.get("scored")) {
    const rows = await db.all("SELECT site, title, descr, score FROM reads WHERE state = 'done' AND score IS NOT NULL AND seen >= ? ORDER BY rowid DESC LIMIT 3000",
      new Date(Date.now() - 14 * 864e5).toISOString());
    return { scored: rows.map(r => [r.site, r.title, (r.descr || "").slice(0, 240), r.score]) };
  }
  const siteQ = full && params && params.get && params.get("site");
  if (siteQ) { // one source's pieces of the last 3 days: state/why counts + the newest 40 (owner's look-ups)
    const since = new Date(Date.now() - 3 * 864e5).toISOString();
    const by = await db.all("SELECT state, why, COUNT(*) AS n FROM reads WHERE site = ? AND seen >= ? GROUP BY state, why", siteQ, since);
    const rows = await db.all("SELECT title, day, published, state, why, score FROM reads WHERE site = ? AND seen >= ? ORDER BY rowid DESC LIMIT 40", siteQ, since);
    return { site: siteQ, by, rows };
  }
  if (q) {
    const words = q.toLowerCase().split(/\s+/).filter(w => w.length > 1).slice(0, 6);
    if (words.length) {
      const rows = await db.all("SELECT id, site, title, link, day, state, why, score, pay, ai, seen FROM reads WHERE " + words.map(() => "lower(title) LIKE ?").join(" AND ") + " ORDER BY rowid DESC LIMIT 10", ...words.map(w => "%" + w + "%"));
      if (!full) return { q, found: rows.map(({ site, title, day, state, why, score }) => ({ site, title, day, state, why, score })) };
      return { q, found: rows.map(r => ({ ...r, ai: r.ai ? JSON.parse(r.ai) : null })) };
    }
  }
  const n = (await db.all("SELECT state, COUNT(*) AS n FROM reads GROUP BY state")).reduce((o, r) => (o[r.state] = r.n, o), {});
  const shown = (await db.all(`SELECT COUNT(*) AS n FROM reads WHERE state = 'done' AND ${SHOWN}`, 6))[0].n;
  if (!full) return { ...n, shown };
  const m = Object.fromEntries((await db.all("SELECT k, v FROM meta WHERE k LIKE 'reads_%' ORDER BY k")).map(r => [r.k, r.v]));
  const recent = (await db.all("SELECT score, site, title FROM reads WHERE state = 'done' ORDER BY rowid DESC LIMIT 40")).map(r => [r.score, r.site, r.title.slice(0, 90)]);
  const points = (await db.all("SELECT CASE WHEN bst LIKE 'b:%' THEN 'batch' ELSE bst END AS s, COUNT(*) AS n FROM reads WHERE bst IS NOT NULL GROUP BY s")).reduce((o, r) => (o[r.s] = r.n, o), {});
  const why = (await db.all("SELECT why, COUNT(*) AS n FROM reads WHERE state = 'skip' AND seen >= ? GROUP BY why", new Date(Date.now() - 864e5).toISOString())).reduce((o, r) => (o[r.why || "-"] = r.n, o), {});
  const kept = (await db.all("SELECT site, title FROM reads WHERE why IS NOT 'feed' AND site IN (" + SWEEP_SITES.map(() => "?").join(",") + ") AND state IN ('new', 'ready', 'batch', 'whole', 'whole2', 'done') ORDER BY rowid DESC LIMIT 15", ...SWEEP_SITES.map(x => x.site))).map(r => [r.site, r.title.slice(0, 90)]);
  return { ...n, shown, points, skipped24h: why, ...m, recent, sweepKept: kept };
}
