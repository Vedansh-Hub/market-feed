// Must read (worker/mustread.js): reading RSS + Atom feeds, clean-up rules, the paywall check, the score → stars,
// the timer (one feed a minute), the daily cost cap and the page's question. Node's built-in SQLite, no network.
//   node test/check-reads.mjs
import { DatabaseSync } from "node:sqlite";
import { parseReads, readId, skipTitle, saveReads, articleCheck, readScore, starsOf, cuts, ratePending, readsTick, readsAnswer, readsStatus, readsSchemaReset, READ_FEEDS, READS_SYSTEM, istDay, parsePage, readSearchList, searchSource } from "../worker/mustread.js";

let fails = 0, n = 0;
const ok = (c, what) => { n++; if (!c) { fails++; console.log("FAIL", what); } };
const nodeDb = db => ({
  all: async (sql, ...p) => db.prepare(sql).all(...p).map(r => ({ ...r })),
  run: async sql => { db.exec(sql); },
  batch: async stmts => { db.exec("BEGIN"); try { for (const [sql, p] of stmts) db.prepare(sql).run(...p); db.exec("COMMIT"); } catch (e) { db.exec("ROLLBACK"); throw e; } },
});

// 1. Feeds: RSS (CDATA, entities, content:encoded) and Atom (Vox).
const rss = `<?xml version="1.0"?><rss><channel><title>X</title>
<item><title><![CDATA[Why does India&#8217;s biggest discom want to go public?]]></title><link>https://thedailybrief.zerodha.com/p/discom?utm_source=rss</link>
<pubDate>Fri, 19 Dec 2026 04:00:00 GMT</pubDate><description><![CDATA[<p>A look at discom <b>finances</b>.</p>]]></description>
<content:encoded><![CDATA[${"<p>word </p>".repeat(700)}]]></content:encoded></item>
<item><title>Letters to the Editor dated December 18, 2026</title><link>https://bl.example/letters</link><pubDate>Fri, 19 Dec 2026 01:00:00 GMT</pubDate></item>
<item><title>No link here</title></item>
<item><title>Old piece</title><link>https://x.example/old</link><pubDate>Mon, 01 Dec 2026 01:00:00 GMT</pubDate></item>
</channel></rss>`;
const r = parseReads(rss);
ok(r.length === 3, `3 items with a link, got ${r.length}`);
ok(r[0].title === "Why does India’s biggest discom want to go public?", "CDATA + entity: " + r[0].title);
ok(r[0].descr === "A look at discom finances.", "description cleaned: " + r[0].descr);
ok(r[0].published === "2026-12-19T04:00:00.000Z" && r[0].words === 700, "date + full-text words");
const atom = `<feed xmlns="http://www.w3.org/2005/Atom"><entry><title type="html">The &lt;b&gt;case&lt;/b&gt; for slow AI</title>
<link rel="alternate" type="text/html" href="https://www.vox.com/future/123/slow-ai"/><published>2026-12-19T05:35:00-05:00</published>
<summary type="html">Why waiting may pay.</summary></entry></feed>`;
const a = parseReads(atom);
ok(a.length === 1 && a[0].link === "https://www.vox.com/future/123/slow-ai" && a[0].published === "2026-12-19T10:35:00.000Z", "Atom entry read");
ok(a[0].title === "The case for slow AI", "Atom title: " + a[0].title);
ok(readId("https://a.example/p?utm_source=x&id=2#top") === readId("https://a.example/p?id=2"), "id ignores tracking bits");
ok(readId("https://a.example/p1") !== readId("https://a.example/p2") && readId("https://a.example/p1").length === 16, "ids differ, 16 chars");

// 2. Clean-up rules.
for (const t of ["Letters to the Editor dated December 18, 2026", "The Reading List: December 18, 2026", "Weekly Tidbits #18", "35 things to buy this holiday",
  "The best noise-cancelling headphones to buy in 2026", "Mint Quick Edit | G20 topper", "Podcast: the AI winter"]) ok(skipTitle(t), "skipped: " + t);
for (const t of ["Why are foreign investors coming back to India?", "The AI Productivity Drag", "Is the US Running Out of People to Build Datacenters?",
  "Trade deals won’t save India from the China shock"]) ok(!skipTitle(t), "kept: " + t);

