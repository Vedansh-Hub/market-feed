// Important by Claude Opus (worker/rate.js + the hub): answers read safely, the owner's examples go into
// the instructions, the daily cap holds, headlines are delivered FIRST and rated after, the owner's
// marks win over Opus. No real AI calls: a stand-in client answers.
//   node test/check-rate.mjs
import { DatabaseSync } from "node:sqlite";
import { Hub } from "../worker/worker.js";
import { Rater, readAnswer, withExamples, SYSTEM_OWNER, articleText, summarise, rewriteGuide, currentGuide } from "../worker/rate.js";
process.removeAllListeners("warning");
let bad = 0;
const check = (ok, what) => { if (!ok) bad++; console.log((ok ? "ok    | " : "WRONG | ") + what); };

// 1. Reading answers
check(readAnswer('{"level":"major","why":"RBI hikes","sectors":[]}')?.l === "major", "a clean answer is read");
check(readAnswer('Sure: {"level":"notable","why":"x"} done')?.l === "notable", "text around the JSON is ignored");
check(readAnswer('{"level":"normal","why":"something"}').w === "", "normal has no why line");
check(readAnswer('{"level":"huge"}') === null && readAnswer("no json") === null, "anything unexpected = no rating (stays plain)");
check(withExamples([]) === SYSTEM_OWNER && withExamples([], "", true) === (await import("../worker/rate.js")).SYSTEM_TAGGED, "no owner marks: the owner's definition alone (with the tag list only when tags ride in the rating call)");
const ex = withExamples([{ title: "China bans tungsten exports", level: "major" }, { title: "Gold falls 0.2%", level: "normal" }]);
check(ex.includes("- major: China bans tungsten exports") && ex.includes("normal (not important): Gold falls 0.2%"), "owner marks are added as examples");

// 2. The Rater with a stand-in client and a cap of 3 a day
const store = new Map();
const state = { storage: { get: async k => store.get(k), put: async (k, v) => store.set(k, v) }, blockConcurrencyWhile: f => f() };
let calls = 0, inFlight = 0, maxInFlight = 0;
const rater = new Rater(state, { ANTHROPIC_API_KEY: "test", AI_DAILY_MAX: "3", AI_SCREEN: "0" }); // the old way (no Haiku screen); the screen is checked in 2b
let tagCalls = 0, tagModel = "";
rater.client = { messages: { create: async ({ messages, model }) => {
  inFlight++; maxInFlight = Math.max(maxInFlight, inFlight);
  await new Promise(r => setTimeout(r, 20)); inFlight--;
  const t = messages[0].content;
  if (model !== "claude-opus-5-5") { tagCalls++; tagModel = model; return { stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ tags: /war/i.test(t) ? ["GEOPOLITICS", "nonsense"] : /gold/i.test(t) ? ["Commodity - gold"] : [] }) }] }; }
  calls++;
  return { stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ level: /war|ban/i.test(t) ? "major" : /rbi/i.test(t) ? "notable" : "normal", why: "w" }) }] };
} } };
const ask = list => rater.fetch(new Request("https://rater/rate", { method: "POST", body: JSON.stringify(list) })).then(r => r.json());
const out = await ask([{ id: "a", title: "War breaks out", site: "X" }, { id: "b", title: "RBI tweaks rule", site: "X" }, { id: "c", title: "Gold flat", site: "X" }, { id: "d", title: "China ban", site: "X" }, { id: "e", title: "x", site: "X" }]);
check(out.find(x => x.id === "a")?.ai.l === "major" && out.find(x => x.id === "b")?.ai.l === "notable" && out.find(x => x.id === "c")?.ai.l === "normal", "rated: important / notable / neither");
check(calls === 3 && out.length === 3, `daily cap: only 3 of 5 were sent to Opus (sent ${calls})`);
check(maxInFlight <= 8, "never more than 8 calls at once");
check(tagCalls === 3 && tagModel === "claude-haiku-5-5", `tags: a separate Haiku call next to each rating (${tagCalls} on ${tagModel})`);
check(JSON.stringify(out.find(x => x.id === "a")?.ai.t) === '["GEOPOLITICS"]' && JSON.stringify(out.find(x => x.id === "c")?.ai.t) === '["COMMODITY - GOLD"]' && JSON.stringify(out.find(x => x.id === "b")?.ai.t) === "[]", "Haiku's tags join the Opus rating (unknown names dropped, open commodity kept, none = [])");
const st = await (await rater.fetch(new Request("https://rater/status"))).json();
check(st.today.n === 3 && st.cap === 3, "status shows today's count and the cap");
const nokey = new Rater(state, {});
check((await (await nokey.fetch(new Request("https://rater/rate", { method: "POST", body: "[]" }))).json()).length === 0, "no API key: nothing is rated");

