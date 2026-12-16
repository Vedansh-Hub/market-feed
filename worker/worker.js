// Market Flash: live headlines from Indian market news RSS feeds.
//
// A Cloudflare Worker. The web page asks it for news every 3 seconds; it
// reads the feeds, turns them into the same JSON as docs/feed.json, and
// answers. It reuses its answer for 2 seconds, reads the "fast" feeds every
// 5 seconds and the others every 20 seconds.
//
// This file is also used by the GitHub fetcher (scripts/fetch-feeds.mjs),
// so the feed list below is the ONLY place to add or remove feeds.
//
// No add-ons needed: paste this whole file into the Cloudflare dashboard.

// Sections shown as filter buttons, in this order.
export const SECTIONS = ["Latest", "Markets", "Economy", "Business", "Tech", "India", "Regulators"];

// "fast: true" marks the feeds where new stories appear first (each site's
// latest/markets feed): they are read every 5 seconds. Government sites
// (RBI, SEBI) publish a few items a day and may block frequent readers.
// The others mostly add section labels to the same stories: every 20 seconds.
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

  { site: "Livemint", section: "Markets",  url: "https://www.livemint.com/rss/markets", fast: true },
  { site: "Livemint", section: "Economy",  url: "https://www.livemint.com/rss/economy" },
  { site: "Livemint", section: "Business", url: "https://www.livemint.com/rss/companies" },

  { site: "Business Standard", section: "Markets", url: "https://www.business-standard.com/rss/markets-106.rss", fast: true },
  { site: "Business Standard", section: "Economy", url: "https://www.business-standard.com/rss/economy-102.rss" },
  { site: "Business Standard", section: "Business", url: "https://www.business-standard.com/rss/companies-101.rss" },

  { site: "Hindu BusinessLine", section: "Markets", url: "https://www.thehindubusinessline.com/markets/feeder/default.rss", fast: true },
  { site: "Hindu BusinessLine", section: "Economy", url: "https://www.thehindubusinessline.com/economy/feeder/default.rss" },
  { site: "Hindu BusinessLine", section: "Business", url: "https://www.thehindubusinessline.com/companies/feeder/default.rss" },
  { site: "Hindu BusinessLine", section: "Economy", url: "https://www.thehindubusinessline.com/money-and-banking/feeder/default.rss" },
  { site: "Hindu BusinessLine", section: "Markets", url: "https://www.thehindubusinessline.com/markets/commodities/feeder/default.rss", fast: true },

  { site: "The Hindu", section: "Business", url: "https://www.thehindu.com/business/feeder/default.rss" },

  { site: "Business Today", section: "Markets", url: "https://www.businesstoday.in/rssfeeds/?id=225346", fast: true },

  { site: "Times of India", section: "Business", url: "https://timesofindia.indiatimes.com/rssfeeds/1898055.cms" },

  { site: "CNBC (US)", section: "Markets", url: "https://www.cnbc.com/id/100003114/device/rss/rss.html", fast: true },

  { site: "NDTV Profit", section: "Latest", url: "https://feeds.feedburner.com/ndtvprofit-latest", fast: true },

  { site: "RBI",  section: "Regulators", url: "https://www.rbi.org.in/pressreleases_rss.xml" },
  { site: "RBI",  section: "Regulators", url: "https://www.rbi.org.in/notifications_rss.xml" },
  { site: "SEBI", section: "Regulators", url: "https://www.sebi.gov.in/sebirss.xml" },
];

const FRESH_FOR = 2 * 1000;    // reuse the whole answer for 2 seconds
const FAST_EVERY = 5 * 1000;   // read "fast" feeds every 5 seconds
const SLOW_EVERY = 20 * 1000;  // read the other feeds every 20 seconds
const PER_FEED = 60;           // the Worker reads only the newest items of each feed
const ALLOW_ORIGIN = "*";      // which websites may read this; "*" = any

// ---------- RSS reading (shared with scripts/fetch-feeds.mjs) ----------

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

