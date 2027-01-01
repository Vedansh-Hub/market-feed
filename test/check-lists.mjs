// Whole-site story lists (worker/lists.js, 24 Dec): which stories are taken, one story = one headline whichever feed brings
// it, today's earlier stories filled in quietly but rated, older ones left out. Real Hub on node:sqlite, made-up feeds and AI.
//   node test/check-lists.mjs
import { DatabaseSync } from "node:sqlite";
import { Hub, FEEDS, SECTIONS, SITES, parseFeed } from "../worker/worker.js";
import { LISTS, sectionOf, storyKey, pageStories } from "../worker/lists.js";
process.removeAllListeners("warning");
let bad = 0;
const check = (ok, what) => { if (!ok) bad++; console.log((ok ? "ok    | " : "WRONG | ") + what); };

// ---- what is taken ----
const of = site => LISTS.find(f => f.site === site);
const cases = [
  ["Livemint", "https://www.livemint.com/budget/budget-2027-railways-pli-scheme-11798000000001.html", "Economy"],
  ["Livemint", "https://www.livemint.com/industry/medical-imaging-mission-11798000000002.html", "Business"],
  ["Livemint", "https://www.livemint.com/news/india/x-11798000000003.html", "India"],
  ["Livemint", "https://www.livemint.com/money/personal-finance/x-11797758673544.html", ""],
  ["Livemint", "https://www.livemint.com/sports/cricket-news/x-11798108417919.html", ""],
  ["Economic Times", "https://economictimes.indiatimes.com/news/defence/x/articleshow/137013433.cms", "India"],
  ["Economic Times", "https://economictimes.indiatimes.com/markets/forex/x/articleshow/137013433.cms", "Forex"],
  ["Economic Times", "https://economictimes.indiatimes.com/astrology/horoscope/x/articleshow/137013433.cms", ""],
  ["Economic Times", "https://economictimes.indiatimes.com/markets/stocks/videoshow/137013433.cms", ""],
  ["Economic Times", "https://economictimes.indiatimes.com/news/politics-and-nation/x/articleshow/137013433.cms", ""],
  ["Business Standard", "https://www.business-standard.com/industry/news/x-126122400763_1.html", "Business"],
  ["Business Standard", "https://www.business-standard.com/content/press-releases-ani/x-126122400763_1.html", ""],
  ["Hindu BusinessLine", "https://www.thehindubusinessline.com/news/mepz-sez-approves/article71852158.ece", "India"],
  ["Hindu BusinessLine", "https://www.thehindubusinessline.com/gold-rate-today/gold-price-today-in-delhi/article71852158.ece", ""],
  ["Business Today", "https://www.businesstoday.in/union-budget/story/x-575564-2026-12-24", "Economy"],
  ["Times of India", "https://timesofindia.indiatimes.com/business/india-business/x/articleshow/137013450.cms", "Business"],
  ["Times of India", "https://timesofindia.indiatimes.com/city/patna/x/articleshow/137013361.cms", ""],
  ["ETPharma", "https://pharma.economictimes.indiatimes.com/videos/x/137009000", ""],
  ["Mining.com", "https://www.mining.com/chile-orders-open-ended-halt-of-anglos-los-bronces-mine/", "Commodities"],
];
for (const [site, link, want] of cases) { const got = sectionOf(of(site), link); check(got === want, `${site}: ${link.slice(link.indexOf("/", 9), 90)} → ${got || "left out"}`); }
check(LISTS.every(f => f.pick.every(([, s]) => SECTIONS.includes(s))), "every section name is one of ours");
check(new Set(FEEDS.map(f => f.url)).size === FEEDS.length, "no feed address twice");
check(LISTS.every(f => f.every || FEEDS.some(o => !o.pick && o.site === f.site)) && SITES.includes("Business Standard"), "every list's site also has its section feed (Business Standard apart: owner, 1 Jan, its web pages only), and Business Standard keeps its name in the Sources panel");

// ---- Business Standard's web pages (owner, 1 Jan) ----
const P = of("Business Standard"), nx = o => `<html><script id="__NEXT_DATA__" type="application/json">${JSON.stringify(o)}</script></html>`;
const art = (p, t, at, more = {}) => ({ article_url: p, heading1: t, sub_heading: "What it says &amp; more", published_date: at, author: "", ...more });
const page = nx({ props: { pageProps: { data: { articleListing: { rows: [art("/economy/news/govt-cuts-tax-127010100745_1.html", "Govt cuts windfall tax", 1798806093, { author: "Subrata Panda" })] } },
  blockData: { 3: { itemList: [art("/companies/news/zepto-127010100398_1.html?x=1", "Zepto raises &#8377;444 cr", "1798791047"), art("/economy/news/govt-cuts-tax-127010100745_1.html", "Govt cuts windfall tax", 1798806093),
    art("/lifestyle/wishes-126123100749_1.html", "Wishes", 1798740909), { nav: "No time", url: "/markets/news/x-127010100063_1.html" }, art("https://evil.example/markets/news/x-127010100064_1.html", "Elsewhere", 1798740909)] } } } } });
