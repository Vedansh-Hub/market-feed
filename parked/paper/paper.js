// Today's paper (20 Dec, owner, "Newspaper feature"; design Q "swipe deck" + 10 extras, owner: "all").
// The Mumbai edition of Mint (ET to follow once it can be read from Cloudflare), shown in OUR design at /paper:
// headline, standfirst and the opening lines only, every story linking back to the publisher's e-paper page.
// Business Standard needs a login: the page only links to it.
//
//   Worker's minute timer → Mint's public e-paper JSON (page list → story boxes → story) → D1 tables
//   paper_ed (one row per paper + day) and paper_story (one row per story) in the archive's database →
//   Claude Haiku: (1) which stories were already on our live feed ("On MKT Flash at 6:42 PM yesterday"),
//   (2) a 5-line morning brief → GET /paper → docs/paper.html
//
// Mint's e-paper (no login; probed 20 Dec from GitHub):
//   edition  https://epaper.livemint.com/edition/mumbai?date=YYYY-MM-DD&page=1  (__NEXT_DATA__ → edition.pages)
//   boxes    /be-api/Home/getingRectangleObject?pageid=<pageId>&ref=lm  (where each story sits, its size)
//   story    /be-api/Home/getstorydetail?Storyid=<id>&ref=lm            (headline, kicker, byline, body)
// Owner (20 Dec): read like a normal reader with a browser's name; it happens once a morning, slowly
// (one request at a time). Never the whole article on our page.
// Everything takes the small `db` helper from archive.js (D1 in the Worker, node:sqlite in tests).
// Only functions and frozen objects are exported (a plain exported string/number would break the Worker).

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const MODEL = "claude-haiku-5-5";
const PER_TICK = 50;          // e-paper requests per minute at most (one at a time)
const TICK_MS = 40e3;         // and no longer than this per minute
const START_IST = 300;        // look for today's edition from 05:00 India time…
const GIVE_UP_IST = 720;      // …until noon (no paper that day, e.g. a holiday)
const RETRY_MIN = 10;         // minutes between tries while it isn't out yet
const BACK_DAYS = 14;         // earlier editions read once (owner: "earlier days")
const OPEN_CHARS = 420;       // the opening shown on a card (never the whole story)
const TEXT_CHARS = 9000;      // how much of a story Haiku reads for its summary
const TEXT_PER_TICK = 6;      // story texts fetched a minute at most (Mint story / ET article), one at a time
const SUM_PER_CALL = 10;      // stories per Haiku call
const SUM_DAY_MAX = 400;      // summaries a day at most (~100 new stories a day + the 14-day catch-up)
const SST_GIVEUP = 2;         // tries to get a story's text before giving up

export const PAPERS = Object.freeze({
  mint: Object.freeze({ name: "Mint", city: "mumbai", page: (day, n) => `https://epaper.livemint.com/edition/mumbai?date=${day}&page=${n || 1}` }),
  // ET (owner, 20 Dec): its e-paper viewer needs a paid login, but ET's public "Print Edition" page lists every printed
  // story (headline + standfirst) with a link to the free article on economictimes.com. Today's edition only.
  et: Object.freeze({ name: "ET", page: () => ET_PRINT }),
});
export const ET_PRINT = "https://epaper.indiatimes.com/print_edition.cms";
const ET_SKIP = /reader engagement|brand ?wire|advertorial|consumer connect|spotlight/i; // paid-for sections

// Mint's page "sections" → names a reader knows. Unknown ones are shown title-cased.
const SECTION = Object.freeze({ FRONT: "Front page", ECONOMYPOLICY: "Economy & Policy", DEALS: "Deals", MARKTOMARKET: "Mark to Market",
  CORPORATE: "Companies", COMPANIES: "Companies", GLOBAL: "World", NEWSWRAP: "News wrap", LONGSTORY: "Long story", MINTMONEY: "Money",
  VIEWS: "Views", OPINION: "Views", LEISURE: "Leisure", LOUNGE: "Lounge", MARKETS: "Markets", TECHNOLOGY: "Technology", POLITICS: "Politics",
  PLAINFACTS: "Plain facts", BUSINESSOFLIFE: "Business of life", PERSONALFINANCE: "Money", SPORTS: "Sport", INDUSTRY: "Industry",
  // Saturday's Lounge sections
  FIRST: "Lounge", HOWTOLOUNGE: "How to Lounge", THINK: "Think", TASTE: "Taste", STYLE: "Style", COVERSTORY: "Cover story", PAUSE: "Pause",
  CULTURE: "Culture", BUSINESSLOUNGE: "Business Lounge", BUSINESSLOUN: "Business Lounge", NEWS: "News" });
export function sectionName(raw) {
  const k = String(raw || "").toUpperCase().replace(/\d+$/, "").replace(/[^A-Z]/g, "");
  if (SECTION[k]) return SECTION[k];
  const s = String(raw || "").replace(/\d+$/, "").replace(/[_-]+/g, " ").trim().toLowerCase();
  return s ? s[0].toUpperCase() + s.slice(1) : "News";
}
const ADS = /JACKET|FLAP|ADVERT|^AD$/i; // wrap-around advert pages (pages 1-4 most days)

const SCHEMA = [
  // state: "pages" = being read (pages = [{n, sec, pid, done}]), "done", "none" (no paper that day).
  // brief = ["line", …] (Haiku), matched = 1 once the "on our feed first" check ran.
  "CREATE TABLE IF NOT EXISTS paper_ed (paper TEXT NOT NULL, day TEXT NOT NULL, state TEXT NOT NULL, pages TEXT, n INTEGER NOT NULL DEFAULT 0, at TEXT, done_at TEXT, brief TEXT, matched INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (paper, day))",
  // One story: p = e-paper page number (what the reader's link opens), sec = section name, h/k/by = headline,
  // standfirst, byline, o = opening lines, w = words in the whole story, a = % of the printed page it fills,
  // top = how far down the page it starts (%), web = the publisher's web article when the e-paper gives one,
  // f = {t, s, h, l} the same news on our live feed (first seen time, site, headline, link), dup = same story in another paper.
  "CREATE TABLE IF NOT EXISTS paper_story (paper TEXT NOT NULL, id TEXT NOT NULL, day TEXT NOT NULL, p INTEGER, sec TEXT, h TEXT NOT NULL, k TEXT, by TEXT, o TEXT, w INTEGER, a REAL, top INTEGER, web TEXT, f TEXT, dup TEXT, PRIMARY KEY (paper, id))",
  "CREATE INDEX IF NOT EXISTS paper_story_day ON paper_story (day, paper)",
  "CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT)",
];
// AI summaries (owner, 20 Dec: "instead of first few lines, why not add ai summary", Haiku): txt = the story's whole
// text, kept ONLY until Haiku has summarised it (never served, wiped after), s = the summary ("" = none possible),
// sst = failed tries to get the text (SST_GIVEUP = stop: the card keeps the paper's opening / standfirst).
const ADD_COLS = ["txt TEXT", "s TEXT", "sst INTEGER NOT NULL DEFAULT 0", "sb TEXT"]; // sb = "<batch id>|<request>|<n>" while in a batch
let schemaDone = false;
export async function paperSchema(db) {
  if (schemaDone) return;
  for (const s of SCHEMA) await db.run(s);
  for (const c of ADD_COLS) { try { await db.run(`ALTER TABLE paper_story ADD COLUMN ${c}`); } catch {} } // already there
  schemaDone = true;
}
export function paperSchemaReset() { schemaDone = false; } // tests: a second, empty database

