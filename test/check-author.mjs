// Who wrote a story (worker/author.js): only real people, never a desk, an agency or the publisher; and the way of the name from
// the feed or the article page to the headline (`au`) and to an Insights pick. Real by-lines seen on 25 Dec 2026.
//   node test/check-author.mjs
import { DatabaseSync } from "node:sqlite";
import { cleanAuthor, pageAuthor } from "../worker/author.js";
import { parseFeed, Hub } from "../worker/worker.js";
import { parseReads, saveReads, prepPending, readsAnswer } from "../worker/mustread.js";
process.removeAllListeners("warning");
let bad = 0, n = 0;
const is = (got, want, what) => { n++; if (got !== want) { bad++; console.log(`FAIL ${what}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`); } };

// 1. People.
for (const [raw, site, want] of [
  ["Subrata Panda", "Business Standard", "Subrata Panda"], ["M. Soundariya Preetha", "The Hindu", "M. Soundariya Preetha"], ["By Dev Chandrasekhar", "The Core", "Dev Chandrasekhar"],
  ["harini ts", "ThePrint", "Harini TS"], ["ANJANA PV", "Financial Express", "Anjana PV"], ["andrew ng", "X", "Andrew Ng"], ["sumit roy", "Mint", "Sumit Roy"], ["John Ng", "X", "John Ng"],
  ["prashanth perumal", "CNBC-TV18", "Prashanth Perumal"], ["K. Ratna Prabha", "CNBC-TV18 Opinion", "K. Ratna Prabha"], ["C H Unnikrishnan", "CNBC-TV18 Opinion", "C H Unnikrishnan"],
  ["Anne-Marie Slaughter", "Project Syndicate", "Anne-Marie Slaughter"], ["Gemma D’Auria", "McKinsey Insights", "Gemma D’Auria"], ["James O&#8217;Donnell", "MIT Technology Review", "James O’Donnell"], ["Vanessa Badré", "Project Syndicate", "Vanessa Badré"],
  ["Azdhan", "MediaNama", "Azdhan"], ["Md Zakariya Khan", "Inc42", "Md Zakariya Khan"], ["Bradley Bowman and Ryan Brobst", "Defense News Commentary", "Bradley Bowman and Ryan Brobst"],
  ["Akash Sriram and Anhata Rooprai, Reuters", "Defense News", "Akash Sriram and Anhata Rooprai"], ["Zeenat Parween, Senior Correspondent, Industry Outlook", "Industry Outlook", "Zeenat Parween"],
  [["C. Rangarajan", "D.K. Srivastava"], "The Hindu Lead", "C. Rangarajan and D.K. Srivastava"], [["Dylan Patel", "Daniel Nishball", "Jordan Nanos", "Chaim Eisenberg"], "SemiAnalysis", "Dylan Patel, Daniel Nishball and 2 more"],
  [["Mint Editorial Board", "mint_print"], "Mint Opinion", ""], ["AP Singh", "The Hindu", "AP Singh"], ["Sanjay Kumar CSDS", "The Hindu Data", "Sanjay Kumar"],
]) is(cleanAuthor(raw, site), want, `${raw} on ${site}`);
// 2. Not people.
for (const [raw, site] of [["PTI", "CNBC-TV18"], ["ANI", "ThePrint"], ["Reuters", "ThePrint"], ["Alpha Desk", "CNBC-TV18"], ["Ankit.Kumar5", "CNBC-TV18"], ["CNBCTV18.com Contributor", "CNBC-TV18"], ["ET Bureau", "Economic Times"], ["ET Online", "Economic Times"],
  ["ETMarkets.com", "Economic Times"], ["ET EnergyWorld", "ETEnergyWorld"], ["ETPharma", "ETPharma"], ["ET Prime", "ET Prime"], ["Power Line", "Powerline"], ["Renewable Watch", "Renewable Watch"], ["Business Standard", "Business Standard Columns"], ["Livemint", "Livemint"],
  ["BL Mumbai Bureau", "Hindu BusinessLine"], ["The HinduBusinessLine", "BusinessLine Portfolio"], ["TOI Business Desk", "Times of India"], ["Staff", "Mercom India"], ["Staff Report 1", "India Mining Review"], ["pv magazine", "PV Magazine India"], ["Zerodha", "Zerodha Daily Brief"],
  ["IFP", "Noahpinion"], ["Team Inc42", "Inc42"], ["T&#38;D India", "T&D India"], ["Carbon Brief Staff", "Carbon Brief"], ["AlphaDefense Editorial Desk", "Alpha Defense"], ["Swarajya Staff", "Swarajya"], ["Industry Outlook Team", "Industry Outlook"], ["https://www.facebook.com/CNBC", "CNBC (US)"],
  ["Image: PTI", "NDTV Profit"], ["noreply@blogger.com", "X"], ["&", "The Hindu"], ["", "X"], [null, "X"], ["<script>alert(1)</script>", "X"]]) is(cleanAuthor(raw, site), "", `${raw} on ${site}`);
