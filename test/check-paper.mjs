// Today's paper (worker/paper.js): Mint edition reader on a made-up e-paper built from the 18 Dec sample, the timer's
// schedule (05:00 IST, retries, give-up at noon, earlier days), clean-up rules, the AI steps and the /paper answer.
// node:sqlite, no network.
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { paperTick, paperAnswer, paperStatus, paperSchemaReset, mintPages, cleanStory, realHead, sectionName, matchFeed, makeBrief, etPrint, pairPapers, ET_PRINT } from "../worker/paper.js";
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
// ET's real Print Edition page of 20 Dec (trimmed), re-dated to the day asked for.
const etSample = readFileSync(new URL("../tools/paper/et-print-2026-12-20.html", import.meta.url), "utf8");
const MON = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const etPage = day => { const [y, m, d] = day.split("-"); return etSample.replaceAll("2026/dec/20", `${y}/${MON[+m - 1]}/${+d}`).replaceAll("dropdownvale=2026-12-20", "dropdownvale=" + day); };
function fakeMint(days, etDays = []) {
  const calls = [];
  const fetchIt = async (url, kind) => {
    calls.push(url);
    if (url === ET_PRINT) { const d = etDays.at(-1); return d ? etPage(d) : etPage("2000-01-01"); } // not out = the page still shows another day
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
  return { fetchIt, calls };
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
  let log = await paperTick(db, {}, at("2026-12-18", "04:50"), { fetchIt: m.fetchIt });
  ok(!m.calls.some(u => u.includes("date=2026-12-18")), "2 before 05:00 IST today's edition isn't asked");
  const before = m.calls.length;
  let ticks = 0;
  for (let mm = 0; mm < 30; mm++) {
    log = await paperTick(db, {}, at("2026-12-18", `05:${String(mm).padStart(2, "0")}`), { fetchIt: m.fetchIt }); ticks++;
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
  ok(a.bs === undefined, "2 no Business Standard link (owner: needs a login)");
  const n = m.calls.length;
  await paperTick(db, {}, at("2026-12-18", "05:40"), { fetchIt: m.fetchIt });
  ok(!m.calls.slice(n).some(u => u.includes("2026-12-18")), "2 a finished edition is never read again");
}

// 3. Not out yet → retry every 10 min, give up at noon; a past day without a paper = none
{
  const db = freshDb(), m = fakeMint(["2026-12-17"]);
  await paperTick(db, {}, at("2026-12-18", "05:00"), { fetchIt: m.fetchIt });
  const asked = () => m.calls.filter(u => u.includes("date=2026-12-18")).length;
  ok(asked() === 1, "3 asked once at 05:00");
  await paperTick(db, {}, at("2026-12-18", "05:04"), { fetchIt: m.fetchIt });
  ok(asked() === 1, "3 not asked again within 10 minutes");
  await paperTick(db, {}, at("2026-12-18", "05:10"), { fetchIt: m.fetchIt });
  ok(asked() === 2, "3 asked again after 10 minutes");
  await paperTick(db, {}, at("2026-12-18", "12:01"), { fetchIt: m.fetchIt });
  const ed = (await db.all("SELECT state FROM paper_ed WHERE day = '2026-12-18'"))[0];
  ok(ed.state === "none", "3 given up at noon");
  // Meanwhile the earlier days were read: 17 Dec exists, 16 Dec doesn't.
  for (let i = 0; i < 40; i++) await paperTick(db, {}, new Date(at("2026-12-18", "12:05").getTime() + i * 60e3), { fetchIt: m.fetchIt });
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
  for (let mm = 0; mm < 30; mm++) await paperTick(db, {}, at("2026-12-18", `05:${String(mm).padStart(2, "0")}`), { fetchIt: m.fetchIt });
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
    const text = body.messages[0].content;
    if (body.system[0].text.includes("story card")) return { content: [{ type: "text", text: "{}" }] }; // summaries: tested in 6
    asked.push(body);
    if (body.system[0].text.includes("match")) {
      const ans = {}; for (const m2 of text.matchAll(/^(\d+)\. (.*)$/gm)) ans[m2[1]] = /SpiceJet suitor/.test(m2[2]) || /Trail of flops/.test(m2[2]) ? "a" : 0;
      return { content: [{ type: "text", text: JSON.stringify(ans) }] };
    }
    return { content: [{ type: "text", text: JSON.stringify(["One.", "Two.", "Three.", "Four.", "Five."]) }] };
  } } };
  await paperTick(db, {}, at("2026-12-18", "06:00"), { fetchIt: m.fetchIt, client });
  await paperTick(db, {}, at("2026-12-18", "06:01"), { fetchIt: m.fetchIt, client });
  const a = await paperAnswer(db, {});
  const s = a.papers[0].stories.find(x => x.id === lead.id);
  ok(s.f && s.f.s === "ET" && s.f.t === "2026-12-17T12:01:00Z", "4 lead story marked 'on MKT Flash first' with the time we saw it");
  ok(a.papers[0].stories.filter(x => x.f).length >= 1, "4 matched stories carry f");
  ok(!JSON.stringify(asked[0]).includes("Sensex closes flat"), "4 headlines older than 36 h aren't candidates");
  ok(JSON.stringify(a.papers[0].brief) === JSON.stringify(["One.", "Two.", "Three.", "Four.", "Five."]), "4 brief stored");
  const calls = asked.length;
  await paperTick(db, {}, at("2026-12-18", "06:02"), { fetchIt: m.fetchIt, client });
  ok(asked.length === calls, "4 AI runs once per edition");
  const stt = await paperStatus(db);
  ok(stt.editions.length >= 1 && stt.onFeed.length === 1, "4 status lists editions and matches");
}

