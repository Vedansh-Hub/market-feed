// Market Flash: live headlines from Indian market news RSS feeds.
//
// A Cloudflare Worker. The web page asks it for news every 3 seconds; it
// reads the feeds (inside the shared "Hub" below) and answers. The feed list
// below is the ONLY place to add or remove feeds.
//
// Deployed by the "Deploy worker" GitHub workflow (see wrangler.toml).

import { chatAnswer, adminAnswer, adminOk, memberHeaders, ChatRoom } from "./chat.js";
export { ChatRoom };
import { d1, syncArchive, pruneArchive, archiveReady, searchArchive } from "./archive.js";
import { syncAnswer, humanOk, syncTidy, goneAgain, syncProblem, NEW_PER_DAY, FULL_AT } from "./sync.js";
import { cleanAuthor } from "./author.js";
import { uptimeStatus, uptimeNote } from "./uptime.js";
import { checkupKey, checkupList, checkupNote } from "./checkup.js";
import { grievances, saveGriev } from "./griev.js";
import { algoAnswer as algoHistory, algoNote as historyNote, algoTick } from "./algos.js";
import { earlyOpen, earlyAdmin } from "./early.js";
import { pinState, pinOpen, pinRefusal, pinUnlock } from "./xpin.js";
import { backupRead, backupTick, backupProblem, backupStatus, backupAsk, backupLink, backupFile } from "./backup.js";
import { algoAnswer, algoNote, decide } from "./feedalgo.js";
import { teachTable, guideTable, SUMMARY_V, apiClient, fetchArticle } from "./rate.js";
import { fixTags } from "./tags.js";
import { costReport, meterCalls, meterJobs } from "./aicost.js";
import { siteCosts } from "./aijobs.js";
import { tweetAnswer, TWEET_MAX } from "./tweet.js";
import { askAnswer, ASK_MAX } from "./ask.js";
import { limitsAnswer, limitRows, keepSpending, readOutside, noteChanges, limitNote, limitsProblem, noteLimit, saveOwn, limitKeys } from "./limits.js";
import { xConnect, xCallback, xStatus, xPost, xDisconnect, xQueueAdd, xQueueList, xQueuePic, xQueueSuggest, xQueueApprove, xQueueEdit, xQueueTick, xQueueCounts, xQueueBrief, xQueueSetPic, xCredit } from "./xpost.js";
import { pibTick, pibAnswer, pibStatus, pibFeedXml, judgeDay, AI_DAY_MAX, SUM_DAY_MAX, REQ_DAY_MAX } from "./pib.js";
import { readsTick, readsAnswer, readsStatus, markRead, tasteAnswer, RATE_DAY_MAX, WHOLE_DAY_MAX, SIFT_DAY_MAX, BULLET_DAY_MAX } from "./mustread.js";
import { isServer } from "./servers.js";
import { altTick, altAnswer, altStatus, altLast } from "./altdata.js";
import { radarTick, radarAnswer, radarClient, spent as radarSpent, dayMax as radarDayMax, PAGE as RADAR_PAGE } from "./radar.js";
import { groupIndex, groupCandidates } from "./group.js";
import { worthLine } from "./ownline.js";
import { LISTS, sectionOf, storyKey, pageStories } from "./lists.js";
export { Rater } from "./rate.js"; // Important ratings by Claude Opus (a class, so exporting it is fine)
export { SyncRoom } from "./sync.js";
export { Stats } from "./stats.js"; // site analytics for the Console (20 Dec), a class, so exporting it is fine
export { Pusher } from "./push.js"; // phone notifications (Web Push), a class, so exporting it is fine // instant sync: one sleeping room per sync code (a class, so exporting it is fine)

// Sections shown as filter buttons, in this order.
export const SECTIONS = ["Latest", "Markets", "Economy", "Commodities", "Forex", "Business", "Tech", "India", "Regulators"];

