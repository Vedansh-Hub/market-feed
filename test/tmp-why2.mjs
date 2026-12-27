import { apiClient, articleText } from "../worker/rate.js";
import * as now from "../worker/rate.js";
const base = apiClient(process.env.ANTHROPIC_API_KEY), UA = { "User-Agent": "Mozilla/5.0 (compatible; MKTFlash/1.0; +https://mktflash.in)", Accept: "text/html" };
const feed = await (await fetch("https://api.mktflash.in/")).json();
const hot = feed.items.filter(it => ["major", "notable"].includes(it.ai?.l));
const get = async u => { try { const r = await fetch(u, { headers: UA, signal: AbortSignal.timeout(10e3) }); return [r.status, await r.text()]; } catch (e) { return [e.message, ""]; } };
for (const it of hot.filter(i => /\.economictimes\.indiatimes/.test(i.link) || !i.ai.s)) {
  const [st, h] = await get(it.link), text = articleText(h), res = [];
  if (it.ai.s) { console.log("READ", it.site, st, text.length, JSON.stringify(text.slice(0, 90))); continue; }
  let q = 0;
  for (let k = 0; k < 6; k++) { const c = { messages: { create: (b, o) => { if (b.tools) q++; return base.messages.create(b, o); } } };
    res.push(await now.summarise(c, { title: it.title, site: it.site, link: it.link, summary: it.summary }, it.ai.l === "major" ? "claude-sonnet-5-5" : "claude-haiku-5-5", async () => text, it.ai.l !== "major", () => true).catch(e => null)); }
  console.log(`FIXED ${it.site} (${text.length} chars): ${res.filter(Boolean).length} of 6 written, ${q} searches\n   ${res.find(Boolean)}`);
}
