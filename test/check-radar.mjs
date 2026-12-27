// Radar (worker/radar.js) on node:sqlite with a made-up AI: what is read, once, by whom; retries; the daily limit; repeats;
// grouping; marks and the weekly guide; the bell. No network.
import { DatabaseSync } from "node:sqlite";
import { radarTick, radarFeed, radarAnswer, radarSchema, radarSchemaReset, readMatches, jsonOf, policyStories, signalLine, nameKey, hlKey, spent, syncListed, guideFor, RADAR_SYSTEM, REVIEW_SYSTEM, PROFILE_SYSTEM, WORDING, LINKS } from "../worker/radar.js";
import { RADAR_SEED, RADAR_LONG } from "../worker/radar-seed.js";
import { entryKey } from "../policy/highlights.mjs";
import { SERIES } from "../worker/altdata.js";
import { radarNote } from "../worker/push.js";
let fails = 0; const ok = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) fails++; };
const raw = new DatabaseSync(":memory:");
const db = { all: async (q, ...p) => raw.prepare(q).all(...p).map(r => ({ ...r })), run: async q => { raw.exec(q); },
  batch: async l => { raw.exec("SAVEPOINT b"); try { for (const [q, p] of l) { if (p.length > 100) throw new Error("D1 takes 100 values at most"); raw.prepare(q).run(...p); } raw.exec("RELEASE b"); } catch (e) { raw.exec("ROLLBACK TO b; RELEASE b"); throw e; } } };
raw.exec(`CREATE TABLE items (id TEXT PRIMARY KEY, published TEXT, json TEXT, text TEXT); CREATE TABLE reads (id TEXT PRIMARY KEY, site TEXT, title TEXT, link TEXT, descr TEXT, seen TEXT, day TEXT, ai TEXT, bul TEXT, score REAL, state TEXT);
CREATE TABLE pib (id INTEGER PRIMARY KEY, day TEXT, title TEXT, ministry TEXT, seen TEXT, ai TEXT); CREATE TABLE paper_story (paper TEXT, id TEXT, day TEXT, p INTEGER, h TEXT, k TEXT, o TEXT, web TEXT, f TEXT, dup TEXT, s TEXT);
CREATE TABLE alt (series TEXT, period TEXT, value REAL, at TEXT, PRIMARY KEY (series, period));
CREATE TABLE ai_use (day TEXT, page TEXT, model TEXT, batch INTEGER, n INTEGER, i INTEGER, o INTEGER, cr INTEGER, cw5 INTEGER, cw1 INTEGER, ws INTEGER)`);
const T0 = Date.parse("2026-12-22T16:01:00Z"), at = min => new Date(T0 + min * 60e3), iso = min => at(min).toISOString();
const head = (id, min, title, x = {}) => raw.prepare("INSERT INTO items VALUES (?, ?, ?, '')").run(id, iso(min), JSON.stringify({ id, title, site: "Mint", link: "https://x.in/" + id, seen: iso(min), ...x }));
head("a", -60, "Copper jumps to a record", { ai: { s: "Copper hit $15,000 a tonne." } }); head("b", -50, "Copper at an all-time high", { g: "a", site: "ET" });
head("c", -40, "Sensex ends flat"); head("d", -1500, "Copper yesterday"); head("p", -30, "PIB copy", { site: "PIB" }); head("n", -20, "Old one from a new feed", { seen: null });
raw.prepare("INSERT INTO reads VALUES ('r1','HBR','Low scored piece','https://h/1','d',?,'2026-12-22',NULL,NULL,2.5,'done'),('r2','HBR','Not scored yet','https://h/2','d',?,'2026-12-22',NULL,NULL,NULL,'ready')").run(iso(-90), iso(-80));
raw.prepare("INSERT INTO pib VALUES (7,'2026-12-22','Coal output up','Ministry of Coal',?,NULL)").run(iso(-90));
raw.prepare("INSERT INTO paper_story VALUES ('mint','9','2026-12-22',3,'Copper at a record','k','o',NULL,?,NULL,'s'),('et','8','2026-12-22',2,'Wagon orders','k',NULL,'https://et/8',NULL,NULL,'s')").run(JSON.stringify({ l: "https://x.in/a" }));
raw.prepare("INSERT INTO alt VALUES ('coal','2025-11',80,'2025-12-20T00:00:00Z'),('coal','2026-11',88,'2026-12-20T00:00:00Z')").run();
const P = { asOf: "5 December 2026", month: "2026-11", sections: [{ n: "0", blocks: [{ t: "table", head: ["#"], rows: [{ c: ["how"] }] }] }, { n: "1", blocks: [{ t: "h" }, { t: "table", head: ["Scheme", "Outlay"], rows: [{ c: ["**Copper mission**", "100"] }, { c: ["— Part two", "—"], p: "Copper mission" }] }] }] };
const getPolicy = async u => u.includes("highlights") ? { [entryKey(["**Copper mission**", "100"], "")]: { s: "A plain text." } } : structuredClone(P);

