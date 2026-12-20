// Today's paper (worker/paper.js): Mint edition reader on a made-up e-paper built from the 18 Dec sample, the timer's
// schedule (05:00 IST, retries, give-up at noon, earlier days), clean-up rules, the AI steps and the /paper answer.
// node:sqlite, no network.
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { paperTick, paperAnswer, paperStatus, paperSchemaReset, mintPages, cleanStory, sectionName, matchFeed, makeBrief } from "../worker/paper.js";
let fails = 0;
const ok = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) fails++; };
const nodeDb = raw => ({
  all: async (sql, ...p) => raw.prepare(sql).all(...p).map(r => ({ ...r })),
  run: async sql => { raw.exec(sql); },
  batch: async stmts => { raw.exec("BEGIN"); try { for (const [sql, p] of stmts) raw.prepare(sql).run(...p); raw.exec("COMMIT"); } catch (e) { raw.exec("ROLLBACK"); throw e; } },
});
const freshDb = () => { paperSchemaReset(); return nodeDb(new DatabaseSync(":memory:")); };

// --- a made-up Mint built from the real 18 Dec sample ---
const sample = JSON.parse(readFileSync(new URL("../tools/paper/sample-2026-12-18.json", import.meta.url)));
function fakeMint(days) {
  const calls = [];
  const fetchIt = async (url, kind) => {
    calls.push(url);
    const u = new URL(url);
    if (u.pathname.startsWith("/edition/")) {
      const day = u.searchParams.get("date");
      const real = days.includes(day) ? day : days[days.length - 1]; // the site shows the newest edition for a missing day
      const pages = sample.pages.map(p => ({ pageNumber: p.n, section: `abc_${p.section}_5`, supplement: p.supplement, pageId: `LM_MUMBAI_${p.section}_P${String(p.n).padStart(3, "0")}_${real.replace(/-/g, "")}` }));
      return `<html><script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps: { edition: { pages } } } })}</script></html>`;
    }
    if (u.pathname.endsWith("getingRectangleObject")) {
      const pid = u.searchParams.get("pageid"), n = +pid.match(/_P(\d+)_/)[1], p = sample.pages.find(x => x.n === n);
      return p.stories.filter(s => !s.error).flatMap(s => {
        const side = Math.sqrt(s.area / 100) * 1000;
        const r = { ObjectType: "Story", Storyid: pid + "|" + s.id, rect_left: 0, rect_top: s.top * 10, rect_right: side, rect_bottom: s.top * 10 + side, PageWidth: 1000, PageHeight: 1000 };
        return [r, { ...r, ObjectType: "Picture" }, r]; // a picture box and a repeated box are skipped
      });
    }
    if (u.pathname.endsWith("getstorydetail")) {
      const [pid, sid] = u.searchParams.get("Storyid").split("|"), n = +pid.match(/_P(\d+)_/)[1];
      const s = sample.pages.find(x => x.n === n).stories.find(x => x.id === sid);
      const body = (s.open + " " + "word ".repeat(Math.max(0, s.words - s.open.split(" ").length))).trim();
      return { headline: s.h, HeadKicker: s.k, Byline: s.by, body: `<p>${body}</p>`, LinkedUrl: s.linked };
    }
    throw new Error("unexpected " + url);
  };
  return { fetchIt, calls, fetchEt: async () => { calls.push("ET"); return new Response("Request blocked", { status: 403 }); } };
}
const at = (day, hhmm) => new Date(`${day}T${hhmm}:00+05:30`);

// 1. Small pieces
ok(sectionName("ECONOMYPOLICY") === "Economy & Policy" && sectionName("FRONT") === "Front page" && sectionName("SOMETHING_NEW2") === "Something new", "1 section names");
ok(mintPages("<html>nothing</html>", "2026-12-18") === null, "1 page without data = not out");
{
  const c = cleanStory({ headline: "Power banks face new rules", HeadKicker: "", Byline: "Dhirendra Kumar",
    body: "<p>Dhirendra Kumar dhirendra.kumar@livemint.com New Delhi P ower banks sold in India will need a new safety mark from next year, the government said on Wednesday. " + "more ".repeat(80) + "</p>" },
    { Storyid: "X_ART_001", rect_left: 0, rect_top: 0, rect_right: 500, rect_bottom: 500, PageWidth: 1000, PageHeight: 1000 });
  ok(c && c.o.startsWith("Power banks sold in India"), "1 byline + email + city cut, drop-cap joined: " + (c && c.o.slice(0, 40)));
  ok(c && c.a === 25 && c.o.length <= 425, "1 area 25% and opening kept short");
  ok(cleanStory({ headline: "", HeadKicker: "Cancer vaccines hit production hurdlesuP12", body: "" }, { Storyid: "Y_ART_001" }) === null, "1 front-page teaser dropped");
  ok(cleanStory({ headline: "x", body: "w ".repeat(100) }, { Storyid: "Y_LAY_001" }) === null, "1 layout box dropped");
}

