// Must read (worker/mustread.js): reading RSS + Atom feeds, clean-up rules, the paywall check, the score → stars,
// the timer (one feed a minute), the daily cost cap and the page's question. Node's built-in SQLite, no network.
//   node test/check-reads.mjs
import { DatabaseSync } from "node:sqlite";
import { parseSweep, siftPending, readSift, prepPending, submitScores, pollBatches, prepPoints, submitPoints, prepWhole, submitWhole, WHOLE_FROM, READS_V, readPoints, feedCacheReset, SWEEP_SITES, allSources, SIFT_SYSTEM, SIFT_LENIENT, BULLETS_SYSTEM, parseReads, readId, skipTitle, saveReads, siteStart, articleCheck, readScore, starsOf, cuts, ratePending, readsTick, readsAnswer, readsStatus, readsSchemaReset, READ_FEEDS, READS_SYSTEM, istDay, parsePage, readSearchList, searchSource } from "../worker/mustread.js";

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
ok(disc.state === "siftl" && disc.day === "2026-12-19" && JSON.parse(disc.ai).fw === 700, "discom piece waiting for Haiku's lenient check, day + feed words");
ok(await saveReads(db, "Zerodha Daily Brief", r, now) === 0, "same feed again adds nothing");
ok(istDay(new Date("2026-12-19T20:00:00Z")) === "2026-12-20", "IST day after 18:30 UTC");