// A made-up AI: Sunlite for copper, Kalyani for wagons, "about itself" for Afcom.
let rev = p => msg(JSON.stringify({ about: p.messages[0].content.match(/^Present description: (.*)$/m)[1] + "; checked", note: "completed", sug: [] }));
let batches = {}, bn = 0, sentReqs = [], broken = 0, direct = [];
const answer = p => {
  const user = p.messages[0].content, list = [...p.system[0].text.matchAll(/^(\d+)\. (.+?) \(/gm)].map(m => m[2]), n = x => list.findIndex(y => y.startsWith(x)) + 1, m = [];
  user.split(/^Story \d+$/m).slice(1).forEach((s, i) => { if (/copper/i.test(s) && n("Sunlite")) m.push({ s: i + 1, n: n("Sunlite"), w: "Copper is its raw material", c: "costs", t: "Raw material", r: 1 }); if (/wagon/i.test(s) && n("Kalyani")) m.push({ s: i + 1, n: n("Kalyani"), w: "It casts wagon parts", c: "demand", r: 1 }); if (/afcom/i.test(s) && n("Afcom")) m.push({ s: i + 1, n: n("Afcom"), w: "Its own order", c: "self" }); });
  const all = user.split(/^Story \d+$/m).slice(1).flatMap((s, i) => /asteroid/i.test(s) ? [{ s: i + 1, w: "Business stops everywhere" }] : []);
  return "Sure: " + JSON.stringify({ m, all });
};
const msg = t => ({ content: [{ type: "text", text: t }] });
const client = { batches: {
  create: async r => { sentReqs.push(...r); const id = "b" + ++bn; batches[id] = r; return { id }; }, get: async id => ({ processing_status: "ended", results_url: id }),
  results: async id => batches[id].map(r => JSON.stringify({ custom_id: r.custom_id, result: broken-- > 0 ? { type: "succeeded", message: msg("no idea") } : { type: "succeeded", message: msg(answer(r.params)) } })).join("\n") },
  messages: { create: async p => { direct.push(p); const s = p.system;
    if (s.startsWith("For an investor's")) return msg(JSON.stringify({ moves: [{ t: "Copper price", c: "costs", w: "raw material" }], sig: /Eimco/.test(p.messages[0].content) ? [{ id: "coal", c: "demand", w: "Mines buy its machines" }, { id: "nonsense", w: "x" }] : [] }));
    if (s === REVIEW_SYSTEM) return rev(p);
    if (s.startsWith("A news radar")) { const l = [...p.messages[0].content.matchAll(/^S(\d+)\. (.*)$/gm)].filter(m => /copper/i.test(m[2])).map(m => +m[1]), e = p.messages[0].content.match(/^E(\d+)\..*copper/im); return msg(JSON.stringify({ g: l.length > 1 || (e && l.length) ? [{ ...(e ? { e: +e[1] } : {}), s: l, t: "Copper at a record" }] : [] })); }
    if (s.startsWith("You write a short list of extra checks")) return msg("Rules\n- " + "Copper links to Sunlite are wanted. ".repeat(4));
    if (s.includes("What if") || p.messages[0].content.startsWith("What if")) return msg('{"m":[{"n":10,"w":"Its raw material","c":"costs"}]}');
    return msg("{}"); } } };
import { readFileSync } from "node:fs";
import { merge, readCsv, shown, issuer, refuse } from "../tools/stocks/build.mjs";
const SL = JSON.parse(readFileSync(new URL("../docs/stocks.json", import.meta.url), "utf8")); let getStocks = async () => SL;
let bell = []; const run = min => radarTick(db, {}, at(min), { client, send: async l => bell.push(l), getPolicy, getStocks });

await run(0);
const st = Object.fromEntries(raw.prepare("SELECT k, st FROM radar_story").all().map(r => [r.k, r.st]));
ok(st["h:a"] === "idle" && st["h:b"] === "same" && st["paper:mint:9"] === "same" && st["paper:et:8"] === "idle" && st["reads:r1"] === "idle" && st["pib:7"] === "idle", "all sources on the shelf; repeats and the paper's copy marked");
ok(!st["reads:r2"] && !st["h:p"] && !st["h:n"], "left out: unscored Insights, PIB's own headlines, a new feed's old ones");
ok(raw.prepare("SELECT COUNT(*) AS n FROM radar_co").get().n === 17 && RADAR_SEED.length === 17, "the owner's 17 companies loaded");
ok(RADAR_SEED.every(c => c.about.split(" ").length <= 24), "details stay short");
for (let i = 1; i < 4; i++) await run(i);
ok(sentReqs.length === 1 && sentReqs[0].params.messages[0].content.includes("A plain text.") && !sentReqs[0].params.messages[0].content.includes("Copper jumps"), "a new company: the Policy page once, no earlier story");
ok(bell.length === 0 && !raw.prepare("SELECT COUNT(*) AS n FROM radar_co WHERE pol = 1").get().n, "and it never rings the bell");
raw.exec("UPDATE radar_story SET st = 'new' WHERE st = 'idle' AND src != 'policy' AND day = '2026-12-22'; INSERT OR REPLACE INTO meta VALUES ('radar_wait', '1')"); // as if they had just come in
for (let i = 4; i < 9; i++) await run(i); bell = [];
const asked = sentReqs.map(r => r.params.messages[0].content).join("\n");
ok(asked.includes("Copper jumps") && asked.includes("A plain text.") && !asked.includes("Copper yesterday") && !asked.includes("all-time high"), "read: the stories and the Policy page, not repeats");
ok(sentReqs[0].params.system[0].text.startsWith(RADAR_SYSTEM) && sentReqs[0].params.model === "claude-opus-5-5", "Opus, with the agreed instructions");
ok(new Set(sentReqs.map(r => r.params.system[0].text)).size === 1 && sentReqs.every(r => r.params.system.length === 1 && r.params.system[0].cache_control?.ttl === "1h"), "the repeated part is identical in every request and remembered for an hour");
ok([RADAR_SYSTEM, PROFILE_SYSTEM].every(x => x.includes(WORDING)) && /buy, sell or hold/.test(WORDING) && /price target/.test(WORDING), "reasons may never read as advice");
let F = await radarFeed(db, {}, at(8));
const cu = F.events.find(e => e.title === "Copper jumps to a record");
ok(cu && cu.s.length >= 3 && cu.s.some(s => s.k === "h:b" && s.same) && cu.s.some(s => s.k === "paper:mint:9"), "one card for the copper story, with its repeats and the paper");
ok(cu.m.every(m => m.c === "costs" && m.t === "Raw material") && LINKS.every(x => RADAR_SYSTEM.includes(`"${x}"`)), "the finer word for the link is asked for, kept and shown");
{ const r = readMatches('{"m":[{"s":1,"n":1,"w":"x","c":"rules","t":"Magic"},{"s":1,"n":2,"w":"x","c":"self","t":"Orders"}]}', ["h:1"], [1, 2]); ok(r[0].t === null && r[0].c === "rules" && r[1].t === null, "a word not on the list is dropped, the link stays"); }
{ const page = readFileSync(new URL("../docs/radar.html", import.meta.url), "utf8").match(/const LINKS = (\[.*?\]);/)[1]; ok(JSON.stringify(JSON.parse(page)) === JSON.stringify([...LINKS, "About it"]), "the page has the same list of words"); }
ok(F.events.some(e => e.s[0].src === "policy" && e.title === "Copper mission") && F.events.filter(e => e.s[0].src === "policy").length === 2, "each policy is its own card");
ok(F.events.some(e => e.s[0].k === "signals:coal:2026-11" && /up 10\.0%/.test(e.title) && e.m.length === 1), "Signals: linked without reading (coal → Eimco)");
ok(F.cos.length === 17 && F.cos[0].moves.length === 1, "what moves each company");
const before = sentReqs.length;
head("e", 10, "Afcom orders two freighters"); head("f", 11, "Copper slips from its record"); await run(20);
await run(45); ok(sentReqs.length === before, "fewer than ten stories wait for company");
broken = 1; await run(50); ok(sentReqs.length === before + 1, "but 30 minutes at most"); await run(51); ok(raw.prepare("SELECT tries FROM radar_req").get()?.tries === 1, "an unreadable answer is asked again"); await run(53);
F = await radarFeed(db, {}, at(104));
ok(F.readToday === 9, "stories read today are counted: " + F.readToday);
ok(F.events.find(e => e.title === "Copper at a record").s.some(s => s.k === "h:f"), "a later story joins its card");
ok(bell.flat().some(x => x.name === "Afcom Holdings" && x.a === 1) && !bell.flat().some(x => /Sunlite/.test(x.name)), "the bell: new news yes, a card already told about no");
const n1 = sentReqs.length; await run(127); await run(157); ok(sentReqs.length === n1, "nothing is read twice");
for (let i = 0; i < 12; i++) head("ten" + i, 160, "Quiet story number " + i);
await run(170); ok(sentReqs.length === n1 + 1 && (sentReqs.at(-1).params.messages[0].content.match(/^Story \d+$/gm)).length === 10, "ten waiting = sent at once, in a full ten");
await run(195); ok(sentReqs.length === n1 + 1, "the two left over wait"); await run(200); ok(sentReqs.length === n1 + 2, "their own 30 minutes"); await run(201);
// marks + weekly guide
const m = cu.m.filter(x => x.k), [r, code] = await radarAnswer(db, {}, "mark", { cid: m[0].cid, ks: m.map(x => x.k), v: 0, why: "Too far" }, { t: at(160) });
ok(code === 200 && r.ok && !(await radarFeed(db, {}, at(161))).events.some(e => e.id === cu.id && e.m.some(x => m.some(y => y.k === x.k && y.cid === x.cid))), "Wrong = gone from the page at once");
ok((await radarAnswer(db, {}, "mark", { cid: 1, v: 5 }))[1] === 400, "a bad mark is refused");
await run(200); ok(!await guideFor(db, at(200)), "no guide the week it is marked");
await radarTick(db, {}, new Date("2026-12-27T18:31:00Z"), { client, getPolicy, getStocks }); ok(!await guideFor(db, new Date("2026-12-27T18:31:00Z")), "nor on Monday 28 December (moved a week)");
await radarTick(db, {}, new Date("2027-01-03T18:31:00Z"), { client, getPolicy, getStocks });
const g = await guideFor(db, new Date("2027-01-03T18:31:00Z")); ok(g?.day === "2027-01-04" && g.marks === 1, "Monday 12:01 AM IST: guide written from the marks (one per card)");
const w = direct.find(p => p.system.startsWith("You write a short list of extra checks")).messages[0].content; ok(/WRONG \(Too far\) \| Sunlite/.test(w), "with the owner's reason");
const d0 = direct.length; await radarTick(db, {}, new Date("2027-01-04T10:00:00Z"), { client, getPolicy, getStocks }); await radarTick(db, {}, new Date("2027-01-10T18:35:00Z"), { client, getPolicy, getStocks });
ok(!direct.slice(d0).some(p => p.system.startsWith("You write a short list of extra checks")), "once a week, and only when there are new marks");
// limit
raw.prepare("INSERT INTO ai_use VALUES ('2027-01-05','Radar','claude-opus-5-5',1,1,2600000,0,0,0,0,0)").run();
raw.prepare("INSERT INTO items VALUES ('z','2027-01-05T09:00:00Z',?,'')").run(JSON.stringify({ title: "Copper again", seen: "2027-01-05T09:00:00Z", site: "ET", link: "l" }));
const n2 = sentReqs.length, L = t => radarTick(db, {}, new Date(t), { client, getPolicy, getStocks });
await L("2027-01-05T10:06:00Z"); await L("2027-01-05T11:06:00Z"); const S = await spent(db, new Date("2027-01-05T11:08:00Z"));
ok(sentReqs.length === n2 && S.today > 5 && (await radarFeed(db, {}, new Date("2027-01-05T11:08:00Z"))).money.capped, "past $5 nothing is sent");
ok((await radarAnswer(db, {}, "whatif", { text: "x" }, { client, t: new Date("2027-01-05T11:08:00Z") }))[1] === 429, "nor asked from the page");
await L("2027-01-05T18:42:00Z"); ok(sentReqs.length > n2, "the next day it goes on, nothing lost");
{ // descriptions: written once, checked at the end of each quarter or the night after a mistake is reported, readers only suggest
  const co = n => raw.prepare("SELECT cid, about, moves, checked FROM radar_co WHERE cid = ?").get(n), A = (w, b, t = at(300), c = client) => radarAnswer(db, {}, w, b, { client: c, t }), tick = t => radarTick(db, {}, new Date(t), { client, getPolicy, getStocks }), said = []; const plain0 = rev;
  ok(co(3).about.endsWith("; checked") && co(3).checked && raw.prepare("SELECT COUNT(*) AS n FROM radar_rev WHERE kind = 'first' AND st = 'saved'").get().n === 17, "every new company's description is written by itself, once");
  ok(sentReqs[0].params.system[0].text.includes("; checked"), "and before it is matched");
  ok((await A("suggest", { cid: 3, kind: "wrong", text: "It no longer <b>sells</b> GPUs" }))[1] === 200 && (await A("suggest", { cid: 4, kind: "add", text: "It also sells scrap" }))[1] === 200 && (await A("suggest", { cid: 999, text: "hello there" }))[1] === 400 && (await A("suggest", { cid: 3, text: "x" }))[1] === 400, "suggest a mistake or an addition");
  { const f = (await A("feed", {}))[0].cos, at = n => f.find(c => c.cid === n); ok(at(3).soon === 1 && !at(4).soon, "a reported mistake shows the next update as tonight, a missing fact doesn't"); }
  for (let i = 0; i < 5; i++) await A("suggest", { cid: 4, text: "again and again" }); ok(raw.prepare("SELECT COUNT(*) AS n FROM radar_sug WHERE cid = 4").get().n === 5, "five waiting at most for one company");
  rev = p => { said.push(p); return msg(JSON.stringify({ about: "Rents AI computers to startups and the government.", note: "GPU part corrected", sug: [{ n: 1, r: "yes" }, { n: 2, r: "no", w: "No source says so" }] })); };
  await tick("2026-12-22T21:30:00Z"); // 3 AM on the 23rd: suggested at 2:31 AM = after this midnight
  ok(!said.length, "a mistake waits for the coming midnight");
  await tick("2026-12-23T18:35:00Z"); const u = said[0]?.messages[0].content || "";
  ok(said.length === 1 && /1\. Something is wrong: It no longer sells GPUs/.test(u) && said[0].model === "claude-opus-5-5" && said[0].tools[0].name === "web_search", "that night it is checked on the web; an addition from one person waits");
  ok(co(3).about.startsWith("Rents AI") && raw.prepare("SELECT st FROM radar_sug WHERE cid = 3").get().st === "yes", "only that company is updated, and the Console sees what was used");
  const F3 = (await radarFeed(db, {}, new Date("2026-12-23T18:40:00Z"))).cos.find(c => c.cid === 3); ok(!("sug" in F3) && F3.checked.startsWith("2026-12-23"), "the page gets the date, never what became of a suggestion");
  raw.exec("INSERT INTO radar_sug (cid, who, kind, text, at) VALUES (4, 'b', 'add', 'two', '2026-12-23T10:00:00Z'), (4, 'c', 'add', 'three', '2026-12-23T10:00:00Z')"); await tick("2026-12-24T18:31:00Z");
  ok(said.length === 2 && /7\. /.test(said[1].messages[0].content) && raw.prepare("SELECT why FROM radar_sug WHERE cid = 4 AND st = 'no' ORDER BY id DESC").all().some(x => x.why === "No source says so"), "three people = checked that night, with every suggestion and the reason for a no");
  let [P1] = await A("profiles", {}); const r3 = P1.revs.find(r => r.cid === 3 && r.st === "saved" && r.kind === "wrong");
  ok(P1.cos.length === 17 && r3.old.endsWith("; checked") && r3.note === "GPU part corrected", "the Console sees old, new and why");
  await A("decide", { do: "undo", rid: r3.rid }); ok(co(3).about === r3.old && raw.prepare("SELECT st FROM radar_sug WHERE cid = 3").get().st === "no" && (await A("decide", { do: "undo", rid: r3.rid }))[1] === 400, "undo, once");
  await A("decide", { do: "edit", cid: 3, about: "My own words about it" }); ok(co(3).about === "My own words about it" && co(3).moves === null, "the owner's own words; what moves it is worked out again");
  const was5 = co(5).about; raw.prepare("INSERT INTO radar_rev (cid, at, kind, old, about, st) VALUES (5, 'x', 'first', ?, 'Rents AI computers, the waiting text.', 'wait')").run(was5);
  await tick("2026-12-24T18:40:00Z"); ok(co(5).about === "Rents AI computers, the waiting text." && !raw.prepare("SELECT 1 FROM radar_rev WHERE st = 'wait'").get(), "a text that waited for the owner goes in use by itself");
  const mine = co(3).about; raw.exec("DELETE FROM meta WHERE k = 'radar_long_v'"); await tick("2026-12-24T18:50:00Z");
  ok(RADAR_LONG.length === 17 && RADAR_LONG.every(([, x]) => x.length <= 1000) && raw.prepare("SELECT COUNT(*) AS n FROM radar_rev WHERE kind = 'long'").get().n === 17 && co(3).about.length > 700 && co(3).checked.startsWith("2026-12-24"), "the approved longer texts replace all 17, once");
  await tick("2026-12-24T18:51:00Z"); ok(raw.prepare("SELECT COUNT(*) AS n FROM radar_rev WHERE kind = 'long'").get().n === 17, "and never again");
  await A("decide", { do: "undo", rid: raw.prepare("SELECT MAX(rid) AS n FROM radar_rev WHERE cid = 3").get().n }); ok(co(3).about === mine, "with Undo");
  const n0 = raw.prepare("SELECT COUNT(*) AS n FROM radar_rev").get().n; let bad = 0;
  rev = p => { bad++; return msg("no idea"); }; const day = "2027-03-25T"; for (const h of ["06:00", "06:01", "06:10", "06:11", "06:20", "06:30", "06:40"]) await tick(day + h + ":00Z");
  ok(bad > 0 && bad <= 17 * 3 && raw.prepare("SELECT COUNT(*) AS n FROM radar_rev").get().n === n0, "an unreadable answer: three tries a day at most, nothing changed");
  rev = p => msg(JSON.stringify({ about: p.messages[0].content.match(/^Present description: (.*)$/m)[1], sug: [] })); for (let i = 0; i < 4; i++) await tick(`2027-03-26T06:0${i}:00Z`);
  ok(raw.prepare("SELECT COUNT(*) AS n FROM radar_rev WHERE kind = 'quarter' AND st = 'same'").get().n === 17 && co(3).about === "My own words about it", "after the quarter's last day everyone is checked once; right texts stay word for word");
  { const { lastQuarter } = await import("../worker/radar.js"), q = s => lastQuarter(new Date(s)); ok(q("2026-12-30T18:29:00Z") === "2026-09-30" && q("2026-12-30T18:31:00Z") === "2026-09-30" && q("2027-01-06T18:29:00Z") === "2026-09-30" && q("2027-01-06T18:31:00Z") === "2027-01-07" && q("2027-02-01T00:00:00Z") === "2027-01-07" && q("2027-12-31T00:00:00Z") === "2027-12-31" && q("2027-04-01T00:00:00Z") === "2027-03-31" && q("2027-07-05T00:00:00Z") === "2027-06-30", "the fixed dates: last day of each quarter, from midnight IST");
    const n = () => raw.prepare("SELECT COUNT(*) AS n FROM radar_rev WHERE kind = 'quarter'").get().n, n1 = n(); await tick("2027-03-30T18:29:00Z"); ok(n() === n1, "nothing the evening before"); for (let i = 1; i < 5; i++) await tick(`2027-03-30T18:3${i}:00Z`); ok(n() === n1 + 17, "31 March: everyone again, though checked five days before"); }
  const long = "A whole sentence here. ".repeat(250); rev = () => msg(JSON.stringify({ about: long })); const L5 = (await A("check", { cid: 5 }))[0]; ok(L5.about.length <= 4000 && L5.about.endsWith("here."), "too long: cut at a sentence end"); rev = plain0;
}
{ // the live database from before: the new columns are added
  const raw2 = new DatabaseSync(":memory:"), db2 = { all: async (q, ...p) => raw2.prepare(q).all(...p), run: async q => raw2.exec(q), batch: async l => l.forEach(([q, p]) => raw2.prepare(q).run(...p)) };
  raw2.exec("CREATE TABLE radar_co (cid INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, nk TEXT NOT NULL UNIQUE, place TEXT, about TEXT NOT NULL, moves TEXT, sig TEXT, ptries INTEGER NOT NULL DEFAULT 0, at TEXT NOT NULL); INSERT INTO radar_co (name, nk, about, at) VALUES ('Old', 'old', 'Makes old things', 'x')");
  radarSchemaReset(); await radarSchema(db2); radarSchemaReset(); await radarSchema(db2); raw2.exec("INSERT INTO radar_co (name, nk, about, at) VALUES ('New', 'new', 'Makes new things', 'x')");
  ok(raw2.prepare("SELECT checked, rtry FROM radar_co").all().length === 2, "the old database gets the new columns");
}
{ // a rare big shock: once for everyone, first news and turns only; the AI is told what was shown; "not a big shock" takes it off
  const { readShocks, readParams, notify, shocksShown } = await import("../worker/radar.js"), { EXAM, RULES, RULES_V, CHANGES } = await import("../worker/radar-rules.js");
  ok(RADAR_SYSTEM.includes(RULES) && [...Array(13)].every((_, i) => RULES.includes(`\n${i + 1}. `)) && CHANGES[0][1] === RULES_V, "all 13 rules are in the instructions, the list of changes is up to date");
  { const ids = new Set(EXAM.companies.map(c => c[0])), own = [...RADAR_SEED.map(c => c.name)]; ok(EXAM.stories.every(s => [...s.must, ...(s.may || [])].every(x => ids.has(x))) && !own.some(n => JSON.stringify(EXAM).includes(n)), "the exam names only its own made-up companies"); }
  const a = '{"m":[],"all":[{"s":1,"w":"All shops shut"},{"s":2,"w":"old rule"},{"s":9,"w":"x"},{"s":3}]}'; ok(JSON.stringify(readShocks(a, ["h:1", "policy:2", "h:3"])) === '[{"k":"h:1","w":"All shops shut"}]' && !readShocks('{"m":[]}', ["h:1"]).length && readMatches(a, ["h:1"], [1]).length === 0, "read from the answer; only news can be one");
  const T1 = Date.parse("2027-04-10T06:00:00Z"), D = m => new Date(T1 + m * 60e3), put = (k, m, title, ev) => { raw.prepare("INSERT INTO radar_story (k, src, day, t, title, site, link, st, ev) VALUES (?, 'h', '2027-04-10', ?, ?, 'ET', 'https://x.in/s', 'read', ?)").run(k, D(m).toISOString(), title, ev); raw.prepare("INSERT INTO radar_match (k, cid, w, c, r, at) VALUES (?, 0, 'Everything shuts', 'all', 2, 'x')").run(k); }, rung = async m => { const l = []; await notify(db, async x => l.push(...x), D(m)); return l; };
  put("h:s1", 0, "Lockdown from midnight", 9001); put("h:s2", 20, "Country to shut down", 9001); let r = await rung(30);
  ok(r.length === 1 && r[0].name === "Affects every company" && r[0].a === 1 && !(await rung(31)).length, "the bell rings once for it");
  const F1 = await radarFeed(db, {}, D(40)); ok(F1.all.length === 1 && F1.all[0].title === "Country to shut down" && F1.all[0].ks.length === 2 && !F1.events.some(e => e.id === 9001), "the page gets it once, on no company");
  const sh = await shocksShown(db, D(60)), p1 = readParams([{ src: "h", title: "x" }], [{ name: "A", about: "b" }], "", undefined, sh), p0 = readParams([{ src: "h", title: "x" }], [{ name: "A", about: "b" }]); ok(sh.length === 2 && p1.messages[0].content.startsWith("Shocks readers have already been shown:\n- 2027-04-10: Lockdown") && p1.system[0].text === p0.system[0].text && p0.messages[0].content.startsWith("Story 1"), "the AI is told what was shown, outside the remembered part");
  put("h:s3", 600, "Lockdown extended", 9001); ok((await rung(610)).length === 1 && (await radarFeed(db, {}, D(620))).all[0].title === "Lockdown extended", "a turn rings again and takes its place");
  ok(!(await radarFeed(db, {}, D(620 + 4 * 1440))).all.length, "after three days it is gone");
  ok((await radarAnswer(db, {}, "mark", { cid: 0, ks: ["h:s3"], v: 0, why: "Not a big shock" }, { t: D(630) }))[1] === 200 && (await radarAnswer(db, {}, "mark", { ks: ["h:s3"], v: 0 }))[1] === 400, "it can be marked wrong"); put("h:s4", 640, "Lockdown again", 9001);
  ok(!(await radarFeed(db, {}, D(650))).all.length && !(await rung(650)).length, "then nothing more of it shows or rings");
  raw.prepare("INSERT INTO items VALUES ('as', '2027-04-11T09:00:00Z', ?, '')").run(JSON.stringify({ title: "Asteroid strikes central India", seen: "2027-04-11T09:00:00Z", site: "ET", link: "https://x.in/as" }));
  for (const m of ["09:11", "09:51", "09:52", "09:54"]) await radarTick(db, { RADAR_DAY_USD: "99" }, new Date(`2027-04-11T${m}:00Z`), { client, getPolicy, getStocks, send: async l => bell.push(l) });
  const F9 = await radarFeed(db, {}, new Date("2027-04-11T09:55:00Z")); ok(F9.all.length === 1 && F9.all[0].w === "Business stops everywhere" && bell.flat().filter(x => /Asteroid/.test(x.title)).length === 1, "the whole way: story, AI, card and bell");
  const seen = []; await radarTick(db, { RADAR_DAY_USD: "99" }, new Date("2027-04-11T18:31:00Z"), { getPolicy, getStocks, client: { ...client, messages: { create: async p => { if (p.system.startsWith("You write a short list of extra checks")) seen.push(p.messages[0].content); return client.messages.create(p); } } } }); ok(seen.some(x => /WRONG \(Not a big shock\) \| Every company/.test(x)), "and the weekly guide learns from it");
  raw.exec("DELETE FROM radar_match WHERE cid = 0; DELETE FROM radar_story WHERE ev = 9001"); }
const wi = await radarAnswer(db, {}, "whatif", { text: "copper doubles" }, { client, t: at(300) }); ok(wi[0].m?.[0]?.cid, "What if");
await radarAnswer(db, {}, "remove", { cid: 1 }); ok((await radarFeed(db, {}, at(300))).cos.length === 16, "remove a company");
{ // companies are picked from the list
  const co = q => raw.prepare("SELECT * FROM radar_co WHERE " + q).get(), add = (b, m = 300) => radarAnswer(db, {}, "add", b, { t: at(m), getStocks }), count = async () => (await radarFeed(db, {}, at(300))).cos.length;
  ok(raw.prepare("SELECT COUNT(*) AS n FROM radar_co WHERE lid IS NOT NULL").get().n === 17, "the first 17 companies got their codes from the list");
  ok((await add({ cid: 1 }))[1] === 200 && await count() === 17, "Undo puts a company back");
  ok((await add({ companies: [{ name: "Typed Ltd", about: "x" }] }))[1] === 400 && (await add({ ids: ["INE999Z"] }))[1] === 400 && (await add({ ids: ["INE002A", "nope"] }))[1] === 400 && await count() === 17, "nothing typed in and no unknown code gets in");
  await add({ ids: ["INE694D", "INE158B"] }); ok(await count() === 17, "a company that is already here isn't made twice, also under a slightly different name");
  { // history belongs to everyone and is kept; nobody for 6 hours = no more reading, and the days until it is added again are a gap
    const { noteGone, oldRule } = await import("../worker/radar.js"), n = q => raw.prepare("SELECT COUNT(*) AS n FROM radar_match m JOIN radar_story s ON s.k = m.k WHERE " + q).get().n;
    const c = raw.prepare("SELECT m.cid FROM radar_match m JOIN radar_story s ON s.k = m.k WHERE s.src = 'policy' AND m.mark IS NULL AND m.cid IN (SELECT m2.cid FROM radar_match m2 JOIN radar_story s2 ON s2.k = m2.k WHERE s2.src != 'policy' AND m2.mark IS NULL) LIMIT 1").get().cid, me = `m.cid = ${c} AND `, others = n(`m.cid != ${c}`), marks = n(me + "m.mark IS NOT NULL"), pol = n(me + "s.src = 'policy'"), had = n(me + "s.src != 'policy' AND m.mark IS NULL");
    const seen = async m => (await radarFeed(db, {}, at(m), 0)).events.flatMap(e => e.m.filter(x => x.cid === c).map(x => x.k)), before = (await seen(300)).length, off = () => radarAnswer(db, {}, "remove", { cid: c });
    raw.prepare("INSERT INTO radar_follow (who, cid, at) VALUES ('other', ?, 'x')").run(c); await off(); await noteGone(db, at(301)); await noteGone(db, at(330)); ok(n(me + "s.src != 'policy' AND m.mark IS NULL") === had && !co("cid = " + c).gone, "someone else still follows it: the history stays");
    raw.prepare("DELETE FROM radar_follow WHERE cid = ?").run(c); await noteGone(db, at(331)); await noteGone(db, at(680));
    const { notify } = await import("../worker/radar.js"), day = iso(680).slice(0, 10); // what arrives in those 6 hours is read, but rings no bell
    for (let i = 0; i < 10; i++) raw.prepare("INSERT INTO radar_story (k, src, day, t, title, body, ev, st) VALUES (?, 'headline', ?, ?, 'Gap story', 'x', 9999, 'new')").run("gap" + i, day, iso(680));
    const last = raw.prepare("SELECT COALESCE(MAX(id), 0) AS n FROM radar_req").get().n, fail = async () => { throw new Error("not in this check"); };
    await radarTick(db, {}, at(680), { client: { messages: { create: fail }, batches: { create: fail, get: fail, results: fail } }, getPolicy, getStocks });
    ok(raw.prepare("SELECT ks, cids FROM radar_req WHERE id > ?").all(last).some(r => r.ks.includes('"gap0"') && JSON.parse(r.cids).includes(c)), "stories are still read for a company taken off less than 6 hours ago");
    raw.prepare("INSERT INTO radar_match (k, cid, w, a, at) VALUES ('gap0', ?, 'x', 1, ?)").run(c, iso(680)); let rang = 0; const ring = async l => { rang += l.filter(x => x.title === "Gap story").length; };
    await notify(db, ring, at(680)); ok(rang === 0, "but it doesn't ring the bell");
    raw.exec("DELETE FROM radar_match WHERE k LIKE 'gap%'; DELETE FROM radar_story WHERE k LIKE 'gap%'"); raw.prepare("DELETE FROM radar_req WHERE id > ?").run(last);
    await add({ cid: c }, 680); ok(had > 0 && (await seen(680)).length === before && !co("cid = " + c).gone && !co("cid = " + c).pol, "back within 6 hours: nothing lost, nothing read again");
    await off(); await noteGone(db, at(681)); await noteGone(db, at(1042)); ok(n(me + "s.src != 'policy' AND m.mark IS NULL") === had && n(me + "s.src = 'policy'") === pol && n(me + "m.mark IS NOT NULL") === marks && n(`m.cid != ${c}`) === others, "nobody for 6 hours: nothing is deleted");
    await radarTick(db, {}, at(1046), { client: { messages: { create: fail }, batches: { create: fail, get: fail, results: fail } }, getPolicy, getStocks }); ok(n(me + "s.src != 'policy' AND m.mark IS NULL") === had, "also after a whole round of the timer");
    for (let i = 0; i < 10; i++) raw.prepare("INSERT INTO radar_story (k, src, day, t, title, body, ev, st) VALUES (?, 'h', ?, ?, 'Gap story', 'x', 9999, 'new')").run("gap" + i, iso(1050).slice(0, 10), iso(1050));
    const last2 = raw.prepare("SELECT COALESCE(MAX(id), 0) AS n FROM radar_req").get().n; await radarTick(db, {}, at(1060), { client: { messages: { create: fail }, batches: { create: fail, get: fail, results: fail } }, getPolicy, getStocks });
    { const q = raw.prepare("SELECT ks, cids FROM radar_req WHERE id > ?").all(last2).filter(r => r.ks.includes('"gap0"')); ok(q.length && q.every(r => !JSON.parse(r.cids).includes(c)), "after 6 hours nothing is read for it any more, for the others it is"); }
    raw.exec("DELETE FROM radar_story WHERE k LIKE 'gap%'"); raw.prepare("DELETE FROM radar_req WHERE id > ?").run(last2);
    const about = co("cid = " + c).about, lid = co("cid = " + c).lid, sent = async m => (await radarFeed(db, {}, at(m), 0)).cos.find(x => x.cid === c); await add({ ids: [lid] }, 1500); const b = co("cid = " + c), s = await seen(1500);
    ok(!b.since && b.about === about && b.pol === 1 && b.polr > 0 && s.length === before && s.some(k => !k.startsWith("policy")), "added again later: everything we had shows again, same description");
    ok(JSON.stringify((await sent(1500)).gaps) === JSON.stringify([[iso(681 + 360), iso(1500)]]), "the gap runs from when the reading stopped to when it was added again: " + JSON.stringify((await sent(1500)).gaps));
    ok((await radarFeed(db, {}, at(1500), 0)).cos.filter(x => x.gaps).length === 1, "no other company has one");
    let bells = 0; await notify(db, async l => { bells += l.filter(x => x.name === b.name).length; }, at(1501)); ok(!bells, "old stories that show again don't ring the bell");
    const old = s.find(k => k.startsWith("policy")); raw.prepare("UPDATE radar_story SET body = NULL WHERE k = ?").run(old); ok(!(await seen(1500)).includes(old) && (await seen(1500)).length === s.length - 1, "a policy that has changed or left the tracker isn't shown when a company comes back");
    raw.prepare("DELETE FROM radar_gap WHERE cid = ?").run(c); ok((await seen(1500)).includes(old), "it stays for a company that was followed all along");
    await off(); await noteGone(db, at(1501)); await add({ cid: c }, 1501 + 359); ok(!(await sent(1860)).gaps, "off for under 6 hours: no gap"); await off(); await noteGone(db, at(1900)); await add({ cid: c }, 3000); await add({ cid: c }, 3001); await off(); await noteGone(db, at(3100)); await add({ ids: [lid] }, 9000);
    ok((await sent(9000)).gaps.map(g => g.join()).join(" ") === [[iso(3460), iso(9000)], [iso(2260), iso(3000)]].map(g => g.join()).join(" "), "two gaps, newest first; adding twice makes none");
    { // the switch from the old rule: only a company whose history was already deleted starts fresh
      raw.exec("BEGIN"); raw.prepare("DELETE FROM radar_gap").run(); await off(); raw.prepare("UPDATE radar_co SET gone = ? WHERE cid = ?").run(iso(9001), c); await oldRule(db, at(9400)); ok(!co("cid = " + c).since, "switch: a company that still has its history keeps it");
      raw.prepare("DELETE FROM radar_match WHERE cid = ? AND mark IS NULL AND k NOT LIKE 'policy%'").run(c); await oldRule(db, at(9300)); ok(!co("cid = " + c).since, "switch: not within the 6 hours");
      await oldRule(db, at(9400)); ok(co("cid = " + c).since === iso(9361), "switch: history gone = it starts where the old rule deleted it"); await add({ cid: c }, 9500); ok(!(await sent(9500)).gaps && (await seen(9500)).every(k => k.startsWith("policy")), "and no gap line with nothing behind it"); raw.exec("ROLLBACK"); }
    const { policyLook } = await import("../worker/radar.js"); ok(await policyLook(db, at(1502)) === 0 && co("cid = " + c).pol === 0, "and the same policies aren't paid for twice");
  }
  await add({ ids: ["INE018A"] }); const lt = co("lid = 'INE018A'"); ok(lt.name === "Larsen & Toubro" && lt.about === "" && lt.place === "India · NSE, BSE", "a new company is added with its name from the list"); ok(raw.prepare("SELECT GROUP_CONCAT(lid) AS l FROM radar_co WHERE pol = 1").get().l === "INE018A", "only it still needs the Policy page");
  raw.exec("INSERT INTO radar_follow (who, cid, at) SELECT 'other', cid, 'x' FROM radar_co WHERE lid = 'INE018A'"); await add({ ids: ["INE018A"] }); ok(raw.prepare("SELECT COUNT(*) AS n FROM radar_co WHERE lid = 'INE018A'").get().n === 1, "a second reader gets the same company");
  ok(!(await radarAnswer(db, {}, "whatif", { text: "x" }, { client: { messages: { create: async p => { ok(!JSON.stringify(p).includes("Larsen"), "a company without a description isn't sent to the matching AI yet"); return msg('{"m":[]}'); } } }, t: at(300) }))[0].error, "What if still answers");
  await radarTick(db, {}, new Date("2027-04-01T06:04:00Z"), { client, getPolicy, getStocks }); const l2 = co("lid = 'INE018A'"); ok(l2.about.includes("none yet") && l2.checked && l2.moves, "its first description is written at once, then what moves it");
  // a new name, a changed code, a company that left the list
  const list = SL.list.filter(r => r[0] !== "INE694D").map(r => r[0] === "INE018A" ? [r[0], "LTX Group", ...r.slice(2)] : r[0] === "INE255X" ? ["INE9ZZZ", ...r.slice(1)] : r);
  radarSchemaReset(); await radarSchema(db); const n = await syncListed(db, at(300), async () => ({ list }));
  ok(n === 2 && co("lid = 'INE018A'").name === "LTX Group" && /earlier called Larsen & Toubro/.test(raw.prepare("SELECT text FROM radar_sug WHERE who = 'list'").get().text), "a new name is taken over and Opus is told the old one");
  ok(co("lid = 'INE9ZZZ'").name === "MSTC" && co("name = 'Vadilal Industries'").lid === "INE694D", "a changed code is found by its symbol; a company that left the list stays");
  ok(await syncListed(db, at(300), async () => ({ list })) === 0, "nothing changed = nothing written");
}
{ // building the list
  const l = merge(readCsv("SYMBOL,NAME OF COMPANY, SERIES, ISIN NUMBER\nABB,ABB India Limited,EQ,INE117A01022\nABB-RE,\"ABB, rights\",EQ,INE117A20022\nGOLDETF,Gold ETF,EQ,INF117A01022"), readCsv("SYMBOL,NAME_OF_COMPANY,SERIES,ISIN_NUMBER,\nTINY,TINY FOODS LIMITED,ST,INE0AAA01010,"),
    [{ SCRIP_CD: "500002", Scrip_Name: "ABB India Ltd", GROUP: "A", ISIN_NUMBER: "INE117A01030", scrip_id: "ABB", Issuer_Name: "ABB INDIA LIMITED", Mktcap: "5" }, { SCRIP_CD: "1", Scrip_Name: "X", GROUP: "M ", ISIN_NUMBER: "INE0BBB01010", scrip_id: "X", Issuer_Name: "X Ltd.", Mktcap: "9" }], { INE0BBB: { name: "Xeta", also: "x corp" } });
  ok(JSON.stringify(l) === '[["INE0BBB","Xeta","","X","1","BSE SME","x corp"],["INE117A","ABB India","ABB","","500002","NSE, BSE"],["INE0AAA","Tiny Foods","TINY","","","NSE SME"]]', "one row per company, biggest first, no funds or rights, corrections win, a split changes nothing");
  ok(shown("HINDUSTHAN INSULATORS and INDUSTRIES LIMITED") === "Hindusthan Insulators and Industries" && refuse(l, 0) && refuse(SL.list, 7000) && !refuse(SL.list, SL.list.length), "a short or shrunken list is refused");
}
// small pieces
{ // a new monthly Policy file is read for the followed companies the same hour, once its short texts are there
  const P2 = structuredClone(P); let tag = "a", hi = {}; const rows = P2.sections.flatMap(x => x.blocks || []).flatMap(b => b.rows || []), get = async u => u.includes("highlights") ? hi : P2;
  const go = s => radarTick(db, {}, new Date(s), { getPolicy: get, getStocks, getTag: async () => tag }), N = () => raw.prepare("SELECT COUNT(*) AS n FROM radar_story WHERE src = 'policy' AND title LIKE '%Brand new scheme%'").get().n;
  await go("2027-04-10T06:00:00Z"); rows.find(r => r.c.length === 2).c = ["Brand new scheme", "200"]; await go("2027-04-10T06:10:00Z"); ok(N() === 0, "nothing published = the page isn't read again that day");
  tag = "b"; await go("2027-04-10T06:20:00Z"); ok(N() === 0, "a new file waits for its short texts"); hi = { [entryKey(["Brand new scheme", "200"], "")]: { s: "Short text." } };
  await go("2027-04-10T06:30:00Z"); const x = raw.prepare("SELECT body, st FROM radar_story WHERE title LIKE '%Brand new scheme%'").get(); ok(x?.body === "Short text." && x.st === "new", "then it is waiting for the AI, for every followed company");
  rows.find(r => r.c[0] === "Brand new scheme").c = ["Brand new scheme two", "300"]; tag = "c"; await go("2027-04-10T07:00:00Z"); await go("2027-04-10T08:50:00Z"); ok(N() === 1, "no short text yet"); await go("2027-04-10T09:10:00Z"); ok(N() === 2, "after two hours it goes out without");
  // dated by the update, not by the tracker's own date; a changed policy shows once, in its new version
  const q = (x, ...v) => raw.prepare(x).get(...v), n1 = q("SELECT k, day, t, link FROM radar_story WHERE title LIKE '%Brand new scheme two%'"); ok(n1.day === "2027-04-10" && n1.t === "2027-04-10T09:10:00.000Z", "a new policy is dated by the day the Policy page was updated");
  const cid = q("SELECT cid FROM radar_follow LIMIT 1").cid, put = k => { raw.prepare("UPDATE radar_story SET ev = 900000 + rowid WHERE k = ?").run(k); raw.prepare("INSERT INTO radar_event (ev, title, at) SELECT ev, title, t FROM radar_story WHERE k = ?").run(k); raw.prepare("INSERT INTO radar_match (k, cid, w, at) VALUES (?, ?, 'x', '2027-04-10T10:00:00.000Z')").run(k, cid); };
  const show = async () => (await radarFeed(db, {}, new Date("2027-04-10T10:00:00Z"), 30)).events.flatMap(e => e.s).filter(s => s.src === "policy");
  raw.prepare("INSERT INTO radar_story (k, src, day, t, title, site, link, body, st) VALUES ('policy:old', 'policy', '2027-04-01', '2027-04-01T06:00:00.000Z', 'Old wording', '', ?, NULL, 'done')").run(n1.link); put("policy:old");
  ok((await show()).some(s => s.k === "policy:old"), "an old version stays until the new one is matched"); put(n1.k); const l = await show();
  ok(l.some(s => s.k === n1.k && !s.base) && !l.some(s => s.k === "policy:old"), "then only the new version shows"); ok(l.filter(s => s.base).every(s => s.t < "2027"), "the first load is marked as having no day");
}
{ // Radar's own Claude key
  const { radarClient } = await import("../worker/radar.js"), used = [], bad = s => { const e = new Error("x"); e.status = s; throw e; };
  const make = code => key => ({ messages: { create: async () => used.push(key + " msg") }, batches: { create: async () => used.push(key + " batch"), get: async id => { used.push(key + " get"); if (key === "own" && id === "old") bad(code); return key; }, results: async () => key } });
  ok(radarClient({}, make()) === null, "no key = no AI"); await radarClient({ ANTHROPIC_API_KEY: "site" }, make()).batches.create(); await radarClient({ ANTHROPIC_API_KEY: "site", RADAR_ANTHROPIC_KEY: "own" }, make()).batches.create(); ok(used.join() === "site batch,own batch", "the site's key until Radar has its own");
  const both = code => radarClient({ ANTHROPIC_API_KEY: "site", RADAR_ANTHROPIC_KEY: "own" }, make(code)); ok(await both(404).batches.get("old") === "site" && await both(404).batches.get("new") === "own", "a batch sent before the change is still read with the old key");
  ok(await both(401).batches.get("old").catch(e => e.status) === 401, "a wrong key shows as an error, it isn't hidden");
}
ok(hlKey(["e", "", "x"]) === entryKey(["x"], ""), "policy fingerprint = policy/highlights.mjs"); ok(nameKey("Tata Steel Ltd.") === nameKey("tata steel limited"), "name match");
ok(jsonOf('a {"m":[1]} no wait {"m":[2]} done', "m").m[0] === 2 && jsonOf("none", "m") === null, "the last JSON counts");
ok(readMatches('{"m":[{"s":9,"n":1,"w":"x"},{"s":1,"n":1,"w":"y","c":"odd"}]}', ["k"], [5]).length === 1, "made-up numbers are dropped");
ok(policyStories(P)[1].title === "Copper mission: Part two" && policyStories(P).length === 2, "policy rows, without the how-to");
ok(signalLine(SERIES.find(s => s.id === "veh_2w"), [["2025-11-01", 100], ["2026-11-01", 90], ["2026-12-01", 5]], "2026-12").title.includes("down 10.0%"), "a running month is never compared");
ok(radarNote([{ name: "A", title: "T", w: "why" }]).title === "A: T" && radarNote([{ name: "A", title: "T" }, { name: "B", title: "U" }]).title === "2 new on your Radar" && !radarNote([]), "notification texts");
console.log(fails ? `\n${fails} FAILED` : "\nAll Radar checks passed"); process.exit(fails ? 1 : 0);