// 3. Saving: rules + age decide the state; the same feed again adds nothing; the day = IST publish day.
readsSchemaReset();
const raw = new DatabaseSync(":memory:"), db = nodeDb(raw);
const now = new Date("2026-12-19T12:00:00Z");
await readsTick(db, {}, new Date("2026-12-19T12:05:00Z"), { fetch: async () => r }); // minute slot 5 = Zerodha Daily Brief… any feed
const rows = await db.all("SELECT title, state, why, day, ai FROM reads ORDER BY title");
ok(rows.length === 3, "3 saved");
ok(rows.find(x => x.title.startsWith("Letters")).state === "skip", "letters skipped");
ok(rows.find(x => x.title === "Old piece").state === "skip" && rows.find(x => x.title === "Old piece").why === "old", "old piece skipped");
const disc = rows.find(x => x.title.startsWith("Why does"));
ok(disc.state === "new" && disc.day === "2026-12-19" && JSON.parse(disc.ai).fw === 700, "discom piece waiting, day + feed words");
ok(await saveReads(db, "Zerodha Daily Brief", r, now) === 0, "same feed again adds nothing");
ok(istDay(new Date("2026-12-19T20:00:00Z")) === "2026-12-20", "IST day after 18:30 UTC");

// 4. Schedule: minute of day mod 30 picks the feeds (i and i+30); 40 sources → minutes 10-29 read one.
const asked = [];
const fakeFetch = async url => { asked.push(url); return []; };
await readsTick(db, {}, new Date("2026-12-19T00:00:00Z"), { fetch: fakeFetch });
await readsTick(db, {}, new Date("2026-12-19T00:21:00Z"), { fetch: fakeFetch });
await readsTick(db, {}, new Date("2026-12-19T00:25:00Z"), { fetch: fakeFetch });
await readsTick(db, {}, new Date("2026-12-19T00:30:00Z"), { fetch: fakeFetch });
ok(asked.length === 6 && asked[0] === READ_FEEDS[0].url && asked[1] === READ_FEEDS[30].url && asked[2] === READ_FEEDS[21].url && asked[3] === READ_FEEDS[25].url && asked[4] === READ_FEEDS[0].url, "slots: " + asked.join(" "));
const failing = await readsTick(db, {}, new Date("2026-12-19T00:01:00Z"), { fetch: async () => { throw new Error("answered 403"); } });
ok(failing.error === "answered 403", "a failing feed is logged, never thrown");
ok(String((await readsStatus(db))[`reads_feed_${READ_FEEDS[1].site}`]).includes("FAIL answered 403"), "status shows the failing feed");
ok(READ_FEEDS.length === 40 && new Set(READ_FEEDS.map(f => f.site)).size === 40, "40 distinct sources");

// 5. Paywall check.
ok(articleCheck(402, "").pay === "paid", "402 = paid");
ok(articleCheck(403, "").pay === null, "403 alone = unclear (could be a bot block)");
ok(articleCheck(200, `<script>{"isAccessibleForFree": false}</script><p>${"Short teaser text here, long enough to count. ".repeat(3)}</p>`).pay === "paid", "JSON-LD false = paid");
const longP = `<p>${"This is a long paragraph of real article text that goes on. ".repeat(60)}</p>`;
const fr = articleCheck(200, `<script>{"isAccessibleForFree":"True"}</script>${longP}`);
ok(fr.pay === "free" && fr.words > 300 && fr.text.length === 1500, `JSON-LD true = free, words ${fr.words}`);
ok(articleCheck(200, longP).pay === "free", "long text, no marks = free");
ok(articleCheck(200, `<p>${"Teaser paragraph of the article, a few lines only. ".repeat(4)}</p><div>Subscribe to read the full story</div>`).pay === "paid", "lock words + short = paid");
ok(articleCheck(200, `<p>${"Teaser paragraph of the article, a few lines only. ".repeat(4)}</p>`).pay === null, "short, no marks = unclear");
ok(articleCheck(200, `<script>{"articleBody": "Line one of the body.\\nLine two ${"more words ".repeat(400)}"}</script>`).pay === "free", "articleBody read");

