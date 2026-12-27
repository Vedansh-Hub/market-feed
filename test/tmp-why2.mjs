import { apiClient, articleText } from "../worker/rate.js";
import * as now from "../worker/rate.js"; import * as old from "./tmp-old-rate.mjs";
const base = apiClient(process.env.ANTHROPIC_API_KEY), UA = { "User-Agent": "Mozilla/5.0 (compatible; MKTFlash/1.0; +https://mktflash.in)", Accept: "text/html" };
const feed = await (await fetch("https://api.mktflash.in/")).json();
const hot = feed.items.filter(it => ["major", "notable"].includes(it.ai?.l));
const get = async u => { try { const r = await fetch(u, { headers: UA, signal: AbortSignal.timeout(10e3) }); return [r.status, await r.text()]; } catch (e) { return [e.message, ""]; } };
// 1. every site: how much text do we get
const by = {};
for (let i = 0; i < hot.length; i += 6) await Promise.all(hot.slice(i, i + 6).map(async it => { const [s, h] = await get(it.link), n = articleText(h).length; it.h = h; (by[it.site] ||= []).push(`${s}:${n}`); }));
for (const [k, v] of Object.entries(by)) console.log("SITE", k, v.filter(x => +x.split(":")[1] >= 500).length + "/" + v.length, v.join(" "));
// 2. where the text sits on ETEnergyWorld pages
for (const it of hot.filter(i => /energy\.eco/.test(i.link))) {
  const h = it.h; console.log("\nPAGE", it.link.split("/").pop(), "summary:", !!it.ai.s, "p:", (h.match(/<p\b/g) || []).length, "NEXT:", h.includes("__NEXT_DATA__"));
  const i = h.search(/class="[^"]*(article-?(section__)?body|articleBody|article__content|body-content|content-body)[^"]*"/i); console.log("  body at", i, JSON.stringify(h.slice(i, i + 900)));
  const nd = h.match(/__NEXT_DATA__[^>]*>([\s\S]*?)<\/script>/)?.[1];
  if (nd) { const walk = (o, p) => { if (typeof o === "string") { if (o.length > 400) console.log("  NEXT", p, o.length, JSON.stringify(o.slice(0, 160))); } else if (o && typeof o === "object") for (const k in o) walk(o[k], p + "." + k); }; try { walk(JSON.parse(nd), ""); } catch (e) { console.log(e.message); } }
  for (const m of h.matchAll(/application\/ld\+json[^>]*>([\s\S]*?)<\/script>/g)) console.log("  LD", m[1].length, m[1].slice(0, 200));
}
// 3. old (25-26 Dec) and new instructions, whole answers
for (const it of hot.filter(i => !i.ai.s && !/energy\.eco/.test(i.link))) for (const [nm, m] of [["old", old], ["new", now]]) {
  const text = articleText(it.h), n = { S: 0, N: 0 }, bad = [];
  for (let k = 0; k < (it.ai.l === "major" ? 4 : 8); k++) {
    let a = ""; const c = { messages: { create: async (b, o) => { const r = await base.messages.create(b, o); a = (b.tools ? "[search] " : "") + r.content.filter(x => x.type === "text").map(x => x.text).join("") + " /" + r.stop_reason; return r; } } };
    const s = await m.summarise(c, { title: it.title, site: it.site, link: it.link, summary: it.summary }, it.ai.l === "major" ? "claude-sonnet-5-5" : "claude-haiku-5-5", async () => text, it.ai.l !== "major", /timesofindia/.test(it.link) && k > 3 ? null : () => true).catch(e => (a = e.message, null));
    if (s) n.S++; else { n.N++; bad.push(a.slice(-420)); }
  }
  console.log(`\nAI ${nm} ${it.site}: written ${n.S}, nothing ${n.N}\n   ` + bad.slice(0, 4).join("\n   "));
}
