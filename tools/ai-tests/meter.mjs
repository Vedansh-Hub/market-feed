// Counts what a test run on GitHub costs (owner, 27 Dec: "add a tab calling Test Runs"). Loaded before the test itself:
//   NODE_OPTIONS: --import file://${{ github.workspace }}/tools/ai-tests/meter.mjs     AI_TEST_USE: /tmp/ai-test-use.jsonl
// Every answer from Anthropic says how many tokens it took; one line per answer goes into that file, whatever way the test asks.
// tools/ai-tests/save.mjs then stores the sum for Console → AI costs → Test Runs. No AI, and no test has to do anything for it.
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { useOf } from "../../worker/aicost.js";
const file = process.env.AI_TEST_USE, real = globalThis.fetch;
const note = x => { try { appendFileSync(file, JSON.stringify(x) + "\n"); } catch {} };
const lines = () => existsSync(file) ? readFileSync(file, "utf8").split("\n").filter(Boolean).map(l => JSON.parse(l)) : [];

if (file) globalThis.fetch = async (url, init) => {
  const res = await real(url, init), u = String(url?.url || url);
  if (!res.ok || !/^https:\/\/api\.anthropic\.com\/v1\/messages/.test(u)) return res;
  try {
    const path = new URL(u).pathname.replace("/v1/messages", ""), post = (init?.method || url?.method) === "POST";
    if (!path && post) { const m = await res.clone().json(); if (m.usage) note({ model: m.model, batch: 0, ...useOf(m.usage) }); }
    else if (path === "/batches" && post) note({ made: (await res.clone().json()).id });
    // Bulk answers: only of batches this run sent itself (some tests look at the site's own), and each batch once.
    else if (/\/results$/.test(path)) {
      const id = path.split("/")[2], l = lines();
      if (l.some(x => x.made === id) && !l.some(x => x.read === id)) {
        for (const t of (await res.clone().text()).split("\n")) { if (!t.trim()) continue; const m = JSON.parse(t).result?.message; if (m?.usage) note({ model: m.model, batch: 1, ...useOf(m.usage) }); }
        note({ read: id });
      }
    }
  } catch {} // counting never breaks a test
  return res;
};