// 6. Score → stars (owner: 6-6.9 = 1 star, 7-7.9 = 2, 8+ = 3, below 6 hidden).
ok(starsOf(5.9) === 0 && starsOf(6) === 1 && starsOf(6.9) === 1 && starsOf(7) === 2 && starsOf(7.9) === 2 && starsOf(8) === 3 && starsOf(10) === 3, "cut-offs");
ok(cuts({ READS_CUT: "7,8,9" }).join() === "7,8,9" && cuts({ READS_CUT: "x" }).join() === "6,7,8" && starsOf(8.5, [7, 8, 9]) === 2, "cut-offs from the var");
ok(readScore('{"score": 7.46, "why": "Explains X.", "topic": "Power"}').score === 7.5, "score rounded to one decimal");
ok(JSON.stringify(readScore('Here: {"score": 4, "why": "x", "topic": "y"}')) === '{"score":4}', "below 6: no why/topic kept");
ok(readScore('{"score": 11}') === null && readScore("no json") === null && readScore('{"score":"high"}') === null, "bad answers refused");
for (const w of ["Interesting", "Knowledge-rich", "Eye-opening", "Forward-looking", "Trend-catching", "Original data or research", "Contrarian with evidence", "Connects the dots", "Expert voice", "Clarity"])
  ok(READS_SYSTEM.includes(w), "prompt has the quality " + w);

// 7. Rating: newest first, 2 per run, paywall + minutes stored, repeats context passed, cap respected, failures counted.
readsSchemaReset();
const raw2 = new DatabaseSync(":memory:"), db2 = nodeDb(raw2);
const t0 = new Date("2026-12-19T12:00:00Z");
const pieces = [
  { title: "The AI Productivity Drag", link: "https://ps.example/ai", published: "2026-12-19T09:00:00Z", descr: "AI and productivity.", words: 0 },
  { title: "Why are foreign investors coming back to India?", link: "https://fs.example/fii", published: "2026-12-19T10:00:00Z", descr: "Flows.", words: 0 },
  { title: "Some routine column", link: "https://x.example/col", published: "2026-12-19T08:00:00Z", descr: "", words: 0 },
  { title: "Is the US Running Out of People to Build Datacenters?", link: "https://sa.example/dc", published: "2026-12-19T11:00:00Z", descr: "", words: 0 },
];
await saveReads(db2, "Test", pieces, t0);
const calls = [];
const scores = { "Is the US": 8.4, "Why are foreign": 7.2, "The AI Productivity": 6.3, "Some routine": 4.1 };
const client = { messages: { create: async body => {
  const u = body.messages[0].content; calls.push(u);
  const s = Object.entries(scores).find(([k]) => u.includes("Title: " + k))[1];
  return { content: [{ type: "text", text: JSON.stringify({ score: s, why: "You learn why.", topic: "AI" }) }] };
} } };
const check = async link => link.includes("sa.example") ? { pay: "paid", text: "", words: null } : { pay: "free", text: "Opening text.", words: 1150 };
let done = await ratePending(db2, client, { t: t0, check, n: 2 });
ok(done === 2 && calls.length === 2 && calls[0].includes("Datacenters") && calls[1].includes("foreign investors"), "newest two rated first");
ok(calls[1].includes("Already shown today:") && calls[1].includes("- Is the US Running Out"), "today's shown titles passed for the repeat check");
ok(calls[1].includes("Opening of the article: Opening text."), "article opening passed");
done = await ratePending(db2, client, { t: t0, check, dayMax: 3, n: 2 });
ok(done === 1, "daily cap stops at 3 ratings, got " + done);
ok((await readsStatus(db2)).reads_capped, "cap noted in status");
await ratePending(db2, client, { t: new Date("2026-12-20T12:00:00Z"), check }); // next day: cap starts again
const ans = await readsAnswer(db2, new URLSearchParams(""), {});
ok(ans.day === "2026-12-19" && ans.items.length === 3, `3 shown (routine column hidden), got ${ans.items.length}`);
ok(ans.items.map(i => i.stars).join() === "3,2,1" && ans.items[0].pay === "paid" && ans.items[1].pay === "free", "sorted by score, stars + paywall");
ok(ans.items[1].m === 5 && ans.items[0].m === null && ans.items[1].w === "You learn why." && ans.items[1].t === "AI", "minutes (1150 words ≈ 5), why, topic");
ok(ans.days.length === 1 && ans.days[0].join() === "2026-12-19,3,1", "days list: picks + 3-star count");
ok((await readsAnswer(db2, new URLSearchParams("d=2026-12-18"), {})).items.length === 0, "another day = empty");
const last = (await readsAnswer(db2, new URLSearchParams("last=1"), {})).last;
ok(/^2026-12-19T12:00:00.000Z\|[0-9a-f]{16}$/.test(last || ""), "?last=1 = when the newest SHOWN pick appeared (a hidden one later does not count): " + last);
ok((await readsAnswer(db2, new URLSearchParams(""), { READS_CUT: "7,8,9" })).items.length === 2, "higher cut-offs hide more without re-rating");

