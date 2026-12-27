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

import { pageAuthor } from "./author.js";
import { OWN_WORDS } from "./ownwords.js";
import { ownLine, LINE_MODEL } from "./ownline.js";
import { TAG_RULES, TAG_SYSTEM, cleanTags, readTags } from "./tags.js";
import { pickSame, GROUP_MODEL } from "./group.js";
import { meterUse, meterBatch, useOf } from "./aicost.js";
import { noteRefusal, noteSpeed } from "./limits.js";
export const MODEL = "claude-opus-5-5";
const DAILY_MAX = 2500;   // ~800 new headlines a day normally; Opus ≈ $0.0016 each → cap ≈ $4/day
const PARALLEL = 8;       // calls at once (ratings + tags)
const QUEUE_MAX = 400;    // more waiting than this (a flood after an outage): the oldest are dropped
const TEACH_MAX = 150;    // owner's examples added to the instructions
const TEACH_REFRESH = 10 * 60e3;
const SUMMARY_MAX = 80;   // article summaries a day (only red "Important" headlines: ~20 a day)
const GROUP_MAX = 1500;   // same-story checks a day by Haiku (~400 a day; worker/group.js)
const USED_V = 2;        // raise to restart today's summary counts once (see the Rater constructor)
const LINE_MAX = 4000;    // headlines a day that get our own line in place of the publisher's description (~1,300 on a weekday; owner, 27 Dec)
const SEARCH_MAX = 200;  // headlines a day whose summary may come from a web search (1 cent a search, at most 2 each; 60 from 20 to 27 Dec; owner, 27 Dec: 200)
const SHORT_MAX = 400;    // short Notable summaries a day by Haiku (~150 a day; owner, 18 Dec)
export const SUMMARY_MODEL = "claude-sonnet-5-5"; // red summaries (owner, 18 Dec: Sonnet, same detailed 3-5 sentences; Opus still rates)
export const SHORT_MODEL = "claude-haiku-5-5"; // Notable summaries: Haiku (tested: same quality for this job, ~$1/month)
// Topic tags (owner, 18 Dec: "tagging can be done by Haiku"): a second, cheap call next to the Opus rating, with
// only the tag list (TAG_SYSTEM). Measured on 1,000 headlines: ~$4/month vs ~$55/month with the tag list inside
// Opus's rating call. Cloudflare var TAG_MODEL = "same" puts the tags back into the Opus call.
export const TAG_MODEL = "claude-haiku-5-5";
const TAG_MAX = 3000;     // tag calls a day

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

// The same instructions with topic tags (worker/tags.js): the LIVE instructions since the owner's
// tag rework (18 Dec). SYSTEM_OWNER alone is kept for the model-comparison test and the guide writer.
export const SYSTEM_TAGGED = SYSTEM_OWNER.replace(/\nAnswer with only JSON:[\s\S]*$/, TAG_RULES +
  '\n\nAnswer with only JSON: {"level":"major|notable|normal","why":"one short line on the opportunity or risk, or empty for normal","tags":["0 to 4 names from the tag list"]}');