export const istDay = t => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(t);
const istMinute = t => { const d = new Date(t.getTime() + 5.5 * 3600e3); return d.getUTCHours() * 60 + d.getUTCMinutes(); };
const addDays = (day, n) => new Date(Date.parse(day + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);
const getMeta = async (db, k) => (await db.all("SELECT v FROM meta WHERE k = ?", k))[0]?.v ?? null;
const setMeta = (db, k, v) => db.batch([["INSERT OR REPLACE INTO meta (k, v) VALUES (?, ?)", [k, String(v)]]]);

const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", ndash: "–", mdash: "—", hellip: "…", euro: "€", pound: "£", yen: "¥", cent: "¢" };
const unent = s => s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) => e[0] === "#"
  ? String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENT[e.toLowerCase()] ?? m);
export const strip = h => unent(String(h || "").replace(/<br\s*\/?>|<\/p>/gi, " ").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();

async function get(url, kind = "text") {
  const r = await fetch(url, { headers: { "User-Agent": UA, Accept: kind === "json" ? "application/json, text/plain, */*" : "text/html,application/xhtml+xml" }, signal: AbortSignal.timeout(12e3) });
  if (!r.ok) { const e = new Error(`${r.status} ${url.slice(0, 90)}`); e.status = r.status; throw e; }
  return kind === "json" ? r.json() : r.text();
}

// The edition page → [{n, sec, pid}] (advert wrap pages left out), or null when that day's edition isn't there.
export function mintPages(html, day) {
  const m = String(html).match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!m) return null;
  let ed; try { ed = JSON.parse(m[1]).props.pageProps.edition; } catch { return null; }
  const pages = (ed?.pages || []).filter(p => p && p.pageId);
  // The site shows the newest edition when the asked day has none: the page ids carry the real date.
  const want = day.replace(/-/g, "");
  if (!pages.length || !pages.some(p => String(p.pageId).endsWith(want))) return null;
  return pages.filter(p => String(p.pageId).endsWith(want)).map(p => {
    const raw = String(p.section || "").split("_").slice(1, -1).join("_") || String(p.section || "");
    return { n: +p.pageNumber, raw, sec: sectionName(raw), pid: p.pageId, ad: ADS.test(raw) };
  }).filter(p => !p.ad).map(({ ad, ...p }) => p);
}

// Cleans one story from the e-paper. null = not a story worth a card (teasers, mastheads, picture boxes).
// Mint sometimes leaves its page-layout name as the headline ("Delhi Economy & Policy 001 B-StoryJ", 22 Dec); the real one then
// opens the text, before the dateline: "Govt to table bill … voting rights cap New Delhi: The government…" → [headline, rest], or null.
export function realHead(h, o) {
  if (!/\b\d{3}\s+[A-Z]-Story[A-Z]?\b/i.test(h)) return [h, o];
  const m = String(o || "").match(/^(.{20,160}?)\s+((?:New Delhi|Mumbai|Bengaluru|Chennai|Kolkata|Hyderabad|Pune|Ahmedabad|Gurugram|Noida)(?:\/[A-Z][\w ]+)?:\s.*)$/s);
  return m ? [m[1].trim(), m[2]] : null;
}
export function cleanStory(s, rect) {
  const id = String(rect.Storyid || s.Storyid || "");
  if (!id || /_LAY_/.test(id)) return null;
  const body = strip(s.body || s.StoryContent);
  const words = body ? body.split(" ").length : 0;
  let h = strip(s.headline), k = strip(s.HeadKicker);
  if (!h && k && k.length < 90 && words > 40) { h = k; k = ""; }
  h = h.replace(/\s*u?P\d+$/i, "").trim();
  if (!h || /New-Story/i.test(h) || words < 40 || h.split(" ").length < 2) return null;
  if (k && k.toLowerCase().startsWith(h.slice(0, 20).toLowerCase())) k = "";
  if (k.length > 220) k = k.slice(0, 220).replace(/\s+\S*$/, "") + "…";
  let o = body;
  // "Dhirendra Kumar dhirendra.kumar@livemint.com New Delhi P ower banks…" → "Power banks…"
  const em = o.slice(0, 160).match(/\S+@\S+\.\w+\s+/);
  if (em) { o = o.slice(em.index + em[0].length); o = o.replace(/^(?:(?:New|Navi)\s)?[A-Z][a-z]+(?:\s[A-Z][a-z]+)?\s(?=[A-Z]\s?[a-z])/, ""); }
  o = o.replace(/^([A-Z])\s([a-z])/, "$1$2");
  const rh = realHead(h, o); if (!rh) return null; [h, o] = rh;
  if (o.toLowerCase().startsWith(h.toLowerCase())) o = o.slice(h.length).trim(); // "Urban India's changes Urban India's changes …"
  const t = o.slice(0, TEXT_CHARS); // the whole story, for the AI summary only (never shown)
  // Mint often puts the story's first paragraph in the "kicker": then it isn't a standfirst, the opening shows it.
  if (k && o.slice(0, 400).includes(k.replace(/…$/, "").slice(0, 50))) k = "";
  if (o.length > OPEN_CHARS) { o = o.slice(0, OPEN_CHARS); const end = Math.max(o.lastIndexOf(". "), o.lastIndexOf("? ")); o = end > 200 ? o.slice(0, end + 1) : o.replace(/\s+\S*$/, "") + "…"; }
  const W = rect.PageWidth || 1, H = rect.PageHeight || 1;
  const a = Math.round(Math.max(0, (rect.rect_right - rect.rect_left) * (rect.rect_bottom - rect.rect_top)) / (W * H) * 1000) / 10;
  const web = /^https:\/\/(www\.)?livemint\.com\//.test(s.LinkedUrl || "") ? s.LinkedUrl : null;
  return { id, h: h.slice(0, 300), k: k || null, by: strip(s.Byline).slice(0, 120) || null, o: o || null, w: words, a, top: Math.round((rect.rect_top || 0) / H * 100), web, t };
}

