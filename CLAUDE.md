# MKT Flash (Market Flash) — notes for Claude

Brand: the logo, tab titles and app name say **MKT FLASH** (owner, 16 Dec);
"Market Flash" in prose and code comments is fine.

A live, flash-style news feed for Indian markets, built for **speed**.
Live site: https://mktflash.in/ (GitHub Pages, docs/CNAME; old github.io address forwards) · Worker: https://api.mktflash.in/ (custom domain in wrangler.toml; workers.dev closed)
README.md describes the features; this file holds what the code doesn't say.
**TODO.md** holds the owner's numbered action list (sections 1–5, renumbered 18 Dec; old numbers in notes below are pre-renumbering): keep it up to date,
strike through done tasks, and start a new session by reading it.

## The owner's priorities (follow these)

1. **Speed first.** The point of the product is getting headlines fast. Any
   feature must not slow delivery: do work in the browser *after* headlines
   arrive, never on the Worker's answer path. **One owner-approved exception
   (18 Dec night, Worker code 52): a NEW headline is held for its AI work
   (repeat check, rating, summary) and shown once final, max 30 s** — see
   "THE AI FLOW" below. Don't add anything else to that wait without asking. Data use of ~40–50 MB/day is
   acceptable; hundreds of MB is not.
2. **Works on phones and desktop alike.** Test every UI change at 360 px
   (the owner's phone), 412 px and 1280 px wide. No sideways overflow; the
   phone top row (name + Important + Aa + theme + bell) must stay on one line.
3. **Calm, easy-on-the-eyes colours.** Only important *headlines* are red,
   summaries stay grey. Tag colour groups are fixed — Global tags stay pink.
4. **Accuracy of tags over coverage.** A wrong tag is worse than a missing one.
5. The owner is new to programming: explain in plain words, test before
   publishing, report what was checked and what wasn't.

## How it fits together

```
76 feeds ─────▶ Worker → "Hub" Durable Object (worker/worker.js, region apac)
                   own SQLite store: 90 days of headlines + `seen` (first seen)
                   alarm: fast feeds 30 s / others 1 min (night 3 / 5 min) while anyone is connected,
                   Cloudflare cron every minute otherwise
                        │ WebSocket push (instant)   │ HTTP ?v= / ?since= (fallback)
                        ▼                            ▼
                         page (docs/index.html)
Cloudflare timer every 10 min ──▶ "Saved" Durable Object (GET /saved)
   = fallback only, used when the hub can't answer (labelled with its age)
Cloudflare timer every minute ──▶ hub /changes ──▶ D1 "mktflash-archive" (GET /archive)
   = the Archive's own database + trigram search index (TODO 1.1); hub = fallback
```

- **worker/worker.js** is the single source of truth for the **feed list**
  (`FEEDS`, `fast: true` = breaking feed) and the **RSS reader**
  (`parseFeed`). To add a feed:
  edit `FEEDS`, probe it first (below), push.
- **docs/index.html** is the whole page (HTML + CSS + JS in one file):
  tags (`TOPICS`), Important levels from the Worker (`setLevel`, `ai`), sections, pickers, views,
  market status (`HOLIDAYS`), merging of duplicate stories (`regroup`).
- **Publishing is test-gated (17 Dec, Fable review #4):** Pages source =
  "GitHub Actions"; `.github/workflows/publish-site.yml` runs on pushes that
  change `docs/**` (or by hand): all page tests first, then upload docs/ and
  deploy. A failing test = nothing published (live site stays on the last good
  version). Deploy worker also runs all tests before deploying. Undo: Settings →
  Pages → Source → "Deploy from a branch" (main, /docs).
- **Deploy tool pinned (17 Dec, TODO 2.11):** deploy-worker.yml uses
  cloudflare/wrangler-action at an exact commit (v3.15.0) and Wrangler 4.175.0,
  not the moving "@v3" / "4". Update both by hand, deliberately, when needed.
- **Pushing to `main` deploys everything**: GitHub Pages serves `docs/`;
  the "Deploy worker" workflow deploys the Worker to Cloudflare (secrets
  `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` are set). Never ask the
  owner to paste Worker code by hand any more.
- The owner asked for **direct pushes to `main`, no pull requests**.

## Worker protocol (page ⇄ Worker)

- **Since 16 Dec 2026 (efficiency items 1–4)**: one shared hub (Durable
  Object `Hub`, `env.HUB`, `idFromName("main")`, `locationHint: "apac"`)
  keeps the list in its SQLite storage, answers from memory, records `seen`
  (first time Market Flash saw a headline; null for headlines that existed
  before the hub/feed was first read) and **pushes** new headlines over
  WebSocket (`/ws`; the page sends `{"since": ISO}` on connect, then gets
  `{"type":"items",...}` messages; "ping" → "pong" auto-response). The page
  keeps polling as a fallback but only every 10 minutes while the socket is
  open (`SAFETY_CHECK`; was 1 min until 16 Dec), reconnects with back-off, and
  badges "Connected". **Heartbeat watchdog** (`heartbeat()`, run from the Web
  Worker beat): ping every 30 s; any message counts as alive (`lastPong`); if a
  ping got no answer by the next beat the socket is dropped, reconnected and
  caught up over HTTP at once. Tested: healthy 130 s = 0 HTTP requests;
  silent death detected and recovered in ~53 s with the missed headlines.
  ⚡ = `seen − published`. `/tick` is the
  cron's entry (404 from outside). Local test: `wrangler dev --local --var
  MOCK_FEEDS:<url>` with a stand-in RSS server (`feedsFor(env)`).
- **Fixes from the Opus 5.6 review (25 Dec, owner: "let's start the fixes"; Worker code 201, SIDE 17):** (1) `/stats` and /reads, /pib, /alt, /push
  `/status` give everyone only a SHORT answer (runs or not, last errors, code label, `side`); the long one needs the Console key (`hasKey`: Authorization Bearer),
  also `/reads/status?scored=1` and `?site=`. `?q=words` stays open (state, why, score of ≤10 pieces). `/health` stays open. (2) Sync: 100 NEW codes a day per home (was 40; `homeOf`: an IPv6 /56 block = one home; owner, same day, SIDE 19)
  (`SYNC_NEW_MAX`), 2,000 a day in all, none beyond 3 GB; a code unused for a year is deleted (`syncTidy`, 3:47 AM IST; reading counts as use); one with nothing saved (no bookmark, note or chat membership) that was only used on its first day after 30 days; a device that still has a deleted code makes it again by itself (`remade`). /health warns at half.
  **"Are you human" before a NEW code (owner picked look B, always shown, 25 Dec; SIDE 20):** Cloudflare Turnstile. `HUMAN_SITE` (public key, worker.js; in since 26 Dec, SIDE 28) + Cloudflare secret
  `TURNSTILE_SECRET`; either missing = off. No ticket = 403 {why "human", site} → `MKTSync.human` → the box in the sync panel (`askHuman`, syncpanel.js; Cloudflare's script loads only then) → `MKTSync.pass(ticket)`.
  Existing codes never need it. Cloudflare down or our key wrong = let through (`humanOk`). CSP of index, notebook, chat allows challenges.cloudflare.com. Tests: check-human.mjs; real box on the live site = workflow "Sync live check", what = human (a robot can't pass it: that part needs a person).
  Codes that exist are never limited. Over the limit the panel says "Too many new sync codes today. It will connect by itself after midnight." (429 with why "today", `MKTSync.tooMany`; full = 503). (3) A feed is noted as read only once its held headlines are stored (`saveFeeds`): a restart no longer loses them. (4) `RAW_KEYS`
  includes `g`: any new field of a headline the page needs must go in there too. (5) No chat edits while muted, paused or hidden. (6) /health = 503 "AI has stopped" when the
  newest 5+ headlines over 15+ min have no rating (`aiProblem`). Tests: check-held.mjs, check-guard, check-sync, check-chat-room.
- **Deploying hub changes (lessons of 16 Dec):** (1) A busy hub is never
  swapped for new code by itself (cron + live connections keep it alive).
  Every request carries the Worker's `CODE_SEQ`; a hub on a lower number
  restarts itself (`state.abort`). **Raise `CODE_SEQ` (and the `CODE` label)
  ONLY when the headline part changes (the Hub, feeds, reader, AI desk, grouping, tags) or every reader should get the dot
  (owner, 23 Dec: Radar changes gave all readers a blue dot).** Any other Worker change (Radar, PIB, Insights, Signals,
  Paper, chat, Console…) runs at once without it: change only the `SIDE` label; live check = GET /reads/status → `side`.
  `HUB_GEN` names the hub (`main-2`); bump it only
  if a hub is stuck on code older than the self-restart (fresh empty hub,
  refills in a minute, first-seen times restart). (2) **Never `export` a
  plain string/number from worker/worker.js**: Cloudflare treats exports as
  handlers, the new version fails to start, and the upload still "succeeds"
  while the OLD code keeps running. After a deploy, the Worker check prints
  `Hub code:`; confirm it shows the new label.
- **Archive (16 Dec)**: the hub's database keeps **90 days** (30 until 16 Dec evening; owner chose 90) (`KEEP_DAYS`,
  pruned hourly from `/tick`); only the last `MEM_DAYS` (3) are in memory for
  the live list. A feed headline not in memory but already in the database is
  NOT new (checked before stamping `seen`). `GET /archive?until=<ISO>&q=<words>
  &after=<cursor>` → 100 newest-first headlines published ≤ until (search =
  every word in headline/summary), `after` = cursor for the next page, `oldest`
  = how far back it goes. Page: docs/archive.html (owner's design: separate,
  simpler page, big centred search, no live updates, frozen at the moment the
  "Archive" button next to the main search box was tapped; since 18 Dec the
  address is cleaned to plain /archive, see below). On laptop/desktop browsers it opens in a **new tab** (owner: never disturb
  the live tab); on phones / the installed app (touch or standalone) in the same
  view (owner: tabs are hard to switch there). sw.js caches the archive under its own URL, never as "./".
  Its logo is a copy of the live page's `.brand` (same bolt, fixed #c0392f; owner, 18 Dec): change both
  together. No "Archive" pill next to it (owner: useless).
- **Archive in its own database (18 Dec, TODO 1.1 (was 2.8), owner chose option C "D1",
  Worker code 21)**: searches used to run in the hub (single-threaded LIKE scan:
  a search = headlines wait). Now Cloudflare D1 `mktflash-archive` (binding
  `ARCHIVE`, worker/archive.js) answers `/archive` (answer has `from: "d1"`).
  Copy: every hub write stamps a rising `rev` (column + index added on load; old
  rows = 0); the minute cron (`copyToArchive`) asks the hub's private `/changes`
  (cursor rev,id; 404 from outside like /tick) for ≤20×250 rows and upserts them
  (unchanged json = no write); D1 prunes itself at minute 7 (90 days). Until the
  first full copy ends (`meta.ready`, ~15 min for 75k rows) or if D1 throws, the
  hub answers as before. Search: FTS5 **trigram** index (owner wanted "ate" →
  "rate" kept); words <3 letters use LIKE in D1; same results as the old search
  (`test/check-archive.mjs`: real Hub class on node:sqlite, 32k rows, 20 queries,
  every page identical). Local flood (71k rows, 20 clients): hub answer 57 ms
  median with D1 vs 1,649 ms the old way. The D1 block is NOT in wrangler.toml:
  deploy-worker.yml finds/creates the DB (`--location apac`) and appends it; if
  that fails (token without D1 permission) it deploys without and the hub keeps
  searching. Plan doc: https://claude.ai/artifact/LiSbRkdVCX8YSHR3qXZEhg.
  **Later (owner to decide, not before ~2 weeks of D1 running):** cut the hub's
  KEEP_DAYS to ~14 (it still needs recent ids for the "not new" check).
- **365-day archive + new Archive page (18 Dec, owner, Worker code 22):** D1 keeps
  365 days (archive.js KEEP_DAYS; the hub keeps its own 90, only the fallback).
  `/archive` also takes `from`/`to` (ISO; from incl., to excl.) and `counts=1`
  (first page only) → `days` [[IST day, matches]] over the whole snapshot + `total`.
  docs/archive.html (owner approved the design; made compact the same day after the
  owner found the bar strip too tall): one row = total line + "All ✕" + "Dates…";
  one row of month chips "Nov ’26 · 180" newest first, thin bar = share (tap = that
  month, `?m=`); with a month chosen, a second row of day chips "Fri 27 · 7" (tap =
  that day, `?d=`); rows scroll sideways on phones, wrap at ≥700 px; "Dates…" custom
  range (`?from=&to=` as YYYY-MM-DD); month header (`.mhead`, sticky top 0) + day header with count
  (`.day`, sticky top 34px). Neutral greys only (red = important on the live page).
  If the answer isn't `from:"d1"` (hub fallback) the strip hides and periods are dropped.
  **Address without ".html" (owner, 18 Dec):** all links say `archive` (GitHub Pages
  serves archive.html there); old `archive.html` links still work. The page reads
  until/q/m/d/from/to from the link once, then cleans the address to plain `/archive`
  (owner, 18 Dec: no messy ?until=…; so a refresh = a fresh snapshot, which replaces the
  16 Dec "until stays in the address" rule).
  Safari check reads the count from `#sum` (or `#status` on the hub fallback).
  Tested locally with 115k headlines over 360 days at 360/412/1280 + dark: no overflow,
  no errors; check-archive.mjs also checks counts add up and periods are exact.
- Opening: the page asks the hub without `since` (the opening list, then `?rest=`, see "1 full day"); the saved copy
  (`FEED_URL` = LIVE_URL + "saved") is fetched only if the hub can't answer
  (and then labelled "Showing saved headlines from …").
- **Saved copy (16 Dec, replaces GitHub's 30-minute job + docs/feed.json,
  retired because GitHub kept skipping the schedule)**: a second tiny Durable
  Object `Saved` (binding `SAVED`, migration v2) holds one value, the hub's
  newest-800 answer. `scheduled()` refreshes it when the UTC minute is a
  multiple of `SAVE_EVERY` (10). It never reads feeds, so a stuck/crashing hub
  can't take it down. 404 until the first save after a deploy. (Local
  `wrangler dev` ignores `/__scheduled?time=`: force the condition to test.)
- **Live viewer count (16 Dec, owner's idea)**: the hub counts open WebSocket
  connections (`viewers()`, readyState 1) and sends `{"type":"viewers","n"}`
  to everyone ~1 s after anyone joins/leaves (`viewersSoon`); the first
  "items" message also carries `viewers`. Page: person icon + number next to
  Live (`#viewers`, `showViewers`), hidden while not connected. One person with
  two tabs counts twice; pages that fell back to polling aren't counted.
  A thin line separates it from Live (owner: dot and person were confusable);
  phones show the word "Live" too. To fit, phones show the short market
  status (3rd value of `marketStatus()`, `.mshort`: "Opens tmrw 9:15")
  instead of "Indian markets closed · …" (`.mlong`). Check all five status
  texts fit at 320/360 px after any change to that row.
- **Security limits (16 Dec, Worker code 8)**, all in the entry `fetch` and the
  hub; tested locally with real floods:
  - Only our sites may use the feed (`SITES_ALLOWED`: mktflash.in, www,
    vedansh-hub.github.io, + `EXTRA_ORIGINS` var for local tests) (http:// mktflash.in/www too since 18 Dec, Worker code 29:
    a provider blocking GitHub Pages' https makes Chrome fall back to http, and the page got 403 = empty feed): other
    Origins get 403; the entry stamps `Access-Control-Allow-Origin` with the
    asking site. Requests without Origin (scripts, GitHub checks) are allowed.
  - Per-IP rate limits ([[ratelimits]] in wrangler.toml, 60 s windows):
    LIMIT_FEED 1000, LIMIT_ARCHIVE 60, LIMIT_LIVE 300 new connections → 429 (raised 17 Dec).
    Generous because mobile carriers share one IP among many people.
  - **Ready for 10k concurrent readers (17 Dec, Worker code 15)**: people count
    updated every 1 s (<200 online) / 5 s (<2,000) / 12 s, counted once per update
    (`nViewers`); catch-up prepared once a second per `since` and shared
    (`catchUp`, cleared in `push()` so nobody misses news); per-IP limits raised
    (live 250, new connections 300/min, checks 1000/min). **Hub stress test**
    workflow (local hub on GitHub, limits off in the test copy) measured at 10,000
    joining in a rush: before 8,989 connected and headlines didn't reach everyone;
    after: all 10,000 connected, catch-up ≤2.6 s, each headline to all in <1 s.
  - **Scraping guard (21 Dec, owner; Worker code 152):** the bulk data (`BULK_PATHS`: /archive, /pib, /pib/judge,
    /reads, /paper, /alt) answers only requests WITH an Origin (browsers always send it cross-origin; plain scripts
    don't) → else 403 "for MKT Flash's own website". Still open without Origin: the live feed (/, ?since, ?v; UptimeRobot),
    */status, /pib/rss, /saved. Our own scripts (check-live, ai-*.mjs, check-merges, tools/altdata/deep7.py) send
    `Origin: https://mktflash.in`: any NEW script reading those addresses must too. Each bulk request is counted per
    address per IST day in Stats (`guardCount` → Stats POST /guard; table guard(day, h = 12-hex SHA-256 tag, never
    the IP, k, n, cc, net = Cloudflare asOrganization), 7 days) → report `heavy` → Console Visitors "Heavy users today ·
    possible scrapers". Archive = daily allowance per HOME (`homeOf`; owner, 26 Dec, SIDE 27): 300 requests (`ARCHIVE_DAY_MAX`; was 1,500) → 429 {why "today"}, and once the
    human check has both keys, Cloudflare's box after every 50 (`ARCHIVE_ASK_EVERY`; Stats `archiveGate`; 403 {why "human", site} → `askHuman` in archive.html → `?h=ticket`). Refused requests don't count. Stats down = no cap. The
    box is the real stop: the whole Archive was only ~120 requests on 26 Dec. Our own scripts from GitHub get the box too (check-merges reads 60 pages);
    the archive check awaits Stats (one DO round trip on Archive answers only). k "refused"/"capped" = turned away.
    api.mktflash.in/robots.txt = Disallow: / ; docs/robots.txt welcomes search + previews, blocks AI-training crawlers
    (GPTBot, CCBot, ClaudeBot, Google-Extended…), Disallow /console. Test: test/check-guard.mjs (in deploy-worker.yml).
    Not done (owner to decide): Bot Fight Mode / Cloudflare "block AI bots" (after the Cloudflare Pages move: until then
    the website is "DNS only", Cloudflare doesn't see it), Turnstile on Archive search (only if abuse shows up).
  - **Bots from rented servers (29 Dec, owner, after one OVH server opened /pib 1,340 times in a day as a "new visitor" each time; SIDE 52):** worker/servers.js = the list of
    hosting networks (Google, Microsoft (GitHub's machines = our own checks), Cloudflare, Private Relay and VPN networks left out on purpose). They get Cloudflare's box BEFORE the first answer on /archive, /pib,
    /reads, /alt and again every 200 requests (`SERVER_ASK_EVERY`, Stats `serverGate`); tiny `?last=1` / PIB `?brief=1` stay open; missing keys or Stats down = let through. Page side: docs/human.js (`MKTHuman.fetch` on PIB,
    Insights, Signals: use it for any new bulk question there); the Archive keeps its own box. Their page opens = "Bot visits" (daily keys bot, botpage:, botcty:, botnet:), never in people, countries or the live count.
    "Turned away" counts unpassed boxes (`asked`); "Calls itself" = the browser's name for itself (`guard_who`, only servers and 500+ requests a day, 7 days; in /privacy). Dashboard "Possible scraper": server 500+,
    others 1,000+ requests, today or yesterday. A bot on a home connection still counts as a visitor. 28 Dec's visitor numbers keep ~1,540 of that bot. OUR OWN scripts run from a rented server get the box too. Tests: check-guard.mjs, check-servers.mjs.
  - Live connections: max `MAX_LIVE_PER_IP` 250 per IP (was 40; sockets tagged by IP);
    max 10 messages/min and 1000 bytes per message (pings are auto-answered and
    don't count) → closed with 1008/1009. Archive search capped at 100 chars.
  - Pages carry a Content-Security-Policy meta (own code only; connect only to
    the Worker addresses incl. api.mktflash.in; fonts from our own site). When the
    Worker address changes, update connect-src in BOTH pages. For local tests,
    add http://localhost:8787 ws://localhost:8787 to connect-src in the copy.
  - Page audit: all feed text goes through esc()/hl(); links through safeUrl().
  - Done 16 Dec: Worker on api.mktflash.in, workers_dev = false, 2 s edge
    cache (`viaEdgeCache`: full list + "same" answers; browsers get no-store).
    Owner to do in the dashboard: WAF rate-limiting rule, billing notification.
  - Local tests: sed LIVE_URL "https://api.mktflash.in/" → localhost, and add
    localhost to CSP connect-src in the copy; `--var EXTRA_ORIGINS:<page origin>`.
- **Refresh button + new-version dot (16 Dec, owner)**: after the people count,
  separated by a thin line (`.vsep`). Every 15 min and on returning to the tab
  (max every 2 min) the page sends a HEAD request for "./" (no-store) and
  compares the ETag/Last-Modified with the last one it saw. GitHub re-tags
  EVERY file on ANY push (notes, tests…), so a new tag only triggers one GET of
  the page and a content fingerprint (`pageFingerprint`, FNV-1a + length); the
  blue dot (`.upd`) shows only if the content really changed (fixed 17 Dec after
  the owner saw the dot keep coming back). **Worker updates also show the
  dot (owner, 17 Dec: "feed changes are real changes")**: the WS initial
  message and HTTP answers carry the Worker's `code` (CODE_SEQ); the page
  remembers the first one (`workerCode`, `noteWorkerCode`) and shows the dot
  when a higher one arrives (the hub restarts on deploy, pages reconnect within
  ~1 min). So raising CODE_SEQ = every reader gets the dot. Tap = fetch "./" with cache:"reload", update the
  service worker, reload. GitHub Pages sends max-age=600, so the dot appears
  within ~10-25 min of a page update. Worker-only changes need no refresh.
  Phone row was re-measured with all 5 status texts at 320/360/375/412.
  **Notice board + dot on every page (19 Dec, owner):** the publish job runs `node tools/stamp-versions.mjs docs`
  (not committed): fingerprint per page = SHA-256 of the page + the site's own scripts it loads → docs/versions.json
  (~300 bytes, {home, archive, notebook, chat, policy, pib}) and stamped into each page's
  `<meta name="mkt-ver" data-page="…" content="dev">` (keep that exact tag; "dev" = local copy, no checks). Home:
  `boardSays()` after the HEAD tag changes (no more 73 KB page download; missing board = old fingerprint way).
  Side pages: docs/fresh.js (same moments: 5 s, return ≥2 min, 15 min) adds a refresh button with a blue dot left
  of the light/dark switch (copies its look; narrow headers: "← Live feed" → "← Live", smaller gap). Tap = scroll
  place saved (sessionStorage "freshPlace:<path>", restored ≤2 min) + page/scripts fetched cache:"reload" + reload
  at `window.MKTFresh.url()` (PIB: same day; Archive: same snapshot/search/period). Never reloads by itself.
  The Console has none (owner: not needed). A shared-script change lights every page using it.
  **Force update from the Console (19 Dec, owner; Worker code 81; was /admin):** Console → Overview → "Force update": per page or "All pages",
  two taps → POST /ai/force {page} (master key; LIMIT_ADMIN) → D1 meta "force" = {page: server ms}; edge copy of
  GET /force (public, 20 s, answer {f, now}) dropped; "all"/"home" also → hub /force (POST, only via the entry; outside
  POST /force = 404) → {"type":"force",p,t} to every live socket (answer = how many). Pages: docs/fresh.js (all six,
  home included: home's own dot stays in index.html) asks GET /force at the dot-check moments; obeys an order for its
  page or "all" once per device (localStorage "forceDone:<page>"), skips orders older than its own opening (clock
  skew corrected with `now`), waits a random 0-30 s (1,000 readers ≠ one spike; hub stress test 17 Dec: 10k joins OK)
  and never while typing (8 s after a key; a half-written text waits ≤3 min). Home = a tap on Refresh
  (`MKTFresh.force`); side pages = the dot's update (place kept). Test: test/check-force.mjs (in deploy-worker.yml).
- **Console (19 Dec, owner; Worker code 89; replaces docs/admin.html, deleted):** docs/console.html at plain `/console` (owner:
  NOT /admin, "someone by mistake will reach there"); noindex, no reader links, only a key box without localStorage "adminKey".
  Left menu (`SECTIONS`; phones: `#ptabs` chip row) Overview (Summary | Force update) · Chat members (Requests | Members |
  Closed | Banned | Log) · Reports (Reported | Chat room) · AI teaching (Importance guide) · Site stats; badges amber =
  requests, red = reports. Summary/Stats load GET /ai/console (master key, worker.js `aiAnswer`: hub private `/console`
  (404 from outside: today's IST headlines + major/notable, viewers, feeds + failing, newest seen, held, code), Rater /status,
  Pusher /status, pibStatus, readsStatus, ai_teach counts + guide) + /chat/admin/list + /chat/admin/room. Totals only, never
  reader identities. Main page: shield with a red (#c0392f) Flash bolt (owner picked "C" from a 10-option sheet; 20.2 px, 19 px ≤340) after the sync cloud,
  own `.vsep` (`.conbtn`, `consoleMark()`), only with adminKey on THIS device (key never syncs); fits at 320-412 with Live +
  count. chat.html header link "Manage" (+ waiting count) → console (was "Admin"). Lock = two taps, forgets the key.
- **Console shield on every page (owner, 25 Dec: "make opening console easy", admins only; page-only):** docs/menu.js adds `.pg-con` (same shield as the
  live feed's) as the LAST icon in the header of all 8 side pages, only with adminKey on this device; computers = Console in a new tab, phones/app = same
  view. The icon row leaves room for it (`html.mcon`, `--mroom`). On Chat it carries the waiting join requests and replaces "Manage" (which still shows as
  "Manage 🔒" on a synced device without the key). Test: check-menu-place.mjs (reader + admin).
- **Console rework (20 Dec, owner picked look "A · calm cards" from 3 looks, project files console-mockup/redesign/sheet.png; page-only):**
  menu = five groups (`SECTIONS` [group, name, [[view, page name]…]]; menu look "A · quiet list", owner picked from 4 looks in
  console-mockup/redesign/menu-options.png: small grey group names, a thin icon per page (`PIC`, `pico`), soft highlight +
  red icon on the open page, nothing folds): Today (Dashboard =
  view "summary") · Audience (Visitors, Day by day) · Content & AI (Feeds & AI desk = "stats", Importance guide) · Community (Join
  requests, Members, Reports, Chat room, Closed, Banned, Log) · System (Force update). New page = one more entry in its group.
  The in-page tab row is gone (`subnav()` returns ""). Phones (≤760 px): `#bnav` bottom bar with the 5 groups (goes back to the
  last page used in that group, localStorage "conLast") + the group's pages as chips (`#ptabs`) + a "Menu" button next to Refresh in the title row (owner, 20 Dec: in the header it squeezed the logo)
  (owner, 20 Dec: "can't see full console on mobile") = `#jump` with an empty box, which lists EVERY page grouped like the left menu; ✕ (`#jumpX`) beside its search box closes it.
  Header is sticky; the left menu sticks under it (`--hh`, `setHh`) with its own scroll to the very bottom (owner: it used to stop short). Jump to: "/" key, the sidebar box
  or the phone search button → `#jump` (any page + Lock / Live feed / Chat page; ↑↓ Enter Esc). Dashboard (`summaryHtml`): h1 =
  greeting, period switch Today / 7 days / 30 days ("conRange"; changes the visitor cards only: devices = week/month uniques, new +
  opens = sums with "vs the N days before" once enough days exist), "NEEDS YOU" pills (requests, reports, failing feeds, stale feed,
  AI error, chat paused, guide due) or "All good", six cards (`kcard`: value, ▲/▼ vs yesterday, `spark` trend line from
  visitors.days / chart), people-on-the-site chart + Where from, Most read + "How the site is doing" rows (`hrow`, dot per part),
  quick tool buttons. Same data as before (one /ai/console call); no Worker change.
- **Console menu v2 (owner, 21 Dec; picked look "E · two floating cards" from 5 in project files console-mockup/nav-desktop/sheet.png; page-only):**
  computers (≥761 px): menu and page on two white cards on the grey background, `.wrap` up to 1,480 px. Group names with
  2+ pages fold on tap (`data-fold`, small chevron; localStorage "conFold", device only); a folded group still shows the
  open page and its waiting counts on the group name. New group **X** (X queue, X account) BEFORE Community; System =
  Force update only. Phones: 6 groups in the bottom bar (fits at 320).
  Same day: group names 14.5 px ink (bigger than the pages), card 256 px wide and only as tall as the menu (scrollbar
  hidden); `#side>*{flex-shrink:0}` (the max-height flex column was squashing the group-name buttons). Light/dark switch
  `#themeBtn` in the header (docs/theme.js, own choice "theme:console", else the live page's "theme").
- **Limits (26 Dec, owner: "a monitor on all these limits … I should have a note of it"; SIDE 31):** Console → System → Limits = worker/limits.js (one row per limit, credit, plan or end date; the header there explains a row) + docs/console-limits.js (`MKTLimits`).
  **OWNER'S STANDING RULE: anything new on the site with a limit, cost cap, subscription or end date gets a row there, and remind the owner about it.** Sources: read (service's own number: GET hourly, X 6 h, domains daily via the registries' RDAP), counted by us, typed in by the owner (table `lim`, key "own").
  Timer: minutes ending in 1 (`limitsTick`): changes → `lim_log` (a year), the phones that switched on "Warn me on this device" (push.js column `w`), Dashboard "Needs you", and /health only for rows with `stop` that are "out". Over Cloudflare's included amount = extra cost, never "stopped".
  A failed save in our OWN database is never blamed on the service asked (28 Dec, SIDE 51): row "Main database: answers" (`err:db`), each save tried twice; "Since" on a row = when it changed colour, not when counting began.
  Claude: Anthropic lets no program read the credit left: the typed amount minus `ai_use` since; a refused call is noted by `apiClient` (`noteRefusal`; credit / spending limit / key) and clears itself at the next good answer. Speed limit = Anthropic's own answer headers.
  Read-only secrets in Cloudflare: `CF_READ_TOKEN` (Account Analytics + Billing: Read), `GITHUB_READ_TOKEN` (Plan: Read), `X_BEARER_TOKEN` (only if X refuses our login for the credit); missing = the row says so; from outside: /reads/status → `limitKeys` (missing / works / refused). The account's number comes with each deploy (`--var CF_ACCOUNT_ID`).
  **Spending (owner, 26 Dec; SIDE 34): its own page under it (Console → System → Spending; owner, same day) = worker/spend.js, drawn by the same docs/console-limits.js**, one row per paid service: so far, whole month, limits set there; ₹93 a dollar. NEW PAID SERVICE = a row there too. Claude from `ai_use` (its real bill would need an
  admin key that can change everything: not used; test runs have their own row). Cloudflare's plan, extra (`/billable-usage`) and hard limits (`/billing/spend-policies`) with the same read-only key; its $10 email alert, the bank's limit per payment, GitHub's budget, X's limit
  and prices of domains / subscriptions are typed in. Months are kept (`spend:YYYY-MM`; Cloudflare's counts where it started, 16th to 16th). Hard limit at Cloudflare = off on purpose (reaching it blocks the live feed).
  UptimeRobot = worker/uptime.js + docs/console-uptime.js ("Review" thread). Test: check-limits.mjs (`page` = in a browser, 7 sizes).
- **Backups (26 Dec, owner: daily + alert + practice restore + his own monthly download; SIDE 29):** worker/backup.js, in small steps from the minute timer after 2 AM IST: the whole main database + chat
  room + visitor numbers → private R2 bucket `mktflash-backups` (binding BACKUPS, added by deploy-worker.yml; no R2 = no backups, rest unchanged). Kept: 7 days, 8 weeks, 12 months (`keepCopies`). Every file is read
  back after saving; `manifest.json` comes last = the copy counts. New tables are copied by themselves; a new SECRET in `meta` must go into `NO_KEYS`. A watched table losing half its rows = /health problem + no old
  copy deleted; no copy for 30 h = /health problem. Console → System → Backups (GET/POST /ai/backup; download = /backup/get?t=ticket, 10 min; Dashboard reminds once a month). Restore: tools/backup/README.md;
  practice = workflow "Backup restore test"; size = "Database size" (26 Dec: 55 MB, one copy ~8 MB). Cloudflare's own undo (Time Travel) covers the last 30 days, every minute. Test: check-backup.mjs. Var BACKUP_OFF="1".
- **Checkup reports in the Console (26 Dec, owner; SIDE 35):** Console → System → Checkups = docs/console-checkups.js, worker/checkup.js, D1 table `checkup`. After each weekly checkup: `node tools/checkup/send.mjs YYYY-MM-DD good|look "one line" report.md`
  (same day again = replaced; never commit the report, the repo is public). It is locked with our public key (GET /checkup/key), the workflow "Save checkup report" stores it, the Worker unlocks it. Arrived? /reads/status → `checkups`. The Console is the ONLY place for it (owner, same day): Dashboard "Needs you" shows a new report until it's opened (red = `look`). Each Saturday's run starts its own thread, which closes itself; it stays open only when something is urgent. Test: check-checkup.mjs.
- **Version history of every AI instruction (27 Dec, owner: "save the version files of all algorithms … available to me on console"; SIDE 49):** Console → Content & AI → Version history = docs/console-algos.js, worker/algos.js, D1 table `algo`: each instruction's
  versions with date, model, why, test, and what changed word by word. A changed text or model becomes a new version by itself within ~2 min of a deploy (`algoTick`). **AFTER EVERY CHANGE OF AN AI TEXT send its reason and test result** (`node tools/algo/send.mjs <label> file.json`, locked like the checkup
  reports; form in its header): /reads/status → `algos` names the versions without one. NEW AI JOB = a line in `JOBS` + its text in `texts` (check-algos.mjs fails otherwise). Going back = copy the old text into the code, test, publish. Texts only in the database: never commit a collection of them.
- **UptimeRobot in the Console (26 Dec, owner; SIDE 30-31):** worker/uptime.js → GET /ai/uptime (master key): each monitor up / down, uptime 7 / 30 days, answer time, past incidents with the reason. Cloudflare secret `UPTIMEROBOT_KEY` = UptimeRobot's READ-ONLY key
  (missing = {on:false}; /reads/status → `uptimeKey` = works / failing + why). Asked every 10 min by the timer and when the Console asks, ≤ once in 2 min (free plan: 10 a minute); last answer kept in meta "uptime". Shown in the Limits tab. UptimeRobot's own emails stay the real alarm. Test: check-uptime.mjs.
- **AI costs, page by page and job by job (26 Dec, owner: "revamp the AI cost tab … each page's analytics, what's happening, what model is used, just like what we did for radar page"; SIDE 26):** Console → AI costs = docs/console-costs.js (own file, `MKTCosts.show`)
  with one tab per page: All pages | Live feed | Insights | PIB | Signals | X posts | Radar. Each: today, a usual day / month, every AI job in plain words (when, model, bulk or at once, price, today + last run, this month), day by day, and "Try another setup"
  (Live feed, Insights, Radar: a calculator, changes nothing). ₹ / $ switch ("costCur", device). Data: GET /ai/costs (`siteCosts`, worker/aijobs.js: the list of jobs, `PAGES`) from D1 `ai_job` (per job, from 26 Dec) + `ai_use` (per page, from 20 Dec) + Radar's `costs`.
  **NEW AI CALL = `{ job: "<id>", units }` as its second argument (bulk: `BULK_JOB` in aicost.js by custom_id), one line in `PAGES`, one line of words in `JOB` (console-costs.js)**; check-costs.mjs fails otherwise. `from` = first day like today's setup: move it when a page's AI
  changes a lot. ₹93 per $ and DeepSeek's price (`DS`) stand in the page's code. Outside check without dollars: /reads/status → `meterJobs`. The next note is how it was before; its Console view `costHtml` is gone.
  **Test Runs (owner, 27 Dec, after a day with $6 of tests on Anthropic's bill that the Console didn't show; SIDE 50):** last tab = every GitHub run that used the AI key (Radar tests too: they all use the SITE's key): cost, day by day, dearest. tools/ai-tests/meter.mjs is loaded before the
  test (NODE_OPTIONS) and notes the tokens of every answer, whatever way the test asks; save.mjs is the workflow's last step (`if: always()`) → D1 table `ai_test`. Bulk answers count only for batches the run sent itself. **NEW TEST = a line of words in `TEST` (console-costs.js); NEW WORKFLOW WITH THE AI KEY = both
  steps, copied from important-ai.yml** (check-costs.mjs fails otherwise). A test on a branch older than 27 Dec isn't counted. Tests are in the totals of All pages, Limits (credit left, month's limit) and Spending (own row), never in "a usual month". Runs of 20-27 Dec were filled in from their logs (some estimated, ≈).
- **AI costs in the Console (20 Dec, owner: "all AI related costs tracked daily for each page and total"; Worker code 135):**
  worker/aicost.js. `apiClient(key, base, meter)` (rate.js) takes {db: raw D1 binding, page}; every answer's real `usage`
  goes to D1 table `ai_use` (day IST, page, model, batch 0/1 → n, i, o, cr, cw5, cw1, ws) via `meterUse` (NOT awaited for
  direct answers: a held headline never waits) and batch results via `meterBatch` (counted the day the results are read).
  Pages: Rater = "Live feed", pibTick + judgeDay = "PIB", readsTick = "Insights", altTick = "Signals", paperTick = "Paper".
  New AI caller = pass a meter. Prices in `PRICE` (list $/M tokens; batch half; web search $10/1,000; unknown model = Opus
  price). /ai/console → `cost` = `costReport` (35 days, usd per row). Console view "cost" (Content & AI → AI costs):
  cards today / yesterday / 7 days / this month / month at this pace, today by page, by model, day-by-day table per page +
  total, today in detail; Dashboard "How the site is doing" row. Public check without dollars: /reads/status → `meter`
  (answers per page today). Test: test/check-aicost.mjs (in deploy-worker.yml). Counting starts at code 135 (no history).
- **Visitors = site analytics in the Console (20 Dec, owner: "count people on every page", "lot more analytics like that";
  Worker code 120):** Durable Object `Stats` (binding STATS, migration v7, apac, worker/stats.js; never the hub). Side pages
  (fresh.js, all but home) keep one hibernating socket `/live/ws?p=<page>` (tags page + ip, ≤250/IP, LIMIT_LIVE), "ping" every
  60 s auto-answered; counted only if pinged/opened <2.5 min ago (`ALIVE_MS`). Home is NOT connected: hub /tick now answers
  {viewers} and the minute cron posts it to Stats /sample (samples table, 30 days; daily peak + peakAt + peak:<page>).
  Each open = one hit (side pages: first socket with &h=1; home: GET /live/hit 4 s after opening): p, d = random device id
  (localStorage "mktDev", only SHA-256 short fingerprint stored), m phone/computer (pointer:coarse), a app (standalone),
  r = referrer origin → name only (`refName`: X, Google, WhatsApp…, "Other sites", Direct), o=1 = device with adminKey →
  not counted. Tables daily(day,k,n) (opens, open:/pdev:/peak: per page, devices, new, phone, computer, app, ref:<name>),
  seen (35 days; 7/30-day different devices), devs (new vs returning, 400 days). /ai/console → `visitors` (+ live.home
  from the hub). Console: section "Visitors" (Now & today | Day by day: cards, 24-h chart of 10-min peaks, now by page,
  where from, pages today, devices, 90-day table); Overview card "On the site now" = whole site. Test: test/check-stats.mjs.
  Tested locally with wrangler dev + Playwright (counts end to end, 360/412/1280 + dark, no overflow).
  **More analytics (owner, 20 Dec: "as much analytics as possible"; Worker code 122):** pages call `window.MKTStat(e, extra)`
  (fresh.js) → GET /live/ev → Stats `ev()`; names allowed in `EVENTS` (read, share, save, unsave, search, imp1, imp2, out,
  install). index.html hooks: headline link tap (capture listener on #feed → read {id, s site, t title} → table hl(day,id,
  title,site,n), 35 days, + site:<name>), share/save buttons, #q typing (once per search, `searchCounted`), #imp level
  buttons; fresh.js: links out on side pages ("out", out:<page>), appinstalled. Home hit now waits for the first headlines
  (`window.MKTFirstAt` set in renderFeed, ≤30 s) and sends t = ms → spd:<bucket> (`SPEED`); ?h= opens set
  `window.MKTFromNotif` → r=notif → ev:notif (Console shows "of N sent" from Pusher). Entry adds cc = request.cf.country
  (page can't set it) → cty:<CC> per device-day; hr:<IST hour> per open. Return rate: report() per day = devs first seen
  that day (cohort) seen again next day (back1) / within 7 days (back7, shown once 7 days passed). Console Visitors adds:
  cards Came back + Speed, most-read headlines (top 20) + sources, What readers did, countries, speed buckets, opens by
  hour, day table Back next day / Back in 7 days. Local e2e with MOCK_FEEDS stand-in RSS server: all counted.
- **People count = people on the whole site, each browser once (owner, 20 Dec, Worker code 142; replaces code 140's
  hub add-up): "the exact number of people live on the website", not the live feed alone, and no load on the headline hub.**
  Every page incl. home keeps the Stats socket (fresh.js; home opens it only after its first headlines, ≥4 s, and its
  "page opened" hit rides on it with t = ms to headlines; no separate /live/hit any more). Socket attachment {t, p, f =
  fingerprint of the device id, s}; Stats `alive()`/`live()` (per page: different browsers) / `total()` (different
  browsers anywhere); `tellSoon()` (join/leave, 1 s / 5 s / 12 s like the old hub rule) and the minute `/sample` (`tell()`,
  silent sockets drop off) send {type:"viewers",n} to every socket (code 143: a NEW socket is always told at once, even if the total
  didn't change, else a refresh stayed on "–"; code 145, owner: the minute /sample sends to EVERY page even unchanged = safety net); fresh.js → event "mktviewers" + window.MKTViewers;
  index.html `showViewers` listens (setLive(true) re-shows the last number). The hub no longer sends counts
  (`viewersSoon` only resets its own number for the Console). Console: report `liveTotal` = "On the site now".
  Phone + laptop of one person = 2 (no logins). Test: check-stats.mjs; local e2e (wrangler dev + Playwright): same
  browser on home + PIB + 2nd home tab = 1, other browser on Insights = 2, closing it = 1 within ~1 s.
- **People count visibility (owner, 16 Dec):** shown only while Live (`setLive`
  sets `#viewers.hidden`); a small spinning arrow (`VWAIT`, `.vwait`; owner, 21 Dec: was "–") until the number arrives; hidden while
  Connecting/Delayed. To fit narrow phones (≤400 px) the clock drops " IST"
  (`.cist`, tooltip says IST), badges are slimmer, and the closing-session
  status reads "Closing · till 4 PM". Re-measure every badge × status × "99"
  combination at 320/360/375/412 after any change to that row.
- **Fonts are self-hosted (16 Dec)**: docs/fonts/inter-latin.woff2 (Google's
  Inter latin subset, variable 100-900, 48 KB, preloaded) + inter-extra.woff2
  (only currency signs incl. ₹, cut with pyftsubset from Google's latin-ext,
  9 KB). @font-face is inline in the <head> of both pages; no Google requests;
  CSP font-src 'self'. Archivo was unused and dropped. Same rendering as before.
- **Logo + name in Google (22 Dec, owner saw a globe and "mktflash.in"):** Google uses the HOME page only: icon = favicon-96.png
  (PNG; its list has no SVG, >48 px advised; favicon.ico too), name = the WebSite JSON-LD in index.html. Don't rename these files.
  Signals may be listed by Google since 26 Dec (owner); kept out on purpose: Console, Radar (preview), the empty /paper.
- **Launch prep (16 Dec, before the owner's X post):** sharing card
  docs/og-image.png (1200×630, rendered from HTML with Inter; redo it if
  feed/source counts change) + og:/twitter: meta tags in index.html; footer
  "Not investment advice…" line; "Made by VaR" (link https://x.com/Vedansh_Ag;
  owner wants "VaR", not the handle, shown) is the last line of the page
  (`.madeby`): "Made by" styled like MKT (Inter 800, ink colour), VaR like FLASH in the logo (Inter 800, white on #c0392f).
  Tried under the search bar; owner: the pinned top bar already takes ~25% of
  the screen, so keep it at the end.
- `?v=<code>` → `{"same":true,"v":…}` (32 bytes) if nothing changed.
- `?since=<ISO time>` → only headlines published after it (plus SEBI's
  date-only items from the last 2 days). The page asks for 2 hours before
  its newest headline (`OVERLAP`) because sites add stories late.
- `?changed=<ISO time>` → older headlines that CHANGED after it (owner's mark, rating, summary, `g`; by `rev`). Step 2 of waking up
  (`changesSoon`, 1.2 s after any catch-up; code 200; owner, 24 Dec: must not slow the wake-up). Before 24 Dec a phone page that had been asleep
  kept a headline plain after it was marked on the PC. Test: check-opening.mjs, check-wake.mjs (Playwright, local).
- No parameters → the opening list: newest 300 + Important/Notable of 3 days (`allFrom`); then `?rest=<allFrom>` → the rest of the last 24 h.
- **Cloudflare Workers Paid plan since 16 Dec 2026** ($5/month, owner's
  account): up to 30 s CPU per request, 10M requests/month included. So the
  Worker reads every changed feed in one request (`MAX_PARSES` = 100; it was
  6 on the free plan's ~10 ms CPU, which made a waking Worker's first answers
  partial and caused a burst of fake "late" headlines). It still reuses its
  answer while no feed changed. A freshly started Worker costs ~60–70 ms once (warm-up); the page
  retries its first request 3× before showing "Delayed".
- Capacity: 10M requests/month ≈ 100+ devices open all day at 3 s.

## Page behaviour worth knowing

- **Loading placeholder (19 Dec, owner saw the guide flash under the top bar on PC):** while the list is empty
  `#feed` holds `.skel` (9 grey pulsing rows, min-height 100vh; `SKEL` = its HTML, reused by renderFeed's empty
  branch), so the guide/footer stay below the fold; the ⚡ Speed line waits for headlines (`renderSpeed`). The first
  headlines fade in once (`#feed.arrive`, 35 ms stagger, 1.2 s; not for the return copy, `arriveOk`; reduced-motion off).
- Start-up (written before the hub; the fallback is now the saved copy): the Worker and the
  history load **at the same time**. The Worker's fresh
  headlines are shown first; the history only fills in older ones underneath.
  If the Worker hasn't answered after 1.5 s (`HISTORY_AFTER`), the history is
  shown **with a label** ("Showing saved headlines from 15:06 · fetching the
  latest…", `#stale`) — the owner saw a 4-hour-old history flash on refresh
  and didn't want stale news shown as current. Start-up arrivals are quiet
  (no alerts / ⚡ / highlight). Badge: Connecting… → Live / Delayed.
  **Owner's decision (16 Dec): accuracy over looking fast.** The visible
  "Connecting…" wait is the Worker waking up at the owner's nearest Cloudflare
  location (a sleeping copy downloads all feeds, may fail once and retry).
  Do NOT show the history instantly again to hide it, even when it's recent.
  Real speed-ups of the wake-up itself are fine.
- **Sections dropdown (18 Dec, owner: "we badly need space"):** the section buttons (Markets, Economy…)
  moved into a picker on the "Categories ▾" pill (was "All ▾" until 19 Dec; owner: buttons read Categories / Topics / Sources) (`#secBtn`/`#secPanel`, `renderSecPanel`, one choice, closes on
  tap, counts per section). Phones: All / Topics / Sources share ONE row (was two, ~42 px saved); at ≤350 px (iPhone SE) smaller pills. Desktop row is mostly free
  for new features. Narrow bottom sheets (incl. Aa) now span the full phone width.
  **Search-row lines (owner, 18 Dec):** thin `.vsep.ssep` lines (22 px) between Search | Archive | Notebook;
  a future chat button after Notebook gets one too. Phones: .search gap 6px, Archive padding 10px, #q
  padding-right 8px so "Search headlines" fits at 360 (320 shows "Search head…" as before).
- **Centred filter row + sticky day header (19 Dec, owner: "date very bland"; "date should remain frozen on top, an
  older date then freezes over"):** `.filters` justify-content:center. Day headers (`dayHead(date, n)`) = `h2.day`,
  position:sticky at top:var(--toph) (z 4, solid panel background so the covered one never shows through); each
  next day's header slides up and covers the previous. Inside: calendar chip (`.dchip`: "Today"/"Yesterday" + date;
  today = solid ink chip, never red) + "N headlines" on the right (`.dn`, count of the shown list for that day).
  **Filters on screens ≥721 px (owner, 19 Dec: big pills "old fashioned", then the 3 bands "not blending in"):** no line
  between the top bar and the filter row (one block), filters = small soft 30 px pills like the date chip; phones keep theirs.
  **Computers ≥1001 px (owner, 19 Dec, final pick):** `placeFilters()` moves `nav.filters` INTO `.search`: the 3 filters
  left, 64 px gap, the icons right, extra vertical padding; the top bar keeps its line. 721-1000 px = the one-block look above.
- **Date bar, hint, clock (owner, 19 Dec evening):** date chip = calm outline (`.dchip` border, no fill); Today = faint ink
  tint + bold "Today" (the solid ink chip glared in dark mode). The Important/Notable hint now lives INSIDE the first date
  bar on every screen (`#impHint` is never shown; `.dhint` has `.dlong` ≥901 px centred, `.dshort` "Try Important/Notable ↑"
  ≤900 px between chip and count; "Try" hidden ≤400 px). Phones (≤600): chip without the calendar icon and weekday for
  Today/Yesterday (`.ds`, fDayS/fDayW). The clock sits INSIDE the market pill: `#mkt` = `.mlab` + `.msep` + `#clock`
  ("Markets closed · 00:37"); renderMarket writes only `.mlab`. At 320 px the hint arrow is clipped (top row wraps there anyway).
- **Phones: switch in the date bar (owner, 19 Dec night):** at ≤600 px the top-bar All/Important/Notable switch, its arrow
  and the "Try Important/Notable" hint are hidden; ONLY the first date bar carries the switch centred (hidden once scrolled 60 px past the first date bar's own place, html.dscroll, `dScroll`; owner: "only 1 toggle"; 20 Dec: not 60 px from the page top, the away card + Arrived late pushed it below that) (`dayLvl`, `.dlvl`, buttons
  `data-dlv` click the hidden `#imp` ones) with the whole feed's Important/Notable counts (level filter off; the day's own until 24 Dec), date chip = "Today"/
  "Yesterday" alone, "N headlines" right (stacked number over a small word ≤420 px). Computers unchanged.
- **The date chip picks a day (owner, 2 Jan; page only):** every date bar's chip is a button with a small arrow → `#dayMenu` (`openDays`, `goToDay`, index.html): the days on the page with their
  counts in the current view, a tap lands on that day's first headline (drawn down to it first), Today = top of the page, "Older" = the Archive from the day before the oldest one. A day
  held only in part says "Only Important and Notable". Closes on Esc, a tap outside or scrolling. Phones ≤350 px: no arrow while the switch is in the bar. Test: check-fullday.mjs part I.
- **The pin = keep my place (owner, 2 Jan; picked draft A, one pin by each headline's time, over one button in the date bar and a place remembered by itself; page only, no AI, $0):**
  `setPin`, `goPin`, `landOnPin`, `#pinBar` in index.html. One pin at a time; the feed OPENS on it until Unpin: fresh opening, reload, back after 30+ min (`PIN_BACK`); a shorter absence or a page of the
  menu keeps your spot; a tapped notification wins. The bar at the bottom of the top bar: "82 above your pin · Latest · Unpin", or the headline + "My pin". Setting "feedPin" (synced) holds the headline itself, so it
  stays after its 24 hours and on other devices. Filters don't hide it, a search does. The pin sits in the time's place (computers: centred under it, owner; never beside a headline) and makes no row taller. Test: check-pin.mjs.
- **Focus hint (owner, 19 Dec):** `#impHint` above the feed: "Switch to Important/Notable for focused feeds." shown only
  while All is chosen (`paintLevel` hides it when impOnly ≠ 0, back on All).
  **Moving blue arrows (owner, 19 Dec: phone readers didn't find Important/Notable):** `.hintarr` = the same small blue
  arrow twice: after the hint text pointing up (bobs up/down) and `#impArrow` inside `.lvl`, absolute in the free space
  left of "All", pointing right (moves right/left; absolute so the phone top row never gets wider). Both only while All
  is chosen (`paintLevel`), ≤900 px only; reduced-motion = still. After 2 taps on Important/Notable (localStorage "impUses",
  device only, `noteImpUse`) the arrows stay but stop moving and fade to 40% (`html.impknown`; owner, 19 Dec). 360/412: top row still one line (320 wrapped before too).
  ≥901 px: shown INSIDE the first date bar, centred (`dayHead(d, n, hint)` → `.dhint`; owner, 19 Dec); narrower: the line above (a Today chip would touch it).
- Sources panel: every source the data lists (`sites`), grouped in
  `SOURCE_GROUPS` — add new sources there too. All ticked = no filter.
  "Find a source" box (`siteSearch`) + Select all / Deselect all (`NO_SITES` = none ticked; the first tick then = only
  that source); Insights' Sources panel has the same pair + `#spFind` (owner, 20 Dec).
  **Big sources opened into their sections (24 Dec, owner; readers: more headlines is good but sometimes annoying; look "list" picked over
  chips; an arrow on each source folds it, the "Sections" switch folds / opens all; he asked for a per-source toggle the same evening):** `BIG_SITES` (9) are listed first, each a box with its sections, own ticks and counts.
  One section per headline (`partOf`, `it.part`: from the story's address, `PART_RULES`, else the feed's section). Unticked ones = `offParts`
  ("site|section"), beside `sites`; a source with some off shows a dash (tap = all back). Folded sources = localStorage "srcShut" (default all open). The choice itself is remembered AND
  synced (owner, 24 Dec: "any setting once changed is synced on all devices": the rule for every new setting): localStorage "srcPick" {off | on, parts} (`savePick`, `loadPick`; the shorter list, so a source added
  later shows by itself), applied live on the other devices; "Deselect all" alone isn't kept. The Categories picks likewise ("topicPick", `saveTopics`, `loadTopics`). Page only, no AI, $0. Test: check-source-sections.mjs.
  **Source icons (19 Dec, owner: in the Sources panel only, never on the feed):** `SITE_LOGOS` name → docs/logos/<slug>.png
  (128×128 since 20 Dec, owner: "sharper"; refetched by the "Fetch Insights logos" workflow with ICON_SITES=tools/icon-sites.json, report in tools/logos-live/; TOI = old icon enlarged; white tile `.slogo`; missing/broken = coloured initials as before). Icons were fetched once by the "Fetch source icons"
  workflow (tools/fetch-icons.py + tools/icon-sites.json; runs on claude/* branches when those change, set env ONLY to refetch
  a few; Google's favicon service as last resort for BS/NDTV Profit/FT, which block downloads). New source = add it there too.
- A BREAKING label was tried and **removed at the owner's request** — don't
  bring it back. (Stories still carry `fast` from breaking feeds; unused.)
- ⚡ lag = arrival time − publish time, only for headlines seen arriving.
  Mostly reflects each **site's** RSS delay (CNBC-TV18 caches ~2 min, ET up
  to 13 min, Livemint 30 s, RBI 20 s). Don't bypass sites' caches.
- Tags come from the **headline only** (summaries mention things in
  passing: "Sky Gold", "earnings growth"). Ambiguous words need context
  (war of words, retail inflation, power bank, IOC, Jio Credit, "road to",
  "banking on", silver lining, film "debut").
- A story is a **Commodity story** (Commodities section, not Markets/
  Economy) when a commodity tag matches *first* in the headline.
- Likewise a **Forex story** (Forex section, not Markets/Economy; owner:
  forex must not clutter Markets) when a currency tag (RUPEE, FOREX) comes
  first; the ET Forex feed's section is Forex. "Sensex falls as rupee
  weakens" stays in Markets.
- **Industry news feeds (19 Dec, owner picked "group 2", Worker code 60):** ETEnergyWorld, ETBFSI, ETInfra, ETAuto,
  ETRealty, ETRetail, ETTelecom (Tech), ETPharma (ET's sector sites, /rss/topstories), Mercom India (solar), Inc42
  (startups); then ThePrint Economy + Firstpost Business (code 61, owner yes) = 44 feeds; ETAuto + Firstpost then removed (code 62: they block Cloudflare, every Worker read failed though GitHub probes pass) = 42 feeds, 23 sources. LESSON: after adding a feed, check /stats (Peek workflow) for failed reads; source group "Industry news". ~60 headlines/day more. Probe lists
  test/candidate-feeds-6.json (46 global/commodity/sector candidates) and -7.json (Indian sites: Swarajya feed empty,
  ThePrint Economy + Firstpost Business work). Owner: global markets + central banks "irrelevant"; commodity/mining
  feeds: owner picked only Mining Technology (code 63, section Commodities, added to worker SECTIONS; source group
  "Commodities & mining") = 43 feeds, 24 sources. Mining.com tried and removed (code 64): its bot shield blocks GitHub AND
  the Worker (every read 403). Then (code 65, owner from probe 8, test/candidate-feeds-8.json): ET Now (fast,
  ~58/day), BusinessLine stock-markets + agri-business, BS finance, PV Magazine India, MediaNama = 49 feeds, 27 sources. NSE Online_announcements RSS works (title = company name only; needs AI headline).
  **Mining.com, Indian Express, Financial Express (owner, 20 Dec, Worker code 125):** checked from Cloudflare itself. Feeds may
  carry `ua` (CHECK_UA "Mozilla/5.0 (compatible; MKTFlashCheck/1.0)": Mining.com refused the old reader name, code 64, but takes
  this honest one); FE has feeds "disabled", so its Google news sitemap is read (`sitemap` = section pattern, `parseSitemapFeed`,
  no summary). Groups: FE + IE in "Indian business news", Mining.com in "Commodities & mining"; logos miningcom/fe/ie.
  og-image.png redone 19 Dec ("49 feeds · 27 sources"): source test/og-image.html, render it 1200×630 with Playwright.
- **Whole-site lists (24 Dec, owner: "from today and forward it includes all sources"; Worker code 198):** he found Mint Budget stories
  missing: section RSS feeds carry only part of a site (ET ~10%, Business Today ~11%, Mint ~half). `worker/lists.js` (`LISTS`, part of
  FEEDS) reads the lists the same sites publish for search engines (sitemaps: every story, exact time, no description): ET, Mint, BS, BL,
  Business Today, TOI business, Mining.com and the 8 ET sector sites. `pick` = [address pattern, our section]; no match = left out. The RSS
  feeds stay (faster for markets, bring the description: added to the stored headline when it comes). `storyKey` (story number in the
  address) = one headline per story whichever feed brings it. Unknown stories older than 24 h in a list are never "new" (editors touch old
  ones). First read of a list (hub table `lists`): that IST day's earlier stories go through the same AI work 20 at a time (`fillBack`), `seen`
  null = in their own place, no sound, no notification; for these a LATER copy from another site may be the story they fold under.
  Checked from Cloudflare first (small test Worker, deleted): all open; Business Today refuses some reads. Sources panel: the sections
  read stand under these names (`SITE_SECTIONS`, keep in step). Not added, owner told: The Hindu national, ThePrint / TOI India news,
  personal finance, city news. Estimates given: ~325 more visible headlines a weekday, $25-45/month more AI. Test: check-lists.mjs.
- **New feeds** (31 since 16 Dec: + ET Forex, ET Industry from PR #2's list; 32 with **FT India**, 16 Dec evening: India section, Global source group, paywalled articles, ~1-2/day):
  the hub stores a newly read feed's existing headlines with `seen: null`
  and still pushes them; the page adds `seen: null` headlines quietly (not
  new, not late). Don't stop pushing them: the version code covers them, so
  a page that missed them would think it's up to date.
- **THE AI FLOW AT A GLANCE (18 Dec night, Worker code 52; the detailed notes follow).** Per new headline, in order:
  1. **Held, shown once final (owner, code 52: "only the final headline after all the drama"):** `ingest` puts a new
     (seen) headline in `this.held`, not `this.items`: not stored, pushed or in any answer. `holdUntilFinal` runs steps
     2-5, then `release()` stores + pushes it ONCE (rated, tagged, with its summary), `seen` = release time (⚡ honest).
     Safety limit `HOLD_MAX` 30 s (var HOLD_MAX_MS): unfinished ones go out as they are; late answers update them live
     (applyAi/applySummary). AI down = released at once, plain. A red/bronze one released without its summary (a brand-new article page often isn't readable yet; seen 19 Dec) is asked again after 3 and 12 min (`retrySummary`, `SUM_RETRY`), the summary then arrives live. Summaries that talk about their source ("The description adds…") are dropped. **Web search (owner, 19 Dec: "if there is no summary, AI should search and find one", code 56):** when the article page can't be read (<500 chars: blocked, paywalled, too new), the summary model (Sonnet red / Haiku bronze) gets the server-side `web_search_20250305` tool (max 2 searches) and writes from what it finds; nothing found → the feed description as before. ~$0.012 each with Haiku (test: 7 of 7, 6-12 s); cap `SEARCH_MAX` 200/day (var AI_SEARCH_MAX; 60 from 20 to 27 Dec for cost; 200 again since 27 Dec, owner). Hub start re-asks summaries only for older-version ones and headlines seen in the last 30 min (code 57: re-asking every never-summarised headline at each restart used up the whole daily cap overnight, 19 Dec; `USED_V` in rate.js restarts today's summary counts once when raised). `/stats` now shows the AI desk's day counts (n ratings, s red, ns bronze, nw searches, nt tags, ng repeat checks), empty answers, capped and last error. No RATER binding = old behaviour (shown at once).
     `hw` on a released headline = ms it was held (for measuring). Expected waits: plain ~1-2 s, repeat ~0.5-1 s, bronze ~3-6 s, red ~4-10 s (article site speed). A hub restart
     loses held ones; the next feed read finds them again (they were never stored). Tests: check-group #4, check-rate #3.
  2. **Free word check** in the hub (worker/group.js, no AI, <1 ms): earlier headlines (24 h, other sites) sharing ≥2
     uncommon words. None (~55%) → straight to step 4.
  3. **Repeat check, Haiku 5.5** (`holdUntilFinal` → Rater `/group`, ~0.5 s; candidates include other held ones): same
     event → `g` link, released at once already folded ("+N sources"); a repeat STOPS here (no rating/tags/summary/beep).
  4. **Haiku screen, then Opus (owner, 20 Dec, Worker code 100; var AI_SCREEN="0" = old way):** ONE Haiku 5.5 call
     (`screenOne`, `SCREEN_SYSTEM` = owner's definition + tag list + the owner's Important/Notable marks, `screenWithMarks`)
     answers {screen: major|notable|unsure|routine, tags}. "routine" = stored as normal with Haiku's tags, `ai.sc = 1`, NO
     Opus call (~half of all headlines); anything else goes to **Opus 5.5** (effort low, instructions = owner's definition +
     the live feed's own algorithm: base + lessons, see "THE LIVE FEED'S ALGORITHM"; cached 1 hour): Important (red) / Notable (bronze) / normal, with the
     screen's tags. Unreadable/capped screen = the old way (Opus + separate Haiku tag call). Haiku's LAST JSON counts (it
     sometimes corrects itself). Test before publishing: 694 Opus-rated headlines, 25/25 Important + 177/179 Notable passed
     on, 49% fewer Opus calls (~$17/month), Haiku ~0.5 s; report /mnt/project-files/important-ai/haiku-screen-test.md,
     workflow "Important AI check" models = screen-test. Owner's flags still win and still teach Opus.
     **Kept off the feed (owner, 24 Dec, Worker code 197):** the same screen may answer `off` (sport / entertainment with no
     business angle) or `politics` (party politics that can't move a market; policy, taxes, trade, unrest, elections that matter stay):
     `OFF_RULES` in rate.js. Haiku is then asked a SECOND time; hidden only if both say so, else shown as normal. Hidden = stored
     with `ai.off` in the hub's DB + Archive (Radar still reads them), never in `items`, not pushed, no notification. An answer after
     the 30 s hold is ignored: a shown headline is never taken away. Console → Content & AI → "Kept off the feed" = last 3 days
     (`offList`). Trial on 5,870 headlines: ~64 a day hidden, 0 of 412 Important/Notable, same Haiku speed; after any change to
     `OFF_RULES` run workflow "Important AI check", models = off-test (~$0.80). No reader-facing Sports / Politics tags.
  (4b, code 205: at the same moment as 4, our own line in place of the publisher's description, checked twice: see "Our own words".)
  5. **Summaries:** red → **Sonnet 5.5**, 3-5 sentences ~60-100 words; bronze → **Haiku 5.5**, 2-3 sentences.
  6. **THE LIVE FEED'S ALGORITHM (owner, 27 Dec; Worker code 207, SIDE 48; worker/feedalgo.js; replaces the definition in the code + the guide the AI rewrote by itself + raw marks):** base ("a recommendation of the highest order, not a
     strict rule, not complete") + numbered lessons, both ONLY in D1 table `algo` (repo is public: never commit or print them). A mark changes its own headline at once and is otherwise only collected. Mondays after midnight IST (first: 4 Jan 2027) Opus turns the
     new marks into proposed changes, tries them on the marks + 40 ordinary headlines, and they WAIT in Console → Content & AI → Feed algorithm: tick, edit, approve or use none. NOTHING goes in without the owner's yes. Every version stays, "Use again" goes back.
     Numbers are never used twice. The first look (Haiku) gets as examples only marks that went through a weekly file. No row in `algo` = the old way (`SYSTEM_OWNER`, `withExamples`). D1 down = the Rater's own copy. Which one runs: /reads/status → `feedAlgo`; Rater /status `algo`.
     Texts travel locked: tools/algo/send.mjs. `algo` is meant for every algorithm. After a change to `WRITER`: workflow "Important AI check", models = week-test (~$0.05). ~$1.50 a month. Notes below about the weekly guide, "Rewrite now" and 150 marks in the instructions are history.
  Daily caps (Rater storage): ratings 2,500, repeat checks 3,000 (1,500 until 28 Dec: a busy Monday used ~1,250), screen + tags 3,000 (shared), red summaries 80, bronze summaries 400.
  Estimated monthly cost at ~800 headlines/day (from tests, not a bill; BEFORE the code-100 screen, which halves Opus calls, ~$17 less): Opus rating ~$30-35 (less after repeats skip it),
  guide in every rating ~$6, tags ~$4, red summaries ~$2.6, bronze summaries ~$1, repeat checks ~$1, guide rewrites ~$1.
  Parts add up to ~$45-50; the figure given to the owner is **~$60-80/month all in** (headroom for busy news days and
  test runs). Check real spend in /admin (`GET /ai/status`: today's use per job) and on the Anthropic bill.
  Model per job: AI_MODEL (rating), TAG_MODEL, SUMMARY_MODEL, SHORT_MODEL, GROUP_MODEL (Cloudflare vars override the code).
- **Important = Claude Opus (18 Dec, owner; Worker code 37; replaces the keyword rules, which were deleted
  with test/check-important.mjs).** Owner's definition (worker/rate.js `SYSTEM_OWNER`): news big enough to give
  investors an opportunity or a heads-up on a coming risk, India or world (geopolitics, policy/regulation/tax, big
  company events and frauds, commodity shocks, disasters, big crashes), "headlines that attract attention".
  Flow (codes 37-51 stored + pushed a headline PLAIN first; since code 52 it is held until final, see THE AI FLOW above): → `Rater` Durable Object (binding
  RATER, migration v5, apac) → Opus 5.5 (effort low, ~0.6 s median) → hub `applyAi` sets `ai` = {l, w, by?},
  re-saves (new rev → D1), bump(), re-pushes. Only headlines seen arriving are rated (`seen` not null). Opus down
  or no key = headlines stay plain. Cap `AI_DAILY_MAX` (default 2,500/day ≈ $4) in Rater storage; `GET /ai/status`
  (master key). Direct fetch client `apiClient` (the official SDK made the bundle 94 KB → 1.66 MB, slower hub
  restarts). Secret: Cloudflare ANTHROPIC_API_KEY (+ GitHub secret for the test workflow "Important AI check":
  inputs models / compare=N / "live-only"). Readers: level "major" is shown as **Important** (red; owner dislikes
  the word "major"), "notable" = **Notable** (BRONZE since 18 Dec 21:25 (owner picked from a palette; yellow bland, orange disliked, not blue = unread tints); `--amber`/`--amberText`/`--soft`), top switch `#imp` **All · Important N · Notable N** (buttons in that
  order; N = all of them on the feed = 3 days (owner, 24 Dec; was today's), `#nHot`/`#nSoft`; the selected button looks like selected All, only dot + count coloured; Notable
  shows bronze + red, Important red only); setting `impOnly` now "0"/"1"/"2". Counts ("N important", away card, pill, tab
  title) and the alert beep = red only; the beep sounds when a headline turns red within 10 min of arriving
  (`rated()`). **Teaching:** devices with localStorage adminKey (NOT synced: only where /admin was unlocked) get TWO flags per
  headline (owner, 18 Dec; `flagsHtml`, `teach`): red = Important, yellow = Notable, in their own column left of share + bookmark (owner, 24 Dec; `.acts.two`, no borders; ≤720 px one column share / flags / bookmark, the headline needs the width; readers unchanged); tapping a lit flag = plain (normal) → POST /ai/teach (master key) → D1 `ai_teach` + hub `/ai` (owner mark, `by:
  "owner"`, wins over Opus forever) → newest 150 marks are added to Opus's instructions (`withExamples`, refreshed
  every 10 min / on teach). Test: test/check-rate.mjs.
  **Summaries + importance guide (owner, 18 Dec, Worker code 39):** a red headline seen in the last 30 min (or one the
  owner flags Important within a day) → hub `summarySoon` → Rater `/summary` → `fetchArticle` (8 s, articleBody JSON-LD or
  <p> text, <500 chars = paywall/blocked → the feed's own description (≥100 chars) instead, never the headline alone: Opus
  doesn't know today's news; Business Standard blocks) → Opus 3-5 sentences, 60-100 words, facts beyond the headline +
  background + what it means (`SUMMARY_SYSTEM`; owner rejected 2-3 lead-like lines and then 35 words) → `ai.s` + `ai.sv`
  (`SUMMARY_V` = 3; raise it to redo: hub start re-asks for red ones of the last day with an older sv, newest 30) →
  page shows "✦ AI summary" pill + text, only for sv ≥ 2, ALWAYS whole (no line clamp: v1 was cut at 5 lines on phones),
  cut only at a sentence end (`wholeSentences`, 750 chars). Cap `AI_SUMMARY_MAX` (80/day). **Importance guide**
  (owner: model-written, self-updating, so a new model inherits the knowledge): D1 `ai_guide` (every version kept), added
  to the rating instructions after SYSTEM_OWNER and before the owner's marks (`withExamples(rows, guide)`); rewritten by
  the model (`rewriteGuide`, GUIDE_WRITER) when due: none yet / 7+ days (owner: weekly only, no early rewrite after flags; rating instructions cached 1 h, code 48, owner: lower cost); red summaries written by SONNET 5.5 since code 49 (owner: cost; same prompt, test /mnt/project-files/important-ai/red-summaries-sonnet-vs-opus.md); checked hourly at :30 by the
  cron; /admin → "AI guide" tab shows versions + "Rewrite now" (GET/POST /ai/guide, master key). Switching models = change
  AI_MODEL; definition (repo) + guide + marks (D1) carry over. One-off backfills of 18-19 Dec (opus-1000.js test ratings,
  morning summary re-ask, 36-h repeat check) did their job and were removed in code 68. Real check: workflow "Important AI check", models =
  summary-check / tags-proposal. Model comparison 18 Dec (1,000 headlines): Opus 170 red,
  Sonnet 207, Haiku 342; report /mnt/project-files/important-ai/three-models-1000.md (project files).
- **Label = "Highlights" (owner, 22 Dec: "No AI tag, only Highlights"; replaces "✦ AI summary" on every page):** live feed,
  Notebook, Paper, PIB, share pictures (share.js default box label), Console. No ✦, no "AI" beside it; notes in this file that
  say "AI summary" pill/label mean this one. That AI writes them is still said in the ⓘ guide and the live feed's tooltip: keep
  that. Insights "Key points", Signals "AI note" and the daily briefs keep their own labels.
- **Our own words (27 Dec, owner, after his lawyer's first view: no exact wording of articles, summaries are fine; Worker code 204, SIDE 40):** `OWN_WORDS` (worker/ownwords.js) stands in the
  instructions of Highlights (red + bronze), Insights' Key points and, shorter, its one-line note. NEW AI TEXT FROM A PUBLISHER'S ARTICLE = add it there too. Never ask the model to "compare before you answer": Haiku then writes its
  self-check into the text. `sharedRun` measures the longest row of ordinary words shared with the source; test = workflow "Important AI check", models = own-words (~$0.25; compare = A, B or C for one part). Measured: single Key points sharing 8+
  words 19% → 3%; Highlights were already close to none (lists of facts remain). Older texts were not rewritten. It is an instruction, not a guarantee. NEVER more than ~8 AI questions at once in a test: the live site shares the key's limit.
  **The line under a headline = ours too (owner, 27 Dec: "yes build this publish"; Worker code 205, SIDE 41; worker/ownline.js):** `parseFeed` still reads the publisher's description, but it only waits in the hub's memory (`raw`): never stored, sent, shown or archived.
  From it Haiku writes ONE sentence (`WRITE`), then our code looks for a row of copied words or a number that isn't there, then a SECOND Haiku compares it with the original (`CHECK`); refused = one more try with the reason, refused twice or nothing to add = the headline alone (`nl: 1`, never asked again).
  Asked in the same moment as the rating (`askLine`, `releaseWithLine`), so it adds ≤6 s (`LINE_WAIT`; later = added live). `summary` of a headline = this line. Important / Notable show it only until their Highlights come; Highlights are still written from `raw` when the article can't be opened.
  Repeats get no line. PIB's description is our own text already. Limit 4,000 a day (`LINE_MAX`, var AI_LINE_MAX; row in Limits), ~$0.00035 a headline, two jobs in AI costs (line, linecheck). Headlines from before 27 Dec keep the publisher's text (hub 90 days, Archive a year). How lines went since the last
  restart: Rater /status `lines`, on /stats. After a change to WRITE or CHECK run the workflow "Important AI check", models = line-check (~$0.10). Test: check-ownline.mjs.
- **Why Highlights were missing (27 Dec, owner; Worker code 206):** the article link is ALWAYS opened first, a web search only when that gives no summary. Fixed: ET's sector sites (ETEnergyWorld, ETGovernment, ETInfra, ETTelecom…) gave 0
  characters (no paragraphs: the story is taken from the page's own data, `pageData`); one sentence like "The article gives no market impact" / "the report says" threw away the whole summary (now only that sentence, `SOURCE_TALK`); a paywalled
  article with too little text (AI: SKIP) now goes on to the search. A headline without Highlights: workflow "Important AI check", models = why-no-summary, says which step stopped it. Insights' reader (`bodyOf`, mustread.js) had the same gap for ET's sector sites (124 pieces scored on the title alone): fixed the same day (SIDE 43). `pageData` is never used on a page that says it is for subscribers.
- **Same-story grouping by Haiku (18 Dec, owner; Worker code 50).** worker/group.js: a new headline (seen arriving) gets
  ≤15 candidates = earlier headlines (24 h, other sites) sharing ≥2 uncommon words (`groupIndex`/`groupCandidates`; none =
  no AI call, ~half of all headlines); round-ups (`ROUNDUP`: Top10@10, Buzzing stocks, "11:11 |"…) never group; price-move
  headlines (`MOVE`: "X shares jump…", "Sensex ends higher…") only group with other price-move ones. Hub `groupSoon` → Rater
  `/group` → Haiku 5.5 (`GROUP_SYSTEM`, answer = number or 0, cap `AI_GROUP_MAX` 3000/day) → hub `applyGroup` stores `g` = id
  of the story's first headline (never a loop), re-saves, pushes. Page `regroup()` folds a headline with `g` under that
  story (else the old word rule); button "+N sources · sites". **Owner's choice: no time window** — a copy arriving hours
  later folds under the headline already read ("once I'm done with a headline, same headlines don't show up"). **Repeat check runs BEFORE the Opus rating (owner, code 51,
  `groupThenRate`):** no candidates = rated at once; candidates = Haiku first, a repeat is never rated/summarised (no beep,
  ~1/6 fewer Opus calls), the rest are rated after (~0.5 s later). Test:
  check-group.mjs; real run: workflow "Important AI check", models = group-test (1,000 headlines: 107 groups, ~$1/month).
- **Topic tags by Opus (18 Dec, owner; Worker code 44).** Owner REJECTED Opus's merged 48-tag proposal ("I liked the
  current tags ... you made it worse"): all 70 tags kept with their names + 38 specific new ones (STEEL, CEMENT, SOLAR,
  RENEWABLES, EV, SEMICONDUCTORS, DATA CENTRES, PSU, PSU BANKS, RAILWAYS, JAPAN, MIDDLE EAST, GST, MONSOON, FRAUD,
  STAKE SALE, LAYOFFS…) = 108 in worker/tags.js `TAGS` (SAME LIST as `TAG_LIST` in docs/index.html; check-tags.mjs
  compares them) + any commodity as "COMMODITY - NAME" (`OPEN_COMMODITY`, listed under Commodities in the picker).
  Owner's rules: **tag maximizing** (up to 4), **specific beats broad** ("uranium or gold is more helpful than metals":
  tags are for skimming), most specific first (page shows Opus's order). Opus picks them in the SAME rating call
  (`withExamples` starts from `SYSTEM_TAGGED`) → `ai.t` (hub `applyAi` keeps it; owner marks keep the tags). Page:
  keyword chips (`TOPICS`, unchanged) show at once, `setTags` swaps in `ai.t` (even [] = none); headlines rated before
  code 44 keep keyword chips. TOPICS still decide Commodity/Forex sections. Test: workflow "Important AI check",
  models = tags-test (1,000 newest: untagged 394→178, 0.87→1.77 tags each).
  **Tags by Haiku since Worker code 46 (owner chose Haiku, 18 Dec: ~$4/month vs ~$55 with the tag list in every Opus call):**
  the Opus rating prompt is SYSTEM_OWNER again (no tag list); once a rating passes the daily cap, `/rate` starts a
  second call (`tagOne`, TAG_MODEL claude-haiku-5-5, prompt `TAG_SYSTEM` in tags.js, cap TAG_MAX 3,000/day) and
  puts its tags in `ai.t`. Cloudflare var TAG_MODEL="same" = tags back inside the Opus call. Test: 1,000 headlines,
  Haiku 984 tagged, 82% of Opus's tags found (workflow models = tags-haiku / tags-sonnet).
  **US FED (26 Dec, owner; Worker code 203):** the AI sometimes gave it to US FDA / Trump / Congress stories. `fixTags` (tags.js, used in the hub's `applyAi`) takes it off when the headline has no word about the Fed,
  rates, the dollar or US data. Another wording of the tag list was tried with real Haiku and showed no gain (the mistake is rare), so it wasn't changed. The page's word rules only show on folded copies now.
- "Latest" is not a section: it was only two sites' feeds. "All" is newest
  first across all sources.
- **Review fixes (17 Dec):** "Powell" = US FED only with Fed context; "healthcare"
  in a job title isn't PHARMA; wire summaries that only repeat the headline
  behind an agency code are hidden (`repeatsHeadline`); a narrow **company-deal
  merge rule** in `regroup` (both headlines have a company-deal word, not plain
  "deal": "trade deal" stories merged wrongly in testing; ≥4 shared distinctive
  words; overlap ≥0.25). The **Merge check** workflow lists every deal merge on
  the live archive: on 1,565 headlines it made exactly one (the right one).
  Re-run it when the archive holds a few weeks of data. Off-topic hiding by
  link path (/make-it/, /sports/, /photos/) was proposed and left out (owner).
- **Feeds are processed as they arrive, 8 s limit each (18 Dec, review 2.1,
  Worker code 18):** before, `refresh()` waited for every due feed
  (Promise.allSettled) and downloads had no time limit, so one hung site froze
  ALL news (local test: 0 stories in 75 s) and a slow one delayed the rest
  (RBI 4 s → median 4.1 s; after: 2.1 s). Now `download()` has
  `AbortSignal.timeout(FEED_TIMEOUT)` (8 s; a timeout = failed, retried at normal
  pace) and each feed's news is stored and pushed as soon as it arrives
  (bundled over 50 ms by `flush()`); `seen` = that feed's arrival time.
  Live measurement before the fix (1:37–2:00 am IST, 287 rounds): no round over
  1 s, max 0.43 s; slowest FT India/SEBI/RBI ~0.3–0.6 s avg. `GET /stats` shows
  per-feed timing (in memory, since the hub last started). Re-check during
  market hours.
- **Why a feed fails (29 Dec, owner, after Business Standard went silent; Worker code 208):** /health and Console → Limits say it: "refused, HTTP 403", "too slow", "error, HTTP 500"
  (`failWhy`). A site that refuses us (401, 403, 429, 451) is asked less often: after the third refusal in a row every 1, 2, then 5 min (`refusedWait`); one good answer = normal pace. Never disguise the reader. Test: check-refused.mjs.
  **How often feeds are read (owner, same day, so that no other site blocks us; Worker code 211; `feedPace` in worker.js):** `fast` feeds every 30 s, all others once a minute; 1 AM to 6 AM IST every 3 and 5 min (he first said 10 PM to 7 AM;
  10 PM to 1 AM and 6 to 7 AM still bring news). Was 5 / 20 s, with a slower pace for unchanged feeds: that is gone. All feeds together: ~87 requests a minute instead of ~303 at most. NEVER read a site faster again without asking the owner. A new feed needs nothing: not `fast` = once a minute.
  The hub must keep waking every 5 s while anyone is connected (`AWAKE_EVERY`), read or not: after ~10 idle seconds Cloudflare puts it to sleep, it forgets everything in memory and asked all 76 at every waking (code 210, live for ~10 min). Turns and failures are also in its database (`savePace`).
  **Business Standard (owner, 1 Jan; Worker code 213): only its web pages (home, markets, economy, companies, finance, industry), each once an hour, one after the other (`bsPage`, `pageStories` in lists.js; exact times and descriptions are in the pages' own data).** It refuses our server (403)
  since 29 Dec, first the feeds, since 1 Jan 10:57 AM IST the website too (Insights' reads as well). Their man said on a call with the owner that we may read the website; their technical team has to let `MKTFlashCheck/1.0` in.
  **Switched off since 2 Jan (owner; Worker code 214, SIDE 53):** after three refusals in a row its pages are asked once a week (`weekly` in lists.js, `switchedOff`), Insights' BS addresses too, without an AI search for them (`resting`, mustread.js). Not a problem for /health
  any more: it stands there under `switchedOff` with the next try, and in Limits. The first good answer brings the hourly reads back by itself. NEVER faster without asking the owner. Its RSS feeds and story list are switched off
  (addresses in the note in worker.js): 77 addresses are read while texts for readers still say 76. GitHub's machines as a detour: no (GitHub's terms: not as part of a serverless application).
- **A headline keeps the EARLIEST time seen (17 Dec, Worker code 14):** sites
  (CNBC US especially) re-stamp a story with a later time when they update it;
  the hub used to follow that and old stories jumped back to the top. Now a
  later time is ignored (an earlier one = correction, still applied), and on
  load any stored time later than `seen` is pulled back to `seen`.
  **A NEW headline dated in the future (>1 min ahead; NDTV Profit, 20 Dec, ~3 h) gets the time we read it**
  (`futureFixed: true`, Worker code 115, owner said yes); a later earlier-time correction still applies.
- **Date-only headlines (SEBI) stuck at the bottom (18 Dec, owner's screenshot):** SEBI gives a
  day but no time, so its items sit at midnight IST with "—", and every catch-up (`since`, WS
  connect) re-sends the last 2 days of them (`DATE_ONLY_DAYS`). Yesterday's ones, older than
  the whole feed, were added below everything and never left. Now `ingest` skips a date-only
  item from a past IST day that is older than every timed headline on the feed
  (`outsideFeed`); today's are always kept; ones inside the feed's span stay in place.
  **And (owner chose, same day, Worker code 23):** the hub gives a date-only item the time it
  was first seen (`timeFromSeen`: `published = seen`, `dateOnly` removed, `seenTime: true`) when
  seen on its date or the day after; so new SEBI items land on top with a real time (tooltip
  says it's when MKT Flash saw it; no ⚡ figure). A re-sent copy never moves it back to
  midnight. Stored midnight ones are converted on hub start and re-saved (new rev → D1).
  Items never seen arriving (`seen` null) stay date-only ("—"). This is the one exception to
  "never stamp arrival time": SEBI gives no time at all. Tests: check-dateonly(-hub).mjs.
- **SEBI appeal filings bundled (18 Dec, owner's screenshot: 11 "Appeal No. … filed by …" at one second):**
  page-only (`bundleRuns`, `bundleHtml`, `isAppeal`): back-to-back SEBI "Appeal No. … filed by" headlines
  (not important) on the shown list become ONE row "11 SEBI appeals filed · Filed by A, B, C and 8 more"
  (`.item.bundle`, data-id "bundle:<first id>"); tap anywhere on it = the appeals show underneath
  (`.inbundle`, normal rows: share/bookmark work), tap again = closed, the row stays in place. Never joins
  across a day, the "you left here" or "new while you were reading" line; order unchanged. Grouping runs on
  the filtered list, so a search for one name shows that appeal alone. Closed bundle: "N new" + unread tint;
  on screen 1.2 s = all its appeals read; a jump (tray/away card) to one opens the bundle (`goTo`).
  Archive page unchanged. Test: test/check-bundle.mjs (Playwright, local, not in CI).
- Headlines without a readable date are **skipped**, never stamped "now"
  (Livemint once served an undated feed; old stories showed as new).
- **Offline copy on the device (18 Dec, review 2.6, owner chose option A):** the
  page saves the newest 400 headlines (raw fields only) in localStorage
  "deviceFeed" every minute and on leaving (`saveDeviceCopy`). Used only when
  both the hub and the Worker's /saved copy are unreachable (`history()` and
  `checkHistory()` fall back to `deviceCopy()`), with the usual "Showing saved
  headlines from …" label. Tested offline at 360/1280.
- **1 full day + 2 more days of Important/Notable, loaded fast (24 Dec, owner's pick after measuring 300 / 800 / 1 / 2 days; Worker code
  195):** so someone back at night can tap Notable and read all the worthy ones. Three speed parts: (1) **two steps**: opening answer =
  newest `FULL_LIST` 300 + every Important/Notable since midnight IST 2 days ago (`HOT_DAYS` 3) with their copies (`Hub.opening`), then
  `?rest=<allFrom>` = what was left out of the last 24 h (`restOfDay`, edge-cached 2 s). `allFrom` = newest headline left out: the page's
  list is complete only AFTER it; in All a line "Only Important and Notable below · every headline is in the Archive" (`sparseHtml`) marks
  it, counts for a longer absence get a "+" (`missed`). The away card waits for step 2 (≤4 s; later = `settleOpening`). (2) **Only rows
  near the screen are drawn** (`DRAW_ROWS` 60, `takeRows`/`drawMore`, `.feedmore` marker watched 2,000 px ahead): NEVER look for a
  headline's element with querySelector alone: use `itemEl(id)` / `drawTo(id)`, which draw down to it first (jumps, notifications, return
  copy). ? guide open = no drawing above it until it has left the screen (`guideHeld`), and while it's read it is what stays in place (`readingPos` = "#guide", `holdGuide`; 2 Jan, owner: a little up and down in it threw him into the headlines; test check-guide-stay.mjs). Tests that count rows: dispatch "beforeprint" = draw all. (3) `regroup` compares
  only headlines sharing words (`byWord`; same result as before on 3,680 real headlines, ~8x faster). Slower phone (simulated): headlines
  on screen ~1.0 s, redraw ~0.15 s, "Where I left off" 9 h down ~0.7 s. Tests: check-opening.mjs (CI), check-fullday.mjs (Playwright, local, real Hub).
- **Long-open tabs are trimmed (18 Dec, TODO 2.9; rule changed 24 Dec):** `trimOld()` (every minute + on leaving) cuts back to what a
  fresh opening shows: the last 24 h (at least `KEEP_MAX` 300) + Important/Notable of 3 days, once ≥`TRIM_STEP` 100 can go, only at the
  top (scrollY < 200; hidden while scrolled down = only past `DEEP_MAX`). `pickTrim()` never drops protected ones (unread, `justIn`,
  `pending`, the open away card's range) and keeps a story with all its copies. Trimmed IDs go in `trimmedIds` (`ingest` ignores them: no
  re-adding as "new"); the feed ends with what the page holds (24 h of everything + 3 days of Important / Notable) and the Archive link (`olderHtml`; owner, 24 Dec). Tests: check-trim.mjs (rule),
  check-trim-page.mjs (Playwright, local, made-up headlines; not in CI).
- **Guide button = ? in a circle, LAST icon at the top, after the bell, on every device (owner, 24 Dec, picked draft A, project files help-icon/sheet.png):** same `#guideBtn`, now an `.icon` in `.tools` with its own `.upd` dot; the cloud sits next to Refresh. Older notes that say ⓘ or "right of Refresh" mean this button.
- **What's new isn't the first thing a new reader sees (owner, 26 Dec; GUIDE_NEW 2027-01-02a = the pin, was 2026-12-26a):** the box (`#gNews`) stands AFTER the cards, with a small link "What's new ↓" (`#gNewsLink`) in the guide's intro; `placeNews` puts it on
  top only for a reader who opened the guide before and hasn't seen the newest lines (the blue dot brought them). On a new reader's first 3 visits the ? has no dot. Test: check-guide.mjs.
- **"How MKT Flash works" guide + ⓘ button (18 Dec, owner; was a book icon, owner: books mean notes):** `#guide` section after the
  feed (before the footer) explains every button/label for new readers and has a **"What's new"**
  list for existing ones (owner: the button stays for good, to announce new features). The ⓘ button
  `#guideBtn` sits right of Refresh with its own thin `.vsep`, on phones too (owner). To make room on
  phones the short market status was shortened (owner, 18 Dec): "Opens in 1h 45m", "Pre-open · till 9:15",
  "Open · 6h 0m left", "Closing · till 4 PM", "Opens Mon 9:15", "Holiday · opens Mon". Measured with
  Live + "99" at 360/412: all fit; at 320 only "Connecting…" + holiday clips ~1 px for a moment. Tap = instant
  jump to the guide. **What's new (owner, 18 Dec): ASK THE OWNER before adding any line.** (19 Dec, owner said yes: GUIDE_NEW 2026-12-19a = phone notifications, Policy, PIB, more sources, tidier look; guide cards updated for bell/Policy/PIB/date bar/per-page theme.) No dates;
  only the latest update's bullets show (`ul.gnow`); the history icon (`#gHistBtn`) opens
  "Earlier updates" (`#gHist`) just below. New update: move the current `gnow` lines to the top of
  `#gHist` as a new `<ul>`, write the new lines, update the matching card, raise `GUIDE_NEW` (any
  later date string); history shows only the 10 newest updates (owner; CSS hides older `<ul>`s, delete them when tidying); **Never write a literal `<ul …>` tag inside the HTML comment above the box** (20 Dec a comment swallowed the box's opening: the newest lines were hidden and the history button threw; repaired 21 Dec, v23); readers whose `guideSeen` is older get a blue dot on the ⓘ until they tap it.
- **Notebook (18 Dec, owner; step 1 = empty shell):** round book button `#notebookBtn` (`.nbbtn`) right of
  Archive opens docs/notebook.html at plain `/notebook` (same open rule as Archive: `openPage()`; new tab on
  laptops, same view on phones/app). Header copied from archive.html: change together. Plan with the owner:
  device-only saves first, then optional sync via a long random sync code in D1, no login. Ideas offered:
  saved headlines + own note (suggested first), watchlist words, folders, saved searches, export.
  Don't build them before the owner confirms. (Book = Notebook; the guide button is ⓘ.)
  **Saved headlines (18 Dec, owner):** the Copy button on each headline was removed (owner: Share does
  that; with no share sheet, Share now copies headline + link) and a bookmark (`data-act="save"`,
  `nbToggle`, filled = saved) took its place. List = localStorage "notebook" (newest saved first; id,
  title, link, summary, site, published, dateOnly, tags, savedAt), device only. notebook.html lists it,
  remove with Undo; both pages follow each other via the "storage" event (no redraw on the live page).
  The red "Under Development" pill was removed 18 Dec (owner); its `.dev` CSS is still in notebook.html.
  **Notes, labels, search (18 Dec evening, owner picked from a list; page-only + sync.js):** "Add note" under a saved
  headline (`note`, `noteAt`, ≤1000 chars); "New note" button in the hero = a note of its own, same list:
  `{id:"note:<18 hex>", kind:"note", text ≤5000, savedAt, noteAt, labels?}` (index.html only uses ids, so these never
  touch the live page). Labels = `labels: [≤6 words ≤24 chars]` on any item (picker under the item; same word in other
  capitals = one label). Search box + chips (All / Notes / #labels / sources) above the list; `editing` defers redraws
  while an editor is open. sync.js now also sends EDITED bookmarks (scan compares the whole item, apply replaces it);
  join keeps the copy with a note when both devices have the same headline. Test: /tmp-style local Playwright with
  routes to worker/sync.js on node:sqlite (102 checks incl. two-device note/label sync); not in the repo.
  **Important/Notable + AI summary on saved headlines (owner, 21 Dec: "already generated, 0 cost"; page-only):** bookmarks keep
  `ai` {l, s, sv} (`nbAi`); index.html `nbFreshen()` (from renderFeed, 1.5 s debounce) updates saved copies from headlines on the
  page when the rating/summary arrives later (never removes a mark; synced). Notebook: red "Important" / bronze "Notable" dot-word
  in the meta row + "✦ AI summary ▾" button that opens the summary in place of the site's (`sumOpen`, whole, never clamped).
  **Notes first + bookmark on saved policies (owner, 22 Dec):** tab order Notes | Headlines | Paper | PIB | Policy | Insights; the last
  tab used still reopens ("nbTab"), never picked = Notes (Headlines if only headlines are saved). A saved policy's card has the filled
  bookmark (`.cbtn.bm`, "Remove from Notebook") where own notes have the bin; removing it, there or on /policy, removes every copy with
  the same `src` (saved on two devices = two ids after a sync). Test: test/check-notebook-tabs.mjs (Playwright, local).
  **Six tabs (owner, 21 Dec: + Paper):** Headlines | Notes | Paper | PIB | Policy | Insights (`tabOf`; Paper = id "paper:…" saved
  from /paper, notebook#paper; its "ET"/"Mint" site names count as Economic Times / Livemint via `siteOf`; phone tabs are
  tighter so all six fit at 320/360). Before that, five tabs (owner, 20 Dec): Policy = notes with src "policy:…"
  (still note cards: edit/pin/colour), Insights = id "read:…"; links notebook#pib / #policy / #insights open that tab;
  the tab's own label (Policy / Insights) isn't offered as a chip there; phones: one full-width row, count only on the open tab.
  **Export (owner, 26 Dec; docs/nbexport.js, page only):** "Export" beside the search box: "Shown now" (while a search / filter is on) / "This tab" / "Whole Notebook" → Spreadsheet (CSV: BOM, IST times, a ' before
  anything that looks like a formula) or Copy as text. Made on the device, nothing is sent. New field on a saved item = a column in `COLS`. Test: check-notebook-export.mjs.
  **Two tabs (owner, same evening: "no need for All"):** "Saved headlines" | "Notes" (`tab`, localStorage "nbTab");
  each tab has its own list, search and chips (labels, + sources on Headlines; tap a chip again = off; no All/Notes
  chips); "New note" shows only on the Notes tab. **Text size follows the feed's Aa setting** (localStorage "view",
  default compact; same sizes as index.html's :root[data-view=…]; Headlines only hides summaries, notes stay full).
  **Creative pass (owner, 18 Dec: "show some creativity"):** a headline's note = sticky note (`.nt`: warm amber paper,
  "✎ MY NOTE" + time header). Notes tab = cards (`.card`, `#list.grid`: auto-fill 230 px columns, one column on phones),
  first line = bold title (`.ttl`), body clamped to 9 lines; colour per note (`it.color` yellow/green/blue/pink/purple/
  orange, dots in the editor, `COLORS`); pin (`it.pinned`, "Pinned"/"Others" headings); card footer = time + pin/label/
  delete. Labels have a stable colour dot (`lhue`, FNV hash over 8 hues). "Take a note…" bar (≥601 px) and red round +
  button (`.fab`, ≤600 px; toast lifts above it) on the Notes tab; empty Notes tab = three tilted cards + "Write your first
  note". `#list[hidden]` needs !important (grid display beat [hidden]).
  **Personal sync (18 Dec, owner chose "sync everything personal", Worker code 24):** docs/sync.js (both pages)
  + worker/sync.js (`/sync`, table `sync` in the archive's D1, LIMIT_SYNC 120/min, never the hub). Code =
  16 Crockford base-32 chars (80 bits, `XXXX-XXXX-XXXX-XXXX`); the server only sees SHA-256("mktflash-sync:"+code).
  Fields: `set:theme|view|impOnly|alerts|guideSeen`, `nb:<id>` (null = removed), `read` = {lastSeen, seenFrom,
  ids as "#fnv" tags; index.html `wasSeen()` accepts both}. Newest t wins per field (read: t = lastSeen);
  server stamps `s`, devices ask "since s". Local changes found by a 1.5 s scan → pushed within ~2 s; other
  devices pull every 30 s while visible + on returning to the tab + on pagehide push (keepalive). Join =
  remote settings/read win, bookmarks union. Notebook page: cloud button (off / saving / synced ✓ / offline),
  box with Turn on / I have a code / code + Copy / Save as file / Share / QR (docs/qr.js, vendored
  qrcode-generator 1.4.4, loaded on demand; link …/notebook#sync=CODE). Main page: green check on the book
  button; bookmarks + theme apply live, other settings on next open. Test: test/check-sync.mjs (server rules);
  two-browser test was local (node server running worker/sync.js on node:sqlite).
  **Instant sync (18 Dec, owner: "instantaneous, without slowing or more cost", Worker code 25):** one
  `SyncRoom` Durable Object per code (binding SYNCROOM, migration v3, worker/sync.js; hub untouched).
  Open, visible pages with sync on keep a hibernating WebSocket (`/sync/ws?k=&d=<device>`; closed when hidden,
  reopened on return, back-off on failure; "ping" every 60 s is auto-answered without waking the room).
  A POST that wrote something → the Worker tells the room (`/notify?from=<device>`) → other devices get
  {"type":"changed"} and pull at once. Pulls: every 5 min with the live connection, 30 s without.
  Pages call `MKTSync.now()` right after a bookmark/theme change. Local two-browser test (ws stand-in):
  phone bookmark → laptop Notebook ~70 ms; without the live connection the 30 s fallback took ~31 s.
  Cost estimate given to the owner: ~$0.15/month at 1k synced users, ~$2–3 at 10k (polling would be ~$6/$80).
  **Synced reading place (18 Dec, owner: laptop open all day showed 1 late, phone then 12 late + 22 new;
  owner's design "ask when needed, like ping pong", Worker code 30):** nothing is relayed on a timer. A page
  that opens, or returns from the background, calls `MKTSync.askPlace(1500)` (`syncReadFirst`, before the away
  card / "Arrived late"): it sends "ask" on its room socket; the SyncRoom passes {"type":"ask"} to the code's
  OTHER open sockets (≤1 ask / 3 s / socket; anything else still closes 1008); an open main page IN VIEW answers
  by storing lastSeen = now + seenIds (`e.ask` listener) and syncing → "changed" → the asker pulls. Devices not
  open already saved their place on leaving; newest place wins. On return, held headlines the other device had
  join quietly and "away" starts at the newer place (`loadPrev`). `MKTSync.now()` returns a promise.
  **Sturdier (19 Dec, owner: PC showed "88 new since 05:00" after reading on the phone):** a place that arrives
  after the card is up (slow answer; ≤5 min, `placeArrived` on `changed.read`) moves "you left here" there and
  clears tints of what was seen elsewhere (card hides if nothing's left); leaving while a sync round runs sends
  the place at once as a keepalive POST (`leave()` in sync.js; phones freeze the retry timer). Closing the away
  card now also clears tints of late arrivals stamped before you came back (≤ awayBack).
  Local two-browser tests (/tmp stand-in hub + sync server with ask relay): fresh open 25 new → 0; back from
  background, laptop in view: 0 new (old code: 4 new + 2 late); laptop closed before 1 more arrived: exactly 1 new.
  **Keep your sync code (18 Dec, owner: "very important"; page-only):** setting `syncCodeKept` (synced, in
  SETTINGS) = 1 once the code is copied / saved as file / shared / QR shown, or the device joined with it. Until
  then, with sync on: Notebook card `#keepCard` ("Save my code" opens the box; ✕ = `keepLater` +7 days; hidden while
  the box is open), an amber "Save this code now" line in the box, main page bookmark toast "Keep your sync code
  safe →" (notebook#keep opens the box) at most once a day (`keepToastAt`). Owner, 18 Dec: users see ONE code,
  the sync code (chat code invisible; joining chat turns sync on, chat thread); never mention a chat code. Guide card for the Notebook says the code brings back Notebook, settings and chat.
  Without sync (owner, same evening): Notebook `#syncCard` says "turn on sync and save the
  code"; their ✕ now means "again in 30 days" (stored as a time; old "1" values count as expired). Footer note
  `.foot.synckey` above "Not investment advice" explains the code; its Notebook link (`#syncKeyLink`) opens
  notebook#keep (sync on) or #synchint (off) via `openPage()`. `.nudge` style and #synchint unchanged.
  **Sync hints (18 Dec, owner: "not too pushy"; page-only):** while sync is off: (1) first bookmark ever
  (store "syncHinted") toast "Saved to Notebook" + link "Sync to your other devices →" (notebook#synchint);
  (2) small RED CROSS in the green check's place (`.nbbtn.nudge`; owner: blue dots mean updates) whenever
  the Notebook has something and sync is off (`syncMark`, run from `nbMark`); tapping it opens notebook#synchint; (3) Notebook card `#syncCard` (✕ = "syncCardOff", for good);
  (4) opening with #synchint pulses the cloud + bubble for 6 s. Green check replaces all of it while sync is on.
- **Sync cloud + sync panel on every page (18 Dec evening, owner: sync is the login for everything, it shouldn't
  live inside the Notebook):** docs/syncpanel.js (loaded after sync.js on index, notebook, chat) builds a small panel
  (`#syncPanel`, fixed, hangs under the cloud, veil behind; Esc/✕/veil closes): status, code + Copy / Save as file /
  Share / QR, "I have a code", Turn off (two taps, warns about chat). Any `[data-sync-cloud]` element opens it and is
  painted: data-state (off/synced/saving/offline/error/missing) + data-nudge whenever sync is off on that device
  (red cross; owner: every unsynced user sees it). Main page: `#syncBtn` (`.refresh.cloudbtn`) right of ⓘ with its own `.vsep`; the check/cross moved
  there from the book button. Links `#syncpanel` (toasts, footer note) open it in place; #sync=CODE / #keep / #synchint
  work on any page with the panel. Event `mktsyncpanel` {open} / {changed} lets pages repaint (Notebook cards, chat
  membership, bookmarks). Notebook's old inline #syncBox is gone. "Save this code now" = calm card, red heading +
  thin red edge only (owner found amber irritating and a full red box too harsh).
  **Market status label (same day, owner: to make room):** "Markets open" / "Markets closed" / "Pre-open" /
  "Closing session" on every screen; times live in the tooltip (`marketStatus` returns [kind, label, detail]).
  Measured at 320/360/412 with Live + "99": status row fits, cloud inside the screen.
- **Back from Archive/Notebook without reconnecting (18 Dec, owner):** on phones/app those pages replace the
  live page. Leaving (`pagehide`): the live socket is closed politely (`parkLive`; an open one stops bfcache) and
  the whole feed + filters + reading place go in sessionStorage "returnCopy" (`saveReturnCopy`). Back from
  bfcache (`pageshow` persisted): reconnect + HTTP catch-up quietly. Back with a reload: `start()` shows the copy
  at once (`takeReturnCopy`, ≤30 min, never on a reload), badge stays Live, then the usual quiet catch-up +
  away card. "Connecting…" only if nothing answers in 4 s (`resumeQuietly`). "← Live feed"/logo on both pages
  = history.back() when the live page is the previous page in this tab. Fresh opens unchanged (16 Dec rule).
  Test: test/check-return.mjs (local stand-in hub test/return-hub.mjs). Bigger option discussed: Archive and
  Notebook as in-page panels (no page change at all), ~1 day; suggested together with the chat panel.
- **Invite-only chat (18 Dec, owner; plan https://claude.ai/artifact/A9bv6n88BtQ3oHmfgDzqh1). Step 1 = join
  requests + admin page (Worker code 26; steps 1-3 merged to main 18 Dec, owner said yes):** worker/chat.js, tables
  chat_codes / chat_bans / chat_log in the archive's D1 (never the hub). docs/chat.html (/chat): device makes a
  secret chat code (Crockford 16, localStorage "chatCode"; server sees SHA-256("mktflash-chat:"+code)), reader
  types X handle + display name, gets a 6-char public REQUEST NUMBER to DM from that X account to MKT Flash's X
  account (`MKT_X` in chat.html = "mktFlashfeed", owner 18 Dec; never DM the code). Page polls /chat/me every
  15 s while pending. docs/admin.html (/admin, not linked, noindex; REPLACED 19 Dec by the Console, /console): master key = Cloudflare SECRET `ADMIN_KEY`
  (owner adds it; never in repo/chat), kept in that device's localStorage "adminKey" ("Lock" forgets it);
  tabs Requests / Members / Closed / Banned / Log; approve, reject (+reason), rename, revoke, ban/unban (two taps).
  Rules: approving a request revokes that handle's other codes; max 3 waiting per handle; pending expires after
  7 days; banned handle can't request. LIMIT_CHAT 60/min, LIMIT_ADMIN 60/min (wrong keys count). CORS allows
  the Authorization header. Owner's decisions: no word filters (basic checks only: 280 chars, flood guard),
  links only to feed-site articles, name = user's choice + @handle linking to X, one room, 7-day history (30 days since 18 Dec evening, owner; Worker code 36),
  visitors read-only, open all day, complaints by X DM only, chat code rides with sync only once approved,
  chat button after Notebook with a `.ssep` line (step 4), Haiku may approve requests later.
  Test: test/check-chat.mjs (34 checks, node:sqlite). Local two-browser test: node server running chat.js.
  **Steps 2 + 3 = the room (owner: publish steps 1-3 together; Worker code 26):** Durable Object `ChatRoom`
  (binding CHATROOM, migration v4, idFromName("main"), apac; hub untouched). `/chat/ws?k=` → Worker looks up the
  code in D1 (`memberHeaders`; strips any X-Chat-* the browser sent) → room tags sockets m/k:/h: or v (visitor).
  Room SQLite: msgs (30 days, `KEEP_MS`; was 7), reports, mutes, meta (on, pinned). Hello = last 100 + pinned + on + muted; "older"
  pages of 100. Posting: `checkPost` (280 chars, max 1 link, link must be in the archive D1 `items` by
  json_extract(json,'$.link') with an expression index `items_link` (created lazily), t.me/wa.me etc. held);
  flood guard 2 s gap, 8/min; 40 socket messages/min → 1008. 3 distinct member reports → hidden (owner: Delete
  or Keep). Admin room controls at /chat/admin/room (GET overview; POST delete/keep/mute/unmute/on/post(+pin)/unpin).
  Revoke/ban/approve-replacing → Worker reads X-Chat-Kick from adminAnswer → room /kick closes those sockets
  (4003; 4001 after rename = reconnect). Page: bar (Read-only + Request to join / waiting / Chatting as),
  rules, pin, day separators, ⋯ menu (Report, Hide messages from @x = localStorage "chatHidden", Copy),
  composer fixed at the bottom (Enter sends on desktop), "N new messages" pill, ws closed while hidden.
  Tests: test/check-chat-room.mjs (33 checks); local end-to-end with `wrangler dev --local` (D1 seeded with
  one article) + Playwright: 2 members + visitor + admin, all flows, no errors/overflow at 360/412/1280.
  **Step 4 = main-page link-up (Worker code 27; live 18 Dec):** square bubble button with the logo's red bolt (owner's pick; Discuss = square bubble with lines); private names = Worker code 28
  `#chatBtn` (`.nbbtn.chatbtn`) after Notebook with its own `.ssep` line, opens /chat via `openPage()`; phones'
  search placeholder becomes "Search" (≤400 px) to make room. Blue unread dot (`.cdot`): `chatUnread()` asks
  `GET /chat/last` ({id, at} of the newest visible message; the Worker caches it 60 s per location so the room
  wakes at most once a minute there) 6 s after opening, every 5 min, and on returning (≥2 min); compares with
  localStorage "chatSeenId" (chat.html `markSeen()`, newest id shown while visible). No dot for readers who never
  opened the chat (no "chatSeenId"). chat.html stores "chatOk"=1 while /chat/me says approved → main page shows a
  "Discuss" bubble on every headline (members only; `isMember`) → `chat#discuss=<link>` types the link into the box
  (a headline under ~1-2 min old may not be in D1 yet and is held: try again). sync.js sends `set:chatCode` only
  while chatOk=1 (owner's rule (7)). Gentle hint under the bar for approved members without sync (`#syncHint`,
  ✕ = "chatSyncHintOff" for good; owner said yes) + the Chat code card points at Notebook sync.
  `.bar[hidden]`/`.synchint[hidden]` needed display:none (the bar used to stay visible on card views).
  **Private names (owner, 18 Dec, replaces "name + @handle shown"):** readers see only the chat name; the X handle
  is only on /admin (room `forAdmin()` adds it; `pub()` never sends it). Each member has a random public id `u`
  (room table `users` hlc→u, msgs.u) for "mine" and "Hide messages from <name>" (localStorage chatHidden = ids).
  Names unique by `nameKey` (lowercase, letters/digits only) among approved + unexpired pending of OTHER handles;
  `nameBlocked`: admin/mod/official/support/SEBI/RBI/NSE/BSE/… and anything containing "mktflash"/"marketflash"
  (400 "name not allowed"; taken = 409). Approve and admin rename re-check uniqueness. Renames: only by the owner
  on /admin (chosen over "once per 30 days"). The owner chats as a normal member; on a device where /admin is
  unlocked (localStorage "adminKey"), chat.html shows "Post as MKT Flash" under the box → POST /chat/admin/room
  {action:"post"} (Official badge); without membership the row above the box says "Posting as MKT Flash · Join as admin" (owner: switch goes ABOVE the box; the composer rebuilds when membership changes, `c.dataset.mode`). What's new: chat line (owner said
  yes, GUIDE_NEW 2026-12-18e); guide card "Finding news" has a Chat entry; owner's guide section 7.8.
  **Chat page tidy (owner, 18 Dec evening):** members get no "Chatting as" bar (waste of space); "Chat code" and,
  on the admin's device, the "Post as MKT Flash" tick sit on the Chat rules row (`.tools`, `#tright`, `renderTools`),
  state `asOff`/`official()`; the box gets a red edge + "Message as MKT Flash" placeholder while it's on. Admin device
  not joined: the bar says "Posting as MKT Flash · Join as admin". /admin has "← Chat" in its header (`.tochat`; ≤400 px
  hides the "Chat admin" tag to fit).
  **Sync cloud on the chat page (owner, 18 Dec):** `#cloudLink` in the header (same cloud as the Notebook's; page
  doesn't load sync.js, reads localStorage "syncCode"): green check = sync on (→ notebook), red cross (same as the
  book button's `.nudge`) = approved member without sync (chat code only on this device) → notebook#synchint; grey
  otherwise. Phones (≤400 px) show "← Live" to fit (`.lf2`).
  **One code for everything (owner, 18 Dec: two codes confuse new readers):** readers only ever see the SYNC code.
  The chat code still exists (membership proof, localStorage "chatCode") but is never shown: no "Chat code" button
  or card. chat.html loads sync.js. **Sync = the chat's login (owner, 18 Dec, later the same evening):** "Request to
  join" turns sync on first (new sync code if none); the pending card shows the sync code + "Copy sync code" (sets
  "syncCodeKept"); `autoSync()` switches sync on for members from before this rule (no opt-out); sync.js `off()` on
  a member device removes chatCode + chatOk = that device leaves the chat (comes back with "Use my sync code"; an
  open chat tab follows via the storage event). set:chatCode still rides inside sync only once approved. New device: join form → "Use my sync code" → `MKTSync.join` → chatCode arrives → member. A chatCode arriving
  later through sync (MKTSync.on, settings incl. chatCode) is picked up live. Request number for the X DM unchanged.
  **Chat look (owner, 18 Dec evening: "like WhatsApp / Messenger"; page-only):** bubbles; others left with a coloured
  initial (`hueOf(u)`, 8 calm hues; MKT Flash = red bolt + Official), own messages right in soft green; same person
  within 5 min on one day = grouped (`joins`; name on the first, avatar on the last); time inside the bubble (`.tm`);
  ⋯ shows on hover (faint on touch); compact header "● 2 online" (owner: only the count; "Connecting…" while offline, typing replaces it; `liveState`); round composer +
  arrow Send. Owner (18 Dec): no screenshots needed any more, still ask before publishing.
  **Chat features (owner: "build all", 18 Dec evening, Worker code 31):** Reply (`say` with `re`; msgs.reply = small
  copy {id,name,u,text≤140,official}; tap the quote = jump + flash; admin "post" takes `re` too); delete own within
  10 min (`{t:"del"}`, two taps; `remove()` also marks replies `gone`); reactions 👍 🔥 😂 (table reacts, `{t:"react"}`
  toggles, broadcast {type:"react", re, by, e, on}; hello has `mine`); "N here" = open chat sockets (hello `here`,
  then {type:"here"} via a 2 s DO alarm after joins/leaves); "New messages" line from chatSeenId at open / last id
  when the tab was hidden (cleared when you send); $RELIANCE / #NIFTY → chip linking archive?q=WORD. Phones: no ⋯,
  tap the bubble for the menu; menus near the box open upwards. Admin device: "Delete for everyone (admin)" in the menu.
  Tests: check-chat-room.mjs (+15 checks); browser flow test was local (/tmp stand-in WebSocket).
  **Notifications menu + chat reply alerts (owner, 18 Dec evening, Worker code 32):** the bell (`#bell`) opens a
  `#bellPanel` picker (PICKERS.bell, `renderBellPanel`, tick boxes `.vopt.chk`): "Important headlines" (= old `alerts`)
  and "Replies to you in chat" (`alertChat`, synced in sync.js SETTINGS; members only, greyed out otherwise). Bell
  aria-pressed = any on. Main page with alertChat + chatOk keeps ONE quiet room connection (`chatPing`, /chat/ws?lite=1:
  room tags it "lite", hello = {lite, me.u} only, can't post, not counted in "here"; started 4 s after opening); a msg
  whose reply.u is mine → after 800 ms `replyPing`: beep + chat dot (pop-up removed 18 Dec),
  deduped via localStorage "chatPinged" (last id handled). chat.html marks replies it shows in "chatPinged" and, with
  alertChat on, keeps its socket open while hidden and pings itself. Emoji picker on chat.html: 😊 `#emoBtn` left of
  the box, `#emo` grid of 36 (`EMOJI`), inserts at the cursor. Tests: check-chat-room.mjs (lite checks); browser test local.
  **Share menu, @mentions, pins, daily poll (owner, 18 Dec evening, Worker code 33):** the headline "Discuss" button is gone
  (owner: Share is enough); Share opens `#shareMenu` (`shareMenu()`): Copy headline and link / Share in chat (members) / WhatsApp
  (wa.me) / Post on X (x.com/intent/post) / More apps… (navigator.share, where available). Share in chat = `chat#discuss=<link>&t=<title>`:
  chat.html shows it in `#sbar` above an empty box and appends the link on send. @mentions: typing "@" lists names from loaded
  messages (`people()`, `atList`, ↑↓ Enter/Tab); the page sends `at:[u]`, the room keeps only members whose latest name appears as
  "@Name" (`mentions()`, max 5) → msgs.ats [{u,name}], highlighted `.at` (`.at.me` = you); /last recent has a 4th field (mentioned
  ids) and mentions count like replies for the bell ping and blue dot. Admin device: menu "Pin to top (admin)" (admin/room
  {action:"pin", id}); pin bar = name + text, tap jumps, Unpin. Poll: `📊 Poll` in `#tright` (admin) → form (preset "Nifty today?"
  Up/Down/Flat, until 3:30 PM IST / 1 h / 24 h) → admin/room {action:"poll"}; room meta "poll" + table votes (one per member,
  `{t:"vote"}` toggles/moves); hello has poll + myVote; "End poll"/"Remove" = endpoll (two taps). Class `.sp` is taken by
  syncpanel.js: don't reuse it. Tests: check-chat-room.mjs (+16).
  **WhatsApp pass (owner, 18 Dec evening: "just like WhatsApp", Worker code 34):** reactions = ANY one emoji per member per
  message (`isEmoji`; another one replaces yours, same one = undo; menu quick row 👍 ❤️ 😂 😮 😢 🙏 + "＋" = picker in react mode).
  Emoji picker: docs/emoji.js (unicode-emoji-json 0.9.0, MIT, Emoji ≤13.1, ~32 KB, loaded on first open; `MKT_EMOJI` =
  [group, icon, "emoji name|…"]): search, Recent (localStorage "emojiRecent", seeded with market emoji), 8 tabs, one scrolling grid.
  Typing: page sends the exact string {"t":"typing"} (≤1/2.6 s, members only, not as MKT Flash/editing); room relays
  {type:"typing",u,name} to other non-lite sockets (≤1/2.5 s per socket, not counted in the 40/min limit); shown in `#here`
  for 4.5 s. Edit own within 15 min ({t:"edit",id,text,cid,at}; same checkPost rules; msgs.edited → "edited" in the time;
  broadcast {type:"edit",m}). Sent tick ✓ on own messages (no read receipts: public room). Star = device-only copies
  (localStorage "chatStars", ≤200), "★ n" button in `#tright` opens `#stars` sheet. Share a message (share sheet on phones,
  copy on laptops). Phones: swipe a bubble right >60 px = reply. `#newpill` is now a round ↓ button (shows when >400 px from the
  bottom) with a green count of new messages; sits above the composer (`--cbh`). Poll card: blue-tinted card, icon header,
  radio + "N votes P%" per option, leading option tinted, your vote green.
  **Search, slow mode, welcome, typing bubble (owner, 18 Dec, Worker code 35):** 🔍 `#findBtn` in `#tright` (everyone) opens
  the `#find` sheet → `{t:"search",q}` → room LIKE-searches text, name and link title over 30 days (every word ≥2 letters,
  50 newest, `%`/`_` escaped) → {type:"found"}; tapping a result jumps, loading "older" pages until it's there (`findGo`,
  `wantId`, ≤12 pages). Slow mode: admin `🐢 Slow` select (Off/10 s/30 s/1 min) → admin/room {action:"slow",secs} → meta
  "slow", hello.slow, broadcast {type:"slow"}; members see a "🐢 Slow mode · 30 s" chip; `say` holds a message sooner than
  that with the seconds left. Welcome card `#welcome` (members, once per device: localStorage "chatWelcomeSeen"). Typing:
  the header line scrolls away at the bottom of the room (why the owner never saw "is typing"), so `#typrow` (dots bubble
  + name) is a message-like row appended as the LAST child of #room (`typRow`; owner: a fixed overlay covered messages), re-added after each renderRoom. Toasts sit above the composer (`--cbh`, z-index 30).
  **No pop-ups (owner, 18 Dec) — REPLACED 19 Dec by opt-in phone notifications (below):** sounds stay as they were; the only
  permission prompt is the one a reader triggers by turning on a phone-notification switch.
  **Frozen chat top (owner, 19 Dec):** the "Chat · N online" title (`.hero`) and the tools row (`.tools`: Chat rules +
  `#tright`) are sticky under the top bar (`setHh` sets --t1/--t2/--hh with a ResizeObserver; day labels stick under all
  three). Phones (≤600 px): Chat rules AND `#tright` share ONE row (owner, 19 Dec): labels hidden (`.tw`), so 🔍 · 🐢 Off ·
  ★ n · 📊 · tick + red bolt tile (`.mfb` = Post as MKT Flash); open rules take a full row. Measured with all five
  tools at 320/360/412: one row, no sideways scroll.
  **Frozen join line (owner, 20 Dec: new readers land at the newest messages and never saw "Read-only · Request to join"):**
  `#bar` sits in `.barwrap`, sticky under the title (--t2); --t3 = title + that line (tools row on phones sticks there).
  Phones: one slim line, "Approved readers can post." hidden ≤460 px (`.bx`). Members have no bar, so nothing changes for them.
  **PC (≥601 px, owner same day: "more space for the chat"):** `placeTools()` moves `.tools` INTO `.hero` (slimmer: 8 px
  padding, 36 px icon), so the frozen top = top bar + ONE row (Chat · online · Chat rules … icons); rules open as a
  small card under the link. Phones get `.tools` back before #welcome.
  **Floating reactions (owner, 18 Dec: "free float on the message"):** `.rx` is one small pill hanging over the bubble's
  bottom edge (absolute, bottom -17px; left for others, right for own), `.m.hasrx` adds 15 px below so it never touches the next message.
  **Notifications menu v2 (owner, 18 Dec: tick boxes hard to see; sound played on OFF):** rows `.nopt` (role=switch,
  aria-checked) with an icon, text and a green on/off switch; "Test sound" button (`data-n="test"`). A short preview sound
  plays only when a switch turns ON (the old code read aria-pressed from the replaced element, so it beeped on OFF).
  **Chat icon signals (owner's design, 18 Dec):** number badge `.cnum` = messages since you last had the chat open
  (not your own; none for readers who never opened it); blue `.cdot` = one of them replies to you (or just approved);
  amber `.cadm` = join requests waiting (devices with adminKey; /chat/admin/list counts). `paintChat()` uses /chat/last's
  `recent` (newest 100 as [id, author u, replied-to u], cached 60 s) + live messages from the quiet connection;
  "chatMyU" (set by chat.html hello / the quiet connection) = my id.
  **Approval alert (owner, 18 Dec):** while a request is pending (chatCode set, chatOk not "1"), the main page asks
  /chat/me 6.5 s after opening, every 5 min and on returning (`chatApproved`); once approved it sets chatOk + "chatWelcome",
  shows the chat button's blue dot and the toast "You're approved for the chat! Say hi →"; chat.html's `autoSync()` greets
  once ("You're in. Say hi!") and clears chatWelcome. The Safari check also opens /chat (room connected, join card, no
  sideways scroll; never sends a request).
  **Admin link (owner, 18 Dec):** chat.html header shows "Admin" + blue count of waiting requests (`adminLink()`,
  /chat/admin/list counts, every 60 s while visible) on devices with localStorage "adminKey". admin.html sets
  "chatAdminHint"=1 on unlock and sync.js carries it (SETTINGS): synced devices show "Admin 🔒" (no powers; the
  admin page asks for the key). The master key NEVER syncs (owner agreed: a sync code must not become a master key). With the key on the device, the join form says "Join as admin" and approves its own request at once (request + /chat/admin/act approve, page-only).
- **Chat beside the feed on computers (owner, 24 Dec; picked "right, inside the page" from 5 drafts, project files chat/beside-feed/; page-only):**
  ≥1001 px the Chat icon opens/closes `#chatPane` (`paneSet`, index.html): the chat page itself in a frame (`#chatFrame`, chat.html adds
  html.inpanel + `window.MKTPane`: no header/menu, follows the feed's light/dark). INSIDE the 1,240 page, right edge = the top bar's (owner: spilling
  into the empty screen edge is not consistent); `.wrap` gets padding-right `--cpw` (300-480, drag the edge, "chatPaneW"), the top bar never moves, the
  headline being read stays put. Loaded only when opened, after the headlines; closing removes the frame (= left the chat; a half-written
  message is kept). "chatPane" = 1 → open next time (device only). Share → Chat lands in the open panel (`MKTShareIn`); a headline in the chat that is
  on the feed says "Show in the feed" and jumps there. "↗" in its title = the full page. Windows of 601-1000 px and the other
  pages still open /chat. Test: test/check-chat-pane.mjs (Playwright, local).
  **Chat up to the very top (owner, 24 Dec; draft D of 4, project files chat/taller/; computers only):** while it's open the panel starts at the top
  edge (`paneTop`), the top bar is as wide as the feed, Policy PIB Insights Signals Radar sit behind a "More" tile (the same buttons, moved by
  `chatTop`, a blue dot on More when one has news), All/Important/Notable beside the filters, Chat's own icon hidden (it has ✕). Closing puts
  everything back. Little room: chatmid / chatslim / chattight. This replaces "the top bar never moves" above.
  **Phones ≤600 px (owner, 24 Dec; picked "slides up from below" from 4 drafts, project files chat/phone/, + "headline on top" ONLY in full
  screen):** the same panel as a sheet (html.chatsheet; `sheetSet("half"|"full"|"")`, `sheetFit`, `sheetDrag`): half = lower 55%, feed runs
  above it; full (html.chatfull) = dragged up by the Chat title, the ⌃ button, or while typing (back to half when the keyboard goes) and shows
  the newest headline of the current view (`paneNews` → chat.html `#newsline`, tap = half + that headline). Half hides the tools row (rules,
  search). Drag down / ✕ / the phone's Back close it (one history step, state {chat:1}). Headlines behind it don't count as seen (`sheetCovers`).
  Never opens by itself on a phone. The menu button and ↑ hide while it's open.
  **Message menu under a finger (24 Dec, owner couldn't edit/delete on his phone):** the menu is a card fixed at the bottom of the chat, never beside
  the bubble (its top half was hidden behind the title in half height); tap OR hold a message opens it, the message lifts above it (`liftMsg`) and
  goes back after. Finger or mouse is read from the tap (html.touch), not from the phone's own claim. Time limits unchanged: Edit 15 min, Delete 10 min.
  **MKT Flash's own messages can be edited (24 Dec, owner):** on devices with adminKey, any time (admin/room {action:"edit", id, text}; official
  messages only, never a member's); shows "edited"; a pinned copy follows every edit (`edited()`).
  **One row at the top of the chat (owner, 24 Dec; picked menu A "list" + rule book icon, project files chat/one-row/sheet.png):** the tools row is GONE everywhere
  (older notes about `.tools` / `#tright` rows on /chat are history). Title row = search · rules (book, `#rules`, opens a `.pop` card) · − / + · on devices with
  adminKey a four-squares menu (`#adminBtn` → `#adminMenu`: Post as MKT Flash switch, Slow mode Off/10 s/30 s/1 min, Start a poll, Starred). A new admin tool = one more
  `.arow` there. Members' "★ n" sits after search; slow mode shows to members as the message box's hint. Phones: search + rules also in half height.
- **Chat in every Share menu (owner, 25 Dec: "why not on other pages?"; Worker SIDE 12):** approved members see it wherever Share is (share.js shows it by itself
  from "chatOk"; `chat: false` = left out, only saved newspaper stories). It lands above the message box: beside the page on computers (menu.js `MKTChatShare`), the Chat page on phones.
  The room now takes our own links too (worker/chatlinks.js `ownLink`): PIB releases, the day's brief, SHOWN Insights picks, policy#p=…, policy#new, signals(#id), the pages themselves;
  each is looked up in our data and the card's title is ours, never the member's. Everything else stays blocked. Posts as MKT Flash become cards too (another link stays as typed).
  **Highlights on the card (owner, same day; SIDE 13):** `link.s` = the text already written for that item (Important/Notable headline, Important PIB release, Insights key points, Policy
  highlights, the day's brief, the economy pulse; no new AI), `link.l` hot/soft = red/bronze edge. Three lines, "Read more" opens it in place (`openSums`, `fitSums`). Saved when the message is sent; older messages have none.
  Never cut (SIDE 14: a 14-point PIB brief lost its last points); the length limit counts only what the member types.
- **Messages up to 1,000 characters for everyone, MKT Flash too (owner, 25 Dec; was 280; SIDE 15):** longer than 500 = the first 500 up to a whole word + "Read more ›" (`folded`, `textHtml`, `openTexts` in
  chat.html); a search result opens its message whole. Older notes that say 280 for chat are history (X posts keep 280).
  A card to our own page opens in the same tab. A new page with Share = one more case in `ownLink`. Tests: check-chat-room.mjs, check-chat-share.mjs (Playwright, local).
- **Script tags get their version at publish (25 Dec; owner: Share → Chat opened the full Chat page on side pages, though the panel worked in every test):** an
  older copy of menu.js beside the new share.js does exactly that (reproduced). tools/stamp-versions.mjs now writes `menu.js?v=<fingerprint>` into every page, so page
  and scripts always belong together. In the repo the tags stay plain (`src="menu.js"`): keep them so. sw.js keeps one saved copy per script, whatever the ?v.
- **One search rule everywhere (owner, 24 Dec: "railway PLI" found nothing, "PLI" was only in our Highlights and tag):** every word,
  in any order, in the headline, the site's summary, our Highlights (only where the page shows them) and the tags. Live feed `searchIn`; Archive
  `searchText` (D1 column `text`; raise `TEXT_V` when it changes: `refreshTexts` updates stored rows, ~1,500 a minute, in the timer); PIB (page +
  `pibSearch`); Notebook; Radar's Watchlist; Topics / Sources panels; Console lists. Insights and Chat already worked so. A site's NAME is not
  searched (every ET headline would answer "economic"). The Archive shows the Highlights / tag line when a word was found only there
  (`foundIn`). Letters inside a word still count ("ate" finds "rate", owner 18 Dec), so "PLI" also finds "supplies". No AI, $0.
- **My words (26 Dec, owner; page only, no AI, $0):** top of the Categories panel: words, companies or names the reader follows (≤50; commas add several). Headlines with one carry it as a small outlined mark before the tags;
  "Only my words" shows just those (with picked topics: either counts). Whole words + plurals ("PLI" is not in "supplies"; "Adani Ports" = "Adani-Ports"), looked for where the search looks. "Clear" keeps the words.
  Settings "myWords" + "myWordsOnly", synced. Not built: phone alerts for a word, AI matching. Test: check-my-words.mjs.
- **Ask the Archive (26 Dec, owner: "do it via haiku"; SIDE 38; ADMIN ONLY for now):** "Ask" in the Archive's box, only on devices with the Console key → POST /ai/ask {q} → worker/ask.js: Haiku turns the
  question into 2-5 searches + a period → our own D1 search (no AI), ≤100 best headlines → Haiku answers only from those, with numbers that link to the articles; an answer without a source is never shown; no advice, no share tips. ~$0.0009 a question
  (17 real ones; workflow "Important AI check", models = ask-test, ~$0.02; run it after any change to the two prompts). `ASK_MAX` 200 questions a day in all (row in Limits; costs under AI costs → Archive). Questions aren't stored.
  Opening it to readers (owner's word needed): a limit per person, /privacy must say that questions go to an AI service, ask about a What's new line. Known: it reads headlines and summaries, not whole articles, and can still mix up details.
- **Archive's top = ONE box + one line (owner, 26 Dec: "looks all cluttered"; picked draft A, project files archive-page/cleaner-top/; replaces the total line, month and day chips, "Dates…" and the
  "Headlines up to…" line of 18 Dec):** box with a Search | Ask switch inside (`#ask`; only with the Console key; Ask turns the box into `#askQ`, Enter or Ask again sends), under it `#sum` + the menu `#perBtn` / `#perMenu`:
  all dates, today, yesterday, months (the chosen one opens its days as a small calendar), "Pick dates…". The four versions with month chips kept (A1-A4) were turned down. Snapshot time = tooltip on `#sum`. Test: check-ask.mjs page.
- **"Did you mean…?" + Trending now (26 Dec, owner said build after a study of algorithms; page only, no AI, $0):** docs/spell.js: when a search on the live feed,
  Archive, PIB or Insights finds NOTHING, it offers the closest known word (edit distance; ≤1 letter off for 4-5 letters, ≤2 from 6) and only if that finds something. It asks, never replaces.
  Known words: the live feed uses its own headlines; the others load the device's copy or the live list + stocks.json, only after an empty search. Trending = `trending()` in index.html: opens under
  the EMPTY search box (no room taken on the feed), top 5 Important/Notable stories of the current view by different publishers (≥3; Economic Times and all ET sites = one) in 12 h, else 24 h;
  a tap jumps to the story. Tests: check-spell.mjs (before publishing), check-search-help.mjs (Playwright, local).
- **Search row = labelled icons (19 Dec, owner: "lacking space"):** `.tiles` = Search | Archive | Notebook | Chat | Policy | PIB (`#pibBtn`, newspaper icon, 19 Dec),
  each `.tile` = icon (`.ic`, chat badges live inside it) + small name underneath (`.tl`), thin `.ssep` lines between
  (hidden ≤340 px); phones spread them across the row. The search box is behind the Search icon (`#searchBtn` →
  `openSearch()`): it replaces the icon row with `#q` + ✕ (`#qClose`); ✕/Esc closes AND clears the search; a search
  restored from the return copy opens it. New page buttons (e.g. PIB) = one more `.tile` with its own `.ssep`.
- **Two icon groups + Paper tile (20 Dec, owner's own layout):** the Categories (sections) dropdown is GONE (`.secpk` hidden,
  `sel` always "All"; code kept) and the old Topics pill is now called **Categories**. Paper tile `#paperBtn` (front-page icon,
  opens /paper via openPage) after Notebook. Computers: `.tiles` = Search | Archive | Notebook | Paper centred on the screen,
  `.tiles.tmore` = Policy | PIB | Insights | Signals | Radar | Chat (order: owner, 22 Dec night) at the right edge (≥1001 px grid 1fr auto 1fr; filters left);
  601-1150 px: a thin line before the right group. Phones: filter row = Categories · [Search Archive Notebook Paper]
  (`.ficons`) · Sources; bottom bar unchanged (Signals Policy Chat PIB Insights).
- **Bottom bar on phones (REPLACED 22 Dec by the round Pages button, see "Page menu on every page"; 19 Dec, owner; friend's idea, owner's layout):** at ≤600 px `placeBottom()` (matchMedia, like
  `placeFilters`) sets html.bnav, moves #searchBtn/#archiveBtn/#notebookBtn (class `.ficon`; since 20 Dec 24 px icon + 9 px name underneath, ≤350 px icons only (23 px); NO ▾ arrows on phones (owner, 20 Dec, twice: they squeeze the middle icons), row 12 px from the screen edges) + a `.fsep` line to the start of
  `nav.filters`, and Notebook/Policy/Chat/PIB/Insights (owner's order, 19 Dec night) into a fixed `#bnav` at the bottom (safe-area padding). `.search` is hidden
  there; Search open (html.sopen) shows the box in the frozen top bar. `bnavScroll`: down >12 px = bar slides away, up = back,
  always shown above 120 px. --bnh = visible bar height: #toTop, #toast, #trayBack sit above it. Wider screens: tiles go back
  in their old order with their `.ssep` lines. Pill chevrons hidden ≤380 px.
- **Full screen ONLY while the chat is open (owner, 24 Dec; he saw every page at full width for a few minutes: "bad idea, I liked the older layout,
  where we had space on both sides"):** chat closed = every page 1,240 px in the middle (Chat's own page 900, Console two cards), as since 19 Dec.
  Chat open (computers ≥1001 px) = the page fills the screen beside it: text lines ≤1,100 px, share/flags/save in one line on the feed,
  All/Important/Notable in the exact middle of its row (html.chatmid = less room: middle of the free space).
- **Chat beside EVERY page (same ask: "this goes for all pages"):** on side pages the Chat icon opens `.pg-chat` (docs/menu.js, html.pgchat). Up to the very top
  like beside the live feed (owner, same day; before, it stood under the header): the header shares the page's narrower width and is centred in it, so the icons do
  move when the chat opens/closes, but stand in the same place on every page while it's open. All 8 other icons stay in the row (no "More" needed; html.pgtight = little
  room), Chat's own is hidden (✕ closes). It stays open from page to page and on the feed (same "chatPane"/"chatPaneW"). The pages' own @media width rules of
  721-1,300 px are moved by the chat's width while it's open (`rules()`), scripts ask `MKTRoom()`. In the chat's title "N online" is shown whole or not at all (needs
  ~340 px with the admin menu). **On Radar too since 25 Dec (owner; on 24 Dec he had wanted it left out):** the real page and the readers' preview; radar.html's scripts ask `MKTRoom()` via `room()`.
  Under 1,001 px and phones: the full Chat page as before. Test: test/check-chat-side.mjs (Playwright, local).
- **− / + in the chat's title (owner, 24 Dec: "3-4 messages is taking full chat"):** six steps for the messages ALONE, text + spacing together
  (`SIZES`, `--cz` = CSS zoom on `.bub`/`.av`; localStorage "chatSize", device only); everywhere the chat shows. Title, box and menus keep their size.
- **Chat doesn't look reloaded when you switch pages (owner, same day):** every page is its own page, so the chat opens again; its last 100 messages,
  place, half-written message and count are kept in THIS tab (sessionStorage "chatCopy", `saveCopy`/`showCopy`, ≤30 min, same member only) and shown
  at once; the room's answer replaces them without moving anything. Side pages load the chat at once when that copy exists (menu.js `load`).
  Test: test/check-chat-switch.mjs (Playwright, local).
- **Aa menu = four steps, no size slider (owner, 24 Dec; the 70-130% slider of the same morning was "a bad idea", removed with its zoom code):** title "How much
  to show"; Normal (stored "compact", the old Compact; default) | Compact ("short": tighter rows, 1-line summaries, icons in a line) | Highlights ("key": only the
  Highlights of Important/Notable, no site summaries) | Headlines only ("headlines"). Large + old Normal are gone: saved ones count as Normal. Stored names differ from
  shown ones so readers keep their choice. Highlights are never cut in any step. Notebook uses the same setting. Test: test/check-size.mjs.
- **"N online" in the chat = different browsers (owner, 24 Dec: 2 beside Live, 4 in the chat):** the page sends its device id (`?d=`), the room keeps a short
  fingerprint; tabs of one browser count once, connections silent >2.5 min don't count (`here()` in worker/chat.js), like the site's own number. Beside the LIVE FEED the chat shows no count at all (owner,
  same day: the feed's own number is right there); on other pages and on its own page it does.
- **Top row on computers = ONE line (owner, 24 Dec: the switch + icons had "drifted lower"):** the 3-day counts (Notable 208) made it too wide for 1,240 px.
  No date in the header clock any more (it is in the date bar below); layouts ≤1,210 / 1,155 / 1,100 px (html.top1-3, set by `MKTFit`) also drop IST + seconds,
  the clock, the words Important / Notable. Owner: "this should never happen on any device": a safety net (ResizeObserver near `tick`) shortens it further if it ever
  wraps, and check-size.mjs tests every width 320-2600 with the widest texts.
- **Tapping a headline on phones (owner, 24 Dec: "doesn't feel like clicking a link"; picked "Press + arrow" from a try-it page,
  project files headline-tap/; page-only, touch screens only):** the row presses in under the finger (`.tap.press`), ↗ after the source
  (`ICON_EXT`), opened headlines faded (`.opened`; localStorage "openedIds", newest 500, device only). The link is never delayed.
  Not picked: a preview card first (two taps for every article). Test: test/check-tap.mjs (Playwright, local).
- **Install icon (19 Dec, owner: first-time readers never saw the install banner):** `#installBtn` (download arrow) right of
  the cloud in a `.tpk.instbtn` + picker `inst` (`#instPanel`, `renderInstPanel`): Chrome's install box when `beforeinstallprompt`
  fired, else steps for iPhone / Android Chrome / Samsung / Firefox / Edge / Mac Safari / Chrome desktop. Hidden in the
  installed app (`html.inapp`). The old one-time `#install` banner no longer shows. To fit phones (≤400 px): line before
  it 2 px tighter each side (owner wanted the line), status gap 4px, market dot hidden. Measured 320/360/375/412 with Live + 99, all four statuses: one line.
  **Moved onto Aa (19 Dec evening, owner):** the status-row icon is gone. A small BLUE download badge (`.abadge`) sits on
  the Aa button and bobs until the reader opens the install steps or installs (localStorage "instSeen" → html.instseen,
  `instSeen()`), then stays still; hidden in the installed app (html.inapp). The Aa menu starts with an install row
  (`installTop`: "Install" = Chrome's box, else "How to install" → the inst picker); `#installBtn` is now a hidden anchor
  inside Aa's `.tpk` with `#instPanel` (still a floating card above the bottom bar on phones). Not red: red = Important.
- **Install banner back (19 Dec night, owner picked look "B" from a 4-look sheet, project files install-banner/):** soft blue
  card `#instBan` right under the FIRST date bar (`banHtml()` in renderFeed), from a reader's SECOND visit (`banReturning` =
  localStorage "lastSeen" existed at load; owner: "makes sense"), every browser. "Install app" = Chrome's box when offered,
  else the browser's steps open inside the card (`installSteps()`). ✕ = "instBanOff" (time) hides it 30 days; installed
  ("instDone", appinstalled) or inside the app = never. The Aa arrow + Aa menu install row stay.
  **First visit = "How MKT Flash works" card instead (owner, 19 Dec night):** `#tourBan`, same card look + blue ⓘ, in the
  same spot, only while lastSeen didn't exist at load (`tourShow`); "Show me" = `openGuide()`; ✕ = "tourBanOff" for good.
  During that first visit the top ⓘ is blue too (html.tourblue) so the reader learns where the guide lives.
  **Side by side from the first visit (owner, 21 Dec; replaces "first visit = guide, second = install"):** `#banRow` holds both
  cards (`.bc`), two half-width columns; a closed one leaves the other full width. Guide card: first 3 visits (localStorage
  "banVisits"; readers from before = 99 = never), gone for good on ✕ or "Show me" ("tourBanOff"). Install card: from the first
  visit, same rules as before (✕ = 30 days, never after install / in the app). Phones: title + short line + full-width button with
  icon. While both show, "Install app" without Chrome's box opens the install sheet (`#instPanel`) instead of steps in the card.
- **Page menu on every page (owner, 22 Dec: "I have to toggle between pages many times"; picked from drafts in project files
  page-menu/; docs/menu.js):** computers ≥821 px = icon row `.pg-mrow` in the header of the 8 side pages (Live Insights Paper PIB
  Signals Policy Chat Archive Notebook; the live feed keeps its own icons; PINNED to the top on every page while scrolling, computers only (owner, 22 Dec evening): `--pgh` = 63px there, unset on phones; anything on a page that sticks to the top uses `top:var(--pgh,0px)` + its own offset (Archive month/day bars, Policy tabs/headings/pane, Radar's list, Signals' frozen months), jumps stop below it by `scroll-padding-top`). Phones/narrow = round button
  `.pg-mbtn` bottom right → list `.pg-mlist` of all nine; slides away scrolling down, back on scrolling up (--mfh / --bnh = its room,
  so toasts sit above it); **exact middle of the screen on every page, ↑ straight above it, joined into one shape (owner, 24 Dec, draft B, project files scroll-up-button/; both keep their own behaviour: the menu button slides away scrolling down, ↑ stays, then a full circle), Notebook's + back in its corner
  (owner, 22 Dec evening: in the corner it sat over share/bookmark and people pressed them by mistake; 118 px from the right was tried
  and he found it awkward, "neither on left nor on middle"; never put a floating button over that column)**; on Chat and Paper it sits in the header (`inHead`: their bottom corner is taken).
  It REPLACED the live feed's phone bottom bar (`#bnav` is gone; the class html.bnav still means "phone layout"); the five tiles stay
  in the page, hidden, as the masters of badges and clicks. "← Live feed" links are hidden while the menu runs. Badges on side pages:
  PIB brief + unread chat (`refresh`, ≤1 ask / 2 min per tab, sessionStorage "menuNew"). Insights/Signals motion on phones plays when
  the list opens next (`MKTMenu.wake`). **Every page opens in the SAME tab, computers too** (`openPage`; was a new tab; only the
  Console still gets one); the feed returns to its place (returnCopy ≤30 min); Ctrl/⌘ + click = new tab. Known cost, told to the
  owner: the feed's alert sound stops while another page is open. Side pages load menu.js right after </header>, not deferred. **Order (owner, 22 Dec, "visual
  consistency"):** computers = Live Archive Notebook Paper Policy PIB Insights Signals Radar Chat (Chat last on every device: owner, 22 Dec night; `PAGES`; same as the live feed's icons), in three
  groups with a space + thin line between; the row stands in EXACTLY the same place on every side page (owner, 22 Dec: absolute, centred on the header, 63 px header, scrollbar-gutter; Chat's header is 1,240 wide too; test/check-menu-place.mjs) (`GROUPS`: Live | Archive Notebook Paper | the rest; owner picked draft B, page-menu/pc-groups-sheet.png); phone list =
  Live Archive Notebook Signals Policy PIB Insights Paper Radar Chat (`PHONE`; the live feed's own list leaves out Archive and Notebook: they are at its top, `ON_TOP`; Paper left the phone top row for the list on 22 Dec, owner's draft A: Categories · Search Archive Notebook, 16 px apart · Sources). New
  page = one line in `PAGES`, its name in `PHONE` + a tile on the live feed. Older notes here that say "new tab on laptops" or "bottom bar" are history.
- **Selected page in the menu (owner, 22 Dec, picked draft B, project files menu-selected/sheet.png; dark AND light):** no box, no red text (the red
  tint "looks very bad" in the dark): icon + name bright and bold, a short #c0392f line under it (computers) / at its left (phone list).
- **Red in every page icon (owner, 22 Dec, picked set A "solid red part", project files red-icons/sheet.png):** each icon has ONE red piece
  (#c0392f, like Chat's bolt and Radar's wedge): bolt filled, Search handle, Archive label, Notebook ribbon, Paper masthead, Policy roof, PIB
  headline, Insights coffee, Signals' falling stroke. Class `.rd` = filled, `.rl` = red stroke (Signals' `.rl` starts 10.5 along the line: `--o`
  keeps its drawing motion in step). Same icons in menu.js, index.html, radar.html, radar-teaser.js, Notebook's empty list, titles of Signals and
  Insights: change together. New page icon = one red piece too. Never a round dot in a corner (looks like an unread badge).
- **Footer + back-to-top on /policy and /pib (19 Dec, owner: "only on policy and PIB"; not Archive/Notebook/Chat):**
  docs/sitefoot.js (loaded last, not deferred; wording in the script tag's data-note) adds the grey "Not investment
  advice…" line in the page's own words, "Made by VaR" (copy of index.html `.madeby`: change both) and the round ↑ `#toTop`.
- **Light/dark switch on every page (19 Dec, owner: "some pages are text heavy"; "a flip on a page should remain on that
  page only"):** side pages have `#themeBtn.tbtn` (data-key "theme:<page>") + docs/theme.js. Each page keeps its OWN
  choice in localStorage "theme:<page>" (not synced); its <head> script reads that first, then the live page's "theme",
  then the device setting. So a page never flipped follows the home page. Archive/Notebook/Chat done; /pib and /policy
  should use "theme:pib" / "theme:policy" the same way (their threads).
- **Light/dark change = a circle (owner, 24 Dec; picked from a try-it page with six, project files theme-switch/, "just a little slower" than its 550 ms):**
  docs/flip.js, `MKTFlip(button, change)` on all ten pages (index.html, theme.js, policy.html call it): the new colours grow in a circle from the
  button in 750 ms (`T`) while sun and moon turn into each other (browser View Transitions, nothing drawn by us). `change()` works out the next
  mode itself and runs once per tap. html[data-flip] = no other colour transitions (the red/bronze rows' 0.8 s one used to lag behind the page). A tap
  during the circle ends it and is passed on. Reduced motion / old browser = at once. Test: test/check-flip.mjs (Playwright, local); the Safari check flips too.
- **Policy Tracker page (19 Dec, owner; docs/policy.html at plain /policy):** shows the owner's monthly "Govt. policy
  tracker" (made in a separate claude.ai project with the policy-tracker skill; keep that routine as it is, no API
  automation). Round button with a government-building icon after Chat in the search row (`#policyBtn`, own `.ssep`,
  `openPage()`); phones (≤460 px) say "Search" in the box, the row is tighter at ≤600 px, lines hide at ≤340 px.
  Data: policy/YYYY-MM.md named by the month the file COVERS (calendar months from Nov 2026; the 5 Dec build =
  2026-11.md; older files are diff baselines only). `node policy/build.mjs` → docs/policy.json (+ docs/policy-changes/
  YYYY-MM.json for older months); rows match by first column within section + sub-heading, the same rule as the
  owner's change report (`node test/check-policy.mjs` checks the counts; the publish workflow runs it). What's new
  starts at Nov 2026 (`FIRST_SHOWN`). **Monthly:** owner uploads the new md → commit as policy/<covered month>.md →
  build → check → push. **Changed entries need new share texts (~2 cents each, half in bulk):
  count them first (`node policy/highlights.mjs --check`); over ~$3 = tell the owner before. To publish without them: `[skip ci]` in the commit + start "Publish site" by hand.** Page: tabs Index (first) / All policies (default; every heading folds, Collapse all, wide
  screens = list + detail pane) / What's new (month chips, word-level changes) / Coming up; "How to read" link under
  the title; views = segmented control "All policies / What's new this month / Announced / Upcoming" (phones: Policies /
  This month / Upcoming); owner removed the green "N entries changed" strip (19 Dec); phones keep the count + Collapse +
  Status + Order on one line (short labels via `narrowQ`); Save to Notebook = a note labelled Policy; Status / Order are OUR OWN menus (owner, 19 Dec: native selects "old legacy UI"; `DD`, `ddBtn`, `ddShow`: card under the button on laptops, bottom sheet ≤600 px, ↑↓ Enter Esc); detail = a card (`.pcard`: PC pane has a tinted header with the section colour on top; phones/narrow screens open the same card under the row (`.pcard.mini`, no header; phones: label beside value, tight rows, owner "vertical spacing too much"); rows with dividers, footer with Save; owner, 19 Dec); section colours (owner, 19 Dec): one calm hue per kind (`--k1`…`--k7`) on the section chips (dot, tinted when picked) and a dot on each section heading; Collapse all + a set Status/Order filter in soft blue; light/dark is this page's own ("theme:policy", not synced; never flipped = LIGHT, owner 19 Dec); first visit = everything collapsed, then the reader's folds are kept (localStorage "policyFold", owner 19 Dec);
  freshness line under the title (owner, 19 Dec) "Covers November 2026 · updated 5 Dec 2026" (phones: "Covers Nov 2026 · updated 5 Dec"), from the build (`D.month`, `D.asOf`), so it updates itself each month; a tab left open reloads itself when you come back to it after a new month was published (visibilitychange, ≤1 check/10 min, owner 19 Dec); company names stay (footer: exposure maps, not recommendations).
  **Policy share cards = Highlights (owner, 22 Dec; replaces the table of tracker fields):** meta line (section · New / Updated in <month>, or the
  next date) + title ("PLI 1.0: Medical devices" for sub-rows) + tags + one box in the section's light colour with 2-3 plain sentences. Texts are written ONCE per
  monthly file, not when Share is tapped (owner agreed): policy/highlights.mjs (claude-opus-5-5, owner: "one time task") → docs/policy-highlights.json
  {fingerprint of the row: {s, t}}, found on the page by the same `hlKey` (change both together; a row without a text shows the old table).
  Workflow "Policy highlights" runs it when policy/*.md or the script is pushed, writes ONLY new/changed rows, commits the JSON and
  (on main) starts Publish site. So the monthly routine is unchanged; ~$1.50-2.50 a month, not in the Console's AI costs. A full rewrite (408 rows; delete the JSON) = ~$8.
  Every figure must be printed in the entry (`strayNumbers`), no company names or talk about the tracker (`badWords`); `--check` = check without AI.
- **PIB press releases page (19 Dec, owner; docs/pib.html at plain /pib, Worker code 66; NOT linked from the main
  page until 19 Dec, AI OFF):** worker/pib.js reads PIB's "all releases" page (https://www.pib.gov.in/allRel.aspx?reg=3&lang=1,
  English, today only, grouped under ministry headings, release number PRID rising, no time per release) from the
  minute cron: every MINUTE 8 AM-10 PM IST once the history is loaded (owner, 19 Dec; every 5 min while backfilling; var PIB_EVERY), every 30 min at night (`pibDue`). /pib answers are edge-cached 30 s; the open page re-asks every minute and redraws only if something changed. Other minutes = backfill: ONE past day
  per minute through PIB's date form (ASP.NET postback, `fetchPibDay`; result must show the asked date or it's not
  saved), from yesterday back 92 days (`pib_back_next` in D1 meta; var PIB_BACK_TO), then stops. Table `pib` (id =
  PRID, day, title, ministry, seen, ai, tries) in the archive's D1; a past-day page corrects a release's day; kept
  forever (owner). **PIB's protection refuses "MKTFlash/1.0; +https://mktflash.in"** and a burst of ~10 quick requests
  (403 for a while); it accepts "Mozilla/5.0 (compatible; MKTFlashCheck/1.0)" (owner chose it): never disguise the
  reader as a browser, never read fast. AI (Haiku: market-relevant r, area a, why w; batches of 20, ≤60/run) is
  built but OFF (owner: "only fetch and store, I'll tell later how to filter"); var PIB_AI="1" turns it on; the
  page hides all AI marks until any release has one. GET /pib?d=YYYY-MM-DD → {day, items, days [[day,n,relevant]],
  lastOk, backTo}; GET /pib/status = counts + last error (LIMIT_ARCHIVE). Page: month + day chips (like the
  Archive), ministry groups (PMO first, then PIB's order), search within the day + "Ministries ▾" picker (`#minBtn` → `#mpanel`; owner 19 Dec: the chip wall scrolled sideways on phones; bottom sheet ≤600 px, 2-column popover wider), bookmark per release into the
  Notebook (id "pib:<PRID>", site "PIB", label = ministry; owner 19 Dec: no notes on /pib, notes are added in the Notebook,
  which has its own "PIB" tab next to Headlines/Notes, `isPib`; toast link notebook#pib opens that tab). Linked from the main page's icon row since 19 Dec (`#pibBtn`, after Policy). Opens LIGHT unless flipped on /pib (owner, 19 Dec; theme.js `data-default`). **One search box for everything (owner, 19 Dec: "1 search bar does both", Worker code 69):** typing in `#q`
  narrows the shown list at once, then (≥1 word of 2+ letters, 250 ms later) asks GET /pib?q=words → every stored release
  whose title or ministry has every word (LIKE, ≤8 words, newest 300 + total; edge-cached 30 s per query; `pibSearch`).
  Results = one card per day, newest first, each with "Open day →" and the release's ministry; the date bar + stats hide
  (`body.searching`). Line under the box (`#sline`): "N releases match in all days · Only <day>" / "N on <day> · Search all
  days" (`scope`). The Ministries picker works on the results too. **AI ON (owner, 19 Dec: "build 1 to 5", Worker code 72; var PIB_AI="0" = off):**
  Only the LAST 7 DAYS are judged by the timer (owner: "rest on request", code 73): an older day shows an "Ask AI" card →
  GET /pib/judge?d= (`judgeDay`: whole day + its brief, ≤40 requested days/day, edge cache for that day dropped). (1) Haiku judges title + ministry → Important (`ai.r`), area, one-line why; the owner's TOP categories are in
  `PIB_SYSTEM`: govt spending schemes (container manufacturing, PLI), incentive/rule schemes (EPR, blending), restrictions
  (curbs on Chinese imports), big project updates (Sagarmala 2.0). Page: ONE colour, the live page's Important red
  (owner): red titles + edge, "All / Important" switch, red counts. (2) up to 4 feed tags (`ai.t`, same 108 names via
  cleanTags); tap a tag chip = search "#tag_name" over all days (server: ai LIKE '%"TAG"%'). (3) The day's brief: table
  `pib_brief` (day, b = 3-5 bullets, n), made at 6 AM IST the NEXT morning for the whole day before (owner, 22 Dec, Worker code 175; was 10 PM the same day, so later releases were in no brief); first PIB's own list for that day is read again, then the 4 days before it, 5-7 AM, one day per 10 min (`lastLook`, code 176; PIB adds releases to past dates; PIB down = brief at 7 AM anyway); releases PIB later withdraws stay on /pib; a brief of the last 7 days is remade if an Important release was first seen after it; older days once all judged (2/run); card on top of
  the day; today before it exists = small grey line "Today's brief will be written at 6 AM IST tomorrow…" (`.bnote`). A tab left on the newest day moves to a new day by itself once its first release is read (`refresh`, owner 19 Dec: instead of a refresh button). (4) Summaries: one PIB release page (PressReleasePage.aspx?PRID=, <p> text, `releaseText`) per ODD minute,
  newest Important first, Haiku 2-3 sentences → `ai.s` ("AI summary", grey); cap 300/day; a 403 stops it without
  counting; `ai.st` = failed tries (3 = give up). (5) FEEDS entry {site "PIB", section Economy, pib: true}: the hub's
  `download()` builds the RSS from D1 (`pibFeedXml`: Important releases first seen on their own day, last 36 h, time =
  first seen, description = summary/why) → normal hold/AI flow; also public at /pib/rss. Sources panel group
  "Government & regulators" (PIB, RBI, SEBI). /pib/status: important, summaries, briefs, pib_sum_error, pib_brief_error. var PIB_OFF="1" stops the reader. Test: check-pib.mjs. **Brief dot (owner, 19 Dec, code 85):** home page `pibDot()` (only on devices that opened /pib before: localStorage "pibOpened" set by pib.html, or an old "pibBriefSeen"; owner, 20 Dec: no dot for first-time visitors) asks GET /pib?brief=1 (newest day with a real brief, edge-cached 30 s) 7.5 s after opening, every 15 min, on return; blue `.rdot` on `#pibBtn` while that day > localStorage "pibBriefSeen"; tap = `pib?d=<day>#brief` (pib.html scrolls to `.brief`); pib.html sets pibBriefSeen when it shows a day's brief (storage event clears an open home page's dot). Briefs: one bullet per story with numbers, up to 14 (BRIEF_V remakes all; owner: "enough to catch up").
  **Ministry marks (owner, 20 Dec, picked look C from project files pib-ministry-marks/):** ministries have no logos of their own
  (nearly all use the national emblem), so each card badge = a small line icon per ministry (`ICONS`, `MARKS` regex rules on the
  name, first match wins; unknown = Government slate) coloured by 7 topics (CSS --g-econ/ind/nrg/infra/farm/sec/ppl, plain hex per
  theme; never red); the Ministries picker dots and search-result dots use the same topic colour (`hue`).
  Step 2 (owner liked, not built): market-relevant ones into the live feed as source "PIB" (seen-time like SEBI).
- **Instant open for /pib and /mustread (19 Dec, owner):** each keeps ONE saved copy of its newest day's answer in localStorage
  ("pibCopy" / "readsCopy", {at: IST day saved, text}; every new answer overwrites it). Opening the newest day shows it at once
  if saved today (IST), then the fetch updates it quietly (same text = no redraw). A link to another day never uses it.
- **Must read page (19 Dec, owner; docs/mustread.html at plain /mustread, Worker code 84):** analysis worth reading, NOT news.
  Part 1 = the owner's 22 shortlisted sources WITH A FEED (`READ_FEEDS` in worker/mustread.js; page-only sources + AI web
  search (Swarajya, Ramp Economics Lab) = a later part). Minute cron (`readsTick`): minute-of-day mod 30 picks ONE feed (each
  feed every 30 min; RSS + Atom, own small reader `parseReads`), new pieces → D1 table `reads` (day = IST publish day); clean-up
  rules (`skipTitle`: letters, round-ups, shopping lists, podcasts) and pieces >3 days old = state skip; then ≤2 pieces a minute:
  paywall check on the article page (`articleCheck`: JSON-LD isAccessibleForFree, 401/402, lock words + short text, ≥2,500 chars
  = free; unclear = no mark) + Claude OPUS score 0-10 (`READS_SYSTEM` = owner's ten qualities: interesting, knowledge-rich,
  eye-opening, forward-looking, trend-catching, original data, contrarian with evidence, connects the dots, expert voice,
  clarity; sees today's shown titles to avoid repeats). Stars (owner): 8+ = 3, 7-7.9 = 2, 6-6.9 = 1, <6 hidden; score stored,
  var READS_CUT "6,7,8" moves the cut-offs without re-rating. Shown as soon as rated (owner rejected a 7 PM batch). Cap 150
  ratings/day (READS_DAY_MAX); vars READS_OFF="1" stop, READS_AI="0" collect only, READS_MODEL. GET /reads?d= (edge 30 s),
  /reads?last=1 (main page dot), /reads/status (per-feed last read, AI error). Page: magazine look (owner: "stand out, it's for
  knowledge not speed"; Newsreader serif self-hosted in docs/fonts, OFL; warm paper; top pick big "01"; numbered picks; filters
  All / ★★+ / ★★★; day chips; bookmark → Notebook id "read:<id>" label "Must read"; light unless flipped, "theme:mustread").
  Readers see the name **Insights** (owner, 19 Dec; address stays /mustread, code names unchanged). Main page: coffee-cup tile `#readsBtn` "Insights" after PIB (owner picked the cup) + blue `.rdot` (SWITCHED OFF 19 Dec by owner: `READS_DOT = false` in index.html) when a pick is newer than localStorage
  "readsSeen" (also for devices that never opened it); phones ≤460 px tiles have 2 px side padding so 7 icons fit at 320/360.
  Design doc https://claude.ai/artifact/D9SaTYaAddGgFCXiQK4xYt, mockup https://claude.ai/artifact/34yuQE98b4VzPGXh74EB6E.
  **Part 2 (19 Dec night, Worker code 87; owner: "look at all live feeds' websites", "don't bother about paywall"):** 41 sources
  in READ_FEEDS + Swarajya = 42. +15 analysis/premium feeds of live-feed sites (ET Prime, BL Explainer/Data/Portfolio/Columns, BS
  Columns, CNBC-TV18 Opinion, ThePrint Opinion, The Hindu Lead/Data, FT Opinion/Big Read, Inc42 Features, Defense News Commentary,
  RBI Speeches; probe test/candidate-reads-3.json); `pay: "paid"` = locked site (ET Prime, FT) marked 🔒 when the article can't tell.
  4 listing pages (`page` = link pattern, `parsePage`): HBR, MiningVisuals, Ramp Economics Lab (ramp.com/data, owner 20 Dec), Mint Lounge (ideas/business-of-life) (Moneycontrol Opinion dropped: 403 from Cloudflare); a page's FIRST read is only a baseline (state skip, why "first"), later links count;
  their title/date come from the article page (og:title, published_time) when opened; **a piece is filed on the IST day WE FOUND it (`day`), never moved back (owner, 20 Dec: late finds under an old date are never seen); an earlier real publish date shows as a "Published 17 Dec" tag (`late()` in mustread.html)**; **a NEW source's first day keeps only pieces published that same IST day (owner, 20 Dec, code 113; meta `reads_start_<site>` = its first IST day, "-" = read before the rule; `siteStart`, `tooOld`); from day 2 the normal 3-day rule**; ANY piece whose article date is >3 days old
  is dropped there without the AI (doesn't use a turn). Slot rule: sources i, i+30 read in minute i (each every 30 min).
  Swarajya: from its Google news sitemap (swarajyamag.com/news_sitemap.xml, `sitemap: true`, `parseNewsSitemap`; the site's own
  "News Brief" label = skip why "brief"; 20 Dec, code 123: the daily AI search it had before never got its first run). `SEARCH_SOURCES` = [] now. Routine BL Portfolio columns (Index Outlook, F&O Strategy…) are skip rules. NDTV Profit Opinion dropped
  (no opinion list, no feed). Dead/unsuitable from the probe: BS premium (lifestyle), TOI editorials (2014), Inc42 Datalab (2022),
  ET sector-site opinion feeds (empty), MediaNama analysis 403, Moneycontrol opinion RSS 503.
  **Sources list on the page (owner, 20 Dec):** "Sources" chip at the end of the star filters (`#srcBtn`) opens `#srcPanel`
  (card on PC, bottom sheet ≤600 px; also the "41 sources" link in "How picks are made", and /mustread#sources): `GROUPS` in
  mustread.html (4 groups) with today's pick count per source and a lock for paywalled sites; unticking hides that source's
  picks (localStorage "readsOff", device only). check-reads #11: page list = READ_FEEDS + SEARCH_SOURCES (add new sources there).
  **Centred header (owner, 20 Dec evening, replaces the slim one-line header; friend: page didn't say what it is):** eyebrow "Insights · The daily edit" with thin lines either side and a steaming cup (3 wisps, CSS `steam`, ink colour `--body`, still under reduced motion), title "Most curated reads of the day" (yesterday: "…of yesterday"), italic `.dsub` "Hand-picked long reads from N sources. Ideas, not headlines." (N = `#nFeeds2`, link opens Sources), `#when` in small caps = date · picks · ★★★ · updated. Drafts in project files insights-header/.
  **Slim header (owner, 20 Dec, picked draft A of 4):** one line "Insights" eyebrow + serif title + `#when` (date · picks · from
  N sources link); ONE toolbar `.bar` (2 px ink line on top): day segment `#days` (newest 4 days, PC only) + `#dayBtn` ("Earlier" on PC,
  "Today · 5" on phones) opening `#dayMenu` (popover; bottom sheet ≤600 px), star segment `#filt [data-f]`, `#srcBtn` (icon only on
  phones). Stars show only the earned ones (no dim empty stars). Each star filter shows its pick count (owner, 20 Dec; switched-on sources only); ≤340 px the day button drops its chevron so "Today" fits.
  **Logos (owner, 20 Dec: "logos quality should be high"):** `LOGO` site → docs/logos/hd/<slug>.png (192 px, white tile `.ini.lg`)
  in the Sources panel, the top pick's box and each pick's meta line; missing/broken file = initials. Fetched by the "Fetch Insights
  logos" workflow (tools/fetch-icons-hd.py + tools/icon-sites-hd.json, report + contact sheet in tools/logos-hd/). BL, The Hindu,
  ET, McKinsey were enlarged by hand (sites only offer ~57 px); RBI = the old 64 px icon enlarged (site blocks GitHub).
  Test: test/check-reads.mjs (in deploy-worker.yml). No What's new line yet (ask the owner).
  **Second look on the whole article (owner, 27 Dec: "yes first one"; SIDE 45):** the first score still comes from the opening (~1,200 characters). A FREE piece (`pay` "free") that gets `WHOLE_FROM` 5.5+
  isn't shown yet: its whole text (≤20,000 characters) goes to Opus in a second batch (states `whole` → `whole2` → `batch`; `prepWhole`, `submitWhole`, `applyWhole`) and THAT score counts, up or down. Usually ~10 min later. Paywalled pieces: opening only.
  No answer in 3 h, text unreadable, or the day's limit (`WHOLE_DAY_MAX` 200, row in Limits) used up = the first score stands. Key points use the text already fetched. Var READS_WHOLE="0" = off. Test (60 pieces, $0.42; workflow "Important AI check",
  models = reads-whole-test): stars changed on 12 (9 up, 3 down), the same opening scored twice: 1 of 30. Est. ~$9 a month (AI costs → Insights → "Stars, second look").
  **Down To Earth (owner, 23 Dec; Insights only, not the live feed):** read from its news sitemap (downtoearth.org.in/news_sitemap.xml, last
  2-3 days, ~8 a day), because its RSS (/feed forwards to /stories.rss) holds only the newest 0-2 stories. Strict Haiku title check
  (`sift`); its "Daily weather tracker" and "Simply Put:" cartoons are skip rules. Group "Energy, mining, defence".
  **Industry Outlook (owner, 24 Dec; Insights only):** theindustryoutlook.com/rss.xml (~5-6 a day, times in IST, article pages readable), strict
  Haiku title check (`sift`) because much of it is plain news or filler. Same group.
  **Icons move when something new lands (owner, 21 Dec, picked option A from project files icon-animation/options.html;
  Worker code 160):** home `iconWake()` (8 s after opening, every 15 min, on return ≥2 min) asks /reads?last=1 (newest
  shown pick) and /alt?last=1 (`altLast`: when the newest month of any monthly/quarterly series was stored; daily rows and
  history fills don't count). Newer than localStorage "readsWake"/"signalsWake" → class `.wake` for 5 s: Signals line draws
  itself 3× (`.wln`, wBeat), Insights cup steams 3× (`.wst`). No dot, no colour. First check on a device only remembers.
  Phone bar slid away = waits until it's back. Reduced motion = nothing. `?last=1` asks need an Origin but aren't counted
  by the scraping guard.
  **Owner's marks (owner, 21 Dec, Worker code 161; owner marked that day's 88 1★ picks keep/drop: Opus's score did NOT
  separate them, 6.6 = 15 keep/17 drop):** admin device (docs/admin.js) gets Hide / ★ / ★★ / ★★★ (+ reason chips on Hide) and
  "Back to AI" on every shown pick → POST /ai/reads/mark {id, own, r} (`markRead`; drops this location's /reads cache) → columns
  own (0-3, null = AI) / owna / ownr. The mark wins (`SHOWN`, `starsFor`, `pickOut` adds `o`). No "below the bar" list (owner:
  too much volume). `SITE_MIN` (per-site minimum score) is EMPTY: an Economic Times ★★ rule was offered (16 of its 19 1★
dropped) and the owner declined: "I am training these models" (flags instead). Non-English titles
  skipped (`NOT_ENGLISH`). The 88 marks are seeded once (worker/reads-seed.js, meta reads_seed_21dec).
  **Learning from flags is ON (owner, 21 Dec evening, Worker code 162):** the newest 120 marks are Opus's examples
  (`teachRows`/`examplesText`), but only marks made BEFORE today's IST midnight (`dayStartIst`): a flag acts on the page at
  once and teaches the AI from the next day, so the owner can judge each day's ratings. Already-scored pieces keep their
  score. Var READS_TEACH="0" = pause. Owner was told to flag good pieces up too, not only drops. **Start moved to 23 Dec IST (owner, 21 Dec 13:14 UTC: wants time to rate 17-22 Dec first; Worker code 165):** `TEACH_FROM` "2027-01-04" (owner, 27 Dec: a week later again; was 28 Dec, before that 23 Dec) (var READS_TEACH_FROM): before that IST day no guide is written and no flags go into scoring; the first guide is written just after 12 AM IST on that day from every flag made before it. Flags still act on the page at once. Flags = one click each since 21 Dec (★ / ★★ / ★★★ + a "Hide:" button per reason + Other).
  **Taste guide (owner, 21 Dec: "it should just learn patterns", Worker code 164):** at the first tick after IST midnight
  `writeTaste` (Opus, effort medium, ≤3 tries 15 min apart, meta reads_taste_try_<day>) reads up to 400 marks made before
  that midnight (stars + reason + the AI's score) + the previous guide and writes a ≤400-word guide (`TASTE_WRITER`) into D1
  `reads_guide` (day, v; every version kept); no new marks since the last guide = no call. Scoring (`teachText`) = that guide
  + the newest `TEACH_RECENT` (20) marks, in the cached system part. Console → Content & AI → "Taste guide" (GET
  /ai/reads/guide?v=, `tasteAnswer`). Extra cost told to the owner: ~$2-4/month (was ~$5-10 with 120 raw marks). Tested and NOT live:
  `READS_SYSTEM_STRICT` (stricter 1★ wording). Earlier test of the marks as examples (then var READS_TEACH="1"):
  2-fold test on the 88 (workflow "Important AI check", models = reads-1star-test, compare = A,B,C,D): separation 0.50 (old) →
  0.61 (strict) → 0.67 (strict + marks), marks alone ~none; both pulled most ★★ picks to ★ (models = reads-top-test).
  **Search (owner, 21 Dec, Worker code 154; no AI):** GET /reads?q=words (`readsSearch`, edge-cached 30 s per query, under
  the scraping guard like all /reads) = every SHOWN pick (score ≥ cut) of every day whose title, source, note (ai.w),
  topic (ai.t) or key points (bul) hold every word (2+ letters, ≤8; LIKE), newest day first, ≤100 + total. Page: toolbar
  "Archive search" button (>600 px) / full-width "Archive search · all days" box (owner, 21 Dec: plain "Search" read like this page only) ("Archive" alone ≤700 px and 901-1100 px; the 4 day buttons now hide ≤900 px, not ≤700: they ran off the screen at 701-820 px) under the date line (phones: the toolbar has no
  room, the day button shrank to "T…") → the toolbar becomes the box + ✕ (Esc closes); results grouped by day with
  "Open day →", matches marked; save/share work on results. Test: check-reads.mjs (search checks).
  **The chain (owner, 20 Dec, Worker code 97): "read everything" + batch mode + key points for every starred piece.**
  `SWEEP_SITES` = home/section pages of all 28 live-feed sites (each page every 30 min, slot = page index mod 30 after the
  feeds; `parseSweep`: same-site links, text 30-220 chars, a path part with 3+ hyphens, `SWEEP_SKIP` photo/video/live/sport/
  lifestyle paths); a page's FIRST read is NOT a baseline since code 103 (owner, 20 Dec: 1,511 fresh links were set aside as "first"; a one-off (meta reads_first_requeue) sent those to Haiku; >3-day-old pieces are dropped when opened) (meta `reads_page_<site>|<path>` = its status line); GET /reads/status?q=words looks up any piece by title (state, why, score); links the live feed
  already gave us (D1 `items`, last 4 days: link / 6+ digit story number / title, `feedKnown`, cached 5 min) = skip "feed".
  The rest → state `sift` → Haiku (`SIFT_SYSTEM`, a bit strict, keeps when unsure; ≤40 titles a call when 15 wait or 10 min
  passed; 2,000 calls/day since code 101, owner: hundreds of sources coming) → `new` (dropped = skip "sift"). **Analysis feeds, listing pages and Swarajya too (owner, 20 Dec, code 107; var READS_SIFT_FEEDS="0" = off):** state `siftl` → Haiku with `SIFT_LENIENT` (drop only the obvious) + the feed's description; test test/ai-sift-feeds-test.mjs (workflow models=sift-feeds-test) on 276 Opus-scored pieces: 54 dropped (20% fewer Opus calls), 0 of 122 starred lost (strict prompt title-only: 4 lost). Then for ALL sources: `prepPending` opens the article (6/min) →
  `ready` (opening text in `txt`) → at minute %10 = 4 `submitScores` sends ONE Message Batch to Opus (half price; ≤100,
  cap 600/day since 20 Dec (owner; was 400); state `batch`, why = batch id; meta `reads_batches` lists open batches) → `pollBatches` every 2 min applies
  ended batches (errored = back to ready, 3 tries; open >26 h = given up). Key points: `prepPoints` fetches the whole text
  of every starred piece of the last 3 days (paid or <800 chars = bst "none") → at minute %10 = 9 `submitPoints` batch to
  SONNET (`BULLETS_SYSTEM`, 3-5 points from the article only; 250/day since 20 Dec, was 150) → `bul` (JSON) → /reads items `b`. Page shows them
  ("Key points", also on the share picture) to EVERYONE since 20 Dec (owner: "I never asked you to hide it"; `KP_ON = true`). Columns added
  on load: txt, bst (null/ready/b:<batch>/done/none/fail), full, bul. Vars: READS_BATCH="0" = old one-by-one scoring,
  READS_POINTS="0" off, READS_SIFT_MODEL / READS_SIFT_MAX / READS_POINTS_MODEL / READS_POINTS_MAX. apiClient (rate.js) has
  `batches.create/get/results`. Sources panel group "Whole sites, read in full" (names in allSources(); Mining Technology is
  both a feed and a sweep site, one row). /reads/status: points, skipped24h by reason, sweepKept, reads_page_* per page.
  FT (owner, 20 Dec: "good stories sit on FT's home page"; its pages block us): 7 FT section feeds (?format=rss: home, world,
  companies, markets, technology, climate-capital, India) as READ_FEEDS with `sift: true` = off-feed check + Haiku like the pages,
  one name "Financial Times" (code 98).
  **Fallback for sources that stop working (owner, 20 Dec: "Google News first, then AI web search"; Worker codes 123-125).**
  Any feed or sweep page failing (error or 0 links) for 1 h (meta `reads_fail_<url>` = since; a good read clears it) gets a
  news-list read (`fallback`, one per query per 30 min, status `reads_gn_<query>`, pieces filed under the failing source, title
  dedupe `newTitles` + live-feed check), else the 13:07 UTC AI web search (`searchFallbacks`, ≤5 sites/day, strict sift, status
  `reads_search_<site>`). News list = `FALLBACK` / var READS_FALLBACK: "google" (Google News RSS `gnewsUrl`/`parseGnews`: works from
  GitHub but answers Cloudflare 503 "Sorry", checked 20 Dec), "bing" (Bing News RSS `bingUrl`/`parseBing`, real link from url=,
  works from Cloudflare, but its terms say personal non-commercial use and results are "best match", hours old), "none" = AI
  search only (DEFAULT; owner picked it 20 Dec). Google News links (news.google.com) are never opened (`isGnews`). Swarajya's logo
  redone (its web-app icon was a wolf; now "#S"). (/reads/status?probe=1 was a temporary check, removed 23 Dec, code 180.)
  The 5 Google News sources added at code 123 were removed at 125: Mining.com, Indian Express, Financial Express went into
  the LIVE feed (below); Moneycontrol + ETAuto block Cloudflare everywhere (feeds, sitemaps): owner picked AI web search only
  (no Bing), so they are SEARCH_SOURCES (Insights only, page group "Found by AI search"). Moneycontrol REMOVED 21 Dec (owner, code 166): Claude's web search refuses moneycontrol.com too; owner declined workarounds (no bypassing blocks). Searched 3 times a day since code 163 (owner, 21 Dec): 04/08/13:07 UTC = 9:37 AM, 1:37 PM, 6:37 PM IST (`hourUtc` = list). Owner's rule: AI search never feeds the live feed.
  Paywalled / short pieces (owner, 20 Dec, code 99): key points from the FREE PREVIEW
  only (feed description + public opening, ≥250 chars; NEVER anything behind the paywall: owner asked, refused) → bst "prev",
  answer `bp: 1`, page label "Key points · from the free preview". Estimate given to the owner: Insights ~$20/month all in. docs/logos/toi.png keeps getting emptied by the logo workflow
  (restored 20 Dec from 1059752): check it after any logo refetch.
- **Signals page (20 Dec, owner; docs/signals.html at plain /signals, Worker code 90):
  main page (owner, 20 Dec): pulse-line tile `#signalsBtn` on PC between PIB and Insights (owner, 20 Dec 08:28: swapped, Insights last); phones: Signals took Notebook's
  place as the FIRST slot of the bottom bar, and Notebook moved up as a round icon after Search + Archive in the filter
  row (≤350 px: slimmer icons/pills so the row stays one line).** free government "alt data" on one board (owner picked design C "pulse board" from mockups
  A/B/C in project files alt-data/; name "Signals" and icon A = pulse line, sheet alt-data/signals-icons.png).
  worker/altdata.js, D1 table `alt` (series, period, value) in the archive's DB; minute cron slots: :13 CEA power
  (cea.nic.in/api/merit-india/demand-met + /generation, 2-minute data, only the last day or two exist, so power/peak/
  solar history starts on go-live), :23 Vahan year-so-far snapshot (first one each IST day kept as `vehicles_snap`;
  day count = next day's first − this day's), :33 one gst.gov.in Excel file (ewb-data-YYYY-YY.xlsx: all-India bills +
  value = within-state + outgoing; statewise_GST_collection: sheet GST_Revenue-All_India, row "Gross Revenue", TOTAL
  column found by name (5 columns a month until 2025, then 4)); current FY every 6 h, older years once back to 2018,
  own xlsx reader (zip + DecompressionStream), :43 one PPAC fuel PDF (newest flash report + Industry Consumption
  Reports, newest 20, same file uploaded twice = one read) read by Haiku as a PDF document (month + same month a year
  before; sanity limits per product; ≤12/day), :53 the daily pulse by Sonnet after 8 AM IST if a number changed
  (verdict Strong/Firm/Steady/Mixed/Soft/Weak + one line + a note per signal). Vars ALT_OFF="1" stop, ALT_AI="0" no AI,
  ALT_PDF_MODEL / ALT_PULSE_MODEL. GET /alt (edge 60 s) / /alt/status. Page: pulse card + strongest/weakest, table of
  y/y by month (6 months; blue faster / orange slower, never red; share series in points), tap a row = chart last 12
  months vs year before + AI note; phones: latest value under the name, table opens scrolled to the newest month.
  **Top section = owner's pick "H · ticker row" (20 Dec, drafts in project files alt-data/top-redesign/; code 141):** the
  pulse now has `head` (AI headline, h1) + a longer `line` (dek); the old verdict / Strongest / Weakest cards are gone; a row of
  six key numbers (`TICK`: GDP, inflation, factory output, vehicle sales, bank credit, imports; rate rows show level + "was X%",
  others y/y; colour = good (blue) or bad (orange) for the economy, `TICK` third value; tap = that row opens). `PULSE_V` in altdata.js: raise it when the prompt changes = rewritten at the next :53.
  **Monthly edition + release calendar (owner, 20 Dec: "monthly edition is the right path" + "show key releases", picked draft 2
  "release calendar" in project files alt-data/top-redesign/edition-releases.html; Worker code 144, PULSE_V 3):** the AI headline is
  written ONCE per edition month at the next :53, any hour (`editionMonth`: newest month with ≥60% of the monthly non-quarterly rows in), not daily; pulse
  stores `month`. Page: "NOVEMBER 2026 EDITION" tag (`#ed`: N of M monthly figures in · written · next edition ~mid-month), a key
  "Good / Bad for the economy" over the six numbers (owner said yes), and `#cal` under them: "Just out" (newest 5 by the day we
  stored the figure, /alt series `seen`; >5 days off the usual day = usual day with "~") and "Coming up" (next 5 by usual day;
  `REL` = [name, day of month, months after the period, good direction]; past due = "any day", >7 days = "not in yet"). Tap = row.
  Heartbeat on the Signals eyebrow icon (owner picked draft A: the line draws itself, `ebBeat`; reduced-motion = still).
  Saved copy "signalsCopy" for instant open; theme "theme:signals" (light default); in versions.json + Force update.
  **22 more series (20 Dec, owner: "too little data", picked "Add all that work"; Worker code 92):** slots :03 IEX day-ahead
  (price ₹/kWh + volume MU, `iexPoints`; today's day, tomorrow's after 2 PM IST), :08 IBJA gold/silver 999 (13/18/22 IST, PM
  rate wins), :23 also Vahan category + fuel donuts once a day (`vahanMix`, `*_snap` per kind → veh_2w/car/3w/goods, EV share),
  :28 NSE fiidiiTradeReact (fii/dii ₹ cr, evenings), :38 RBI pressreleases_rss.xml every 2 h (`rbiPoints`: WSS extract = forex
  reserves, bank credit, deposits + year-ago from the printed year change saved with `savePoints(..., keep=true)`, daily liquidity
  = −net injection), :48 one PIB release a run from our `pib` table (`PIB_KINDS` title rules → Haiku `pibFigures`: cpi, wpi, iip,
  exports, imports, rail_freight, coal + year-ago; ≤10/day). SERIES `mode`: "rate" = the figure is a yearly rate (shown as is,
  coloured by points change), "flow" = month figure coloured by sign (no y/y). All `*_snap` series are hidden from /alt.
  **MoSPI open data (20 Dec, owner shared a friend's site that uses it; Worker code 93):** api.mospi.gov.in (public GET, JSON
  {data:[…]}, no key; works from Cloudflare). Slot :18, ONE job a run by UTC hour % 6: cpi (base 2024, All India Combined:
  cpi + cpi_food), wpi (base 2022-23 index → y/y worked out), iip (General growth_rate), isp (Index of Services Production,
  month_code 1 = April, rows have no month: `ispPoint`; ≤6 missing months a run), gdp (quarterly constant-price GDP → y/y,
  stored at the quarter's last month, `q: true` = the chart line bridges the empty months), renew (MNRE "Total Power", MW → GW).
  CPI/WPI/IIP no longer come from PIB releases (PIB_KINDS = trade, rail, coal).
  **Vehicle rows = Vahan's own month counts (owner, 21 Dec, Worker code 153: a part month compared with a whole one
  looked like −65%):** Vahan updates in a daily batch, so a year-so-far snapshot is stored only when the figure rose
  (`snapIsNew`, code 151: an unchanged one made a 0 day = −100%). Once today's snapshot exists, ONE read a day of
  vahanYearWiseRegistrationComparisonChart (total + `VAHAN_SUBS` per kind, `vahanMonthPoints`) → this month = count so far
  ÷ days to yesterday (dated yesterday), month before = whole count ÷ its days (on the 15th, like the history): ONE point
  per month per row, all per day, so y/y is like for like. EV share still from the fuel donut snapshots.
  **Trading Economics checklist (20 Dec, owner shared tradingeconomics.com/india/indicators; its data is paid + no scraping,
  so it is only a list; Worker code 94):** M3 money supply from the RBI weekly extract ("Money Stock", `rbiPoints`), unemployment
  from MoSPI's monthly PLFS bulletin on PIB (PIB kind "plfs"), quarterly current account from RBI's "Developments in India's
  Balance of Payments" release in its RSS (`RBI_KINDS`, `rbiItems`, Haiku, :38 slot, shares the PIB daily cap). MoSPI's own
  RBI dataset (/api/rbi/*) and PLFS monthly API are a year stale (checked 20 Dec): don't use them. Fiscal deficit (CGA) =
  postback pages, not built; bond yields (FBIL) = captcha.
  **PMI + core industries + history fill (owner, 20 Dec, Worker code 95):** PMI (S&P Global, no official release) is read by
  Haiku from OUR archive's headlines (D1 items, text LIKE '%pmi%', 45 days, India only, `newsPmiLines`) at :58 every 3 IST
  hours, only when those headlines changed (meta alt_news_key). Page: `mid: 50` = level coloured by distance from 50. Core
  industries = PIB kind "core". One-off history (`HIST_JOBS`: pmi_mfg, pmi_services, core) at :58 other hours: Sonnet + web
  search (8 uses, tradingeconomics.com BLOCKED: owner wanted TE copied; refused, their terms forbid it) for the last 2 years,
  saved with keep=true; meta alt_hist (2 = done). Owner said he will copy missing history from TE himself: give him the gaps. Endpoints from github.com/nso-india/esankhyiki-mcp.
  Blocked sources (don't retry without a reason): Grid-India, Vidyut Pravah, ewaybillgst, FOIS, shipmin, NPCI, CWC,
  EPFO, old Vahan dashboard. Test: test/check-altdata.mjs. Real-data run: tools/altdata/real-run.mjs (workflow
  "Alt-data probe", step off). Cost: ~$1-2 once (fuel history), then ~$1/month.
- **Today's paper REMOVED (24 Dec, owner: he read every story and most weren't worth the time; "keep it in code, I might use this UI
  in future"):** page, Worker part, tests and samples are parked in `parked/paper/` (its README says what is there and how to bring it
  back); nothing there is published or run. docs/paper.html now only forwards to the live feed; /paper on the Worker = 410. No more
  Mint / ET print reading. The archive D1 keeps one edition (23 Dec) in paper_ed / paper_story. Saved Paper stories stay in
  Notebooks: that tab shows only while there are some. Radar has FIVE sources now (older Paper matches stay in its lists). Notes
  elsewhere in this file that mention a Paper tile, page or source are history; the next note describes the parked code.
- **Today's paper (20 Dec, owner; WAS docs/paper.html at plain /paper, Worker code 103; PUBLIC since 20 Dec ~14:05 UTC, owner: "open for public"; devgate removed):** Mint's MUMBAI edition only (owner: no city toggle), shown in our own design Q "swipe deck" (owner picked
  it from 19 looks A-S in project files newspaper/) + all 10 extras. worker/paper.js: minute cron from 05:00 IST reads
  Mint's public e-paper JSON (edition page `__NEXT_DATA__` → `getingRectangleObject` boxes per page → `getstorydetail`),
  ≤50 requests a minute one at a time, browser identity (owner allowed: "once a day like a normal reader"); not out = retry
  every 10 min, given up at noon; then the last 14 days once. Advert wrap pages (JACKET/FLAP), `_LAY_` boxes, teasers
  (<40 words) and repeats (a story continued inside = kept on the first page) are dropped. D1 tables `paper_ed`
  (paper, day, state wait/pages/done/none, brief, matched) + `paper_story` (h, k standfirst, by, o = opening ≤420 chars,
  w words, a = % of the printed page, p page, f, dup). We show headline + standfirst + opening ONLY; every story links to
  its e-paper page (`?date=&page=`). Haiku (2 calls/edition): `matchFeed` = same news already on our live feed in the 36 h
  before (word check → Haiku) → `f` {t seen, s site, h, l} ("On MKT Flash at 6:42 PM yesterday"), `makeBrief` = 5 lines.
  GET /paper?d= (edge 60 s), /paper/status (editions, onFeed, paper_ok/err, paper_et). **ET (owner, 20 Dec, Worker code 117+):**
  its e-paper viewer (embed-epaper.indiatimes.com, CCI "ccidist" API) gives page files only to a LOGGED-IN ET Prime subscriber
  (checked from Cloudflare: issue list public, OPS/epub 403 even with its anonymous signed cookies); never use the owner's login.
  Instead ET's PUBLIC page epaper.indiatimes.com/print_edition.cms (index,follow; Delhi Capital edition, today only, date in
  `dropdownvale=`) lists every printed story by section: h2/h3/h4/h5 heading + `.dsc` standfirst + link to the free
  economictimes.com article (`etPrint`, `readEt`: one request every 10 min from 05:00 IST until it shows today, none at noon;
  paid sections like "Reader Engagement Initiative" skipped; p = section number, a = heading size). Story link = the ET
  article. `pairPapers` (Haiku, once a day when both are in): Mint story printed by ET too gets dup "et:<id>" (deck shows it
  once, "Also in ET"). Brief = Mint's only. Page: paper switch chips "Mint N | ET N" (tap = that paper's first card), section
  chips of the paper you're on, card count per paper. Sample for tests: tools/paper/et-print-2026-12-20.html. BS = removed
  (owner: needs login). Vars PAPER_OFF="1", PAPER_AI="0", PAPER_MODEL. Page: "Today's Newspaper" masthead (serif italic between double rules; owner, 20 Dec: page never said it was a newspaper) + greeting + reading ring (read /
  saved / notes / "N days in a row"), date eyebrow = day menu, papers row (Mint N · ET N; both always shown: green check = in, red cross = no paper that day), date chip with a border, section chips (jump),
  deck: brief card → stories (page order, biggest first per page) → "finished" card; swipe right = save, left = skip, up =
  open at the publisher. **AI summaries (owner, 20 Dec: "instead of first few lines, why not add ai summary"; "Haiku for everything
  here, costs high, importance low"; Worker code 125):** Mint's whole story text (`cleanStory` → t) is kept in paper_story.txt
  ONLY until Haiku summarises it (wiped after, never served); ET = its free economictimes.com article (rate.js `fetchArticle`,
  honest UA; GitHub probe 8/8 readable, tools/paper/et-articles.txt); older rows: `prepText` re-reads ≤6 texts a minute (last 14
  days, not while an edition is being read; 2 failed tries = sst give-up, card keeps the opening). `summarise`: ≤10 stories per
  Haiku request (`SUM_SYSTEM`, 55-80 words, JSON; SKIP/"the article…" = ""), ≤400/day (meta paper_sum_<day>); answer field `s`; card
  shows "✦ AI summary" + s in place of the opening, standfirst clamped to 2 lines (`.k.ks`). /paper/status `summaries` per paper.
  **Batch mode (owner, 20 Dec: "paper comes once in the morning, process everything in batch", code 128):** `submitSums` at minute
  %10 = 6 sends everything ready as ONE Message Batch (requests of ≤10 stories, rows get sb = "<batch>|g<n>|<i>", meta
  paper_batches), `pollSums` every 2 min applies ended ones (failed request = back to waiting; >26 h = re-queued). Var
  PAPER_BATCH="0" = direct calls. PAPER_SUM="0" = off. **Prompt v2 (owner, 20 Dec: "newspaper summary: only the important points, the reader opens the full story if interested"):** `SUM_SYSTEM` asks for new facts only (numbers, decisions, what changes/next, investor meaning), no common knowledge or scene-setting; `SUM_V` change = today's + yesterday's summaries redone once (meta paper_sum_v). **Whole summary always readable (owner, 20 Dec: "just a small read more arrow"):** a summary that doesn't fit gets "Read more ›" under it → the story opens full length in `#sumBox` (headline, standfirst, whole summary, byline, Read in Mint/ET; ✕ / Esc / tap outside closes). No text shrinking. The brief card does the same (owner, 21 Dec): its 5 lines cut = "Read more ›" → `#sumBox` with all of them; dragging it shows a neutral "NEXT" label (it never saves). Computers: deck up to 540 px tall. Estimate given: ~100 stories/day ≈ $1/month at batch price.
  (owner, 20 Dec: feedback must be obvious: big ✓ SAVE / ✕ SKIP labels on the side that stays on screen,
  full by 50 px, card tinted green/brown while dragging, then a big centred badge `#did` "Saved to Notebook" / "Skipped" /
  "Opened in Mint" for ~1 s; card class `snap` (not `back`: header link class); buttons undo / skip / save / note / share; keys ← → ↑ N S U; "Up next" list. Saves = Notebook
  saved headlines id "paper:<paper>:<storyId>", label "Paper", site "Mint", dateOnly (Headlines tab); sticky note = the
  item's `note` (Caveat font, docs/fonts/caveat-latin.woff2, OFL). Reading place/read set: localStorage "paperState" (20
  days), finished days "paperDone" (streak); **both synced since 23 Dec (owner; no cloud button on /paper)**: fields `paper:<day>`
  {at: card, p, t, r: {story: ± seconds}} (newest 14 papers) + `paperDone`, COMBINED on the server and in sync.js, never newest-wins
  (`mergePaper` is in both files, keep them the same). The page writes only on a tap/swipe (`mark`, `keepPlace`); another device's place is
  followed only if this page wasn't touched for 60 s or was just returned to (`catchUp`); the last card is kept as "after:<story>",
  so ET arriving later still shows. Test: test/check-paper-sync.mjs (Playwright, local). Share: story card + "today's paper" card (brief + biggest 6). Test:
  test/check-paper.mjs (made-up Mint built from tools/paper/sample-2026-12-18.json).
  **Missing summaries fixed (22 Dec, Worker code 169, SUM_V 3):** a third of stories had none: Haiku thinks first, so max_tokens 3,000 cut
  answers off and the missing ones were stored as "" (= no summary). Now 8,000; a number missing from the answer = asked again (`retrySet`),
  only SKIP / broken-text wording (`NO_STORY`) = none; "The author argues…" is kept. Empty ones of the last 14 days redone once. Check:
  workflow "Important AI check", models = paper-batches. "Read more ›" also on cards without a summary (opens the paper's opening lines).
  **Share pictures (owner, 22 Dec):** just "MINT" / "THE ECONOMIC TIMES" · date · section: no "e-paper"/"print edition", no page numbers, no pill on a story, bottom = "Latest" left (owner, same day: empty looked bare), mktflash.in/paper right; no "Front page" (`notFront`; other sections stay). **Sharing is ADMIN-ONLY (owner, 22 Dec: "I don't want users sharing paper snippets"):** every share control here is `.adminonly` + `MKTAdmin.is()` in shareStory/sharePaper (S key too), and Notebook items "paper:…" have no Share for readers. **Share on the card (owner, 22 Dec):** labelled "Share" pill in the footer of every story, the brief card and the Read-more
  box (`SHARE()`, `.shr`); the round one under the deck stays (below the fold on laptops). Brief = the whole-paper card. A page
  using share.js must define --panel, --grey, --chip, --line, --ink or the menu is see-through (`#shareMenu` rule here). No main-page tile yet.
- **Radar (22 Dec, owner; docs/radar.html at plain /radar, Worker code 174; ADMIN ONLY for now: readers get a teaser instead, see below; later a
  paid feature):** the reader follows companies; anything new in the 6 sources (Headlines, Policy, Insights, Paper, PIB, Signals) that is about one
  or touches its business shows with a one-line reason. worker/radar.js + radar-seed.js (owner's first 17 companies, loaded once), tables `radar_*` in
  the archive's D1, minute cron `radarTick` (timetable at the top of the file), never the hub. **Opus 5.5 reads every story itself** (effort medium, 10
  stories + at most 20 companies a request (`CO_PER_REQ`; owner, 26 Dec; every design choice must also work for many users later), half-price batches sent as soon as 10 stories wait, fewer after 30 min (`plan`, meta radar_wait; owner, 22 Dec), answers may take an hour: owner fine with it); until 27 Dec it had only 3 rules, now his 13, see below (explain in one sentence;
  skip links true for nearly every company / ordinary daily moves; never say up/down). **Reasons never read as advice (owner, 22 Dec: "yes", Worker code 179):**
  `WORDING` (in the matching, "What if" and company-profile instructions): no buy/sell/hold, no price target or rating (not even a broker's), no good/bad or
  helps/hurts for the company; about the words only, never about which stories match. Same stories with/without: 18 vs 19-21 matches (workflow models =
  radar-wording, ~$0.70). "Not investment advice" stands in the footer only (the line under the title went on 24 Dec, owner: said twice). **Tell the owner about ANY change to `RADAR_SYSTEM`** (he objected
  to an unasked "be strict").
  **His 13 rules + the teaching file (owner, 27 Dec, SIDE 44): worker/radar-rules.js** holds everything the matching AI is told (`RULES`, `SHOCK`, `WORDING`, `RADAR_SYSTEM`), an exam of made-up companies and stories
  with the right answers, and a dated list of changes; Radar reads its instructions from it, so it is also what a new model gets (how to switch: top of the file). Changing a rule = `RULES_V` + a `CHANGES` line + an exam story, then workflow
  "Important AI check", models = radar-rules (~$0.65; compare = exam ~$0.15, find:words, or a new model's name), results to the owner BEFORE it goes live. The Monday guide only refines the rules, never overrules them.
  **OWNER'S PRINCIPLE FOR EVERY AI THAT JUDGES (27 Dec; Radar + Insights live, SIDE 47; live feed being tested first): the AI's own judgement comes first; what we add are only extra checks, never universal truths and never a complete list.** Our rules
  and the guides written from his marks: general checks with a reason, a pattern across several marks (never one mark), no facts about single companies (those stand in a company's description), short, and a new check should sharpen, join or replace
  an old one instead of being stacked. Radar = `RULES_V` 2 (120 real stories: 7 links instead of 5, none lost) + `GUIDE_WRITER` ≤300 words; Insights = `TASTE_WRITER` ≤400 words, a source alone never decides a score.
  **Big shocks (rule 9b):** a pandemic, war, lockdown, fallen government, crash = `all` in the answer = `radar_match` with cid 0 → card "Affects every company" on top of all three tabs, 3 days, first news and big turns only (the AI gets the
  shocks already shown, `shocksShown`); ✕ = closed on every device ("radarShockOff", synced), "Not a big shock" = marked wrong; rings both bells once, again for a turn 3+ hours later. Test: check-radar-shock.mjs. Insights = ALL pieces Opus scores (~380/day), starred or not. **Own Claude key (owner, 23 Dec):** Cloudflare secret `RADAR_ANTHROPIC_KEY` (own workspace "Radar" + monthly limit), the site's key until it exists
  (`radarClient`; /reads/status → `radarKey` own / site). **Remembered instructions (owner, 23 Dec: "yes go ahead", Worker code 181):** instructions + guide + company list
  = ONE system block with a 1-hour prompt cache (`readParams`; it must stay identical in every request, nothing that changes per request may go in it). Test: 9 of 10
  requests reused it; ~15-30% off story reading; it only pays above ~51% reuse. Measured in real use (24 Dec, midnight to 8 PM IST, 17 companies): 98% reused, $0.83 instead of $2.32 (64% less; the longer descriptions made the list ~6,400 tokens). Figures: Console AI costs / D1 `ai_use` (models = radar-cache-live only sees the site's own key). Repeats aren't read twice (`same`); Sonnet groups stories of one
  development (`group`); Opus writes each company's "what moves it" + its Signals links
  (`profile`) and "What if". New company = the Policy page once (`policyLook`, `radar_co.pol`; once per company ever, no bell), then only stories read after it was added (a new monthly Policy file is read for every company within the hour: HEAD check every 10 min, `policyTag`, code 194; waits ≤2 h for policy-highlights.json), no other look back, no tick box (owner, 23 Dec, Worker code 190). Limit $5/day (RADAR_DAY_USD);
  used up = stories wait. Marks Correct/Wrong + why (admin): wrong = gone at once; learning guide once a WEEK, Mondays from 4 Jan 2027 (`LEARN_FROM`; owner moved it from 28 Dec on 27 Dec).
  **History is kept for good (owner, 25 Dec, SIDE 16; replaces "nobody for 6 hours = deleted" of 23 Dec): old news is a bonus for whoever adds a company, never deleted.** Shared by everyone who adds it. After the last
  reader takes it off, stories are still read for it for 6 hours (`GONE_MS`, `tracked`; no bell), then no more (no AI cost). Added again later = everything shows again, reading starts from that moment, policies that came in
  meanwhile are read (`comeBack`; old versions of changed/dropped policies stay hidden then), and the stretch in between is a row in `radar_gap` → feed `cos[].gaps` → a grey line in its place on the thread and in the
  Watchlist's lines: "Not tracked 5 to 10 December" (`gapText`; under a day with times). `radar_co.since` = only companies the old rule had already emptied (`oldRule`, once): they show from there on, no line. Decided for the paid version, NOT built (with accounts + payments): places per month in rupees; a filled place can be corrected for 10 min from its first fill, then locks until 24 h after it;
  the AI starts on a never-added company only after those 10 min. Own bell (push.js subs column `x`: 1 everything, 2 only the company itself; localStorage "radarBell"; shares the browser's one push
  address with the live feed's bell). Page questions = POST /ai/radar/<feed|mark|remove|add|edit|whatif|bell>. Page: two views (News,
  Company; Events, Circle and Table went on 24 Dec, owner: don't bring a grid of sources back; on Company a row by effect stands under the sources, `#eff`, About it / Demand / Costs…, and it can put the busiest first, `radarSort`) + a **Watchlist** tab (find / add / correct / take off with Undo; ONLY the companies, A to Z, no news in it: owner, 23 Dec; one plain full-width card per company, one under another, numbered, laid out like the old list; not three side by side: owner, 24 Dec, he turned down icons, colours and small radars on them).
  **No text on the page about how Radar works inside (owner, 23 Dec: "we don't have to explain user how things work in background").**
  **Companies are PICKED, never typed in (owner, 23 Dec, Worker code 189):** docs/stocks.json = every company on NSE + BSE incl. SME (~5,600, ~127 KB zipped, biggest first; rows [issuer
  code, name, NSE symbol, BSE symbol if different, BSE number, where, other words]), made by tools/stocks/build.mjs in the "Stock list" workflow, Sundays 4 AM IST (owner, 23 Dec: not in the morning news hours); a missing or shrunken
  exchange list changes nothing. ID = first 7 characters of the ISIN (stays the same through a new name, split or new face value) = `radar_co.lid`, unique, so two readers can never
  create (and pay for) the same company twice. `syncListed` once a day takes over new names (Opus is told that night, so the description keeps the old name too), and finds a company
  whose code changed by its symbol or BSE number; one that left the exchanges stays for its followers. Corrections (names, other search words, hide) = tools/stocks/fixes.json. Foreign
  companies can't be added. A new company has no text until Opus writes it (`ready()` keeps it out of the matching until then).
  **Descriptions write and update themselves (owner, 23 Dec, Worker code 183; replaces the day's "Improve" box, code 182; owner: "the less users' friction the better"):** each company has
  ONE description (`radar_co.about`, NO word limit since code 187 (owner: "small companies 30 words, large ones more"; the AI decides, every sentence must help link news; `ABOUT_MAX` 4,000 characters is only a safety stop; first texts were ~120 words): owner read and approved the first 17, `RADAR_LONG` in radar-seed.js, loaded once; longer = more news linked, too long = weak links; page folds at 3 lines, "Read more"), shared by everyone who will ever follow it (one price per company), and it is all the matching AI knows. `review` (Opus +
  web search, `REVIEW_SYSTEM`; one search, 2 for a first text, up to 3 with suggestions; an update, never a rewrite) runs from `reviewDue` in the minute timer: a new company at once, before its moves and the Policy page
  (applied by itself); on FIXED dates, the last day of each quarter (31 Mar, 30 Jun, 30 Sep, 31 Dec, from midnight IST; the first one, 31 Dec 2026, moved once to 7 Jan 2027: `MOVED`, also in radar.html; `QUARTERS`, `lastQuarter`; owner, 23 Dec, Worker code 194: same dates for every company, a correction in between never moves them); just after midnight IST when a reader reported a mistake or 3 different people suggested something (`SUG_PEOPLE`). It also gets Radar's own
  headlines about the company since the last check. 3 tries a day. Page: "Last checked <date> · Next update <date, or tonight: feed's `soon`>" + a "Suggest a change" button (missing / wrong, 300 characters, ≤5 waiting per company; proof decides,
  not votes; the reader gets a thank-you and NO answer later: owner, 23 Dec). Tables `radar_sug`, `radar_rev` (old + new kept for good). Console → Content & AI → Radar companies: old and new side by side,
  Undo, Edit, Check now. Nothing ever waits there (owner, 23 Dec, Worker code 184: the AI's final text IS final, users' requests correct it; never push approvals to him). ~8 cents a check, up to 20 with suggestions, ~16 for a first description (workflow models = radar-review).
  **What's new is GONE (24 Dec, owner: "what's the point of what's new?", then "yes do it"), like Events and Circle before it: don't bring them back.** The only thing it did better, knowing what
  you haven't had yet, now lives in News: a line "You left here" (`.lleft`; above it = what reached your companies since you last looked) and a red number on the tab = those above the line that haven't
  been on the screen yet (`unseen`, `look`). 10 s on News = you looked, 10 min away = you left. Kept on the device ("radarLeft" {at, from, t}); how far you are goes to the other devices through sync ("radarAt", like the live feed's reading place; also "radarPer", "radarSort"; radar.html loads sync.js, no cloud button). Test: test/check-radar-place.mjs. Another site's copy isn't new, a company it hadn't reached before is.
  **Live tab (owner, 24 Dec; his own spec + his pick "Switchboard" after many drafts, project files radar/three-columns/; between Watchlist and Company; since the evening of 24 Dec it is called **News** on the page (the menu's first icon is already "Live"; key and code names stay `live` / `Live`) and every fresh opening of Radar starts on it, a reload stays where it was):** made to be
  left open on a screen, needs no taps. Left: ALL matched stories of 30 days by time, scrollable (owner, same evening): the day stays pinned on top (tap = list of days), scrolling = "reading": only the headlines move, the lines fade. **The red spot stands still** in the middle of the column with a red arrow on its left (his idea and his correction: the spot must not move, headlines land on it); whichever headline is on it turns red, on stopping it lands exactly there and is connected half a second after the last move (a clicked one at once; connecting ONLY on a click = no). **No empty space at the ends (owner, 25 Dec):** near the top and the end of the list the spot goes to the headline instead: it stands on the first story, moves down with the next few until it is in the middle, then stays; a tapped top story lights up where it is, nothing scrolls (`SL`, `spotAt`, `spot`, `landOn`); news waits behind "N new · Back to newest"; that button, 12 s on the newest story or 60 s without a touch (his number) = live again. **The right side scrolls when the companies don't fit (owner, same night):** every company keeps its reason, never "and N more"; untouched it runs down by itself so all are seen (story stays ≤ ~30 s), moved by hand = the story stays 60 s (`.lvr`, `over`, `slide`). **Phones and windows ≤760 px (owner, 24 Dec, picked "side by side, but don't cut the information" from 3 drafts, project files radar/phone-news/):** the same two scrolling sides and the same red spot, without the middle: stories left, companies right, each with its word on top, lines straight from the headline (`sm`); headline, site, name and reason are NEVER shortened there; nothing lands or connects while a finger rests on the list (`touch`), the last company can be scrolled clear of the round menu button (`FT`). Middle: ALL 18 words a story can touch; right: ONLY the lit story's companies with the reason, level with their word. A new story
  lights up when it arrives (the page asks every 2 min), else it steps through the ones on the screen every 7 s; a tap on a story / word / company stays 60 s. "Full screen" uses the whole screen and keeps it from dimming. Code: `Live` in radar.html (rests between steps). The words = `LINKS` (worker/radar.js + radar.html, keep in step): field `t` of a match, asked in one line of `RADAR_SYSTEM`
  beside `c`, which still drives colours and the effect filter; matches from before 24 Dec show the word of their channel. Test: test/check-radar-live.mjs (Playwright, local).
  Copying Screener.in's About texts was asked and turned down: its terms allow personal, non-commercial viewing only.
  **Costs moved to the Console on 26 Dec (owner; it was a tab here for a few hours): Console → AI costs → Radar.** Real tokens per job = table `radar_use` (`noteUse`, `as(client, db, t, "<job>")`; from 26 Dec; older days only per model: bulk = reading,
  Sonnet = grouping, the rest "Before the split"); `ai_use` stays the total and the daily limit's source. NEW AI JOB IN RADAR = wrap its client with `as(…)`, add it to `jobs()` and one `r(…)` in docs/console-costs.js `radarPage`. A usual month = whole days of
  the last week (since 24 Dec, `BASE_FROM`).
  **Top = owner's pick "B, big title" (22 Dec, from 3 drafts, project files radar/redesign/):** the Red sweep logo itself, no red tile (owner, 23 Dec: ink ring, turning red wedge, as in the menu) and spreading rings, "N of
  your M companies have something new today" (`todayBy`: stories from today, no Policy page, no share-price talk), big main tabs (`.vt`),
  under them the quieter row: sources with counts (`.cs`) + days (`.dt`: Today / 7 days / 30 days / All). Icon "Red sweep" = docs/menu.js + `#radarBtn` (change both).
  Same evening (owner): bell in the header beside light/dark, no Add stocks button at the top (it is in the Watchlist), Watchlist = FIRST tab (the page opens on News),
  **Top = ONE LINE on News and Company (owner, 25 Dec, picked from 4 drafts, project files radar/page-top/); the WATCHLIST keeps "B, big title" with its rings (`.hero.wl`; I had changed it too, he had me revert it: he had asked about News only):** small turning logo + Radar | the tabs | "12 of 17 have news today"; phones: tabs in a second row. The owner likes the tabs' look: keep it. The tab's name News is settled (25 Dec).
  The "What if" question bar went on 24 Dec (owner: "useless"; its Worker part is unused, don't bring it back). "Share-price talk" hidden until tapped. No cost card on the page since 24 Dec (owner: Radar has its own key; `#note` still says when the day's limit is used up or the AI fails). Costs show in Console → AI costs as "Radar". Vars RADAR_OFF, RADAR_MODEL.
  Tests: test/check-radar.mjs (deploy-worker.yml); real-AI rehearsal = workflow "Important AI check", models = radar-e2e (~$1.20).
  Later, after this works: YouTube business channels, exchange filings (owner, 22 Dec).
  **Company tab = one red thread (owner, 24 Dec evening; after radar boards and waves ("fine but not great"); drafts in project files radar/company-ideas/ + company-thread/):**
  `V.company` + `thread` / `layThread` / `pull` in radar.html. Top: one big name (tap = all companies with search, A to Z / busiest), previous / next company with news either side, one line
  "4 new today, 49 in 7 days · About it" (the period is a menu; About it = description, what moves it, Take off), a coloured bar of topics = the filter. Under it sources + days, which stay on top.
  Stories hang left and right of the thread (≤820 px: thread at the left edge), newest day first; it turns red as you scroll. **Earlier headlines** stand under a story ("Earlier in this story") and under
  a topic's last story on the newest day; a topic with nothing new still shows its last two ("Before that"). Tried and turned down: a "What it does" box, meanings beside topics, coloured thread,
  sides with a meaning, short past. Counts leave out the tracker's policies and official figures older than the period (`kept`). Policies new or changed after 24 Dec stand on the day the Policy page was
  updated, the rest come last ("Tracker"). A repaint keeps the story being read in place. Test: test/check-radar-thread.mjs (Playwright, local).
  **A group shows a real headline (owner, 25 Dec):** the newest story that was linked to THIS company, with its own headline, time and reason (the group's AI title is never shown: it isn't renewed and
  hid a story from him), the same topic word as News (`word`; colour and filter stay the channel's), and "+3 other sources" as on the live feed (`others`: other sites, each once; tap = all headlines of the group, with their site).
  **Main customers count (owner, 25 Dec, SIDE 22):** one sentence more in `RADAR_SYSTEM`; test (87 stories, twice each way, $0.72; workflow models = radar-customers): 7 / 7 links without, 10 / 9 with, all new ones Eimco's coal customers.
  **The thread = Strands (owner, 25 Dec, second round of drafts, project files radar/thread-motion2/):** eleven fine red strands drift apart between stories and are tied at each dot,
  grey below the point you have scrolled to; dots fill as the thread reaches them. `Strands` in radar.html (one canvas; it replaced `pull` and the SVG line). Turned down: moving light, ping, running lights, unrolling, string, ribbon, lightning.
  Topic words on the thread are bold (owner, 25 Dec; filled labels, pills on the thread, bigger or upright words turned down; same day they looked at simpler tops and kept this one).
  **Watchlist lines (owner, same evening):** switch "Lines" on top (localStorage "radarLines", synced, on by default) = one line per topic in each card with a dot for every story of the last 15 days,
  no headlines (`lineBox`); a tap opens the company. This is the one kind of news allowed in the Watchlist.
- **Radar teaser for readers (22 Dec, owner; docs/radar-teaser.js, Worker code 178):** the Radar icon is PUBLIC (menu.js, #radarBtn; "Red sweep", his
  pick of 8). On /radar readers get this moving teaser, devices with the Console key the real page: the script takes devgate.js's place in radar.html's <head>
  (sets MKTDevLocked, html.tzlock). It plays by itself (owner: a visitor "is not going to toggle them all", must want to wait). It opens by filling an example watchlist of 25, name by name with its dot on the radar (`intro`; owner, 22 Dec: must not look like a generic analysis of all stocks), and the radar's corner keeps saying "Your watchlist · 25 companies". The full list stays 2 s (6.5 s in all). Then 7 stories, ~5-6.6 s each (owner, 22 Dec: 2 s shorter) =
  headline + empty places ("Which of your companies feel this?") → lines draw to the companies one by one with the reasons → all 22 links light up ~3 s, then the page moves down by itself to "Six ways…" (no closing panel: the page's end has it); back up = starts again. Each page on the rim = its menu icon + name, upright, red while its story runs (`mark`; owner, 22 Dec). Thin 8-part bar under the radar = progress, not a control. The Paper source is called "Newspaper" here only (`NAME`; owner, "for now"). SLOW, only dots and lines (owner, 22 Dec: no moving red beam, no row of story buttons, no counter; "Story 1 of 7" is
  enough). Phones/tablets ≤820 px (owner, 22 Dec): ~2 s after opening the page moves by itself until radar + all companies fill the screen (`settle`; not with a finger down). Mouse over the story = pause; off screen = waits; reduced motion = still. The story panel sits UNDER the big radar, not beside it (owner: attention must not be divided); light and dark since 25 Dec (owner; was always
  dark): the header's switch, own choice "theme:radar", never flipped = the live feed's choice, else the device's; colours = `light-dark()` pairs in the script's CSS; "Premium Feature" pill beside "Under development" (owner, 22 Dec). Below: six ways a story reaches a company. Example companies only, NEVER the owner's own list. To open Radar to everyone:
  remove the script tag. Readers on /radar count in Visitors since code 178 (STATS_PAGES + fresh.js). Drafts: project files radar/teaser/.
- **Radar film on top of that preview (25 Dec, owner; docs/radar-video.js + docs/video/):** title, then the film (79 s, sound), below it the moving radar, "Six ways", the facts.
  Four files, computer / phone x dark / light, the same film to the frame: a flipped light/dark switch or a turned phone opens the other file at the same second. Starts by itself without sound;
  "Play with sound" = from the beginning; waits out of sight; data saver / less motion = waits for a tap. Phones: the round menu button is hidden only while the film runs in sight (it lay on it).
  The page no longer moves by itself on opening. New film = same names + raise `V`; made with project files radar/video/source-v3/ (films the real radar.html). About 16 MB per full view, on GitHub Pages.
  **Way back on phones (owner, 25 Dec: "no option to go to live feed"):** up to 820 px the preview's header stays at the top with "← Live feed" ("← Live" where there's no room); computers have the icon row.
  sw.js leaves .mp4 alone. Text: "Any company on NSE or BSE", never "anywhere else". Test: test/check-radar-film.mjs (Playwright, local, WebM stand-ins); the Safari check plays the real files.
- **New pages open in steps (26 Dec, owner; SIDE 37; replaces the plain gate below):** page behind devgate.js + one line in `GATED` (worker/early.js) → Console → System → "New pages": Only me / Readers I pick (approved
  chat members, by name) / Everyone; takes effect without a publish. `<script src="devgate.js" data-page="ideas" data-name="Ideas">` in <head>. Public question = GET /early?p=&k=. "Everyone" for good = remove the tag + the line, add the menu icon.
  It hides a page, it doesn't keep it secret (the code is public). Nothing is waiting now; Radar stays admin only. Test: check-early.mjs.
- **PIN for posting on X (26 Dec, owner; SIDE 37):** worker/xpin.js. Cloudflare secret `X_PIN` = six digits (never in chat or repo). Post now, Schedule and Connect X ask for it once a day per device (open until midnight IST); 5 wrong tries =
  locked until midnight, a new X_PIN opens it at once. No X_PIN = posting works without it and the Console says so. A post already scheduled goes out by itself; its text can't be changed without unscheduling.
  Downloading a backup asks for the same PIN (owner, 26 Dec, SIDE 39; `do: "link"` of /ai/backup). Making backups doesn't. Test: check-xpin.mjs.
- **Privacy page + "Delete my synced data" (26 Dec, owner; SIDE 37):** docs/privacy.html at /privacy (footers, guide, sync panel). KEEP IT TRUE: anything new that stores something about a reader, or keeps it longer, changes that page and its date.
  Sync panel → "Delete my synced data" (`MKTSync.wipe`, POST /sync {k, delete}): row gone, code never works again (410, table `sync_gone` 400 days + a note in R2 `gone/`, so a backup put back is cleaned again: `goneAgain`), all devices stop
  syncing and keep their own copy, chat membership goes too. Copies older than 8 weeks lose readers' synced rows (`stripSync`, one a night; `SYNC_DAYS`). Never write "no tracking" again: visits are counted. Test: check-privacy.mjs, check-sync, check-backup.
- **Terms, Contact, Refunds (27 Dec, owner; same look as privacy.html, all four change together):** docs/terms.html, contact.html, refunds.html. Run by the VaR logo "from India": no name, city or address (owner). Public email mkttflashed@gmail.com
  (his spelling). Refunds only says the site is free: rewrite it BEFORE the first payment. Chat complaints: confirmed in 24 h, settled in 7 days (IT Rules since Feb 2026); other answers 7 working days, data 30 days. Chat is 18+. His lawyer still reads them.
  **Last line of every page (owner, 27 Dec, look B):** "Made by VaR" + Terms Privacy Contact Refunds (`.endline`: index.html and sitefoot.js, change both; phones: links above). Archive + Notebook load sitefoot.js without data-note = only that line.
  Chat has no end: links in the rules card, a Terms + 18 line on the join form. The Archive loads 5 pages by itself, then "Load more" waits for a tap (else its end is never reached). Test: check-endline.mjs.
- **Complaints page + monthly report (2 Jan 2027, owner, after their lawyer's advice that we count as a news aggregator under the IT Rules, 2021; SIDE 54):** docs/complaints.html at /complaints (fifth link at the end of every page): the owner's NAME as Grievance
  Officer (their go; the Contact page says the same), confirm in 24 h, decide in 15 days, reports in the Ministry's format. Numbers are typed by the owner in Console → Community → Complaints report (docs/console-griev.js, worker/griev.js, D1 table `griev`, GET /complaints for
  readers), two taps. NEVER publish one by itself, not even zeros, and never for the owner. Dashboard "Needs you" reminds from the 1st, red after the 10th. What we publish must stay on record for 60 days at least. Joined a self-regulating body, or a new officer, address or X
  account = change the page AND the owner writes to the Ministry within 30 days. Test: check-griev.mjs.
- **Browser checks before every publish + "Website update" on the Dashboard (26 Dec, owner; SIDE 37):** .github/workflows/browser-tests.yml, four groups side by side, each failing check tried twice; Publish site waits for it (2-3 min longer). New
  important browser test = add it to a group. tools/publish-log.mjs notes how Publish site and Deploy worker went (D1 meta `pub:site`, `pub:worker`) → Console: a line each, red in "Needs you" with the failed check when one stops. Test: check-publog.mjs.
- **Under-development gate (20 Dec, owner: "publish new features and still review them"):** docs/devgate.js in a page's
  <head> (`<script src="devgate.js" data-name="…">`, not deferred) = readers get only an "Under development" card (nothing
  fetched: the page's script skips its loading while `window.MKTDevLocked`); devices with localStorage "adminKey" (Console
  unlocked) see the real page + an amber "only you see this" pill. Was on /signals 20 Dec; Signals PUBLIC since 20 Dec ~17:45 UTC (owner). Publish = remove the tag.
- **Share as picture (20 Dec, owner; design "B v2" picked from drafts in project files share-picture/):** a headline card
  drawn on the device (canvas, always light): red 4 px top line, white banner with logo + IMPORTANT (red) / NOTABLE (bronze)
  outline pill, SITE · date/time (IST) in caps, headline, up to 4 tags (`showTags`), AI summary box or the site's description,
  footer "Get headlines first · mktflash.in" (publishers' stories also say "Full story at …", see below). No icons. Built synchronously (toDataURL) so the share sheet stays inside the
  tap; phones = share sheet; no file share (laptops) = copied to clipboard where allowed + downloaded.
  **Publishers' stories: author + "Full story at <publisher>" (owner, 25 + 26 Dec; Worker code 202, SIDE 21):** a news or Insights card (also from Archive / Notebook) says
  "Full story at <publisher>" just above the bottom divider (`spec.story`, 15 px, `storyFoot`) and "Get headlines first · mktflash.in" under it (his own idea after three rounds of drafts, project files
  share-picture/both-footers-3/; on 25 Dec our line was left out for a day). The X picture still fits 4:5. Under the publisher's
  line "By <author>" (block `by`). PIB, RBI, SEBI (`OFFICIAL`), Policy, Signals, PIB brief keep our address. Name = field `au` on headlines (and in RAW_KEYS, Notebook saves) and column `au` of
  `reads`: from the feed (dc:creator / author), else from the article page we open ANYWAY (Highlights of Important/Notable, scoring of Insights; JSON-LD). worker/author.js: people only; desks,
  agencies, user names and the publisher's own name = no line; never guessed. No AI, no extra page visits (don't open pages just for the name), only stories from `AU_FROM` on (owner: not for
  old ones). ET mostly signs "ET Bureau" / "PTI" = publisher only. Tests: check-author.mjs, check-share-credit.mjs.
  **Share menu = layout 2 (owner, 20 Dec):** Picture | Picture + Link (caption "Read more: <link>") | Link (copies title +
  link), "SEND TO" row: WhatsApp / X / Chat (members, headlines only) / More (only where navigator.share exists).
  **One share engine for the whole site (owner, 20 Dec; plan https://claude.ai/artifact/N2QQtF1kiheMNH4KUhWo4L,
  samples project files share-picture/site-cards/):** docs/share.js = the menu (+ its CSS, injected at load) and the picture
  engine. `MKTShare.open(button, {title, link, copy?, copied?, chat?, card: () => spec})`; spec = {label {t,c,edge?,fill?},
  blocks [meta|title|tags|box|text|bullets|rows|list|verdict|stats|big|chart|gap], footL, footR, bg, name}; rich text = string
  or segments {t,w,c,i,del,ins,serif}. `headlineSpec` (live feed: index.html `headlineCard`), `storedHeadline` (Archive,
  Notebook raw items). Owner's rules: **HD, no compromise** = 1440 px wide PNG (scale 4; only a card over ~16 M pixels, the
  iPhone canvas limit, drops to 1080/720 wide) and **nothing is ever cut** (long summaries / briefs = a longer picture).
  **Insights: no Picture / Picture + Link buttons (owner, 31 Dec: "everything remains same, these 2 buttons go away"; page only):** `pics: false` in `sharePick`. The rest of the menu is unchanged; X opens its
  post box with title + link at once, on the owner's device the X card (Link + "Post for @mktFlashfeed" box) stays. Insights pieces saved in the Notebook the same (`isRead`; owner, same day).
  Where: live feed headlines; Archive results; PIB releases (`shareRelease`, "PIB · IMPORTANT" pill) + the day's brief
  (`shareBrief`, link pib?d=<day>#brief); Insights picks (`sharePick`, only in the owner's X box); Signals pulse
  (`sharePulse`) + one signal with its 12-month chart (`shareSignal`, link signals#<id> opens that row); Policy entries
  (`sharePolicy`, "Share" next to Save to Notebook, section colour, every field; link policy#p=<entry> opens it); Share is also on
  every card in What's new, Announced / Upcoming and the page's search (owner, 22 Dec; `sharePolicy(btn, key, from)`: "add:n" /
  "upd:n" = that month's change, new words marked green; "watch" = "UPCOMING" pill + next date; policy#p=<item> opens Upcoming
  for watchlist items; Removed lines have none, they are in "Share this month"); Notebook
  saved headlines (never the reader's note; saved items now keep `ai` {l,s,sv} for the card). **Owner: NO share for chat
  messages or private notes.** The menu closes on Esc, outside tap, or the page scrolling >40 px (not on inner chip rows).
  **X size (owner, 20 Dec: X cut a tall card in the post view):** the X button in the menu opens "Share on X" (Picture /
  Picture + Link / Link). X pictures are fitted to 4:5 (X's tallest uncut shape) by drawing on a wider virtual card
  (`xWidth`, smaller text, NOTHING dropped; past 3x it just gets taller), still 1440 px wide. Computers: picture copied +
  X's post box opens. Main menu has a grey note pointing X posters to the X button; plain Picture stays full length.
  Not built yet (round 4, placements to show the owner first): "Important today" digest card, this month's policy changes card.
- **Admin-only features (owner, 20 Dec: "from now on we will be adding lots of features EXCLUSIVE FOR ADMINS"):** admin = a
  device with the Console's master key (localStorage "adminKey"; never synced). docs/admin.js (loaded before share.js on the 8
  share pages) = `MKTAdmin.is()`, `MKTAdmin.call(path, body)` (POST to the Worker with the key; the Worker's adminOk is the
  real lock), `MKTAdmin.tag()` (amber "Admin" tag), class `adminonly` hidden unless html.isadmin. Build every new admin-only
  feature on it; Worker side goes under /ai/* (aiAnswer checks the key, LIMIT_ADMIN).
  **First one: suggested X post (Worker code 148; since code 158 the box lives in the Console's X queue, below):** Share → X on any card showed admins a "Suggested post" box (share.js
  `askTweet`/`paintTweet` (removed), `cardText` = the card's words) with Copy / Reject (Reject = a fresh one told what was rejected).
  POST /ai/tweet {k, card, fresh, rejected} → worker/tweet.js: OPUS 5.5 since code 149 (owner, 20 Dec; was Sonnet; var TWEET_MODEL), owner's brief: no hashtags,
  succinct/punchy/insightful, adds to the picture instead of repeating it, 2 lines; saved per card only while its text is identical (hash) and ≤12 h (owner: policies/news change; D1 x_tweet2),
  cap 200/day (var AI_TWEET_MAX, meta tweet_n_<day>); Console AI costs page "X posts". Computers (owner, 21 Dec: X opened with text only, no picture): X's website can't take a picture from another site, so the picture is
  copied first and a card says "press Ctrl+V in X's post box" with an "Open X" button (`xToast`) that opens the post box with the suggestion typed in. Phones (owner picked, 20 Dec): Share on X → Picture hands the share sheet the picture AND
  the suggestion together (Android's X fills both; an app that drops the text still has Copy). Real test 20 Dec (workflow "Important AI check", models = tweet-test):
  11 live headlines, Sonnet 188-229 chars ~$0.0024 each; Opus (code 149) 151-214 chars ~$0.0047 each, ~1.2 s, 11/11 (max_tokens 2000: at 400 Opus once left no text). Test: test/check-tweet.mjs (in deploy-worker.yml).
  **Prompt v2 = a HOOK, not a summary (owner, 21 Dec, Worker code 167):** "the image is already a summary … I need a few lines
  which attract attention, only then will they read the image". `TWEET_SYSTEM` now asks for line 1 = hook (theme framing or the
  most striking detail, lively verbs, ≤12 words) + optional line 2 = one intriguing detail, blank line between (`cleanTweet` joins
  with \n\n), and carries the owner's own 4 posts of 21 Dec (El Niño, SAF, ONGC/GRSE, Skipper) as examples. `TWEET_V` is part of
  the saved-text hash (raise it with any prompt change). Real test (tweet-test, 14 cards): 112-187 chars, ~$0.008 each (longer prompt).
  **Suggested post BACK in Share → X (owner, 21 Dec evening: "put it back"; Worker code 168):** admin devices see a "Suggested post"
  box (share.js `askTweet`/`paintTweet`/`tweetOf`, POST /ai/tweet) above "Post to @mktFlashfeed": editable (auto-height), count,
  Copy / New version (= Reject, told what was rejected). X → Picture uses it (phones: share sheet picture + text; computers: X's post
  box opens with it typed in). Send to review carries it as `text` → xQueueAdd stores it as version 1 (no second AI call). The menu
  now scrolls inside itself (max-height 100dvh − 16 px). Console X queue text box = composer card (`.xqc`: "Post text" label, grows
  with the text via `fitQ`, AI versions + count in its footer; owner: the old 3-row box "not very UI fit").
  **ONE box (owner, 21 Dec 17:45 UTC: "no need for 2 separate boxes"; page-only):** Share → X on an admin device = one
  "Post for @mktFlashfeed" box: X-sized picture, the AI post text right under it (in the old "Note to yourself" place; the
  note input is gone, `note` sent as ""), Copy / New version, Send to review (picture + text together). `paintQ` = `paintTweet`.
  **Page held still while the X card is open (owner, 21 Dec: "scrolling screen and card don't go well"):** `holdPage(true)` on
  the X button (html overflow hidden + scrollbar gap padding), released by close() or Back; the scroll-closer skips while `held`;
  wheel/swipe scroll the card only. The main share menu still closes when the page scrolls >40 px.
  **Post to X from the site (owner, 21 Dec, thread "Connecting with X"; Worker code 155):** worker/xpost.js. The owner made an
  X developer app at console.x.com for @mktFlashfeed (pay-per-use: ~$0.015 a post, ~$0.20 with a link). New X apps can't use
  OAuth 1.0a, so it is OAuth 2.0 + PKCE: Cloudflare secrets X_CLIENT_ID + X_CLIENT_SECRET; app settings "Read and write",
  "Web App, Automated App or Bot", callback https://api.mktflash.in/x/callback (var X_REDIRECT), website https://mktflash.in.
  Console → System → "X account" (`xHtml`): Connect X → POST /ai/x/connect (state + verifier in D1 meta x_oauth_pending, 15 min,
  one use) → X → GET /x/callback (public; swaps the code, keeps {access, refresh, exp, user} in D1 meta x_auth; back to
  console#x=ok|denied|expired|failed; console.html keeps the hash when it cleans the address). Access token 2 h; refreshed
  when <2 min left, X replaces the refresh token each time (keep the newest); refused refresh = "Reconnect X" (x_auth.broken).
  Posting itself = `xPost` → media/upload (JSON base64, tweet_image) + POST /2/tweets; D1 table x_posts (day, k, text,
  tweet id). Refused: links incl. bare domains (`hasLink`; cost), >280 chars, X_POST_MAX (default 50/day since 21 Dec, owner; was 20). Disconnect =
  token revoked. Test: test/check-xpost.mjs (stand-in X).
  **X review queue (owner, 21 Dec, Worker code 158; replaces the share menu's Suggested post box + direct Post):** admin
  device, Share → X → picture preview + optional note + "Send to review" (share.js `paintQ`/`sendQ`; NO AI on the page) →
  POST /ai/x/queue {k, title, link, card = `cardText`, note, image = X-sized PNG (JPEG if >4.5 MB)} → D1 x_queue (state
  wait/sched/posting/posted/rejected/failed) + x_qpic (picture in 700k-char pieces, deleted once posted/rejected); the AI
  (tweet.js brief, Opus, cap shared with AI_TWEET_MAX) writes the first text at once; the same card can't wait twice
  (409, "Send again anyway"). Console → System → **X queue** (`xqHtml`, link console#xq): picture, title, "Queued N ago" +
  "news may be old by now" after 3 h, note, "already posted in the last 24 h" warning, editable text (saved on blur,
  qedit save), AI versions 1..n (`qver`), New AI version (/ai/x/qsuggest, told every earlier version), Post now (two taps,
  /ai/x/approve), Schedule… (datetime-local + Today 3:45 PM / Tomorrow 9:00 AM; ≤14 days; minute cron `xQueueTick`
  posts one due item a minute; Cancel schedule), Reject (two taps). Dashboard "Needs you": X posts to review / didn't go
  out (/ai/x/qcount). A post stuck "posting" 10 min = failed (never re-posted by itself). Finished rows kept 30 days.
  Nothing posts by itself except what the owner scheduled.
  **PIB's daily brief joins the queue by itself (owner, 22 Dec, Worker code 177):** once the 6 AM brief is final (`briefForX` in
  pib.js, 6 AM-noon IST, meta pib_x_queued) → `xQueueBrief`: k "pib-brief:<day>", text "PIB BRIEF - 21st DECEMBER 2026" (owner's
  wording, no AI call), once per day. The Worker can't draw: the Console draws the picture when the queue is opened (`draw` in the
  list → `qDraw` → share.js `briefSpec` + `xImage`, same card as /pib's Share → /ai/x/qpicset); no Post / Schedule before that. Brief
  rewritten while waiting = drawn again. Auto-sending was discussed: it would need a picture drawn without a browser.
  **One card = title + link (`qKey`, owner, 22 Dec):** Mint stories on one printed page share a link; keyed by link alone, sending
  one marked the others "Sent for review" and the queue refused them. "Sent ✓" also clears when the menu is opened again.
  **No jump to the top on phones (owner, 21 Dec):** every Console redraw ran `scrollIntoView` on the open page's chip in
  `#ptabs`, which also scrolled the WHOLE page up to the chip row; now only the chip row scrolls sideways. X queue redraws
  also keep scrollY, pictures keep their shape while re-decoding (`qRatio`, `picHtml`), and the minute refresh redraws
  only when the queue changed (`load(true)`).
- **Phone notifications (19 Dec, owner: "shows in the notification window of phones"; options Important / Notable /
  replies, any mix; Worker code 70):** Web Push. Bell menu (`renderBellPanel`): section "In your notification panel" =
  preview card (`.npv`) + switches `pi`/`pn`/`pr` (setting "pushPrefs" {i,n,r}, device only, NOT synced) + state line
  (`.nstate`: on + "Send a test" / iPhone needs Home Screen / blocked / unsupported); section "Sounds while MKT Flash is open"
  = the old two switches (`.nopt.sm`). `pushSave` → permission (only on a tap) → `pushManager.subscribe` with GET /push/key →
  POST /push/sub {sub, i, n, r, k = chat code fingerprint when r}; all off = /push/unsub + unsubscribe. `pushRefresh` re-sends
  once a day (9 s after opening) and when chatOk changes; permission taken away = prefs cleared. Worker: `/push/*` (LIMIT_SYNC;
  the entry checks k in D1 with `memberHeaders` and adds `hlc`, never trusts the browser's) → Durable Object `Pusher`
  (binding PUSH, migration v6, worker/push.js, own SQLite: subs, sent, jobs, queue, meta). VAPID key pair made by the Pusher
  on first use and kept in its storage (no secret to set; sub = https://mktflash.in). Only real push hosts accepted
  (`pushHostOk`: FCM, Mozilla, Apple, Windows). Hub `notifySoon` (from `release()` and `applyAi()`, after the push to readers)
  → /headlines: major → i=1 devices, notable → n=1, each id once (Notable that turns Important is re-sent to i=1, same tag
  replaces it), only seen <15 min, never repeats (`g`). ChatRoom `notifyPhones` (in `add()`): reply.u / ats u → hlc via
  `users` → /chat (r=1 AND hlc). RFC 8291 aes128gcm encryption + ES256 VAPID JWT on WebCrypto; TTL 15 min headlines / 1 h chat,
  Urgency high; 404/410 = device removed; 400 sends per round, the rest via alarm. Note = title headline, body "Important ·
  Site\n<whole AI summary, ≤600 chars cut at a sentence end>" (owner, 19 Dec, code 71: "cleaner": NO big icon, only the
  badge; summary attached); a summary that arrives later (applySummary → notifySoon) re-sends once with `quiet` (sent.s,
  Urgency normal, sw: silent + no renotify, same tag replaces it); tag h-<id>, url ./?h=<id> (page `openHeadline` → goTo, address cleaned); chat url "chat".
  sw.js `push` (skips if a FOCUSED visible tab is on that page; Chrome allows that), `notificationclick` (focus + postMessage
  {type:"open"} or openWindow); badge docs/badge-96.png (white bolt, transparent). GET /push/status = counts, today's
  sent/failed/gone, last error. Test: test/check-push.mjs (decrypts with node:crypto like a phone, VAPID verify, rules; in
  deploy-worker.yml). Headless Chromium can't register real push (no Google keys): the real end-to-end check is on a phone.
- **manifest.json theme_color = the page's dark #171a1e, not the logo red (owner, 24 Dec: a red line at the very bottom of his installed app; screenshots leave it out):** Android colours its own navigation strip with it (one colour for light and dark); the page's theme-color tag doesn't reach that strip. Installed apps pick it up a day or more later, or after a reinstall.
- **Installable app (PWA)**: docs/manifest.json, icons (icon-*.png incl.
  maskable), docs/sw.js. The service worker is **network-first** (saved copy
  only when offline) and never touches the Worker's requests — keep it that
  way, or users get stale news. **Pages revalidate on every open (18 Dec, owner: "how would users know?"; sw.js
  CACHE v3):** navigations are fetched with cache:"no-cache" (a 304 if unchanged), so GitHub's 10-minute
  max-age no longer keeps an old page; tested old→new in Chromium: the next open after the new sw.js is
  installed shows the newest page. (The one open that installs it can still show the old copy.)
  **"Can't reach the website" note (`#siteDown`, 18 Dec):** the 15-min HEAD check (`pageVersion`, now 15 s
  timeout) shows it when the website itself fails (the sw then serves the saved copy); hides on success.
  **Only after 3 failures in a row (19 Dec, owner saw it while the site was up, after waking the laptop):** a failed
  check retries after 10 s and 30 s (`siteFails`, `siteRetry`), never shows while `navigator.onLine` is false, and
  while shown re-checks every 2 min. Tested locally: hidden after 1 and 2 failures, shown after the 3rd.
  Cause found: the owner's laptop ISP couldn't reach GitHub Pages while api.mktflash.in (Cloudflare) worked. The install banner shows only when Chrome
  offers install (beforeinstallprompt) or on iPhone (Share → Add to Home
  Screen); "Not now" hides it for good (installDismissed), the Aa panel
  still offers it.
- **Away card wording (owner, 23 Dec):** with only the Important/Notable switch set it says "0 new headlines in Notable (2 in total)"
  (`viewName`); other filters = "in your view". It still shows with 0 new: owner did NOT want it hidden.
- **While you were away** (`showAway`, `renderAway`): counts only stories
  published between leaving (`awayMark`) and returning (`awayBack`). The
  "All N important" button is a *temporary* filter (`awayImp`) — never touch
  the saved `impOnly` from it. Closing the card keeps the "you left here"
  marker (`#leftHere`) and clears the blue tint of its headlines (owner, 18 Dec).
  The card **hides itself** once every headline it counted has been seen
  (`awayTidy`, from the seen-timer), keeping the headline being read in place, but only after you've scrolled ≥40 px since it appeared (`awayScrolled`; owner, 19 Dec: back at the top, a card with a few headlines vanished after a second). Unread dots (`unread` set) fade after 1.2 s on screen.
  Long jumps scroll instantly (smooth scrolling 60 screens takes too long).
- **Never move the page while the owner reads.** Scrolled down (>200 px),
  new headlines go to `pending` behind the blue tab (`#more`, hangs from the date bar, flat top, round bottom, every screen;
  `placeMore` → `--more-y`; owner, 2 Jan, picked from drafts in project files new-headlines-button/: the floating pill lay on the
  Today button; notes that say "pill" mean it; the red dot on ↑ went with it;
  **also counts what was missed while away when you come back, or open the page, further down, e.g. on the pin, and has a round ✕ beside it** (his idea, same day; he picked "beside" over
  inside the tab and over shrinking by itself; `behind`, `moreOff`, `beenAtTop`, `atTop`): ✕ = gone while you read on, whatever arrives; starts afresh after the top, a break or reopening); they show on tap or when
  scrolled back near the top (<200 px, same "top" as live arrivals; was <50 until 19 Dec, owner saw the pill stay while at the top; and no pill while the away card is being prepared, `awaySorting`), marked unread (blue dot + soft blue tint, fading
  once on screen for 1.2 s; blue because red means important). `renderFeed()` keeps the headline at the top of
  the screen in place (`readingPos()`), e.g. when a copy adds "+1 more" above.
- **Timeline = order of ARRIVAL, late ones labelled (owner, 24 Dec, Worker code 196; replaces "strict publish-time order"
  and the "Arrived late" box, which never left the screen and distracted him).** `arrivedAt(it)` = `seen` when we saw it
  arrive, else its publish time; the same rule in worker.js (opening list, `?rest`, `?since`, 3-day memory) and index.html
  (`it.date`): change both together. `seen: null` (a new feed's old headlines) = publish time, never late.
  - 15 minutes or more late (`LATE_FROM`) = a small grey "32 min late" by the time (`.late`, `lateText`; tap or hover = both
    times). HOWEVER late it lands on top: owner refused a 3-hour cut-off ("it's for the user to decide if it's relevant").
    Only exception: not in the hub's database and older than its 90 days = skipped (else it would return as new forever).
  - A date-only item (SEBI) first seen 2+ days after its date: that moment, "3 days late" (`noTime` = its date has no time).
  - The hub's `published` and the Archive keep the site's own time; so do share cards and Notebook saves.
  - Measured 24 Dec: 295 of 1,159 headlines a day are 15+ min late, 155 of them NDTV Profit (~30 min, FeedBurner).
  - Same story: whichever reached us first leads; a late copy is compared as far back as its publish time asks (`regroup`).
  **Coming back**: T = when you left (`hiddenAt`/`lastSeen`); everything that reached us after T is on the away card, on top of
  the feed, tinted. **Reading down the page**: held behind the pill (`pending`), then `reveal()` puts it on top with a divider
  "▲ N new while you were reading" (`liveMark`, `#readHere`), which clears itself once seen and scrolled past (`liveTidy`).
  **One divider per spot (18 Dec, owner's screenshot):** when "you left here" and "new while you were reading" would sit on the
  same spot, only the second shows; the first comes back once that one tidies itself away. Test: check-tray.mjs #5.
  **Opening load guard**: until the Worker first answers "same" (`workerSettled`, max 60 s), arrivals from before the page
  opened are added quietly, no ⚡ figure; `settleOpening()` adds those that came after you left to the away card.
  Notes elsewhere in this file about "Arrived late" / the tray are history.
- Settings kept in the browser (`localStorage`): theme, view, impOnly,
  alerts, lastSeen, speed, installDismissed. Theme and view are applied in `<head>` (no flash).
  **Default view = "compact", shown as Normal since 24 Dec** when the reader never picked one; a saved choice wins.

## Testing (do this before every push)

```bash
node test/check-page.mjs      # page + archive page scripts have no syntax errors
node test/test-parser.mjs     # RSS reader (23 checks; picture links are no longer read, review 2.5)
node test/check-tags.mjs      # 50 real headlines → expected keyword tags; page tag list = worker/tags.js
node test/check-rate.mjs      # Important by Opus: held until final (30 s limit), caps, owner marks win
node --no-warnings test/check-feedalgo.mjs # live feed's algorithm + weekly file: nothing without the owner's yes; "page" = Playwright, 6 sizes
node test/check-group.mjs     # same-story grouping: word check, round-ups/price moves, repeat check before rating, hold
node test/check-summaries.mjs # wire summaries that repeat the headline are hidden
node test/check-archive.mjs   # archive database (D1 code on node:sqlite) = old hub search
node test/check-bundle.mjs    # Playwright, 360/412/1280: SEBI appeals bundled into one row
node test/check-tray.mjs      # Playwright, 360/412/1280: late headlines on top with their label; closing the
                              # away card clears tints; it hides once all seen without moving the page
node test/check-holidays.mjs  # market holidays: real weekdays, "Markets closed", next opening day
node test/check-trim.mjs      # long-open tab trim rule (+ check-trim-page.mjs in a browser)
node test/check-opening.mjs   # opening list + rest of the day (real Hub on node:sqlite)
node test/check-fullday.mjs   # Playwright + real Hub: nothing lost, every jump lands, page never moves
node test/check-wake.mjs      # Playwright + real Hub: a waking page gets new headlines first, then marks on older ones
node --no-warnings test/check-ownline.mjs # our own line: the publisher's description is never shown, sent or stored; two checks, Highlights win (real Hub + Rater)
node test/check-held.mjs      # a restart loses no held headline; /health sees when the AI stops (real Hub, node:sqlite)
node --no-warnings test/check-backup.mjs # nightly backup and putting it back: same rows, no login keys, which copies stay (node:sqlite)
node --no-warnings test/check-checkup.mjs # checkup reports: locked on the way, shown safely; "page" = Playwright, 6 sizes
node --no-warnings test/check-algos.mjs # version history of the AIs' instructions: saved by itself, locked on the way; "page" = Playwright, 7 sizes
node --no-warnings test/check-uptime.mjs # UptimeRobot's answer read right, its key never shown, asked at most every 2 minutes
node test/check-author.mjs    # author names: people only, from feed or article page to headline and Insights pick
node test/check-share-credit.mjs # Playwright: what share pictures say on the live feed, Archive, Notebook, Insights
node --no-warnings test/check-limits.mjs # Console → Limits: rows, warnings, stand-ins for each service; "page" = Playwright, 7 sizes
node test/check-refused.mjs   # a failing feed keeps its reason; a refusing site is asked less often, then normally again (real Hub)
node test/check-lists.mjs     # whole-site lists: sections taken, no doubles, today filled in quietly (node:sqlite)
node test/check-dateonly.mjs  # SEBI (date-only): first-seen time + past-day ones below the feed left out
node test/check-dateonly-hub.mjs # same on the real Hub (node:sqlite, made-up feeds)
node test/check-chat.mjs      # chat join requests + admin rules (node:sqlite)
node test/check-chat-room.mjs # chat room: posting rules, reports, owner controls (node:sqlite)
node test/check-pib.mjs       # PIB page: list reader, days, backfill, schedule, AI answers (node:sqlite)
node test/check-push.mjs      # phone notifications: encryption a phone can read, VAPID, who gets what
node test/check-radar.mjs     # Radar: reading, matching, marks, limit, bell (node:sqlite)
node test/check-radar-live.mjs     # Playwright: Radar's News tab, 9 screen sizes, the place you left, 70 companies, made-up matches
node test/check-costs.mjs          # Console → AI costs: sums per page and job (node:sqlite), every AI call has a job + Playwright, 6 screen sizes
node test/check-radar-shock.mjs    # Playwright: the "Affects every company" card on all three tabs, 6 screen sizes
node test/check-radar-place.mjs    # Playwright: Radar's "You left here" on two synced devices
node test/check-radar-thread.mjs   # Playwright: Radar's Company tab (thread) + Watchlist lines, 5 screen sizes, made-up matches
node test/check-radar-film.mjs     # Playwright: the film on the Radar preview: right file, sound, switch midway, nothing moves by itself
node test/check-notebook-tabs.mjs  # Playwright: Notebook tab order, removing saved policies
node test/check-notebook-export.mjs # Playwright: Notebook export: the file and text are right, menu at 6 sizes
node test/check-chat-pane.mjs      # Playwright: chat beside the feed (computers), sheet (phones); add <folder> wide|phone for half of it
node test/check-chat-switch.mjs    # Playwright: chat stays on screen from page to page
node test/check-size.mjs           # Playwright: Aa menu's four steps, top row on one line, full screen with chat, jumps
node test/check-chat-share.mjs     # Playwright: Share → Chat on every page, phones and computers
node test/check-chat-side.mjs      # Playwright: chat beside the side pages: open, close, next page, place kept
node test/check-menu-place.mjs     # Playwright: icon row in the same place on every page (computers)
node test/check-flip.mjs           # Playwright: light/dark circle on every page, quick taps, reduced motion
node test/check-source-sections.mjs # Playwright: Sources panel's sections: counts, ticks, the switch, no overflow
node --no-warnings test/check-pin.mjs # Playwright: the pin: opens on it, bar, filters, unpin, two synced devices, 6 sizes
node --no-warnings test/check-my-words.mjs # Playwright: My words: marks, only those, sizes, two synced devices
node test/check-sync-safe.mjs      # Playwright: over the daily limit of new sync codes; scripts typed as a code or hidden in synced notes never run
node --no-warnings test/check-ask.mjs # Ask the Archive: searches, sources, day's limit; "page" = the page's whole top, Playwright, 6 sizes
node test/check-servers.mjs         # Playwright: rented servers: the box on PIB, Insights, Signals, Archive; bots in the Console
node test/check-archive-human.mjs   # Playwright: the same box in the Archive after many requests, the day's limit, too many in a minute
node test/check-human.mjs           # Playwright: Cloudflare's box before a new sync code (stand-in): sizes, refused, passed, blocked script
node test/check-spell.mjs          # "Did you mean…?": right word offered, nothing far off guessed
node test/check-search-help.mjs    # Playwright: typo help on 4 pages, Trending now, 5 screen sizes
node test/check-tap.mjs            # Playwright: pressed look, ↗ and opened mark on phones; computers unchanged
node test/check-guide.mjs          # Playwright: new readers get the cards first, What's new on top only when it is new to them
node test/check-guide-stay.mjs     # Playwright: reading the guide: scrolling up and down or news coming in never moves you out of it
node test/check-totop.mjs          # Playwright: phones: ↑ straight above the menu button, joined; alone while scrolling down
node test/check-regroup.mjs        # which headlines the page folds under one story (its own regroup())
node --no-warnings test/check-griev.mjs # complaints page + monthly report; "page" = Playwright, 6 sizes
node --no-warnings test/check-privacy.mjs # Playwright: delete synced data on two devices, Privacy page
node --no-warnings test/check-early.mjs   # new pages in steps; "page" = Playwright
node --no-warnings test/check-xpin.mjs    # PIN for posting on X; "page" = Playwright
node test/check-publog.mjs         # publish line on the Dashboard; "page" = Playwright
```
- For UI: serve a copy of `docs/` locally (`python3 -m http.server`) with
  `LIVE_URL` set to "" and `test/sample-feed.json` copied in as `feed.json`
  (frozen sample, 16 Dec), and check with Playwright at 360/412/1280 px.
- This container cannot reach the news sites, workers.dev or github.io.
  Use GitHub Actions instead (trigger with `gh api ... /dispatches`):
  **Check worker** (runs on push: page, tags, reader, all 61 real feeds,
  deployed Worker), **Probe feeds** (candidate feed lists in `test/`),
  **Worker timing**, **Page startup** (real browser on the live site),
  **Safari check** (WebKit as iPhone 13, iPhone SE, desktop Safari against the
  live site: 10 checks each + screenshots pushed to the side branch
  `safari-shots`; read them with `git clone -b safari-shots`; artifact
  downloads are blocked from this container), **Peek at a URL** (raw page /
  headers / all feed titles, optional user agent e.g. Twitterbot/1.0).
  The owner can't test on an iPhone: run the Safari check after UI changes.
- A feed failing only from GitHub while the Worker reads it fine is a
  WARN, not a failure (RBI sometimes blocks GitHub's servers).
- New wrong tag reported? Fix the pattern **and** add the headline to
  `test/check-tags.mjs`.
- Phones may show a cached old page: ask the owner to reload (⋮ → ↻).

## The owner's guide (keep it up to date)

The owner wants to *learn* how the project works, not just use it.
`guide/how-it-works.html` (source) and `guide/Market-Flash-How-It-Works.pdf`
explain everything for a beginner. **With every new version, update the
guide** (affected chapters + the versions table in chapter 16), rebuild with
`node guide/build-pdf.cjs`, check the pages look right, commit both, and give
the owner a short "what changed and how it works" explainer.
The HTML is also published as a private claude.ai page for the owner:
https://claude.ai/artifact/6WUuRoVRX8JcgzR9u6Vb7u (artifact slug
`2c9b7583-4613-493d-9bb7-3d026d924388`). After changing the guide, republish
`guide/how-it-works.html` as `index.html` to that slug (publish_files with
slug + base_version from get_artifact), so the link always shows the latest.

## Saved versions

Branches `v1` … `v13`, `v14-large-concurrency`, `v15`, `v16`, `v17` (18 Dec evening: D1 archive, Notebook, sync, chat), `v18` (18 Dec night: chat WhatsApp parity, Notifications menu, Notebook notes), `v19` (18 Dec night: the AI desk: Opus Important/Notable, Sonnet/Haiku summaries, Haiku tags + same-story grouping, hold until final, teach flags + weekly guide; Worker code 52), `v20` (19 Dec evening: phone notifications, Govt. Policy Tracker /policy, PIB /pib with AI, 50 feeds / 28 sources + source logos, labelled icon row + pinned date bars, light/dark per page; Worker code 78), `v21` (20 Dec evening: Today's paper, Insights, Signals (gated), Share as picture, Haiku screen before Opus, 61 feeds / 38 sources, Console Visitors + AI costs, update dot + Force update on every page; Worker code 136), `v22` (20 Dec late evening: Signals public with monthly edition + Good/Bad numbers + release calendar, whole-site people count via Stats, Insights centred cover, Cloudflare Pages test copy; Worker code 146), `v23` (21 Dec evening: X queue + posting to @mktFlashfeed, Insights owner flags + nightly taste guide (from 23 Dec) + Archive search, scraping guard, Signals Vahan month counts, moving Insights/Signals icons, Notebook Paper tab, Console floating cards; Worker code 166), `v24` (22 Dec night: one menu on every page, pinned on computers (docs/menu.js), Radar owner-only + public teaser, "Highlights" label, Policy share Highlights, PIB brief at 6 AM + X queue, red in page icons, Paper summaries fix; Worker code 178), `v25` (26 Dec evening: live feed in order of arrival + whole-site lists, chat beside every page, Radar's News / Company tabs + film, one-box Archive + Ask, My words, backups, Limits / Spending / Checkups, privacy page, X PIN, browser checks before publishing; Worker code 203, SIDE 38) are frozen snapshots (owner may name a version: vN-name) — never commit to them.
This session cannot create tags/releases; save a version by pushing a new
branch `vN` at the current commit (and update the README first).
Owner's rule (16 Dec): never move/replace an old version; save a new vN when a
noticeable bundle of changes has built up or before something risky.

## Open items

- **"Proper database and website" CUT by the owner (26 Dec):** we have one (D1); only the Cloudflare move and a users' database are left.
- **Owner's safety setup (17 Dec):** Hostinger domain lock ON; Cloudflare WAF
  rate-limiting rule "Flood Guard" (free plan's 1 rule: URI path starts with "/"
  = all proxied traffic, i.e. only api.mktflash.in; 100 requests / 10 s per IP →
  block 10 s); budget alert $10 to the owner's Gmail (auto-created; spend limits
  deliberately NOT enabled); UptimeRobot free: HTTP monitors on www.mktflash.in
  and https://api.mktflash.in/?since=2099-01-01T00:00:00Z every 5 min (keyword
  monitors are paid). **Health address (18 Dec, review 2.2, code 19):** `GET
  /health` → 200 `{"ok":true,…}` or **503** with `problems`: no new headline
  (newest `seen`) for >30 min 7am–midnight IST on weekdays, >60 min weekends,
  >120 min midnight–7am (real gaps measured: ≤8 min by day, ≤~1 h at night), or
  a feed failing continuously >60 min (`failedSince` in feedState). Test-only vars
  HEALTH_LIMIT_MIN / HEALTH_FAIL_MIN. The owner's 2nd UptimeRobot monitor should
  point at https://api.mktflash.in/health. Owner chose NOT to show a "sources not
  responding" note to readers ("that's the creator's job").
  2FA on all accounts: owner will do last.
- **Budget phones are not the audience (owner, 17 Dec):** don't spend effort on
  cheap-phone smoothness (the ~1.7 s redraw of ~800 headlines); keep testing at
  360/412/1280 px for layout as usual.
- **Market holidays**: all ten weekday ones of 2027 are in `HOLIDAYS` (docs/index.html; owner, 26 Dec, from Zerodha's calendar). Next: 2028's, out around
  late December 2027. Diwali, 29 Oct 2027, counts as closed; its Muhurat session isn't shown (time not announced yet). Test: check-holidays.mjs (runs before publishing).
- **Speed review (3.6/3.6a/3.6b) and /stats check (3.7): cut by the owner (18 Dec)**,
  not relevant now. Don't bring them up unless asked. (NDTV Profit still comes via
  FeedBurner, ~30 min lag; the ⚡ summary measures publishers' RSS delay, not ours.)
- **Free and open for everyone (owner's decision, 16 Dec): no login, no paid
  subscriptions.** Discussed and dropped: Cloudflare Access (email code /
  Google login allow-list), shared password, Razorpay subscriptions (owner was
  told publishers' RSS terms are usually personal/non-commercial, so charging
  would need content rights first; and AI bullish/bearish insight could touch
  SEBI advice rules).
- **Domain mktflash.in** (bought 16 Dec at Hostinger, 3 years, auto-renew;
  nameservers andy/colette.ns.cloudflare.com; DNS: 4 GitHub Pages A records on
  @ + CNAME www → vedansh-hub.github.io, all "DNS only"). Live since 16 Dec:
  docs/CNAME + HTTPS enforced (owner ticked it); Worker custom domain
  api.mktflash.in (proxied, created by wrangler deploy); workers.dev closed.
- **Live chat: BUILT 18 Dec as the invite-only chat (see "Invite-only chat" above); the 16 Dec draft below is history, not the plan.** Proposed
  defaults, not yet approved: 💬 bubble bottom-right (side panel on laptop,
  full-screen sheet on phone); nickname#tag on first send; pinned rule "Market
  talk only, no buy/sell tips, not investment advice"; "Discuss" quotes a
  headline; text only, 280 chars, links blocked; slow mode 1 msg/10 s; auto-block
  phone numbers, Telegram/WhatsApp invites, "target ₹", "sure-shot/multibagger",
  bad words (EN + Hindi/Hinglish); report button (3 reports = hidden for
  review); last 200 messages kept 3 days; private admin link (secret key as a
  Cloudflare secret): delete, block device, slow mode, reports, master off
  switch. Separate "Chat" Durable Object (never touch the headline hub),
  connected only after headlines load. Owner was told: per-device blocking can
  be dodged; sign-in later if it grows; the owner must remove unlawful content
  when told (India IT rules). The alternative offered: headline reactions only.
- Ideas the owner liked but hasn't scheduled: watchlist, AI bullish/bearish
  insight (headline first, insight after),
  alerts with the tab closed, Telegram alerts.
- Skipped feeds and why: Moneycontrol (all 18 RSS feeds frozen at Apr 2024 or older, re-checked 16 Dec, list in test/candidate-feeds-moneycontrol.json; its news sitemap /news/news-sitemap.xml IS live, headlines + exact times, no summaries, 865 KB, mixed topics; owner: leave it), Financial
  Express (403), Zee Business (404), NSE announcements (only 3 items),
  CNBC-TV18 web stories (slideshows), PIB as an RSS feed (always Hindi, no dates; the English releases page is read instead for /pib since 19 Dec),
  ET Commodities (rarely updated), ThePrint Economy (newest ~20 h old),
  Indian Express (403), Hindustan Times (owner: skip).
