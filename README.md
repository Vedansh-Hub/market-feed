# MKT Flash (Market Flash)

A live, flash-style news feed for Indian markets. Headlines from 76 feeds
across 38 sources, newest first, with exact times in IST.

**New to the project?** Read the beginner's guide:
[guide/Market-Flash-How-It-Works.pdf](guide/Market-Flash-How-It-Works.pdf).

**Live site:** https://mktflash.in/ (news feed served by the Worker at https://api.mktflash.in/)

## Features

**Speed**
- Headlines from CNBC-TV18, Economic Times, Livemint, Business Standard,
  Hindu BusinessLine, The Hindu, Business Today, Times of India, CNBC (US),
  Financial Times (India page), NDTV Profit, RBI and SEBI, plus industry news
  from ET's sector sites (EnergyWorld, BFSI, Infra, Realty, Retail,
  Telecom, Pharma), Mercom India, Inc42, ThePrint (Economy), Mining Technology, ET Now, PV Magazine India and MediaNama, industry trade sites (Renewable Watch, Powerline,
  T&D India, Indian Infrastructure, India Mining Review, ETGovernment, Defense News), Mining.com,
  Indian Express and Financial Express (its news sitemap), plus the government's important PIB press
  releases (76 feeds, 38 sources; each source's logo in the Sources picker). 15 of the 76 are the complete story lists
  (sitemaps) that ET, Mint, Business Standard and others publish for search engines, so every business section is covered
- Each site's breaking feed is read every 30 seconds, the others once a minute (1 AM to 6 AM in India: every 3 and
  5 minutes), and new headlines are pushed to the page at once, so one reaches you within about a minute of appearing in a
  site's RSS feed (a green **Live** badge shows it's working)
- Fresh start: the latest headlines come straight from the Worker (~0.6 s);
  the saved history fills in older ones, and is shown first only if the
  Worker is slow, labelled "Showing saved headlines from …"
- **⚡ Speed labels**: each live headline shows how long after its publish
  time it reached you, with a per-source speed summary at the bottom
- Light on data: a check with nothing new is 32 bytes
- Cloudflare Workers Paid plan: the Worker reads every feed in one go, so
  even a freshly woken Worker answers with the complete list
- Reading undisturbed: scrolled down, new headlines wait behind a blue
  "↑ 3 new headlines" pill (tap it or scroll up); the page never jumps
- Late headlines: the feed runs in the order headlines reach MKT Flash, so a new one is always
  on top; one that comes 15 minutes or more after its publish time says "32 min late" (tap = both times)

**Finding what matters**
- **Important** news in red and **Notable** news in bronze, judged by Claude Opus (the old keyword rules are gone),
  with an **All · Important · Notable** switch counting every one on the feed (3 days). The owner can teach it from their own
  devices (two flags per headline, admin only); their marks win and become examples for Opus, and Opus rewrites
  its own "importance guide" once a week from what it learned, so a future model inherits the knowledge.
- **Shown once final:** a new headline is held for a moment while its AI work runs (repeat check, rating, tags,
  summary) and appears once, complete; plain ones in ~1-2 s, red ones in ~4-10 s, never more than 30 s
  (anything unfinished then goes out as it is and updates live).
- **The line under a headline** is our own (Claude Haiku, checked by code and by a second Haiku), never the publisher's description
- **Highlights** (AI-written summaries) under Important (Claude Sonnet, 3-5 sentences) and Notable (Claude Haiku, 2-3 sentences) headlines.
- **Same story, shown once:** when several sites report the same event, Claude Haiku folds the copies under the first
  headline ("+3 sources"); a repeat is checked before it is rated, so it never costs a rating or sounds an alert.