// 2b. Haiku screen before Opus (owner, 20 Dec): routine headlines never reach Opus; the screen's tags join the rating
{
  const st2 = new Map();
  const r2 = new Rater({ storage: { get: async k => st2.get(k), put: async (k, v) => st2.set(k, v) }, blockConcurrencyWhile: f => f() }, { ANTHROPIC_API_KEY: "test" });
  let opus = 0, haiku = 0, tagOnly = 0, wob = 0;
  r2.client = { messages: { create: async ({ messages, model, system }) => {
    const t = messages[0].content;
    if (model === "claude-opus-5-5") { opus++; return { stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ level: /war/i.test(t) ? "major" : "normal", why: "w" }) }] }; }
    if (!/first pass/.test(system[0].text)) { tagOnly++; return { stop_reason: "end_turn", content: [{ type: "text", text: '{"tags":["RBI"]}' }] }; }
    haiku++;
    if (/garbled/i.test(t)) return { stop_reason: "end_turn", content: [{ type: "text", text: "no idea" }] };
    return { stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ screen: /war/i.test(t) ? "major" : /cricket/i.test(t) ? "off" : /wobbly/i.test(t) ? (wob++ ? "routine" : "off") : /party row/i.test(t) ? "politics" : /maybe/i.test(t) ? "unsure" : "routine", tags: /war/i.test(t) ? ["GEOPOLITICS"] : [] }) }] };
  } } };
  const o2 = await r2.fetch(new Request("https://rater/rate", { method: "POST", body: JSON.stringify([{ id: "w", title: "War breaks out", site: "X" }, { id: "m", title: "Maybe a policy", site: "X" }, { id: "s", title: "Stocks to watch", site: "X" }, { id: "g", title: "Garbled RBI", site: "X" }, { id: "c", title: "Cricket score", site: "X" }, { id: "p", title: "Party row", site: "X" }, { id: "z", title: "Wobbly story", site: "X" }]) })).then(r => r.json());
  const by = id => o2.find(x => x.id === id)?.ai;
  check(haiku === 10 && opus === 3, `screen: every headline screened once (twice before one is hidden), only non-routine ones sent to Opus (screen ${haiku}, Opus ${opus})`);
  check(by("s")?.l === "normal" && by("s")?.sc === 1 && JSON.stringify(by("s")?.t) === "[]", "screen: a routine headline is stored as normal (sc: 1), never rated by Opus");
  check(by("c")?.off === "off" && by("p")?.off === "politics" && by("s")?.off === undefined && by("z")?.l === "normal" && by("z")?.off === undefined && by("w")?.off === undefined, "screen: sport, entertainment and party politics are marked off, never rated by Opus");
  check(by("w")?.l === "major" && JSON.stringify(by("w")?.t) === '["GEOPOLITICS"]' && by("m")?.l === "normal" && by("m")?.sc === undefined, "screen: unsure/major ones get Opus's level + the screen's tags");
  check(by("g")?.l === "normal" && tagOnly === 1 && JSON.stringify(by("g")?.t) === '["RBI"]', "screen: an unreadable screen answer falls back to Opus + the separate tag call");
}

{
  const { screenWithMarks, SCREEN_SYSTEM } = await import("../worker/rate.js");
  const sys = screenWithMarks([{ title: "Cyber attacks everywhere", level: "notable" }, { title: "Boring thing", level: "normal" }]);
  const { readScreen } = await import("../worker/rate.js");
  check(readScreen('{"screen":"routine","tags":["PSU"]}\n\nWait, that is wrong. Correcting:\n{"screen":"unsure","tags":["RBI"]}')?.screen === "unsure" && readScreen("no json") === null, "screen: Haiku's self-correction counts (the last complete answer)");
  check(sys.startsWith(SCREEN_SYSTEM) && sys.includes("- notable: Cyber attacks everywhere") && !sys.includes("Boring thing") && screenWithMarks([]) === SCREEN_SYSTEM, "screen: sees the owner's Important/Notable flags (not the normal ones)");
}