// 4. Schedule: minute of day mod 30 picks the feeds (i and i+30); 40 sources → minutes 10-29 read one.
const asked = [];
const fakeFetch = async url => { asked.push(url); return []; };
await readsTick(db, {}, new Date("2026-12-19T00:00:00Z"), { fetch: fakeFetch, sweep: [] });
await readsTick(db, {}, new Date("2026-12-19T00:21:00Z"), { fetch: fakeFetch, sweep: [] });
await readsTick(db, {}, new Date("2026-12-19T00:25:00Z"), { fetch: fakeFetch, sweep: [] });
await readsTick(db, {}, new Date("2026-12-19T00:30:00Z"), { fetch: fakeFetch, sweep: [] });
ok(asked.join(" ") === [0, 30, 21, 25, 0, 30].map(i => READ_FEEDS[i].url).join(" "), "slots: " + asked.join(" "));
const failing = await readsTick(db, {}, new Date("2026-12-19T00:01:00Z"), { fetch: async () => { throw new Error("answered 403"); } });
ok(failing.error === "answered 403", "a failing feed is logged, never thrown");
ok(String((await readsStatus(db))[`reads_feed_${READ_FEEDS[1].site}`]).includes("FAIL answered 403"), "status shows the failing feed");
ok(READ_FEEDS.length === 51 && new Set(READ_FEEDS.map(f => f.site)).size === 45, "51 feeds/pages from 45 named sources (7 FT section feeds share one name)");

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
{ // ET's sector sites: no paragraphs, the story only in the page's data; a page for subscribers is left alone
  const story = "<div>Battery storage bids came in below cost in most projects, the study found.</div> ".repeat(50);
  const et = (extra = "") => `${extra}<div>Menu</div><script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps: { data: { body: story } } } })}</script>`;
  const a = articleCheck(200, et());
  ok(a.pay === "free" && a.text.startsWith("Battery storage") && a.words > 300, "ET sector page: story read from the page's data");
  ok(articleCheck(200, et('<script>{"isAccessibleForFree":false}</script>')).text === "" && articleCheck(200, et("<div>Subscribe to read the full story</div>")).text === "", "a locked page's data is never read");
}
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
// Search (21 Dec): every shown pick of every day, by title / source / note / topic / key points; hidden ones never.
await db2.run("UPDATE reads SET bul = '[\"Hyperscalers need 50,000 electricians\"]' WHERE title LIKE 'Is the US%'");
const sq = async q => readsAnswer(db2, new URLSearchParams("q=" + encodeURIComponent(q)), {});
ok((await sq("datacenters")).items.length === 1 && (await sq("datacenters")).items[0].day === "2026-12-19", "search by title, answer has the day");
ok((await sq("ELECTRICIANS")).items.length === 1 && (await sq("electricians")).items[0].b.length === 1, "search inside key points, any capitals");
ok((await sq("test")).total === 3, "search by source name finds all 3 shown");
ok((await sq("you learn")).total === 3 && (await sq("ai")).total === 3, "search the note and topic");
ok((await sq("routine")).total === 0, "a piece below the cut-off is never found");
// Owner's marks (21 Dec): hide / 1-3 stars / back to the AI; the mark wins over the score and teaches Opus.
{
  const M = await import("../worker/mustread.js");
  const idOf = async p => (await db2.all("SELECT id FROM reads WHERE title LIKE ?", p + "%"))[0].id;
  const top = await idOf("Is the US"), low = await idOf("Some routine"), mid = await idOf("The AI Productivity");
  ok((await M.markRead(db2, { id: "nope", own: 1 })).error && (await M.markRead(db2, { id: top, own: 5 })).error && (await M.markRead(db2, { id: "0123456789abcdef", own: 1 })).error, "bad id / bad mark / unknown piece refused");
  ok((await M.markRead(db2, { id: top, own: 0, r: "Plain news / recap" }, new Date("2026-12-19T13:00:00Z"))).ok, "hide a 3-star pick");
  await M.markRead(db2, { id: low, own: 3 }, new Date("2026-12-19T13:01:00Z"));
  await M.markRead(db2, { id: mid, own: 2 }, new Date("2026-12-19T13:02:00Z"));
  const m = await readsAnswer(db2, new URLSearchParams("d=2026-12-19"), {});
  ok(!m.items.some(i => i.id === top), "hidden pick gone from the page");
  ok(m.items[0].id === low && m.items[0].stars === 3 && m.items[0].o === 3, "a piece below the bar promoted to 3 stars leads the day: " + JSON.stringify(m.items.map(i => [i.stars, i.score])));
  ok(m.items.find(i => i.id === mid).stars === 2 && !m.items.find(i => i.title.startsWith("Why are foreign")).o, "promoted 1→2; unmarked has no o");
  ok(m.days[0].join() === "2026-12-19,3,1", "days list counts by the marks: " + m.days[0]);
  ok((await sq("datacenters")).total === 0 && (await sq("routine")).total === 1, "search follows the marks");
  const ex = M.examplesText(await M.teachRows(db2));
  ok(/^The site owner's own marks/.test(ex) && ex.indexOf("2 STARS: Test · The AI Productivity") < ex.indexOf("HIDDEN (Plain news / recap): Test · Is the US"), "examples newest first, hide reason kept:\n" + ex);
  const pr = M.scoreParams({ site: "S", title: "T" }, [], "m", ex);
  ok(pr.system.length === 2 && pr.system[1].text === ex && pr.system[1].cache_control && !pr.system[0].cache_control, "examples ride in the cached system part");
  ok(M.scoreParams({ site: "S", title: "T" }).system.length === 1, "no marks = old single block");
  await M.markRead(db2, { id: top, own: null });
  ok((await readsAnswer(db2, new URLSearchParams("d=2026-12-19"), {})).items.some(i => i.id === top && i.stars === 3 && i.o === undefined), "Back to AI restores the score's stars");
  ok(!(await M.teachRows(db2)).some(r => r.title.startsWith("Is the US")), "an undone mark is no longer an example");
  // Next-day rule (owner, 21 Dec): a mark counts as an example only from the next IST midnight.
  await M.markRead(db2, { id: top, own: 3 }, new Date("2026-12-21T17:00:00Z")); // 22:30 IST on the 21st
  ok(!(await M.teachRows(db2, 120, new Date("2026-12-21T18:00:00Z"))).some(r => r.title.startsWith("Is the US")), "a mark made today is not used today (23:30 IST)");
  ok((await M.teachRows(db2, 120, new Date("2026-12-21T18:31:00Z"))).some(r => r.title.startsWith("Is the US")), "it is used from 00:00 IST the next day");
  ok(M.dayStartIst(new Date("2026-12-21T18:31:00Z")) === "2026-12-21T18:30:00.000Z", "IST midnight in UTC");
  // Nightly taste guide (owner, 21 Dec: "learn patterns" instead of hundreds of raw lines).
  let asked = 0, prompt = "";
  const writer = { messages: { create: async p => { asked++; prompt = p.messages[0].content; return { stop_reason: "end_turn", content: [{ type: "text", text: "1. Hide\n- plain news recaps\n" + "pattern ".repeat(60) }] }; } } };
  ok((await M.writeTaste(db2, writer, { t: new Date("2030-01-01T00:00:00Z") })).ok, "guide written after midnight");
  ok(asked === 1 && /HIDDEN|1 star|stars/.test(prompt) && /\| AI /.test(prompt), "writer sees the owner's marks with the AI's score");
  ok(!(await M.writeTaste(db2, writer, { t: new Date("2030-01-01T00:05:00Z") })).ok && asked === 1, "only one guide a day");
  const tt = await M.teachText(db2, new Date("2030-01-01T01:00:00Z"));
  ok(tt.includes("THE SITE OWNER'S TASTE") && tt.includes("plain news recaps"), "scoring gets the guide");
  ok((await M.teachRows(db2, M.TEACH_RECENT, new Date("2026-12-23T00:00:00Z"))).length <= M.TEACH_RECENT, "only the newest few raw marks go along");
  ok(!(await M.writeTaste(db2, writer, { t: new Date("2030-01-02T00:00:00Z") })).ok && asked === 1, "no new flags the day before = yesterday's guide stays, no AI call");
  ok((await M.tasteAnswer(db2)).guide?.day === "2030-01-01", "Console answer has the guide");
  await M.markRead(db2, { id: top, own: null });
  ok(skipTitle("आपका डेटा लीक हुआ तो कंपनी पर लगेगा जुर्माना") && !skipTitle("India’s ₹250 crore data fine — who gets paid?"), "non-English titles skipped, English with ₹ kept");
  ok(/at least ONE thing the day's headlines don't/.test(M.READS_SYSTEM_STRICT) && !/at least ONE thing/.test(READS_SYSTEM), "stricter rule kept aside, not live");
  // No per-site rule (owner, 21 Dec: flags teach instead); an owner's Hide still wins.
  await db2.batch([["INSERT INTO reads (id, site, title, link, seen, day, score, state) VALUES ('e000000000000001', 'Economic Times', 'ET one star piece', 'https://et.example/1', '2026-12-19T12:00:00Z', '2026-12-19', 6.6, 'done')", []],
    ["INSERT INTO reads (id, site, title, link, seen, day, score, state) VALUES ('e000000000000002', 'Economic Times', 'ET two star piece', 'https://et.example/2', '2026-12-19T12:00:00Z', '2026-12-19', 7.2, 'done')", []]]);
  let e = (await readsAnswer(db2, new URLSearchParams("d=2026-12-19"), {})).items;
  ok(e.find(i => i.id === "e000000000000001")?.stars === 1 && e.find(i => i.id === "e000000000000002")?.stars === 2, "ET: 1-star and 2-star pieces both shown (no site rule)");
  await M.markRead(db2, { id: "e000000000000001", own: 0, r: "Plain news" });
  e = (await readsAnswer(db2, new URLSearchParams("d=2026-12-19"), {})).items;
  ok(!e.some(i => i.id === "e000000000000001"), "owner's Hide removes it");
  const before = JSON.stringify(await db2.all("SELECT id, own FROM reads ORDER BY id"));
  await readsTick(db2, { READS_OFF: "" }, new Date("2026-12-21T12:00:00Z"), { fetch: async () => [], feeds: [], sweep: [] });
  ok(JSON.stringify(await db2.all("SELECT id, own FROM reads ORDER BY id")) === before && (await db2.all("SELECT v FROM meta WHERE k = 'reads_seed_21dec'"))[0]?.v === String(M.SEED_LEN), "seed of 21 Dec runs once, touches only its own pieces");
}
ok((await sq("datacenters foreign")).total === 0, "every word must match");
ok((await sq("fw")).total === 0, "JSON field names are not searched");
ok((await sq("%")).total === 0 && (await sq("x")).q === "", "% is literal; 1-letter words ignored");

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
    ok(st.a === "skip" && st.b === "siftl", "a page's first read is a baseline; later links count (lenient Haiku check)");
  }
  ok(new Set(READ_FEEDS.filter(f => !f.sift).map(f => f.site)).size === READ_FEEDS.filter(f => !f.sift).length, "source names unique (except FT's section feeds)");
  ok(skipTitle("Index Outlook: Stuck inside a range") && skipTitle("F&O Strategy: Consider strangle on DLF") && !skipTitle("IPOs in 2026: Bonanza, but for whom?"), "routine market columns left out");

  readsSchemaReset();
  const raw = new DatabaseSync(":memory:"), db = nodeDb(raw);
  const t = new Date("2026-12-19T18:01:00Z"); // minute 1081 → slot 1: sources 1 and 31
  const asked = [];
  const feeds = READ_FEEDS.slice(0, 32);
  const log = await readsTick(db, {}, t, { feeds, sweep: [], fetch: async (url, f) => { asked.push(f.site); return []; } });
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
  const r = Object.fromEntries(raw.prepare("SELECT id, state, title, day, pay, published FROM reads").all().map(x => [x.id, x]));
  ok(r.o.state === "skip" && calls === 2, "too-old page piece dropped without the AI, and doesn't use a turn");
  ok(r.f.title === "The real title" && r.f.day === "2026-12-20" && r.f.published.startsWith("2026-12-18") && r.f.state === "done", "page piece takes the article's title + publish date, stays on the day found");
  ok(r.e.pay === "paid", "locked site marked paid when the page can't tell");

  const list = readSearchList('{"items":[{"title":"Why India needs rare earths","url":"https://swarajyamag.com/economy/rare","date":"2026-12-19"},{"title":"x","url":"https://evil.com/a"}]}', "swarajyamag.com");
  ok(list.length === 1 && list[0].published.startsWith("2026-12-19"), "search list: only the site's own links");
  let sent;
  const sc = { messages: { create: async b => { sent = b; return { content: [{ type: "server_tool_use" }, { type: "text", text: '{"items": []}' }] }; } } };
  ok((await searchSource(sc, { site: "Swarajya", domain: "swarajyamag.com" }, t)).length === 0 && sent.tools[0].allowed_domains[0] === "swarajyamag.com" && sent.tools[0].max_uses === 2, "search is limited to the site, 2 searches");
}


