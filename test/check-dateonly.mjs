// Date-only headlines (SEBI: a day, no time) from a past day that are older than every
// timed headline on the feed are left out, so they don't sit stuck at the bottom with "—"
// (owner's screenshot, 18 Dec). Today's are always kept. And the Worker gives a SEBI item
// the time Market Flash first saw it (timeFromSeen), so new ones land on top with a time.
//   node test/check-dateonly.mjs
import { readFile } from "node:fs/promises";
const html = await readFile("docs/index.html", "utf8");
const i = html.indexOf("  function outsideFeed("), j = html.indexOf("  // Add headlines we haven't seen before");
const { outsideFeed } = new Function(html.slice(i, j) + "; return { outsideFeed };")();
let bad = 0;
const check = (ok, what) => { if (!ok) { bad++; console.log("WRONG | " + what); } else console.log("ok    | " + what); };
const ist = (d, h = 0, m = 0) => Date.UTC(2026, 11, d, h, m) - 330 * 60e3;   // IST time → ms
const sebi = d => ({ dateOnly: true, published: new Date(ist(d)).toISOString() }); // SEBI: midnight IST
const now = ist(18, 15, 45);                                                   // 18 Dec, 3:45 PM IST

// The screenshot: feed reaches back to 17 Dec 2 AM; SEBI's 17 Dec items (midnight) are older.
check(outsideFeed(sebi(17), ist(17, 2), now), "yesterday's SEBI item older than the whole feed is left out");
check(!outsideFeed(sebi(17), ist(16, 20), now), "yesterday's SEBI item inside the feed's span is kept (in its place)");
check(!outsideFeed(sebi(18), ist(18, 6), now), "today's SEBI item is kept even if the feed starts after midnight");
check(!outsideFeed(sebi(18), ist(17, 2), now), "today's SEBI item is kept");
check(!outsideFeed({ published: new Date(ist(16)).toISOString() }, ist(17, 2), now), "a timed headline is never left out by this rule");
check(!outsideFeed(sebi(17), -Infinity, now), "nothing timed on the feed yet: kept");
// Just after midnight IST the day before counts as a past day.
check(outsideFeed(sebi(17), ist(17, 9), ist(18, 0, 5)), "at 12:05 AM, yesterday's item older than the feed is left out");
check(!outsideFeed(sebi(18), ist(18, 9), ist(18, 23, 55)), "at 11:55 PM, today's item is still kept");

// Worker: a SEBI item seen arriving gets that moment as its time (owner, 18 Dec).
const { timeFromSeen, parseFeed } = await import("../worker/worker.js");
const rss = `<rss><channel><item><title>Appeal No. 7189 of 2026 filed by Ajay Singh</title><link>https://www.sebi.gov.in/a</link><pubDate>17 Dec, 2026 +0530</pubDate></item></channel></rss>`;
let it = parseFeed(rss, { site: "SEBI", section: "Regulators" })[0];
check(it.dateOnly && it.published === new Date(ist(17)).toISOString(), "worker: SEBI's date-only item is read as midnight IST, date-only");
it.seen = new Date(ist(17, 14, 32)).toISOString();
check(timeFromSeen(it) && it.published === it.seen && !it.dateOnly && it.seenTime, "worker: seen arriving at 2:32 PM → its time is 2:32 PM, no longer date-only");
check(!timeFromSeen(it), "worker: applied only once");
it = parseFeed(rss, { site: "SEBI", section: "Regulators" })[0]; it.seen = null;
check(!timeFromSeen(it) && it.dateOnly, "worker: never seen arriving (seen null): stays date-only");
it = parseFeed(rss, { site: "SEBI", section: "Regulators" })[0]; it.seen = new Date(ist(18, 1)).toISOString();
check(timeFromSeen(it) && it.published === it.seen, "worker: posted just after midnight with yesterday's date: time = when seen");
it = parseFeed(rss, { site: "SEBI", section: "Regulators" })[0]; it.seen = new Date(ist(20, 10)).toISOString();
check(!timeFromSeen(it) && it.dateOnly, "worker: an old item first seen days later stays date-only (not shown as new)");
it = { published: new Date(ist(17, 9)).toISOString(), seen: new Date(ist(17, 9, 5)).toISOString() };
check(!timeFromSeen(it) && it.published === new Date(ist(17, 9)).toISOString(), "worker: a timed headline is left alone");

console.log(bad ? `\n${bad} wrong` : "\nAll date-only checks pass");
process.exit(bad ? 1 : 0);
