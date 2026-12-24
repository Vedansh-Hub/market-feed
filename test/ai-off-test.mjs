// Sports / entertainment without a business angle, and party politics (owner, 24 Dec). Report only: nothing on the site changes.
// Runs the Haiku screen (worker/rate.js, SCREEN_SYSTEM) over past archive headlines and lists every one it calls "off",
// the near misses (sport / entertainment words, but kept), and checks the new wording drops no more Important / Notable
// headlines than the old wording did. Workflow "Important AI check", models = "off-test", compare = days back (0 = 6).
import { apiClient, screenOne, screenWithMarks, SCREEN_MODEL, OFF_RULES } from "../worker/rate.js";
const DAYS = +process.argv[2] || 6, from = new Date(Date.now() - DAYS * 864e5).toISOString();
const set = [], seen = new Set();
let after = null;
for (let p = 0; p < 200; p++) {
  const res = await fetch("https://api.mktflash.in/archive" + (after ? "?after=" + encodeURIComponent(JSON.stringify(after)) : ""), { headers: { Origin: "https://mktflash.in" } });
  if (res.status === 429) { await new Promise(r => setTimeout(r, 61000)); p--; continue; } // 60 a minute per address
  const d = await res.json();
  for (const it of d.items || []) {
    if (it.published < from || seen.has(it.id)) continue;
    seen.add(it.id);
    set.push({ id: it.id, title: it.title.trim(), site: it.site || "", l: it.ai?.l || "", by: it.ai?.by || "", g: it.g || "", pub: it.published });
  }
  if (!d.after || !(d.items || []).length || d.items.at(-1).published < from) break;
  after = d.after;
}
const marks = set.filter(x => x.by === "owner").map(x => ({ title: x.title, level: x.l }));
const NEW = screenWithMarks(marks);
const OLD = NEW.replace(OFF_RULES, "").replace(/- "(off|politics)":[^\n]*\n/g, "").replace("|routine|off|politics", "|routine");
const client = apiClient(process.env.ANTHROPIC_API_KEY);
let fails = 0; const tok = { i: 0, w: 0, r: 0, o: 0 };
async function screen(list, key, sys) {
  let i = 0;
  await Promise.all(Array.from({ length: 12 }, async () => {
    while (i < list.length) {
      const it = list[i++];
      for (let t = 0; t < 3 && !it[key]; t++) try {
        const r = await screenOne(client, it.title, it.site, SCREEN_MODEL, sys), u = r?.usage || {};
        if (r) { it[key] = r.screen; }
        tok.i += u.input_tokens || 0; tok.w += u.cache_creation_input_tokens || 0; tok.r += u.cache_read_input_tokens || 0; tok.o += u.output_tokens || 0;
      } catch (e) { if (fails < 5) console.log("error", e.status, e.message); await new Promise(r => setTimeout(r, 2000)); }
      if (!it[key]) fails++;
    }
  }));
}
await screen(set, "s", NEW);
const hot = set.filter(x => x.l === "major" || x.l === "notable");
await screen(hot, "s0", OLD);
const off = set.filter(x => x.s === "off" || x.s === "politics");
await screen(off, "s2", NEW); // asked a second time: how steady is the answer?
const WORDS = /cricket|\bipl\b|bcci|\bicc\b|football|fifa|tennis|olympic|chess|world cup|match|\bfilm|movie|box office|\bott\b|netflix|bollywood|hollywood|actor|actress|singer|trailer|celebrit|bigg boss|concert|\bkhan\b|kohli|dhoni|messi|ronaldo|pvr|hotstar|spotify|gaming|\bbjp\b|congress|\baap\b|\btmc\b|\bdmk\b|shiv sena|\bncp\b|\bmns\b|\bmla\b|\bmp\b|minister|election|poll|gandhi|modi|thackeray|parliament|bandh|protest|democrat|republican/i;
const near = set.filter(x => x.s && x.s !== "off" && x.s !== "politics" && WORDS.test(x.title));
const line = x => `- [${x.pub.slice(0, 10)} · ${x.site}${x.l === "major" || x.l === "notable" ? " · **" + x.l + "**" : ""}] ${x.title}`;
const pass = s => s && ["major", "notable", "unsure"].includes(s);
const by = {}; for (const x of off) by[x.site] = (by[x.site] || 0) + 1;
// Speed on the same headlines, one after the other: old wording, new wording, old, new…
const lap = { o: [], n: [] };
for (const it of set.slice(0, 60)) for (const [k, sys] of [["o", OLD], ["n", NEW]]) { const t0 = Date.now(); try { await screenOne(client, it.title, it.site, SCREEN_MODEL, sys); lap[k].push(Date.now() - t0); } catch {} }
const med = a => a.sort((x, y) => x - y)[a.length >> 1];
const cost = ((tok.i + tok.w * 2 + tok.r * 0.1) * 0.10 + tok.o * 0.50) / 1e6;
console.log(`=====REPORT=====
${set.length} headlines, ${set.at(-1)?.pub} to ${set[0]?.pub}; ${fails} without an answer; about $${cost.toFixed(2)}
off: ${off.length} (${(100 * off.length / set.length).toFixed(1)}%); said again when asked twice: ${off.filter(x => x.s2 === x.s).length}
Haiku answer time (median, 60 headlines each): old wording ${med(lap.o)} ms, new wording ${med(lap.n)} ms
by site: ${JSON.stringify(by)}
Important/Notable: ${hot.length}; passed to Opus old wording ${hot.filter(x => pass(x.s0)).length}, new wording ${hot.filter(x => pass(x.s)).length}; called off: ${hot.filter(x => x.s === "off" || x.s === "politics").length}
all answers: ${JSON.stringify(set.reduce((a, x) => (a[x.s] = (a[x.s] || 0) + 1, a), {}))}

${["off", "politics"].map(k => `## ${k.toUpperCase()} (${off.filter(x => x.s === k).length})\n` + off.filter(x => x.s === k).map(x => line(x) + (x.s2 !== x.s ? ` {second time: ${x.s2}}` : "")).join("\n")).join("\n\n")}

## KEPT (sport / entertainment words)
${near.map(x => line(x) + ` → ${x.s}`).join("\n")}
=====END=====`);