// ET's Print Edition page → [{sec, n, stories: [{id, h, k, l, size}]}] for `day`, or null when the page shows another day.
// Blocks: <div class="printBox"> <h2><span>2</span>Bottom Line</h2> … stories as h3 (lead) / h4 / h5 with a .dsc standfirst.
const MON = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
export function etPrint(html, day) {
  const shown = (html.match(/dropdownvale=(\d{4}-\d{2}-\d{2})/) || [])[1];
  if (shown && shown !== day) return null;
  const [y, m, d] = day.split("-"), stamp = `/${y}/${MON[+m - 1]}/${+d}/`;
  const out = [], seen = new Set();
  const parts = html.split(/class="printBox"/).slice(1);
  parts.forEach(part => {
    const sec = strip((part.match(/<h2[^>]*>(?:<span>\d+<\/span>)?([\s\S]*?)<\/h2>/) || [])[1]);
    if (!sec || ET_SKIP.test(sec)) return;
    const stories = [];
    const heads = [...part.matchAll(/<h([2-5])[^>]*>\s*<span([^>]*href="[^"]*articleshow[^"]*"[^>]*)>([\s\S]*?)<\/span>\s*<\/h\1>/g)];
    heads.forEach((mm, j) => {
      const href = (mm[2].match(/href="([^"]+)"/) || [])[1] || "", id = (href.match(/articleshow\/(\d+)/) || [])[1];
      // A link from another day (the page can mix in yesterday's when today's isn't out) never counts.
      if (!id || seen.has(id) || !href.includes(stamp)) return;
      const h = strip(mm[3]) || strip((mm[2].match(/title="([^"]*)"/) || [])[1]);
      if (h.length < 8) return;
      // Its standfirst = the first .dsc after the heading, before the next story's heading (a picture may sit between).
      const rest = part.slice(mm.index + mm[0].length, heads[j + 1]?.index ?? part.length);
      const k = strip((rest.match(/<div class="dsc">([\s\S]*?)<\/div>/) || [])[1]);
      seen.add(id);
      stories.push({ id, h: h.slice(0, 300), k: k.slice(0, 400) || null, l: href, size: { 2: 40, 3: 30, 4: 15, 5: 8 }[mm[1]] });
    });
    if (stories.length) out.push({ sec: sec.slice(0, 40), n: out.length + 1, stories });
  });
  return out.length ? out : null;
}
async function readEt(db, day, t, fetchIt) {
  const secs = etPrint(await fetchIt(ET_PRINT, "text"), day);
  if (!secs) {
    await db.batch([["INSERT OR REPLACE INTO paper_ed (paper, day, state, at) VALUES ('et', ?, 'wait', ?)", [day, t.toISOString()]]]);
    return `${day}: not out yet`;
  }
  const st = [["DELETE FROM paper_story WHERE paper = 'et' AND day = ?", [day]]];
  let n = 0;
  for (const s of secs) s.stories.forEach((x, i) => {
    n++;
    st.push(["INSERT OR REPLACE INTO paper_story (paper, id, day, p, sec, h, k, w, a, top, web) VALUES ('et', ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)",
      [x.id, day, s.n, s.sec, x.h, x.k, x.size, i, x.l]]);
  });
  st.push(["INSERT OR REPLACE INTO paper_ed (paper, day, state, pages, n, at, done_at) VALUES ('et', ?, 'done', ?, ?, ?, ?)",
    [day, JSON.stringify(secs.map(s => ({ n: s.n, sec: s.sec }))), n, t.toISOString(), t.toISOString()]]);
  await db.batch(st);
  return `${day}: ${n} stories in ${secs.length} sections`;
}

// Reads (part of) one Mint edition. Returns a log line. `fetchIt(url, kind)` is swappable for tests.
async function readMint(db, day, t, fetchIt, budget) {
  const P = PAPERS.mint;
  let ed = (await db.all("SELECT * FROM paper_ed WHERE paper = 'mint' AND day = ?", day))[0];
  if (!ed || ed.state === "wait") {
    const pages = mintPages(await fetchIt(P.page(day, 1), "text"), day);
    budget.n--;
    if (!pages) {
      await db.batch([["INSERT OR REPLACE INTO paper_ed (paper, day, state, at) VALUES ('mint', ?, 'wait', ?)", [day, t.toISOString()]]]);
      return `${day}: not out yet`;
    }
    await db.batch([["INSERT OR REPLACE INTO paper_ed (paper, day, state, pages, at) VALUES ('mint', ?, 'pages', ?, ?)", [day, JSON.stringify(pages), t.toISOString()]]]);
    ed = { state: "pages", pages: JSON.stringify(pages) };
  }
  if (ed.state !== "pages") return `${day}: ${ed.state}`;
  const pages = JSON.parse(ed.pages);
  const have = new Set((await db.all("SELECT id FROM paper_story WHERE paper = 'mint' AND day = ?", day)).map(r => r.id));
  let saved = 0;
  for (const pg of pages) {
    if (pg.done) continue;
    if (budget.n < 3 || Date.now() > budget.until) break;
    let rects = pg.rects;
    if (!rects) {
      const all = await fetchIt(`https://epaper.livemint.com/be-api/Home/getingRectangleObject?pageid=${encodeURIComponent(pg.pid)}&ref=lm`, "json");
      budget.n--;
      const seenIds = new Set();
      rects = (Array.isArray(all) ? all : []).filter(r => r && r.ObjectType === "Story" && r.Storyid && !seenIds.has(r.Storyid) && seenIds.add(r.Storyid))
        .map(r => ({ Storyid: r.Storyid, rect_left: r.rect_left, rect_top: r.rect_top, rect_right: r.rect_right, rect_bottom: r.rect_bottom, PageWidth: r.PageWidth, PageHeight: r.PageHeight }));
      pg.rects = rects; pg.next = 0;
    }
    while (pg.next < rects.length && budget.n > 0 && Date.now() < budget.until) {
      const r = rects[pg.next];
      if (!have.has(r.Storyid)) {
        let s = null;
        try { s = await fetchIt(`https://epaper.livemint.com/be-api/Home/getstorydetail?Storyid=${encodeURIComponent(r.Storyid)}&ref=lm`, "json"); }
        catch (e) { if (e.status === 403 || e.status === 429) { await saveProgress(db, day, pages); throw e; } }
        budget.n--;
        const c = s && cleanStory(Array.isArray(s) ? s[0] || {} : s, r);
        if (c) {
          await db.batch([["INSERT OR IGNORE INTO paper_story (paper, id, day, p, sec, h, k, by, o, w, a, top, web, txt) VALUES ('mint', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            [c.id, day, pg.n, pg.sec, c.h, c.k, c.by, c.o, c.w, c.a, c.top, c.web, c.t || null]]]);
          have.add(c.id); saved++;
        }
      }
      pg.next++;
    }
    if (pg.next >= rects.length) { pg.done = 1; delete pg.rects; delete pg.next; }
  }
  const left = pages.filter(p => !p.done).length;
  if (!left) {
    // Same headline twice (a story that starts on the front page and goes on inside) → keep the first page's.
    const rows = await db.all("SELECT id, h, a FROM paper_story WHERE paper = 'mint' AND day = ? ORDER BY p, a DESC", day);
    const seenH = new Set(), drop = [];
    for (const r of rows) { const key = r.h.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim(); if (seenH.has(key)) drop.push(r.id); else seenH.add(key); }
    const st = [...drop.map(id => ["DELETE FROM paper_story WHERE paper = 'mint' AND id = ?", [id]]),
      ["UPDATE paper_ed SET state = 'done', pages = ?, n = (SELECT COUNT(*) FROM paper_story WHERE paper = 'mint' AND day = ?), done_at = ? WHERE paper = 'mint' AND day = ?",
        [JSON.stringify(pages.map(p => ({ n: p.n, sec: p.sec }))), day, t.toISOString(), day]]];
    await db.batch(st);
    return `${day}: done, ${rows.length - drop.length} stories`;
  }
  await saveProgress(db, day, pages);
  return `${day}: ${saved} saved, ${left} pages left`;
}
const saveProgress = (db, day, pages) => db.batch([["UPDATE paper_ed SET pages = ? WHERE paper = 'mint' AND day = ?", [JSON.stringify(pages), day]]]);

// ---- AI: "on our live feed first" + the morning brief (Claude Haiku, ~2 calls per edition) ----
const STOP = new Set("the a an and or of to in on for with by from at as is are was were be been its it this that these those after before over under into amid about more most new says said will may can could would should than then not no india india's indian govt government crore lakh rs firm firms company companies market markets sector year years month day week first top big".split(" "));
const words = s => [...new Set(String(s).toLowerCase().replace(/[’']s\b/g, "").split(/[^a-z0-9₹%]+/).filter(w => w.length > 2 && !STOP.has(w)))];

export const MATCH_SYSTEM = `You match stories from this morning's printed newspaper with headlines that a live news feed showed earlier.
For each numbered paper story you get up to 3 lettered feed headlines. Pick the letter of a feed headline that reports the SAME news event (same company/policy/data release and the same development), not just the same topic. If none is the same event, answer 0.
Answer with only JSON: {"1":"b","2":0,…}`;
export const BRIEF_SYSTEM = `You write the 5-line morning brief of today's printed edition of an Indian business newspaper for MKT FLASH, read by Indian stock market investors.
You get the paper's biggest stories (headline | standfirst | opening). Write exactly 5 bullets, most important for investors first: what happened, the key number, who is affected. One plain sentence each, at most 28 words. No advice, no hype.
Answer with only JSON: ["bullet", …]`;
export const PAIR_SYSTEM = `You match stories between two Indian business newspapers printed on the same morning.
For each numbered story from the first paper you get up to 3 lettered stories from the second paper. Pick the letter of one that reports the SAME news event (same company/policy/data release and the same development), not just the same topic. If none is the same event, answer 0.
Answer with only JSON: {"1":"b","2":0,…}`;
const jsonIn = (text, open, close) => { try { return JSON.parse(text.slice(text.indexOf(open), text.lastIndexOf(close) + 1)); } catch { return null; } };
const textOf = res => res.content.filter(b => b.type === "text").map(b => b.text).join("");

// The paper's stories ↔ our archive's headlines of the 36 hours before the paper came out (D1 `items`).
export async function matchFeed(db, client, paper, day, model = MODEL) {
  const stories = await db.all("SELECT id, h, k FROM paper_story WHERE paper = ? AND day = ?", paper, day);
  let items = [];
  try {
    const from = new Date(Date.parse(day + "T06:00:00+05:30") - 36 * 3600e3).toISOString(), to = new Date(Date.parse(day + "T06:00:00+05:30")).toISOString();
    items = (await db.all("SELECT json FROM items WHERE published >= ? AND published < ?", from, to)).map(r => { try { return JSON.parse(r.json); } catch { return null; } }).filter(x => x && x.title && !x.g);
  } catch { items = []; } // no archive table (tests without it)
  const idx = new Map();
  items.forEach((it, i) => { for (const w of words(it.title)) (idx.get(w) || idx.set(w, []).get(w)).push(i); });
  const asks = [];
  for (const s of stories) {
    const score = new Map();
    for (const w of words(s.h + " " + (s.k || ""))) { const l = idx.get(w); if (l && l.length < 40) for (const i of l) score.set(i, (score.get(i) || 0) + 1); }
    const c = [...score].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([i]) => items[i]);
    if (c.length) asks.push({ s, c });
  }
  let found = 0;
  for (let i = 0; i < asks.length; i += 40) {
    const part = asks.slice(i, i + 40);
    const list = part.map((x, j) => `${j + 1}. ${x.s.h}${x.s.k ? " — " + x.s.k.slice(0, 140) : ""}\n${x.c.map((it, z) => `   ${"abc"[z]}) ${it.title}`).join("\n")}`).join("\n");
    const res = await client.messages.create({ model, max_tokens: 1500, output_config: { effort: "low" }, system: [{ type: "text", text: MATCH_SYSTEM }], messages: [{ role: "user", content: list }] });
    const ans = jsonIn(textOf(res), "{", "}") || {};
    const st = [];
    part.forEach((x, j) => {
      const l = ans[String(j + 1)], it = typeof l === "string" ? x.c["abc".indexOf(l.toLowerCase())] : null;
      if (it) { found++; st.push(["UPDATE paper_story SET f = ? WHERE paper = ? AND id = ?", [JSON.stringify({ t: it.seen || it.published, s: it.site, h: it.title, l: it.link }), paper, x.s.id]]); }
    });
    if (st.length) await db.batch(st);
  }
  await db.batch([["UPDATE paper_ed SET matched = 1 WHERE paper = ? AND day = ?", [paper, day]]]);
  return `${asks.length} checked, ${found} on our feed first`;
}
// Mint ↔ ET the same day: a Mint story that ET also printed gets dup = "et:<id>" (the deck shows it once, "Also in ET").
export async function pairPapers(db, client, day, model = MODEL) {
  const mint = await db.all("SELECT id, h, k FROM paper_story WHERE paper = 'mint' AND day = ?", day);
  const et = await db.all("SELECT id, h, k FROM paper_story WHERE paper = 'et' AND day = ?", day);
  const idx = new Map();
  et.forEach((x, i) => { for (const w of words(x.h + " " + (x.k || ""))) (idx.get(w) || idx.set(w, []).get(w)).push(i); });
  const asks = [];
  for (const s of mint) {
    const score = new Map();
    for (const w of words(s.h + " " + (s.k || ""))) { const l = idx.get(w); if (l && l.length < 12) for (const i of l) score.set(i, (score.get(i) || 0) + 1); }
    const c = [...score].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([i]) => et[i]);
    if (c.length) asks.push({ s, c });
  }
  const used = new Set(); let found = 0;
  for (let i = 0; i < asks.length; i += 40) {
    const part = asks.slice(i, i + 40);
    const list = part.map((x, j) => `${j + 1}. ${x.s.h}${x.s.k ? " — " + x.s.k.slice(0, 140) : ""}\n${x.c.map((it, z) => `   ${"abc"[z]}) ${it.h}${it.k ? " — " + it.k.slice(0, 100) : ""}`).join("\n")}`).join("\n");
    const res = await client.messages.create({ model, max_tokens: 1500, output_config: { effort: "low" }, system: [{ type: "text", text: PAIR_SYSTEM }], messages: [{ role: "user", content: list }] });
    const ans = jsonIn(textOf(res), "{", "}") || {}, st = [];
    part.forEach((x, j) => {
      const l = ans[String(j + 1)], it = typeof l === "string" ? x.c["abc".indexOf(l.toLowerCase())] : null;
      if (it && !used.has(it.id)) { used.add(it.id); found++; st.push(["UPDATE paper_story SET dup = ? WHERE paper = 'mint' AND id = ?", ["et:" + it.id, x.s.id]]); }
    });
    if (st.length) await db.batch(st);
  }
  await setMeta(db, "paper_pair_" + day, String(found));
  return `${asks.length} checked, ${found} in both`;
}
export async function makeBrief(db, client, paper, day, model = MODEL) {
  const rows = await db.all("SELECT h, k, o FROM paper_story WHERE paper = ? AND day = ? ORDER BY (sec = 'Front page') DESC, a DESC LIMIT 22", paper, day);
  if (rows.length < 5) { await db.batch([["UPDATE paper_ed SET brief = '[]' WHERE paper = ? AND day = ?", [paper, day]]]); return 0; }
  const res = await client.messages.create({ model, max_tokens: 1200, output_config: { effort: "low" }, system: [{ type: "text", text: BRIEF_SYSTEM }],
    messages: [{ role: "user", content: rows.map(r => `- ${r.h}${r.k ? " | " + r.k : ""}${r.o ? " | " + r.o.slice(0, 220) : ""}`).join("\n") }] });
  let b = jsonIn(textOf(res), "[", "]");
  if (!Array.isArray(b)) b = textOf(res).split("\n").map(l => l.replace(/^\s*(?:[-•*]|\d+[.)])\s+/, "").replace(/^"|",?$/g, "").trim()).filter(l => l.length > 15 && !/^[\[\]{}`]/.test(l));
  b = b.map(x => String(x).trim().slice(0, 300)).filter(Boolean).slice(0, 5);
  if (!b.length) throw new Error("unreadable brief");
  await db.batch([["UPDATE paper_ed SET brief = ? WHERE paper = ? AND day = ?", [JSON.stringify(b), paper, day]]]);
  return b.length;
}

// ---- AI summaries (Haiku) ----
const SUM_V = "3";
export const SUM_SYSTEM = `You write the short summary shown on a story card in "Today's paper" on MKT FLASH, a newspaper reader for Indian stock market investors. The card already shows the headline and the paper's standfirst, and a link to the full story.
This is a NEWSPAPER summary: a reader skims many cards and opens the full story only if it matters to them. So give only what is important and new in this story: the main numbers, decisions, names and dates, what changed, what comes next, and what it means for companies, sectors or investors where the story supports it. Leave out common knowledge, general background everyone knows, scene-setting, quotes that add nothing, and anything the headline or standfirst already says. Every sentence must carry a fact the reader would not guess. For an opinion or feature piece, give its main argument and the strongest evidence for it.
Length: 3 or 4 sentences, about 55 to 80 words.
Rules: plain words, your own wording. Only facts from the story; no advice. Never describe the story or article itself ("the article says", "the author argues", "this piece"); write only about the subject.
If a story's text is missing, is a paywall/error page, or is a different story from its headline, answer "SKIP" for it.
Answer with only JSON: {"1":"summary…","2":"SKIP",…}`;

// Gets the whole text of up to TEXT_PER_TICK stories that have none yet (newest day first, last BACK_DAYS days):
// Mint = its e-paper story again (read before this feature), ET = the free economictimes.com article.
async function prepText(db, today, fetchIt, readArticle) {
  const rows = await db.all("SELECT paper, id, day, web FROM paper_story WHERE s IS NULL AND txt IS NULL AND sst < ? AND day >= ? ORDER BY day DESC, paper, a DESC LIMIT ?",
    SST_GIVEUP, addDays(today, -BACK_DAYS), TEXT_PER_TICK);
  let got = 0, miss = 0;
  for (const r of rows) {
    let t = "";
    try {
      if (r.paper === "mint") {
        const j = await fetchIt(`https://epaper.livemint.com/be-api/Home/getstorydetail?Storyid=${encodeURIComponent(r.id)}&ref=lm`, "json");
        t = cleanStory(Array.isArray(j) ? j[0] || {} : j || {}, { Storyid: r.id })?.t || "";
      } else if (r.web) t = (await readArticle(r.web)) || "";
    } catch (e) { if (e.status === 403 || e.status === 429) break; }
    if (t.length >= 500) { got++; await db.batch([["UPDATE paper_story SET txt = ? WHERE paper = ? AND id = ?", [t.slice(0, TEXT_CHARS), r.paper, r.id]]]); }
    else { miss++; await db.batch([["UPDATE paper_story SET sst = sst + 1 WHERE paper = ? AND id = ?", [r.paper, r.id]]]); }
  }
  return rows.length ? `${got} texts, ${miss} unreadable` : null;
}
// Summaries go to Haiku through the Message Batches API (owner, 20 Dec: "the paper comes once in the morning, process
// everything in batch"): half price, answers within minutes. Every 10 minutes (minute % 10 = 6) everything that has its
// text is sent as ONE batch of requests of ≤SUM_PER_CALL stories each; every 2 minutes open batches are checked and
// finished ones applied. A request that failed goes back to waiting; a batch open >26 h is given up and re-queued.
// Var PAPER_BATCH = "0" = one direct call a minute instead (full price, faster).
// 8,000 tokens: Haiku thinks before it writes; at 3,000 about half the answers were cut off (22 Dec: a third of the stories had no summary).
const sumParams = (rows, model) => ({ model, max_tokens: 8000, output_config: { effort: "low" }, system: [{ type: "text", text: SUM_SYSTEM }],
  messages: [{ role: "user", content: rows.map((r, i) => `### ${i + 1}\nHeadline: ${r.h}${r.k ? "\nStandfirst: " + r.k : ""}\nText: ${r.txt}`).join("\n\n") }] });
// Answers about a missing/broken text are dropped; "The author argues…" on an opinion piece is fine (dropping it lost 14 good ones, 22 Dec).
const NO_STORY = /\b(the|this) (article|piece|story|text|page|excerpt)\b[^.]{0,40}\b(not|cut|cuts|missing|paywall|error|unavailable|incomplete|truncated)\b/i;
function sumSets(rows, text) { // → [statements, how many got a summary]; null = unreadable answer
  let ans = text == null ? null : jsonIn(text, "{", "}");
  if (!ans && text) { // a stray quote inside a summary breaks JSON: read "N": "…" pairs one by one instead
    ans = {};
    for (const m of text.matchAll(/"(\d+)"\s*:\s*"([\s\S]*?)"\s*(?=,\s*"\d+"\s*:|\s*\})/g)) ans[m[1]] = m[2].replace(/\\"/g, '"');
    if (!Object.keys(ans).length) ans = null;
  }
  if (!ans) return null;
  let n = 0;
  const st = rows.map((r, i) => {
    if (ans[String(i + 1)] == null) return retrySet(r); // missing from the answer (cut off): asked again, never taken as "no summary"
    let v = String(ans[String(i + 1)]).replace(/\s+/g, " ").trim();
    if (/^SKIP\b/i.test(v) || v.length < 60 || NO_STORY.test(v)) v = ""; else n++;
    return ["UPDATE paper_story SET s = ?, txt = NULL, sb = NULL WHERE paper = ? AND id = ?", [v.slice(0, 700), r.paper, r.id]];
  });
  return [st, n];
}
const readyRows = (db, n) => db.all("SELECT paper, id, h, k, txt FROM paper_story WHERE s IS NULL AND txt IS NOT NULL AND sb IS NULL AND sst < 3 ORDER BY day DESC, paper, a DESC LIMIT ?", n);
// An unreadable answer: try again, at most 3 times in all, then no summary (the card keeps the opening).
const retrySet = r => ["UPDATE paper_story SET sb = NULL, sst = sst + 1, s = CASE WHEN sst + 1 >= 3 THEN '' ELSE NULL END, txt = CASE WHEN sst + 1 >= 3 THEN NULL ELSE txt END WHERE paper = ? AND id = ?", [r.paper, r.id]];
// Direct mode (PAPER_BATCH = "0"): one call of up to SUM_PER_CALL stories.
export async function summarise(db, client, today, model = MODEL) {
  const used = +(await getMeta(db, "paper_sum_" + today)) || 0;
  if (used >= SUM_DAY_MAX) return null;
  const rows = await readyRows(db, Math.min(SUM_PER_CALL, SUM_DAY_MAX - used));
  if (!rows.length) return null;
  const r = sumSets(rows, textOf(await client.messages.create(sumParams(rows, model))));
  if (!r) { await db.batch(rows.map(retrySet)); throw new Error("unreadable summaries"); }
  await db.batch([...r[0], ["INSERT OR REPLACE INTO meta (k, v) VALUES (?, ?)", ["paper_sum_" + today, String(used + rows.length)]]]);
  return `${r[1]} of ${rows.length} summarised`;
}
const openSumBatches = async db => { try { return JSON.parse(await getMeta(db, "paper_batches")) || []; } catch { return []; } };
export async function submitSums(db, client, today, t, model = MODEL) {
  const used = +(await getMeta(db, "paper_sum_" + today)) || 0;
  if (used >= SUM_DAY_MAX) return null;
  const rows = await readyRows(db, SUM_DAY_MAX - used);
  if (!rows.length) return null;
  const groups = [];
  for (let i = 0; i < rows.length; i += SUM_PER_CALL) groups.push(rows.slice(i, i + SUM_PER_CALL));
  const b = await client.batches.create(groups.map((g, gi) => ({ custom_id: "g" + gi, params: sumParams(g, model) })));
  const list = await openSumBatches(db);
  list.push({ id: b.id, at: t.toISOString(), n: rows.length });
  await db.batch([
    ...groups.flatMap((g, gi) => g.map((r, i) => ["UPDATE paper_story SET sb = ? WHERE paper = ? AND id = ?", [`${b.id}|g${gi}|${i}`, r.paper, r.id]])),
    ["INSERT OR REPLACE INTO meta (k, v) VALUES (?, ?)", ["paper_batches", JSON.stringify(list)]],
    ["INSERT OR REPLACE INTO meta (k, v) VALUES (?, ?)", ["paper_sum_" + today, String(used + rows.length)]],
  ]);
  return `${rows.length} stories sent in ${groups.length} requests (batch ${b.id})`;
}
export async function pollSums(db, client, t) {
  const list = await openSumBatches(db);
  if (!list.length) return null;
  const keep = []; let done = 0, back = 0;
  for (const bt of list) {
    const info = await client.batches.get(bt.id);
    const stale = Date.parse(bt.at) < t.getTime() - 26 * 3600e3;
    if (info.processing_status !== "ended" && !stale) { keep.push(bt); continue; }
    const got = new Map();
    if (info.processing_status === "ended" && info.results_url)
      for (const line of (await client.batches.results(info.results_url)).split("\n")) { if (!line.trim()) continue; try { const x = JSON.parse(line); got.set(x.custom_id, x.result); } catch {} }
    const rows = await db.all("SELECT paper, id, h, k, sb FROM paper_story WHERE sb LIKE ?", bt.id + "|%");
    const byReq = new Map();
    for (const r of rows) { const [, g, i] = r.sb.split("|"); (byReq.get(g) || byReq.set(g, []).get(g))[+i] = r; }
    const st = [];
    for (const [g, rs] of byReq) {
      const res = got.get(g), msg = res?.type === "succeeded" ? res.message : null;
      const r = msg ? sumSets(rs.map(x => x || { paper: "", id: "" }), textOf(msg)) : null;
      if (r) { st.push(...r[0]); done += r[1]; }
      else { back += rs.filter(Boolean).length; st.push(...rs.filter(Boolean).map(retrySet)); }
    }
    if (st.length) await db.batch(st);
  }
  await setMeta(db, "paper_batches", JSON.stringify(keep));
  return `${done} summarised${back ? `, ${back} back to waiting` : ""}, ${keep.length} batches open`;
}

// The minute timer. Today's edition from 05:00 IST (every RETRY_MIN while not out, given up at noon), then the AI
// steps, then the earlier editions once (newest first, one at a time). ET: one quiet check an hour (05-12 IST)
// of whether Cloudflare may read its viewer; built once it answers.
export async function paperTick(db, env = {}, t = new Date(), opts = {}) {
  const { client = null, fetchIt = get, readArticle = null } = opts;
  await paperSchema(db);
  const log = {}, im = istMinute(t), today = istDay(t);
  const budget = { n: PER_TICK, until: Date.now() + TICK_MS };
  try {
    const ed = (await db.all("SELECT state, at FROM paper_ed WHERE paper = 'mint' AND day = ?", today))[0];
    let work = null;
    if (im >= START_IST) {
      if (!ed) work = today;
      else if (ed.state === "pages") work = today;
      else if (ed.state === "wait") {
        if (im >= GIVE_UP_IST) await db.batch([["UPDATE paper_ed SET state = 'none' WHERE paper = 'mint' AND day = ?", [today]]]);
        else if (t - Date.parse(ed.at) >= RETRY_MIN * 60e3 - 5e3) work = today;
      }
    }
    if (!work && (!ed || ed.state !== "pages")) {
      // An earlier edition being read, or the next one to start.
      const open = (await db.all("SELECT day FROM paper_ed WHERE paper = 'mint' AND state = 'pages' AND day < ? ORDER BY day DESC LIMIT 1", today))[0];
      if (open) work = open.day;
      else {
        const have = new Set((await db.all("SELECT day FROM paper_ed WHERE paper = 'mint' AND day >= ?", addDays(today, -BACK_DAYS))).map(r => r.day));
        for (let i = 1; i <= BACK_DAYS; i++) { const d = addDays(today, -i); if (!have.has(d)) { work = d; break; } }
      }
    }
    if (work) {
      const r = await readMint(db, work, t, fetchIt, budget);
      log.mint = r;
      // A past day that isn't on the site = no paper that day (Sunday, holiday).
      if (work < today && /not out yet/.test(r)) await db.batch([["UPDATE paper_ed SET state = 'none' WHERE paper = 'mint' AND day = ?", [work]]]);
      await setMeta(db, "paper_ok", `${t.toISOString()} ${r}`);
    }
  } catch (e) { log.error = e.message.slice(0, 160); await setMeta(db, "paper_err", `${t.toISOString()} ${log.error}`).catch(() => {}); }
  // ET: today's Print Edition page, one request every RETRY_MIN from 05:00 IST until it shows today (given up at noon).
  if (im >= START_IST) try {
    const ed = (await db.all("SELECT state, at FROM paper_ed WHERE paper = 'et' AND day = ?", today))[0];
    if (ed && ed.state === "wait" && im >= GIVE_UP_IST) await db.batch([["UPDATE paper_ed SET state = 'none' WHERE paper = 'et' AND day = ?", [today]]]);
    else if (!ed || (ed.state === "wait" && t - Date.parse(ed.at) >= RETRY_MIN * 60e3 - 5e3)) {
      log.et = await readEt(db, today, t, fetchIt);
      await setMeta(db, "paper_et", `${t.toISOString()} ${log.et}`);
    }
  } catch (e) { log.etError = e.message.slice(0, 160); await setMeta(db, "paper_et", `${t.toISOString()} error ${log.etError}`).catch(() => {}); }
  if (client) try {
    // Mint ↔ ET pairing once both are in (one Haiku call a day), before the other AI steps.
    const pairDay = (await db.all("SELECT m.day FROM paper_ed m JOIN paper_ed e ON e.day = m.day AND e.paper = 'et' AND e.state = 'done' WHERE m.paper = 'mint' AND m.state = 'done' ORDER BY m.day DESC LIMIT 1"))[0]?.day;
    const due = (await db.all("SELECT paper, day, brief, matched FROM paper_ed WHERE state = 'done' AND (brief IS NULL OR matched = 0) ORDER BY day DESC, paper DESC LIMIT 1"))[0];
    if (pairDay && (await getMeta(db, "paper_pair_" + pairDay)) === null) log.pair = await pairPapers(db, client, pairDay, env.PAPER_MODEL || MODEL);
    // The 5-line brief is Mint's (ET gets none: the deck shows one brief).
    else if (due && due.paper === "et" && due.matched) await db.batch([["UPDATE paper_ed SET brief = '[]' WHERE paper = 'et' AND day = ?", [due.day]]]);
    else if (due && due.day >= addDays(today, -BACK_DAYS - 1)) {
      if (!due.matched) log.match = await matchFeed(db, client, due.paper, due.day, env.PAPER_MODEL || MODEL);
      else log.brief = await makeBrief(db, client, due.paper, due.day, env.PAPER_MODEL || MODEL);
    } else if (due) await db.batch([["UPDATE paper_ed SET matched = 1, brief = COALESCE(brief, '[]') WHERE paper = ? AND day = ?", [due.paper, due.day]]]);
  } catch (e) { log.aiError = e.message.slice(0, 160); await setMeta(db, "paper_ai_err", `${t.toISOString()} ${log.aiError}`).catch(() => {}); }
  // Summaries: fetch a few stories' text, then one Haiku call. Not while an edition is being read (its own minute budget).
  if (client && env.PAPER_SUM !== "0") try {
    // v3 (22 Dec): once, every story of the last BACK_DAYS days that was left without a summary by cut-off answers is asked again,
    // newest day first (≤TEXT_PER_TICK texts a minute); layout names used as headlines are repaired.
    if (await getMeta(db, "paper_sum_v") !== SUM_V) {
      await db.batch([["UPDATE paper_story SET h = REPLACE(REPLACE(h, '&euro;', '€'), '&pound;', '£') WHERE h LIKE '%&euro;%' OR h LIKE '%&pound;%'", []]]);
      const bad = await db.all("SELECT id, h, o FROM paper_story WHERE paper = 'mint' AND h LIKE '%-Story%'");
      await db.batch([["UPDATE paper_story SET s = NULL, sst = 0 WHERE day >= ? AND s = '' AND sb IS NULL", [addDays(today, -BACK_DAYS)]],
        ...bad.flatMap(b => { const x = realHead(b.h, b.o); return x && x[0] !== b.h ? [["UPDATE paper_story SET h = ?, o = ? WHERE paper = 'mint' AND id = ?", [x[0], x[1], b.id]]] : []; })]);
      await setMeta(db, "paper_sum_v", SUM_V); log.sumRedo = 1;
    }
    const reading = (await db.all("SELECT 1 FROM paper_ed WHERE state = 'pages' LIMIT 1")).length;
    if (!reading && !log.mint) { const p = await prepText(db, today, fetchIt, readArticle || (async () => "")); if (p) log.text = p; }
    const model = env.PAPER_MODEL || MODEL;
    if (env.PAPER_BATCH === "0" || !client.batches) { const r = await summarise(db, client, today, model); if (r) log.sum = r; }
    else {
      if (im % 2 === 0) { const r = await pollSums(db, client, t); if (r) log.sumPoll = r; }
      if (im % 10 === 6) { const r = await submitSums(db, client, today, t, model); if (r) log.sumSent = r; }
    }
  } catch (e) { log.sumError = e.message.slice(0, 160); await setMeta(db, "paper_sum_err", `${t.toISOString()} ${log.sumError}`).catch(() => {}); }
  return log;
}

// GET /paper?d=YYYY-MM-DD → the day's papers (default: the newest finished day) + the days that have one.
export async function paperAnswer(db, params = {}) {
  await paperSchema(db);
  const days = (await db.all("SELECT day, SUM(n) AS n FROM paper_ed WHERE state = 'done' GROUP BY day ORDER BY day DESC LIMIT 60")).map(r => [r.day, r.n]);
  const day = /^\d{4}-\d{2}-\d{2}$/.test(params.d || "") ? params.d : days[0]?.[0];
  const papers = [];
  if (day) for (const ed of (await db.all("SELECT * FROM paper_ed WHERE day = ? AND state = 'done'", day)).sort((a, b) => Object.keys(PAPERS).indexOf(a.paper) - Object.keys(PAPERS).indexOf(b.paper))) {
    const P = PAPERS[ed.paper]; if (!P) continue;
    const pages = JSON.parse(ed.pages || "[]");
    const stories = (await db.all("SELECT id, p, sec, h, k, by, o, w, a, top, web, f, dup, s FROM paper_story WHERE paper = ? AND day = ?", ed.paper, day)).map(s => ({
      id: s.id, p: s.p, sec: sectionName(s.sec), h: s.h, k: s.k || undefined, by: s.by || undefined, o: s.o || undefined, w: s.w, a: s.a, top: s.top,
      l: ed.paper === "et" ? s.web || P.page(day) : P.page(day, s.p), web: ed.paper === "et" ? undefined : s.web || undefined, f: s.f ? JSON.parse(s.f) : undefined, dup: s.dup || undefined, s: s.s || undefined }));
    // Deck order: the paper's own page order (sections as printed), biggest story first within a page; on
    // Saturdays Mint prints its Lounge magazine first: the news pages go ahead of it (readers here are investors).
    const LOUNGE = new Set(["Lounge", "How to Lounge", "Think", "Taste", "Style", "Cover story", "Pause", "Culture", "Business Lounge", "Leisure"]);
    const order = new Map(pages.map((p, i) => [p.n, i + (LOUNGE.has(sectionName(p.sec)) ? 1000 : 0)]));
    stories.sort((a, b) => (order.get(a.p) ?? 999) - (order.get(b.p) ?? 999) || b.a - a.a || a.top - b.top);
    papers.push({ paper: ed.paper, name: P.name, link: P.page(day, 1), pages: pages.length, brief: ed.brief ? JSON.parse(ed.brief) : null, stories });
  }
  return { day: day || null, days, papers };
}
export async function paperStatus(db) {
  await paperSchema(db);
  const eds = await db.all("SELECT paper, day, state, n, done_at, matched, brief IS NOT NULL AS brief FROM paper_ed ORDER BY day DESC LIMIT 20");
  const m = Object.fromEntries((await db.all("SELECT k, v FROM meta WHERE k LIKE 'paper_%'")).map(r => [r.k, r.v]));
  const onFeed = (await db.all("SELECT day, COUNT(*) AS n FROM paper_story WHERE f IS NOT NULL GROUP BY day ORDER BY day DESC LIMIT 5")).map(r => [r.day, r.n]);
  const sums = (await db.all("SELECT paper, SUM(s <> '') AS done, SUM(s = '') AS skipped, SUM(s IS NULL AND txt IS NOT NULL AND sb IS NULL) AS queued, SUM(sb IS NOT NULL) AS inBatch, SUM(s IS NULL AND sst >= ?) AS unreadable, SUM(s IS NULL AND txt IS NULL AND sst < ?) AS waiting FROM paper_story GROUP BY paper", SST_GIVEUP, SST_GIVEUP));
  return { editions: eds, onFeed, summaries: sums, ...m };
}
