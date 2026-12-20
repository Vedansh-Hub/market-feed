// Alt-data source probe (thread "Build an alt-data dashboard", 19 Dec): fetches each candidate
// as GitHub's servers see it and writes a markdown report (status, type, size, time, title,
// text start, data-file/API links found on the page). Usage: node probe.mjs list.json out.md
import { readFileSync, writeFileSync } from "node:fs";
const list = JSON.parse(readFileSync(process.argv[2], "utf8")), out = [];
const UA = process.env.UA || "Mozilla/5.0 (compatible; MKTFlashCheck/1.0)";
for (const [name, url, find] of list) {
  const t0 = Date.now(); let line;
  try {
    const res = await fetch(url, { headers: { "User-Agent": UA, "Accept": "*/*" }, redirect: "follow", signal: AbortSignal.timeout(25000) });
    const buf = Buffer.from(await res.arrayBuffer()), ms = Date.now() - t0, ct = res.headers.get("content-type") || "";
    line = `### ${name}\n${url}\n- HTTP **${res.status}** · ${ct} · ${buf.length} bytes · ${ms} ms · final ${res.url}\n- last-modified ${res.headers.get("last-modified")} · server ${res.headers.get("server")}`;
    if (/html|json|text|xml/.test(ct) || !ct) {
      const s = buf.toString("utf8");
      const title = (s.match(/<title[^>]*>([^<]*)/i) || [])[1];
      const text = s.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
      const links = [...new Set([...s.matchAll(/(?:href|src|url)\s*[=:]\s*["']([^"']+?\.(?:pdf|xlsx?|csv|json|zip)[^"']*|[^"']*(?:\/api\/|Api|getData|\.ashx|\.svc)[^"']*)["']/gi)].map(m => { try { return new URL(m[1].replace(/&amp;/g, "&"), res.url).href; } catch { return m[1]; } }))].slice(0, 30);
      line += `\n- title: ${title?.trim()}\n- text: ${text.slice(0, 900)}\n- data links (${links.length}): ${links.join(" | ")}`;
      if (find) { const re = new RegExp(find, "gi"); const hits = [...text.matchAll(re)].slice(0, 6).map(m => "…" + text.slice(Math.max(0, m.index - 150), m.index + 350) + "…"); line += `\n- find /${find}/ (${hits.length}): ${hits.join("\n  ")}`; }
      if (/json/.test(ct)) line += `\n- json start: ${s.slice(0, 600)}`;
    }
  } catch (e) { line = `### ${name}\n${url}\n- FAILED after ${Date.now() - t0} ms: ${e.name} ${e.message} ${e.cause?.code || ""}`; }
  out.push(line); console.log(line.split("\n").slice(0, 3).join(" "));
}
writeFileSync(process.argv[3], `# Alt-data probe from GitHub (${new Date().toISOString()}, UA ${UA})\n\n` + out.join("\n\n") + "\n");
