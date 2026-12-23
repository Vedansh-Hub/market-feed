// Why did stories in Today's paper get no AI summary? Reads the paper's Message Batches of the last N hours (results only,
// no new AI calls) and sorts every answer: ok / SKIP / short / "the story…" wording / missing from the JSON.
// Run by "Important AI check", models = paper-batches.
const key = process.env.ANTHROPIC_API_KEY, hours = +(process.argv[2] || 30);
const H = { "x-api-key": key, "anthropic-version": "2023-06-01" };
const r = await (await fetch("https://api.anthropic.com/v1/messages/batches?limit=100", { headers: H })).json();
const total = {};
const mine = (r.data || []).filter(b => Date.parse(b.created_at) > Date.now() - hours * 3600e3 && b.results_url);
await Promise.all(mine.map(async b => {
  const lines = (await (await fetch(b.results_url, { headers: H })).text()).split("\n").filter(Boolean).map(l => JSON.parse(l));
  if (!lines.every(l => /^g\d+$/.test(l.custom_id)) || !lines.some(l => /haiku/.test(l.result?.message?.model || ""))) return; // not the paper's
  const out = [`\n## ${b.created_at} ${b.id} (${lines.length} requests)`];
  for (const l of lines) {
    const m = l.result?.message, text = (m?.content || []).filter(c => c.type === "text").map(c => c.text).join("");
    if (!m) { out.push(`${l.custom_id}: ${l.result?.type}`); continue; }
    let a = null; try { a = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1)); } catch {}
    out.push(`${l.custom_id}: stop ${m.stop_reason}, out ${m.usage?.output_tokens}, JSON ${a ? "ok, keys " + Object.keys(a).join(" ") : "BROKEN"}`);
    if (!a) { out.push("  " + text.slice(0, 300).replace(/\n/g, "⏎") + " … " + text.slice(-120).replace(/\n/g, "⏎")); continue; }
    for (const [k, v0] of Object.entries(a)) {
      const v = String(v0), w = v.match(/.{0,50}\b(the|this) (article|piece|story|author)\b.{0,30}/i);
      const kind = /^SKIP\b/i.test(v) ? "SKIP" : v.length < 60 ? "short" : w ? "wording" : "ok";
      total[kind] = (total[kind] || 0) + 1;
      if (kind !== "ok") out.push(`  ${k} ${kind}: ${w && kind === "wording" ? w[0] : v.slice(0, 160)}`);
    }
  }
  console.log(out.join("\n"));
}));
console.log("\nTotals", JSON.stringify(total));