const IMG_RE = /<img[^>]+src=["']([^"']+)/i;
const isImage = t => !/type=/i.test(t) || /type=["']image\//i.test(t);

// Reads one RSS feed. `feed` is an entry of FEEDS (site and section).
export function parseFeed(xml, feed, limit = Infinity) {
  const items = [];
  for (let r, pos = 0; items.length < limit && (r = find(xml, "item", pos)); pos = r[2]) {
    const it = xml.slice(r[0], r[1]);
    const link = tag(it, "link");
    const title = plain(tag(it, "title"));
    if (!title || !link) continue;
    const description = tag(it, "description");
    const img = IMG_RE.exec(description || tag(it, "content:encoded"));
    const { date, dateOnly } = parseDate(tag(it, "pubDate") || tag(it, "dc:date"));
    const item = {
      id: tag(it, "guid") || link,
      title,
      link,
      summary: short(plain(description)),
      image: attr(it, "media:content", "url") || attr(it, "media:thumbnail", "url")
          || attr(it, "enclosure", "url", isImage) || (img ? img[1] : ""),
      published: date ? date.toISOString() : null,
      site: feed.site,
      sources: [feed.section],
    };
    if (dateOnly) item.dateOnly = true;
    if (feed.fast) item.fast = true; // from a breaking feed (the page shows BREAKING while it's new)
    items.push(item);
  }
  return items;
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

// What we last got from each feed. Unchanged feeds are not read again:
// we ask the site "changed since?" (it answers 304 Not Modified with no
// body), and otherwise compare a fingerprint of the bytes before doing the
// costly work of turning them into text and reading the items.
const seen = new Map(); // url -> { etag, modified, hash, items, next, failed }
// Feeds read (parsed) per request at most. Workers Paid plan (since 16 Dec 2026):
// up to 30 s CPU per request, so a waking Worker reads every changed feed at once
// and its first answer is complete. (On the free plan, ~10 ms CPU, this was 6.)
const MAX_PARSES = 100;

// Downloads one feed if it's due. Asks the site "changed since?" (304 = no
// body) and fingerprints the bytes, so unchanged feeds cost almost nothing.
async function download(f) {
  const prev = seen.get(f.url);
  const headers = { "User-Agent": "Mozilla/5.0 (personal RSS reader)" };
  if (prev?.etag) headers["If-None-Match"] = prev.etag;
  if (prev?.modified) headers["If-Modified-Since"] = prev.modified;
  // "no-store": no cache in between (Cloudflare's included) may hand us an
  // older copy. Older Workers that don't know this option skip it.
  let res;
  try { res = await fetch(f.url, { headers, cache: "no-store" }); }
  catch (e) { if (!/cache/i.test(e.message)) throw e; res = await fetch(f.url, { headers }); }
  if (res.status === 304 && prev) return { notModified: true };
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const bytes = await res.arrayBuffer();
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-1", bytes)).join(",");
  return { bytes, hash, etag: res.headers.get("etag"), modified: res.headers.get("last-modified") };
}

// Brings every due feed up to date. Downloads run in parallel (waiting
// costs no computing time), each one read as soon as it arrives, at most
// MAX_PARSES per request. The answer waits at most WAIT_FOR_FEEDS for them:
// a slow site keeps downloading in the background and its news comes with
// the next answer, instead of delaying everyone's.
const WAIT_FOR_FEEDS = 700;
const inflight = new Map(); // url -> download in progress

function refreshFeed(f, budget) {
  if (inflight.has(f.url)) return inflight.get(f.url);
  const job = (async () => {
    const prev = seen.get(f.url);
    let d;
    try { d = await download(f); }
    catch { seen.set(f.url, { ...(prev || { items: [] }), failed: true, next: Date.now() + (f.fast ? FAST_EVERY : SLOW_EVERY) }); return; }
    const next = Date.now() + (f.fast ? FAST_EVERY : SLOW_EVERY);
    if (d.notModified || prev?.hash === d.hash) { seen.set(f.url, { ...prev, failed: false, next }); return; }
    if (budget.left <= 0) return; // still due: read on the next request
    budget.left--;
    seen.set(f.url, { etag: d.etag, modified: d.modified, hash: d.hash, items: parseFeed(new TextDecoder().decode(d.bytes), f, PER_FEED), failed: false, next });
  })().finally(() => inflight.delete(f.url));
  inflight.set(f.url, job);
  return job;
}

async function updateFeeds(ctx) {
  const now = Date.now();
  const budget = { left: MAX_PARSES };
  // Breaking feeds first, so they get the reading budget on a fresh start.
  const due = FEEDS.filter(f => !inflight.has(f.url) && (!seen.has(f.url) || now >= seen.get(f.url).next))
    .sort((a, b) => (b.fast ? 1 : 0) - (a.fast ? 1 : 0));
  for (const f of due) refreshFeed(f, budget);
  const all = Promise.allSettled([...inflight.values()]);
  ctx?.waitUntil?.(all); // let slow downloads finish after we answer
  await Promise.race([all, new Promise(r => setTimeout(r, WAIT_FOR_FEEDS))]);
}

// Merges all feeds' items into one list.
function merged() {
  const byId = new Map();
  for (const f of FEEDS) {
    const e = seen.get(f.url);
    if (e) mergeInto(byId, e.items.map(x => ({ ...x, sources: [...x.sources] })));
  }
  const items = [...byId.values()].filter(x => x.published)
    .sort((a, b) => b.published.localeCompare(a.published));
  for (const it of items) sortSections(it.sources);
  return items;
}

export async function build() {
  await updateFeeds();
  const errors = FEEDS.filter(f => seen.get(f.url)?.failed).map(f => `${f.site} ${f.section}`);
  return { updated: new Date().toISOString(), sections: SECTIONS, sites: SITES, errors, items: merged() };
}

// The latest result: { at, key, data, v, full }. `key` sums up every feed's
// state: while it is unchanged, the previous answer is reused as it is.
// `v` is a short version code for the page; `full` is the whole answer as text.
let cache = null;
const DATE_ONLY_DAYS = 2; // date-only items (SEBI) are always sent if this recent

async function refresh(ctx) {
  await updateFeeds(ctx);
  const key = FEEDS.map(f => { const e = seen.get(f.url); return e ? `${e.hash || ""}${e.failed ? "!" : ""}` : "-"; }).join("|");
  if (cache && cache.key === key) { cache.at = Date.now(); return; } // nothing changed: no rebuilding
  const items = merged();
  if (!items.length && cache) { cache.at = Date.now(); return; } // keep the old answer if everything failed
  const errors = FEEDS.filter(f => seen.get(f.url)?.failed).map(f => `${f.site} ${f.section}`);
  const data = { updated: new Date().toISOString(), sections: SECTIONS, sites: SITES, errors, items };
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-1", new TextEncoder().encode(key)));
  const v = [...hash.slice(0, 6)].map(b => b.toString(16).padStart(2, "0")).join("");
  cache = { at: Date.now(), key, data, v, full: null };
}

// The page can ask for less:
//   ?v=<code>      "I already have this version"  -> {"same":true,"v":…} (a few bytes)
//   ?since=<time>  only headlines published after that time (plus recent date-only ones)
function answer(url) {
  const { data, v } = cache;
  const have = url.searchParams.get("v");
  if (have && have === v) return JSON.stringify({ same: true, v });
  const since = Date.parse(url.searchParams.get("since") || "");
  if (isNaN(since)) return (cache.full ||= JSON.stringify({ ...data, v }));
  const recent = Date.now() - DATE_ONLY_DAYS * 864e5;
  const items = data.items.filter(it => {
    const t = Date.parse(it.published);
    return it.dateOnly ? t > recent : t > since;
  });
  return JSON.stringify({ ...data, items, v, since: new Date(since).toISOString() });
}

export default {
  async fetch(request, env, ctx) {
    const headers = {
      "Content-Type": "application/json; charset=utf-8",
      "Access-Control-Allow-Origin": ALLOW_ORIGIN,
      "Cache-Control": "no-store",
    };
    if (request.method === "OPTIONS") return new Response(null, { headers });
    if (!cache || Date.now() - cache.at > FRESH_FOR) await refresh(ctx);
    return new Response(answer(new URL(request.url)), { headers });
  },
};
