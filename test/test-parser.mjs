// Checks the shared RSS reader in worker/worker.js on hand-written cases.
//   node test/test-parser.mjs
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { parseFeed, parseDate, mergeInto } from "../worker/worker.js";

const feed = { site: "Test", section: "Markets" };
let n = 0;
const check = (name, fn) => { fn(); n++; console.log("ok -", name); };

const a = parseFeed(await readFile("test/sample-rss.xml", "utf8"), feed);
check("reads items, skips one without a link", () => assert.equal(a.length, 2));
check("CDATA title and & sign", () => assert.equal(a[0].title, "Test headline one & more"));
check("HTML removed from summary", () => assert.equal(a[0].summary, "First test summary."));
check("escaped HTML stays as text", () => assert.equal(a[1].summary, "Second test summary with alert(1) inside."));
check("guid used as id", () => assert.equal(a[0].id, "test-1"));
check("link used as id when no guid", () => assert.equal(a[1].id, "https://example.com/news/two"));
check("no picture links sent (pages never show them; review 2.5)", () => { assert.equal(a[0].image, undefined); assert.equal(a[1].image, undefined); });
check("standard date with +0530", () => assert.equal(a[0].published, "2026-12-15T04:00:00.000Z"));
check("site and section", () => { assert.equal(a[0].site, "Test"); assert.deepEqual(a[0].sources, ["Markets"]); });

const rupee = parseFeed(`<rss><channel><item><title>Auction</title><link>https://rbi.example/1</link><description><![CDATA[<table><tr><td>Amount (&#8377; crore) &amp; yield &#x20B9;</td></tr></table>]]></description></item></channel></rss>`, feed);
check("numeric entities become ₹ (RBI)", () => assert.equal(rupee[0].summary, "Amount (₹ crore) & yield ₹"));

const sebi = parseDate("15 Dec, 2026 +0530");
check("SEBI date without time", () => { assert.equal(sebi.dateOnly, true); assert.equal(sebi.date.toISOString(), "2026-12-14T18:30:00.000Z"); });
const nse = parseDate("16-Dec-2026 01:41:01");
check("NSE date is Indian time", () => { assert.equal(nse.dateOnly, false); assert.equal(nse.date.toISOString(), "2026-12-15T20:11:01.000Z"); });
check("bad date gives no date", () => assert.equal(parseDate("soon").date, null));
check("RBI date without a time zone is Indian time", () => assert.equal(parseDate("Wed, 16 Dec 2026 10:30:00").date.toISOString(), "2026-12-16T05:00:00.000Z"));
check("date with GMT stays GMT", () => assert.equal(parseDate("Tue, 15 Dec 2026 23:55:00 GMT").date.toISOString(), "2026-12-15T23:55:00.000Z"));
check("ISO date with +05:30 is read as given", () => assert.equal(parseDate("2026-12-16T10:30:00+05:30").date.toISOString(), "2026-12-16T05:00:00.000Z"));
check("ISO date without a zone is Indian time", () => assert.equal(parseDate("2026-12-16T10:30:00").date.toISOString(), "2026-12-16T05:00:00.000Z"));

const long = parseFeed(`<rss><channel><item><title>x</title><link>https://a.b/c</link><description>${"word ".repeat(100)}</description></item></channel></rss>`, feed)[0].summary;
check("long summary ends at a whole word", () => { assert.ok(long.endsWith("word…")); assert.ok(long.length <= 301); });

const many = parseFeed("<rss><channel>" + Array.from({ length: 10 }, (_, i) => `<item><title>t${i}</title><link>https://a.b/${i}</link></item>`).join("") + "</channel></rss>", feed, 4);
check("limit on items per feed", () => assert.equal(many.length, 4));

const byId = new Map();
mergeInto(byId, parseFeed(`<rss><channel><item><title>t</title><link>https://a.b/1</link></item></channel></rss>`, { site: "S", section: "Latest" }));
const added = mergeInto(byId, parseFeed(`<rss><channel><item><title>t</title><link>https://a.b/1</link></item></channel></rss>`, { site: "S", section: "Markets" }));
check("same story in two sections kept once", () => { assert.equal(added, 0); assert.deepEqual(byId.get("https://a.b/1").sources, ["Latest", "Markets"]); });

const fastItem = parseFeed(`<rss><channel><item><title>t</title><link>https://a.b/f</link></item></channel></rss>`, { site: "S", section: "Markets", fast: true })[0];
check("story from a breaking feed is marked", () => assert.equal(fastItem.fast, true));
check("story from a normal feed is not", () => assert.equal(a[0].fast, undefined));
const byId2 = new Map();
mergeInto(byId2, parseFeed(`<rss><channel><item><title>t</title><link>https://a.b/2</link></item></channel></rss>`, { site: "S", section: "Business" }));
mergeInto(byId2, parseFeed(`<rss><channel><item><title>t</title><link>https://a.b/2</link></item></channel></rss>`, { site: "S", section: "Markets", fast: true }));
check("also found in a breaking feed: marked", () => assert.equal(byId2.get("https://a.b/2").fast, true));

console.log(`\nAll ${n} checks passed`);
