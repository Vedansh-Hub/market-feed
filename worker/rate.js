// ---------- Important headlines, judged by Claude Opus (18 Dec, owner) ----------
// Replaces the keyword rules. Headlines are delivered first, unmarked; the hub then sends each NEW
// headline here (never awaited on the delivery path), Opus judges it with the owner's definition
// below, and the hub re-sends it with `ai` = { l: "major" | "notable" | "normal", w: why }
// about a second later. Opus slow or down = headlines simply stay unmarked.
//
// Teaching (owner: "train it with time"): the owner marks headlines on their own devices (admin key);
// each mark is saved in D1 (table ai_teach), wins over Opus for that headline, and the newest
// TEACH_MAX of them are added to the instructions as examples of their taste.
//
// Cost guard: at most env.AI_DAILY_MAX (default DAILY_MAX) ratings per UTC day; then nothing until
// the next day. One Rater object for everyone, near India.

export const MODEL = "claude-opus-5-5";
const DAILY_MAX = 2500;   // ~800 new headlines a day normally; Opus ≈ $0.0016 each → cap ≈ $4/day
const PARALLEL = 4;       // ratings at once
const QUEUE_MAX = 400;    // more waiting than this (a flood after an outage): the oldest are dropped
const TEACH_MAX = 150;    // owner's examples added to the instructions
const TEACH_REFRESH = 10 * 60e3;

// The owner's own definition (18 Dec): important = big enough to make a difference.
export const SYSTEM_OWNER = `You pick the important headlines for MKT FLASH, a live news feed read by Indian stock market investors.
A headline is important when it is big enough to make a difference: news that gives investors a big opportunity, or an important heads-up about a coming risk. These are the headlines that should grab a reader's attention. Judge only the headline.

It can come from anywhere, good or bad, in India or the world, for example:
- geopolitics: wars, sanctions, a country banning exports of a key material (like China banning tungsten exports), big trade deals or tariffs
- government action, regulation and policy changes: RBI or Fed rate decisions, SEBI rules, big tax cuts or tax rises, bans, major official data surprises
- a big event at a company: a large fraud, a collapse or default, a huge deal or takeover, a major plant shutdown or disaster, a ban on a big firm
- commodities: a big mine flooding, supply shocks, OPEC cuts, El Nino or monsoon risk, sharp price spikes or crashes
- disasters and shocks: a big cyclone approaching, a terrorist attack, a plane crash, a pandemic scare
- markets: a big crash or a huge rally (not ordinary daily moves of a few hundred points), a currency at a record
- frauds and scandals that hit many investors

Not important: routine daily market reports and small moves, ordinary company results and appointments, broker tips and target prices, opinion, explainers, live blogs, previews, polls and forecasts, routine notices and filings, small local news, sport, lifestyle, and follow-up stories that only repeat news that already broke.

Levels: "major" = big news most investors should see now; "notable" = important for a sector or a group of investors; "normal" = everything else.
Answer with only JSON: {"level":"major|notable|normal","why":"one short line on the opportunity or risk, or empty for normal","sectors":["up to 3 affected sectors, or none"]}`;

// The owner's marks, as examples (newest first). `rows` = [{title, level}]
export function withExamples(rows) {
  if (!rows.length) return SYSTEM_OWNER;
  const name = { major: "major", notable: "notable", normal: "normal (not important)" };
  return SYSTEM_OWNER + "\n\nThe owner of MKT FLASH has marked these headlines. They show the owner's taste: follow it for similar news.\n" +
    rows.map(r => `- ${name[r.level] || r.level}: ${String(r.title).slice(0, 300)}`).join("\n");
}

// Reads Claude's answer. Anything unexpected = no rating (the headline stays unmarked).
export function readAnswer(text) {
  try {
    const o = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
    if (!["major", "notable", "normal"].includes(o.level)) return null;
    return { l: o.level, w: o.level === "normal" ? "" : String(o.why || "").slice(0, 200) };
  } catch { return null; }
}

// One headline → { l, w } or null. `client` = an Anthropic client.
export async function rateOne(client, system, title, site, model = MODEL) {
  const res = await client.messages.create({
    model, max_tokens: 2000,
    output_config: { effort: "low" },
    system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
    messages: [{ role: "user", content: `Source: ${site}\nHeadline: ${title}` }],
  });
  if (res.stop_reason === "refusal") return null;
  return readAnswer(res.content.filter(b => b.type === "text").map(b => b.text).join(""));
}

const day = () => new Date().toISOString().slice(0, 10);

