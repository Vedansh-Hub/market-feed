// Which headlines the live feed folds under one story ("+N sources"): the page's own regroup(), on made-up headlines.
//   node test/check-regroup.mjs
import { readFile } from "node:fs/promises";
const html = await readFile("docs/index.html", "utf8");
const cut = (from, to) => { const i = html.indexOf(from), j = html.indexOf(to, i); if (i < 0 || j < 0) throw new Error("not found in index.html: " + from); return html.slice(i, j); };
const rules = cut("  const STOP = new Set((", "  const expanded = new Set();");
let bad = 0; const ok = (c, m) => { console.log((c ? "OK   " : "WRONG ") + m); if (!c) bad++; };
const T0 = Date.parse("2026-12-24T05:00:00Z"), MIN = 60e3;
// [id, site, minute it reached us, headline, more fields]
const fold = list => {
  const byId = new Map(), { keyWords, DEAL_WORDS, regroup } = new Function("byId", rules + "; return { keyWords, DEAL_WORDS, regroup };")(byId);
  for (const [id, site, m, title, more = {}] of list) { const date = new Date(T0 + m * MIN);
    byId.set(id, { id, site, title, date, published: date.toISOString(), words: keyWords(title), deal: DEAL_WORDS.test(title), ownTags: [], ...more }); }
  regroup(); return byId;
};
const under = (m, id) => m.get(id).group.id, SAME = "Sebi bans Alpha Textiles promoters for two years";
let m = fold([["b", "Mint", 10, SAME + " in fraud case"], ["a", "ET", 0, SAME]]);
ok(under(m, "b") === "a" && m.get("a").dups.length === 1, "same words, another site: folds under the one that reached us first");
ok(under(fold([["a", "ET", 0, SAME], ["b", "ET", 5, SAME + " again"]]), "b") === "b", "the same site twice stays two headlines");
ok(under(fold([["a", "ET", 0, SAME], ["b", "Mint", 7 * 60, SAME]]), "b") === "b", "more than 6 hours apart = not the same story by words alone");
ok(under(fold([["a", "ET", 0, SAME], ["b", "Mint", 7 * 60, SAME, { published: new Date(T0 + 30 * MIN).toISOString() }]]), "b") === "a", "a copy that came late is compared from its publish time");
ok(under(fold([["a", "ET", 0, "Tata Steel to raise prices from January"], ["b", "Mint", 5, "Tata Steel opens new plant in Odisha today"]]), "b") === "b", "two stories about one company stay apart");
m = fold([["a", "ET", 0, "Rupee hits record low"], ["b", "Mint", 20 * 60, "Currency slides to weakest ever level", { g: "a" }], ["c", "BS", 21 * 60, "INR tumbles", { g: "b" }]]);
ok(under(m, "b") === "a" && under(m, "c") === "a" && m.get("a").dups.length === 2, "the AI's link folds other words, hours later, also through another copy");
ok(under(fold([["b", "Mint", 5, "Currency slides", { g: "gone" }]]), "b") === "b", "a link to a headline that isn't on the page: shown by itself");
m = fold([["a", "ET", 1, "Rupee hits low", { g: "b" }], ["b", "Mint", 0, "Currency slides", { g: "a" }]]);
ok([...m.values()].filter(x => x.group === x).length === 1, "two headlines linked to each other: one story, not zero");
ok(under(fold([["a", "ET", 0, "Zenith Foods to buy 63.7% stake in Go Zero at Rs 600 crore valuation"], ["b", "Mint", 5, "Zenith Foods to acquire ice cream brand Go Zero for Rs 430 crore"]]), "b") === "a", "company deal told in other words");
ok(under(fold([["a", "ET", 0, "India UK trade deal talks resume in London on Monday"], ["b", "Mint", 5, "India US trade deal talks stall in Washington over dairy"]]), "b") === "b", "two trade deals stay apart");
ok(under(fold([["a", "SEBI", 0, SAME, { dateOnly: true }], ["b", "Mint", 1, SAME]]), "b") === "b", "a headline with only a date is never folded by words");
const s = { s: "Two promoters are banned.", sv: 3 };
m = fold([["a", "ET", 0, SAME, { ownTags: ["SEBI"] }], ["b", "Mint", 5, SAME, { ownHot: true, ownTags: ["FRAUD", "SEBI"], ai: s }]]);
ok(m.get("a").hot && m.get("a").tags.join() === "SEBI,FRAUD" && m.get("a").aiSum === s, "the story takes the copy's Important mark, tags and Highlights");
m = fold(Array.from({ length: 1500 }, (_, i) => ["h" + i, "S" + i % 9, i, `Company${i >> 1} posts record quarterly profit${i >> 1} margin${i >> 1}`]));
const firsts = [...m.values()].filter(x => x.group === x), copies = firsts.reduce((n, x) => n + x.dups.length, 0);
ok(firsts.length + copies === 1500 && firsts.length === 750, "1,500 headlines: every one is in exactly one story");
console.log(bad ? `\n${bad} FAILED` : "\nAll same-story checks passed"); process.exit(bad ? 1 : 0);