// 3. The hub: delivered first, rated after; owner wins
function doSql(db) {
  return { exec(sql, ...params) {
    const s = db.prepare(sql); const rows = s.columns().length ? s.all(...params) : (s.run(...params), []);
    return { toArray: () => rows, [Symbol.iterator]: () => rows[Symbol.iterator]() };
  } };
}
const db = new DatabaseSync(":memory:");
const sent = [];
const sock = { readyState: 1, send: m => sent.push(JSON.parse(m)) };
let release; const gate = new Promise(r => release = r);
const sumAsked = [];
const env = { RATER: { idFromName: () => "id", get: () => ({ fetch: async (url, init) => {
  const list = JSON.parse(init.body); await gate;
  if (url.includes("summary")) { sumAsked.push(...list); return new Response(JSON.stringify(list.map(it => ({ id: it.id, s: "Short summary of " + it.title })))); }
  return new Response(JSON.stringify(list.map(it => ({ id: it.id, ai: { l: /war/i.test(it.title) ? "major" : "normal", w: "why" } }))));
} }) } };
let xml = "<rss><channel></channel></rss>";
globalThis.fetch = async url => new Response(url.includes("livemint") ? xml : "<rss><channel></channel></rss>", { status: 200 });
const hub = new Hub({ storage: { sql: doSql(db), getAlarm: async () => null, setAlarm: async () => {} }, blockConcurrencyWhile: f => f(), getWebSockets: () => [sock] }, env);
for (const f of hub.feeds) hub.feedState.set(f.url, { hash: "x", next: 0, known: true });
const seedXml = `<rss><channel><item><title>Old one</title><link>https://x/old</link><pubDate>${new Date(Date.now() - 7200e3).toUTCString()}</pubDate></item></channel></rss>`;
xml = seedXml; await hub.refresh(); // first headline makes the list non-empty (seen: null)
for (const f of hub.feeds) hub.feedState.get(f.url).next = 0;
xml = `<rss><channel><item><title>War breaks out in region</title><link>https://x/war</link><pubDate>${new Date().toUTCString()}</pubDate></item>` + seedXml.slice(14);
sent.length = 0;
await hub.refresh();
// Owner, 18 Dec night: a new headline is shown only once final (rated + summary), in one go.
check(!sent.some(m => m.items?.some(i => i.link === "https://x/war")) && !hub.items.has("https://x/war") && hub.held.has("https://x/war") &&
  !db.prepare("SELECT 1 FROM items WHERE id = 'https://x/war'").get(), "a new headline is held back (not sent, not listed, not stored) while AI works");
check(!JSON.parse(hub.answer(new URL("https://hub/"))).items.some(i => i.link === "https://x/war"), "…and not in any answer");
release(); await new Promise(r => setTimeout(r, 30));
const outs = sent.filter(m => m.items?.some(i => i.link === "https://x/war"));
const fin = outs[0]?.items.find(i => i.link === "https://x/war");
check(outs.length === 1 && fin.ai?.l === "major" && fin.ai?.s === "Short summary of War breaks out in region", "then sent ONCE, final: marked important and with its summary");
const stored = JSON.parse(db.prepare("SELECT json FROM items WHERE id = 'https://x/war'").get().json);
check(stored.ai?.l === "major" && stored.ai?.s, "the final headline is stored (and copied to the Archive)");
check(!hub.items.get("https://x/old").ai, "headlines that weren't seen arriving aren't sent to Opus");
check(sumAsked.length === 1 && sumAsked[0].link === "https://x/war", "a new red headline is sent for an article summary");
check(hub.items.get("https://x/war").ai.s === "Short summary of War breaks out in region" && !hub.held.size, "the summary is in the live list; nothing left waiting");
const v = hub.v;
const r = await hub.fetch(new Request("https://hub/ai", { method: "POST", body: JSON.stringify([{ id: "https://x/war", ai: { l: "normal" } }]) }));
check((await r.json()).changed === 1 && hub.items.get("https://x/war").ai.by === "owner" && hub.items.get("https://x/war").ai.l === "normal", "the owner's mark replaces Opus's");
check(hub.v !== v, "…and changes the version code (pages that only poll pick it up)");
check(hub.items.get("https://x/war").ai.s, "the owner's mark keeps the summary already written");
hub.applyAi([{ id: "https://x/war", ai: { l: "major" } }], false);
check(hub.items.get("https://x/war").ai.l === "normal", "a later Opus answer never overrides the owner");