// ---------- Haiku screen before Opus (owner, 20 Dec: cost ideas 1 + 3; TESTING, not live) ----------
// One cheap Haiku call per new headline does two jobs: picks the topic tags (replaces tagOne) and says
// whether the headline COULD be Important/Notable. Only those go on to the Opus rating; "routine" ones are
// stored as normal without Opus. Leaning: missing an important headline is much worse than an extra Opus call.
export const SCREEN_MODEL = "claude-haiku-5-5";
// Kept off the live feed, never rated by Opus (owner, 24 Dec): "off" = sport / entertainment without a business
// angle, "politics" = party politics that can't move a market. They stay in the Archive.
export const OFF_RULES = `
"off" is ONLY for headlines that are plainly about sport or entertainment and give an investor nothing: match results, scores, players, squads, records and sports rows; film, series and music reviews, trailers, casting, release dates and what to watch; how much one film earned at the box office; actors, singers, influencers, reality shows, celebrity homes, weddings, feuds and gossip.
It is NOT "off" when there is a business angle: a company, brand, broadcaster, studio, streaming service, cinema chain or team as a business (results, shares, deals, stakes, funding, layoffs, ad spending), media or sponsorship rights, a league's or an industry's money, tax, regulation, a ban, a court or fraud case involving a company or investors, a celebrity's stake, IPO or start-up, tourism or consumer demand from an event.

"politics" is ONLY for party politics that cannot move a market: politicians' remarks, insults, apologies and rows; party workers clashing or vandalising; single politicians joining, quitting or rising in a party; candidate lists, seat-sharing talk, ticket hopes and rallies; slogans and uproar in Parliament; voter-roll, defamation and similar cases between politicians; politicians' personal lives; tributes and symbolic visits; year-in-review pieces on a state's politics; the same kind of story from other countries.
It is NOT "politics" when it could matter to investors: elections being called, voting, exit polls and results; a government falling, a party joining or leaving the ruling side, a Prime Minister, Chief Minister, President or minister taking office, resigning or being arrested, a leader returning from exile; bills passed or stalled; any policy, scheme, tax, spending, subsidy, cash or free-power promise, quota, permission, court ruling or regulation; strikes, bandhs, clashes, riots, curfews or protests about work, land, a project or a port; anything that names a company, port, industry or project; the Prime Minister, finance or commerce minister or RBI speaking about the economy, prices, trade or jobs; relations between countries, war, borders, terror, the military, sanctions, trade, visas.

Everything else is never "off" or "politics", however light it is: crime, weather, accidents, crowds and queues, science, technology, health, travel, shopping, jobs, exams, festivals, market holidays, "Santa rally". A businessperson in the news is not a celebrity story. In doubt: answer "routine" (or "unsure" if it could matter).
`;
export const SCREEN_SYSTEM = `You do the first pass on new headlines for MKT FLASH, a live news feed read by Indian stock market investors. A stronger AI later judges which headlines are important; your job is only to decide which headlines it must look at, and to pick topic tags. Judge only the headline.

The stronger AI uses this definition:
` + SYSTEM_OWNER.replace(/^You pick[^\n]*\n/, "").replace(/\nLevels:[\s\S]*$/, "") + `

Your screen answer, one of:
- "major": could well be big news most investors should see now
- "notable": could matter to a sector or a group of investors
- "unsure": probably not, but it could be important (a policy, a large company, a commodity, a shock, a big number, a deal, a ban, a fraud, a disaster, a record, a stock market listing, a health scare, a worrying trend in data)
- "routine": clearly ordinary: daily market reports and small moves, ordinary results and appointments, broker tips and target prices, opinion, explainers, live blogs, previews, small local news, sport, lifestyle
- "off": a sports or entertainment story with no business angle (see below)
- "politics": party politics that cannot move a market (see below)
Missing an important headline is much worse than sending one too many: when in doubt, answer "unsure", never "routine".
` + OFF_RULES + TAG_RULES + `

Answer with only JSON: {"screen":"major|notable|unsure|routine|off|politics","tags":["0 to 4 names from the tag list"]}`;
// Haiku sometimes answers, then corrects itself ("Wait, … Correcting: {…}"): the LAST complete answer counts.
export function readScreen(text, site = "") {
  const found = String(text).match(/\{[^{}]*\}/g) || [];
  for (let i = found.length - 1; i >= 0; i--) {
    try {
      const o = JSON.parse(found[i]);
      if (!["major", "notable", "unsure", "routine", "off", "politics"].includes(o.screen)) continue;
      return { screen: o.screen, t: Array.isArray(o.tags) ? cleanTags(o.tags, site) : cleanTags([], site) };
    } catch {}
  }
  return null;
}
// The owner's flags (owner, 20 Dec: "what happens to the model we train with our flags?"): the screen sees the owner's
// Important/Notable marks too, so a kind of story the owner keeps flagging is never screened out as routine.
// Only those two levels: a "normal" mark must never teach the screen to drop more.
export function screenWithMarks(rows = []) {
  const keep = rows.filter(r => r.level === "major" || r.level === "notable");
  if (!keep.length) return SCREEN_SYSTEM;
  return SCREEN_SYSTEM + "\n\nThe owner of MKT FLASH marked these headlines as important. They show the owner's taste: a headline like any of them is never \"routine\". They are only extra examples: everything above still applies to all other headlines.\n" +
    keep.map(r => `- ${r.level}: ${String(r.title).slice(0, 300)}`).join("\n");
}
export async function screenOne(client, title, site, model = SCREEN_MODEL, system = SCREEN_SYSTEM) {
  const res = await client.messages.create({
    model, max_tokens: 1000,
    output_config: { effort: "low" },
    system: [{ type: "text", text: system, cache_control: { type: "ephemeral", ttl: "1h" } }],
    messages: [{ role: "user", content: `Source: ${site}\nHeadline: ${title}` }],
  }, { job: "screen" });
  if (res.stop_reason === "refusal") return null;
  const r = readScreen(res.content.filter(b => b.type === "text").map(b => b.text).join(""), site);
  if (r) r.usage = res.usage;
  return r;
}

// The full instructions: the owner's definition (fixed, in this file), then the importance guide
// (written by the model itself from experience, kept in D1 table ai_guide), then the owner's marks
// (D1 table ai_teach) as examples. All three live on OUR side, so a different model gets the same
// knowledge the day it is switched on (owner, 18 Dec). `rows` = [{title, level}], newest first.
export function withExamples(rows, guide = "", tagged = false) {
  let sys = tagged ? SYSTEM_TAGGED : SYSTEM_OWNER;
  if (guide) sys += "\n\nThe MKT FLASH importance guide (written from experience with the owner's corrections; follow it):\n" + guide.slice(0, 12000);
  if (!rows.length) return sys;
  const name = { major: "major", notable: "notable", normal: "normal (not important)" };
  return sys + "\n\nThe owner of MKT FLASH has marked these headlines. They show the owner's taste: follow it for similar news.\n" +
    rows.map(r => `- ${name[r.level] || r.level}: ${String(r.title).slice(0, 300)}`).join("\n");
}

// Reads Claude's answer. Anything unexpected = no rating (the headline stays unmarked).
export function readAnswer(text, site = "") {
  try {
    const o = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
    if (!["major", "notable", "normal"].includes(o.level)) return null;
    const r = { l: o.level, w: o.level === "normal" ? "" : String(o.why || "").slice(0, 200) };
    // Topic tags (TAGS in tags.js), only when the instructions asked for them (SYSTEM_TAGGED):
    // [] = no tag (the page then drops its instant keyword chips too).
    if (Array.isArray(o.tags)) r.t = cleanTags(o.tags, site);
    return r;
  } catch { return null; }
}