// Failures: 3 tries then given up; a key problem stops the run.
readsSchemaReset();
const raw3 = new DatabaseSync(":memory:"), db3 = nodeDb(raw3);
await saveReads(db3, "Test", pieces.slice(0, 2), t0);
const bad = { messages: { create: async () => { throw new Error("overloaded"); } } };
for (let i = 0; i < 3; i++) await ratePending(db3, bad, { t: t0, check, n: 1 });
const st = await db3.all("SELECT state, tries FROM reads ORDER BY published DESC");
ok(st[0].state === "fail" && st[0].tries === 3 && st[1].state === "new", "3 failures = given up, the other waits");
ok(String((await readsStatus(db3)).reads_ai_error).includes("overloaded"), "AI error in status");

// 9. New prompt version → the last 3 days are scored again once (owner, 19 Dec: first prompt too strict).
{
  readsSchemaReset();
  const raw3 = new DatabaseSync(":memory:"), db3 = nodeDb(raw3);
  const t = new Date("2026-12-19T18:20:00Z");
  await readsTick(db3, {}, t, { feeds: [] });
  raw3.exec("INSERT INTO reads (id, site, title, link, seen, day, state, score) VALUES ('a','S','Old','l1','x','2026-12-10','done',4), ('b','S','Recent','l2','x','2026-12-18','done',4.5)");
  raw3.exec("UPDATE meta SET v = '1' WHERE k = 'reads_v'");
  const log = await readsTick(db3, {}, t, { feeds: [] });
  const st = Object.fromEntries(raw3.prepare("SELECT id, state FROM reads").all().map(r => [r.id, r.state]));
  ok(log.rescore && st.b === "new" && st.a === "done", "new prompt version re-queues only the last 3 days");
  ok(!(await readsTick(db3, {}, t, { feeds: [] })).rescore, "re-queue happens once");
  ok((await readsStatus(db3)).recent.length === 1, "status lists recent scores");
}