const got = parseFeed(JSON.stringify(pageStories(page, P.url)), P);
check(got.length === 2 && got[0].published === "2027-01-01T12:21:33.000Z" && got[0].sources[0] === "Economy" && got[0].au === "Subrata Panda" && got[0].summary === "What it says & more", "a page's stories: exact time, section, author, description; each once; other sections, sites and timeless links left out");
check(got[1].link === "https://www.business-standard.com/companies/news/zepto-127010100398_1.html" && /₹444/.test(got[1].title), "its address without the tail, its headline readable");
let why = ""; try { pageStories("<html>Just a moment</html>", P.url); } catch (e) { why = e.message; }
check(/no stories/.test(why), "a page without stories is a fault the Console shows, not silence");

// ---- one story, one key ----
const key = (site, link) => storyKey({ site, link });
check(key("Hindu BusinessLine", "https://www.thehindubusinessline.com/economy/a/article71849497.ece") === key("Hindu BusinessLine", "https://www.thehindubusinessline.com/news/b/article71849497.ece?utm=1"), "moved to another section: still the same story");
check(key("Business Today", "https://www.businesstoday.in/india/story/a-575564-2026-12-24") !== key("Business Today", "https://www.businesstoday.in/india/story/a-575565-2026-12-24"), "Business Today: the number, not the date");
check(key("Mining.com", "https://www.mining.com/a-100000-oz/") !== key("Mining.com", "https://www.mining.com/b-100000-oz/"), "Mining.com has no numbers: the address");
check(key("RBI", "https://www.rbi.org.in/x?prid=1") === "", "other sites are left alone");
const bt = parseFeed(`<urlset><url><loc><![CDATA[ https://www.businesstoday.in/india/story/x-575564-2026-12-24]]></loc><n:news><n:publication_date><![CDATA[ 2026-12-24T17:04:00+05:30]]></n:publication_date><n:title><![CDATA[Cabinet &amp; rail]]></n:title></n:news></url></urlset>`, of("Business Today"));
check(bt.length === 1 && bt[0].published === "2026-12-24T11:34:00.000Z" && bt[0].sources[0] === "India", "Business Today's own spelling of the list is read");

// ---- the hub ----
const IST = 330 * 60e3, day = 864e5, now = Date.now(), midnight = Math.floor((now + IST) / day) * day - IST;
const early = Math.max(midnight + 1000, now - 3 * 3600e3); // earlier today (just after midnight IST: a moment ago)
const doSql = db => ({ exec(sql, ...params) { const st = db.prepare(sql); const rows = st.columns().length ? st.all(...params) : (st.run(...params), []); return { toArray: () => rows, [Symbol.iterator]: () => rows[Symbol.iterator]() }; } });
const xml = rows => `<urlset>${rows.map(([p, t, at]) => `<url><loc>https://www.thehindubusinessline.com/${p}</loc><news:news><news:publication_date>${new Date(at).toISOString()}</news:publication_date><news:title>${t}</news:title></news:news></url>`).join("")}</urlset>`;
const rss = rows => `<rss><channel>${rows.map(([p, id, t, at, d]) => `<item><title>${t}</title><link>https://www.thehindubusinessline.com/${p}</link><guid>${id}</guid><description>${d}</description><pubDate>${new Date(at).toUTCString()}</pubDate></item>`).join("")}</channel></rss>`;
const L = of("Hindu BusinessLine").url, R = "https://www.thehindubusinessline.com/companies/feeder/default.rss";
const web = { [R]: rss([["companies/known/article71000001.ece", "article-71000001", "Known company story from the feed", early, "Its description"]]) };
globalThis.fetch = async url => new Response(web[url] || "<rss><channel></channel></rss>", { status: 200 });
const asked = [], notes = [];
const stub = f => ({ idFromName: () => 1, get: () => ({ fetch: f }) });
const RATER = stub(async (u, o) => { const l = JSON.parse(o.body), p = new URL(u).pathname; asked.push([p, l]);
  if (p === "/line") { return Response.json({ id: l.id, s: "Our own line." }); } return Response.json(p === "/rate" ? l.map(x => ({ id: x.id, ai: { l: /Budget/.test(x.title) ? "notable" : "normal", w: "", t: [], ...(/cricket/.test(x.title) ? { off: "sport" } : {}) } })) : p === "/summary" ? l.map(x => ({ id: x.id, s: "A summary." })) : l.map(x => ({ id: x.id, same: "" }))); });