- Topic tags picked by Claude Haiku from the headline: 108 tags (the original 70 plus 38 specific ones
  such as STEEL, SOLAR, EV, PSU BANKS, GST, FRAUD) and any commodity as **COMMODITY - NAME**, up to 4,
  most specific first, in 7 colour groups: company events, policy & economy, indices & market, global,
  commodities, money flows, sectors (keyword tags fill in when the AI isn't available)
- Sections: Markets, Economy, Commodities, Forex, Business, Tech, India, Regulators
  (rupee/forex headlines have their own Forex section, like Commodities)
- Topic and source pickers (coloured chips, several at once, search); the nine biggest sources open into their
  sections, which can be switched off one by one
- **Search**: every word, in any order, in the headline, summary, Highlights and tags, on every page; "Did you mean…?"
  for typos and **Trending now** under the empty search box (no AI)
- **My words**: follow words, companies or names; headlines with one are marked, or show only those (synced, no AI)
- **Kept off the feed**: sports, entertainment and party politics with nothing in them for investors go to the Archive only
- The same story from several sources is shown once, under the source that
  delivered it first ("+2 more" lists the others and how much later)
- "While you were away": a catch-up card (time away, the important headlines,
  most-covered topics, market open/close), unread dots, a "you left here"
  divider with a jump button, and a temporary important-only view; the tab
  title counts new important headlines while you are on another tab
- Bell = **Notifications** menu: **phone notifications** (Web Push, in the phone's notification panel even with
  MKT Flash closed) for Important and/or Notable headlines and chat replies/@mentions, any mix, with the Highlights
  attached; plus sounds for important news and replies while the page is open

**Archive**
- An **Archive** button next to the search box opens a separate, simpler
  page: the last 365 days of headlines up to the moment you tapped it, with one
  search box (searches the whole archive), newest first, no live updates
- The archive has its own database (Cloudflare D1), so searching never slows the
  live feed; one "All dates" menu (today, yesterday, months with their days as a small calendar, own dates) and
  pinned month/day headings help find your way through a year of results
- **Ask the Archive** (owner only for now): a question in plain words; Claude Haiku searches our own headlines and
  answers only from them, with links to the articles

**Government pages**
- **Govt. Policy Tracker** (mktflash.in/policy): the owner's monthly tracker of Indian government policy and the
  listed companies it touches: All policies, What's new this month (word-level changes), Upcoming, Index;
  any entry shares as a picture with plain-word Highlights (written once per monthly file by Claude Opus)
- **PIB** (mktflash.in/pib): the government's daily press releases (Press Information Bureau), by ministry, back
  to mid-September 2026; one search box over every day; Claude Haiku marks the market-relevant ones in red with
  tags, short summaries and a daily brief, written at 6 AM the next morning after a last look at the finished day
  (last 7 days automatically, older days on request); important ones
  go into the live feed as source "PIB"

**More pages**
- **One menu on every page** (docs/menu.js): the icon row at the same spot on computers, always in view while you scroll, a round button in the bottom
  middle on phones; pages open in the same tab and the live feed keeps your place
- **Radar** (mktflash.in/radar): follow companies; Claude Opus reads every story from the five sources (Headlines, Policy,
  Insights, PIB, Signals) and says in one line why it touches them. Tabs: Watchlist, News (made to be left open on a
  screen) and Company (one red thread of stories). Readers see a short film and a self-playing preview with
  example companies; the working page is owner-only for now
- **Insights** (mktflash.in/mustread): the day's best analysis from 70+ feeds and whole sites; Claude Haiku
  filters, Claude Opus scores (★ to ★★★, half-price batches), Claude Sonnet writes key points; Archive search over
  every day's picks; the owner's star/hide flags teach Opus through a nightly taste guide (from 4 Jan 2027)
- **Signals** (mktflash.in/signals): the economy's pulse from free government data
  (power, vehicles, GST, e-way bills, fuel, RBI, MoSPI, trade, PMI): a monthly edition with an AI headline,
  six key numbers marked Good / Bad, and a release calendar (Just out / Coming up)
- **Share as picture** on every page: a high-quality card of the headline / release / pick / chart, never cut; publishers'
  stories name the author and say "Full story at …" above our own line
- **Posting to X** (owner only): Share → X sends a card to the Console's X queue; Claude Opus writes the post,
  the owner posts now, schedules or rejects (no links, max 50 a day; a six-digit PIN once a day per device); PIB's daily
  brief joins the queue by itself each morning
- **Console** (mktflash.in/console, owner only): dashboard, visitors, AI desk, AI costs page by page and job by job,
  Insights taste guide, Radar companies, headlines kept off the feed, X queue and X account, chat members and reports, Force update;
  under System also **Limits** (every service's limit, credit and end date, UptimeRobot), **Spending**, **Backups**, **Checkups** and **New pages**
- **Nightly backups** of everything to private Cloudflare R2 storage (7 days, 8 weeks, 12 months), with an alert and a restore tool
- **Privacy** (mktflash.in/privacy): what is stored and for how long; "Delete my synced data" in the sync panel
- **Scraping guard**: bulk data (Archive, PIB, Insights, Signals) answers only our own pages, with a daily
  Archive allowance per home and Cloudflare's "are you human" box after many requests or before a new sync code;
  robots.txt blocks AI-training crawlers

**Notebook, sync and chat**
- A **bookmark** on every headline saves it to the **Notebook** (mktflash.in/notebook)
  — add your own **notes** to saved headlines or write notes of your own, put **labels** on them, and search/filter it all;
  tabs Notes / Headlines / PIB / Policy / Insights; saved headlines keep their Important/Notable mark and Highlights;
  **Export** as a spreadsheet or copied text
- **Sync**: one private code (no login, no email) keeps your Notebook, settings and
  reading place the same on all your devices, instantly; the cloud button on every
  page shows the state (green check = synced, red cross = not synced) and opens the sync panel
- **Chat** (mktflash.in/chat): one invite-only room; anyone can read, approved readers
  post under a private chat name (replies, reactions, @mentions, polls, search, 30 days of history) (ask to join by DM to @mktFlashfeed on X); the sync code
  is the chat's login. It opens beside any page on computers and slides up over the live feed on phones; approved members can share into it from every page
- **? "How MKT Flash works"** (after the bell): explains every button and label, with a What's new box

**Comfort**
- Market status in IST ("Markets open", "Markets closed", "Pre-open", "Closing session"; times and holidays in the tooltip)
- **Aa**: Normal, Compact, Highlights or Headlines only (up to ~10 headlines per
  laptop screen)
- Light / dark mode switch (follows the device until you choose); each side page (Archive, Notebook, Chat,
  Policy, PIB, Insights, Signals) has its own switch and remembers its own choice
- Labelled icon row (Search, Archive, Notebook and the other pages); on computers the Categories / Sources
  filters sit in the same row; each day's date bar stays pinned while you scroll
- **Installable as an app** (no app store): an icon on the home screen, full
  screen, opens offline with the last saved headlines
- Designed for phones and desktop alike; bottom sheets on phones
- Share and bookmark buttons on every headline; search words highlighted;
  back-to-top button; "Market ⚡FLASH" logo and lightning-bolt app icon

## How it works

```
  76 feeds ──────▶  Cloudflare Worker + "hub" (worker/worker.js)
                    keeps 90 days of headlines in its own database,
                    reads fast feeds every 30 s (others 1 min), records when
                    each headline was first seen
                        │  pushes new headlines instantly (live connection)
                        ▼
                    Web page (docs/)   ── if the connection drops: checks every 3 s

  saved copy (GET /saved) ◀── the Worker's timer every 10 min: the opening list
                     headlines, used only if the hub can't answer
```

**The AI steps (Worker code 52).** Each new headline, before it is shown:
1. A free word check (worker/group.js) looks for earlier headlines from other sites (24 h) sharing uncommon words.
2. If there are any, **Claude Haiku** decides whether it is the same event; a repeat folds under the earliest
   headline ("+N sources") and stops there (no rating, no summary, no alert sound).
3. **Claude Haiku** screens it and picks its tags (worker/tags.js); clearly routine ones (~half) stop there. Sports,
   entertainment and party politics with nothing in them for investors (asked twice) go to the Archive only, not the feed. The rest
   go to **Claude Opus**, which rates them Important (red), Notable (bronze) or normal (worker/rate.js).
4. Red ones get a 3-5 sentence summary by **Claude Sonnet** from the article; bronze ones 2-3 sentences by **Claude Haiku**.

The AI runs in its own Cloudflare Durable Object ("Rater"), so the feed hub never waits on it beyond the 30 s limit; if the
AI is down, headlines go out plain at once. Daily caps keep spending safe (ratings 2,500, repeat checks 1,500, tags 3,000,
red summaries 80, bronze summaries 400). Estimated cost at ~800 headlines a day: ~$60-80 a month all in (estimates from tests).
The owner's marks (D1 table `ai_teach`) and Opus's weekly importance guide (D1 table `ai_guide`, readable in the Console → Importance guide)
are kept on our side, so switching models keeps what it learned.

- **`worker/worker.js`**: the feed list and the RSS reader. Runs on
  Cloudflare as the live source. Feeds marked `fast: true` (each site's
  breaking feed) are read every 30 seconds, the others once a minute (`feedPace`). It skips
  re-reading feeds that haven't changed, to stay within Cloudflare's free
  limits. Each answer carries a short version code: the page sends it back
  (`?v=`) and gets `{"same":true}` if nothing changed, or asks only for
  headlines after a time (`?since=`).
- **Saved copy** (`Saved` in worker/worker.js, `GET /saved`): every 10 minutes
  Cloudflare's timer stores the opening list (newest 300 + Important and Notable of 3 days) in a separate small store.
  If the hub can't answer, the page shows these, labelled with their age, and
  **Delayed**. (Until 16 Dec this was GitHub's 30-minute job writing
  `docs/feed.json`; GitHub kept skipping its schedule, so it was retired.)
- **`docs/index.html`**: the whole web page, served by GitHub Pages.

## The guide

`guide/` holds a beginner-friendly explainer of the whole project (tools,
backend, page, code map, testing, glossary): `how-it-works.html` is the
source, `Market-Flash-How-It-Works.pdf` the readable copy. The HTML also reads well
in a browser (phone or desktop). It is updated
with each version: edit the HTML, run `node guide/build-pdf.cjs`, commit both.

## Versions

Each version is saved as a branch (`v1` … `v13`, `v14-large-concurrency`, `v15`, `v16`, `v17`, `v18`, `v19`, `v20`, `v21`, `v22`, `v23`, `v24`, `v25`) that never changes.

| Version | Highlights |
|---|---|
| v1 | RSS fetcher, page, history robot, first Worker, 8 sources |
| v2 | Speed: only-new answers, checks every 3 s, ⚡ speed labels |
| v3 | Merged stories, market status, tags in colour groups, Commodities, views, light/dark |
| v4 | Installable app, 12 sources / 29 feeds, Sources panel, search highlight, new logo |
| v5 | RBI time fix, Important only as a points score (incl. trade announcements), the guide |
| v6 | Instant push from a shared hub (Workers Paid), first-seen clock; catch-up card, "Arrived late" tray, "new while you were reading" divider, page never jumps, restart detection, guide dark mode |
| v7 | 30-day searchable archive, ET Forex + ET Industry feeds (31), Forex section, hub restarts itself on new code |
| v8 | **MKT FLASH** on its own domain (mktflash.in, Worker at api.mktflash.in); live people count; security (only our site may use the feed, per-address limits, live-connection caps, page security rule, 2 s edge cache); saved copy on Cloudflare replaces GitHub's job; Compact by default; new-headlines pill beside search |
| v9 | Refresh button with a blue "new version" dot; archive keeps 90 days; Financial Times India feed (32 feeds, 13 sources); figure-of-speech "war" no longer tagged Geopolitics; Peek tool for checking feeds |
| v10 | Fonts served from mktflash.in (no Google, smaller, same look); people count only while Live ("–" until known); phone status row fits in every state (clock without "IST" on narrow phones) |
| v11 | Heartbeat watchdog: backup check every 10 min instead of every minute (~10x fewer requests per reader); a silently dead connection is noticed and recovered within about a minute |
| v12 | Launch version: X/WhatsApp preview card (og-image.png + sharing tags), "Not investment advice" line, "Made by VaR ↗" (logo-style, links to X), tighter laptop top bar |
| v13 | Safari check (WebKit as iPhone 13 / iPhone SE / desktop Safari) + iPhone fix (huge Share icon in the Aa menu); refresh dot only for real site changes (page content or Worker version), not for notes/tests |
| v14-large-concurrency | Ready for 10,000 readers at once (stress-tested: all connected, headlines to everyone in under 1 s); re-stamped stories keep their original time; Hub stress test |
| v15 | Review fixes: "Powell" tagged US FED only with Fed context; wire summaries that repeat the headline hidden; same-company deal stories worded differently merged (archive-checked); notes and Worker comments up to date |
| v16 | Reliability: each feed pushed as soon as it arrives with an 8 s limit (a stuck site can no longer stop all news); `/health` for the uptime monitor (news stopped / source failing); offline copy of the latest headlines on the device; test-gated publishing; no unused picture links (~12% smaller download); feed timing stats at `/stats` |
| v17 | Archive in its own database (Cloudflare D1, a year of headlines, fast search, month/day buttons, date range, address mktflash.in/archive); **Notebook** (bookmark headlines); **sync** with one private code, no login (Notebook, settings and reading place on all devices, instantly; cloud button + sync panel on every page); **invite-only chat** at mktflash.in/chat (private names, owner's /admin page, approval alert, messenger look with replies, reactions, delete own, people-here count, $STOCK chips); "How MKT Flash works" guide with What's new (ⓘ button); sections in an "All ▾" dropdown; short market status; SEBI appeal filings folded into one row; long-open tabs trimmed to ~1,000 headlines; instant return from Archive/Notebook; feed works on the http:// fallback some providers force |
| v18 | Chat like WhatsApp: any-emoji reactions floating on the bubble, emoji picker, typing indicator, edit own message, star, share, swipe to reply, @mentions, pin, admin daily poll, chat search, slow mode, welcome card, 30 days of history; one Share menu on headlines (Copy / Share in chat / WhatsApp / X); **Notifications** menu on the bell (Important headlines, replies and mentions in chat; MKT Flash's own sound only, no pop-ups); tidier admin page (one-line rows, ⋯ menu, search); **Notebook notes**: notes on saved headlines, your own notes as coloured Keep-style cards (pin, colours), labels, search, Saved headlines / Notes tabs, edits sync |
| v19 | **The AI desk**: Important (red) and Notable (bronze) judged by Claude Opus against the owner's definition (keyword rules deleted), switch All · Important N · Notable N; **AI summaries** under red (Sonnet, 3-5 sentences) and bronze (Haiku, 2-3) headlines; **tags by Haiku** (the 70 kept + 38 specific ones, most specific first); **same story shown once**: Haiku folds repeats from other sites under the first headline ("+N sources"), repeats never rated; **shown once final**: a new headline is held (max 30 s) until all AI work is done; owner's teach flags on admin devices + an importance guide Opus rewrites weekly; ~$60-80/month estimated |
| v20 | **Phone notifications** (Web Push: Important / Notable / chat replies in the notification panel, AI summary attached); **Govt. Policy Tracker** page (/policy, monthly); **PIB** press releases page (/pib: by ministry, AI-marked important ones, summaries, daily brief, search over every day; important ones into the live feed); **15 more sources, 18 more feeds** (ET Now, 7 ET industry sites, Mercom, PV Magazine, Inc42, MediaNama, ThePrint, Mining Technology, PIB; more BusinessLine and BS feeds: 50 feeds, 28 sources) with source logos; new top: labelled icon row, filters beside the icons on computers, pinned date bars, focus hint; light/dark per side page |
| v21 | **Today's paper** (Mint + ET swipe deck with AI summaries); **Insights** (best analysis of the day: Haiku filter, Opus stars in half-price batches, Sonnet key points); **Signals** (economy pulse from government data, behind the under-development gate); **Share as picture** everywhere; AI cost cuts (Haiku screen before Opus, 60 web searches/day); 10 more sources (76 feeds, 38 sources); Console: new layout, Visitors, AI costs; update dot + Force update on every page; two icon groups, Categories pill; Worker code 136 |
| v22 | **Signals public** with a new top: monthly AI edition (headline + why), six key numbers Good / Bad, release calendar (Just out / Coming up), guessed rows removed; **people count = everyone on the whole site**, each browser once, counted by Stats (not the headline hub); Insights centred cover "The daily edit"; test copy on Cloudflare Pages (mktflash.pages.dev, nothing switched); Worker code 146 |
| v23 | **Posting to X** from the Console (X queue: Opus writes the post, owner posts / schedules / rejects; Connect X with OAuth 2.0); **Insights**: owner's one-click star/hide flags, nightly taste guide the AI learns from (from 23 Dec), Archive search over every day, Moneycontrol removed; **scraping guard** (bulk data only for our pages, Archive daily allowance, heavy users in the Console, robots.txt); Signals vehicle rows from Vahan's month counts; icons move when new Insights / Signals land; Notebook Paper tab + Important marks on saved headlines; Console floating-card look with folding groups and light/dark; What's new box repaired; Worker code 166 |
| v24 | **One menu on every page** (icon row in the same place on computers and fixed while scrolling, round button in the bottom middle on phones, same tab, Chat last); a red piece in every page icon, open page marked by a short red line; **Radar**: owner-only working page (Opus matches six sources to the followed companies, marks, own bell, watchlist, $5/day limit) + a public self-playing preview; "AI summary" renamed **Highlights** everywhere; **Policy** share on every card with plain-word Highlights; **PIB** brief at 6 AM the next morning after a last look, new month picker, days with 100+ releases fixed, brief joins the X queue; **Paper** missing summaries fixed, sharing owner-only; Notebook opens on Notes, bookmark removes saved policies; guide + install cards side by side for new readers; X posts written as hooks, in the share menu again; Insights learning starts 28 Dec; Worker code 178 |
| v25 | **Live feed**: runs in order of arrival with "32 min late" labels, a full day + 3 days of Important / Notable in two quick steps, every business section of the big sites (15 whole-site lists), sections in the Sources panel, sports / party politics kept off, one search rule everywhere, "Did you mean…?", Trending now, **My words**; **chat** beside every page on computers and as a sheet on phones, Share → Chat on every page; Aa menu in four steps; light/dark opens as a circle; **Archive** with one box and one dates menu, **Ask the Archive** (owner only); Notebook **Export**; **Radar** rebuilt: News tab, Company thread, company list of NSE + BSE, self-updating descriptions, public film; share pictures name the author + "Full story at"; Today's paper removed (parked); **safety**: nightly backups, human check, privacy page + delete synced data, X PIN, Limits / Spending / Checkups / UptimeRobot in the Console, AI costs job by job, new pages in steps, browser checks before every publish; NSE holidays 2027; Worker code 203, SIDE 38 |

## Adding or removing a feed

1. Edit the `FEEDS` list at the top of `worker/worker.js`.
2. Push. GitHub's **Check worker** run tests every feed.
3. GitHub's **Deploy worker** workflow deploys it to Cloudflare after the
   tests pass (it needs the `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`
   repository secrets; without them, paste `worker/worker.js` into the
   Cloudflare dashboard instead).

To try candidate feeds first, list them in a JSON file under `test/` and run
**Actions → Probe feeds → Run workflow** with that file.

## Checks

GitHub runs these automatically:

| Workflow | When | What |
|---|---|---|
| Check worker | every code change | Page script, tag / importance / summary / reader tests, every real feed, the deployed Worker (incl. security) |
| Deploy worker | Worker code changes | Tests, then deploys `worker/worker.js` to Cloudflare and checks it |
| Publish site | page changes | Fast tests, then **Browser tests** (real browser, four groups), then puts `docs/` live |
| Backup restore test | by hand | Practice run: puts a nightly backup back into an empty database and compares |
| Stock list | Sundays, 4 AM IST | Refreshes the list of NSE + BSE companies for Radar |
| Page startup | by hand | Opens mktflash.in in a real browser: start-up timing, archive, installable |
| Safari check | by hand | WebKit (Safari's engine) as iPhone 13, iPhone SE and desktop Safari; screenshots on branch `safari-shots` |
| Hub stress test | by hand | Real Worker code on GitHub's machine with 1,000–10,000 simulated readers |
| Important AI check | by hand | Runs the AI jobs on real headlines with the real API key (ratings, tags, summaries, same-story grouping) and writes a report |
| Policy highlights | a new monthly policy file | Claude Opus writes the share-card Highlights for new or changed entries only |
| Merge check | by hand | Lists every company-deal merge on real archive headlines, for review |
| Probe feeds | by hand | Tests a list of candidate feeds |
| Peek at a URL | by hand | Shows a page / headers / feed titles as GitHub's servers see them |
| Worker timing | by hand | Measures how fast the Worker answers |

(The old "Update feed" job, which saved a history file every 30 minutes, was retired on 16 Dec: the Worker's "saved copy" does that now.)

A failed check emails the repository owner. A feed that fails only from
GitHub's servers (while the live Worker reads it fine) is shown as a warning.

## Run it on your own computer

```bash
node test/check-page.mjs         # page script syntax
node test/test-parser.mjs        # reader tests
node test/check-tags.mjs         # topic tags on real headlines
node test/check-rate.mjs         # Important by Claude Opus (rater + hub, held until final)
node test/check-group.mjs        # same-story grouping and the repeat check
npx serve docs                   # open the page at http://localhost:3000
# offline test: copy docs/ elsewhere, set LIVE_URL = "" in index.html and
# copy test/sample-feed.json in as feed.json
```

## Content

Headlines and summaries belong to their publishers. Each item links to the
original article. Feeds are used for personal reading; check each publisher's
RSS terms before any public or commercial use.