// 4. Article text and summaries
const ld = `<html><script type="application/ld+json">{"@type":"NewsArticle","articleBody":"${"RBI raised the repo rate by 50 basis points to 6.5%. ".repeat(12)}"}</script><p>menu</p></html>`;
check(articleText(ld).startsWith("RBI raised the repo rate"), "article text from the page's structured data (articleBody)");
const ps = `<nav><p>Home | Markets | Economy and other long menu text here</p></nav>` + Array.from({ length: 8 }, (_, i) => `<p>Paragraph ${i} of the story with enough words to count &amp; more.</p>`).join("") + `<footer><p>Copyright notice that is long enough to count</p></footer>`;
const pt = articleText(ps);
check(pt.includes("Paragraph 7") && pt.includes("& more") && !pt.includes("Home | Markets") && !pt.includes("Copyright"), "otherwise the page's paragraphs, without menus and footers");
{ const story = "The Tamil Nadu government plans to add 44,260MW of capacity over the coming years.<br/><br/>Demand &amp; deficit will rise. ".repeat(8);
  const et = `<div class="article-content">${story}</div><script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps: { page: { data: { body: "<figure><img alt='x'><figcaption>Photo caption</figcaption></figure>" + story } }, side: [{ desc: "Another story. ".repeat(60) }] } } })}</script>`, t = articleText(et);
  check(t.length > 500 && t.startsWith("The Tamil Nadu government") && t.includes("Demand & deficit") && !/Photo caption|Another story|<br/.test(t), "ET's sector sites: no paragraphs, the story comes from the page's own data"); }
const sumClient = text => ({ messages: { create: async () => ({ stop_reason: "end_turn", content: [{ type: "text", text }] }) } });
const long = async () => "x ".repeat(400);
check(await summarise(sumClient("RBI raised its rate by half a point to 6.5%, more than expected. Banks may raise loan rates."), { title: "t", link: "https://a" }, "m", long) === "RBI raised its rate by half a point to 6.5%, more than expected. Banks may raise loan rates.", "a summary is written from the article");
check(await summarise(sumClient("The description adds that the remark came during a bilateral meeting with South Korea's president."), { title: "t", link: "https://a" }, "m", long) === null, "a summary that talks about its source (\"The description adds…\") is not shown");
check(await summarise(sumClient("Congo counts 7,021 deaths among 13,946 confirmed cases, and no approved vaccine exists. The article gives no market impact."), { title: "t", link: "https://a" }, "m", long) === "Congo counts 7,021 deaths among 13,946 confirmed cases, and no approved vaccine exists.", "one closing sentence about the article costs only that sentence, not the whole summary (27 Dec)");
{ const bad = "The article's main body is only two paragraphs, and the rest is unrelated headlines. The coalition said authorities were responding at the site and vowed a firm response to what it called systematic Houthi attacks on civilians and civilian sites. No casualties, damage, or timing details are given beyond the Sunday statement.";
  check(await summarise(sumClient(bad), { title: "t", link: "https://a" }, "m", long) === "The coalition said authorities were responding at the site and vowed a firm response to what it called systematic Houthi attacks on civilians and civilian sites.", "sentences about the page itself (\"The article's main body…\", \"No … details are given\") are dropped, the news stays (live, 20 Dec)");
  check(await summarise(sumClient("The article is only two lines long. No further details are given."), { title: "t", link: "https://a" }, "m", long) === null, "nothing left but talk about the page = no summary");
  const ok = "Tata Steel will buy the plant for ₹2,000 crore; financial details of the loan were not disclosed. The deal adds 1 million tonnes of capacity.";
  check(await summarise(sumClient(ok), { title: "t", link: "https://a" }, "m", long) === ok, "ordinary news wording (\"were not disclosed\") is kept"); }