const PUSH = stub(async (u, o) => { notes.push(...JSON.parse(o.body).items); return Response.json({}); });
const db = new DatabaseSync(":memory:"), sql = doSql(db);
const start = () => new Hub({ storage: { sql, getAlarm: async () => null, setAlarm: async () => {} }, blockConcurrencyWhile: f => f(), getWebSockets: () => [] }, { RATER, PUSH });
let hub = start();
const settle = async () => { for (let i = 0; i < 300 && (hub.held.size || hub.filling); i++) await new Promise(r => setTimeout(r, 20)); await new Promise(r => setTimeout(r, 120)); };
const again = async () => { for (const f of hub.feeds) if (hub.feedState.get(f.url)) hub.feedState.get(f.url).next = 0; await hub.refresh(); await settle(); };
const find = t => [...hub.items.values()].filter(it => it.title.includes(t));

await hub.refresh(); await settle(); // before the lists carry anything: the section feed's story is there
check(find("Known company").length === 1, "the section feed's story is on the feed");
// The list is read for the first time.
sql.exec("DELETE FROM lists"); hub.listFrom.clear(); hub.feedState.delete(L); sql.exec("DELETE FROM feeds WHERE url = ?", L);
asked.length = 0;
const rows = [["companies/known/article71000001.ece", "Known company story from the feed", early], ["news/budget/article71000002.ece", "Budget 2027 railway scheme", early],
  ["news/cricket/article71000003.ece", "A cricket story", early], ["news/old/article71000004.ece", "Yesterday's story", midnight - 3600e3], ["portfolio/x/article71000005.ece", "Left out section", early]];
web[L] = xml(rows);
await again();
const b = find("Budget 2027")[0];
check(find("Known company").length === 1, "a story we have already isn't added twice");
check(b && b.seen === null && b.published === new Date(early).toISOString(), "earlier today: filled in at its own time, not as new");
check(b?.ai?.l === "notable" && b.ai.s === "A summary.", "…with its rating and summary");
check(!find("cricket").length && sql.exec("SELECT 1 FROM items WHERE id LIKE '%71000003%'").toArray().length === 1, "…sport stays off the feed (Archive only)");
check(!find("Yesterday's").length && !find("Left out").length, "yesterday's stories and unwanted sections are left out");
check(!notes.length, "no phone notification for filled-in stories");

// From now on: new stories arrive like any other headline; the section feed brings the description later.
await new Promise(r => setTimeout(r, 30));
rows.unshift(["economy/new/article71000006.ece", "Budget brand new story", Date.now()]); web[L] = xml(rows);
await again();
const n = find("brand new")[0];
check(n && n.seen && n.ai.l === "notable" && !n.summary, "a new story: seen arriving, rated, no description yet");
check(notes.some(x => x.id === n.id), "…and it notifies");
web[R] = rss([["economy/new/article71000006.ece", "article-71000006", "Budget brand new story", Date.now(), "Now with a description"], ["companies/feedfirst/article71000007.ece", "article-71000007", "Feed brought this first", Date.now(), "Text"]]);
await again();
check(find("brand new").length === 1 && !find("brand new")[0].summary && find("brand new")[0].sources.length === 2, "the section feed's copy adds its section, not a second headline (it has Highlights: no line needed)");
rows.unshift(["economy/plain/article71000009.ece", "Ordinary story from the list", Date.now()]); web[L] = xml(rows); await again();
web[R] = rss([["economy/plain/article71000009.ece", "article-71000009", "Ordinary story from the list", Date.now(), "The publisher's own words about the story"]]); await again();
check(find("Ordinary story")[0]?.summary === "Our own line.", "an ordinary one gets our own line once the feed brings a description, never the publisher's words");
rows.unshift(["companies/feedfirst/article71000007.ece", "Feed brought this first", Date.now()]); web[L] = xml(rows);
await again();
check(find("Feed brought").length === 1, "and the other way round");
hub = start(); rows.unshift(["news/z/article71000008.ece", "After a restart", Date.now()]); web[L] = xml(rows);
await again();
check(find("Known company").length === 1 && find("brand new").length === 1 && !find("cricket").length && find("After a restart")[0]?.seen, "after a restart: nothing doubled, the hidden one stays hidden, new ones still new");
console.log(bad ? `\n${bad} wrong` : "\nAll whole-site list checks pass");
process.exit(bad ? 1 : 0);