// 2. Today's edition, read over several minutes
{
  const db = freshDb(), m = fakeMint(["2026-12-18"]);
  let log = await paperTick(db, {}, at("2026-12-18", "04:50"), { fetchIt: m.fetchIt, fetchEt: m.fetchEt });
  ok(!m.calls.some(u => u.includes("date=2026-12-18")), "2 before 05:00 IST today's edition isn't asked");
  const before = m.calls.length;
  let ticks = 0;
  for (let mm = 0; mm < 30; mm++) {
    log = await paperTick(db, {}, at("2026-12-18", `05:${String(mm).padStart(2, "0")}`), { fetchIt: m.fetchIt, fetchEt: m.fetchEt }); ticks++;
    if (/done/.test(log.mint || "")) break;
  }
  ok(/done/.test(log.mint), `2 edition done after ${ticks} minutes: ${log.mint}`);
  const perTick = (m.calls.length - before) / ticks;
  ok(perTick <= 51, `2 polite: ≤50 requests a minute (avg ${perTick.toFixed(1)})`);
  const a = await paperAnswer(db, {});
  const st = a.papers[0]?.stories || [];
  ok(a.day === "2026-12-18" && a.papers.length === 1 && a.papers[0].name === "Mint", "2 answer has Mint for 18 Dec");
  ok(st.length >= 40 && st.length <= 120, `2 ${st.length} stories kept`);
  ok(!st.some(s => /JACKET|FLAP/.test(s.sec)) && !st.some(s => s.p < 5), "2 advert wrap pages left out");
  ok(st[0].sec === "Front page" && st[0].p === 5, "2 deck starts on the front page");
  const fp = st.filter(s => s.p === 5);
  ok(fp.every((s, i) => !i || fp[i - 1].a >= s.a), "2 biggest story first within a page");
  ok(new Set(st.map(s => s.h.toLowerCase())).size === st.length, "2 no headline twice");
  ok(st.every(s => s.l === `https://epaper.livemint.com/edition/mumbai?date=2026-12-18&page=${s.p}`), "2 every story links to its e-paper page");
  ok(st.every(s => !s.o || s.o.length <= 425), "2 openings short (never the whole story)");
  ok(!st.some(s => /uP\d+$/.test(s.h) || /New-Story/.test(s.h)), "2 junk headlines cleaned");
  ok(a.bs.includes("business-standard"), "2 BS link-out included");
  const n = m.calls.length;
  await paperTick(db, {}, at("2026-12-18", "05:40"), { fetchIt: m.fetchIt, fetchEt: m.fetchEt });
  ok(!m.calls.slice(n).some(u => u.includes("2026-12-18")), "2 a finished edition is never read again");
}

// 3. Not out yet → retry every 10 min, give up at noon; a past day without a paper = none
{
  const db = freshDb(), m = fakeMint(["2026-12-17"]);
  await paperTick(db, {}, at("2026-12-18", "05:00"), { fetchIt: m.fetchIt, fetchEt: m.fetchEt });
  const asked = () => m.calls.filter(u => u.includes("date=2026-12-18")).length;
  ok(asked() === 1, "3 asked once at 05:00");
  await paperTick(db, {}, at("2026-12-18", "05:04"), { fetchIt: m.fetchIt, fetchEt: m.fetchEt });
  ok(asked() === 1, "3 not asked again within 10 minutes");
  await paperTick(db, {}, at("2026-12-18", "05:10"), { fetchIt: m.fetchIt, fetchEt: m.fetchEt });
  ok(asked() === 2, "3 asked again after 10 minutes");
  await paperTick(db, {}, at("2026-12-18", "12:01"), { fetchIt: m.fetchIt, fetchEt: m.fetchEt });
  const ed = (await db.all("SELECT state FROM paper_ed WHERE day = '2026-12-18'"))[0];
  ok(ed.state === "none", "3 given up at noon");
  // Meanwhile the earlier days were read: 17 Dec exists, 16 Dec doesn't.
  for (let i = 0; i < 40; i++) await paperTick(db, {}, new Date(at("2026-12-18", "12:05").getTime() + i * 60e3), { fetchIt: m.fetchIt, fetchEt: m.fetchEt });
  const eds = Object.fromEntries((await db.all("SELECT day, state FROM paper_ed")).map(r => [r.day, r.state]));
  ok(eds["2026-12-17"] === "done", "3 earlier day read: 17 Dec done");
  ok(eds["2026-12-16"] === "none", "3 a day without a paper = none (not read)");
  const a = await paperAnswer(db, {});
  ok(a.day === "2026-12-17" && a.days.length === 1, "3 newest finished day is the default");
  ok((await paperAnswer(db, { d: "2026-12-16" })).papers.length === 0, "3 asking a day without a paper = empty");
}

