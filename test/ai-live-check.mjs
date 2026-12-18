// One real call through the Worker's own Claude client (worker/rate.js), to prove the request works
// with the real API before deploying. Costs well under 1 cent.
//   ANTHROPIC_API_KEY=… node test/ai-live-check.mjs
import { apiClient, rateOne, withExamples } from "../worker/rate.js";
const c = apiClient(process.env.ANTHROPIC_API_KEY);
const sys = withExamples([{ title: "China bans exports of tungsten, a key metal for defence and chips", level: "major" }]);
for (const [t, s] of [["RBI hikes repo rate by 50 bps in surprise move", "Livemint"], ["Gold price today: check rates in your city", "Times of India"]]) {
  const t0 = Date.now(); const r = await rateOne(c, sys, t, s);
  console.log(`${Date.now() - t0} ms`, JSON.stringify(r), "←", t);
  if (!r) process.exit(1);
}