// 10. Part 2: listing pages, two sources a minute, old pieces dropped without the AI, Swarajya search list.
{
  const html = `<a href="/2026/12/why-chips-matter">Why chips matter for everyone now</a>
    <a href="https://hbr.org/2026/12/why-chips-matter">Why chips matter</a><a href="/sponsored/x">Ad</a>
    <a href="https://hbr.org/topic/ai">AI</a><a href="/2026/11/short?utm=1">Hi</a>`;
  const p = parsePage(html, "https://hbr.org/the-latest", READ_FEEDS.find(f => f.site === "HBR").page);
  ok(p.length === 2 && p[0].title === "Why chips matter for everyone now" && p[0].published === null, "page: article links only, once, longest text");
  ok(p[1].link === "https://hbr.org/2026/11/short" && p[1].title === "short", "page: query dropped, slug as title when the text is short");
  const mv = parsePage(`<a href="https://www.miningvisuals.com/post/copper-gap">Copper The copper gap explained in charts December 14, 2026</a>`, "https://www.miningvisuals.com/", READ_FEEDS.find(f => f.site === "MiningVisuals").page);
  ok(mv[0].published?.startsWith("2026-12-14") && !mv[0].title.includes("2026"), "page: date in the link text used");
  {
    readsSchemaReset();
    const rawB = new DatabaseSync(":memory:"), dbB = nodeDb(rawB);
    const hbr = READ_FEEDS.find(f => f.site === "HBR"), i = READ_FEEDS.indexOf(hbr);
    const tB = new Date(Date.UTC(2026, 11, 19, 0, i));
    const one = [{ title: "First link on the page", link: "https://hbr.org/2026/12/a", published: null, descr: "", words: 0 }];
    await readsTick(dbB, {}, tB, { feeds: READ_FEEDS, fetch: async (u, f) => f.page ? one : [] });
    await readsTick(dbB, {}, new Date(tB.getTime() + 30 * 60e3), { feeds: READ_FEEDS, fetch: async (u, f) => !f.page ? [] : [...one, { ...one[0], title: "A new piece later", link: "https://hbr.org/2026/12/b" }] });
    const st = Object.fromEntries(rawB.prepare("SELECT link, state FROM reads").all().map(x => [x.link.slice(-1), x.state]));
    ok(st.a === "skip" && st.b === "new", "a page's first read is a baseline; later links count");
  }
  ok(new Set(READ_FEEDS.map(f => f.site)).size === READ_FEEDS.length, "source names unique");
  ok(skipTitle("Index Outlook: Stuck inside a range") && skipTitle("F&O Strategy: Consider strangle on DLF") && !skipTitle("IPOs in 2026: Bonanza, but for whom?"), "routine market columns left out");

  readsSchemaReset();
  const raw = new DatabaseSync(":memory:"), db = nodeDb(raw);
  const t = new Date("2026-12-19T18:01:00Z"); // minute 1081 → slot 1: sources 1 and 31
  const asked = [];
  const feeds = READ_FEEDS.slice(0, 32);
  const log = await readsTick(db, {}, t, { feeds, fetch: async (url, f) => { asked.push(f.site); return []; } });
  ok(asked.length === 2 && asked[0] === feeds[1].site && asked[1] === feeds[31].site, "two sources in one minute when there are more than 30");

  const now = t.toISOString();
  raw.exec(`INSERT INTO reads (id, site, title, link, published, seen, day, state) VALUES
    ('o','HBR','old one','https://hbr.org/2026/01/old','${now}','${now}','2026-12-20','new'),
    ('f','HBR','slug title','https://hbr.org/2026/12/fresh','${now}','${now}','2026-12-20','new'),
    ('e','FT Opinion','Lex column','https://www.ft.com/content/1','2026-12-19T10:00:00.000Z','${now}','2026-12-19','new')`);
  let calls = 0;
  const client = { messages: { create: async () => { calls++; return { content: [{ type: "text", text: '{"score": 7.1, "why": "x", "topic": "AI"}' }] }; } } };
  const check = async link => link.endsWith("/old") ? { pay: "free", text: "", words: null, title: "Old", published: "2026-01-02T00:00:00Z" }
    : link.endsWith("/fresh") ? { pay: null, text: "", words: null, title: "The real title", published: "2026-12-18T05:00:00Z" }
    : { pay: null, text: "", words: null };
  await ratePending(db, client, { t, check, n: 2 });
  const r = Object.fromEntries(raw.prepare("SELECT id, state, title, day, pay FROM reads").all().map(x => [x.id, x]));
  ok(r.o.state === "skip" && calls === 2, "too-old page piece dropped without the AI, and doesn't use a turn");
  ok(r.f.title === "The real title" && r.f.day === "2026-12-18" && r.f.state === "done", "page piece takes the article's title and day");
  ok(r.e.pay === "paid", "locked site marked paid when the page can't tell");

  const list = readSearchList('{"items":[{"title":"Why India needs rare earths","url":"https://swarajyamag.com/economy/rare","date":"2026-12-19"},{"title":"x","url":"https://evil.com/a"}]}', "swarajyamag.com");
  ok(list.length === 1 && list[0].published.startsWith("2026-12-19"), "search list: only the site's own links");
  let sent;
  const sc = { messages: { create: async b => { sent = b; return { content: [{ type: "server_tool_use" }, { type: "text", text: '{"items": []}' }] }; } } };
  ok((await searchSource(sc, { site: "Swarajya", domain: "swarajyamag.com" }, t)).length === 0 && sent.tools[0].allowed_domains[0] === "swarajyamag.com" && sent.tools[0].max_uses === 2, "search is limited to the site, 2 searches");
}

// 11. The page's Sources list names exactly the Worker's sources (docs/mustread.html GROUPS).
{
  const { readFileSync } = await import("node:fs");
  const { SEARCH_SOURCES } = await import("../worker/mustread.js");
  const html = readFileSync(new URL("../docs/mustread.html", import.meta.url), "utf8");
  const block = html.slice(html.indexOf("const GROUPS = ["), html.indexOf("const LOCKED"));
  const page = [...block.matchAll(/"([^"]*)"/g)].map(m => m[1]).filter(x => !/^(Opinion and columns|Explainers and data|Energy, mining, defence|Tech, science and ideas|)$/.test(x));
  const worker = [...READ_FEEDS.map(f => f.site), ...SEARCH_SOURCES.map(s => s.site)];
  ok(page.length === worker.length && worker.every(w => page.includes(w)), "page Sources list = Worker sources: " + worker.filter(w => !page.includes(w)).concat(page.filter(p => !worker.includes(p))).join(", "));
}
console.log(`${n - fails}/${n} must-read checks passed`);
if (fails) process.exit(1);