// One headline → { l, w } or null. `client` = an Anthropic client.
// Tags alone (TAG_SYSTEM) → [names] or null.
export async function tagOne(client, title, site, model = TAG_MODEL) {
  const res = await client.messages.create({
    model, max_tokens: 1000,
    output_config: { effort: "low" },
    system: [{ type: "text", text: TAG_SYSTEM, cache_control: { type: "ephemeral" } }],
    messages: [{ role: "user", content: `Source: ${site}\nHeadline: ${title}` }],
  }, { job: "tag" });
  if (res.stop_reason === "refusal") return null;
  return readTags(res.content.filter(b => b.type === "text").map(b => b.text).join(""), site);
}

export async function rateOne(client, system, title, site, model = MODEL) {
  const res = await client.messages.create({
    model, max_tokens: 2000,
    output_config: { effort: "low" },
    system: [{ type: "text", text: system, cache_control: { type: "ephemeral", ttl: "1h" } }],
    messages: [{ role: "user", content: `Source: ${site}\nHeadline: ${title}` }],
  }, { job: "rate" });
  if (res.stop_reason === "refusal") return null;
  return readAnswer(res.content.filter(b => b.type === "text").map(b => b.text).join(""), site);
}

const day = () => new Date().toISOString().slice(0, 10);

