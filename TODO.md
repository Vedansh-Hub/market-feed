# MKT Flash — action list

The owner's numbered task list (kept up to date by Claude). Refer to tasks by
number, e.g. "do 2.11". ~~Struck through~~ = done. Last updated 18 Dec 2026.
Background on everything is in CLAUDE.md; latest saved version: **v16**.

## 1. Owner's tasks
- ~~1.1~~ → moved to **8. Later**
- ~~1.2 Domain lock for mktflash.in~~ ✅ (was already on at Hostinger)
- ~~1.3 Cloudflare flood guard (rate-limiting rule)~~ ✅
- ~~1.4 Cloudflare budget alert~~ ✅ ($10, emails the owner)
- ~~1.5 Uptime monitors (UptimeRobot)~~ ✅ (website + `api.mktflash.in/health`)
- ~~1.6 Post on X~~ (cut)

## 2. Fable's review
- ~~2.1 Slow feeds held up all headlines~~ ✅ (8 s limit per feed, each feed pushed as it arrives; code 18)
- ~~2.2 Silent failures~~ ✅ (`/health` for the uptime monitor; no note shown to readers, owner's choice)
- ~~2.3 Bracket bug in the live check~~ ✅
- ~~2.4~~ → moved to **8. Later**
- ~~2.5 Stop sending unused picture links~~ ✅ (~12% smaller opening download)
- ~~2.6 Offline: keep the last headlines on the device~~ ✅ (option A)
- ~~2.7 Test-gated publishing~~ ✅ (Pages source = GitHub Actions)
- **2.8** (next: owner chose to do it in the next session) Plan only: move archive search out of the live hub (own store and/or search index); ask before building
- ~~2.9 Cap headlines kept in a long-open tab (~1,000), pointing older ones to the Archive~~ ✅ (trimmed at the top or in the background; unread / Arrived late / away card kept)
- ~~2.10~~ → moved to **8. Later**
- ~~2.11 Pin cloudflare/wrangler-action to an exact commit~~ ✅ (v3.15.0 + Wrangler 4.175.0)
- ~~2.12 Fix two stale lines in CLAUDE.md~~ ✅

## 3. Housekeeping
- ~~3.1 Save v15~~ ✅
- ~~3.2~~ → moved to **8. Later**
- ~~3.3~~ → moved to **8. Later**
- ~~3.4~~ → moved to **8. Later**
- ~~3.5~~ → moved to **8. Later**
- ~~3.6 Speed review after a trading day (with 3.6a, 3.6b)~~ (cut, owner 18 Dec)
- ~~3.7 Check `/stats` during market hours~~ (cut, owner 18 Dec)
- ~~3.8 Save v16~~ ✅
- **3.9** Every 3 months (next: mid-March 2027), or if a Worker deploy fails: check for a newer
  deploy tool (cloudflare/wrangler-action, now v3.15.0) and Wrangler (now 4.175.0); update the pinned
  versions in .github/workflows/deploy-worker.yml, deploy, confirm the live check passes (see 2.11)

## 4. Feature ideas (whenever)
- **4.1** Telegram channel auto-posting Important headlines
- **4.2** Phone alerts with the app closed
- **4.3** Watchlist (+ company filings for watched stocks)
- **4.4** Bookmarks (saved on the device)
- **4.5** Market calendar
- **4.6** Trending now
- **4.7** Share as image
- **4.8** Live chat (planned, on hold; plan in CLAUDE.md)
- ~~4.9~~ → moved to **8. Later**

## 5. Optional improvements
- **5.1** Faster first opening (newest ~150 headlines first, then the rest)
- **5.2** Code structure: split the big page file, small build step (overlaps 2.10)

## 6. Long-term
- **6.1** Move to a proper database and website (owner's plan)

## 7. Decided and closed (don't reopen unless the owner asks)
- Budget-phone smoothness (not the audience) · hiding off-topic stories by link path ·
  Moneycontrol · logins / paid subscriptions · BREAKING label ·
  "sources not responding" note for readers · page-refresh guard (GitHub absorbs it)

## 8. Later
(One list of everything parked for later, the owner's own tasks included.)
- **1.1** (owner) 2FA on Gmail, GitHub, Cloudflare, Hostinger
- **2.4** More wrong tags: "Fed up…" (US FED), "wins gold" (GOLD), "SBI sanctions ₹500 crore loan"
  and "FSSAI sanctions prosecution" (GEOPOLITICS), "Budget carrier Akasa" (BUDGET & TAX),
  "…patent expiry…" (F&O), "Paddy yields hit by rain" (BONDS), "NCB seizes drugs" (PHARMA),
  "Global cloud band… monsoon" (TECH & AI). Fix the rule and add each to test/check-tags.mjs.
- **2.10** Tests for duplicate-merging (regroup) and market status; move TOPICS / SCORE_RULES into their own file loaded by the page and the tests
- **3.2** Re-run the Merge check once the archive holds a few weeks of data
- **3.3** After posting on X, check the preview card shows
- **3.4** (owner, 1 min) Delete leftover branches `hub-upgrade`, `dedup-rule` on GitHub: both are fully in main, safe to delete. GitHub → Branches → bin icon. (This chat could not: deleting is blocked for it.)
- **3.5** Add NSE 2027 holidays to HOLIDAYS once published
- **4.9** Web analytics: count unique visitors (the site counts none today; the people icon is only "right now").
  Options (owner to choose when we do it):
  (a) **own count of unique devices** (Claude's pick): a random anonymous code kept in the browser, sent to the
  hub only AFTER headlines load; private Worker address showing devices per day / week / month; no cookies
  from other companies, nothing personal; phone + laptop = 2, cleared browser = new device; counts from go-live only.
  (b) **Cloudflare Web Analytics** (free): needs a tracking script on the page (+ CSP change), sends data to
  Cloudflare's server, gives visits / page views but not truly unique people.
  Until then: Cloudflare dashboard → mktflash.in → Analytics & Logs → Traffic → "Unique visitors" (rough:
  counts internet addresses, not people; includes UptimeRobot and GitHub checks).
