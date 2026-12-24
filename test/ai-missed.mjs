// What did the live feed miss? (owner, 24 Dec.) Report only: nothing on the site changes.
// test/missed-24dec.json = stories the live-feed sites published on 22-24 Dec that never came through our feeds.
// 1) the live Haiku screen (would our own AI care?), 2) was the same event on our feed from any site within 36 h?
// (the live repeat check's word filter + Haiku), 3) Opus rates what is left. Workflow "Important AI check", models = missed-test.
import { readFile } from "node:fs/promises";
import { apiClient, screenOne, screenWithMarks, SCREEN_MODEL, rateOne, withExamples } from "../worker/rate.js";
import { groupIndex, keyWords, pickSame, MOVE } from "../worker/group.js";
const rows = JSON.parse(await readFile("test/missed-24dec.json", "utf8")).map(([site, sec, title, link, at], n) => ({ n, site, sec, title, link, at: Date.parse(at + "Z") }));
const feed = []; let after = null;
for (let p = 0; p < 90; p++) {
  const res = await fetch("https://api.mktflash.in/archive?from=2026-12-21T00:00:00Z&to=2026-12-25T00:00:00Z" + (after ? "&after=" + encodeURIComponent(JSON.stringify(after)) : ""), { headers: { Origin: "https://mktflash.in" } });
  if (res.status === 429) { await new Promise(r => setTimeout(r, 61000)); p--; continue; }
  const d = await res.json(); feed.push(...(d.items || []));
  if (!d.after || !(d.items || []).length) break; after = d.after;
}
const marks = feed.filter(x => x.ai?.by === "owner").map(x => ({ title: x.title, level: x.ai.l }));
const client = apiClient(process.env.ANTHROPIC_API_KEY), SYS = screenWithMarks(marks), RATE = withExamples(marks), use = { in: 0, out: 0 };
let fails = 0;
const each = async (list, fn) => { let i = 0; await Promise.all(Array.from({ length: 12 }, async () => { while (i < list.length) { const it = list[i++]; for (let t = 0; t < 3; t++) { try { await fn(it); break; } catch (e) { if (t === 2) fails++; await new Promise(r => setTimeout(r, 2000)); } } } })); };
await each(rows, async it => { const r = await screenOne(client, it.title, it.site, SCREEN_MODEL, SYS); it.s = r?.screen || "?"; });
const idx = groupIndex(feed);
const cands = it => { const mine = new Set(keyWords(it.title).filter(w => (idx.df.get(w) || 0) <= idx.common)), mv = MOVE.test(it.title);
  return idx.pool.filter(o => MOVE.test(o.title) === mv && Math.abs(Date.parse(o.published) - it.at) < 36 * 36e5)
    .map(o => ({ o, k: keyWords(o.title).filter(w => mine.has(w)) })).filter(c => c.k.length >= 2)
    .map(c => ({ o: c.o, sc: c.k.reduce((s, w) => s + 1 / Math.log(2 + (idx.df.get(w) || 0)), 0) })).sort((a, b) => b.sc - a.sc).slice(0, 15).map(c => c.o); };
const care = rows.filter(r => !["off", "politics"].includes(r.s));
await each(care, async it => { const c = cands(it), k = await pickSame(client, it, c, undefined, use); it.same = k >= 0 ? `${c[k].site}: ${c[k].title}` : ""; });
const top = care.filter(r => !r.same && r.s !== "routine");
await each(top, async it => { const r = await rateOne(client, RATE, it.title, it.site); it.l = r?.l || "?"; it.w = r?.w || ""; });
console.log(`feed ${feed.length}, marks ${marks.length}, stories ${rows.length}, care ${care.length}, rated ${top.length}, failed ${fails}`);
for (const r of rows) console.log("M|" + JSON.stringify([r.n, r.s, r.same || "", r.l || "", r.w || ""]));