// A tiny client for Claude's Messages API (POST /v1/messages), same shape as the official library's
// `messages.create`. Why not the official library: bundled into the Worker it makes the whole script
// 17× bigger (94 KB → 1.66 MB), and every part of the Worker, the headline hub included, would load
// slower after each restart. Speed comes first (owner's rule 1), so this one call is made directly.
// Retries twice on overload / rate limits / server errors, 20 s limit per try.
// `meter` = {db: raw D1 binding, page: "Insights"…}: every answer's real token use goes to the Console's AI cost page
// (worker/aicost.js). `opt.job` = which of the page's jobs asked (worker/aijobs.js), `opt.units` = how many things it
// handled (headlines, titles, releases). Optional; a failed meter write never touches the AI work.
export function apiClient(key, base = "https://api.anthropic.com", meter = null) {
  const root = base.replace(/\/$/, "");
  const hdr = { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" };
  // A refusal that comes from a limit (credit, spending limit, key) is noted for Console → Limits. Never awaited.
  const refused = async res => { const text = await res.text(), e = new Error(text.slice(0, 200)); e.status = res.status; if (meter) noteRefusal(meter.db, meter.page, res.status, text); return e; };
  const call = async (url, init = {}) => {
    const res = await fetch(url, { ...init, signal: AbortSignal.timeout(30e3), headers: hdr });
    if (!res.ok) throw await refused(res);
    return res;
  };
  return {
  // Message Batches (Insights, 20 Dec): half price, answered within minutes to hours. Results = JSON lines by custom_id.
  batches: {
    create: async requests => (await call(root + "/v1/messages/batches", { method: "POST", body: JSON.stringify({ requests }) })).json(),
    get: async id => (await call(root + "/v1/messages/batches/" + encodeURIComponent(id))).json(),
    results: async url => { const t = await (await call(url)).text(); if (meter) await meterBatch(meter.db, meter.page, t); return t; },
  },
  messages: { create: async (body, opt = {}) => {
    for (let attempt = 0; ; attempt++) {
      const res = await fetch(base.replace(/\/$/, "") + "/v1/messages", {
        method: "POST", signal: AbortSignal.timeout(opt.timeout || 20e3),
        headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      if (res.ok) {
        const out = await res.json();
        // Not awaited: the answer goes back at once (a held headline never waits for the meter's database write).
        if (meter) meterUse(meter.db, meter.page, out.model || body.model, useOf(out.usage), false, 1, Date.now(), opt.job, opt.units), noteSpeed(meter.db, meter.page, res.headers, out.model || body.model);
        return out;
      }
      const retry = res.status === 429 || res.status === 529 || res.status >= 500;
      if (!retry || attempt >= 2) throw await refused(res);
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
    state.blockConcurrencyWhile(async () => {
      this.used = (await state.storage.get("used")) || this.used;
      // One-off (19 Dec): today's summary counts were used up by hub restarts re-asking the same headlines (fixed in
      // the hub); start them again once so today's headlines get summaries.
      if (this.used.day === day() && this.used.v !== USED_V) { this.used = { ...this.used, s: 0, ns: 0, nw: 0, v: USED_V }; state.storage.put("used", this.used).catch(() => {}); }
    });
  }

  async system() {
    if (this.examples && Date.now() - this.examplesAt < TEACH_REFRESH) return this.examples;
    let rows = [], guide = "";
    try {
      if (this.env.ARCHIVE) rows = (await this.env.ARCHIVE.prepare("SELECT title, level FROM ai_teach ORDER BY at DESC LIMIT ?").bind(TEACH_MAX).all()).results;
    } catch {} // no table yet: no examples
    try { if (this.env.ARCHIVE) guide = (await currentGuide(this.env.ARCHIVE))?.text || ""; } catch {}
    this.examplesAt = Date.now();
    this.screenSys = screenWithMarks(rows);
    return (this.examples = withExamples(rows, guide, this.tagsInRating()));
  }

  // "same" = tags inside the Opus rating call (code 44); otherwise a separate call on TAG_MODEL.
  tagsInRating() { return (this.env.TAG_MODEL || TAG_MODEL) === "same"; }

  async getClient() {
    return (this.client ||= apiClient(this.env.ANTHROPIC_API_KEY, this.env.AI_BASE_URL, this.env.ARCHIVE ? { db: this.env.ARCHIVE, page: "Live feed" } : null));
  }

  // Counts one rating against today's cap; false = cap reached.
  take(kind) {
    const max = +this.env.AI_DAILY_MAX || DAILY_MAX;
    if (this.used.day !== day()) this.used = { day: day(), n: 0, s: 0, v: USED_V };
    if (kind === "group") {
      if ((this.used.ng || 0) >= (+this.env.AI_GROUP_MAX || GROUP_MAX)) return false;
      this.used.ng = (this.used.ng || 0) + 1;
    } else if (kind === "line") {
      if ((this.used.nl || 0) >= (+this.env.AI_LINE_MAX || LINE_MAX)) return false;
      this.used.nl = (this.used.nl || 0) + 1;
    } else if (kind === "search") {
      if ((this.used.nw || 0) >= (+this.env.AI_SEARCH_MAX || SEARCH_MAX)) return false;
      this.used.nw = (this.used.nw || 0) + 1;
    } else if (kind === "short") {
      if ((this.used.ns || 0) >= (+this.env.AI_SHORT_MAX || SHORT_MAX)) return false;
      this.used.ns = (this.used.ns || 0) + 1;
    } else if (kind === "tag" || kind === "screen") { // the screen replaces the tag call: same daily cap
      if ((this.used.nt || 0) >= TAG_MAX) return false;
      this.used.nt = (this.used.nt || 0) + 1;
    } else if (kind === "sum") {
      if ((this.used.s || 0) >= (+this.env.AI_SUMMARY_MAX || SUMMARY_MAX)) return false;
      this.used.s = (this.used.s || 0) + 1;
    } else {
      if (this.used.n >= max) return false;
      this.used.n++;
    }
    this.state.storage.put("used", this.used).catch(() => {});
    return true;
  }

  // Waits for a free slot, then rates. Resolves null when skipped, capped or failed.
  run(job) {
    return new Promise(resolve => {
      if (job.front) this.queue.unshift({ ...job, resolve }); else this.queue.push({ ...job, resolve });
      while (this.queue.length > QUEUE_MAX) this.queue.shift().resolve(null);
      this.pump();
    });
  }
  pump() {
    while (this.active < PARALLEL && this.queue.length) {
      const first = this.queue.findIndex(j => j.kind !== "line"); // ratings, repeats and Highlights go before the lines
      const [job] = this.queue.splice(Math.max(0, first), 1);
      this.active++;
      (async () => {
        if (!this.take(job.kind)) { (this.capped ||= {})[job.kind || "rate"] = (this.capped[job.kind || "rate"] || 0) + 1; return null; }
        job.started?.(); // a rating that got past the cap starts its tag call now
        try {
          const model = this.env.AI_MODEL || MODEL;
          const r = job.kind === "group" ? await pickSame(await this.getClient(), job, job.cands, this.env.GROUP_MODEL || GROUP_MODEL).then(n => n >= 0 ? job.cands[n].id : null)
            : job.kind === "short" ? await summarise(await this.getClient(), job, this.env.SHORT_MODEL || SHORT_MODEL, fetchArticle, true, () => this.take("search"))
            : job.kind === "sum" ? await summarise(await this.getClient(), job, this.env.SUMMARY_MODEL || SUMMARY_MODEL, fetchArticle, false, () => this.take("search"))
            : job.kind === "screen" ? await screenOne(await this.getClient(), job.title, job.site, this.env.SCREEN_MODEL || SCREEN_MODEL, (await this.system(), this.screenSys || SCREEN_SYSTEM)).then(r => (r && delete r.usage, r))
            : job.kind === "line" ? await ownLine(await this.getClient(), job, this.env.LINE_MODEL || LINE_MODEL)
            : job.kind === "tag" ? await tagOne(await this.getClient(), job.title, job.site, this.env.TAG_MODEL || TAG_MODEL)
            : await rateOne(await this.getClient(), await this.system(), job.title, job.site, model);
          this.done++;
          if (r == null) (this.empty ||= {})[job.kind || "rate"] = ((this.empty ||= {})[job.kind || "rate"] || 0) + 1; // answered nothing (SKIP, no text…)
          return r;
        } catch (e) { this.lastError = `${new Date().toISOString()} ${job.kind || "rate"} ${e.status || ""} ${e.message}`.slice(0, 300); return null; }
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
      const sep = !this.tagsInRating();
      const out = await Promise.all(list.map(async it => {
        const job = { title: String(it.title || "").slice(0, 500), site: String(it.site || "").slice(0, 60) };
        // Rating (Opus) and tags (Haiku) at the same time (the tag call starts once the rating passed the daily
        // cap, ahead of the queue); tags join the rating's answer.
        // Haiku screen first (owner, 20 Dec; var AI_SCREEN="0" = off): one call gives the tags and drops the clearly
        // routine headlines, which are stored as normal without Opus. No answer (capped, failed) = the old way.
        if (sep && this.env.AI_SCREEN !== "0") {
          const s = await this.run({ ...job, kind: "screen" });
          if (s && s.screen === "routine") return { id: it.id, ai: { l: "normal", w: "", t: s.t, sc: 1 } };
          const away = x => x && (x.screen === "off" || x.screen === "politics");
          if (away(s)) { // asked twice (~0.5 s more, only for these ~65 a day): hidden only if Haiku says so both times, else shown
            const again = await this.run({ ...job, kind: "screen" });
            if (!away(again)) return { id: it.id, ai: { l: "normal", w: "", t: s.t, sc: 1 } };
          }
          if (away(s)) return { id: it.id, ai: { l: "normal", w: "", t: s.t, sc: 1, off: s.screen } }; // kept off the live feed
          if (s) {
            const ai = await this.run(job);
            if (ai) ai.t = s.t;
            return { id: it.id, ai };
          }
        }
        let tagP = null;
        const ai = await this.run({ ...job, started: sep ? () => { tagP = this.run({ ...job, kind: "tag", front: true }); } : undefined });
        const t = tagP ? await tagP : null;
        if (ai && sep) ai.t = t || cleanTags([], job.site);
        return { id: it.id, ai };
      }));
      return Response.json(out.filter(x => x.ai));
    }
    if (url.pathname === "/summary" && request.method === "POST") {
      // [{id, title, link, site}] → [{id, s, au}] (s = the summary, au = the author the page names; at least one of them)
      if (!this.env.ANTHROPIC_API_KEY) return Response.json([]);
      let list = [];
      try { list = (await request.json()).slice(0, 30); } catch {}
      const out = await Promise.all(list.map(async it => {
        const note = { site: String(it.site || "").slice(0, 60) };
        const s = await this.run({ note, kind: it.short ? "short" : "sum", title: String(it.title || "").slice(0, 500), link: String(it.link || ""), site: String(it.site || "").slice(0, 60), summary: String(it.summary || "").slice(0, 1000) });
        return { id: it.id, ...(s ? { s } : {}), ...(note.au ? { au: note.au } : {}) };
      }));
      return Response.json(out.filter(x => x.s || x.au));
    }
    if (url.pathname === "/line" && request.method === "POST") {
      // {id, title, site, summary: the publisher's description} → {id, s} (s = our own line, "" = none for good) or {} (no answer: capped, failed)
      let it = null; try { it = await request.json(); } catch {}
      if (!this.env.ANTHROPIC_API_KEY || !it?.summary) return Response.json({});
      const r = await this.run({ kind: "line", title: String(it.title || "").slice(0, 500), site: String(it.site || "").slice(0, 60), summary: String(it.summary).slice(0, 1500) });
      if (r) { const c = this.lines ||= { ok: 0, second: 0, empty: 0, hidden: 0 }; c[r.w || "ok"]++; if (r.line && r.log.length) c.second++; }
      return Response.json(r ? { id: it.id, s: r.line } : {});
    }
    if (url.pathname === "/group" && request.method === "POST") {
      // [{id, title, site, cands: [{id, title, site}]}] → [{id, same}] (same = id of the earlier headline of the same event)
      if (!this.env.ANTHROPIC_API_KEY) return Response.json([]);
      let list = [];
      try { list = (await request.json()).slice(0, 50); } catch {}
      const clean = o => ({ id: String(o.id || ""), title: String(o.title || "").slice(0, 300), site: String(o.site || "").slice(0, 60) });
      const out = await Promise.all(list.map(async it => {
        const cands = (Array.isArray(it.cands) ? it.cands : []).slice(0, 15).map(clean).filter(o => o.id);
        return { id: it.id, same: cands.length ? await this.run({ kind: "group", ...clean(it), cands }) : null };
      }));
      return Response.json(out.filter(x => x.same));
    }
    if (url.pathname === "/guide/write" && request.method === "POST") {
      // Rewrites the importance guide when it is due (or always, with {"force": true}).
      if (!this.env.ANTHROPIC_API_KEY || !this.env.ARCHIVE) return Response.json({ ok: false, reason: "no key or no database" });
      if (this.writing) return Response.json({ ok: false, reason: "already writing" });
      let b = {}; try { b = await request.json(); } catch {}
      this.writing = true;
      try {
        const r = await rewriteGuide(this.env.ARCHIVE, await this.getClient(), this.env.AI_MODEL || MODEL, !!b.force);
        if (r.ok) this.examples = null;
        return Response.json(r);
      } catch (e) { this.lastError = `${new Date().toISOString()} guide ${e.status || ""} ${e.message}`.slice(0, 300); return Response.json({ ok: false, reason: e.message.slice(0, 200) }); }
      finally { this.writing = false; }
    }
    if (url.pathname === "/taught") { this.examples = null; return new Response("ok"); }
    if (url.pathname === "/status") {
      if (this.used.day !== day()) this.used = { day: day(), n: 0, v: USED_V };
      return Response.json({ model: this.env.AI_MODEL || MODEL, key: !!this.env.ANTHROPIC_API_KEY, today: this.used, cap: +this.env.AI_DAILY_MAX || DAILY_MAX,
        caps: { rate: +this.env.AI_DAILY_MAX || DAILY_MAX, tag: TAG_MAX, group: +this.env.AI_GROUP_MAX || GROUP_MAX, sum: +this.env.AI_SUMMARY_MAX || SUMMARY_MAX, short: +this.env.AI_SHORT_MAX || SHORT_MAX, search: +this.env.AI_SEARCH_MAX || SEARCH_MAX, line: +this.env.AI_LINE_MAX || LINE_MAX }, // Console → Limits
        waiting: this.queue.length, active: this.active, ratedSinceStart: this.done, lastError: this.lastError, empty: this.empty || {}, capped: this.capped || {}, lines: this.lines || {} });
    }
    return new Response("not here", { status: 404 });
  }
}

// ---------- The owner's teaching marks (D1, table ai_teach) ----------
export async function teachTable(db) {
  await db.prepare("CREATE TABLE IF NOT EXISTS ai_teach (id TEXT PRIMARY KEY, title TEXT NOT NULL, site TEXT, level TEXT NOT NULL, ai TEXT, at INTEGER NOT NULL)").run();
}

// ---------- The importance guide (owner, 18 Dec: "a copy, written by the current model, of what is
// important and what is notable, which it updates from time to time with its own learnings") ----------
// D1 table ai_guide keeps every version. The newest one is added to the instructions for every rating.
// It is rewritten by the model itself from: the owner's definition, the current guide, the owner's
// marks (ai_teach) and its own recent decisions (archive items with `ai`). When: the Worker checks every
// hour at :30; due when there is no guide yet, when the newest is 7+ days
// old (owner, 18 Dec: once a week only, no early rewrite after N flags). The owner can also press "Rewrite now" on /admin.
const GUIDE_DAYS = 7;
export async function guideTable(db) {
  await db.prepare("CREATE TABLE IF NOT EXISTS ai_guide (v INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, model TEXT, text TEXT NOT NULL, marks INTEGER, note TEXT)").run();
}
export async function currentGuide(db) {
  try { return await db.prepare("SELECT v, at, model, text, marks, note FROM ai_guide ORDER BY v DESC LIMIT 1").first(); }
  catch { return null; } // no table yet
}

export const GUIDE_WRITER = `You keep the importance guide for MKT FLASH, a live news feed read by Indian stock market investors.
An AI reads this guide, together with the owner's definition below, before it judges every new headline as "major" (shown to readers as Important, red), "notable" (Notable, bronze) or "normal". That AI may be a different model from you, so the guide must be complete on its own.

Rewrite the WHOLE guide now, improved with what the evidence teaches:
- The owner's definition and the owner's own marks always win. Where the AI's decisions disagree with the owner's marks, work out the owner's rule and write it down.
- Keep the lessons from the current guide that are still right; drop or fix the ones the evidence shows are wrong.
- Be concrete: kinds of news, short example headlines, sizes and thresholds (how big a market move, deal, fine or disaster has to be), India and world.
- Sections: 1. Important (red)  2. Notable (yellow)  3. Not important  4. Tricky cases and the owner's corrections  5. What changed in this version (2-4 bullets).
- Plain text, short headings and bullets, at most 900 words. Write only the guide.`;

export async function rewriteGuide(db, client, model, force = false) {
  await guideTable(db); await teachTable(db);
  const cur = await currentGuide(db);
  const marksAll = (await db.prepare("SELECT COUNT(*) AS n FROM ai_teach").first())?.n || 0;
  const fresh = cur ? marksAll - (cur.marks || 0) : marksAll;
  const due = force || !cur || Date.now() - cur.at >= GUIDE_DAYS * 864e5;
  if (!due) return { ok: false, reason: "not due", v: cur?.v, newMarks: fresh };
  const marks = (await db.prepare("SELECT title, site, level, ai FROM ai_teach ORDER BY at DESC LIMIT 400").all()).results || [];
  let recent = [];
  try {
    const since = new Date(Date.now() - 7 * 864e5).toISOString();
    recent = ((await db.prepare("SELECT json FROM items WHERE published > ? AND json_extract(json, '$.ai.l') IN ('major', 'notable') ORDER BY published DESC LIMIT 250").bind(since).all()).results || [])
      .map(r => { try { return JSON.parse(r.json); } catch { return null; } }).filter(Boolean);
  } catch {}
  const name = { major: "Important", notable: "Notable", normal: "Not important" };
  const user = [
    "THE OWNER'S DEFINITION (fixed):\n" + SYSTEM_OWNER.slice(0, SYSTEM_OWNER.indexOf("Answer with only JSON")).trim(),
    "THE CURRENT GUIDE:\n" + (cur ? cur.text : "(none yet: write the first version)"),
    `THE OWNER'S MARKS (${marks.length}, newest first; "AI said" = what the AI had decided before the owner corrected it):\n` +
      (marks.map(m => `- ${name[m.level] || m.level}${m.ai && m.ai !== m.level ? ` (AI said ${name[m.ai] || m.ai})` : ""}: ${m.title} [${m.site || ""}]`).join("\n") || "(none yet)"),
    `THE AI'S RECENT DECISIONS (last 7 days, Important and Notable only, ${recent.length}; everything else was judged not important):\n` +
      (recent.map(it => `- ${name[it.ai.l]}${it.ai.by === "owner" ? " (owner)" : ""}: ${it.title}${it.ai.w ? " | why: " + it.ai.w : ""}`).join("\n") || "(none)"),
  ].join("\n\n");
  const res = await client.messages.create({
    model, max_tokens: 16000, output_config: { effort: "medium" },
    system: GUIDE_WRITER,
    messages: [{ role: "user", content: user }],
  }, { timeout: 180e3, job: "guide" });
  if (res.stop_reason === "refusal") return { ok: false, reason: "refused" };
  const text = res.content.filter(b => b.type === "text").map(b => b.text).join("").trim();
  if (text.length < 200) return { ok: false, reason: "answer too short" };
  await db.prepare("INSERT INTO ai_guide (at, model, text, marks, note) VALUES (?, ?, ?, ?, ?)")
    .bind(Date.now(), model, text.slice(0, 15000), marksAll, force ? "rewritten on request" : cur ? "scheduled" : "first version").run();
  const now = await currentGuide(db);
  return { ok: true, v: now.v, words: text.split(/\s+/).length };
}

// ---------- Short summaries of red "Important" articles (owner, 18 Dec) ----------
// The hub asks for one when a NEW headline (seen in the last 30 min) is rated major, or when the
// owner marks a recent one Important. We read the article page, take its text, and Claude writes
// 2-3 short sentences in its own words. Paywalls, blocked pages and pages that don't match the
// headline give no summary (the headline just stays as it is). Never more than SUMMARY_MAX a day.
const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", ndash: "–", mdash: "—", hellip: "…", rupee: "₹" };
const decode = s => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => e[0] === "#" ? String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENT[e.toLowerCase()] ?? m);
export function articleText(html) {
  // 1. Most news sites put the whole story in their structured data ("articleBody").
  let best = "";
  for (const m of html.matchAll(/"articleBody"\s*:\s*"((?:[^"\\]|\\.)*)"/g)) {
    try { const t = JSON.parse('"' + m[1] + '"'); if (t.length > best.length) best = t; } catch {}
  }
  best = decode(best.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
  if (best.length >= 500) return best.slice(0, 15000);
  // 2. Otherwise the page's paragraphs, without scripts, menus and footers.
  const body = html.replace(/<(script|style|noscript|svg|header|footer|nav|aside|form|figure)\b[\s\S]*?<\/\1>/gi, " ");
  const paras = [];
  for (const m of body.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)) {
    const t = decode(m[1].replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
    if (t.length >= 40) paras.push(t);
  }
  const text = paras.join("\n");
  if (text.length > best.length) best = text;
  // 3. ET's sector sites (ETEnergyWorld, ETGovernment, ETInfra, ETTelecom…; 27 Dec) have neither: the visible story is plain
  //    text between line breaks, and the same story stands in the page's own data under "body".
  if (best.length < 500) { const t = pageData(html); if (t.length > best.length) best = t; }
  return best.slice(0, 15000);
}
// Never on a page that says the story is for subscribers: its data can hold text a visitor isn't shown.
const LOCKED = /"isAccessibleForFree"\s*:\s*"?false|subscribe to (read|continue)|subscribers? only|subscriber-only|to continue reading|already a subscriber|unlock this (article|story)|this (article|story) is for (paid )?subscribers/i;
export function pageData(html) {
  if (LOCKED.test(html)) return "";
  const raw = html.match(/<script\b[^>]*id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i)?.[1];
  if (!raw) return "";
  let top = "";
  const look = (o, k, deep) => {
    if (typeof o === "string") { if (k === "body" && o.length > top.length) top = o; }
    else if (o && typeof o === "object" && deep < 12) for (const x in o) look(o[x], x, deep + 1);
  };
  try { look(JSON.parse(raw), "", 0); } catch { return ""; }
  return decode(top.replace(/<(script|style|figure)\b[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
}
// note = {site}: gets `au`, the author the page names (for share pictures; worker/author.js).
export async function fetchArticle(link, note = null) {
  if (!/^https:\/\//.test(link)) return "";
  const res = await fetch(link, { redirect: "follow", signal: AbortSignal.timeout(8e3), headers: {
    "User-Agent": "Mozilla/5.0 (compatible; MKTFlash/1.0; +https://mktflash.in)", Accept: "text/html,application/xhtml+xml" } });
  if (!res.ok || !/html/i.test(res.headers.get("content-type") || "")) return "";
  const html = (await res.text()).slice(0, 2e6);
  if (note) { try { note.au = pageAuthor(html, note.site); } catch {} }
  return articleText(html);
}
export const SUMMARY_SYSTEM = `You write the summary shown under an important headline on MKT FLASH, a live news feed read by Indian stock market investors. The reader has already read the headline.
Write a real summary of the article in 3 to 5 sentences, about 60 to 100 words:
- the key facts the headline does not already say: the main numbers, who, when, what comes next;
- the background a reader needs to understand it;
- what it means for investors: which sectors, stocks, rates or prices it affects and how, if the article supports it.
Rules: plain words, your own wording. ${OWN_WORDS} Do not repeat the headline. Do not retell the article's opening paragraph, and do not start with "X said" or a dateline. No quotes, no "on Friday"-style filler. Only facts from the article; no advice, no opinions.
Never describe the article or page itself (its length, layout, what it contains or leaves out); write only about the news.
If the text is not the article for this headline (a paywall, a cookie or error page, a different story) or has too little to summarise, answer exactly: SKIP`;
export const SUMMARY_SHORT = SUMMARY_SYSTEM.replace(/Write a real summary[\s\S]*?\n(?=Rules:)/,
  "Write a short summary in 2 or 3 sentences, about 35 to 55 words: the key facts the headline does not already say (numbers, who, what next), then what it means for investors if the article supports it.\n");
// Summaries are re-written when this number goes up (18 Dec: v1 read like the article's opening lines;
// v2 was 35 words, too short for the owner).
export const SUMMARY_V = 3; // 3 = longer (owner: "a decent summary, can be long")
// short = a Notable (bronze) headline: 2-3 sentences (owner, 18 Dec: "notable, so keep summary shorter").
// Article page not readable (blocked, paywalled, or too new): the model SEARCHES the web for reports of the
// same news and writes the summary from them (owner, 19 Dec: "if there is no summary, AI should search and
// find one"). Server-side web search: ~$0.01 a search, at most 2 per headline, capped per day (SEARCH_MAX).
export const SEARCH_NOTE = `

The article page could not be read. Use web search to find reports of this exact news (search the headline's key words), then write the summary from what those reports say. Never mention searching, reports, sources or what could not be found: write only the summary. If no report of this exact story turns up, answer exactly: SKIP`;
export const SEARCH_TOOL = { type: "web_search_20250305", name: "web_search", max_uses: 2 };
// A sentence about the article/page itself rather than the news (20 Dec, owner: "tighten the check").
export function metaSentence(x) {
  return /\b(the|this) (article|article's|articles|description|description's|text|snippet|excerpt|page|page's|piece|feed)\b/i.test(x)
    || /\bunrelated (headlines|links|stories|articles)\b/i.test(x)
    || /\b(details?|information|figures|specifics|numbers)\b[^.]*\b(are|is|were|was) (not )?(given|provided|available|offered|included|mentioned)\b/i.test(x)
    || /\b(no|few|little) (further |other |more )?(details?|information|specifics)\b[^.]*\b(given|provided|available|beyond)\b/i.test(x);
}
// A sentence that talks about its source ("The description adds that…", seen live 19 Dec) instead of the news. Only that
// sentence goes (27 Dec): the whole summary used to be thrown away for one closing "The article gives no market impact."
const SOURCE_TALK = /\b(the|this) (description|article|text|snippet|search|report|results?)\b (adds|says|does not|doesn't|only|gives|notes|mentions|shows?)/i;
function finish(res, short, fromIndex = 0) {
  if (!res || res.stop_reason === "refusal") return null;
  const out = res.content.slice(fromIndex).filter(b => b.type === "text").map(b => b.text).join("").trim();
  if (!out || /^SKIP\b/.test(out) || /\bSKIP\s*$/.test(out) || out.length < 40) return null;
  if (/\b(I searched|I could not|I couldn't|search results|based on (the|my) search)/i.test(out)) return null;
  // Sentences that describe the page instead of the news ("The article's main body is only two paragraphs…",
  // "No casualties … details are given…", seen live 20 Dec) are dropped; what's left must still be a summary.
  const kept = out.replace(/\s+/g, " ").split(/(?<=[.!?])\s+/).filter(x => !metaSentence(x) && !SOURCE_TALK.test(x)).join(" ").trim();
  if (kept.length < 40) return null;
  return wholeSentences(kept, short ? 400 : 750);
}
// short = a Notable (bronze) headline: 2-3 sentences (owner, 18 Dec: "notable, so keep summary shorter").
// canSearch() = may this one use web search (daily cap); false/absent = no search.
export async function summarise(client, job, model = MODEL, read = fetchArticle, short = false, canSearch = null) {
  let text = "";
  try { text = await read(job.link, job.note); } catch {}
  const system = short ? SUMMARY_SHORT : SUMMARY_SYSTEM, as = { job: short ? "short" : "red" }; // which job it is, for the Console's AI costs
  const d = String(job.summary || "").replace(/\s+/g, " ").trim();
  if (text.length >= 500) {
    const res = await client.messages.create({
      model, max_tokens: 3000, output_config: { effort: "low" },
      system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
      messages: [{ role: "user", content: `Headline: ${job.title}\nSource: ${job.site}\n\nArticle text:\n${text}` }],
    }, as);
    const s = finish(res, short);
    if (s) return s; // else: only an opening paragraph (paywall) or another story: search, like a page that can't be read
  }
  {
    if (canSearch && canSearch()) {
      try {
        const res = await client.messages.create({
          model, max_tokens: 3000, output_config: { effort: "low" }, tools: [SEARCH_TOOL],
          system: [{ type: "text", text: system + SEARCH_NOTE }],
          messages: [{ role: "user", content: `Headline: ${job.title}\nSource: ${job.site}${d ? "\nThe site's short description: " + d : ""}` }],
        }, { ...as, timeout: 25e3 });
        job.searched = (res.usage?.server_tool_use?.web_search_requests) || 0;
        const last = res.content.map(b => b.type).lastIndexOf("web_search_tool_result");
        const s = finish(res, short, last + 1);
        if (s) return s;
      } catch (e) { job.searchError = String(e.message || e).slice(0, 200); }
    }
    // Article page blocked or paywalled (Business Standard, FT…) and nothing found by search: the feed's own
    // short description (owner, 18 Dec: "it should still show summary"). Never the headline alone: the model
    // doesn't know today's news, so it would have to guess.
    if (d.length < 100) return null;
    text = d;
    const res = await client.messages.create({
      model, max_tokens: 3000, output_config: { effort: "low" },
      system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
      messages: [{ role: "user", content: `Headline: ${job.title}\nSource: ${job.site}\n\nOnly the news site's short description is available (the article page could not be read). Use only what it says (1 or 2 sentences are enough here), and never mention the description or what it leaves out; if it adds nothing to the headline, answer SKIP. Description:\n${text}` }],
    }, as);
    return finish(res, short);
  }
}
// Never cut a summary in the middle of a sentence: keep whole sentences up to `max` characters.
export function wholeSentences(t, max) {
  if (t.length <= max) return t;
  const cut = t.slice(0, max), end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? "));
  return end > 60 ? cut.slice(0, end + 1) : cut.replace(/\s+\S*$/, "") + "…";
}
