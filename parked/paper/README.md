# Today's paper: parked (24 Dec 2026)

The owner took the page off the site but kept its code: the swipe-deck look may be used for something else.
Nothing here is published, deployed or tested by the workflows.

- `paper.html` the page: one card at a time, swipe right = save, left = skip, up = open; reading ring, section chips,
  "Up next" list, sticky notes, finished card, keys. Ran at /paper. `caveat-latin.woff2` = its handwriting font.
- `paper.js` the Worker part: reads Mint + ET each morning, Haiku summaries / brief / matching (`paperTick`), and the
  answer the page asks for (`paperAnswer`, its shape is what a new use of the look has to provide).
- `check-paper.mjs` (`node parked/paper/check-paper.mjs`), `check-paper-sync.mjs` (needs the page back in docs/),
  `ai-paper-batches.mjs`, `samples/` real editions to try things on.

Still in the live code: Notebook items "paper:…" (their tab shows only for readers who saved some), the synced reading
places in docs/sync.js + worker/sync.js, and the paper's block in worker/radar.js (finds nothing while no paper is read).
The archive database keeps one edition, 23 Dec 2026 (tables `paper_ed`, `paper_story`).

To bring it back: page → docs/paper.html (replacing the forwarding page there), font → docs/fonts/, paper.js → worker/,
then undo the wiring in the commit "Paper page removed" (worker.js route + timer + BULK_PATHS + FORCE_PAGES, menu.js,
index.html icon, stamp-versions.mjs, console.html, radar.html, tests). `git log -- parked/paper` finds it.