check(await summarise(sumClient("SKIP"), { title: "t", link: "https://a" }, "m", long) === null, "SKIP (paywall / wrong page) = no summary");
check(await summarise(sumClient("never called"), { title: "t", link: "https://a" }, "m", async () => "short paywall text") === null, "too little article text (paywall) and no feed description = no summary, no AI call");
{ let sent = ""; const c = { messages: { create: async b => { sent = b.messages[0].content; return { stop_reason: "end_turn", content: [{ type: "text", text: "Canada pledged the sum over 15 years. Exporters of leather and auto parts gain." }] }; } } };
  const r = await summarise(c, { title: "t", link: "https://a", summary: "Investment commitment modelled on EFTA pact; UPI linkage finalised, focus on critical minerals, mining and potash supplies" }, "m", async () => "");
  check(r && sent.includes("Only the news site's short description"), "blocked article: summary from the feed's description instead"); }

{ // Article not readable: web search first (owner, 19 Dec), then the description
  let bodies = [];
  const c = answers => ({ messages: { create: async b => { bodies.push(b); return answers.shift(); } } });
  const found = { stop_reason: "end_turn", content: [{ type: "text", text: "Let me search." }, { type: "server_tool_use", name: "web_search" }, { type: "web_search_tool_result", content: [] }, { type: "text", text: "US stocks rose 1.5% as chip makers rallied. The yen hit 160 per dollar after the BOJ hike before slipping back." }], usage: { server_tool_use: { web_search_requests: 1 } } };
  let r = await summarise(c([found]), { title: "Stocks jump", link: "https://a", summary: "" }, "m", async () => "", true, () => true);
  check(r === "US stocks rose 1.5% as chip makers rallied. The yen hit 160 per dollar after the BOJ hike before slipping back." && bodies[0].tools?.[0]?.type.startsWith("web_search"), "article not readable: the model searches the web and writes from what it finds (its 'Let me search' line dropped)");
  bodies = [];
  r = await summarise(c([{ stop_reason: "end_turn", content: [{ type: "web_search_tool_result", content: [] }, { type: "text", text: "SKIP" }] }, { stop_reason: "end_turn", content: [{ type: "text", text: "Canada pledged the sum over 15 years. Exporters of leather and auto parts gain." }] }]),
    { title: "t", link: "https://a", summary: "Investment commitment modelled on EFTA pact; UPI linkage finalised, focus on critical minerals, mining and potash supplies" }, "m", async () => "", true, () => true);
  check(r && bodies.length === 2 && !bodies[1].tools, "nothing found by search: falls back to the feed's description");
  bodies = [];
  r = await summarise(c([]), { title: "t", link: "https://a", summary: "" }, "m", async () => "", true, () => false);
  check(r === null && bodies.length === 0, "daily search cap reached and no description: no summary, no AI call");
  bodies = [];
  await summarise(c([found]), { title: "t", link: "https://a" }, "m", long, true, () => true);
  check(!bodies[0].tools && bodies.length === 1, "article readable: no web search");
  bodies = [];
  r = await summarise(c([{ stop_reason: "end_turn", content: [{ type: "text", text: "SKIP" }] }, found]), { title: "t", link: "https://a" }, "m", long, true, () => true);
  check(r && bodies.length === 2 && bodies[1].tools, "article too thin to summarise (paywall): web search next (27 Dec)");
}

// 5. The importance guide (D1 shim on node:sqlite)
const gdb = new DatabaseSync(":memory:");
const D1 = { prepare(sql) { const st = gdb.prepare(sql); let args = []; const o = {
  bind: (...a) => { args = a; return o; }, first: async () => st.all(...args)[0] ?? null,
  all: async () => ({ results: st.all(...args) }), run: async () => st.run(...args) }; return o; } };
