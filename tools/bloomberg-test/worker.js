// One-day test (23 Dec, owner said yes): can our Cloudflare server read Bloomberg's public feeds, and how many
// India stories does each one carry in a day? A SEPARATE small Worker ("mktflash-feed-test"): it never touches the
// live site, the headline hub or the archive. No AI. It keeps no headlines, only a fingerprint per story + yes/no
// marks, and its address answers with numbers only. Reads every 15 minutes for RUN_HOURS, then stops by itself.
// A feed that refuses us 3 times in a row is not asked again (we don't work around a refusal).
import { DurableObject } from "cloudflare:workers";
import { parseFeed } from "../../worker/worker.js";

const UA = "MKTFlash/1.0 (+https://mktflash.in)";
const RUN_HOURS = 25, GIVE_UP = 3;
const B = "https://www.bloomberg.com/";
export const LIST = [
  ["Markets", B + "feeds/markets/news.rss"],
  ["Economics", B + "feeds/economics/news.rss"],
  ["Industries", B + "feeds/industries/news.rss"],
  ["Politics", B + "feeds/politics/news.rss"],
  ["Opinion", B + "feeds/bview/news.rss"],
  ["Businessweek", B + "feeds/businessweek/news.rss"],
  ["Andy Mukherjee", B + "authors/ASj7dG4ftKY/andy-mukherjee.rss"],
  ["Mihir Sharma", B + "authors/AS4aIU7RcB4/mihir-sharma.rss"],
];

// Plain words, no AI. "Indiana", "Indian Ocean", "Indian Wells" and other countries' rupees don't count.
const INDIA = new RegExp("\\b(?:India(?:n|ns)?(?!\\s+(?:Ocean|Wells))|Mumbai|(?:New )?Delhi|Bengaluru|Bangalore|Chennai|Hyderabad|Kolkata|Gujarat|"
  + "Maharashtra|Tamil Nadu|Sensex|Nifty|RBI|SEBI|Modi|Sitharaman|Adani|Ambani|Reliance Industries|Jio|Tata|Infosys|Wipro|HDFC|ICICI|"
  + "Mahindra|Vedanta|Bajaj|Birla|Airtel|Flipkart|Paytm|Zomato|Swiggy|IndiGo|Dalal Street)\\b");
const RUPEE = /\brupees?\b/i, OTHER_RUPEE = /\b(?:Pakistan|Sri Lanka|Nepal|Mauriti|Seychell|Indonesia)/i;
export const isIndia = s => INDIA.test(s) || (RUPEE.test(s) && !OTHER_RUPEE.test(s));
const fp = s => { let h = 0xcbf29ce484222325n; for (const c of s) h = BigInt.asUintN(64, (h ^ BigInt(c.codePointAt(0))) * 0x100000001b3n); return h.toString(16); };

