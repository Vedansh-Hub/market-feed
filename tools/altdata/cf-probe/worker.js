// Alt-data research (19 Dec): run with `wrangler dev --remote` in GitHub Actions to see whether
// Cloudflare's own servers can read each candidate source. Never deployed.
async function probe(url) {
  const t0 = Date.now();
  try {
    const r = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 (compatible; MKTFlashCheck/1.0)", Accept: "*/*" }, signal: AbortSignal.timeout(20000) });
    const b = await r.arrayBuffer();
    return { url, status: r.status, type: r.headers.get("content-type"), bytes: b.byteLength, ms: Date.now() - t0, start: new TextDecoder().decode(b.slice(0, 160)).replace(/\s+/g, " ") };
  } catch (e) { return { url, error: String(e), ms: Date.now() - t0 }; }
}
export class P {
  constructor(state) { this.state = state; }
  async fetch(req) { return answer(req); }
}
async function answer(req) {
  const u = new URL(req.url), urls = JSON.parse(decodeURIComponent(u.searchParams.get("list") || "[]"));
  const trace = await (await fetch("https://www.cloudflare.com/cdn-cgi/trace")).text();
  const colo = (trace.match(/colo=(\w+)/) || [])[1], loc = (trace.match(/loc=(\w+)/) || [])[1];
  const out = []; for (const x of urls) out.push(await probe(x));
  return Response.json({ colo, loc, out });
}
export default {
  async fetch(req, env) {
    if (new URL(req.url).searchParams.get("do") && env.P) {
      const id = env.P.idFromName("probe-apac"); return env.P.get(id, { locationHint: "apac" }).fetch(req);
    }
    return answer(req);
  }
};
