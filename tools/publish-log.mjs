// The last step of "Publish site" and "Deploy worker": writes how it went into D1 (meta "pub:site" / "pub:worker"), for the
// Console's Dashboard (26 Dec, owner). Never stops a publish: it runs after it.
//   WHAT=site|worker RESULTS="success success …" node tools/publish-log.mjs     (the rest comes from GitHub)
import { pathToFileURL } from "node:url";
const { env } = process;

// GitHub's list of jobs → the first thing that failed, in the workflow's own words.
export function whatFailed(jobs) {
  const bad = (jobs || []).filter(j => ["failure", "timed_out"].includes(j.conclusion));
  const j = bad[0]; if (!j) return "";
  const step = (j.steps || []).find(s => ["failure", "timed_out"].includes(s.conclusion))?.name || "";
  const browser = /^browser \/ (.+)/.exec(j.name);
  return (browser ? `Browser check: ${browser[1]}` : step || j.name).slice(0, 120);
}
// before = what is stored, so a failure still says when the last good one was.
export const entry = (before, { ok, step, sha, title, run, now }) => ({ ok, at: now, step: ok ? "" : step || "stopped", sha: sha.slice(0, 7), title: String(title || "").split("\n")[0].slice(0, 100), run, good: ok ? now : before?.good || null });

async function main() {
  const { WHAT, RESULTS = "", GITHUB_REPOSITORY: repo, GITHUB_RUN_ID: run, GITHUB_SHA: sha, GITHUB_TOKEN: gh, CLOUDFLARE_ACCOUNT_ID: acc, CLOUDFLARE_API_TOKEN: token } = env;
  if (!["site", "worker"].includes(WHAT)) throw new Error("WHAT must be site or worker");
  if (!acc || !token) return console.log("No Cloudflare key: nothing noted");
  const ok = RESULTS.trim().split(/\s+/).every(r => r === "success"), git = async p => { const r = await fetch(`https://api.github.com/repos/${repo}${p}`, { headers: { Authorization: `Bearer ${gh}`, "User-Agent": "publish-log" } }); return r.ok ? r.json() : null; };
  const step = ok ? "" : whatFailed((await git(`/actions/runs/${run}/jobs?per_page=100`))?.jobs), title = (await git(`/commits/${sha}`))?.commit?.message;
  const cf = async (path, body) => {
    const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${acc}/d1/database${path}`, { headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, method: body ? "POST" : "GET", body: body && JSON.stringify(body) }), j = await r.json();
    if (!r.ok || j.success === false) throw new Error(`${r.status} ${(j.errors || []).map(e => e.message).join("; ")}`);
    return j.result;
  };
  const db = (await cf("?name=mktflash-archive")).find(d => d.name === "mktflash-archive"), k = `pub:${WHAT}`;
  const old = (await cf(`/${db.uuid}/query`, { sql: "SELECT v FROM meta WHERE k = ?", params: [k] }))[0]?.results?.[0]?.v;
  const e = entry(old ? JSON.parse(old) : null, { ok, step, sha, title, run: Number(run), now: Date.now() });
  await cf(`/${db.uuid}/query`, { sql: "INSERT OR REPLACE INTO meta (k, v) VALUES (?, ?)", params: [k, JSON.stringify(e)] });
  console.log("Noted for the Console:", WHAT, ok ? "all went well" : `failed at "${e.step}"`);
}
if (import.meta.url === pathToFileURL(process.argv[1] || "").href) await main();