export class Counter extends DurableObject {
  constructor(state, env) {
    super(state, env);
    this.sql = state.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS story (feed TEXT, id TEXT, pub INTEGER, seen INTEGER, title INTEGER, text INTEGER, clip INTEGER, first INTEGER, PRIMARY KEY (feed, id));
      CREATE TABLE IF NOT EXISTS read (feed TEXT, at INTEGER, status TEXT, n INTEGER, fresh INTEGER, ms INTEGER);
      CREATE TABLE IF NOT EXISTS sums (feed TEXT PRIMARY KEY, n INTEGER);`); // sums = how many of the feed's current stories carry a summary
  }
  rows(q, ...a) { return this.sql.exec(q, ...a).toArray(); }

  async round() {
    const start = this.rows("SELECT MIN(at) t FROM read")[0].t;
    if (start && Date.now() - start > RUN_HOURS * 3600e3) return;
    for (const [feed, url] of LIST) {
      const last = this.rows("SELECT status FROM read WHERE feed = ? ORDER BY at DESC LIMIT ?", feed, GIVE_UP);
      if (last.length === GIVE_UP && last.every(r => /^[45]/.test(r.status))) continue;
      const at = Date.now();
      let status, n = 0, fresh = 0;
      try {
        const r = await fetch(this.env.FEED_BASE ? url.replace(B, this.env.FEED_BASE) : url, { headers: { "User-Agent": UA, Accept: "application/rss+xml, application/xml, text/xml" }, signal: AbortSignal.timeout(10000) });
        status = String(r.status);
        if (r.ok) {
          const items = parseFeed(await r.text(), { site: "Bloomberg", section: feed });
          const first = this.rows("SELECT 1 FROM story WHERE feed = ? LIMIT 1", feed).length ? 0 : 1;
          n = items.length;
          this.sql.exec("INSERT OR REPLACE INTO sums VALUES (?,?)", feed, items.filter(i => i.summary).length);
          if (!n) status += " but no stories in it";
          for (const it of items) {
            const t = isIndia(it.title) ? 1 : 0, x = !t && isIndia(it.summary || "") ? 1 : 0;
            fresh += this.sql.exec("INSERT OR IGNORE INTO story VALUES (?,?,?,?,?,?,?,?)", feed, fp(it.link.split("?")[0]), it.published ? Date.parse(it.published) : null,
              at, t, x, /\/(videos?|audio|podcasts?)\//.test(it.link) ? 1 : 0, first).rowsWritten ? 1 : 0;
          }
        }
      } catch (e) { status = "error: " + String(e.message || e).slice(0, 80); }
      this.sql.exec("INSERT INTO read VALUES (?,?,?,?,?,?)", feed, at, status, n, fresh, Date.now() - at);
      await new Promise(r => setTimeout(r, 1500));
    }
  }

  report() {
    const now = Date.now(), start = this.rows("SELECT MIN(at) t FROM read")[0].t, iso = t => t ? new Date(t).toISOString() : null;
    const SUMS = "COUNT(*) all_stories, SUM(title) india_headline, SUM(text) india_summary_only, SUM((title OR text) AND clip) india_clips";
    const feeds = LIST.map(([feed]) => {
      const reads = this.rows("SELECT * FROM read WHERE feed = ? ORDER BY at", feed), last = reads.at(-1);
      const statuses = {};
      for (const r of reads) statuses[r.status] = (statuses[r.status] || 0) + 1;
      return { feed, statuses, lastRead: iso(last?.at), inFeedNow: last?.n, withSummary: this.rows("SELECT n FROM sums WHERE feed = ?", feed)[0]?.n,
        spanHours: +((this.rows("SELECT (MAX(pub) - MIN(pub)) / 3600000.0 h FROM story WHERE feed = ? AND first = 1", feed)[0].h) || 0).toFixed(1),
        everythingNewRounds: reads.slice(1).filter(r => r.n && r.fresh === r.n).length, // >0 = stories may have slipped past between reads
        last24h: this.rows(`SELECT ${SUMS} FROM story WHERE feed = ? AND pub > ?`, feed, now - 864e5)[0],
        newSinceStart: this.rows(`SELECT ${SUMS} FROM story WHERE feed = ? AND first = 0`, feed)[0],
        everything: this.rows(`SELECT ${SUMS} FROM story WHERE feed = ?`, feed)[0] };
    });
    const live = "feed IN ('Markets','Economics','Industries','Politics')";
    const uniq = w => this.rows(`SELECT COUNT(*) all_stories, SUM(t) india_headline, SUM(x AND NOT t) india_summary_only, SUM((t OR x) AND c) india_clips FROM (SELECT id, MAX(title) t, MAX(text) x, MAX(clip) c FROM story WHERE ${w} AND pub > ? GROUP BY id)`, now - 864e5)[0];
    return { started: iso(start), now: iso(now), hours: start ? +((now - start) / 3600e3).toFixed(1) : 0, runHours: RUN_HOURS,
      last24hEachStoryOnce: { fourLiveFeeds: uniq(live), insightsFeeds: uniq("NOT " + live) }, feeds };
  }
}

const counter = env => env.COUNTER.get(env.COUNTER.idFromName("main"), { locationHint: "apac" });
export default {
  async scheduled(e, env) { await counter(env).round(); },
  async fetch(req, env) {
    return new Response(JSON.stringify(await counter(env).report(), null, 1), { headers: { "Content-Type": "application/json", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } });
  },
};