gdb.exec("CREATE TABLE items (id TEXT PRIMARY KEY, published TEXT, json TEXT, text TEXT)");
gdb.prepare("INSERT INTO items VALUES (?, ?, ?, '')").run("w", new Date().toISOString(), JSON.stringify({ title: "War breaks out", ai: { l: "major", w: "risk" } }));
let guidePrompt = "";
const gClient = { messages: { create: async b => { guidePrompt = b.messages[0].content; return { stop_reason: "end_turn", content: [{ type: "text", text: "1. Important (red)\n" + "Wars, rate decisions and bans. ".repeat(20) }] }; } } };
const g1 = await rewriteGuide(D1, gClient, "claude-test");
check(g1.ok && g1.v === 1 && guidePrompt.includes("War breaks out") && guidePrompt.includes("THE OWNER'S DEFINITION"), "no guide yet: the model writes the first one from the definition and its decisions");
check((await rewriteGuide(D1, gClient, "claude-test")).reason === "not due", "a fresh guide is not rewritten before it is due");
gdb.prepare("INSERT INTO ai_teach VALUES (?, ?, ?, ?, ?, ?)").run("m1", "Gold up 0.1%", "X", "normal", "notable", Date.now());
const g2 = await rewriteGuide(D1, gClient, "claude-test", true);
check(g2.ok && g2.v === 2 && guidePrompt.includes("Not important (AI said Notable): Gold up 0.1%"), "rewrite on request; the owner's corrections are in the evidence");
const cg = await currentGuide(D1);
check(cg.v === 2 && cg.marks === 1, "every version is kept; the newest is used");
check(withExamples([], cg.text).includes("importance guide") && withExamples([], cg.text).includes("Wars, rate decisions"), "the guide goes into the instructions for every rating");

// Summaries v2 (18 Dec: v1 read like the article's opening, cut mid-sentence on phones) + tags (not live yet)
{
  const { wholeSentences, SYSTEM_TAGGED } = await import("../worker/rate.js");
  const long = "First sentence has some words in it and runs on a while. Second one is here with numbers 12% and more words. Third sentence goes past the limit for sure and keeps going on and on.";
  const w = wholeSentences(long, 120);
  check(w.endsWith(".") && w.length <= 120, "a long summary is cut at a sentence end, never mid-sentence");
  check(withExamples([], "", true).includes("Also pick topic tags") && withExamples([], "", true).includes('"tags"') && !withExamples([]).includes("Also pick topic tags"), "tags inside the rating call only with TAG_MODEL=same; otherwise the rating prompt has no tag list");
  const a = readAnswer('{"level":"normal","why":"","tags":["IPO","nonsense","banks","IPO"]}', "RBI"), b = readAnswer('{"level":"normal","why":""}');
  check(JSON.stringify(a.t) === '["RBI","IPO","BANKS"]' && b.t === undefined, "tags: only known names, RBI feed always RBI, known names only; none asked = none kept");
  const c = readAnswer('{"level":"notable","why":"x","tags":["Commodity - uranium","SOLAR","COMMODITY - X1","GOLD","RENEWABLES","PSU"]}');
  check(JSON.stringify(c.t) === '["COMMODITY - URANIUM","SOLAR","RENEWABLES","PSU"]', "tags: any commodity as COMMODITY - NAME, unknown names dropped, max 4 in Opus's order");
}

{ // Notable: short summaries by Haiku (owner, 18 Dec)
  const { SUMMARY_SHORT } = await import("../worker/rate.js");
  let got = null; const c = { messages: { create: async b => { got = b; return { stop_reason: "end_turn", content: [{ type: "text", text: "Short one with the key facts and numbers. It matters for banks." }] }; } } };
  const r = await summarise(c, { title: "t", link: "https://a" }, "claude-haiku-5-5", async () => "x".repeat(800), true);
  check(r && got.model === "claude-haiku-5-5" && got.system[0].text === SUMMARY_SHORT && SUMMARY_SHORT.includes("2 or 3 sentences") && !SUMMARY_SHORT.includes("3 to 5"), "Notable: short 2-3 sentence summary, by Haiku");
}

{ // Our own words (owner, 27 Dec): the rule is in the instructions, and the check that measures it counts right
  const { SUMMARY_SYSTEM, SUMMARY_SHORT } = await import("../worker/rate.js"), { OWN_WORDS, sharedRun } = await import("../worker/ownwords.js");
  check(SUMMARY_SYSTEM.includes(OWN_WORDS) && SUMMARY_SHORT.includes(OWN_WORDS), "Highlights: never the publisher's wording (red and bronze)");
  const src = "The company has bagged an order worth Rs 1,206 crore from Bharat Electronics Limited to supply simulators";
  check(sharedRun("It has bagged an order worth Rs 1,206 crore.", src).n === 6 && sharedRun("Bharat Electronics Limited pays.", src).n === 0 && sharedRun("", src).n === 0, "shared words: ordinary ones count, names and numbers don't");
}

console.log(bad ? `\n${bad} check(s) WRONG` : "\nAll Important (Opus) checks passed");
process.exit(bad ? 1 : 0);