// 12. The chain (owner, 20 Dec): whole-site pages → off-feed only → Haiku sifts → Opus in a batch → Sonnet key points.
{
  const html = `<a href="/latest/economy/story/why-indias-capex-cycle-is-turning-508123-2026-12-20">Why India’s capex cycle is finally turning around</a>
    <a href="/latest/economy/story/why-indias-capex-cycle-is-turning-508123-2026-12-20">dup</a>
    <a href="https://www.businesstoday.in/sports/cricket/story/india-win-the-third-test-match-at-home-508999-2026-12-20">India win the third test match at home in style</a>
    <a href="/photos/gallery/top-ten-richest-indians-of-the-year-2026">Top ten richest Indians of the year 2026 in pictures</a>
    <a href="/markets/live-updates/sensex-nifty-today-live-20-dec">Sensex Nifty today live updates and more of it</a>
    <a href="https://other.com/a-b-c-d">An article on some other website entirely</a>
    <a href="/about">About us</a><a href="/latest/corporate/story/tata-wins-a-big-order-508124">Tata wins a big order</a>
    <a href="/latest/corporate/story/tata-steel-wins-a-big-order-from-railways-508125-2026-12-20">Tata Steel wins a big order from the railways today</a>`;
  const sw = parseSweep(html, "https://www.businesstoday.in/");
  ok(sw.length === 2 && sw[0].title.startsWith("Why India") && sw[1].link.endsWith("508125-2026-12-20"), "sweep: same-site story links only, no sport/photos/live, no short text: " + sw.map(x => x.title).join(" | "));
  ok(parseSweep(`<a href="https://economictimes.indiatimes.com/news/economy/policy/how-gst-cuts-changed-buying-habits/articleshow/12345678.cms"><h3>How GST cuts changed buying habits across India</h3></a>`, "https://economictimes.indiatimes.com/").length === 1, "sweep: ET-style address (story name not last) read");
  ok(SWEEP_SITES.length === 27 && allSources().length === new Set(allSources()).size, `27 whole sites + FT feeds, ${allSources().length} distinct sources`);

  readsSchemaReset(); feedCacheReset();
  const raw = new DatabaseSync(":memory:"), db = nodeDb(raw);
  raw.exec("CREATE TABLE items (id TEXT PRIMARY KEY, published TEXT NOT NULL, json TEXT NOT NULL, text TEXT NOT NULL)");
  const page = { site: "Business Today", url: "https://www.businesstoday.in/", sweep: true };
  const t1 = new Date("2026-12-20T06:00:00Z");
  let links = sw;
  const fetchIt = async () => links;
  await readsTick(db, {}, t1, { feeds: [], sweep: [page], fetch: fetchIt });
  ok(raw.prepare("SELECT COUNT(*) n FROM reads WHERE state = 'sift'").get().n === 2, "a whole-site page's first read goes to Haiku too (no baseline)");
  raw.exec("UPDATE reads SET state = 'skip', why = 'x'");
  raw.prepare("INSERT INTO items VALUES (?, ?, ?, '')").run("x", "2026-12-20T05:00:00.000Z", JSON.stringify({ link: "https://www.businesstoday.in/markets/story/rbi-policy-what-changes-for-you-508200-2026-12-20", title: "RBI policy: what changes for you" }));
  links = [...sw,
    { title: "RBI policy: what changes for borrowers and savers now", link: "https://www.businesstoday.in/markets/story/rbi-policy-what-changes-for-you-508200-2026-12-20", published: null, descr: "", words: 0, page: true },
    { title: "The quiet shift in India’s power demand and what it means", link: "https://www.businesstoday.in/latest/economy/story/the-quiet-shift-in-power-demand-508300-2026-12-20", published: null, descr: "", words: 0, page: true },
    { title: "Sensex ends 300 points higher as banks gain on Friday", link: "https://www.businesstoday.in/markets/story/sensex-ends-higher-banks-gain-508301-2026-12-20", published: null, descr: "", words: 0, page: true }];
  await readsTick(db, {}, new Date(t1.getTime() + 30 * 60e3), { feeds: [], sweep: [page], fetch: fetchIt });
  const st = Object.fromEntries(raw.prepare("SELECT link, state, why FROM reads").all().map(r => [r.link.split("-").slice(-4)[0], r.state + "/" + (r.why || "")]));
  ok(st["508200"] === "skip/feed", "an article the live feed already gave us is never rated: " + st["508200"]);
  ok(st["508300"] === "sift/" && st["508301"] === "sift/", "new off-feed links wait for Haiku");

  // FT's section feeds (owner: "good stories sit on FT's home page"): off-feed only, then Haiku like the pages.
  {
    const ft = READ_FEEDS.find(f => f.site === "Financial Times" && f.sift);
    raw.prepare("INSERT INTO items VALUES (?, ?, ?, '')").run("ft1", "2026-12-20T05:00:00.000Z", JSON.stringify({ link: "https://www.ft.com/content/aaa-111", title: "India cuts rates" }));
    await readsTick(db, {}, new Date("2026-12-20T07:00:00Z"), { feeds: [ft], sweep: [], fetch: async () => [
      { title: "India cuts rates", link: "https://www.ft.com/content/aaa-111", published: "2026-12-20T05:00:00Z", descr: "", words: 0 },
      { title: "The hidden cost of India's power subsidies", link: "https://www.ft.com/content/bbb-222", published: "2026-12-20T06:00:00Z", descr: "", words: 0 }] });
    const f = Object.fromEntries(raw.prepare("SELECT link, state, why FROM reads WHERE site = 'Financial Times'").all().map(r => [r.link.slice(-3), r.state + "/" + (r.why || "")]));
    ok(ft && f["111"] === "skip/feed" && f["222"] === "sift/", "FT front-page feed: live-feed story dropped, the rest wait for Haiku: " + JSON.stringify(f));
    raw.exec("DELETE FROM reads WHERE site = 'Financial Times'");
  }
  // Haiku: waits for 15 titles or 10 minutes; keeps what it says, the rest are dropped.
  const sent = [];
  const haiku = { messages: { create: async b => { sent.push(b); return { content: [{ type: "text", text: '{"keep": [1]}' }] }; } } };
  ok(await siftPending(db, haiku, { t: new Date(t1.getTime() + 31 * 60e3) }) === 0 && !sent.length, "Haiku waits while only a few fresh titles wait");
  ok(await siftPending(db, haiku, { t: new Date(t1.getTime() + 45 * 60e3) }) === 2 && sent[0].model === "claude-haiku-5-5", "after 10 minutes the waiting titles go to Haiku");
  ok(sent[0].messages[0].content.includes("1. [Business Today] The quiet shift") && sent[0].system[0].text === SIFT_SYSTEM, "titles numbered with their site");
  const st2 = Object.fromEntries(raw.prepare("SELECT link, state, why FROM reads").all().map(r => [r.link.split("-").slice(-4)[0], r.state + "/" + (r.why || "")]));
  ok(st2["508300"] === "new/" && st2["508301"] === "skip/sift", "kept → waiting for Opus, the rest dropped");
  { // one-off: yesterday's "first" set-asides from whole-site pages get their Haiku turn (feed ones stay out)
    const now = new Date(t1.getTime() + 50 * 60e3).toISOString();
    raw.exec(`INSERT INTO reads (id, site, title, link, published, seen, day, state, why) VALUES
      ('q1','Business Today','A fresh analysis piece','https://www.businesstoday.in/x/story/a-fresh-analysis-piece-1','${now}','${now}','2026-12-20','skip','first'),
      ('q2','Business Today','RBI policy: what changes for you','https://www.businesstoday.in/markets/story/rbi-policy-what-changes-for-you-508200-2026-12-20','${now}','${now}','2026-12-20','skip','first')`);
    const lg = await readsTick(db, {}, new Date(t1.getTime() + 51 * 60e3), { feeds: [], fetch: async () => [] });
    const q = Object.fromEntries(raw.prepare("SELECT id, state, why FROM reads WHERE id IN ('q1','q2')").all().map(r => [r.id, r.state + "/" + (r.why || "")]));
    ok(lg.requeued === 2 && q.q1 === "sift/" && q.q2 === "skip/feed", "one-off: set-aside first reads re-checked: " + JSON.stringify(q));
    ok(!(await readsTick(db, {}, new Date(t1.getTime() + 52 * 60e3), { feeds: [], fetch: async () => [] })).requeued, "one-off runs once");
    raw.exec("DELETE FROM reads WHERE id IN ('q1','q2')");
  }
  { // analysis feeds: Haiku's lenient prompt, with the feed's description
    const now = new Date(t1.getTime() + 60 * 60e3).toISOString();
    raw.exec(`INSERT INTO reads (id, site, title, link, descr, published, seen, day, state) VALUES
      ('l1','ThePrint Opinion','Why India needs a new fiscal rule','https://theprint.in/opinion/x','A look at debt and deficits.','${now}','${now}','2026-12-20','siftl'),
      ('l2','ThePrint Opinion','Quiz of the week','https://theprint.in/opinion/y','','${now}','${now}','2026-12-20','siftl')`);
    const got = [];
    const h2 = { messages: { create: async b => { got.push(b); return { content: [{ type: "text", text: '{"keep": [1]}' }] }; } } };
    await siftPending(db, h2, { t: new Date(t1.getTime() + 75 * 60e3) });
    const l = Object.fromEntries(raw.prepare("SELECT id, state FROM reads WHERE id IN ('l1','l2')").all().map(r => [r.id, r.state]));
    ok(got.length === 1 && got[0].system[0].text === SIFT_LENIENT && got[0].messages[0].content.includes("A look at debt") && l.l1 === "new" && l.l2 === "skip",
      "analysis feeds: lenient Haiku check with the description: " + JSON.stringify(l));
    raw.exec("DELETE FROM reads WHERE id IN ('l1','l2')");
  }
  ok(readSift('{"keep":[1,3,9,"2"]}', 3).size === 3 && readSift("nope", 3) === null, "Haiku answer read (numbers within range)");
  ok(/little strict/.test(SIFT_SYSTEM) && /can't tell/.test(SIFT_SYSTEM), "Haiku: a bit strict, keeps when unsure");
  const capped = await siftPending(db, haiku, { t: new Date(t1.getTime() + 46 * 60e3), dayMax: 1 });
  ok(capped === 0 && (await readsStatus(db)).reads_sift_capped, "Haiku daily cap");

  // Opus in a batch: open the article, then every 10 minutes one batch; answers applied when it ends.
  await saveReads(db, "Finshots", [{ title: "How UPI quietly changed retail lending", link: "https://finshots.in/upi-lending", published: "2026-12-20T05:00:00Z", descr: "UPI and loans.", words: 900 }], t1);
  const t2 = new Date("2026-12-20T07:04:00Z");
  ok(await prepPending(db, { t: t2, check: async () => ({ pay: "free", text: "Opening.", words: 1150, title: "The quiet shift in India’s power demand", published: "2026-12-20T04:00:00Z" }) }) === 2, "articles opened → ready");
  let made = [], polls = 0, status = "in_progress";
  const answers = { "The quiet shift": 8.1, "How UPI": 5.2 };
  const opus = {
    messages: { create: async () => { throw new Error("no direct calls in batch mode"); } },
    batches: {
      create: async reqs => { made.push(reqs); return { id: "msgbatch_1", processing_status: "in_progress" }; },
      get: async () => { polls++; return { processing_status: status, results_url: "https://api.example/results" }; },
      results: async () => made[0].map(r => JSON.stringify({ custom_id: r.custom_id, result: { type: "succeeded", message: { stop_reason: "end_turn",
        content: [{ type: "text", text: JSON.stringify({ score: Object.entries(answers).find(([k]) => r.params.messages[0].content.includes("Title: " + k))[1], why: "Demand is shifting.", topic: "Power" }) }] } } })).join("\n"),
    },
  };
  ok(await submitScores(db, opus, { t: t2 }) === 2 && made[0].length === 2, "one batch with both ready pieces");
  const p0 = made[0][0].params;
  ok(p0.model === "claude-opus-5-5" && p0.system[0].cache_control?.type === "ephemeral" && made[0].every(r => /^s_[0-9a-f]{16}$/.test(r.custom_id)), "Opus, cached instructions, ids");
  ok(raw.prepare("SELECT COUNT(*) n FROM reads WHERE state = 'batch'").get().n === 2, "pieces marked as in the batch");
  ok((await pollBatches(db, opus, { t: t2 })).open === 1, "batch still running → kept open");
  status = "ended";
  const pr = await pollBatches(db, opus, { t: new Date(t2.getTime() + 20 * 60e3) });
  ok(pr.applied === 2 && pr.open === 0, "ended batch applied and closed");
  const ans = await readsAnswer(db, new URLSearchParams("d=2026-12-20"), {});
  ok(ans.items.length === 1 && ans.items[0].stars === 3 && ans.items[0].m === 5 && ans.items[0].title.startsWith("The quiet shift"), "the 8.1 piece shows with 3 stars, the 5.2 one is hidden");
  ok(ans.sources === allSources().length, "answer counts every source once");

  // A failed request goes back to waiting; the cap counts batch requests.
  await saveReads(db, "Finshots", [{ title: "Why gold loans are booming", link: "https://finshots.in/gold", published: "2026-12-20T06:00:00Z", descr: "", words: 0 }], t2);
  await prepPending(db, { t: t2, check: async () => ({ pay: "free", text: "", words: null }) });
  made = []; status = "ended";
  const failing = { ...opus, batches: { ...opus.batches, results: async () => made[0].map(r => JSON.stringify({ custom_id: r.custom_id, result: { type: "errored", error: { type: "overloaded_error" } } })).join("\n") } };
  await submitScores(db, failing, { t: t2 });
  await pollBatches(db, failing, { t: t2 });
  ok(raw.prepare("SELECT state, tries FROM reads WHERE title = 'Why gold loans are booming'").get().state === "ready", "an errored request goes back to waiting");
  ok(await submitScores(db, failing, { t: t2, dayMax: 3 }) === 0, "daily Opus cap counts the batch requests (3 used)");

  // Key points: every starred piece (owner: "bullet points for all"), Sonnet in a batch; paywalled = none.
  ok(await prepPoints(db, { t: t2, text: async () => "Real article text. ".repeat(80) }) === 1, "starred piece's whole text fetched");
  raw.exec("UPDATE reads SET state = 'done', score = 6.4, pay = 'paid' WHERE title = 'Why gold loans are booming'");
  await prepPoints(db, { t: t2, text: async () => "Short teaser." });
  ok(raw.prepare("SELECT bst FROM reads WHERE title = 'Why gold loans are booming'").get().bst === "none", "paywalled piece with almost no free preview: no key points");
  raw.exec("UPDATE reads SET bst = NULL, descr = 'Gold loan books grew 40% this year as banks chase secured lending.' WHERE title = 'Why gold loans are booming'");
  await prepPoints(db, { t: t2, text: async () => "Public opening paragraph of the piece. ".repeat(8) });
  const pv = raw.prepare("SELECT bst, full FROM reads WHERE title = 'Why gold loans are booming'").get();
  ok(pv.bst === "ready" && pv.full.startsWith("FREE PREVIEW") && pv.full.includes("Gold loan books grew") && pv.full.length < 3000, "paywalled piece: free preview (description + public opening) goes for 2-3 points");
  made = []; status = "ended";
  const sonnet = { messages: opus.messages, batches: {
    create: async reqs => { made.push(reqs); return { id: "msgbatch_2" }; },
    get: async () => ({ processing_status: "ended", results_url: "u" }),
    results: async () => made[0].map(r => JSON.stringify({ custom_id: r.custom_id, result: { type: "succeeded", message: { content: [{ type: "text", text: '{"points": ["Peak power demand rose 9% this year, led by cooling.", "Solar now covers most daytime growth.", "Evening peaks need storage."]}' }] } } })).join("\n") } };
  ok(await submitPoints(db, sonnet, { t: t2 }) === 2 && made[0][0].params.model === "claude-sonnet-5-5" && made[0].some(r => r.params.messages[0].content.includes("Article text:\nReal article text.")) && made[0].some(r => r.params.messages[0].content.includes("FREE PREVIEW")), "Sonnet batch: full text and the free preview");
  await pollBatches(db, sonnet, { t: t2 });
  const a2 = await readsAnswer(db, new URLSearchParams("d=2026-12-20"), {});
  const lead = a2.items.find(i => i.title.startsWith("The quiet shift"));
  const gold = a2.items.find(i => i.title.startsWith("Why gold"));
  ok(lead.b?.length === 3 && !lead.bp && gold.b?.length === 3 && gold.bp === 1, "key points in the answer; the paywalled one marked as from the free preview");
  ok(raw.prepare("SELECT full FROM reads WHERE title LIKE 'The quiet shift%'").get().full === null, "article text dropped once used");
  ok(readPoints('{"points": ["a", "A clear point with enough words."]}').length === 1 && readPoints("x") === null, "key points answer read");
  ok(/3 to 5 bullet points/.test(BULLETS_SYSTEM) && /only what the article says/.test(BULLETS_SYSTEM), "key points: 3-5, facts from the article only");
  ok(BULLETS_SYSTEM.includes((await import("../worker/ownwords.js")).OWN_WORDS) && /in your own words, never a phrase copied/.test(READS_SYSTEM), "key points and the one-line note: never the publisher's wording");
  const stt = await readsStatus(db);
  ok(stt.points.done === 1 && stt.points.prev === 1, "status counts key points: " + JSON.stringify(stt.points));
}

// 10b. The second look: a free piece whose opening does well is scored again on the whole article (owner, 27 Dec).
{
  readsSchemaReset();
  const raw = new DatabaseSync(":memory:"); raw.exec("CREATE TABLE meta (k TEXT PRIMARY KEY, v TEXT)");
  const db = { run: async (q, ...p) => { raw.prepare(q).run(...p); }, all: async (q, ...p) => raw.prepare(q).all(...p), batch: async l => { for (const [q, p] of l) raw.prepare(q).run(...p); } };
  await readsStatus(db);
  const at = m => new Date(Date.parse("2026-12-20T07:04:00Z") + m * 60e3), long = "Whole text of the article. ".repeat(900);
  let sent = [], say = {}, broken = false;
  const ai = { messages: { create: async () => { throw new Error("no direct calls"); } }, batches: {
    create: async reqs => { if (broken) throw new Error("down"); sent.push(reqs); return { id: "msgbatch_" + sent.length }; },
    get: async id => ({ processing_status: "ended", results_url: id }),
    results: async id => sent[+id.split("_")[1] - 1].map(r => { const s = say[r.custom_id]; return JSON.stringify({ custom_id: r.custom_id, result: s == null ? { type: "errored", error: {} } : { type: "succeeded", message: { content: [{ type: "text", text: JSON.stringify({ score: s, why: "Note " + r.custom_id[0], topic: "Power" }) }] } } }); }).join("\n") } };
  const add = (id, pay, first) => { raw.prepare("INSERT INTO reads (id, site, title, link, day, published, seen, state, pay, txt, ai, tries) VALUES (?, 'Finshots', ?, ?, '2026-12-20', '2026-12-20T05:00:00Z', '2026-12-20T05:00:00Z', 'ready', ?, 'Opening.', '{\"aw\":1150}', 0)").run(id, "Piece " + id, "https://finshots.in/" + id, pay); say["s_" + id] = first; };
  const row = id => { const r = raw.prepare("SELECT * FROM reads WHERE id = ?").get(id); return { ...r, ai: JSON.parse(r.ai) }; };
  const first = async m => { await submitScores(db, ai, { t: at(m) }); await pollBatches(db, ai, { t: at(m + 2), whole: true }); };
  const text = async () => long;
  add("up", "free", 6.8); add("down", "free", 6.2); add("hid", "free", 5.6); add("low", "free", WHOLE_FROM - 0.1); add("paid", "paid", 7.1); add("unsure", null, 6.4); add("fails", "free", 7.2);
  await first(0);
  ok(["up", "down", "hid", "fails"].every(i => row(i).state === "whole" && row(i).score == null) && ["low", "paid", "unsure"].every(i => row(i).state === "done"), "second look: only free pieces with 5.5+ on the opening wait for it");
  const page = async () => (await readsAnswer(db, new URLSearchParams("d=2026-12-20"), {})).items;
  ok((await page()).length === 2, "a piece waiting for its second look isn't on the page yet");
  let asked = null; await prepWhole(db, { t: at(3), text: async (l, n) => { asked = n; return long.slice(0, n); } });
  ok(asked === 20000 && row("up").state === "whole2" && row("up").txt.length === 20000, "whole text fetched, 20,000 characters at most");
  Object.assign(say, { w_up: 7.4, w_down: 5.4, w_hid: 6.3, w_fails: null });
  ok(await submitWhole(db, ai, { t: at(5) }) === 4 && sent[1].every(r => /^w_/.test(r.custom_id) && r.params.messages[0].content.includes("The whole article: Whole text") && !r.params.messages[0].content.includes("Opening of the article")), "one batch, with the whole article in place of the opening");
  await pollBatches(db, ai, { t: at(8), whole: true });
  ok(row("up").score === 7.4 && row("up").ai.w === "Note w" && row("up").ai.m === 5 && !row("up").ai.s1 && row("hid").score === 6.3 && row("down").score === 5.4 && !row("down").ai.w, "the whole article's score counts, up and down");
  ok(row("fails").state === "done" && row("fails").score === 7.2 && row("fails").ai.w === "Note s", "no answer the second time: the first score stands");
  ok(row("up").bst === "ready" && row("up").full.length === 12000 && row("down").bst === null && row("down").full === null && row("fails").bst === null, "key points use the text already fetched, only for starred pieces");
  ok((await page()).map(i => i.stars).join() === "2,2,2,1,1", "the page shows the final stars");
  add("short", "free", 6.6); add("late", "free", 6.7); await first(20);
  await prepWhole(db, { t: at(23), text: async l => l.endsWith("short") ? "Too little." : long });
  ok(row("short").state === "done" && row("short").score === 6.6, "nothing more to read: the first score stands");
  broken = true; await submitWhole(db, ai, { t: at(25) }); broken = false;
  ok(row("late").state === "whole2", "the AI can't be reached: tried again"); await prepWhole(db, { t: at(240), text });
  ok(row("late").state === "done" && row("late").score === 6.7, "still nothing after 3 hours: the first score stands");
  add("c1", "free", 6.6); add("c2", "free", 6.6); await first(250); await prepWhole(db, { t: at(253), text }); say.w_c1 = say.w_c2 = 7;
  ok(await submitWhole(db, ai, { t: at(255), dayMax: 5 }) === 1 && [row("c1"), row("c2")].filter(r => r.state === "done" && r.score === 6.6).length === 1, "the day's limit: beyond it the first score stands");
  await pollBatches(db, ai, { t: at(258), whole: true });
  add("off", "free", 6.6); await first(260); await prepWhole(db, { t: at(263), text, off: true });
  ok(row("off").state === "done" && row("off").score === 6.6, "switched off: waiting pieces get their first score");
  // The timer itself, minute by minute: from an opened article to its final stars.
  raw.prepare("INSERT INTO meta (k, v) VALUES ('reads_v', ?)").run(String(READS_V));
  add("tick", "free", 6.5); say.w_tick = 7.8; let mins = null;
  for (let m = 1440; m < 1470 && mins == null; m++) { await readsTick(db, {}, at(m), { client: ai, fetch: async () => { throw new Error("no network"); }, sweep: [], text, check: async () => ({ pay: null, text: "" }) }); if (row("tick").state === "done") mins = m - 1440; }
  ok(mins != null && mins <= 12 && row("tick").score === 7.8, `the minute timer does it all: ${mins} minutes from the first batch to the final stars`);
}

// 11. The page's Sources list names exactly the Worker's sources (docs/mustread.html GROUPS).
{
  const { readFileSync } = await import("node:fs");
  const { SEARCH_SOURCES } = await import("../worker/mustread.js");
  const html = readFileSync(new URL("../docs/mustread.html", import.meta.url), "utf8");
  const block = html.slice(html.indexOf("const GROUPS = ["), html.indexOf("const LOCKED"));
  const page = [...block.matchAll(/"([^"]*)"/g)].map(m => m[1]).filter(x => !/^(Opinion and columns|Explainers and data|Energy, mining, defence|Tech, science and ideas|Whole sites, read in full|Found by AI search|once a day|3 times a day|)$/.test(x));
  const worker = allSources();
  ok(page.length === worker.length && worker.every(w => page.includes(w)), "page Sources list = Worker sources: " + worker.filter(w => !page.includes(w)).concat(page.filter(p => !worker.includes(p))).join(", "));
}

// 12. A NEW source's first day keeps only that IST day's pieces; day 2 = the normal 3-day rule; old sources unchanged.
{
  const db = nodeDb(new DatabaseSync(":memory:")); readsSchemaReset();
  const d1 = new Date("2026-12-20T08:00:00Z"), d2 = new Date("2026-12-21T08:00:00Z");
  await saveReads(db, "Old Source", [{ title: "Existing source piece one", link: "https://o.example/a", published: "2026-12-19T05:00:00Z" }], new Date("2026-12-19T06:00:00Z"));
  const items = [
    { title: "Fresh today analysis piece", link: "https://n.example/today", published: "2026-12-20T02:00:00Z" },
    { title: "Yesterday analysis piece here", link: "https://n.example/yday", published: "2026-12-19T10:00:00Z" },
    { title: "Late night IST piece yesterday", link: "https://n.example/late", published: "2026-12-19T18:00:00Z" },
  ];
  await saveReads(db, "Brand New", items, d1);
  const st = Object.fromEntries((await db.all("SELECT link, state, why FROM reads WHERE site = 'Brand New'")).map(x => [x.link, x.state + "/" + (x.why || "")]));
  ok(st["https://n.example/today"] === "new/", "new source day 1: today's piece kept " + st["https://n.example/today"]);
  ok(st["https://n.example/yday"] === "skip/old" && st["https://n.example/late"] === "skip/old", "new source day 1: earlier days dropped " + JSON.stringify(st));
  ok(await siteStart(db, "Brand New", d1) === "2026-12-20", "start day recorded");
  await saveReads(db, "Old Source", [{ title: "Existing source piece two", link: "https://o.example/b", published: "2026-12-19T05:00:00Z" }], d1);
  ok((await db.all("SELECT state FROM reads WHERE link = 'https://o.example/b'"))[0].state === "new", "source read before: day-old piece still kept");
  await saveReads(db, "Brand New", [{ title: "Two days old piece on day two", link: "https://n.example/d2", published: "2026-12-19T09:00:00Z" }], d2);
  ok((await db.all("SELECT state FROM reads WHERE link = 'https://n.example/d2'"))[0].state === "new", "new source day 2: normal 3-day rule");
}
// 13. Google News lists, news sitemaps, and the fallback for a source that stops working (owner, 20 Dec).
{
  const M = await import("../worker/mustread.js");
  const gx = `<rss><channel>
<item><title>Why copper is the new oil for India's grid - Mining.com</title><link>https://news.google.com/rss/articles/CBMiAAA?oc=5</link><pubDate>Sun, 20 Dec 2026 06:00:00 GMT</pubDate><description>&lt;a href="x"&gt;link&lt;/a&gt;</description><source url="https://www.mining.com">Mining.com</source></item>
<item><title>Assistant Manager, Sales Account at Metso - Mining.com</title><link>https://news.google.com/rss/articles/CBMiBBB</link><pubDate>Sun, 20 Dec 2026 05:00:00 GMT</pubDate><source url="https://www.mining.com">Mining.com</source></item>
<item><title>tallest%20railway%20pier%20bridge - Swarajya</title><link>https://news.google.com/rss/articles/CBMiCCC</link><pubDate>Sun, 20 Dec 2026 05:00:00 GMT</pubDate><source url="https://swarajyamag.com">Swarajya</source></item>
<item><title>More From Real Estate - Page 26 - Firstpost</title><link>https://news.google.com/rss/articles/CBMiDDD</link><pubDate>Sun, 20 Dec 2026 05:00:00 GMT</pubDate><source url="https://www.firstpost.com">Firstpost</source></item>
</channel></rss>`;
  const g = M.parseGnews(gx);
  ok(g.length === 2 && g[1].title === "Assistant Manager, Sales Account at Metso" && g[0].title === "Why copper is the new oil for India's grid" && g[0].descr === "" && M.isGnews(g[0].link), "Google News: site name cut, tag pages and 'Page 26' listings dropped (job ads left to Haiku) " + JSON.stringify(g.map(x => x.title)));
  ok(M.gnewsUrl("site:mining.com") === "https://news.google.com/rss/search?q=site%3Amining.com+when%3A2d&hl=en-IN&gl=IN&ceid=IN:en", "Google News address");
  const sm = M.parseNewsSitemap(`<urlset><url><loc>https://swarajyamag.com/economy/why-gst-cut-matters</loc><news:news><news:publication_date>2026-12-20T17:07:44.348+05:30</news:publication_date><news:title>Why The GST Cut Matters More Than It Looks</news:title><news:keywords>Economy, Analysis</news:keywords></news:news></url>
<url><loc>https://swarajyamag.com/politics/all-party-meet</loc><news:news><news:publication_date>2026-12-20T16:47:50+05:30</news:publication_date><news:title>Centre Holds All-Party Meet Ahead Of Winter Session</news:title><news:keywords>Politics, News Brief</news:keywords></news:news></url></urlset>`);
  ok(sm.length === 2 && sm[0].published === "2026-12-20T11:37:44.348Z" && !sm[0].why && sm[1].why === "brief", "news sitemap: title, time; the site's 'News Brief' = plain news, left out");
  const sw = M.READ_FEEDS.find(f => f.site === "Swarajya");
  ok(sw && sw.sitemap && !M.SEARCH_SOURCES.some(x => x.site === "Swarajya"), "Swarajya read from its news sitemap");
  const de = M.READ_FEEDS.find(f => f.site === "Down To Earth");
  ok(de && de.sitemap && de.sift && de.url.endsWith("/news_sitemap.xml"), "Down To Earth read from its news sitemap, through the title check");
  ok(M.skipTitle("Daily weather tracker: Fresh snowfall forecast in Himalayas") && M.skipTitle("Simply Put: Sky's the limit") && !M.skipTitle("Four in five Indian battery storage projects assessed face financial risks: IEEFA"), "Down To Earth's weather log and cartoons skipped, its analysis kept");
  const io = M.READ_FEEDS.find(f => f.site === "Industry Outlook");
  ok(io && io.sift === true && !io.sitemap, "Industry Outlook read from its RSS, through the strict title check");
  const iox = M.parseReads(`<rss><channel><item>
        <title>
            India&#039;s Coal Stocks Recover as Supply to Power Plants Reaches 512 Rakes per day        </title>
        <link>
            http://www.theindustryoutlook.com/machinery-and-equipment/news/india-s-coal-stocks-nwid-18904.html        </link>
        <pubDate>
             Thu, 24 Dec 2026 10:31:56 +0530        </pubDate></item></channel></rss>`)[0];
  ok(iox && iox.title.startsWith("India's Coal Stocks") && /^https?:\/\/www\.theindustryoutlook\.com\/\S+-nwid-18904\.html$/.test(iox.link) && iox.published === "2026-12-24T05:01:56.000Z", "Industry Outlook's spaced-out RSS read: title, link, time " + JSON.stringify(iox));
  ok(M.skipTitle("5 Best Places to Buy Bolts Online: Wholesale and Bulk Bolt Suppliers"), "its shopping lists are skipped");

  // A Google News source: stored with Google's link, never opened, no key points; same title twice = once.
  const db = nodeDb(new DatabaseSync(":memory:")); readsSchemaReset(); feedCacheReset();
  const t0 = new Date("2026-12-20T08:00:00Z");
  const gf = { site: "Mining.com", url: M.gnewsUrl("site:mining.com"), gnews: true, sift: true };
  await readsTick(db, {}, t0, { fetch: async url => url === gf.url ? g : [], sweep: [], feeds: [gf] });
  await readsTick(db, {}, new Date("2026-12-20T09:00:00Z"), { fetch: async url => url === gf.url ? g.map(x => ({ ...x, link: x.link + "&again" })) : [], sweep: [], feeds: [gf] });
  const rows = await db.all("SELECT state, link FROM reads WHERE site = 'Mining.com'");
  ok(rows.length === 2 && rows[0].state === "sift", "Google News piece waits for Haiku's title check; same title again not added " + JSON.stringify(rows));
  await db.batch([["UPDATE reads SET state = 'new'", []]]);
  let opened = 0;
  await prepPending(db, { t: t0, check: async () => { opened++; return { pay: "free", text: "x".repeat(900), words: 900 }; } });
  ok(opened === 0 && (await db.all("SELECT state FROM reads")).every(r => r.state === "ready"), "Google News link is never opened (site blocks us): scored from the title");
  await db.batch([["UPDATE reads SET state = 'done', score = 7", []]]);
  let fetched = 0;
  await prepPoints(db, { t: t0, text: async () => { fetched++; return "y".repeat(2000); } });
  ok(fetched === 0 && (await db.all("SELECT bst FROM reads")).every(r => r.bst === "none"), "no key points from a Google News link");

  // A page that fails: nothing for an hour, then its Google News list (section kept), at most every 30 min; works again = stops.
  const db2 = nodeDb(new DatabaseSync(":memory:")); readsSchemaReset(); feedCacheReset();
  const page = { site: "NDTV Profit", url: "https://www.ndtvprofit.com/business", sweep: true };
  const asked = [];
  const fail = async (url, f) => { asked.push(url); if (f && f.gnews) return [{ ...g[0], title: "Why NDTV analysis piece matters a lot" }]; throw new Error("answered 403"); };
  for (const min of [0, 30, 60, 75, 90]) await readsTick(db2, { READS_FALLBACK: "google" }, new Date(Date.UTC(2026, 11, 20, 8, 0) + min * 60e3), { fetch: fail, sweep: [page], feeds: [] });
  const gn = asked.filter(u => M.isGnews(u));
  ok(gn.length === 2 && gn[0].includes("site%3Andtvprofit.com%2Fbusiness"), "failing page: Google News after an hour, then every 30 min " + JSON.stringify(gn));
  ok((await db2.all("SELECT site, state FROM reads"))[0]?.site === "NDTV Profit", "fallback pieces filed under the failing source");
  const okNow = async (url, f) => f && f.gnews ? [] : [{ title: "x", link: "https://www.ndtvprofit.com/a", published: null, descr: "", words: 0 }];
  await readsTick(db2, {}, new Date(Date.UTC(2026, 11, 20, 10, 0)), { fetch: okNow, sweep: [page], feeds: [] });
  ok(!(await readsStatus(db2))["reads_fail_https://www.ndtvprofit.com/business"], "source answering again: fallback stops");
  // Business Standard (owner, 2 Jan): refused for a day = asked once a week, no AI search for it; other sites unchanged; answers again = normal.
  {
    const dbW = nodeDb(new DatabaseSync(":memory:")); readsSchemaReset(); feedCacheReset();
    const bs = { site: "Business Standard", url: "https://www.business-standard.com/", sweep: true }, op = { site: "Business Standard Opinion", url: "https://www.business-standard.com/rss/opinion-105.rss" };
    let no = true; const n = {}, f1 = async url => { n[url] = (n[url] || 0) + 1; if (no) throw new Error("answered 403"); return [{ title: "x", link: "https://www.business-standard.com/a", published: null, descr: "", words: 0 }]; };
    const at = d => new Date(Date.UTC(2027, 0, 2, 8, 0) + d * 864e5);
    const two = async d => { for (let i = 0; i < 30; i++) await readsTick(dbW, {}, new Date(at(d).getTime() + i * 60e3), { fetch: f1, sweep: [bs, page], feeds: [op] }); };
    await two(0); await two(0.5); ok((await M.searchFallbacks(dbW, [bs, page], at(0.6))).length === 2, "first day: AI search looks for both");
    await two(1.1); const a1 = [n[bs.url], n[op.url], n[page.url]].join(); for (const d of [2, 4, 7.4]) await two(d);
    ok(a1 === "2,2,3" && n[bs.url] === 2 && n[op.url] === 2 && n[page.url] === 6, "after a day of refusals: not asked for a week, other sites are " + JSON.stringify(n));
    ok((await M.searchFallbacks(dbW, [bs, page], at(7.4))).map(x => x.domain).join() === "ndtvprofit.com", "and no AI search for it");
    no = false; await two(8.2); await two(8.3); ok(n[bs.url] === 4 && n[op.url] === 4, "asked after the week, answers: normal pace again " + JSON.stringify(n));
  }
  // Google News also empty → the daily AI web search picks it up (≤5 a day, one per site).
  const db3 = nodeDb(new DatabaseSync(":memory:")); readsSchemaReset();
  const empty = async (url, f) => { if (f && f.gnews) return []; throw new Error("answered 403"); };
  for (const min of [0, 61]) await readsTick(db3, { READS_FALLBACK: "google" }, new Date(Date.UTC(2026, 11, 20, 8, 0) + min * 60e3), { fetch: empty, sweep: [page], feeds: [] });
  const fb = await M.searchFallbacks(db3, [page, { ...page, url: "https://www.ndtvprofit.com/" , sweep: true }], new Date(Date.UTC(2026, 11, 20, 13, 7)));
  ok(fb.length === 1 && fb[0].domain === "ndtvprofit.com" && fb[0].fb, "Google News empty too → one AI web search for the site " + JSON.stringify(fb));
  ok((await M.searchFallbacks(db2, [page], new Date(Date.UTC(2026, 11, 20, 13, 7)))).length === 0, "working source: no AI search");
  // Default ("none", until the owner picks a news list): no news-list read at all, straight to the daily AI search.
  const db4 = nodeDb(new DatabaseSync(":memory:")); readsSchemaReset();
  const asked4 = [];
  for (const min of [0, 61, 95]) await readsTick(db4, {}, new Date(Date.UTC(2026, 11, 20, 8, 0) + min * 60e3), { fetch: async u => { asked4.push(u); throw new Error("answered 403"); }, sweep: [page], feeds: [] });
  ok(asked4.every(u => !/google|bing/.test(u)) && (await M.searchFallbacks(db4, [page], new Date(Date.UTC(2026, 11, 20, 13, 7)))).length === 1, "default: no news list, the AI search covers the failing site");
  // Bing News: the real article address is taken from its click link.
  const b = M.parseBing(`<rss><channel><item><title>Congress to strongly oppose Banking reform bill seeking to raise FDI limit</title><link>http://www.bing.com/news/apiclick.aspx?ref=FexRss&amp;aid=&amp;url=https%3a%2f%2fwww.moneycontrol.com%2fbanking%2fcongress-oppose-14107847.html&amp;c=1&amp;mkt=en-us</link><description>Jairam Ramesh said the provisions were dangerous.</description><pubDate>Sun, 20 Dec 2026 01:55:00 GMT</pubDate></item></channel></rss>`);
  ok(b.length === 1 && b[0].link === "https://www.moneycontrol.com/banking/congress-oppose-14107847.html" && b[0].descr.startsWith("Jairam"), "Bing News: real link + description " + JSON.stringify(b));
}

{ // learning starts on TEACH_FROM (owner, 21 Dec evening): nothing taught before that IST day
  const m = await import("../worker/mustread.js");
  ok(m.TEACH_FROM === "2027-01-04", "learning from flags starts Mon 4 Jan IST");
}
console.log(`${n - fails}/${n} must-read checks passed`);
if (fails) process.exit(1);

