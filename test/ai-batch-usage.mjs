// Real token use of the Insights Message Batches (Opus scores, Sonnet key points) of the last N hours.
// Reads only: lists batches, downloads ended results, sums usage per model. Run by "Important AI check", models = batch-usage.
const key = process.env.ANTHROPIC_API_KEY, hours = +(process.argv[2] || 24);
const H = { "x-api-key": key, "anthropic-version": "2023-06-01" };
const since = Date.now() - hours * 3600e3;
// $ per million tokens at full price: input, output, cache read, cache write (1 h)
const PRICE = { "claude-opus-5-5": [4, 20, 0.4, 8], "claude-sonnet-5-5": [2, 10, 0.1, 4], "claude-haiku-5-5": [0.1, 0.5, 0.01, 0.2] };
const sum = {};
let after = null, n = 0;
outer: for (let page = 0; page < 20; page++) {
  const r = await (await fetch(`https://api.anthropic.com/v1/messages/batches?limit=100${after ? `&after_id=${after}` : ""}`, { headers: H })).json();
  for (const b of r.data || []) {
    if (Date.parse(b.created_at) < since) break outer;
    n++;
    if (b.processing_status !== "ended" || !b.results_url) continue;
    const text = await (await fetch(b.results_url, { headers: H })).text();
    for (const line of text.split("\n").filter(Boolean)) {
      const row = JSON.parse(line), m = row.result?.message;
      if (!m) continue;
      const id = row.custom_id || "", job = id.startsWith("s_") ? "Insights score" : id.startsWith("b_") ? "Insights key points" : /^r\d/.test(id) ? "Radar" : /^g\d/.test(id) ? "Paper" : "other";
      const s = sum[job + " · " + m.model] ||= { calls: 0, in: 0, out: 0, cr: 0, cw: 0 };
      const u = m.usage || {};
      s.calls++; s.in += u.input_tokens || 0; s.out += u.output_tokens || 0;
      s.cr += u.cache_read_input_tokens || 0; s.cw += u.cache_creation_input_tokens || 0;
    }
  }
  if (!r.has_more) break;
  after = r.last_id;
}
console.log(`Batches in the last ${hours} h: ${n}`);
for (const [model, s] of Object.entries(sum)) {
  const p = PRICE[model.split(" · ").pop()] || [0, 0, 0, 0];
  const cost = (s.in * p[0] + s.out * p[1] + s.cr * p[2] + s.cw * p[3]) / 1e6 / 2; // batch = half price
  const avg = v => Math.round(v / s.calls);
  console.log(`${model}: ${s.calls} answers | avg in ${avg(s.in)} out ${avg(s.out)} cache-read ${avg(s.cr)} cache-write ${avg(s.cw)} | total $${cost.toFixed(2)} = ${(100 * cost / s.calls).toFixed(3)} cents each (batch price)`);
}