// 5. ET: the public Print Edition page (headline + standfirst + free article link), today only
{
  const r = etPrint(etPage("2026-12-18"), "2026-12-18");
  const n = r.reduce((a, s) => a + s.stories.length, 0);
  ok(r && r[0].sec === "Front Page" && r[0].stories[0].h.startsWith("Creators Flip the Script") && r[0].stories[0].size === 40, "5 sections in order, lead story first and biggest");
  ok(r[1].stories[0].k?.startsWith("Tiger Global-backed battery-swapping"), "5 standfirst found even with a picture between");
  ok(!r.some(s => /reader engagement/i.test(s.sec)), "5 paid-for section left out");
  ok(n >= 50 && r.every(s => s.stories.every(x => /articleshow\/\d+\.cms$/.test(x.l))), "5 every story links to its free ET article (" + n + ")");
  ok(etPrint(etPage("2026-12-17"), "2026-12-18") === null, "5 page showing another day = not out");
  const db = freshDb(), m = fakeMint(["2026-12-18"], []);
  await paperTick(db, {}, at("2026-12-18", "05:00"), { fetchIt: m.fetchIt });
  await paperTick(db, {}, at("2026-12-18", "05:05"), { fetchIt: m.fetchIt });
  ok(m.calls.filter(u => u === ET_PRINT).length === 1, "5 not out: asked once, not again within 10 min");
  await paperTick(db, {}, at("2026-12-18", "05:10"), { fetchIt: m.fetchIt });
  ok(m.calls.filter(u => u === ET_PRINT).length === 2, "5 asked again after 10 min");
  await paperTick(db, {}, at("2026-12-18", "12:00"), { fetchIt: m.fetchIt });
  ok((await db.all("SELECT state FROM paper_ed WHERE paper = 'et'"))[0].state === "none", "5 given up at noon");
  const db2 = freshDb(), m2 = fakeMint(["2026-12-18"], ["2026-12-18"]);
  for (let mm = 0; mm < 30; mm++) await paperTick(db2, {}, at("2026-12-18", `05:${String(mm).padStart(2, "0")}`), { fetchIt: m2.fetchIt });
  ok(m2.calls.filter(u => u === ET_PRINT).length === 1, "5 out: one request for the whole day");
  const a = await paperAnswer(db2, {});
  ok(a.papers.map(p => p.paper).join() === "mint,et", "5 answer: Mint first, then ET");
  const et = a.papers[1];
  ok(et.stories[0].h.startsWith("Creators Flip") && /economictimes\.indiatimes\.com\/.*articleshow/.test(et.stories[0].l) && !et.stories[0].web, "5 ET story opens its ET article");
  // Mint ↔ ET pairing (made-up pair)
  await db2.batch([["UPDATE paper_story SET h = ?, k = ? WHERE paper = 'et' AND id = ?", ["SpiceJet suitor pitches €3 billion rescue for the airline", "Laxmi Prasad's plan", et.stories[1].id]]]);
  const lead = a.papers[0].stories.find(s => /SpiceJet|Trail of flops/.test(s.h)) || a.papers[0].stories[0];
  await db2.batch([["UPDATE paper_story SET h = ? WHERE paper = 'mint' AND id = ?", ["SpiceJet suitor Laxmi Prasad pitches rescue for airline", lead.id]]]);
  const asked = [];
  const client = { messages: { create: async body => {
    if (body.system[0].text.includes("story card")) return { content: [{ type: "text", text: "{}" }] };
    asked.push(body.system[0].text.slice(0, 80));
    const text = body.messages[0].content, ans = {};
    for (const x of text.matchAll(/^(\d+)\. (.*)$/gm)) ans[x[1]] = /SpiceJet suitor/.test(x[2]) ? "a" : 0;
    return { content: [{ type: "text", text: body.system[0].text.includes("5-line") ? '["a","b","c","d","e"]' : JSON.stringify(ans) }] };
  } } };
  for (let mm = 0; mm < 6; mm++) await paperTick(db2, {}, at("2026-12-18", `06:0${mm}`), { fetchIt: m2.fetchIt, client });
  const b = await paperAnswer(db2, {});
  ok(b.papers[0].stories.find(s => s.id === lead.id).dup === "et:" + et.stories[1].id, "5 the same story in both papers: Mint's carries dup = ET's");
  ok(asked.filter(x => x.includes("two Indian business newspapers")).length === 1, "5 pairing asked once");
  ok(asked.filter(x => x.includes("5-line")).length === 1 && JSON.stringify(b.papers[1].brief) === "[]", "5 one brief (Mint's), none made for ET");
  ok(/stories in \d+ sections/.test((await paperStatus(db2)).paper_et || ""), "5 status shows the ET read");
}
// 6. AI summaries (Haiku): the whole text is read, summarised in groups, then wiped; ET from its free article
{
  const db = freshDb(), m = fakeMint(["2026-12-18"], ["2026-12-18"]);
  for (let mm = 0; mm < 30; mm++) await paperTick(db, {}, at("2026-12-18", `05:${String(mm).padStart(2, "0")}`), { fetchIt: m.fetchIt });
  const kept = (await db.all("SELECT COUNT(*) AS n FROM paper_story WHERE paper = 'mint' AND txt IS NOT NULL"))[0].n;
  ok(kept > 30, `6 Mint's whole text kept for the AI while reading (${kept})`);
  { const a0 = await paperAnswer(db, {}); ok(!JSON.stringify(a0).includes('"txt"') && a0.papers[0].stories.every(s => Object.values(s).every(v => typeof v !== "string" || v.length <= 700)), "6 the whole text is never in the answer"); }
  const sumAsks = [], articles = [], batches = new Map(); let direct = 0;
  const answer = body => {
    const text = body.messages[0].content; sumAsks.push(text);
    const ans = {};
    for (const x of text.matchAll(/^### (\d+)\nHeadline: (.*)$/gm)) ans[x[1]] = /Trail of flops/.test(x[2]) ? "SKIP" : `Summary of ${x[2]}: the key numbers, who is involved and what comes next for investors, written in plain words.`;
    return { content: [{ type: "text", text: JSON.stringify(ans) }] };
  };
  let cutOff = 0; // the first answer is cut off after 3 stories (hit the length limit): the rest must be asked again
  const answer0 = answer, cutAnswer = body => { const r = answer0(body); if (cutOff++) return r; const t = r.content[0].text, at = t.indexOf('"4":'); return { content: [{ type: "text", text: at > 0 ? t.slice(0, at + 40) : t }] }; };
  const client = {
    messages: { create: async body => {
      const sys = body.system[0].text;
      if (!sys.includes("story card")) return { content: [{ type: "text", text: sys.includes("5-line") ? '["a","b","c","d","e"]' : "{}" }] };
      direct++; return answer(body);
    } },
    batches: {
      create: async reqs => { const id = "msgbatch_" + (batches.size + 1); batches.set(id, { reqs, polls: 0 }); return { id }; },
      get: async id => { const b = batches.get(id); b.polls++; return b.polls < 2 ? { processing_status: "in_progress" } : { processing_status: "ended", results_url: "u:" + id }; },
      results: async url => batches.get(url.slice(2)).reqs.map(r => JSON.stringify({ custom_id: r.custom_id, result: r.custom_id === "g1" && !batches.get(url.slice(2)).failedOnce++ ? { type: "errored" } : { type: "succeeded", message: cutAnswer(r.params) } })).join("\n"),
    },
  };
  const readArticle = async url => { articles.push(url); return articles.length % 4 === 0 ? "" : "ET article text. ".repeat(60); };
  for (let i = 0; i < 40; i++) await paperTick(db, {}, new Date(at("2026-12-18", "06:00").getTime() + i * 60e3), { fetchIt: m.fetchIt, client, readArticle });
  const a = await paperAnswer(db, {}), mint = a.papers[0].stories, et = a.papers[1].stories;
  ok(sumAsks.length > 0 && sumAsks.every(t => (t.match(/^### \d+$/gm) || []).length <= 10), `6 summaries asked in groups of ≤10 (${sumAsks.length} requests)`);
  ok(direct === 0 && batches.size >= 1 && batches.size <= 6, `6 all through the half-price batch mode (${batches.size} batches, 0 direct calls)`);
  ok(mint.filter(s => s.s).length >= mint.length - 2 && mint.every(s => !s.s || s.s.startsWith("Summary of")), `6 Mint stories summarised (${mint.filter(s => s.s).length}/${mint.length})`);
  ok(!mint.find(s => /Trail of flops/.test(s.h))?.s, "6 SKIP = no summary, the card keeps the opening");
  ok((await db.all("SELECT COUNT(*) AS n FROM paper_story WHERE txt IS NOT NULL"))[0].n === 0, "6 whole texts wiped once summarised");
  ok(et.filter(s => s.s).length > et.length / 2 && articles.every(u => /economictimes\.indiatimes\.com/.test(u)), `6 ET summarised from its free articles (${et.filter(s => s.s).length}/${et.length})`);
  { // 22 Dec: stories left empty by cut-off answers are asked again once (v3), and a layout name isn't a headline
    const [h, o] = realHead("Delhi Economy & Policy 001 B-StoryJ", "Govt to table bill to raise FDI limit in PSBs to 49% New Delhi: The government is set to act.");
    ok(h === "Govt to table bill to raise FDI limit in PSBs to 49%" && o.startsWith("New Delhi: The"), "6 layout name replaced by the real headline");
    ok(realHead("A normal headline", "x")[0] === "A normal headline", "6 normal headlines untouched");
  }
  const per = {}; for (const u of articles) per[u] = (per[u] || 0) + 1;
  ok(Math.max(...Object.values(per)) <= 2, "6 an unreadable article is tried at most twice");
  { // v3 (once): empty ones of the last days are asked again
    await db.batch([["UPDATE paper_story SET s = '' WHERE paper = 'mint' AND id IN (SELECT id FROM paper_story WHERE paper = 'mint' AND s <> '' LIMIT 4)", []], ["UPDATE meta SET v = '2' WHERE k = 'paper_sum_v'", []]]);
    for (let i = 0; i < 40; i++) await paperTick(db, {}, new Date(at("2026-12-18", "06:42").getTime() + i * 15e3 * 2), { fetchIt: m.fetchIt, client, readArticle });
    const left = (await paperAnswer(db, {})).papers[0].stories.filter(s => !s.s).length;
    ok(left <= 1, `6 v3: stories left without a summary are redone (${left} left)`);
  }
  const n = sumAsks.length;
  await paperTick(db, {}, at("2026-12-18", "07:00"), { fetchIt: m.fetchIt, client, readArticle });
  ok(sumAsks.length === n, "6 nothing asked again once done");
  { // direct mode (PAPER_BATCH = "0") still works
    await db.batch([["UPDATE paper_story SET s = NULL, txt = 'Some story text. ' || h WHERE paper = 'mint' AND id IN (SELECT id FROM paper_story WHERE paper = 'mint' LIMIT 3)", []]]);
    await paperTick(db, { PAPER_BATCH: "0" }, at("2026-12-18", "07:01"), { fetchIt: m.fetchIt, client, readArticle });
    ok(direct === 1 && (await db.all("SELECT COUNT(*) AS n FROM paper_story WHERE txt IS NOT NULL"))[0].n === 0, "6 PAPER_BATCH=0: one direct call");
  }
  const stt = (await paperStatus(db)).summaries;
  ok(stt.length === 2 && stt.every(r => r.done > 0), "6 status counts summaries per paper: " + JSON.stringify(stt));
}
console.log(fails ? `${fails} FAILED` : "all paper checks passed");
process.exit(fails ? 1 : 0);
