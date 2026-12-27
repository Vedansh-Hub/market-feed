# MKT Flash — action list

The owner's numbered task list (kept up to date by Claude). Refer to tasks by
number, e.g. "do 1.1". Done and crossed-off tasks are removed (git history keeps
them); the list was renumbered on 18 Dec 2026. Last updated 26 Dec 2026 (evening).
The owner's day-to-day list with its own, newer numbers is the project thread "What's left"; if he says a number, it's from there.
Background on everything is in CLAUDE.md; latest saved version: **v25** (26 Dec, evening); next will be v26.

## 1. Now
- ~~**1.1** Move archive search out of the live hub (Cloudflare D1 + trigram search); archive keeps 365 days; new Archive page (month/day buttons, date range, pinned headings, clean address mktflash.in/archive)~~ ✅ live 18 Dec
  - **1.1a** (about 2 weeks after it's live) Cut the hub's own archive to ~14 days (D1 keeps the 365)
  Plan: https://claude.ai/artifact/LiSbRkdVCX8YSHR3qXZEhg

## 2. Feature ideas (whenever)
- ~~**2.1** Telegram channel auto-posting Important headlines~~ cut by the owner, 26 Dec
- ~~**2.2** Phone alerts with the app closed~~ ✅ 19 Dec: phone notifications (Important / Notable / chat replies) in the bell menu
- **2.3** ~~Watchlist~~ ✅ 22 Dec as **Radar** (/radar): works for the owner only, readers see a preview. Later: exchange filings, YouTube business channels; opening it to readers = 4.17
- ~~**2.4** Bookmarks~~ ✅ live 18 Dec as the Notebook, with sync across devices
- ~~**2.5** Market calendar~~ cut by the owner, 26 Dec
- ~~**2.6** Trending now~~ ✅ 26 Dec: under the live feed's empty search box, top 5 stories by number of publishers; same day "Did you mean…?" for typos in searches
- ~~**2.7** Share as image~~ ✅ 20 Dec: Share as picture on every page (Picture / Picture + Link / Link, X-sized pictures)
- ~~**2.8** Invite-only chat~~ ✅ live 18 Dec (mktflash.in/chat, admin at /admin, chat button on the main page, messenger look)
- ~~**2.9** Important headlines rebuilt with AI~~ ✅ live 18 Dec night: Claude Opus rates Important (red) / Notable (bronze), keyword rules deleted, owner's teach flags + weekly self-written importance guide; Sonnet/Haiku summaries; Haiku tags (108 + COMMODITY - X); Haiku same-story grouping before the rating; each headline held until final (max 30 s). ~$60-80/month estimated.
- **2.10** More AI extras: briefs, ~~archive Q&A~~ ✅ 26 Dec "Ask the Archive" (Haiku, admin only until the owner opens it) (why-it-matters = the summaries and finer tags are done, see 2.9)
- ~~**2.11** Chat join requests approved by Claude Haiku~~ cut by the owner, 26 Dec
- ~~**2.14** Post share cards to @mktFlashfeed~~ ✅ 21 Dec: Console X queue (Opus writes, owner posts / schedules / rejects), Worker code 158
- ~~**2.12** Notebook watchlist words matched with Claude Haiku (owner's idea): you list words/companies, Haiku spots matching headlines, not only exact words~~ DONE 26 Dec as "My words" on the live feed: exact words, no AI (owner)
- ~~**2.15** Notebook export~~ ✅ 26 Dec: spreadsheet file or copied as text, this tab or the whole Notebook
- **2.13** ~~Signals page (/signals)~~ LIVE 20 Dec (Worker code 90; PUBLIC since ~17:45 UTC with the monthly edition, six Good/Bad numbers and release calendar, code 144-146; button last on PC, first in the phone bar; Notebook up next to Archive). More sources: cut by the owner, 26 Dec

## 3. Optional improvements
- ~~**3.1** Faster first opening~~ ✅ 24 Dec: newest 300 + Important / Notable first, then the rest of the day
- **3.2** Code structure: split the big page file, small build step (overlaps 4.4)

## 4. Later
- ~~**4.1** (owner) 2FA on Gmail, GitHub, Cloudflare, Hostinger~~ ✅ owner, 21 Dec
- ~~**4.2** Delete leftover branches `hub-upgrade`, `dedup-rule` on GitHub~~ ✅ both are gone (26 Dec)
- ~~**4.3** More wrong tags~~ ✅ 26 Dec: the nine word rules corrected (they only show on copies folded under a story), and the AI's US FED tag is taken off US FDA / Trump / Congress stories (`fixTags`)
- **4.4** Tests for duplicate-merging (regroup) and market status; move TOPICS into their own file loaded by the page and the tests
- **4.5** Re-run the Merge check once the archive holds a few weeks of data
- **4.6** After posting on X, check the preview card shows
- ~~**4.7** Add NSE 2027 holidays~~ ✅ 26 Dec: ten dates added; 2028's come out around late December 2027
- ~~**4.8** Web analytics~~ ✅ 20 Dec: Console → Visitors (option (a), own count of anonymous devices; live per page, daily devices/new/opens/sources, 7/30 days)
  - old notes: count unique visitors (the site counts none today; the people icon is only "right now").
  Options (owner to choose when we do it):
  (a) **own count of unique devices** (Claude's pick): a random anonymous code kept in the browser, sent to the
  hub only AFTER headlines load; private Worker address showing devices per day / week / month; no cookies
  from other companies, nothing personal; phone + laptop = 2, cleared browser = new device; counts from go-live only.
  (b) **Cloudflare Web Analytics** (free): needs a tracking script on the page (+ CSP change), sends data to
  Cloudflare's server, gives visits / page views but not truly unique people.
  Until then: Cloudflare dashboard → mktflash.in → Analytics & Logs → Traffic → "Unique visitors" (rough:
  counts internet addresses, not people; includes UptimeRobot and GitHub checks).
- ~~**4.9** (owner) Check the second UptimeRobot monitor points at https://api.mktflash.in/health~~ ✅ confirmed 26 Dec
- **4.10** (IN PROGRESS 20 Dec, "Migration to Cloudflare" thread) Move page hosting from GitHub Pages to Cloudflare Pages (some Indian internet providers block GitHub Pages: the owner's laptop on one provider couldn't open mktflash.in on 18 Dec while api.mktflash.in worked). Test address first (mktflash.pages.dev, open it on the blocked connection), then the owner adds mktflash.in as a custom domain in the Cloudflare dashboard; undo = put back the 4 GitHub A records.

- **4.11** Release system: a staging copy, releases after market close, feature switches, one-tap rollback (owner: "later")
- ~~**4.12** Delete worker/opus-1000.js~~ ✅ removed 19 Dec (Worker code 68)
- **4.14** (owner, when ready) Use for mktflash.com (bought 21 Dec): suggested = forward .com → .in, with the Cloudflare move (4.10)
- **4.15** Insights: after 2-3 weeks of the nightly taste guide (first one 4 Jan IST, moved from 23 and 28 Dec), consider writing it weekly instead of daily (owner agreed to revisit)
- **4.16** Scraping: Cloudflare Bot Fight Mode / "block AI bots" after the Cloudflare move; ~~a tighter Archive limit~~ ✅ 26 Dec: 300 requests a day per home, "are you human" after every 50 (Turnstile keys in, switched on 26 Dec)
- **4.13** (early Jan) Compare real AI spend (/admin, Anthropic bill) with the ~$60-80/month estimate; check grouping links on busy market days
- **4.17** Before Radar opens to paying users (owner, 22 Dec: "keep a note of this"): (a) its own database (today it shares the
  archive's D1, which answers one request at a time); (b) its own timer, apart from the other pages' minute jobs; (c) its own AI key +
  spending limit; (d) a watchlist, marks and notifications per user (today only the owner's list, `who = 'admin'`); then load-test it.
  AI cost follows the number of DIFFERENT companies, not users (estimates: 600 ≈ $32/day in groups of 20; the $5/day limit is hit at about 60-70);
  (e) before opening: the same real stories in groups of 10, 20 and 60 companies, count the good links each finds (under $5; owner, 26 Dec: later, 20 until then)
- **4.18** Radar's paid plan (owner's rules, 23 Dec; build together with reader accounts + payments): readers buy PLACES, priced in rupees per
  place per month; add / delete freely, but a filled place can only be changed for 10 minutes after it was first filled (corrections don't restart
  the 10 minutes), then it is locked until 24 h after it was filled, then the same again; the AI starts on a never-added company only after
  those 10 minutes; a removed company (its map and history) is no longer visible to that reader; whoever adds a company sees all we have on it

- ~~**4.19** PIN for posting on X, new pages in steps, privacy page + delete synced data, browser checks before publishing~~ done 26 Dec (owner's part: Cloudflare secret `X_PIN`, six digits)

## 5. Long-term
- ~~**5.1** Move to a proper database and website~~ cut by the owner, 26 Dec: the Archive has had its own database since 18 Dec; what's left is 4.10 (move to Cloudflare) and a users' database

## Decided and closed (don't reopen unless the owner asks)
- Budget-phone smoothness (not the audience) · hiding off-topic stories by link path ·
  Moneycontrol · logins / paid subscriptions · BREAKING label ·
  "sources not responding" note for readers · page-refresh guard (GitHub absorbs it) ·
  speed review and /stats check (cut 18 Dec)
- Every 3 months (next 15 Mar 2027) Claude checks the pinned deploy tool (reminder set; not on this list).