// A tiny client for Claude's Messages API (POST /v1/messages), same shape as the official library's
// `messages.create`. Why not the official library: bundled into the Worker it makes the whole script
// 17× bigger (94 KB → 1.66 MB), and every part of the Worker, the headline hub included, would load
// slower after each restart. Speed comes first (owner's rule 1), so this one call is made directly.
// Retries twice on overload / rate limits / server errors, 20 s limit per try.
export function apiClient(key, base = "https://api.anthropic.com") {
  return { messages: { create: async body => {
    for (let attempt = 0; ; attempt++) {
      const res = await fetch(base.replace(/\/$/, "") + "/v1/messages", {
        method: "POST", signal: AbortSignal.timeout(20e3),
        headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      if (res.ok) return res.json();
      const retry = res.status === 429 || res.status === 529 || res.status >= 500;
      if (!retry || attempt >= 2) { const e = new Error((await res.text()).slice(0, 200)); e.status = res.status; throw e; }
      await new Promise(r => setTimeout(r, (+res.headers.get("retry-after") || 0) * 1000 || 500 * 2 ** attempt));
    }
  } } };
}

export class Rater {
  constructor(state, env) {
    this.state = state; this.env = env;
    this.queue = []; this.active = 0; this.client = null;
    this.examples = null; this.examplesAt = 0;
    this.used = { day: "", n: 0 }; this.lastError = ""; this.done = 0;
    state.blockConcurrencyWhile(async () => { this.used = (await state.storage.get("used")) || this.used; });
  }

  async system() {
    if (this.examples && Date.now() - this.examplesAt < TEACH_REFRESH) return this.examples;
    let rows = [];
    try {
      if (this.env.ARCHIVE) rows = (await this.env.ARCHIVE.prepare("SELECT title, level FROM ai_teach ORDER BY at DESC LIMIT ?").bind(TEACH_MAX).all()).results;
    } catch {} // no table yet: no examples
    this.examplesAt = Date.now();
    return (this.examples = withExamples(rows));
  }

  async getClient() {
    return (this.client ||= apiClient(this.env.ANTHROPIC_API_KEY, this.env.AI_BASE_URL));
  }

  // Counts one rating against today's cap; false = cap reached.
  take() {
    const max = +this.env.AI_DAILY_MAX || DAILY_MAX;
    if (this.used.day !== day()) this.used = { day: day(), n: 0 };
    if (this.used.n >= max) return false;
    this.used.n++;
    this.state.storage.put("used", this.used).catch(() => {});
    return true;
  }

  // Waits for a free slot, then rates. Resolves null when skipped, capped or failed.
  run(job) {
    return new Promise(resolve => {
      this.queue.push({ ...job, resolve });
      while (this.queue.length > QUEUE_MAX) this.queue.shift().resolve(null);
      this.pump();
    });
  }
  pump() {
    while (this.active < PARALLEL && this.queue.length) {
      const job = this.queue.shift();
      this.active++;
      (async () => {
        if (!this.take()) return null;
        try {
          const r = await rateOne(await this.getClient(), await this.system(), job.title, job.site, this.env.AI_MODEL || MODEL);
          this.done++;
          return r;
        } catch (e) { this.lastError = `${new Date().toISOString()} ${e.status || ""} ${e.message}`.slice(0, 300); return null; }
      })().then(r => job.resolve(r)).finally(() => { this.active--; this.pump(); });
    }
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === "/rate" && request.method === "POST") {
      // [{id, title, site}] → [{id, ai}] (only the ones rated)
      if (!this.env.ANTHROPIC_API_KEY) return Response.json([]);
      let list = [];
      try { list = (await request.json()).slice(0, 200); } catch {}
      const out = await Promise.all(list.map(async it => ({ id: it.id, ai: await this.run({ title: String(it.title || "").slice(0, 500), site: String(it.site || "").slice(0, 60) }) })));
      return Response.json(out.filter(x => x.ai));
    }
    if (url.pathname === "/taught") { this.examples = null; return new Response("ok"); }
    if (url.pathname === "/status") {
      if (this.used.day !== day()) this.used = { day: day(), n: 0 };
      return Response.json({ model: this.env.AI_MODEL || MODEL, key: !!this.env.ANTHROPIC_API_KEY, today: this.used, cap: +this.env.AI_DAILY_MAX || DAILY_MAX,
        waiting: this.queue.length, active: this.active, ratedSinceStart: this.done, lastError: this.lastError });
    }
    return new Response("not here", { status: 404 });
  }
}

// ---------- The owner's teaching marks (D1, table ai_teach) ----------
export async function teachTable(db) {
  await db.prepare("CREATE TABLE IF NOT EXISTS ai_teach (id TEXT PRIMARY KEY, title TEXT NOT NULL, site TEXT, level TEXT NOT NULL, ai TEXT, at INTEGER NOT NULL)").run();
}