// 4. AI: on our feed first + brief
{
  const db = freshDb(), m = fakeMint(["2026-12-18"]);
  for (let mm = 0; mm < 30; mm++) await paperTick(db, {}, at("2026-12-18", `05:${String(mm).padStart(2, "0")}`), { fetchIt: m.fetchIt, fetchEt: m.fetchEt });
  await db.run("CREATE TABLE IF NOT EXISTS items (id TEXT PRIMARY KEY, published TEXT NOT NULL, json TEXT NOT NULL, text TEXT NOT NULL)");
  const lead = (await paperAnswer(db, {})).papers[0].stories.find(s => /Trail of flops/.test(s.h));
  const feed = [
    { id: "a1", title: "SpiceJet suitor Laxmi Prasad pitches €3 billion rescue plan", site: "ET", link: "https://et/1", published: "2026-12-17T12:00:00Z", seen: "2026-12-17T12:01:00Z" },
    { id: "a2", title: "SpiceJet shares fall 3% in early trade", site: "CNBC", link: "https://c/2", published: "2026-12-17T04:00:00Z", seen: "2026-12-17T04:00:30Z" },
    { id: "a3", title: "Sensex closes flat", site: "BS", link: "https://bs/3", published: "2026-12-10T12:00:00Z" },
  ];
  await db.batch(feed.map(f => ["INSERT INTO items (id, published, json, text) VALUES (?, ?, ?, ?)", [f.id, f.published, JSON.stringify(f), f.title]]));
  const asked = [];
  const client = { messages: { create: async body => {
    asked.push(body);
    const text = body.messages[0].content;
    if (body.system[0].text.includes("match")) {
      const ans = {}; for (const m2 of text.matchAll(/^(\d+)\. (.*)$/gm)) ans[m2[1]] = /SpiceJet suitor/.test(m2[2]) || /Trail of flops/.test(m2[2]) ? "a" : 0;
      return { content: [{ type: "text", text: JSON.stringify(ans) }] };
    }
    return { content: [{ type: "text", text: JSON.stringify(["One.", "Two.", "Three.", "Four.", "Five."]) }] };
  } } };
  await paperTick(db, {}, at("2026-12-18", "06:00"), { fetchIt: m.fetchIt, fetchEt: m.fetchEt, client });
  await paperTick(db, {}, at("2026-12-18", "06:01"), { fetchIt: m.fetchIt, fetchEt: m.fetchEt, client });
  const a = await paperAnswer(db, {});
  const s = a.papers[0].stories.find(x => x.id === lead.id);
  ok(s.f && s.f.s === "ET" && s.f.t === "2026-12-17T12:01:00Z", "4 lead story marked 'on MKT Flash first' with the time we saw it");
  ok(a.papers[0].stories.filter(x => x.f).length >= 1, "4 matched stories carry f");
  ok(!JSON.stringify(asked[0]).includes("Sensex closes flat"), "4 headlines older than 36 h aren't candidates");
  ok(JSON.stringify(a.papers[0].brief) === JSON.stringify(["One.", "Two.", "Three.", "Four.", "Five."]), "4 brief stored");
  const calls = asked.length;
  await paperTick(db, {}, at("2026-12-18", "06:02"), { fetchIt: m.fetchIt, fetchEt: m.fetchEt, client });
  ok(asked.length === calls, "4 AI runs once per edition");
  const stt = await paperStatus(db);
  ok(m.calls.filter(u => u === "ET").length === 2 && /403/.test(stt.paper_et || ""), "4 ET checked once after a deploy + once an hour (at :07), answer kept for status");
  ok(stt.editions.length >= 1 && stt.onFeed.length === 1, "4 status lists editions and matches");
}
console.log(fails ? `${fails} FAILED` : "all paper checks passed");
process.exit(fails ? 1 : 0);