// 3. Article pages.
const ld = o => `<script type="application/ld+json">${JSON.stringify(o)}</script>`;
is(pageAuthor(`<meta name="author" content="Business Standard">` + ld({ "@type": "NewsArticle", author: [{ "@type": "Person", name: "Subrata Panda" }] }), "Business Standard"), "Subrata Panda", "structured data beats the author tag");
is(pageAuthor(ld({ "@graph": [{ "@type": "Article", author: [{ "@id": "#p1" }] }, { "@type": "Person", "@id": "#p1", name: "Udit Bubna" }] }), "ThePrint"), "Udit Bubna", "author by reference");
is(pageAuthor(`<script type="application/ld+json">{broken "author"</script><meta name="author" content="Amanda Silberling" />`, "TechCrunch"), "Amanda Silberling", "fallback: the author tag");
is(pageAuthor(ld({ "@type": "NewsArticle", author: { name: "Power Line", url: "https://powerline.net.in/author/some-one" } }) + `<meta property="article:author" content="https://powerline.net.in/author/some-one">`, "Powerline"), "", "a site that signs with its own name: nobody, never read out of an address");
is(pageAuthor("<p>By Someone Else</p>", "X"), "", "nothing stated in the page's data = no guess");
is(pageAuthor("", "X") + pageAuthor(null, "X"), "", "empty page");

// 4. Feeds.
const rss = (by, i = 1) => `<rss><channel><item><title>Repo rate cut by 50 bps in surprise move ${i}</title><link>https://www.cnbctv18.com/market/story-${i}.htm</link>${by}<pubDate>${new Date(Date.now() - 60e3).toUTCString()}</pubDate></item></channel></rss>`;
is(parseFeed(rss("<dc:creator><![CDATA[Ajay Vaishnav]]></dc:creator>"), { site: "CNBC-TV18", section: "Markets" })[0].au, "Ajay Vaishnav", "feed names the author");
is("au" in parseFeed(rss("<dc:creator>PTI</dc:creator>"), { site: "CNBC-TV18", section: "Markets" })[0], false, "agency: no field at all");

// 5. The real Hub: from the article page (with or without a summary), never for headlines from before AU_FROM.
{
  const doSql = db => ({ exec(sql, ...p) { const st = db.prepare(sql); const rows = st.columns().length ? st.all(...p) : (st.run(...p), []); return { toArray: () => rows, [Symbol.iterator]: () => rows[Symbol.iterator]() }; } });
  const db = new DatabaseSync(":memory:"); db.exec("CREATE TABLE items (id TEXT PRIMARY KEY, published TEXT, json TEXT)");
  const mk = (id, seen) => ({ id, title: "Headline " + id, link: "https://x/" + id, summary: "", site: "Livemint", sources: ["Markets"], published: seen, seen, ai: { l: "notable", w: "" } });
  const soon = new Date(Date.now() - 60e3).toISOString();
  const news = new Date(Math.max(Date.now(), Date.parse("2026-12-25T15:00:00Z"))).toISOString();
  for (const o of [mk("old", "2026-12-25T10:00:00.000Z"), mk("new", news), mk("bare", news)]) db.prepare("INSERT INTO items VALUES (?, ?, ?)").run(o.id, soon, JSON.stringify({ ...o, published: soon }));
  const env = { RATER: { idFromName: () => 1, get: () => ({ fetch: async () => Response.json([]) }) } };
  const h = new Hub({ storage: { sql: doSql(db), getAlarm: async () => null, setAlarm: async () => {} }, blockConcurrencyWhile: f => f(), getWebSockets: () => [] }, env);
  h.applySummary([{ id: "old", au: "Asha Rao" }, { id: "new", au: "Asha Rao", s: "A summary." }, { id: "bare", au: "Asha Rao" }]);
  const kept = id => JSON.parse(db.prepare("SELECT json FROM items WHERE id = ?").get(id).json);
  is(kept("new").au + "|" + kept("new").ai.s, "Asha Rao|A summary.", "page author + summary stored");
  is(kept("bare").au, "Asha Rao", "author without a summary stored too");
  is(kept("old").au, undefined, "an older headline stays as it was");
  h.held.set("w", { ...mk("w", new Date().toISOString()) }); const w = h.held.get("w");
  env.RATER.get = () => ({ fetch: async u => Response.json(String(u).endsWith("/rate") ? [{ id: "w", ai: { l: "major", w: "", t: [] } }] : [{ id: "w", s: "Text.", au: "Ravi Hari" }]) });
  await h.rateHeld([w]);
  is(kept("w").au, "Ravi Hari", "a held headline comes out with its author");
}

// 6. Insights: feed first, else the article page.
{
  const d = new DatabaseSync(":memory:");
  const db = { all: async (s, ...p) => d.prepare(s).all(...p).map(r => ({ ...r })), run: async s => { d.exec(s); }, batch: async L => { for (const [s, p] of L) d.prepare(s).run(...p); } };
  const t = new Date(), feed = parseReads(`<rss><channel><item><title>Why exports have a long way to go</title><link>https://a.example/1</link><dc:creator>Dev Chandrasekhar</dc:creator><pubDate>${t.toUTCString()}</pubDate></item>
    <item><title>What the tariff switch means for steel</title><link>https://a.example/2</link><pubDate>${t.toUTCString()}</pubDate></item></channel></rss>`);
  is(parseReads(`<feed><entry><title>Slow AI</title><link href="https://v.example/1"/><author><name>Tanya Pai</name></author></entry></feed>`)[0].by.join(), "Tanya Pai", "Atom author");
  await saveReads(db, "The Core", feed, t);
  await prepPending(db, { t, check: async (l, site) => ({ pay: "free", text: "Opening.", words: 900, au: pageAuthor(ld({ "@type": "Article", author: { name: "Shishir Sinha" } }), site) }) });
  d.exec("UPDATE reads SET state = 'done', score = 8");
  const got = Object.fromEntries((await readsAnswer(db, new URLSearchParams())).items.map(i => [i.link.slice(-1), i.au]));
  is(got[1] + "|" + got[2], "Dev Chandrasekhar|Shishir Sinha", "Insights authors reach the page");
}
console.log(bad ? `${bad} of ${n} FAILED` : `All ${n} author checks passed`);
process.exit(bad ? 1 : 0);