// "fast: true" marks the feeds where new stories appear first (each site's
// latest/markets feed): they are read more often than the others. How often: feedPace, below.
// An honest automated name some sites accept where they refuse the generic reader name (same as Insights / PIB).
const CHECK_UA = "Mozilla/5.0 (compatible; MKTFlashCheck/1.0)";
export const FEEDS = [
  { site: "CNBC-TV18", section: "Latest",   url: "https://www.cnbctv18.com/commonfeeds/v1/cne/rss/latest.xml", fast: true },
  { site: "CNBC-TV18", section: "Markets",  url: "https://www.cnbctv18.com/commonfeeds/v1/cne/rss/market.xml", fast: true },
  { site: "CNBC-TV18", section: "Economy",  url: "https://www.cnbctv18.com/commonfeeds/v1/cne/rss/economy.xml" },
  { site: "CNBC-TV18", section: "Business", url: "https://www.cnbctv18.com/commonfeeds/v1/cne/rss/business.xml" },
  { site: "CNBC-TV18", section: "Tech",     url: "https://www.cnbctv18.com/commonfeeds/v1/cne/rss/technology.xml" },
  { site: "CNBC-TV18", section: "India",    url: "https://www.cnbctv18.com/commonfeeds/v1/cne/rss/india.xml" },

  { site: "Economic Times", section: "Markets", url: "https://economictimes.indiatimes.com/markets/rssfeeds/1977021501.cms", fast: true },
  { site: "Economic Times", section: "Markets", url: "https://economictimes.indiatimes.com/markets/stocks/news/rssfeeds/2146842.cms", fast: true },
  { site: "Economic Times", section: "Economy", url: "https://economictimes.indiatimes.com/news/economy/rssfeeds/1373380680.cms" },
  { site: "Economic Times", section: "Markets", url: "https://economictimes.indiatimes.com/markets/ipos/fpos/rssfeeds/14655708.cms" },
  { site: "Economic Times", section: "Forex", url: "https://economictimes.indiatimes.com/markets/forex/rssfeeds/1150221130.cms" },  // rupee & forex (suggested in PR #2): own section
  { site: "Economic Times", section: "Business", url: "https://economictimes.indiatimes.com/industry/rssfeeds/13352306.cms" },       // industry (PR #2)

  { site: "Livemint", section: "Markets",  url: "https://www.livemint.com/rss/markets", fast: true },
  { site: "Livemint", section: "Economy",  url: "https://www.livemint.com/rss/economy" },
  { site: "Livemint", section: "Business", url: "https://www.livemint.com/rss/companies" },

  // Business Standard: only its web pages, once an hour (lists.js). While it refuses us: once a week (2 Jan). Its four section feeds and its story list are off since 1 Jan
  // (owner): it refuses our server (HTTP 403) since 29 Dec. To bring them back, if it allows us: /sitemap/news-sitemap.xml,
  // Markets /rss/markets-106.rss, Economy /rss/economy-102.rss, Business /rss/companies-101.rss and /rss/finance-103.rss.

  { site: "Hindu BusinessLine", section: "Markets", url: "https://www.thehindubusinessline.com/markets/feeder/default.rss", fast: true },
  { site: "Hindu BusinessLine", section: "Economy", url: "https://www.thehindubusinessline.com/economy/feeder/default.rss" },
  { site: "Hindu BusinessLine", section: "Business", url: "https://www.thehindubusinessline.com/companies/feeder/default.rss" },
  { site: "Hindu BusinessLine", section: "Economy", url: "https://www.thehindubusinessline.com/money-and-banking/feeder/default.rss" },
  { site: "Hindu BusinessLine", section: "Markets", url: "https://www.thehindubusinessline.com/markets/commodities/feeder/default.rss", fast: true },
  { site: "Hindu BusinessLine", section: "Markets", url: "https://www.thehindubusinessline.com/markets/stock-markets/feeder/default.rss" }, // 19 Dec, owner
  { site: "Hindu BusinessLine", section: "Economy", url: "https://www.thehindubusinessline.com/economy/agri-business/feeder/default.rss" },  // crops, procurement (19 Dec, owner)

  { site: "The Hindu", section: "Business", url: "https://www.thehindu.com/business/feeder/default.rss" },

  { site: "Business Today", section: "Markets", url: "https://www.businesstoday.in/rssfeeds/?id=225346", fast: true },

  { site: "Times of India", section: "Business", url: "https://timesofindia.indiatimes.com/rssfeeds/1898055.cms" },


  { site: "CNBC (US)", section: "Markets", url: "https://www.cnbc.com/id/100003114/device/rss/rss.html", fast: true },
  // Financial Times, India page (16 Dec, owner): ~1-2 stories a day, the FT's view of India; articles are mostly for FT subscribers.
  { site: "Financial Times", section: "India", url: "https://www.ft.com/world/asia-pacific/india?format=rss" },

  // 19 Dec (owner said yes): ThePrint's economy page (~4 a day).
  { site: "ThePrint",  section: "Economy",  url: "https://theprint.in/category/economy/feed/" },
  { site: "ThePrint",  section: "India",    url: "https://theprint.in/category/defence/feed/" }, // defence (19 Dec, owner)

  { site: "NDTV Profit", section: "Latest", url: "https://feeds.feedburner.com/ndtvprofit-latest", fast: true },

  // ET Now (19 Dec, owner): the business TV channel's site, ~58 a day, market-focused. Feed is ~600 KB but has ETag.
  { site: "ET Now", section: "Latest", url: "https://www.etnownews.com/feeds/gns-etn-latest.xml", fast: true },

  // Industry news (19 Dec, owner chose "group 2"): ET's sector sites + solar (Mercom) + startups (Inc42). ~2-14 a day each.
  { site: "ETEnergyWorld", section: "Business", url: "https://energy.economictimes.indiatimes.com/rss/topstories" },
  { site: "ETBFSI",        section: "Business", url: "https://bfsi.economictimes.indiatimes.com/rss/topstories" },
  { site: "ETInfra",       section: "Business", url: "https://infra.economictimes.indiatimes.com/rss/topstories" },
  // ETAuto and Firstpost Business: tried 19 Dec (code 61), they block Cloudflare (every read failed, fine from GitHub).
  { site: "ETRealty",      section: "Business", url: "https://realty.economictimes.indiatimes.com/rss/topstories" },
  { site: "ETRetail",      section: "Business", url: "https://retail.economictimes.indiatimes.com/rss/topstories" },
  { site: "ETTelecom",     section: "Tech",     url: "https://telecom.economictimes.indiatimes.com/rss/topstories" },
  { site: "ETPharma",      section: "Business", url: "https://pharma.economictimes.indiatimes.com/rss/topstories" },
  { site: "Mercom India",  section: "Business", url: "https://www.mercomindia.com/feed" },
  { site: "Inc42",         section: "Business", url: "https://inc42.com/feed/" },
  { site: "PV Magazine India", section: "Business", url: "https://www.pv-magazine-india.com/feed/" }, // solar (19 Dec, owner)
  { site: "MediaNama",         section: "Tech",     url: "https://www.medianama.com/feed/" },          // tech policy (19 Dec, owner)
  // Power sector + defence (19 Dec, owner, from the must-reads bookmarks probe; mostly news, a few features a day)
  { site: "Renewable Watch",   section: "Business", url: "https://renewablewatch.in/rss" },
  { site: "Powerline",         section: "Business", url: "https://powerline.net.in/rss" },
  { site: "Defense News",      section: "Business", url: "https://www.defensenews.com/feed/" },
  // More from the owner's bookmarks (19 Dec, owner): government, mining, power T&D, infrastructure
  { site: "ETGovernment",          section: "Economy",     url: "https://government.economictimes.indiatimes.com/rss/topstories" },
  { site: "India Mining Review",   section: "Commodities", url: "https://www.indiaminingreview.com/feed/" },
  { site: "T&D India",             section: "Business",    url: "https://www.tndindia.com/feed/" },
  { site: "Indian Infrastructure", section: "Business",    url: "https://indianinfrastructure.com/rss" },

  // Mining (19 Dec, owner picked Mining Technology from the commodity candidates; ~1-3 a day). Mining.com was tried
  // (code 63) and removed: its bot shield (403 "Access Denied") blocks GitHub AND Cloudflare. Tried again (code 79,
  // owner) after GitHub read it fine once; the Worker got 403 again (and so did GitHub minutes later): removed, code 80.
  { site: "Mining Technology", section: "Commodities", url: "https://www.mining-technology.com/feed/" },
  // 20 Dec (owner: "these belong to the live feed"): checked from Cloudflare itself (/reads/status?probe=1). Mining.com's
  // feed answers our honest checker name (it refused the old reader name, code 64); Indian Express' business feed;
  // Financial Express has no feeds ("disabled") but its Google news sitemap lists every story with its time (`sitemap`:
  // only these sections; brand/marketing pages left out).
  { site: "Mining.com", section: "Commodities", url: "https://www.mining.com/feed/", ua: CHECK_UA },
  { site: "Indian Express", section: "Business", url: "https://indianexpress.com/section/business/feed/", ua: CHECK_UA },
  { site: "Financial Express", section: "Business", url: "https://www.financialexpress.com/news-sitemap.xml", ua: CHECK_UA,
    sitemap: /financialexpress\.com\/(market|money|policy|business\/(?!brandwagon)[a-z-]+)\// },

  { site: "RBI",  section: "Regulators", url: "https://www.rbi.org.in/pressreleases_rss.xml" },
  { site: "RBI",  section: "Regulators", url: "https://www.rbi.org.in/notifications_rss.xml" },
  { site: "SEBI", section: "Regulators", url: "https://www.sebi.gov.in/sebirss.xml" },
  // PIB (owner, 19 Dec: step 5): today's releases the AI marked Important (worker/pib.js). The hub builds this
  // feed straight from the archive's D1 (no web request); the address also answers from outside (/pib/rss).
  { site: "PIB",  section: "Economy", url: "https://api.mktflash.in/pib/rss", pib: true },

  // Every business story of the sites whose feeds carry only part of them (24 Dec, owner): worker/lists.js.
  ...LISTS,
];

const FRESH_FOR = 2 * 1000;    // reuse the whole answer for 2 seconds
// How often each feed is read (29 Dec, owner, so that no other site starts refusing us; before: 5 and 20 seconds).
// Night = 1 AM to 6 AM in India, when little is published; no feed waits past 6 AM for its first morning read.
const FAST_EVERY = 30e3, SLOW_EVERY = 60e3, NIGHT_FAST = 180e3, NIGHT_SLOW = 300e3;
// While anyone is connected the hub looks at the clock this often, although nothing may be due: after ~10 idle seconds
// Cloudflare puts it to sleep and it forgets what is only in memory (whose turn it is, summaries to ask again).
// Seen live 29 Dec: with 30 s between reads it slept in between and asked every site again at each waking.
const AWAKE_EVERY = 5000;
const NIGHT_FROM = 60, NIGHT_TO = 360; // minutes after midnight IST
const DUE_SLACK = 2000; // feeds due within 2 seconds are read together: fewer wake-ups, and a minute timer that comes a moment early still counts
export function feedPace(f, now) {
  if (f.every) return f.every; // a site with its own, slower pace (lists.js), day and night
  const min = (now / 60e3 + 330) % 1440;
  if (min < NIGHT_FROM || min >= NIGHT_TO) return f.fast ? FAST_EVERY : SLOW_EVERY;
  return Math.max(DUE_SLACK, Math.min(f.fast ? NIGHT_FAST : NIGHT_SLOW, Math.round((NIGHT_TO - min) * 60e3)));
}
const PER_FEED = 60;             // the Worker reads only the newest items of each feed (a whole-site list: all of today's)
const LIST_OLD = 24 * 3600e3;  // a whole-site list may bring back an older story its editors touched: never taken as new
const BACK_CHUNK = 20, BACK_MAX = 120e3; // a newly added list's stories of today: rated 20 at a time, at most 2 min each round
const FEED_TIMEOUT = 8000;     // ms: a feed slower than this is skipped for the round (review 2.1)
const ALLOW_ORIGIN = "*";      // (the entry below replaces this with the asking site, if it's ours)

// ---------- Security limits (16 Dec) ----------
// Only these websites may use the feed in a visitor's browser (CORS). Other
// sites get 403. Requests without an Origin (scripts, our GitHub checks) are
// allowed but still rate-limited. EXTRA_ORIGINS (a Worker variable) adds more,
// e.g. http://localhost:8775 for local testing.
// The plain http:// addresses are allowed too (18 Dec): when an internet provider blocks
// the secure connection to GitHub Pages, Chrome falls back to http://mktflash.in after a
// warning, and the page then got 403 for everything (empty feed until the link worked).
// mktflash.pages.dev = the Cloudflare Pages copy of the site (20 Dec, TODO 4.10: moving off GitHub Pages).
const SITES_ALLOWED = ["https://mktflash.in", "https://www.mktflash.in", "https://vedansh-hub.github.io",
  "http://mktflash.in", "http://www.mktflash.in", "https://mktflash.pages.dev"];
// Per internet address (IP). Generous on purpose: mobile networks put many
// people behind one address. A normal reader uses ~1 request a minute.
// Limits live in wrangler.toml ([[ratelimits]]: LIMIT_FEED 1000/min, LIMIT_ARCHIVE 60/min, LIMIT_LIVE 300 new connections/min, LIMIT_SYNC 120/min).
const MAX_LIVE_PER_IP = 250;   // open live connections from one address (mobile networks share addresses; 40 until 17 Dec)
const MAX_MSGS_PER_MIN = 10;   // messages one live connection may send a minute (a page sends 1; pings don't count)
const MAX_MSG_BYTES = 1000;    // a page's message is ~60 bytes
const MAX_QUERY = 100;         // archive search: characters

// ---------- RSS reading (also used by the tests) ----------

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const ENTITY_RE = /&(#x[0-9a-f]+|#\d+|[a-z]+);/gi;
const decode = s => s.indexOf("&") < 0 ? s : s.replace(ENTITY_RE, (m, e) =>
  e[0] === "#" ? String.fromCodePoint(e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : +e.slice(1))
               : ENTITIES[e.toLowerCase()] ?? m);

// Finds <name …>…</name> by plain text search, which is much faster than
// pattern matching. Returns [start, end] of what's inside, or null.
function find(xml, name, from = 0) {
  const open = "<" + name;
  let i = from;
  for (;;) {
    i = xml.indexOf(open, i);
    if (i < 0) return null;
    const c = xml.charCodeAt(i + open.length);
    if (c === 62 || c === 32 || c === 9 || c === 10 || c === 13) break; // ">" or space: the right tag
    i += open.length;                                                     // e.g. <titlex>, keep looking
  }
  const gt = xml.indexOf(">", i);
  if (gt < 0) return null;
  if (xml.charCodeAt(gt - 1) === 47) return [gt + 1, gt + 1, gt + 1];   // <tag/> is empty
  const close = xml.indexOf("</" + name + ">", gt);
  if (close < 0) return null;
  return [gt + 1, close, close + name.length + 3];
}

const CDATA_RE = /<!\[CDATA\[([\s\S]*?)\]\]>|([^<]+|<)/g;

// Text inside <name>…</name>, with CDATA unwrapped and XML entities decoded.
function tag(xml, name) {
  const r = find(xml, name);
  if (!r) return "";
  const v = xml.slice(r[0], r[1]);
  if (v.indexOf("<![CDATA[") < 0) return decode(v).trim();
  return v.replace(CDATA_RE, (all, cdata, rest) => cdata ?? decode(rest)).trim();
}

// Value of an attribute on the first matching <name …> tag.
const ATTR_RE = {};
function attr(xml, name, a, filter) {
  const open = "<" + name + " ";
  for (let i = xml.indexOf(open); i >= 0; i = xml.indexOf(open, i + 1)) {
    const t = xml.slice(i, xml.indexOf(">", i) + 1);
    const v = (ATTR_RE[a] ||= new RegExp(`\\s${a}=["']([^"']*)["']`, "i")).exec(t);
    if (v && (!filter || filter(t))) return decode(v[1]);
  }
  return "";
}

const TAGS_RE = /<[^>]*>/g, SPACE_RE = /\s+/g;
// HTML to plain text. Only the first `max` characters of HTML are cleaned:
// summaries are short, and some feeds (RBI) put whole tables in them.
function plain(html, max = 1000) {
  let h = String(html);
  if (h.length > max) h = h.slice(0, max).replace(/<[^>]*$/, "");
  return decode(h.replace(TAGS_RE, " ")).replace(SPACE_RE, " ").trim();
}
// Long summaries end at a whole word, with "…".
function short(s, max = 300) {
  if (s.length <= max) return s;
  const cut = s.slice(0, max + 1);
  const sp = cut.lastIndexOf(" ");
  return (sp > 0 ? cut.slice(0, sp) : cut.slice(0, max)).trimEnd() + "…";
}

// Dates. Most feeds use the standard "Wed, 16 Dec 2026 00:05:02 +0530".
// Some Indian feeds don't: SEBI gives only "15 Dec, 2026 +0530" (no time),
// NSE gives "16-Dec-2026 01:41:01" (Indian time, without saying so).
const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
const IST = 330; // minutes ahead of UTC
function istDate(y, mon, d, h = 0, mi = 0, s = 0) {
  const m = MONTHS[mon.slice(0, 3).toLowerCase()];
  if (m === undefined) return null;
  return new Date(Date.UTC(+y, m, +d, +h, +mi, +s) - IST * 60000);
}
export function parseDate(s) {
  s = (s || "").trim();
  let m;
  if ((m = /^(\d{1,2}) ([a-z]{3,}),? (\d{4})(?: [+-]\d{4})?$/i.exec(s)))            // 15 Dec, 2026 +0530
    return { date: istDate(m[3], m[2], m[1]), dateOnly: true };
  if ((m = /^(\d{1,2})-([a-z]{3,})-(\d{4}) (\d{1,2}):(\d{2})(?::(\d{2}))?$/i.exec(s))) // 16-Dec-2026 01:41:01
    return { date: istDate(m[3], m[2], m[1], m[4], m[5], m[6] || 0), dateOnly: false };
  // A time with no time zone after it (RBI: "Wed, 16 Dec 2026 10:30:00") is
  // Indian time; read as-is it would count as GMT and land 5½ hours late.
  if (/(\s|T)\d{1,2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(s)) {
    const n = new Date(s.includes("T") ? s + "Z" : s + " GMT");
    if (!isNaN(n)) return { date: new Date(n.getTime() - IST * 60000), dateOnly: false };
  }
  const d = new Date(s);
  return { date: isNaN(d) ? null : d, dateOnly: false };
}

// A date-only headline (SEBI: a day, no time) would sit at midnight, mid-feed or below
// everything. Once Market Flash has seen it arrive (`seen`), that moment is the best time
// we have: it becomes the headline's time (`seenTime: true`), so it lands on top with a real
// time (owner, 18 Dec). Only if seen on its own date or the day after; otherwise (or never
// seen arriving: `seen` null) it stays date-only. Returns true if it changed the headline.
export function timeFromSeen(it) {
  if (!it.dateOnly || !it.seen) return false;
  const gap = Date.parse(it.seen) - Date.parse(it.published);
  if (!(gap >= 0 && gap < 2 * 864e5)) return false;
  it.published = it.seen;
  delete it.dateOnly;
  it.seenTime = true;
  return true;
}

// When a headline reached MKT Flash (ISO): the live feed's order (owner, 24 Dec: a late one lands on top, marked "N min
// late" by the page). `seen` once we saw it arrive, else its publish time. Same rule as arrivedAt() in docs/index.html.
// The Archive keeps the publish time.
export function arrivedAt(it) { return it.seen && it.seen > it.published ? it.seen : it.published; }

// Reads one RSS feed. `feed` is an entry of FEEDS (site and section).
export function parseFeed(xml, feed, limit = Infinity) {
  if (feed.page) return pageItems(xml, feed);
  if (feed.sitemap || feed.pick) return parseSitemapFeed(xml, feed, limit);
  const items = [];
  for (let r, pos = 0; items.length < limit && (r = find(xml, "item", pos)); pos = r[2]) {
    const it = xml.slice(r[0], r[1]);
    const link = tag(it, "link");
    const title = plain(tag(it, "title"));
    if (!title || !link) continue;
    const description = tag(it, "description");
    const { date, dateOnly } = parseDate(tag(it, "pubDate") || tag(it, "dc:date"));
    const item = {
      id: tag(it, "guid") || link,
      title,
      link,
      summary: short(plain(description)),
      published: date ? date.toISOString() : null,
      site: feed.site,
      sources: [feed.section],
    };
    const au = cleanAuthor(tag(it, "dc:creator") || tag(it, "author"), feed.site); // who wrote it, for share pictures (some sites say it here)
    if (au) item.au = au;
    if (dateOnly) item.dateOnly = true;
    if (feed.fast) item.fast = true; // from a breaking feed (the page shows BREAKING while it's new)
    items.push(item);
  }
  return items;
}

// A Google news sitemap (<url><loc>, <news:title>, <news:publication_date>) read like a feed; `feed.sitemap` = the
// pattern a story's address must match (its sections). No summary in a sitemap.
function parseSitemapFeed(xml, feed, limit = Infinity) {
  const items = [];
  for (let r, pos = 0; items.length < limit && (r = find(xml, "url", pos)); pos = r[2]) {
    const it = xml.slice(r[0], r[1]);
    const link = plain(tag(it, "loc")), title = plain(tag(it, "news:title") || tag(it, "n:title"));
    const section = feed.pick ? sectionOf(feed, link) : feed.section; // whole-site lists: the section comes from the address
    if (!title || !link || !section || !(feed.sitemap instanceof RegExp ? feed.sitemap.test(link) : true)) continue;
    const { date } = parseDate(tag(it, "news:publication_date") || tag(it, "n:publication_date"));
    const item = { id: link, title, link, summary: "", published: date ? date.toISOString() : null, site: feed.site, sources: [section] };
    if (feed.fast) item.fast = true;
    items.push(item);
  }
  return items;
}

// A web page read as a list (feed.page): download() has already turned it into its stories (pageStories in lists.js).
function pageItems(text, feed) {
  return JSON.parse(text).flatMap(r => {
    const section = sectionOf(feed, r.u), title = plain(r.t), au = cleanAuthor(r.a, feed.site);
    if (!section || !title) return [];
    return [{ id: r.u, title, link: r.u, summary: short(plain(r.d)), published: new Date(r.at).toISOString(), site: feed.site, sources: [section], ...(au && { au }) }];
  });
}

// Adds items to a Map by id. A story found in several feeds of the same
// site is kept once, tagged with each section.
export function mergeInto(byId, items) {
  let added = 0;
  for (const it of items) {
    const had = byId.get(it.id);
    if (had) {
      for (const s of it.sources) if (!had.sources.includes(s)) had.sources.push(s);
      if (it.fast) had.fast = true;
      continue;
    }
    byId.set(it.id, it);
    added++;
  }
  return added;
}

export const sortSections = list => list.sort((a, b) => SECTIONS.indexOf(a) - SECTIONS.indexOf(b));
export const SITES = [...new Set(FEEDS.map(f => f.site))];

export async function fetchFeed(f) {
  const res = await fetch(f.url, { headers: { "User-Agent": "Mozilla/5.0 (personal RSS reader)" } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

// ---------- The Worker ----------
//
// One shared "hub" (a Cloudflare Durable Object) keeps the headline list for
// everyone, in its own small database, so it survives restarts and answers
// at once. It reads the feeds on a timer (an "alarm": fast feeds every 5 s,
// others every 20 s, while anyone is connected; a Cloudflare timer wakes it
// every minute otherwise), records when Market Flash FIRST SAW each headline
// (`seen`), and PUSHES new headlines to open pages over a live connection
// (WebSocket). Pages that can't keep a live connection ask over HTTP as before:
//   ?v=<code>      "I already have this version" -> {"same":true,"v":…}
//   ?since=<time>  only headlines that reached us after that time (+ recent date-only ones)
//   ?changed=<time> older headlines that got a mark, rating, summary or repeat link after that time
//   ?rest=<time>   the rest of the last 24 hours: what the opening list left out, from that time back
//   (nothing)      the newest FULL_LIST headlines + Important / Notable ones of HOT_DAYS days
// Needs the Workers Paid plan (Durable Objects; plenty of CPU per request).

// Which code is answering (the checks print it). CODE + CODE_SEQ: raise them only when the headline part changes (the Hub and what it
// uses: feeds, reader, AI desk, grouping, tags) or every reader should get the blue dot: the hub restarts and all open pages show it.
// Everything else behind the pages (Radar, PIB, Insights, Signals, chat, Console…) runs new code at once: change only SIDE.
const SIDE = "54 · 2027-01-02 (monthly complaints reports)"; // shown by /reads/status
const CODE = "2027-01-02 (Business Standard switched off while it refuses us, asked once a week)";
// A red headline needs a (full) summary unless it has a current one; a bronze one needs any current one.
const needsSummary = it => !(it.ai.s && it.ai.sv >= SUMMARY_V && (it.ai.l !== "major" || !it.ai.sk));
const SUM_FRESH = 30 * 60e3; // only headlines seen arriving in the last 30 min get an article summary
const AU_FROM = "2026-12-25T14:32:00Z"; // authors are kept for headlines that arrive from here on (owner: "don't do for old headlines")
const LINE_WAIT = 6e3; // once rated, a headline waits at most this much longer for our own line; later = added live
const HOLD_MAX = 30e3; // a new headline waits at most this long for its AI work (owner, 18 Dec night)
// A red/bronze headline released without its summary (19 Dec, owner: "can't see AI summary of notable"): a
// brand-new article page is often not readable yet, so the summary writer skipped it. Asked again later.
const SUM_RETRY = [3 * 60e3, 12 * 60e3];
const CODE_SEQ = 214; // raise by 1 with every change to the headline part: a hub on a lower number restarts
// The hub's name. A busy hub never gets swapped for new code by itself, so:
// bump HUB_GEN only if a hub ever gets stuck on old code that predates the
// self-restart below (that starts a fresh, empty hub; it refills in a minute).
const HUB_GEN = 2;
const MAX_PARSES = 100;        // feeds read per refresh (paid plan: no tight CPU limit; was 6 on the free plan)
const KEEP_DAYS = 90;          // the archive: headlines kept in the hub's database
const MEM_DAYS = 3, MEM_MAX = 6000; // the live list works from the last few days, kept in memory
const ARCHIVE_PAGE = 100;      // headlines per archive page
const CHANGES_PAGE = 250;      // headlines per /changes answer (the archive copier, TODO 1.1)
const FULL_LIST = 300;         // headlines in an answer without ?since (800 until 24 Dec), plus…
const HOT_DAYS = 3;            // …every Important / Notable one of today and the 2 days before (IST; owner, 24 Dec)
const FULL_DAY = 864e5;        // …and, asked for right after (?rest=), everything of the last 24 hours
const DATE_ONLY_DAYS = 2;      // date-only items (SEBI) are always sent if this recent
const AI_QUIET_N = 5, AI_QUIET_MIN = 15; // /health: this many newest headlines without a rating, over this many minutes = the AI has stopped
const IDLE_AFTER = 45 * 1000;  // no live connection and no request for this long: stop the reading timer

// Local tests only: MOCK_FEEDS points every feed at a test server.
const feedsFor = env => env?.MOCK_FEEDS ? FEEDS.map(f => ({ ...f, url: `${env.MOCK_FEEDS}?u=${encodeURIComponent(f.url)}` })) : FEEDS;

async function download(f, prev, env) {
  if (f.pib) { // PIB's Important releases: read from our own database, same answer shape as a web feed
    if (!env?.ARCHIVE) throw new Error("no archive database");
    // The same time limit as a web feed: a stuck database must not hold up the round.
    let timer;
    const late = new Promise((_, no) => { timer = setTimeout(() => no(new Error("timeout (own database)")), FEED_TIMEOUT); });
    const xml = await Promise.race([pibFeedXml(d1(env.ARCHIVE)), late]).finally(() => clearTimeout(timer));
    const bytes = new TextEncoder().encode(xml).buffer;
    return { bytes, hash: new Uint8Array(await crypto.subtle.digest("SHA-1", bytes)).join(","), etag: null, modified: null };
  }
  const headers = { "User-Agent": f.ua || "Mozilla/5.0 (personal RSS reader)" };
  if (prev?.etag) headers["If-None-Match"] = prev.etag;
  if (prev?.modified) headers["If-Modified-Since"] = prev.modified;
  // "no-store": no cache in between (Cloudflare's included) may hand us an older copy.
  // A time limit per feed (review 2.1): a slow or stuck site can't hold up the hub; it's
  // skipped this round and tried again at its normal pace.
  const signal = AbortSignal.timeout(FEED_TIMEOUT);
  let res;
  try { res = await fetch(f.url, { headers, cache: "no-store", signal }); }
  catch (e) { if (!/cache/i.test(e.message)) throw e; res = await fetch(f.url, { headers, signal }); }
  if (res.status === 304 && prev) return { notModified: true };
  if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { status: res.status });
  let bytes = await res.arrayBuffer(); // the body is covered by the same time limit
  if (f.page) bytes = new TextEncoder().encode(JSON.stringify(pageStories(new TextDecoder().decode(bytes), f.url))).buffer; // only its stories: the rest of the page changes all the time
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-1", bytes)).join(",");
  return { bytes, hash, etag: res.headers.get("etag"), modified: res.headers.get("last-modified") };
}

// Why a feed failed, in a few words for /health and Console → Limits (29 Dec, owner: Business Standard failed and nobody could say why).
const isRefusal = e => [401, 403, 429, 451].includes(e?.status);
export function failWhy(e) {
  if (isRefusal(e)) return `refused, HTTP ${e.status}`;
  if (e?.status) return `error, HTTP ${e.status}`;
  if (e?.name === "TimeoutError" || /^timeout|timed out/i.test(e?.message || "")) return "too slow";
  return "error: " + String(e?.message || e).slice(0, 80);
}
// A site that refuses us is asked less often (owner, 29 Dec): two more tries at the normal pace (some sites refuse a single
// read now and then), then after 1, 2 and every 5 minutes. The first good answer brings the normal pace back.
export const refusedWait = n => n <= 2 ? 0 : [60e3, 120e3][n - 3] || 300e3;
// Switched off (owner, 2 Jan, Business Standard): a `weekly` page that refused three times in a row is asked once a week and is no
// problem for /health any more. It stays off until it really answers; then it is read at its own pace again.
const WEEK = 7 * 864e5;
export const switchedOff = (f, st) => !!f.weekly && (st?.refused || 0) >= 3;

const CORS = {
  "Access-Control-Allow-Origin": ALLOW_ORIGIN,
  "Cache-Control": "no-store",
};
const json = body => new Response(body, { headers: { ...CORS, "Content-Type": "application/json; charset=utf-8" } });

export class Hub {
  constructor(state, env) {
    this.state = state;
    this.env = env;
    this.sql = state.storage.sql;
    this.feeds = feedsFor(env);
    this.feedState = new Map(); // url -> { etag, modified, hash, next, failed, known }
    this.items = new Map();     // id -> headline (with `seen`)
    this.stories = new Map();   // story key -> id: one story in a site's feed and in its whole-site list (worker/lists.js)
    this.held = new Map();      // id -> new headline waiting for its AI work (shown once final; owner, 18 Dec)
    this.raw = new Map();       // id -> the publisher's description, in memory only: what our own line and Highlights are written from
    this.lining = new Map();    // id -> our own line being written (askLine)
    this.unsaved = new Map();   // feed url -> { d, ids }: read, but some of its new headlines are still held (saveFeeds)
    this.v = "";                // version code of the list
    this.full = null;           // cached full answer (text)
    this.running = null;        // the refresh in progress
    this.lastAsk = 0;           // last HTTP request
    // Answer "ping" without waking the hub (keeps live connections open cheaply).
    try { state.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong")); } catch {}
    state.blockConcurrencyWhile(async () => this.load());
  }

  load() {
    this.sql.exec("CREATE TABLE IF NOT EXISTS items (id TEXT PRIMARY KEY, published TEXT, json TEXT)");
    this.sql.exec("CREATE TABLE IF NOT EXISTS feeds (url TEXT PRIMARY KEY, etag TEXT, modified TEXT, hash TEXT)");
    // When a whole-site list was first read: its stories from before that moment are filled in quietly, not "new".
    this.sql.exec("CREATE TABLE IF NOT EXISTS lists (url TEXT PRIMARY KEY, at INTEGER)");
    this.listFrom = new Map(this.sql.exec("SELECT url, at FROM lists").toArray().map(r => [r.url, r.at]));
    this.sql.exec("CREATE INDEX IF NOT EXISTS items_published ON items (published, id)");
    // The archive database (D1, TODO 1.1) copies headlines from here: every write gets a rising
    // change number (`rev`), so the copier can ask "what changed after X?" (/changes). Rows stored
    // before this had none: they start at 0 and are copied once, in id order.
    if (!this.sql.exec("PRAGMA table_info(items)").toArray().some(c => c.name === "rev"))
      this.sql.exec("ALTER TABLE items ADD COLUMN rev INTEGER NOT NULL DEFAULT 0");
    this.sql.exec("CREATE INDEX IF NOT EXISTS items_rev ON items (rev, id)");
    this.rev = this.sql.exec("SELECT MAX(rev) AS m FROM items").toArray()[0]?.m || 0;
    // Only the last few days in memory (the live list); the archive (KEEP_DAYS, 90 days) stays in the database.
    const from = new Date(Date.now() - MEM_DAYS * 864e5).toISOString(), fixed = [];
    // Also ones published earlier that only reached us these days (`rev` = when a row was last written).
    for (const r of this.sql.exec("SELECT json FROM items WHERE published >= ? OR rev >= ? ORDER BY published DESC LIMIT ?", from, Date.parse(from), MEM_MAX)) {
      const it = JSON.parse(r.json);
      this.noteStory(it); // hidden ones too: they must not come back through the other feed
      if (arrivedAt(it) < from || it.ai?.off) continue; // off = archive only (sport, entertainment, party politics)
      delete it.image; // pictures are no longer sent (review 2.5); older stored headlines still had one
      // A story can't be published after we first saw it: undo re-stamps stored before 17 Dec.
      if (it.seen && it.published > it.seen) it.published = it.seen;
      if (timeFromSeen(it)) fixed.push(it); // SEBI items stored at midnight before 18 Dec
      this.items.set(it.id, it);
    }
    if (fixed.length) { // store them once with their new time (and a new change number, so the archive copies it)
      const rev = this.rev = Math.max(Date.now(), this.rev + 1);
      for (const it of fixed) this.sql.exec("INSERT OR REPLACE INTO items (id, published, json, rev) VALUES (?, ?, ?, ?)", it.id, it.published, JSON.stringify(it), rev);
    }
    // Red headlines of the last day without an article summary yet (e.g. rated before summaries existed,
    // owner 18 Dec): ask for them once when the hub starts (newest 20; the daily cap still applies).
    const dayAgo = Date.now() - 864e5;
    // Also summaries written by an older version of the instructions (ai.sv < SUMMARY_V): redone.
    const newest = (a, b) => (a.published < b.published ? 1 : -1);
    // Only (a) summaries written by an older version (redo) and (b) headlines seen in the last 30 min (a restart
    // lost their retry). NOT every headline that never got one: a blocked site's headlines were re-asked at
    // EVERY hub start, and the hub restarts often at night, which used up the whole daily cap before morning
    // (found 19 Dec: 80 red + 400 bronze used by 9 AM IST, so new ones got none).
    const worth = it => it.link && Date.parse(it.published) > dayAgo && needsSummary(it) && (it.ai.s || (it.seen && Date.now() - Date.parse(it.seen) < SUM_FRESH));
    const noSum = [...this.items.values()].filter(it => it.ai?.l === "major" && worth(it)).sort(newest).slice(0, 30)
      // Notable (bronze): short Haiku summaries (owner, 18 Dec), newest 60 of the last day
      .concat([...this.items.values()].filter(it => it.ai?.l === "notable" && worth(it)).sort(newest).slice(0, 60));
    if (noSum.length) setTimeout(() => this.summarySoon(noSum), 5000);
    // Once (27 Dec, owner): the Important / Notable ones on the feed that the reading faults of code 205 and before left without.
    if (!this.listFrom.has("once:refill-206")) setTimeout(() => {
      this.sql.exec("INSERT OR REPLACE INTO lists (url, at) VALUES (?, ?)", "once:refill-206", Date.now());
      this.listFrom.set("once:refill-206", Date.now());
      this.summarySoon([...this.items.values()].filter(it => (it.ai?.l === "major" || it.ai?.l === "notable") && it.link && !it.ai.s && !it.g).sort(newest).slice(0, 20));
    }, +this.env.REFILL_MS || 60e3); // a minute later: by then the AI desk runs the new code too
    for (const r of this.sql.exec("SELECT url, etag, modified, hash FROM feeds"))
      this.feedState.set(r.url, { etag: r.etag, modified: r.modified, hash: r.hash, next: 0, known: true });
    this.loadPace();
    this.bump();
  }

  // When each feed's next turn is, and since when and why it fails, kept in one row of the database: a hub that starts again
  // (new code, or woken with nobody connected) goes on where it was instead of asking all sites at once.
  // A feed whose new headlines are still held for the AI is noted as due now: a restart must read it again (saveFeeds).
  savePace() {
    const row = {};
    for (const f of this.feeds) {
      const st = this.feedState.get(f.url);
      if (st) row[f.url] = { next: this.unsaved.has(f.url) ? 0 : st.next || 0, ...(st.failed && { failed: true, failedSince: st.failedSince, why: st.why, refused: st.refused }) };
    }
    this.sql.exec("INSERT OR REPLACE INTO pace (k, v) VALUES ('feeds', ?)", JSON.stringify(row));
  }
  loadPace() {
    this.sql.exec("CREATE TABLE IF NOT EXISTS pace (k TEXT PRIMARY KEY, v TEXT)");
    let row = {};
    try { row = JSON.parse(this.sql.exec("SELECT v FROM pace WHERE k = 'feeds'").toArray()[0]?.v || "{}"); } catch {}
    for (const f of this.feeds) if (row[f.url]) this.feedState.set(f.url, { ...this.feedState.get(f.url), ...row[f.url], next: Math.min(row[f.url].next, Date.now() + (switchedOff(f, row[f.url]) ? WEEK : f.every || NIGHT_SLOW)) });
  }

  // Which headline a story of a whole-site list's site is, whatever feed brings it.
  noteStory(it) {
    const k = storyKey(it);
    if (!k || this.stories.has(k)) return;
    this.stories.set(k, it.id);
    if (this.stories.size > 20000) for (const old of [...this.stories.keys()].slice(0, 5000)) this.stories.delete(old);
  }

  // The live list keeps the last MEM_DAYS (at most MEM_MAX) in memory.
  trimMemory() {
    const from = new Date(Date.now() - MEM_DAYS * 864e5).toISOString();
    for (const [id, it] of this.items) if (arrivedAt(it) < from) this.items.delete(id);
    for (const id of this.raw.keys()) if (!this.items.has(id) && !this.held.has(id)) this.raw.delete(id);
    if (this.items.size > MEM_MAX) for (const it of this.sorted().slice(MEM_MAX)) this.items.delete(it.id);
  }
  // The archive keeps KEEP_DAYS; older headlines are deleted (about once an hour).
  prune() {
    if (Date.now() - (this.lastPrune || 0) < 3600e3) return;
    this.lastPrune = Date.now();
    this.sql.exec("DELETE FROM items WHERE published < ?", new Date(Date.now() - (KEEP_DAYS + 1) * 864e5).toISOString());
  }

  // The archive page: headlines published up to `until` (when the archive was
  // opened), newest first, ARCHIVE_PAGE at a time (`after` = where the last page
  // ended), optionally only those whose headline or summary contains every word of `q`.
  archive(url) {
    const p = url.searchParams;
    const until = isNaN(Date.parse(p.get("until"))) ? new Date().toISOString() : new Date(p.get("until")).toISOString();
    const words = (p.get("q") || "").slice(0, MAX_QUERY).toLowerCase().split(/\s+/).filter(Boolean).slice(0, 6);
    let curPub = until, curId = "\uffff";
    try { const c = JSON.parse(p.get("after") || "null"); if (c && c.p && c.i) { curPub = c.p; curId = c.i; } } catch {}
    const like = w => "%" + w.replace(/[\\%_]/g, m => "\\" + m) + "%";
    const items = [];
    let more = false;
    // Scan in batches; word matches are checked on the headline and summary only.
    for (let round = 0; round < 20 && items.length < ARCHIVE_PAGE; round++) {
      const rows = this.sql.exec(
        `SELECT id, published, json FROM items WHERE published <= ? AND (published < ? OR (published = ? AND id < ?))` +
        words.map(() => " AND json LIKE ? ESCAPE '\\'").join("") + " ORDER BY published DESC, id DESC LIMIT 300",
        until, curPub, curPub, curId, ...words.map(like)).toArray();
      for (const r of rows) {
        curPub = r.published; curId = r.id;
        const it = JSON.parse(r.json); delete it.image; // older stored headlines still had a picture link
        const text = (it.title + " " + (it.summary || "")).toLowerCase();
        if (words.every(w => text.includes(w))) { items.push(it); if (items.length >= ARCHIVE_PAGE) break; }
      }
      if (items.length >= ARCHIVE_PAGE) { more = true; break; }
      if (rows.length < 300) break;   // reached the oldest
      more = true;                    // a full batch: there may be more further back
    }
    const oldest = this.sql.exec("SELECT MIN(published) AS m FROM items").toArray()[0]?.m || null;
    return JSON.stringify({ until, q: words.join(" "), oldest, code: `${CODE_SEQ} · ${CODE}`, sections: SECTIONS, sites: SITES,
      items, after: more ? { p: curPub, i: curId } : null });
  }

  // For the archive copier only (the Worker's minute timer; 404 from outside): headlines written
  // after the cursor (rev, id), oldest change first, CHANGES_PAGE at a time. An indexed read of a
  // few hundred rows: a few milliseconds of the hub's time.
  changes(url) {
    const p = url.searchParams, r = +p.get("r") || 0, i = p.get("i") || "";
    const rows = this.sql.exec("SELECT rev AS r, id, json FROM items WHERE (rev, id) > (?, ?) ORDER BY rev, id LIMIT ?",
      r < 0 ? -1 : r, i, CHANGES_PAGE).toArray();
    return JSON.stringify({ rows });
  }

  // A feed is noted as read ("nothing new until it changes") only once every headline it brought is stored.
  // Until 25 Dec it was noted at once: a restart during the AI work lost the held headlines until that feed
  // changed again (hours for a quiet one such as RBI). Now the restarted hub simply reads the feed again.
  saveFeeds() {
    if (this.bundling) return; // a feed was just read and its news isn't stored yet (the next flush, within 50 ms)
    for (const [url, { d, ids }] of this.unsaved) {
      for (const id of ids) if (!this.held.has(id)) ids.delete(id);
      if (ids.size) continue;
      this.unsaved.delete(url);
      this.sql.exec("INSERT OR REPLACE INTO feeds (url, etag, modified, hash) VALUES (?, ?, ?, ?)", url, d.etag || "", d.modified || "", d.hash);
    }
  }

  bump() { this.v = Date.now().toString(36) + this.items.size.toString(36); this.full = null; }

  // Newest arrival first (arrivedAt); arrived together = newest published first.
  sorted() { return [...this.items.values()].sort((a, b) => arrivedAt(b).localeCompare(arrivedAt(a)) || b.published.localeCompare(a.published)); }

  // Feeds that fail now, without the ones switched off on purpose.
  failing() { return this.feeds.filter(f => this.feedState.get(f.url)?.failed && !switchedOff(f, this.feedState.get(f.url))); }
  errors() { return this.failing().map(f => `${f.site} ${f.section}`); }

  // Reads every feed that is due; merges, stores and pushes what's new.
  refresh() {
    if (this.running) return this.running;
    this.running = (async () => {
      const now = Date.now();
      let paged = false; // pages of one site are opened one after the other, a round apart, never all at once
      const due = this.feeds.filter(f => now >= (this.feedState.get(f.url)?.next || 0) - DUE_SLACK && !(f.page && (paged || !(paged = true))))
        .sort((a, b) => (b.fast ? 1 : 0) - (a.fast ? 1 : 0)).slice(0, MAX_PARSES);
      // Timing statistics (/stats): how long each feed took. Since code 18 each feed's news is
      // stored and pushed as soon as that feed arrives, so nothing waits for the slowest feed.
      const t0 = Date.now(), took = new Map(), results = new Array(due.length);
      const fresh = [], changed = [], quiet = [];        // everything this round (returned)
      let outFresh = [], outChanged = [], outQuiet = [], flushTimer = null;
      // Store and push what one or more feeds brought. Called as feeds arrive (bundled over
      // 50 ms), so a fast feed's news never waits for a slow one (review 2.1).
      const flush = () => {
        clearTimeout(flushTimer); flushTimer = null;
        // New headlines wait for their AI work and are shown once final (`hold`); with no AI they go out now.
        const hold = this.env.RATER ? outFresh : [];
        const list = [...(this.env.RATER ? [] : outFresh), ...outChanged, ...outQuiet];
        outFresh = []; outChanged = []; outQuiet = [];
        if (hold.length) this.holdUntilFinal(hold);
        if (!list.length) { this.bundling = false; return this.saveFeeds(); }
        const rev = this.rev = Math.max(Date.now(), this.rev + 1); // always rising, even if the clock steps back
        for (const it of list) this.sql.exec("INSERT OR REPLACE INTO items (id, published, json, rev) VALUES (?, ?, ?, ?)", it.id, it.published, JSON.stringify(it), rev);
        this.bundling = false;
        this.saveFeeds();
        this.trimMemory(); // the database keeps them for the archive
        this.bump();
        // Send everything that changed, quiet ones included: the version code covers them all,
        // so a page that missed them would otherwise think it's up to date.
        this.push(list);
      };
      const handle = (f, d) => {
        const prev = this.feedState.get(f.url) || {};
        const firstRead = !prev.known; // a feed read for the first time: its old headlines aren't "new"
        const next = now + feedPace(f, now);
        if (d.notModified || prev.hash === d.hash) {
          this.feedState.set(f.url, { ...prev, failed: false, failedSince: 0, why: "", refused: 0, next });
          return;
        }
        this.feedState.set(f.url, { etag: d.etag, modified: d.modified, hash: d.hash, failed: false, known: true, next });
        this.bundling = true;
        // Noted in the database by saveFeeds(), once what it brought is stored (headlines still held from its last read count too).
        const waiting = this.unsaved.get(f.url)?.ids || new Set();
        this.unsaved.set(f.url, { d: { etag: d.etag, modified: d.modified, hash: d.hash }, ids: waiting });
        const seenAt = new Date(Date.now()).toISOString(); // when THIS feed's news arrived
        if (f.pick && !this.listFrom.has(f.url)) {
          this.listFrom.set(f.url, now);
          this.sql.exec("INSERT OR REPLACE INTO lists (url, at) VALUES (?, ?)", f.url, now);
        }
        const listFrom = f.pick ? this.listFrom.get(f.url) : 0, listDay = Math.floor((listFrom + IST * 60e3) / 864e5) * 864e5 - IST * 60e3;
        for (const it of parseFeed(new TextDecoder().decode(d.bytes), f, f.pick ? Infinity : PER_FEED)) {
          if (!it.published) continue; // undated: skipped, never stamped "now"
          const same = this.stories.get(storyKey(it)); // this site's other feed had it, perhaps under another id
          if (same) it.id = same;
          // The publisher's description is never stored or shown (owner, 27 Dec): it only waits in memory for our own line and the
          // Highlights to be written from it. PIB's entries come from our own database: that text is ours already.
          const words = f.pib ? "" : it.summary || "";
          if (!f.pib) it.summary = "";
          if (this.held.has(it.id)) { const h = this.held.get(it.id); if (words && !this.raw.has(it.id)) this.raw.set(it.id, words); if (!h.au && it.au) h.au = it.au; waiting.add(it.id); continue; } // waiting for its AI work: not new again
          const had = this.items.get(it.id);
          // Older than the live list but already in the archive: not new (don't stamp it "seen now").
          if (!had && this.sql.exec("SELECT 1 FROM items WHERE id = ? LIMIT 1", it.id).toArray().length) continue;
          // Older than the archive keeps (pruned, but still in a slow feed): it would come back as "new" again and again.
          if (!had && !firstRead && Date.parse(it.published) < now - KEEP_DAYS * 864e5) continue;
          // A list's older stories: from before the day it was added (owner: "from today"), or touched again by the site.
          if (!had && f.pick && Date.parse(it.published) < Math.max(listDay, now - LIST_OLD)) continue;
          if (had) {
            let touched = false;
            if (words && !had.summary && !this.raw.has(it.id) && !had.nl && !had.g && !had.ai?.s && had.seen && now - Date.parse(had.seen) < 864e5) { this.raw.set(it.id, words); this.lineSoon([had]); } // lists have no description, feeds do
            if (!had.au && it.au && had.seen >= AU_FROM) { had.au = it.au; touched = true; } // nor the author
            for (const s of it.sources) if (!had.sources.includes(s)) { had.sources.push(s); touched = true; }
            // Keep the EARLIEST time seen. Sites (e.g. CNBC) re-stamp a story with a later time when they
            // update it; following that would push old stories back to the top (owner's rule: strict
            // publish-time order). A correction to an earlier time (e.g. a time-zone fix) still applies.
            // (Not for a SEBI item timed by when we saw it: the feed's midnight isn't a correction.)
            if (!had.seenTime && it.published < had.published) { had.published = it.published; touched = true; }
            if (touched) { sortSections(had.sources); changed.push(had); if (!outChanged.includes(had)) outChanged.push(had); }
            continue;
          }
          // A time in the FUTURE is the site's mistake (owner, 20 Dec: NDTV Profit once stamped one ~3 h ahead, which
          // would pin it on top): use the moment we read it instead (1 min allowed for clock differences).
          if (Date.parse(it.published) > Date.parse(seenAt) + 60000) { it.published = seenAt; it.futureFixed = true; }
          const fillIn = f.pick && Date.parse(it.published) < listFrom; // out before we started reading this list
          this.noteStory(it);
          if (words) this.raw.set(it.id, words);
          it.seen = fillIn || (firstRead && !f.pick) || this.items.size === 0 ? null : seenAt; // first seen by Market Flash
          timeFromSeen(it); // SEBI (date only): its time = when we first saw it
          delete it.fast;
          if (fillIn && this.env.RATER) { this.held.set(it.id, it); waiting.add(it.id); (this.back ??= []).push(it); continue; } // rated like any other, then added in its place
          if (it.seen && this.env.RATER) { this.held.set(it.id, it); waiting.add(it.id); } // shown once final (holdUntilFinal)
          else this.items.set(it.id, it);
          if (it.seen) { fresh.push(it); outFresh.push(it); } else { quiet.push(it); outQuiet.push(it); } // new feed's old headlines: "seen": null, added quietly
        }
        this.fillBack();
        if (outFresh.length || outChanged.length || outQuiet.length) flushTimer ??= setTimeout(flush, 50);
      };
      await Promise.all(due.map(async (f, idx) => {
        try { const d = await download(f, this.feedState.get(f.url), this.env); results[idx] = { status: "fulfilled", value: [f, d] }; took.set(f, Date.now() - t0); handle(f, d); }
        catch (e) { results[idx] = { status: "rejected", reason: e }; took.set(f, Date.now() - t0); }
      }));
      flush(); // whatever is still bundled
      this.noteTiming(due, took, results);
      for (const f of due) { // failed or timed-out downloads: try again at the normal pace
        const r = results[due.indexOf(f)];
        if (r.status !== "fulfilled") {
          const prev = this.feedState.get(f.url) || {}, off = switchedOff(f, prev), refused = isRefusal(r.reason) ? (prev.refused || 0) + 1 : off ? prev.refused : 0;
          this.feedState.set(f.url, { ...prev, failed: true, failedSince: prev.failedSince || now, why: failWhy(r.reason), refused, next: now + (switchedOff(f, { refused }) ? WEEK : Math.max(feedPace(f, now), refusedWait(refused))) });
        }
      }
      if (due.length) this.savePace();
      return fresh;
    })().finally(() => { this.running = null; });
    return this.running;
  }

  // Feed timing statistics (in memory, last ~2,000 rounds), shown at GET /stats.
  noteTiming(due, took, results) {
    const st = this.stats ??= { since: new Date().toISOString(), rounds: [], feeds: new Map() };
    const fast = due.filter(f => f.fast).map(f => took.get(f));
    const all = due.map(f => took.get(f));
    if (!all.length) return;
    const round = Math.max(...all), fastDone = fast.length ? Math.max(...fast) : round;
    st.rounds.push({ at: Date.now(), n: due.length, round, waited: round - fastDone,
      slowest: due[all.indexOf(round)].site + " " + due[all.indexOf(round)].section });
    if (st.rounds.length > 2000) st.rounds.splice(0, st.rounds.length - 2000);
    due.forEach((f, i) => {
      const k = `${f.site} ${f.page || (f.pick ? "whole site" : f.section)}${f.fast ? " (fast)" : ""}`, ms = all[i], failed = results[i].status === "rejected";
      const e = st.feeds.get(k) || { reads: 0, failed: 0, totalMs: 0, maxMs: 0, over3s: 0 };
      e.reads++; e.totalMs += ms; e.maxMs = Math.max(e.maxMs, ms); if (ms > 3000) e.over3s++; if (failed) e.failed++;
      st.feeds.set(k, e);
    });
  }
  // Health (review 2.2): for the owner's uptime monitor, not shown to readers. Answers 503
  // when news has stopped (no new headline for longer than the quietest normal gap, measured
  // on real headlines: <=8 min 7am-midnight IST, up to ~1 h at night) or when a source has
  // been failing for over an hour; the body says what's wrong.
  // Also 503 when the AI has stopped (key out of credit, daily cap used up, Anthropic down): headlines then go out
  // plain. Sign: the newest AI_QUIET_N headlines all came out without a rating, over at least AI_QUIET_MIN minutes
  // (repeats aside, they are never rated; in normal running every headline has one: 442 of 442 on 25 Dec).
  aiProblem(now) {
    if (!this.env.RATER) return null;
    const since = new Date(now - 6 * 3600e3).toISOString(), until = new Date(now - 2 * 60e3).toISOString(); // a late answer may still come
    const list = [...this.items.values()].filter(it => it.seen && it.seen > since && it.seen < until && !it.g).sort((a, b) => (a.seen < b.seen ? 1 : -1));
    const n = list.findIndex(it => it.ai?.l), plain = n < 0 ? list : list.slice(0, n);
    if (plain.length < AI_QUIET_N) return null;
    const mins = Math.round((now - Date.parse(plain.at(-1).seen)) / 60000);
    return mins >= AI_QUIET_MIN ? `AI has stopped: the newest ${plain.length} headlines have no rating (${mins} min). Check the credit and limits in the Anthropic Console` : null;
  }
  healthAnswer() {
    const now = Date.now(), ist = new Date(now + 5.5 * 3600e3), h = ist.getUTCHours(), weekend = [0, 6].includes(ist.getUTCDay());
    const limitMin = +this.env.HEALTH_LIMIT_MIN || (h < 7 ? 120 : weekend ? 60 : 30);
    const failMin = +this.env.HEALTH_FAIL_MIN || 60;
    let newest = 0;
    for (const it of this.items.values()) if (it.seen) { const t = Date.parse(it.seen); if (t > newest) newest = t; }
    const ageMin = newest ? Math.round((now - newest) / 60000) : null;
    const failingNow = [], failingLong = [];
    const off = this.feeds.filter(f => switchedOff(f, this.feedState.get(f.url))).map(f => { const st = this.feedState.get(f.url);
      return `${f.site} ${f.page || f.section} (${st.why}, next try ${new Date(st.next).toISOString().slice(0, 16)}Z)`; });
    for (const f of this.failing()) { const st = this.feedState.get(f.url);
      const mins = st.failedSince ? Math.round((now - st.failedSince) / 60000) : 0;
      const name = `${f.site} ${f.page || (f.pick ? "whole site" : f.section)} (${mins} min${st.why ? ", " + st.why : ""})`; failingNow.push(name); if (mins >= failMin) failingLong.push(name); }
    const stale = ageMin !== null && ageMin > limitMin;
    const ai = this.aiProblem(now);
    const problems = [...(ai ? [ai] : []), ...(stale ? [`no new headline for ${ageMin} min (limit ${limitMin})`] : []), ...failingLong.map(n => `failing for over ${failMin} min: ${n}`)];
    return new Response(JSON.stringify({ ok: !problems.length, problems, newestHeadlineSeenMinAgo: ageMin, limitMin, failingNow, switchedOff: off, feeds: this.feeds.length, code: `${CODE_SEQ} · ${CODE}`, checkedAt: new Date(now).toISOString() }, null, 1),
      { status: problems.length ? 503 : 200, headers: { ...CORS, "Content-Type": "application/json; charset=utf-8" } });
  }
  statsAnswer() {
    const st = this.stats; if (!st) return JSON.stringify({ note: "no reading rounds yet" });
    const R = st.rounds, pct = n => R.length ? +(100 * n / R.length).toFixed(1) : 0;
    const w = R.map(r => r.waited).sort((a, b) => a - b), q = p => w.length ? w[Math.min(w.length - 1, Math.floor(p * w.length))] : 0;
    return JSON.stringify({
      code: `${CODE_SEQ} · ${CODE}`, collectingSince: st.since, rounds: R.length,
      note: "Since code 18 news never waits for slow feeds; these show how much slower the slowest feed was than the fast ones (what fast news would have waited before), and timed-out feeds (8 s limit) count as failed.",
      slowestFeedBehindFastOnes_ms: { median: q(0.5), p90: q(0.9), p99: q(0.99), max: w.at(-1) || 0 },
      roundsWithASlowFeed_pct: { over1s: pct(R.filter(r => r.waited > 1000).length), over3s: pct(R.filter(r => r.waited > 3000).length), over8s_timedOut: pct(R.filter(r => r.waited >= 7900).length) },
      slowestFeeds: Object.entries(R.filter(r => r.waited > 1000).reduce((a, r) => (a[r.slowest] = (a[r.slowest] || 0) + 1, a), {})).sort((a, b) => b[1] - a[1]).slice(0, 8),
      feeds: [...st.feeds.entries()].map(([k, e]) => ({ feed: k, reads: e.reads, avgMs: Math.round(e.totalMs / e.reads), maxMs: e.maxMs, over3s: e.over3s, failed: e.failed })).sort((a, b) => b.avgMs - a.avgMs),
    }, null, 1);
  }

  // How many pages are connected live right now (shown on the page as a
  // person icon + count). Sent to everyone ~1 s after anyone joins or leaves,
  // so a burst of arrivals sends one message, not one each.
  // Counting walks every connection, so it's done once per update, not per joiner (17 Dec).
  viewers() { return this.nViewers ??= this.state.getWebSockets().filter(w => w.readyState === 1).length; }
  // The people count readers see is NOT sent from here any more (owner, 20 Dec, Worker code 142): every page,
  // the live feed included, keeps a quiet connection to the Stats counter (worker/stats.js), which counts each
  // browser once across the whole site and tells every page. The hub only keeps its own number for the Console.
  viewersSoon() { this.nViewers = undefined; }

  // ---------- Important, judged by Claude Opus (18 Dec, owner; worker/rate.js) ----------
  // New headlines go to the Rater after they were stored and pushed. Nothing here waits for the
  // answer: when it comes (~1 s), the headlines get `ai` = {l, w} and are pushed again.
  rateSoon(list) {
    if (!this.env.RATER || !list.length) return;
    rater(this.env).fetch("https://rater/rate", { method: "POST", body: JSON.stringify(list.map(it => ({ id: it.id, title: it.title, site: it.site }))) })
      .then(r => r.ok ? r.json() : []).then(res => this.applyAi(res, false)).catch(() => {});
  }
  // Same-story grouping (owner, 18 Dec): new headlines with possible matches go to the Rater; Haiku's
  // answer sets `g` = the id of the story's first headline, and the page shows the story once.
  // ---------- Shown once final (owner, 18 Dec night: "only the final headline after all the drama") ----------
  // A new headline is held back (not stored, not pushed, not in any answer) until its AI work is done, then goes
  // out in one go: (1) free word check; (2) repeat check by Haiku: a repeat is released at once with `g` set, so
  // readers only ever see "+1 source"; it is never rated or summarised; (3) Opus rating + Haiku tags; (4) red/bronze:
  // the article summary (Sonnet / Haiku). Released with `seen` = release time (⚡ stays honest). Safety limit
  // HOLD_MAX (30 s): whatever isn't finished goes out as it is and later answers update it live (applyAi/applySummary).
  // A hub restart loses held ones; they aren't stored yet and their feed isn't noted as read (saveFeeds), so the
  // next feed read finds them again as new.
  holdUntilFinal(list, max = +this.env.HOLD_MAX_MS || HOLD_MAX) {
    for (const it of list) this.held.set(it.id, it);
    const limit = setTimeout(() => this.release(list), max);
    const isHeld = it => this.held.get(it.id) === it;
    const since = Date.now() - 26 * 3600e3;
    const idx = groupIndex([...this.items.values(), ...this.held.values()].filter(o => Date.parse(o.published) > since));
    const direct = [], jobs = [];
    for (const it of list) {
      const cands = !it.dateOnly && !it.g ? groupCandidates(it, idx, it.seen ? null : o => this.items.has(o.id)) : [];
      if (cands.length) jobs.push({ it, job: { id: it.id, title: it.title, site: it.site, cands: cands.map(o => ({ id: o.id, title: o.title, site: o.site })) } });
      else direct.push(it);
    }
    const work = [this.rateHeld(direct)];
    for (let i = 0; i < jobs.length; i += 50) {
      const part = jobs.slice(i, i + 50);
      work.push(rater(this.env).fetch("https://rater/group", { method: "POST", body: JSON.stringify(part.map(j => j.job)) })
        .then(r => r.ok ? r.json() : []).catch(() => [])
        .then(res => {
          const folded = [];
          for (const r of res || []) {
            const it = r && this.held.get(r.id), o = r && (this.items.get(r.same) || this.held.get(r.same));
            if (!it || !o || it === o) continue;
            const g = o.g || o.id;
            if (g === it.id) continue; // never a loop
            it.g = g; folded.push(it);
          }
          this.release(folded); // a repeat: shown at once, folded into its story
          return this.rateHeld(part.map(j => j.it).filter(it => isHeld(it) && !it.g));
        }));
    }
    return Promise.all(work).catch(() => {}).finally(() => { clearTimeout(limit); this.release(list); });
  }
  // A newly added whole-site list: what it published earlier today goes through the same AI work (rating, repeats, the
  // sport / politics filter, summaries), a few at a time so today's real news never waits behind it. `seen` stays null:
  // the page adds them quietly at their own time, with no sound and no phone notification.
  async fillBack() {
    if (this.filling || !this.back?.length) return;
    this.filling = true;
    try {
      while (this.back.length) {
        this.back.sort((a, b) => a.published < b.published ? -1 : 1); // oldest first: a story's first report leads
        await this.holdUntilFinal(this.back.splice(0, BACK_CHUNK), BACK_MAX);
      }
    } finally { this.filling = false; }
  }
  // ---------- Our own line in place of the publisher's description (owner, 27 Dec; worker/ownline.js) ----------
  // Asked for at the same moment as the rating, so an ordinary headline waits little longer. Important / Notable ones
  // show it only until their Highlights are there. No line (refused twice, nothing to add, AI down) = the headline alone.
  // `nl` = asked, and there is none: never asked again. Repeats get none: they are folded under their story.
  askLine(it) {
    const words = this.raw.get(it.id);
    if (!this.env.RATER || it.summary || it.nl || it.g || !worthLine(it.title, words)) return null;
    if (this.lining.has(it.id)) return this.lining.get(it.id);
    const p = rater(this.env).fetch("https://rater/line", { method: "POST", body: JSON.stringify({ id: it.id, title: it.title, site: it.site, summary: words }) })
      .then(r => r.ok ? r.json() : null).catch(() => null).then(r => {
        this.lining.delete(it.id);
        if (typeof r?.s !== "string") return;
        if (r.s) it.summary = r.s.slice(0, 400); else it.nl = 1;
        if (this.items.get(it.id) === it) this.saveLine(it); // already out: readers get it now
      });
    this.lining.set(it.id, p);
    return p;
  }
  lineSoon(list) { for (const it of list) this.askLine(it); }
  saveLine(it) {
    const rev = this.rev = Math.max(Date.now(), this.rev + 1);
    this.sql.exec("INSERT OR REPLACE INTO items (id, published, json, rev) VALUES (?, ?, ?, ?)", it.id, it.published, JSON.stringify(it), rev);
    if (!it.summary) return;
    this.bump();
    this.push([it]);
  }
  // Out as soon as each one's line is there, or after LINE_WAIT without it.
  releaseWithLine(list) {
    const now = [], later = [];
    for (const it of list) { const p = it.ai?.off || it.ai?.s ? null : this.askLine(it); if (p) later.push([it, p]); else now.push(it); }
    this.release(now);
    return Promise.all(later.map(([it, p]) => { let t; return Promise.race([p, new Promise(r => { t = setTimeout(r, +this.env.LINE_WAIT_MS || LINE_WAIT); })]).then(() => { clearTimeout(t); this.release([it]); }); }));
  }
  // Rating (+ tags) for held headlines; red/bronze ones then wait for their summary. Answers for a headline already
  // released (safety limit) update it live instead.
  async rateHeld(list) {
    if (!list.length) return;
    this.lineSoon(list);
    let res = [];
    try { const r = await rater(this.env).fetch("https://rater/rate", { method: "POST", body: JSON.stringify(list.map(it => ({ id: it.id, title: it.title, site: it.site }))) }); res = r.ok ? await r.json() : []; } catch {}
    const late = [], sum = [], done = [];
    for (const r of res || []) {
      if (!r || !r.ai || !["major", "notable", "normal"].includes(r.ai.l)) continue;
      const it = this.held.get(r.id);
      if (!it) { late.push(r); continue; }
      it.ai = { l: r.ai.l, w: r.ai.w || "" };
      if (Array.isArray(r.ai.t)) it.ai.t = fixTags(r.ai.t.slice(0, 4).map(String), it.title);
      if (r.ai.off) it.ai.off = String(r.ai.off);
    }
    if (late.length) this.applyAi(late, false);
    for (const it of list) {
      if (this.held.get(it.id) !== it) continue;
      if ((it.ai?.l === "major" || it.ai?.l === "notable") && it.link) sum.push(it); else done.push(it);
    }
    const plain = this.releaseWithLine(done);
    if (!sum.length) return plain;
    let out = [];
    try {
      const r = await rater(this.env).fetch("https://rater/summary", { method: "POST", body: JSON.stringify(sum.slice(0, 30).map(it => ({ id: it.id, title: it.title, link: it.link, site: it.site, summary: this.raw.get(it.id) || it.summary || "", short: it.ai.l !== "major" }))) });
      out = r.ok ? await r.json() : [];
    } catch {}
    const lateSum = [];
    for (const r of out || []) {
      const it = this.held.get(r?.id);
      if (!it) { if (r) lateSum.push(r); continue; }
      if (r.au && !it.au) it.au = String(r.au).slice(0, 120);
      if (typeof r.s !== "string" || !it.ai) continue;
      it.ai = { ...it.ai, s: r.s.slice(0, 800), sv: SUMMARY_V };
      if (it.ai.l === "major") delete it.ai.sk; else it.ai.sk = 1;
    }
    if (lateSum.length) this.applySummary(lateSum);
    const bare = sum.filter(it => !it.ai?.s);
    await Promise.all([plain, this.releaseWithLine(sum)]);
    this.retrySummary(bare.filter(it => !it.ai?.s));
  }
  // No summary yet (article page not ready, or a slow answer): ask again a few minutes later, twice.
  retrySummary(list, step = 0) {
    const waits = this.env.SUM_RETRY_MS ? String(this.env.SUM_RETRY_MS).split(",").map(Number) : SUM_RETRY;
    if (!list.length || step >= waits.length) return;
    setTimeout(() => {
      const still = list.filter(it => this.items.get(it.id) === it && (it.ai?.l === "major" || it.ai?.l === "notable") && needsSummary(it));
      if (!still.length) return;
      this.summarySoon(still);
      this.retrySummary(still, step + 1);
    }, waits[step]);
  }
  // Held headlines that are final (or out of time) join the list: stored, version bumped, pushed together.
  // Ones with `ai.off` (sport, entertainment, party politics; owner, 24 Dec) are only stored: they go to the Archive,
  // never into the live list, so no page, count, notification or story ever sees them. (An "off" answer that comes after
  // the 30 s limit is ignored in applyAi: a headline readers already have is never taken away.)
  release(list) {
    const now = new Date().toISOString(), out = [], off = [];
    for (const it of list) {
      if (this.held.get(it.id) !== it) continue; // already out
      this.held.delete(it.id);
      if (it.seen) { it.hw = Math.max(0, Date.parse(now) - Date.parse(it.seen)); it.seen = now; } // hw = ms held; seen = when readers got it (⚡ honest)
      if (it.ai?.off) { off.push(it); continue; }
      this.items.set(it.id, it);
      out.push(it);
    }
    if (!out.length && !off.length) return 0;
    const rev = this.rev = Math.max(Date.now(), this.rev + 1);
    for (const it of [...out, ...off]) this.sql.exec("INSERT OR REPLACE INTO items (id, published, json, rev) VALUES (?, ?, ?, ?)", it.id, it.published, JSON.stringify(it), rev);
    this.saveFeeds();
    if (!out.length) return 0;
    this.trimMemory();
    this.bump();
    this.push(out);
    this.notifySoon(out);
    this.lineSoon(out); // a description that came while it waited
    return out.length;
  }
  // [{id, same}] → `g` stored on the headline, version bumped, pushed.
  applyGroup(res) {
    const changed = [];
    for (const r of res || []) {
      const it = r && this.items.get(r.id), o = r && this.items.get(r.same);
      if (!it || !o || it === o) continue;
      const g = o.g || o.id;
      if (g === it.id || it.g === g) continue; // never a loop
      it.g = g;
      changed.push(it);
    }
    if (!changed.length) return 0;
    const rev = this.rev = Math.max(Date.now(), this.rev + 1);
    for (const it of changed) this.sql.exec("INSERT OR REPLACE INTO items (id, published, json, rev) VALUES (?, ?, ?, ?)", it.id, it.published, JSON.stringify(it), rev);
    this.bump();
    this.push(changed);
    return changed.length;
  }
  summarySoon(list) {
    if (!this.env.RATER || !list.length) return;
    if (list.length > 30) { for (let i = 0; i < list.length; i += 30) this.summarySoon(list.slice(i, i + 30)); return; } // Rater takes ≤30 at a time
    rater(this.env).fetch("https://rater/summary", { method: "POST", body: JSON.stringify(list.map(it => ({ id: it.id, title: it.title, link: it.link, site: it.site, summary: this.raw.get(it.id) || it.summary || "", short: it.ai?.l !== "major" }))) })
      .then(r => r.ok ? r.json() : []).then(res => this.applySummary(res)).catch(() => {});
  }
  // [{id, s}] → stored on the headline's `ai`, version bumped, pushed.
  applySummary(res) {
    const changed = [];
    for (const r of res || []) {
      const it = r && this.items.get(r.id);
      if (!it || !it.ai) continue;
      const named = !!r.au && !it.au && it.seen >= AU_FROM;
      if (named) it.au = String(r.au).slice(0, 120); // the article page named its author
      if (typeof r.s !== "string") { if (named) changed.push(it); continue; }
      it.ai = { ...it.ai, s: r.s.slice(0, 800), sv: SUMMARY_V };
      if (it.ai.l === "major") delete it.ai.sk; else it.ai.sk = 1; // sk = short (Notable) summary
      changed.push(it);
    }
    if (!changed.length) return 0;
    const rev = this.rev = Math.max(Date.now(), this.rev + 1);
    for (const it of changed) this.sql.exec("INSERT OR REPLACE INTO items (id, published, json, rev) VALUES (?, ?, ?, ?)", it.id, it.published, JSON.stringify(it), rev);
    this.bump();
    this.push(changed);
    this.notifySoon(changed); // a phone notification already shown gets its summary (quietly)
    return changed.length;
  }
  // [{id, ai: {l, w}}] → stored, version bumped, pushed. The owner's own marks (by: "owner") win over Opus.
  applyAi(res, owner) {
    const changed = [];
    for (const r of res || []) {
      if (!r || !r.id || !r.ai || !["major", "notable", "normal"].includes(r.ai.l)) continue;
      let it = this.items.get(r.id);
      if (!it) { // older than the live list: only the owner's marks reach it (the archive keeps them)
        if (!owner) continue;
        const row = this.sql.exec("SELECT json FROM items WHERE id = ?", r.id).toArray()[0];
        if (!row) continue;
        it = JSON.parse(row.json);
      }
      if (!owner && it.ai?.by === "owner") continue;
      const s = it.ai?.s, sv = it.ai?.sv, sk = it.ai?.sk; // a summary already written stays
      // Topic tags (worker/tags.js, owner's tag rework 18 Dec): Opus's new ones, or the ones it already has
      // (an owner mark changes the level, not the tags).
      const t = !owner && Array.isArray(r.ai.t) ? fixTags(r.ai.t.slice(0, 4).map(String), it.title) : it.ai?.t;
      it.ai = owner ? { l: r.ai.l, w: String(r.ai.w || it.ai?.w || "").slice(0, 200), by: "owner" } : { l: r.ai.l, w: r.ai.w || "" };
      if (t) it.ai.t = t;
      if (s) { it.ai.s = s; if (sv) it.ai.sv = sv; if (sk) it.ai.sk = sk; }
      changed.push(it);
    }
    if (!changed.length) return 0;
    // Red ones get a short summary of the article (owner, 18 Dec): new arrivals (seen in the last
    // 30 min), or recent ones (published in the last day) the owner just marked Important.
    const now = Date.now();
    this.summarySoon(changed.filter(it => (it.ai.l === "major" || it.ai.l === "notable") && needsSummary(it) && it.link && this.items.has(it.id) &&
      (owner ? now - Date.parse(it.published) < 864e5 : it.seen && now - Date.parse(it.seen) < SUM_FRESH)));
    const rev = this.rev = Math.max(Date.now(), this.rev + 1);
    for (const it of changed) this.sql.exec("INSERT OR REPLACE INTO items (id, published, json, rev) VALUES (?, ?, ?, ?)", it.id, it.published, JSON.stringify(it), rev);
    this.bump();
    this.push(changed.filter(it => this.items.has(it.id)));
    this.notifySoon(changed.filter(it => this.items.has(it.id)));
    return changed.length;
  }
  // Phone notifications (19 Dec, owner): headlines that are final and rated Important or Notable go to the
  // Pusher (worker/push.js), which tells the devices that asked for them. After delivery, never in its way;
  // the Pusher skips ones already told and ones seen more than 15 minutes ago.
  notifySoon(list) {
    if (!this.env.PUSH) return;
    const items = list.filter(it => it.seen && !it.g && (it.ai?.l === "major" || it.ai?.l === "notable"))
      .map(it => ({ id: it.id, l: it.ai.l, title: it.title, site: it.site, s: it.ai.s || "", seen: it.seen }));
    if (!items.length) return;
    pusher(this.env).fetch("https://push/headlines", { method: "POST", body: JSON.stringify({ items }) }).catch(() => {});
  }

  // New and updated headlines to every live connection.
  push(list) {
    this.catchUp?.clear(); // a shared catch-up made before this news would miss it
    const sockets = this.state.getWebSockets();
    if (!sockets.length) return;
    const msg = JSON.stringify({ type: "items", v: this.v, sections: SECTIONS, sites: SITES, errors: this.errors(), items: list });
    for (const ws of sockets) { try { ws.send(msg); } catch {} }
  }

  // Keep reading every few seconds while anyone is connected or asking.
  async keepAwake() {
    const busy = this.state.getWebSockets().length > 0 || Date.now() - this.lastAsk < IDLE_AFTER;
    if (!busy) return;
    let next = Infinity;
    for (const f of this.feeds) next = Math.min(next, this.feedState.get(f.url)?.next || Date.now());
    const at = Math.max(Date.now() + 1000, Math.min(next, Date.now() + AWAKE_EVERY));
    const cur = await this.state.storage.getAlarm();
    if (!cur || cur > at) await this.state.storage.setAlarm(at);
  }

  async alarm() {
    await this.refresh();
    await this.keepAwake();
  }

  // What a page gets on opening (owner, 24 Dec: "1 full day + 2 more days of Important/Notable", loaded fast).
  // Step 1, opening(): the newest FULL_LIST headlines, then only the Important / Notable ones back to midnight IST
  // HOT_DAYS - 1 days ago, with their copies from other sites ("+N sources"; without the summary, never shown for a
  // copy) and the first headline of any story the newest ones repeat (so nothing on screen folds away in step 2).
  // `allFrom` = time of the newest headline left out: the list is complete only after it.
  // Step 2, restOfDay(): the page asks ?rest=<allFrom> once those are on screen and gets what was left out.
  opening() {
    const all = this.sorted(), items = all.slice(0, FULL_LIST), rest = all.slice(FULL_LIST);
    if (!rest.length) return { items };
    const extra = this.extras(all, items);
    const out = rest.find(it => !extra.has(it.id));
    return { items: items.concat(rest.filter(it => extra.has(it.id)).map(it => extra.get(it.id))), allFrom: out && arrivedAt(out) };
  }
  // id → what step 1 sends of it, for the older headlines that come along with the newest ones (`top`).
  extras(all, top) {
    const IST = 5.5 * 3600e3, DAY = 864e5;
    const from = new Date((Math.floor((Date.now() + IST) / DAY) - (HOT_DAYS - 1)) * DAY - IST).toISOString();
    const hot = it => it.ai?.l === "major" || it.ai?.l === "notable";
    const stories = new Set(all.filter(it => hot(it) && arrivedAt(it) >= from).map(it => it.id)), firsts = new Set(top.map(it => it.g).filter(Boolean)), out = new Map();
    for (const it of all.slice(top.length)) {
      if (arrivedAt(it) < from) break; // newest first: nothing further back qualifies
      if (hot(it) || firsts.has(it.id)) out.set(it.id, it);
      else if (stories.has(it.g)) out.set(it.id, { ...it, summary: "" });
    }
    return out;
  }
  restOfDay(t) {
    const all = this.sorted(), from = new Date(Date.now() - FULL_DAY).toISOString(), upTo = new Date(t).toISOString();
    const extra = this.extras(all, all.slice(0, FULL_LIST));
    const left = all.filter(it => arrivedAt(it) <= upTo && !extra.has(it.id));
    const out = left.find(it => arrivedAt(it) < from);
    return { items: left.filter(it => arrivedAt(it) >= from), allFrom: out && arrivedAt(out) };
  }

  since(t) {
    const recent = Date.now() - DATE_ONLY_DAYS * 864e5;
    return this.sorted().filter(it => { const p = Date.parse(arrivedAt(it)); return it.dateOnly && !it.seen ? p > recent : p > t; });
  }
  // Older headlines that CHANGED after `t` (24 Dec: marked Important on the PC, a 9:23 headline stayed plain on the phone, whose
  // page had been asleep): the owner's mark, a rating, a summary, a repeat link. `rev` = when written. Asked for on its own
  // (?changed=), after the new headlines are on screen (owner: must not slow the wake-up).
  changedAfter(t) {
    const ids = new Set(this.sql.exec("SELECT id FROM items WHERE rev > ?", Math.max(t, Date.now() - MEM_DAYS * 864e5)).toArray().map(r => r.id));
    return this.sorted().filter(it => ids.has(it.id) && Date.parse(arrivedAt(it)) <= t);
  }

  answer(url) {
    const have = url.searchParams.get("v");
    if (have && have === this.v) return JSON.stringify({ same: true, v: this.v });
    const base = { updated: new Date().toISOString(), code: `${CODE_SEQ} · ${CODE}`, feeds: this.feeds.length, sections: SECTIONS, sites: SITES, errors: this.errors() };
    const rest = Date.parse(url.searchParams.get("rest") || "");
    if (!isNaN(rest)) return JSON.stringify({ ...base, rest: true, ...this.restOfDay(rest) });
    const changed = Date.parse(url.searchParams.get("changed") || "");
    if (!isNaN(changed)) return JSON.stringify({ ...base, changed: true, items: this.changedAfter(changed) });
    const since = Date.parse(url.searchParams.get("since") || "");
    if (isNaN(since)) return (this.full ||= JSON.stringify({ ...base, v: this.v, ...this.opening() }));
    return JSON.stringify({ ...base, v: this.v, since: new Date(since).toISOString(), items: this.since(since) });
  }

  async fetch(request) {
    // Every request carries the Worker's code label. A hub still running older
    // code (it stays alive while busy) restarts itself, so new code takes over.
    const want = +request.headers.get("X-Hub-Seq") || 0;
    if (want > CODE_SEQ) { // only ever towards newer code (never flip back during a deploy)
      try { this.state.abort("new code deployed"); } catch {}
      return new Response("restarting for new code, try again", { status: 503, headers: { ...CORS, "Retry-After": "1" } });
    }
    const url = new URL(request.url);
    if (url.pathname === "/tick") { await this.refresh(); await this.keepAwake(); this.prune(); return json(JSON.stringify({ viewers: this.viewers() })); } // viewers: the minute sample of site analytics (worker/stats.js)
    if (url.pathname === "/force" && request.method === "POST") { // only from the entry's /ai/force (master key)
      let b = {}; try { b = await request.json(); } catch {}
      const msg = JSON.stringify({ type: "force", p: String(b.p || ""), t: +b.t || 0 });
      let n = 0;
      for (const ws of this.state.getWebSockets()) { try { ws.send(msg); n++; } catch {} }
      return new Response(String(n));
    }
    if (url.pathname === "/archive") return json(this.archive(url)); // fallback only since TODO 1.1 (answered from D1)
    if (url.pathname === "/changes") return json(this.changes(url));
    if (url.pathname === "/ai" && request.method === "POST") { // the owner's marks (checked by the entry); 404 from outside
      let list = []; try { list = await request.json(); } catch {}
      return json(JSON.stringify({ changed: this.applyAi(Array.isArray(list) ? list.slice(0, 50) : [], true) }));
    }
    if (url.pathname === "/stats") { // + the AI desk's day counts and last error (no secrets), for checks from outside
      const out = JSON.parse(this.statsAnswer());
      if (this.env.RATER) try { const st = await (await rater(this.env).fetch("https://rater/status")).json(); out.ai = { today: st.today, waiting: st.waiting, active: st.active, empty: st.empty, capped: st.capped, lastError: st.lastError, lines: st.lines }; } catch {}
      return json(JSON.stringify(out, null, 1));
    }
    if (url.pathname === "/console") { // the owner's Console (entry's /ai/console, master key); 404 from outside
      // Today's (IST) headlines and AI levels, live readers, feed health. Totals only: nothing about who reads.
      const now = Date.now(), dayOf = t => new Date(t + 5.5 * 3600e3).toISOString().slice(0, 10), today = dayOf(now);
      let n = 0, major = 0, notable = 0, newest = 0;
      for (const it of this.items.values()) {
        if (it.seen) { const t = Date.parse(it.seen); if (t > newest) newest = t; }
        const p = Date.parse(it.published); if (!p || dayOf(p) !== today) continue;
        n++; if (it.ai?.l === "major") major++; else if (it.ai?.l === "notable") notable++;
      }
      const failing = this.failing().map(f => `${f.site} ${f.section}`);
      return json(JSON.stringify({ day: today, headlines: n, major, notable, viewers: this.viewers(), feeds: this.feeds.filter(f => !switchedOff(f, this.feedState.get(f.url))).length, failing,
        newestSeenMinAgo: newest ? Math.round((now - newest) / 60000) : null, held: this.held?.size || 0, code: `${CODE_SEQ} · ${CODE}` }));
    }
    if (url.pathname === "/health") return this.healthAnswer();
    if (url.pathname === "/ws") {
      if (request.headers.get("Upgrade") !== "websocket") return new Response("Expected a WebSocket", { status: 426, headers: CORS });
      // One address may hold at most MAX_LIVE_PER_IP live connections (tagged by address).
      const ip = request.headers.get("CF-Connecting-IP") || "unknown";
      if (this.state.getWebSockets(ip).length >= MAX_LIVE_PER_IP) return new Response("too many live connections from this address", { status: 429, headers: CORS });
      const pair = new WebSocketPair();
      this.state.acceptWebSocket(pair[1], [ip]);
      pair[1].serializeAttachment({ t: Date.now(), n: 0 });
      this.viewersSoon();
      if (!this.items.size) await Promise.race([this.refresh(), new Promise(r => setTimeout(r, 3000))]);
      else this.refresh();
      await this.keepAwake();
      return new Response(null, { status: 101, webSocket: pair[0] });
    }
    this.lastAsk = Date.now();
    // Answer at once from what we have; read the feeds in the background.
    if (!this.items.size) await Promise.race([this.refresh(), new Promise(r => setTimeout(r, 3000))]);
    else if (!this.running && Date.now() - (this.lastRefresh || 0) > FRESH_FOR) { this.lastRefresh = Date.now(); this.refresh(); }
    await this.keepAwake();
    return json(this.answer(url));
  }

  // A page says {"since": "<ISO time>"} when it connects: send what it's missing.
  async webSocketMessage(ws, msg) {
    // Limits: small messages only, and only a few a minute (a page sends one when it connects).
    if (typeof msg !== "string" || msg.length > MAX_MSG_BYTES) { try { ws.close(1009, "message too big"); } catch {} return; }
    const a = ws.deserializeAttachment() || { t: Date.now(), n: 0 };
    if (Date.now() - a.t > 60e3) { a.t = Date.now(); a.n = 0; }
    a.n++;
    ws.serializeAttachment(a);
    if (a.n > MAX_MSGS_PER_MIN) { try { ws.close(1008, "too many messages"); } catch {} return; }
    let since = NaN;
    try { since = Date.parse(JSON.parse(msg).since); } catch {}
    // Catch-up, prepared once a second per starting point and shared: in a rush, thousands of
    // pages ask for the same thing (they all hold the same newest headline), so the list isn't
    // re-sorted and re-packed for each of them (17 Dec).
    const key = `${isNaN(since) ? "full" : since}|${this.v}`, now = Date.now();
    this.catchUp ??= new Map();
    let hit = this.catchUp.get(key);
    if (!hit || now - hit.at > 1000) {
      const list = isNaN(since) ? this.opening() : { items: this.since(since) };
      hit = { at: now, json: JSON.stringify({ type: "items", initial: true, v: this.v, code: CODE_SEQ, sections: SECTIONS, sites: SITES, errors: this.errors(), ...list }) }; // code: pages show the refresh dot when it rises
      if (this.catchUp.size > 50) this.catchUp.clear();
      this.catchUp.set(key, hit);
    }
    ws.send(hit.json);
  }
  webSocketClose(ws, code) { try { ws.close(code, "bye"); } catch {} this.viewersSoon(); }
  webSocketError() { this.viewersSoon(); }
}

// ---------- Saved copy (the fallback when the hub can't answer) ----------
// A second, tiny Durable Object that only holds one thing: the opening
// list as the hub last gave it. Cloudflare's timer refreshes it every
// SAVE_EVERY minutes. The page reads it (GET /saved) only if the hub doesn't
// answer, and labels it with its age. It never reads feeds itself, so a hub
// that is stuck, crashing or restarting can't take it down too.
// (Replaces GitHub's 30-minute job and docs/feed.json, retired 16 Dec.)
const SAVE_EVERY = 10;

// The archive (TODO 1.1): its own database (Cloudflare D1, binding ARCHIVE, see worker/archive.js),
// so searching never takes the hub's time. The minute timer copies what changed in the hub.
// Until the first full copy is done, or if D1 fails, /archive is answered by the hub as before.
let archiveIsReady = false; // remembered per Worker copy once true
async function copyToArchive(env, minute) {
  const db = d1(env.ARCHIVE);
  const r = await syncArchive(db, async cur => {
    const res = await toHub(env, new Request(`https://hub/changes?r=${cur.r}&i=${encodeURIComponent(cur.i)}`));
    if (!res.ok) throw new Error(`hub /changes ${res.status}`);
    return res.json();
  });
  if (minute === 7) await pruneArchive(db); // once an hour, like the hub
  return r;
}
async function archiveAnswer(request, env, url) {
  if (env.ARCHIVE) {
    try {
      const db = d1(env.ARCHIVE);
      if (archiveIsReady || (archiveIsReady = await archiveReady(db))) {
        const a = await searchArchive(db, url.searchParams);
        return json(JSON.stringify({ until: a.until, q: a.q, oldest: a.oldest, code: `${CODE_SEQ} · ${CODE}`, from: "d1",
          sections: SECTIONS, sites: SITES, items: a.items, after: a.after, days: a.days, total: a.total }));
      }
    } catch (e) { console.log("archive (D1) failed, the hub answers:", e.message); }
  }
  return toHub(env, request);
}
export class Saved {
  constructor(state) { this.state = state; }
  async fetch(request) {
    const s = this.state.storage;
    if (request.method === "PUT") { await s.put("feed", await request.text()); return new Response("saved"); }
    const body = await s.get("feed");
    return body ? json(body) : new Response("nothing saved yet", { status: 404, headers: CORS });
  }
}
const saved = env => env.SAVED.get(env.SAVED.idFromName("feed"), { locationHint: "apac" });
async function saveCopy(env) {
  const res = await toHub(env, new Request("https://hub/"));
  if (!res.ok) return;
  const body = await res.text();
  if (JSON.parse(body).items?.length) await saved(env).fetch("https://saved/", { method: "PUT", body });
}

// The hub lives in the Asia-Pacific region, near the owner.
const hub = env => env.HUB.get(env.HUB.idFromName(HUB_GEN === 1 ? "main" : `main-${HUB_GEN}`), { locationHint: "apac" });
// Forward a request to the hub with our code label; if the hub was restarting for new code, retry once.
async function toHub(env, request) {
  const send = () => { const r = new Request(request); r.headers.set("X-Hub-Seq", String(CODE_SEQ)); return hub(env).fetch(r); };
  try {
    const res = await send();
    if (res.status !== 503) return res;
  } catch {}
  await new Promise(r => setTimeout(r, 300));
  return send();
}

// Important ratings (Claude Opus): one Rater for everyone, near India (worker/rate.js).
const rater = env => env.RATER.get(env.RATER.idFromName("main"), { locationHint: "apac" });
const pusher = env => env.PUSH.get(env.PUSH.idFromName("main"), { locationHint: "apac" });
const statsDO = env => env.STATS.get(env.STATS.idFromName("main"), { locationHint: "apac" });
// What the nightly backup copies (worker/backup.js). The hub is left out: its headlines are all in the main database.
const backupStores = env => [
  { name: "main", read: o => backupRead(d1(env.ARCHIVE).all, o) },
  ...[["chat", env.CHATROOM && chatRoom], ["stats", env.STATS && statsDO]].filter(x => x[1]).map(([name, store]) => ({ name, read: async o => {
    const r = await store(env).fetch("https://store/backup", { method: "POST", body: JSON.stringify(o) });
    if (!r.ok) throw new Error(`${name}: answer ${r.status}`);
    return r.json();
  } })),
];

// Console → Limits (owner, 26 Dec; worker/limits.js): what the other parts know about their own limits. A part that
// doesn't answer is left out.
async function limitParts(env) {
  const db = d1(env.ARCHIVE), part = async f => { try { return await f(); } catch { return null; } };
  const [rater_, push, health, x, dbBytes, backups, radar] = await Promise.all([
    part(async () => env.RATER ? (await rater(env).fetch("https://rater/status")).json() : null),
    part(async () => env.PUSH ? (await pusher(env).fetch("https://push/status")).json() : null),
    part(async () => (await toHub(env, new Request("https://hub/health"))).json()),
    part(async () => env.X_CLIENT_ID ? xStatus(env, env.ARCHIVE) : null),
    part(async () => (await env.ARCHIVE.prepare("SELECT 1").all()).meta.size_after),
    part(async () => { if (!env.BACKUPS) return null; const s = await backupStatus(db, env.BACKUPS); return { bytes: s.copies.reduce((n, c) => n + c.bytes, 0), at: s.last?.at, problem: s.problem }; }),
    part(async () => ({ used: (await radarSpent(db)).today, max: radarDayMax(env) })),
  ]);
  return { rater: rater_, push, health, x, dbBytes, backups, radar, caps: { reads: +env.READS_DAY_MAX || RATE_DAY_MAX, whole: +env.READS_WHOLE_MAX || WHOLE_DAY_MAX, sift: +env.READS_SIFT_MAX || SIFT_DAY_MAX, points: +env.READS_POINTS_MAX || BULLET_DAY_MAX,
    pib: AI_DAY_MAX, pibSum: SUM_DAY_MAX, pibReq: REQ_DAY_MAX, tweet: +env.AI_TWEET_MAX || TWEET_MAX, ask: +env.ASK_MAX || ASK_MAX, syncDay: +env.SYNC_NEW_DAY || NEW_PER_DAY, syncFull: FULL_AT } };
}
const limitsOutside = (env, force = false) => readOutside(env.ARCHIVE, env, { force, xCredit: env.X_CLIENT_ID ? () => xCredit(env, env.ARCHIVE) : null });
async function limitsTick(env) {
  await limitsOutside(env);
  const parts = await limitParts(env), say = await noteChanges(env.ARCHIVE, await limitRows(env.ARCHIVE, env, parts));
  await keepSpending(env.ARCHIVE, parts).catch(e => console.log("spending not kept:", e.message));
  if (say.length && env.PUSH) await pusher(env).fetch("https://push/limits", { method: "POST", body: JSON.stringify(limitNote(say)) });
  return say.length;
}
const TURNSTILE_NOTE = env => text => env.ARCHIVE && noteLimit(env.ARCHIVE, "no:turnstile", { text });

// Force update (owner, 19 Dec): {page: time} in the archive D1's meta table, key "force".
const FORCE_PAGES = ["all", "home", "archive", "notebook", "chat", "policy", "pib", "mustread", "signals", "radar"];
const FORCE_CACHE = "https://edge-cache.mktflash.in/force";
async function forceState(db) {
  await db.prepare("CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT)").run();
  const row = await db.prepare("SELECT v FROM meta WHERE k = 'force'").first();
  try { return JSON.parse(row?.v || "{}"); } catch { return {}; }
}

// Headlines kept off the live feed in the last 3 days (sport, entertainment, party politics; owner, 24 Dec), for the
// Console: how many, and the newest 200 so mistakes can be spotted.
export async function offList(db, now = Date.now()) {
  const rows = await db.all("SELECT json FROM items WHERE published >= ? AND json_extract(json, '$.ai.off') IS NOT NULL ORDER BY published DESC", new Date(now - 3 * 864e5).toISOString());
  return { n: rows.length, list: rows.slice(0, 200).map(r => { const it = JSON.parse(r.json); return { t: it.title, u: it.link, s: it.site, at: it.published, k: it.ai.off }; }) };
}

// The owner teaches Important (18 Dec): POST /ai/teach {id, title, site, level, ai} with the master key.
// Saved in D1 (ai_teach, examples for Opus), applied to the headline at once (wins over Opus).
// GET /ai/status: the Rater's day count, cap and last error (master key too).
async function aiAnswer(request, env, url) {
  const auth = await adminOk(request, env);
  const out = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "Content-Type": "application/json; charset=utf-8" } });
  if (auth !== "ok") return out({ error: auth }, auth === "not set up" ? 503 : 401);
  if (url.pathname === "/ai/status") return env.RATER ? rater(env).fetch("https://rater/status") : out({ error: "not set up" }, 503);
  // The owner's Console (19 Dec, docs/console.html): one answer with the site's totals for Overview + Site stats.
  // Each part is asked separately; one that fails is just missing (the Console shows "–").
  if (url.pathname === "/ai/console") {
    const part = async f => { try { return await f(); } catch (e) { return { error: e.message }; } };
    const db = env.ARCHIVE ? d1(env.ARCHIVE) : null;
    const [feed, ai, push, pib, reads, teach, visitors, cost, off, published] = await Promise.all([
      part(async () => (await hub(env).fetch("https://hub/console", { headers: { "X-Hub-Seq": String(CODE_SEQ) } })).json()),
      part(async () => env.RATER ? (await rater(env).fetch("https://rater/status")).json() : null),
      part(async () => env.PUSH ? (await pusher(env).fetch("https://push/status")).json() : null),
      part(async () => { if (!db) return null; const s = await pibStatus(db); return { releases: s.releases, important: s.important, summaries: s.summaries, briefs: s.briefs, waitingForAi: s.waitingForAi }; }),
      part(async () => { if (!db) return null; const s = await readsStatus(db); delete s.recent; return s; }),
      part(async () => { if (!env.ARCHIVE) return null; await teachTable(env.ARCHIVE);
        const m = await env.ARCHIVE.prepare("SELECT COUNT(*) AS n, MAX(at) AS last, SUM(level = 'major') AS major, SUM(level = 'notable') AS notable FROM ai_teach").first();
        return { marks: m?.n || 0, lastMark: m?.last || null, major: m?.major || 0, notable: m?.notable || 0, algo: await algoNote(db).catch(() => null) }; }),
      part(async () => env.STATS ? (await statsDO(env).fetch("https://stats/report")).json() : null),
      part(async () => env.ARCHIVE ? costReport(env.ARCHIVE, 35) : null),
      part(async () => db ? offList(db) : null),
      // How the last publish of the website and of the Worker went (tools/publish-log.mjs).
      part(async () => db ? Object.fromEntries((await db.all("SELECT k, v FROM meta WHERE k IN ('pub:site', 'pub:worker')")).map(r => [r.k.slice(4), JSON.parse(r.v)])) : null),
    ]);
    // Live feed readers come from the hub (it holds their connections); the other pages from Stats.
    // (code 142: visitors.live.home now comes from Stats itself: the live feed keeps a counter connection too)
    return out({ at: Date.now(), feed, ai, push, pib, reads, teach, visitors, cost, off, published });
  }
  // AI costs, page by page and job by job (owner, 26 Dec; Console → AI costs): worker/aijobs.js.
  if (url.pathname === "/ai/costs") {
    if (!env.ARCHIVE) return out({ error: "not set up" }, 503);
    try { return out(await siteCosts(env.ARCHIVE, env)); } catch (e) { return out({ error: "The costs can't be added up right now: " + String(e.message || e).slice(0, 120) }, 502); }
  }
  // Limits (owner, 26 Dec; Console → System → Limits): GET = every row; POST {do: "check"} = ask the services now,
  // {do: "bell", sub, on} = warnings on this device, or what the owner types in (worker/limits.js saveOwn).
  if (url.pathname === "/ai/limits") {
    if (!env.ARCHIVE) return out({ error: "not set up" }, 503);
    if (request.method === "POST") {
      const b = await request.json().catch(() => ({}));
      if (b.do === "bell") return env.PUSH ? pusher(env).fetch("https://push/limit-sub", { method: "POST", body: JSON.stringify({ sub: b.sub, w: b.on ? 1 : 0 }) }) : out({ error: "Notifications are not available right now." }, 503);
      if (b.do === "check") await limitsOutside(env, true);
      else { const r = await saveOwn(env.ARCHIVE, b); if (r.error) return out(r, 400); }
    }
    return out(await limitsAnswer(env.ARCHIVE, env, await limitParts(env)));
  }
  // UptimeRobot's view of our two addresses (owner, 26 Dec; Console → Limits): worker/uptime.js, secret UPTIMEROBOT_KEY.
  if (url.pathname === "/ai/uptime") {
    if (!env.ARCHIVE) return out({ error: "not set up" }, 503);
    return out(await uptimeStatus(d1(env.ARCHIVE), env.UPTIMEROBOT_KEY));
  }
  // New pages in steps (owner, 26 Dec; Console → System → New pages): worker/early.js.
  if (url.pathname === "/ai/early") {
    if (!env.ARCHIVE) return out({ error: "not set up" }, 503);
    return out(...await earlyAdmin(d1(env.ARCHIVE), request.method === "POST" ? await request.json().catch(() => ({})) : null));
  }
  // Weekly checkup reports (owner, 26 Dec; Console → System → Checkups): worker/checkup.js.
  if (url.pathname === "/ai/checkups") {
    if (!env.ARCHIVE) return out({ error: "not set up" }, 503);
    return out({ list: await checkupList(d1(env.ARCHIVE)) });
  }
  // Monthly complaints report (owner, 2 Jan; Console → Community → Complaints report): worker/griev.js.
  if (url.pathname === "/ai/griev") {
    if (!env.ARCHIVE) return out({ error: "not set up" }, 503);
    const db = d1(env.ARCHIVE);
    return out(...request.method === "POST" ? await saveGriev(db, await request.json().catch(() => null)) : [await grievances(db)]);
  }
  // Version history of the AIs' instructions (owner, 27 Dec; Console → Content & AI → Version history): worker/algos.js.
  if (url.pathname === "/ai/algos") {
    if (!env.ARCHIVE) return out({ error: "not set up" }, 503);
    const a = await algoHistory(d1(env.ARCHIVE), url.searchParams.get("name"));
    return a ? out(a) : out({ error: "not found" }, 404);
  }
  // Backups (owner, 26 Dec; Console → System → Backups): GET = list; POST {do: "now"} or {do: "link", id}.
  if (url.pathname === "/ai/backup") {
    if (!env.ARCHIVE || !env.BACKUPS) return out({ error: "Backups are not switched on yet." }, 503);
    const db = d1(env.ARCHIVE);
    if (request.method !== "POST") return out(await backupStatus(db, env.BACKUPS));
    const b = await request.json().catch(() => ({}));
    if (b.do === "now") { await backupAsk(db); return out({ ok: true }); }
    const no = b.do === "link" ? await pinRefusal(env, "backup", b.pass) : null; if (no) return out(...no); // worker/xpin.js
    const t = b.do === "link" ? await backupLink(db, env.BACKUPS, b.id) : null;
    return t ? out({ url: `${url.origin}/backup/get?t=${t}` }) : out({ error: "That copy is no longer there." }, 404);
  }
  // Insights marks (21 Dec, owner: hide / 1-3 stars / back to the AI on any pick; the newest marks teach Opus).
  // POST /ai/reads/mark {id, own, r}.
  if (url.pathname === "/ai/reads/mark") {
    if (!env.ARCHIVE || request.method !== "POST") return out({ error: "not set up" }, 503);
    const body = await request.json().catch(() => ({}));
    const db = d1(env.ARCHIVE);
    const res = await markRead(db, body);
    if (res.error) return out(res, 400);
    // Readers see it on their next load: drop this location's cached copies of that day (and the newest day).
    for (const q of ["d=" + res.day, "d="]) await caches.default.delete(`https://edge-cache.mktflash.in/reads?${q}`).catch(() => {});
    return out(res);
  }
  // Insights taste guide (owner, 21 Dec): written each night from the owner's flags; GET (?v=) = that version + list.
  if (url.pathname === "/ai/reads/guide") {
    if (!env.ARCHIVE) return out({ error: "not set up" }, 503);
    return out(await tasteAnswer(d1(env.ARCHIVE), +url.searchParams.get("v") || 0));
  }
  // The live feed's algorithm (owner, 27 Dec; worker/feedalgo.js): GET = live texts, the weekly file that waits, versions (?id= for one,
  // ?old= for a guide from before 27 Dec). POST {do: "write"} = this week's file now; approve / reject / edit / again = decide().
  if (url.pathname === "/ai/guide") {
    if (!env.ARCHIVE || !env.RATER) return out({ error: "not set up" }, 503);
    const db = d1(env.ARCHIVE); await teachTable(env.ARCHIVE);
    if (request.method === "POST") {
      const b = await request.json().catch(() => ({}));
      if (b.do === "write") return out(await (await rater(env).fetch("https://rater/algo/week", { method: "POST", body: JSON.stringify({ force: true }) })).json());
      const r = await decide(db, b); if (r.error) return out(r, 400);
      await rater(env).fetch("https://rater/taught"); // new headlines are judged with it at once
      return out(r);
    }
    await guideTable(env.ARCHIVE);
    const old = +url.searchParams.get("old") || 0;
    if (old) return out({ one: (await db.all("SELECT v, at, text, note FROM ai_guide WHERE v = ?", old))[0] || null });
    const a = await algoAnswer(db, +url.searchParams.get("id") || 0);
    return out(a.one !== undefined ? a : { ...a, guides: await db.all("SELECT v, at, note FROM ai_guide ORDER BY v DESC LIMIT 60") });
  }
  // Force update (owner, 19 Dec): POST {page} = every open copy of that page (or "all") reloads to the newest
  // version: open main pages at once over the live connection, the others at their next check (GET /force).
  if (url.pathname === "/ai/force") {
    if (!env.ARCHIVE) return out({ error: "not set up" }, 503);
    let f = await forceState(env.ARCHIVE);
    if (request.method === "POST") {
      let b = {}; try { b = await request.json(); } catch {}
      if (!FORCE_PAGES.includes(b.page)) return out({ error: "page must be one of " + FORCE_PAGES.join(", ") }, 400);
      const t = Date.now();
      f = { ...f, [b.page]: t };
      await env.ARCHIVE.prepare("INSERT INTO meta (k, v) VALUES ('force', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v").bind(JSON.stringify(f)).run();
      await caches.default.delete(FORCE_CACHE).catch(() => {});
      let live = 0;
      if (b.page === "all" || b.page === "home") {
        const r = await hub(env).fetch("https://hub/force", { method: "POST", headers: { "X-Hub-Seq": String(CODE_SEQ) }, body: JSON.stringify({ p: b.page, t }) }).catch(() => null);
        live = r && r.ok ? +(await r.text()) || 0 : 0;
      }
      return out({ ok: true, force: f, live });
    }
    return out({ force: f });
  }
  // Ask the Archive a question (owner, 26 Dec; the box on /archive, admin-only for now): worker/ask.js.
  if (url.pathname === "/ai/ask" && request.method === "POST") {
    const b = await request.json().catch(() => ({}));
    const client = env.ANTHROPIC_API_KEY ? apiClient(env.ANTHROPIC_API_KEY, env.AI_BASE_URL, env.ARCHIVE ? { db: env.ARCHIVE, page: "Archive" } : null) : null;
    try { return out(...await askAnswer(b, env, client)); }
    catch (e) { console.log("ask failed:", e.message); return out({ error: "The AI didn't answer. Please try again in a minute." }, 502); }
  }
  // Suggested X post for a share picture (owner, 20 Dec; admin-only like everything under /ai/): worker/tweet.js.
  if (url.pathname === "/ai/tweet" && request.method === "POST") {
    let b = {}; try { b = await request.json(); } catch {}
    const client = env.ANTHROPIC_API_KEY ? apiClient(env.ANTHROPIC_API_KEY, env.AI_BASE_URL, env.ARCHIVE ? { db: env.ARCHIVE, page: "X posts" } : null) : null;
    try { const [o, status] = await tweetAnswer(b, env, client); return out(o, status); }
    catch (e) { return out({ error: "AI error: " + String(e.message || e).slice(0, 120) }, 502); }
  }
  // Posting to our own X account (owner, 21 Dec): worker/xpost.js. status / connect / post / disconnect.
  if (url.pathname.startsWith("/ai/x/")) {
    if (!env.ARCHIVE) return out({ error: "not set up" }, 503);
    let b = {}; if (request.method === "POST") { try { b = await request.json(); } catch {} }
    const what = url.pathname.slice(6);
    try {
      // The owner's PIN (26 Dec, worker/xpin.js): posting, scheduling and connecting need it on top of the master key.
      const no = await pinRefusal(env, what, b.pass); if (no) return out(...no);
      if (what === "unlock" && request.method === "POST") return out(...await pinUnlock(env, env.ARCHIVE, b.pin));
      if (what === "pin") return out({ pin: pinState(env), open: await pinOpen(env, b.pass) });
      if (what === "status") return out(await xStatus(env, env.ARCHIVE));
      if (what === "connect") return out(await xConnect(env, env.ARCHIVE, b.back));
      if (what === "disconnect") return out(await xDisconnect(env, env.ARCHIVE));
      if (what === "post" && request.method === "POST") { const [o, status] = await xPost(env, env.ARCHIVE, b); return out(o, status); }
      // The review queue (owner, 21 Dec): Share → X sends here, the Console reviews, approves (now or at a time) or rejects.
      const client = env.ANTHROPIC_API_KEY ? apiClient(env.ANTHROPIC_API_KEY, env.AI_BASE_URL, { db: env.ARCHIVE, page: "X posts" }) : null;
      const suggest = client ? async (card, rejected) => { const [o, st] = await tweetAnswer({ k: "queue", card, fresh: true, rejected }, env, client); if (st !== 200 || !o.text) throw new Error(o.error || "no text"); return o.text; } : null;
      if (what === "queue") { if (request.method !== "POST") return out(await xQueueList(env, env.ARCHIVE)); const [o, status] = await xQueueAdd(env, env.ARCHIVE, b, suggest); return out(o, status); }
      if (what === "qpic") { const [o, status] = await xQueuePic(env.ARCHIVE, b.id ?? url.searchParams.get("id")); return out(o, status); }
      if (what === "qpicset" && request.method === "POST") { const [o, status] = await xQueueSetPic(env.ARCHIVE, b); return out(o, status); }
      if (what === "qsuggest" && request.method === "POST") { if (!suggest) return out({ error: "AI not set up" }, 503); const [o, status] = await xQueueSuggest(env.ARCHIVE, b, suggest); return out(o, status); }
      if (what === "approve" && request.method === "POST") { const [o, status] = await xQueueApprove(env, env.ARCHIVE, b); return out(o, status); }
      if (what === "qedit" && request.method === "POST") { const [o, status] = await xQueueEdit(env.ARCHIVE, b); return out(o, status); }
      if (what === "qcount") return out(await xQueueCounts(env.ARCHIVE));
    } catch (e) { return out({ error: String(e.message || e).slice(0, 200) }, e.status || 502); }
    return out({ error: "not here" }, 404);
  }
  // Radar (owner, 22 Dec; admin-only like everything under /ai/): worker/radar.js. One POST address per question.
  if (url.pathname.startsWith("/ai/radar/")) {
    if (!env.ARCHIVE || request.method !== "POST") return out({ error: "not set up" }, 503);
    const b = await request.json().catch(() => ({})), db = d1(env.ARCHIVE);
    const client = radarClient(env, key => apiClient(key, env.AI_BASE_URL, { db: env.ARCHIVE, page: RADAR_PAGE }));
    const bell = env.PUSH ? async x => { const r = await pusher(env).fetch("https://push/radar-sub", { method: "POST", body: JSON.stringify(x) }); return [await r.json(), r.status]; } : null;
    try { const [o, status] = await radarAnswer(db, env, url.pathname.slice(10), b, { client, bell }); return out(o, status); }
    catch (e) { console.log("radar failed:", e.message); return out({ error: "That didn't work just now: " + String(e.message || e).slice(0, 120) }, 502); }
  }
  if (url.pathname !== "/ai/teach" || request.method !== "POST") return out({ error: "not here" }, 404);
  let b = {}; try { b = await request.json(); } catch {}
  const level = ["major", "notable", "normal"].includes(b.level) ? b.level : null;
  const id = String(b.id || "").slice(0, 300), title = String(b.title || "").slice(0, 500);
  if (!level || !id || !title) return out({ error: "id, title and level (major, notable, normal) needed" }, 400);
  if (env.ARCHIVE) {
    await teachTable(env.ARCHIVE);
    await env.ARCHIVE.prepare("INSERT OR REPLACE INTO ai_teach (id, title, site, level, ai, at) VALUES (?, ?, ?, ?, ?, ?)")
      .bind(id, title, String(b.site || "").slice(0, 60), level, String(b.ai || "").slice(0, 20), Date.now()).run();
  }
  const res = await toHub(env, new Request("https://hub/ai", { method: "POST", body: JSON.stringify([{ id, ai: { l: level } }]) }));
  if (env.RATER) await rater(env).fetch("https://rater/taught").catch(() => {});
  return out({ ok: true, saved: !!env.ARCHIVE, ...(await res.json().catch(() => ({}))) });
}

// Instant sync: the room for one sync code (k = the code's fingerprint), near the person.
const syncRoom = (env, k) => env.SYNCROOM.get(env.SYNCROOM.idFromName(k));

// The chat room (one for everyone, near India).
const chatRoom = env => env.CHATROOM.get(env.CHATROOM.idFromName("main"), { locationHint: "apac" });

// The front door: which websites may ask, and how often one address may ask.
const allowedOrigins = env => SITES_ALLOWED.concat((env.EXTRA_ORIGINS || "").split(/[\s,]+/).filter(Boolean));
// Bulk data addresses → their kind for the scraping guard (see the entry's fetch).
const BULK_PATHS = { "/archive": "archive", "/pib": "pib", "/pib/judge": "pib", "/reads": "reads", "/alt": "alt" };
const ARCHIVE_DAY_MAX = 300, ARCHIVE_ASK_EVERY = 50; // Archive requests (100 headlines each) from one home per IST day; "are you human" after every 50
const SERVER_ASK_EVERY = 200; // a rented server: the box first, then again after this many requests
const SYNC_NEW_MAX = 100; // new sync codes from one home per IST day (var SYNC_NEW_MAX; 40 until 25 Dec)
// "Are you human" box before a NEW sync code and after every 50 Archive requests (Cloudflare Turnstile, 25 Dec, owner). The site key is public; the secret one is the
// Cloudflare secret TURNSTILE_SECRET. Either missing = no check. (var HUMAN_SITE: tests)
const HUMAN_SITE = "0x4AAAAAAHCMTRsIxmhhGqar";
// One home connection = one address (25 Dec, owner). The newer kind of address (IPv6) gives every home a whole block
// of them, so only the block counts (its first 56 bits, what providers usually hand out); the older kind stays as it is.
function homeOf(ip) {
  if (!ip.includes(":") || ip.includes(".")) return ip;
  const [a, b] = ip.toLowerCase().split("::"), left = a ? a.split(":") : [], right = b ? b.split(":") : [];
  const all = b === undefined ? left : [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right];
  const n = all.slice(0, 4).map(x => parseInt(x, 16) || 0);
  return [n[0], n[1], n[2], n[3] & 0xff00].map(x => (x || 0).toString(16)).join(":") + "::/56";
}
async function guardCount(env, ip, kind, cf, ua = "") {
  const q = new URLSearchParams({ k: kind, cc: cf?.country || "", net: cf?.asOrganization || "", srv: isServer(cf) ? 1 : 0 });
  const r = await statsDO(env).fetch("https://stats/guard?" + q, { method: "POST", headers: { "CF-Connecting-IP": ip, "User-Agent": ua } });
  return r.ok ? ((await r.json()).n || 0) : 0;
}
// The Archive's allowance (worker/stats.js archiveGate). Stats down = "ok", never a refusal.
async function archiveGate(env, home, cf, passed) {
  const step = (env.HUMAN_SITE || HUMAN_SITE) && env.TURNSTILE_SECRET ? +env.ARCHIVE_ASK_EVERY || ARCHIVE_ASK_EVERY : 0;
  const q = new URLSearchParams({ step, max: +env.ARCHIVE_DAY_MAX || ARCHIVE_DAY_MAX, passed: passed ? 1 : 0, cc: cf?.country || "", net: cf?.asOrganization || "" });
  try {
    const r = await statsDO(env).fetch("https://stats/archive-gate?" + q, { method: "POST", headers: { "CF-Connecting-IP": home } });
    return r.ok ? (await r.json()).say : "ok";
  } catch { return "ok"; }
}
// Rented servers (28 Dec, owner; worker/servers.js): the box at once on Archive, PIB, Insights and Signals, and again after every
// SERVER_ASK_EVERY requests. Off without both Turnstile keys; Stats down = let through.
async function serverGate(env, home, cf, passed, ua) {
  const q = new URLSearchParams({ step: +env.SERVER_ASK_EVERY || SERVER_ASK_EVERY, passed: passed ? 1 : 0, cc: cf?.country || "", net: cf?.asOrganization || "" });
  try {
    const r = await statsDO(env).fetch("https://stats/server-gate?" + q, { method: "POST", headers: { "CF-Connecting-IP": home, "User-Agent": ua } });
    return r.ok ? (await r.json()).say : "ok";
  } catch { return "ok"; }
}
async function overLimit(binding, ip) {
  if (!binding) return false; // no limiter configured (e.g. some local tests)
  try { return !(await binding.limit({ key: ip })).success; } catch { return false; }
}
function stamp(res, origin) {
  if (res.status === 101) return res; // live connections: nothing to add
  const r = new Response(res.body, res);
  r.headers.set("Access-Control-Allow-Origin", origin || SITES_ALLOWED[0]);
  r.headers.set("Vary", "Origin");
  r.headers.set("Cache-Control", "no-store"); // browsers never keep news
  return r;
}

// Edge cache (works on api.mktflash.in; on workers.dev it does nothing): for
// EDGE_CACHE seconds, Cloudflare answers identical questions itself, so a
// flood of them costs one hub answer. Only three kinds are kept: the opening list, the
// rest of the day right after it (?rest=) and "nothing new" answers for a given version code.
const EDGE_CACHE = 2;
async function viaEdgeCache(request, env, ctx, url) {
  const v = url.searchParams.get("v"), since = url.searchParams.get("since"), rest = url.searchParams.get("rest");
  const key = request.method !== "GET" || url.pathname !== "/" ? null
    : v ? `https://edge-cache.mktflash.in/same?v=${encodeURIComponent(v)}`
    : rest ? `https://edge-cache.mktflash.in/rest?t=${encodeURIComponent(rest)}`
    : !since && !url.searchParams.has("changed") ? "https://edge-cache.mktflash.in/full" : null;
  if (!key) return toHub(env, request);
  const cache = caches.default;
  const hit = await cache.match(key).catch(() => null);
  if (hit) return hit;
  const res = await toHub(env, request);
  if (!res.ok) return res;
  const body = await res.text();
  if (!v || body.startsWith('{"same":true')) {
    const copy = new Response(body, { headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": `max-age=${EDGE_CACHE}` } });
    ctx.waitUntil(cache.put(key, copy).catch(() => {}));
  }
  return new Response(body, res);
}
// The long status answers (scores, every feed's timing, device counts) need the Console's key; everyone else gets a
// short one, enough to see that things run (25 Dec, Opus 5.6 review). Wrong keys count against the admin limit.
async function hasKey(request, env, ip) {
  if (!request.headers.get("Authorization") || await overLimit(env.LIMIT_ADMIN, ip)) return false;
  return (await adminOk(request, env)) === "ok";
}
const pick = (o, test) => Object.fromEntries(Object.entries(o).filter(([k]) => test.test(k)));
const refuse = (status, text, origin) => stamp(new Response(text, { status, headers: { "Cache-Control": "no-store", "Retry-After": "60" } }), origin);

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin");
    const ok = !origin || allowedOrigins(env).includes(origin);
    if (!ok) return new Response("This feed is for MKT Flash's own website.", { status: 403 });
    if (request.method === "OPTIONS") return stamp(new Response(null, { headers: { "Access-Control-Allow-Headers": "*, Authorization" } }), origin);
    if (url.pathname === "/robots.txt") return new Response("# MKT Flash's data service: for https://mktflash.in only.\nUser-agent: *\nDisallow: /\n", { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "max-age=86400" } });
    if (url.pathname === "/tick" || url.pathname === "/changes" || url.pathname === "/ai" || url.pathname === "/console") return new Response("not here", { status: 404 }); // only the timer may use these
    const ip = request.headers.get("CF-Connecting-IP") || "unknown";
    const kind = url.pathname === "/live/ws" ? env.LIMIT_LIVE : url.pathname === "/archive" || url.pathname.startsWith("/pib") || url.pathname.startsWith("/reads") || url.pathname.startsWith("/alt") ? env.LIMIT_ARCHIVE : url.pathname === "/ws" ? env.LIMIT_LIVE : url.pathname.startsWith("/sync") || url.pathname.startsWith("/push/") ? env.LIMIT_SYNC
      : url.pathname.startsWith("/chat/admin") || url.pathname.startsWith("/ai/") ? env.LIMIT_ADMIN : url.pathname.startsWith("/chat") ? env.LIMIT_CHAT : env.LIMIT_FEED;
    if (await overLimit(kind, ip)) return refuse(429, "Too many requests from this address. Try again in a minute.", origin);
    // Scraping guard (21 Dec, owner: "our pages don't have this security"). The bulk data (Archive, PIB, Insights,
    // Signals) answers only our own pages: a browser on mktflash.in always sends its Origin, plain copying
    // scripts usually don't. (A script can fake it; this stops the lazy ones. /pib/rss and the */status checks stay
    // open.) Each such request is counted per home per IST day in Stats (Console → Visitors → Heavy users).
    // The Archive has a daily allowance per home (26 Dec, owner): "are you human" after every 50 requests, no more
    // than 300 (vars ARCHIVE_ASK_EVERY, ARCHIVE_DAY_MAX). Phone networks put many readers behind one address, so
    // passing the box gives the next 50. Stats down = no cap, never a refusal.
    const bulk = BULK_PATHS[url.pathname], home = homeOf(ip), ua = (request.headers.get("User-Agent") || "").slice(0, 300);
    const tiny = bulk && bulk !== "archive" && (url.searchParams.has("last") || (url.pathname === "/pib" && url.searchParams.has("brief")));
    // Visitors from rented servers (28 Dec, owner) must pass the box before the first answer on any of these pages.
    // "?last=1" (and PIB's "?brief=1", the date of the newest brief) = the live page's tiny "anything new?" checks (Insights / Signals icons): Origin still needed, but not
    // counted as bulk use (they'd fill the heavy-users list with ordinary readers, every 15 min).
    if (bulk) {
      if (!origin) {
        if (env.STATS) ctx.waitUntil(guardCount(env, home, "refused", request.cf, ua).catch(() => {}));
        return refuse(403, "This data is for MKT Flash's own website: https://mktflash.in", origin);
      }
      if (env.STATS) {
        const no = (status, o) => stamp(new Response(JSON.stringify(o), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } }), origin);
        const box = first => no(403, { error: "One quick check first.", why: "human", first, site: env.HUMAN_SITE || HUMAN_SITE });
        let checked = null; // Cloudflare accepts a ticket once, so both gates share its answer
        const human = () => checked ??= humanOk(env.TURNSTILE_SECRET, url.searchParams.get("h"), fetch, TURNSTILE_NOTE(env));
        if (!tiny && isServer(request.cf) && (env.HUMAN_SITE || HUMAN_SITE) && env.TURNSTILE_SECRET) {
          let say = await serverGate(env, home, request.cf, false, ua);
          if (say === "human" && await human()) say = await serverGate(env, home, request.cf, true, ua);
          if (say === "human") return box(true);
        }
        if (bulk === "archive") {
          let say = await archiveGate(env, home, request.cf, false);
          if (say === "human" && await human()) say = await archiveGate(env, home, request.cf, true);
          if (say === "human") return box(false);
          if (say === "capped") return no(429, { error: "Daily Archive limit reached. Please try again tomorrow.", why: "today" });
        } else if (!tiny) ctx.waitUntil(guardCount(env, home, bulk, request.cf, ua).catch(() => {}));
      }
    }
    if (url.pathname === "/stats") {
      const st = await (await toHub(env, new Request("https://hub/stats"))).json().catch(() => ({}));
      return stamp(json(JSON.stringify(await hasKey(request, env, ip) ? st : pick(st, /^(code|collectingSince|rounds|slowestFeedBehindFastOnes_ms|roundsWithASlowFeed_pct)$/), null, 1)), origin);
    }
    if (url.pathname === "/health") { // the hub's answer + the shared database's sync records
      const h = await (await toHub(env, new Request("https://hub/health"))).json();
      const p = env.ARCHIVE ? await syncProblem(d1(env.ARCHIVE)).catch(() => null) : null;
      if (p) { h.ok = false; h.problems.push(p); }
      const b = env.ARCHIVE && env.BACKUPS ? await backupProblem(d1(env.ARCHIVE)).catch(() => null) : null;
      if (b) { h.ok = false; h.problems.push(b); }
      const l = env.ARCHIVE ? await limitsProblem(env.ARCHIVE).catch(() => null) : null; // a limit that stops part of the site (worker/limits.js)
      if (l) { h.ok = false; h.problems.push(l); }
      if (env.ARCHIVE && /uptimerobot/i.test(request.headers.get("User-Agent") || "")) ctx.waitUntil(noteLimit(env.ARCHIVE, "watchdog", 1)); // the watchdog itself is awake
      return stamp(new Response(JSON.stringify(h, null, 1), { status: h.ok ? 200 : 503, headers: { "Content-Type": "application/json; charset=utf-8" } }), origin);
    }
    if (url.pathname === "/checkup/key" && env.ARCHIVE) return stamp(json(JSON.stringify({ key: await checkupKey(d1(env.ARCHIVE)) })), origin); // public half only
    if (url.pathname === "/saved") return stamp(await saved(env).fetch("https://saved/"), origin);
    // Site analytics (20 Dec, worker/stats.js): side pages keep a sleeping connection (/live/ws?p=), the live feed
    // sends one GET /live/hit per open. Totals only; never the hub.
    if (url.pathname === "/live/ws" || url.pathname === "/live/hit" || url.pathname === "/live/ev") {
      if (!env.STATS) return refuse(404, "not here", origin);
      // Country (two letters, from Cloudflare) is added here; the page can't set it.
      const sp = new URLSearchParams(url.search); sp.delete("cc"); sp.set("cc", request.cf?.country || "");
      sp.delete("b"); sp.delete("net"); if (isServer(request.cf)) { sp.set("b", "1"); sp.set("net", request.cf.asOrganization || ""); } // a rented server: a bot visit, not a reader
      const r = new Request("https://stats" + url.pathname.slice(5) + "?" + sp, request);
      r.headers.set("CF-Connecting-IP", ip);
      try { return stamp(await statsDO(env).fetch(r), origin); } catch { return refuse(503, "Not available right now.", origin); }
    }
    // May this reader open a page that isn't for everyone yet? (docs/devgate.js; worker/early.js)
    if (url.pathname === "/early") {
      if (!env.ARCHIVE) return refuse(503, "Not available right now.", origin);
      try { return stamp(new Response(JSON.stringify({ open: await earlyOpen(d1(env.ARCHIVE), url.searchParams.get("p") || "", url.searchParams.get("k") || "") }), { headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } }), origin); }
      catch (e) { console.log("early failed:", e.message); return refuse(503, "Not available right now.", origin); }
    }
    // The published complaints reports (docs/complaints.html; worker/griev.js).
    if (url.pathname === "/complaints") {
      if (request.method !== "GET" || !env.ARCHIVE) return refuse(404, "not here", origin);
      try { return stamp(new Response(JSON.stringify(await grievances(d1(env.ARCHIVE))), { headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } }), origin); }
      catch (e) { console.log("complaints failed:", e.message); return refuse(503, "Not available right now.", origin); }
    }
    // Force update orders for the pages (tiny; edge-cached 20 s; "now" lets a page compare clocks).
    if (url.pathname === "/force") {
      if (request.method !== "GET" || !env.ARCHIVE) return refuse(404, "not here", origin);
      let text = null;
      const hit = await caches.default.match(FORCE_CACHE).catch(() => null);
      if (hit) text = await hit.text();
      else {
        try { text = JSON.stringify(await forceState(env.ARCHIVE)); } catch { text = "{}"; }
        ctx.waitUntil(caches.default.put(FORCE_CACHE, new Response(text, { headers: { "Cache-Control": "max-age=20" } })).catch(() => {}));
      }
      return stamp(new Response(`{"f":${text},"now":${Date.now()}}`, { headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } }), origin);
    }
    if (url.pathname === "/" ) return stamp(await viaEdgeCache(request, env, ctx, url), origin);
    if (url.pathname === "/archive") return stamp(await archiveAnswer(request, env, url), origin);
    // PIB press releases (19 Dec, owner): their own page (docs/pib.html), read from the archive's D1
    // database (worker/pib.js). Never touches the hub. /pib/status = reader + AI health (no secrets).
    if (url.pathname === "/pib/rss") {
      if (!env.ARCHIVE) return refuse(503, "Not available right now.", origin);
      try { return stamp(new Response(await pibFeedXml(d1(env.ARCHIVE)), { headers: { ...CORS, "Content-Type": "application/rss+xml; charset=utf-8" } }), origin); }
      catch (e) { return refuse(503, "Not available right now.", origin); }
    }
    // An older day (outside the AI's automatic last 7 days) judged on a reader's request ("Ask AI" on /pib).
    if (url.pathname === "/pib/judge") {
      const d = url.searchParams.get("d") || "";
      if (!env.ARCHIVE || !env.ANTHROPIC_API_KEY || env.PIB_AI === "0" || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return refuse(503, "Not available right now.", origin);
      try {
        const out = await judgeDay(d1(env.ARCHIVE), apiClient(env.ANTHROPIC_API_KEY, env.AI_BASE_URL, { db: env.ARCHIVE, page: "PIB" }), d, env.PIB_MODEL || undefined);
        ctx.waitUntil(caches.default.delete(`https://edge-cache.mktflash.in/pib?d=${encodeURIComponent(d)}`).catch(() => {}));
        return stamp(json(JSON.stringify(out)), origin);
      } catch (e) { console.log("pib judge failed:", e.message); return refuse(503, "Not available right now.", origin); }
    }
    if (url.pathname === "/pib" || url.pathname === "/pib/status") {
      if (!env.ARCHIVE) return refuse(503, "Not available right now.", origin);
      try {
        const db = d1(env.ARCHIVE);
        if (url.pathname === "/pib/status") {
          const st = await pibStatus(db);
          return stamp(json(JSON.stringify(await hasKey(request, env, ip) ? st : pick(st, /^(releases|important|summaries|briefs|pib_last_\w+|pib_\w+_error)$/))), origin);
        }
        // Open /pib pages ask every minute (19 Dec): one D1 read per location per 30 s, the rest from the edge cache.
        const sq = url.searchParams.get("q");
        const key = `https://edge-cache.mktflash.in/pib?${url.searchParams.has("brief") ? "brief=1" : sq != null ? "q=" + encodeURIComponent(sq.slice(0, 100).trim().toLowerCase()) : "d=" + encodeURIComponent(url.searchParams.get("d") || "")}`;
        const hit = await caches.default.match(key).catch(() => null);
        if (hit) return stamp(json(await hit.text()), origin);
        const text = JSON.stringify(await pibAnswer(db, url.searchParams));
        ctx.waitUntil(caches.default.put(key, new Response(text, { headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "max-age=30" } })).catch(() => {}));
        return stamp(json(text), origin);
      } catch (e) { console.log("pib failed:", e.message); return refuse(503, "Not available right now.", origin); }
    }
    // Must read (19 Dec, owner): analysis worth reading, star-rated by Claude as it arrives (worker/mustread.js),
    // read from the archive's D1. Never touches the hub. /reads/status = feeds + AI health (no secrets).
    if (url.pathname === "/reads" || url.pathname === "/reads/status") {
      if (!env.ARCHIVE) return refuse(503, "Not available right now.", origin);
      try {
        const db = d1(env.ARCHIVE);
        if (url.pathname === "/reads/status") {
          const st = await readsStatus(db, url.searchParams, await hasKey(request, env, ip));
          st.side = SIDE; st.backups = env.BACKUPS ? "on" : "off"; st.uptimeKey = await uptimeNote(d1(env.ARCHIVE), env.UPTIMEROBOT_KEY).catch(() => "?"); st.checkups = await checkupNote(d1(env.ARCHIVE)).catch(() => "?"); st.radarKey = env.RADAR_ANTHROPIC_KEY ? "own" : "site";
          st.algos = await historyNote(d1(env.ARCHIVE)).catch(() => "?"); // version history: counts only, never a text
          st.feedAlgo = await algoNote(d1(env.ARCHIVE)).catch(e => e.message); // versions only, never the text
          st.limitKeys = await limitKeys(env.ARCHIVE, env).catch(() => "?"); // are the keys of Console → Limits saved, and do they work
          try { st.meterJobs = await meterJobs(env.ARCHIVE); } catch {}
          try { st.meter = await meterCalls(env.ARCHIVE); } catch (e) { st.meter = { error: e.message }; }
          return stamp(json(JSON.stringify(st)), origin);
        }
        const rq = url.searchParams.get("q"); // search (21 Dec): cached 30 s per query, like /pib?q=
        const key = `https://edge-cache.mktflash.in/reads?${url.searchParams.has("last") ? "last=1" : rq != null ? "q=" + encodeURIComponent(rq.slice(0, 100).trim().toLowerCase()) : "d=" + encodeURIComponent(url.searchParams.get("d") || "")}`;
        const hit = await caches.default.match(key).catch(() => null);
        if (hit) return stamp(json(await hit.text()), origin);
        const text = JSON.stringify(await readsAnswer(db, url.searchParams, env));
        ctx.waitUntil(caches.default.put(key, new Response(text, { headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "max-age=30" } })).catch(() => {}));
        return stamp(json(text), origin);
      } catch (e) { console.log("reads failed:", e.message); return refuse(503, "Not available right now.", origin); }
    }
    // Alt data (20 Dec, owner picked the "pulse board"): power, fuel, vehicles, e-way bills, GST + a daily AI pulse,
    // collected by the minute timer into the archive's D1 (worker/altdata.js). Never touches the hub.
    if (url.pathname === "/alt" || url.pathname === "/alt/status") {
      if (!env.ARCHIVE) return refuse(503, "Not available right now.", origin);
      try {
        const db = d1(env.ARCHIVE);
        if (url.pathname === "/alt/status") {
          const st = await altStatus(db);
          return stamp(json(JSON.stringify(await hasKey(request, env, ip) ? st : { series: Object.keys(st.series).length, ...pick(st, /^alt_(err_\w+|changed)$/) })), origin);
        }
        const last = url.searchParams.has("last"); // tiny "anything new?" answer for the live page's Signals icon (21 Dec)
        const key = "https://edge-cache.mktflash.in/alt" + (last ? "?last=1" : "");
        const hit = await caches.default.match(key).catch(() => null);
        if (hit) return stamp(json(await hit.text()), origin);
        const text = JSON.stringify(last ? await altLast(db) : await altAnswer(db));
        ctx.waitUntil(caches.default.put(key, new Response(text, { headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "max-age=60" } })).catch(() => {}));
        return stamp(json(text), origin);
      } catch (e) { console.log("alt failed:", e.message); return refuse(503, "Not available right now.", origin); }
    }
    // Today's paper was taken off the site on 24 Dec (owner); its code is kept in parked/paper/. (Pages still open somewhere ask here.)
    if (url.pathname.startsWith("/paper")) return refuse(410, "Today's paper is no longer on MKT Flash.", origin);
    // The backup's download link (Console → Backups): only with the ticket the Console just got (worker/backup.js).
    if (url.pathname === "/backup/get") {
      const f = env.ARCHIVE && env.BACKUPS ? await backupFile(d1(env.ARCHIVE), env.BACKUPS, url.searchParams.get("t"), p => ctx.waitUntil(p)).catch(() => null) : null;
      return f || refuse(404, "This download link has expired. Please ask for a new one in the Console.", origin);
    }
    // X sends the owner's browser back here after "Authorize" (worker/xpost.js); the one-time state check is the lock.
    if (url.pathname === "/x/callback") {
      if (!env.ARCHIVE) return refuse(503, "Not available right now.", origin);
      try { return await xCallback(env, env.ARCHIVE, url); }
      catch (e) { console.log("x callback failed:", e.message); return refuse(503, "Not available right now.", origin); }
    }
    if (url.pathname.startsWith("/ai/")) {
      try { return stamp(await aiAnswer(request, env, url), origin); }
      catch (e) { console.log("ai failed:", e.message); return refuse(503, "Not available right now.", origin); }
    }
    // Personal sync (18 Dec, owner): Notebook + settings across devices, in the archive's D1
    // database (worker/sync.js). Never touches the hub, so it can't slow headlines.
    if (url.pathname === "/sync") {
      if (!env.ARCHIVE) return refuse(503, "Sync is not available right now.", origin);
      try {
        const site = env.HUMAN_SITE || HUMAN_SITE;
        const res = await syncAnswer(d1(env.ARCHIVE), request, url, { newPerDay: +env.SYNC_NEW_DAY || undefined, bucket: env.BACKUPS || null,
          human: site && env.TURNSTILE_SECRET ? { site, ok: ticket => humanOk(env.TURNSTILE_SECRET, ticket, fetch, TURNSTILE_NOTE(env)) } : null,
          // A small allowance of NEW codes per home a day (phone networks put many people behind one address). Stats down = allowed.
          mayCreate: env.STATS ? async () => {
            const n = await guardCount(env, homeOf(ip), "sync", request.cf).catch(() => 0);
            if (n <= (+env.SYNC_NEW_MAX || SYNC_NEW_MAX)) return true;
            ctx.waitUntil(guardCount(env, homeOf(ip), "capped", request.cf).catch(() => {}));
            return false;
          } : null });
        // Something was saved: tell this code's other open devices at once (instant sync rooms).
        const m = res.headers.get("X-Sync-Changed");
        if (m && env.SYNCROOM) {
          const from = encodeURIComponent(res.headers.get("X-Sync-From") || "");
          ctx.waitUntil(syncRoom(env, res.headers.get("X-Sync-Key")).fetch(`https://room/notify?m=${m}&from=${from}`).catch(() => {}));
        }
        for (const h of ["X-Sync-Changed", "X-Sync-Key", "X-Sync-From"]) res.headers.delete(h);
        return stamp(res, origin);
      } catch (e) { console.log("sync failed:", e.message); return refuse(503, "Sync is not available right now.", origin); }
    }
    // Invite-only chat, step 1 (18 Dec, owner): join requests + the owner's admin page (worker/chat.js),
    // in the archive's D1 database. Never touches the hub. Admin answers need the master key (ADMIN_KEY).
    // Steps 2 + 3: the room (ChatRoom Durable Object in worker/chat.js). Readers connect to /chat/ws
    // (with ?k= if they have a chat code: approved members may post); the owner's room controls are
    // /chat/admin/room (master key checked here first).
    if (url.pathname.startsWith("/chat/")) {
      if (!env.ARCHIVE) return refuse(503, "Chat is not available right now.", origin);
      try {
        const db = d1(env.ARCHIVE);
        if (url.pathname === "/chat/ws") {
          if (!env.CHATROOM) return refuse(503, "Chat is not available right now.", origin);
          // ?lite=1: the main page's quiet connection for reply alerts (members only; no history, not counted as "here")
          const r = new Request("https://room/ws" + (url.searchParams.get("lite") === "1" ? "?lite=1" : `?d=${encodeURIComponent((url.searchParams.get("d") || "").slice(0, 40))}`), request);
          for (const h of ["X-Chat-K", "X-Chat-Handle", "X-Chat-Name"]) r.headers.delete(h); // only we may say who someone is
          for (const [h, v] of Object.entries(await memberHeaders(db, url.searchParams.get("k")))) r.headers.set(h, v);
          return stamp(await chatRoom(env).fetch(r), origin);
        }
        if (url.pathname === "/chat/last" && request.method === "GET") {
          // Step 4: newest message id for the unread dot on the main page's chat button. Cached 60 s at
          // each Cloudflare location, so many readers checking wake the room at most once a minute there.
          if (!env.CHATROOM) return refuse(503, "Chat is not available right now.", origin);
          const ck = "https://edge-cache.mktflash.in/chat-last", cache = caches.default;
          let res = await cache.match(ck).catch(() => null);
          if (!res) {
            const body = await (await chatRoom(env).fetch("https://room/last")).text();
            ctx.waitUntil(cache.put(ck, new Response(body, { headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "max-age=60" } })).catch(() => {}));
            res = new Response(body, { headers: { "Content-Type": "application/json; charset=utf-8" } });
          } else res = new Response(res.body, res);
          res.headers.set("Cache-Control", "no-store");
          return stamp(res, origin);
        }
        if (url.pathname === "/chat/admin/room") {
          const auth = await adminOk(request, env);
          if (auth !== "ok") return stamp(new Response(JSON.stringify({ error: auth === "not set up" ? "The master key is not set up yet (Cloudflare secret ADMIN_KEY)." : auth }), { status: auth === "not set up" ? 503 : 401, headers: { "Content-Type": "application/json" } }), origin);
          if (!env.CHATROOM) return refuse(503, "Chat is not available right now.", origin);
          return stamp(await chatRoom(env).fetch(new Request("https://room/admin", { method: request.method, body: request.method === "POST" ? await request.text() : undefined })), origin);
        }
        const res = url.pathname.startsWith("/chat/admin/") ? await adminAnswer(db, request, url, env) : await chatAnswer(db, request, url);
        // Revoked, banned or renamed: close their open chat pages now.
        const kick = res.headers.get("X-Chat-Kick");
        if (kick) { res.headers.delete("X-Chat-Kick"); if (env.CHATROOM) ctx.waitUntil(chatRoom(env).fetch("https://room/kick", { method: "POST", body: kick }).catch(() => {})); }
        return stamp(res, origin);
      } catch (e) { console.log("chat failed:", e.message); return refuse(503, "Chat is not available right now.", origin); }
    }
    // Phone notifications (19 Dec, owner): sign-up / change / sign-off of one device, the public signing key,
    // a test notification, and counts. "Replies to you" needs proof of chat membership (?k = the chat code's
    // fingerprint, checked in D1 like /chat/ws); the device list itself lives in the Pusher (worker/push.js).
    if (url.pathname.startsWith("/push/")) {
      if (!env.PUSH) return refuse(503, "Notifications are not available right now.", origin);
      try {
        if (url.pathname === "/push/status") {
          const st = await (await pusher(env).fetch("https://push/status")).json();
          return stamp(json(JSON.stringify(await hasKey(request, env, ip) ? st : { waiting: st.waiting, lastError: st.lastError })), origin);
        }
        if (url.pathname === "/push/key") return stamp(await pusher(env).fetch("https://push" + url.pathname.slice(5)), origin);
        if (request.method !== "POST" || !["/push/sub", "/push/unsub", "/push/test"].includes(url.pathname)) return refuse(404, "not here", origin);
        const text = await request.text();
        if (text.length > 4000) return refuse(413, "too big", origin);
        let b; try { b = JSON.parse(text); } catch { return refuse(400, "bad request", origin); }
        delete b.hlc; // only we say who someone is
        if (url.pathname === "/push/sub" && b.r && env.ARCHIVE && /^[0-9a-f]{64}$/.test(b.k || "")) {
          const h = await memberHeaders(d1(env.ARCHIVE), b.k);
          if (h["X-Chat-Handle"]) b.hlc = h["X-Chat-Handle"].toLowerCase();
        }
        delete b.k;
        return stamp(await pusher(env).fetch("https://push" + url.pathname.slice(5), { method: "POST", body: JSON.stringify(b) }), origin);
      } catch (e) { console.log("push failed:", e.message); return refuse(503, "Notifications are not available right now.", origin); }
    }
    if (url.pathname === "/sync/ws") {
      const k = url.searchParams.get("k") || "";
      if (!env.SYNCROOM || !/^[0-9a-f]{64}$/.test(k)) return refuse(400, "bad sync code", origin);
      return stamp(await syncRoom(env, k).fetch(request), origin);
    }
    return stamp(await toHub(env, request), origin);
  },
  // Cloudflare's timer, every minute: keeps the list fresh even when nobody is
  // connected, and every SAVE_EVERY minutes refreshes the saved copy.
  async scheduled(event, env, ctx) {
    // The hub's answer carries how many have the live feed open: one sample a minute for the Console's analytics.
    // The minute sample for the Console: Stats counts every page itself now (live feed included, code 142).
    ctx.waitUntil(toHub(env, new Request("https://hub/tick")).then(r => r.json()).catch(() => ({}))
      .then(() => env.STATS ? statsDO(env).fetch("https://stats/sample", { method: "POST", body: "{}" }) : null)
      .catch(e => console.log("stats sample failed:", e.message)));
    const minute = new Date(event.scheduledTime).getUTCMinutes();
    if (minute % SAVE_EVERY === 0) ctx.waitUntil(saveCopy(env).catch(() => {}));
    if (env.ARCHIVE) ctx.waitUntil(copyToArchive(env, minute).catch(e => console.log("archive copy failed:", e.message)));
    // Sync records: once a day (3:47 AM IST) forget codes unused for a year and note the total size (worker/sync.js).
    if (env.ARCHIVE && minute === 17 && new Date(event.scheduledTime).getUTCHours() === 22)
      ctx.waitUntil((env.BACKUPS ? goneAgain(d1(env.ARCHIVE), env.BACKUPS).catch(e => console.log("deleted codes not checked:", e.message)) : Promise.resolve()).then(() => syncTidy(d1(env.ARCHIVE))).then(l => console.log("sync records:", JSON.stringify(l))).catch(e => console.log("sync tidy failed:", e.message)));
    // PIB (19 Dec): today's releases every 5 min by day / 30 min at night, else one past day of the
    // backfill. Switch off with the var PIB_OFF = "1". The AI (Haiku: Important + tags, summaries, daily brief) is ON
    // since 19 Dec (owner: "build 1 to 5"); var PIB_AI = "0" switches it off.
    if (env.ARCHIVE && env.PIB_OFF !== "1")
      ctx.waitUntil(pibTick(d1(env.ARCHIVE), env, new Date(event.scheduledTime), { client: env.PIB_AI !== "0" && env.ANTHROPIC_API_KEY ? apiClient(env.ANTHROPIC_API_KEY, env.AI_BASE_URL, { db: env.ARCHIVE, page: "PIB" }) : null, queueBrief: b => xQueueBrief(env.ARCHIVE, b) })
        .then(l => console.log("pib:", JSON.stringify(l))).catch(e => console.log("pib failed:", e.message)));
    // Must read (19 Dec): one of the 22 feeds a minute (each every 30 min), then up to 2 new pieces checked for a
    // paywall and scored by Claude Opus. Var READS_OFF = "1" stops it; READS_AI = "0" = collect only.
    if (env.ARCHIVE && env.READS_OFF !== "1")
      ctx.waitUntil(readsTick(d1(env.ARCHIVE), env, new Date(event.scheduledTime), { client: env.READS_AI !== "0" && env.ANTHROPIC_API_KEY ? apiClient(env.ANTHROPIC_API_KEY, env.AI_BASE_URL, { db: env.ARCHIVE, page: "Insights" }) : null })
        .then(l => console.log("reads:", JSON.stringify(l))).catch(e => console.log("reads failed:", e.message)));
    // Alt data (20 Dec): one source per minute slot (:03 IEX power prices, :08 IBJA gold/silver, :13 power, :23 vehicles
    // + mix, :18 MoSPI (CPI/WPI/IIP/ISP/GDP/renewables, one a run), :28 NSE FPI/DII flows, :33 GST/e-way file, :38 RBI weekly extract, :43 fuel PDF read by Haiku, :48 one PIB
    // release's monthly figure read by Haiku, :53 the daily pulse by Sonnet). Var ALT_OFF = "1" stops it; ALT_AI = "0" = no AI (no fuel, no pulse).
    if (env.ARCHIVE && env.ALT_OFF !== "1" && [3, 8, 13, 18, 23, 28, 33, 38, 43, 48, 53, 58].includes(minute))
      ctx.waitUntil(altTick(d1(env.ARCHIVE), env, new Date(event.scheduledTime), { client: env.ALT_AI !== "0" && env.ANTHROPIC_API_KEY ? apiClient(env.ANTHROPIC_API_KEY, env.AI_BASE_URL, { db: env.ARCHIVE, page: "Signals" }) : null })
        .then(l => console.log("alt:", JSON.stringify(l))).catch(e => console.log("alt failed:", e.message)));
    // Radar (22 Dec): reads what the six sources already published and matches it to the followed companies with Opus, in
    // half-price batches. Var RADAR_OFF = "1" stops it; RADAR_DAY_USD = the daily spending limit (default $5).
    if (env.ARCHIVE && env.RADAR_OFF !== "1")
      ctx.waitUntil(radarTick(d1(env.ARCHIVE), env, new Date(event.scheduledTime), { client: radarClient(env, key => apiClient(key, env.AI_BASE_URL, { db: env.ARCHIVE, page: RADAR_PAGE })),
        send: env.PUSH ? list => pusher(env).fetch("https://push/radar", { method: "POST", body: JSON.stringify({ list }) }) : null })
        .then(l => console.log("radar:", JSON.stringify(l))).catch(e => console.log("radar failed:", e.message)));
    // Backup (owner, 26 Dec): one copy of everything a night, in small steps (worker/backup.js). Var BACKUP_OFF = "1" stops it.
    if (env.ARCHIVE && env.BACKUPS && env.BACKUP_OFF !== "1")
      ctx.waitUntil(backupTick(d1(env.ARCHIVE), env.BACKUPS, backupStores(env)).then(l => { if (l) console.log("backup:", JSON.stringify(l)); }).catch(e => console.log("backup failed:", e.message)));
    // Version history (owner, 27 Dec): did a deploy change what we tell an AI? Then the new text is saved as a version. (worker/algos.js)
    if (env.ARCHIVE)
      ctx.waitUntil(algoTick(d1(env.ARCHIVE), env, SIDE).then(l => { if (l.length) console.log("new versions:", l.join(", ")); }).catch(e => console.log("version history failed:", e.message)));
    // Limits (owner, 26 Dec): every 10 minutes, is anything running low, used up or ended? (worker/limits.js)
    if (env.ARCHIVE && minute % 10 === 1)
      ctx.waitUntil(limitsTick(env).then(n => { if (n) console.log("limits changed:", n); }).catch(e => console.log("limits failed:", e.message)));
    // UptimeRobot (owner, 26 Dec): its view of our addresses, every 10 minutes (worker/uptime.js), for Console → Limits.
    if (env.ARCHIVE && env.UPTIMEROBOT_KEY && minute % 10 === 4)
      ctx.waitUntil(uptimeStatus(d1(env.ARCHIVE), env.UPTIMEROBOT_KEY).then(u => { if (u.error) console.log("uptimerobot:", u.error); }).catch(e => console.log("uptimerobot failed:", e.message)));
    // X review queue (owner, 21 Dec): a scheduled post that is due goes out (one a minute). Only once X is set up.
    if (env.ARCHIVE && env.X_CLIENT_ID)
      ctx.waitUntil(xQueueTick(env, env.ARCHIVE, event.scheduledTime).then(l => { if (l && (l.posted || l.error)) console.log("x queue:", JSON.stringify(l)); }).catch(e => console.log("x queue failed:", e.message)));
    // Every hour at :30: is the live feed's weekly file due (Mondays)? worker/feedalgo.js; otherwise nothing is read or asked.
    const t = new Date(event.scheduledTime);
    if (env.RATER && t.getUTCMinutes() === 30)
      ctx.waitUntil(rater(env).fetch("https://rater/algo/week", { method: "POST", body: "{}" }).then(r => r.text()).then(x => console.log("weekly file:", x)).catch(e => console.log("weekly file failed:", e.message)));
  },
};
