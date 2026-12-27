/* Console → Content & AI → AI costs (owner, 26 Dec: "each page's analytics, what's happening, what model is used, just like what
   we did for radar"; the Costs tab of the Radar page moved here). One tab per page: every AI job in plain words, when it runs,
   which model, what it really cost, day by day, and a calculator for other models. Figures: GET /ai/costs (worker/aijobs.js).
   window.MKTCosts.show(box, answer) draws it; it keeps the open tab, the currency and the calculator to itself. */
(() => {
  const RS = 93, SLOT = 300; // rupees a dollar; what a Radar slot sells for
  const DS = [1.3, 2.6, 0.1]; // DeepSeek V4 Pro at a US host (DeepInfra, page of 16 Nov 2026): input, output, remembered input, $ per million tokens
  const LIVEX = 1.15; // Radar asked within 15 minutes = more, smaller requests (assumption)
  const MODEL = { "claude-opus-5-5": "Opus 5.5", "claude-sonnet-5-5": "Sonnet 5.5", "claude-haiku-5-5": "Haiku 5.5", deepseek: "DeepSeek V4 Pro" };
  const mname = m => MODEL[m] || String(m).replace(/^claude-/, "");
  const NAME = { all: "All pages", live: "Live feed", insights: "Insights", pib: "PIB", signals: "Signals", x: "X posts", archive: "Archive", radar: "Radar", tests: "Test Runs" };
  const SAY = {
    live: "A new headline waits while these run, 30 seconds at most, and then shows once, finished.",
    insights: "From thousands of titles a day to the few pieces worth reading. Nobody waits for these, so the big jobs run in bulk at half price.",
    pib: "Goes through every government press release of the day.",
    signals: "Almost all figures come straight from official files, without AI. These jobs read the ones that only exist as text.",
    x: "Runs only when you ask for it.",
    archive: "Two short steps for each question typed on the Archive page. Finding the headlines in between costs nothing.",
    radar: "Checks every new story against the companies in your Watchlist.",
  };
  // [what it's called, what it does, when it runs, {x, per: price shown for x runs; plus: a line under the model; rare: not every day; calc: in the calculator; bulk: could run in bulk}]
  const JOB = {
    live: {
      group: ["Repeat check", "Is it the same news as an earlier headline? Then it folds under that one and skips all the steps below", "For every new headline that shares words with an earlier one", { x: 100, per: "for 100 headlines", calc: 1 }],
      screen: ["First look and tags", "Drops routine headlines, gives up to 4 tags, keeps sport and party politics off the feed", "For every new headline that isn't a repeat", { x: 100, per: "for 100 headlines", calc: 1 }],
      rate: ["Important or Notable", "Decides with the live feed algorithm: the base and the lessons from your marks", "For the headlines the first look passes on", { x: 100, per: "for 100 headlines", calc: 1 }],
      red: ["Highlights, Important", "3 to 5 sentences from the article", "Right after a headline is rated Important", { per: "for one headline", plus: "web search if the article can't be opened", calc: 1 }],
      short: ["Highlights, Notable", "2 or 3 sentences from the article", "Right after a headline is rated Notable", { x: 100, per: "for 100 headlines", plus: "web search if the article can't be opened", calc: 1 }],
      line: ["Line under the headline", "Says the publisher's description in our own words", "For every new headline that isn't a repeat and has a description. Asked again if the check refuses it", { x: 100, per: "for 100 lines", calc: 1 }],
      linecheck: ["Second look at the line", "Compares the line with the original: anything added or changed? Refused twice, only the headline shows", "Right after each line", { x: 100, per: "for 100 lines", calc: 1 }],
      tag: ["Tags on their own", "The backup for the first look", "Only when the first look gave no answer", { x: 100, per: "for 100 headlines", rare: 1 }],
      guide: ["Weekly lessons", "Turns your new marks into proposed lessons, which wait for your yes", "Mondays, if there are new marks, or when you ask for it", { per: "for one week", rare: 1 }],
      guidetry: ["Trying the lessons out", "Judges your new marks and 40 ordinary headlines again with the proposed lessons, so you see what would change", "Right after the weekly lessons are written", { x: 100, per: "for 100 headlines", rare: 1 }],
    },
    insights: {
      sift: ["Title check", "Drops the obvious misses before anything is opened", "When 15 titles wait, or after 10 minutes", { per: "for up to 40 titles", calc: 1, bulk: 1 }],
      score: ["Stars", "Scores each piece from 0 to 10 on its opening. 6 or more goes on the page", "Sent every 10 minutes. Answers take minutes, sometimes longer", { x: 100, per: "for 100 pieces", calc: 1, bulk: 1 }],
      whole: ["Stars, second look", "Reads the whole article when it is free and its opening scored 5.5 or more. This score counts", "Within 10 minutes of the first score", { x: 100, per: "for 100 pieces", calc: 1, bulk: 1 }],
      points: ["Key points", "3 to 5 points from each piece that got a star", "Sent every 10 minutes, once the article is read", { x: 100, per: "for 100 pieces", calc: 1, bulk: 1 }],
      search: ["AI web search", "Finds new pieces on sites that block us or stopped working", "At 9:37 AM, 1:37 PM and 6:37 PM", { per: "for one search", plus: "web search" }],
      taste: ["Taste guide", "Learns from the stars you give and the picks you hide", "Every night, if there are new flags", { per: "for one night", rare: 1 }],
    },
    pib: {
      judge: ["Important or not", "Marks what matters to investors, gives the reason and the tags", "Within minutes of new releases. Older days when a reader taps Ask AI", { per: "for up to 20 releases" }],
      sum: ["Highlights", "2 or 3 sentences for each Important release", "One release every 2 minutes, while any wait", { x: 100, per: "for 100 releases" }],
      brief: ["The day's brief", "One line per story of the day before", "At 6 AM. Again if an Important release comes in late", { per: "for one brief" }],
    },
    signals: {
      edition: ["Monthly edition", "The headline on top and a note for each row", "Once a month, when most figures of that month are in", { per: "for one edition", rare: 1 }],
      figures: ["Figures from press releases", "Takes the number out of a PIB or RBI release (trade, rail, coal, jobs…)", "Looks every hour, asks only when there is a new one", { per: "for one release", rare: 1 }],
      fuel: ["Fuel reports", "Reads petrol, diesel, jet fuel and LPG sales from the ministry's PDF", "Looks every hour, asks only when there is a new one", { per: "for one report", rare: 1 }],
      pmi: ["PMI", "Reads the figure from our own headlines", "Looks every 3 hours, asks only when there are new PMI headlines", { per: "for one look", rare: 1 }],
      hist: ["Missing history", "Finds older months of PMI and core industries", "Once per series", { per: "for one series", plus: "web search", rare: 1 }],
    },
    x: { tweet: ["Suggested post", "The lines above a share picture", "When you open Share → X, or ask for a new version", { per: "for one post" }] },
    archive: { askplan: ["Understand the question", "Turns it into a few searches of the Archive", "When a question is asked", { x: 100, per: "for 100 questions" }], ask: ["Answer", "Reads up to 100 headlines and answers from them", "Right after, if headlines were found", { x: 100, per: "for 100 questions" }] },
  };
  // Older answers that can't be told apart any more.
  const OLD = { live: ["Haiku jobs, before the split", "Repeat check, first look and Notable highlights together"], insights: ["Smaller jobs, before the split", "Title check and web search together"], pib: ["All jobs, before the split", ""], signals: ["All jobs, before the split", ""], radar: ["Before the split", "Descriptions and what moves the companies, together"] };
  const TESTED = { // what real tests said about another model for a job
    rate: { "claude-sonnet-5-5": "Tested on 1,000 headlines: Sonnet marked 207 Important where Opus marked 170.", "claude-haiku-5-5": "Tested on 1,000 headlines: Haiku marked 342 Important where Opus marked 170." },
    points: { "claude-haiku-5-5": "Tested on 15 articles: fewer numbers and 2 or 3 doubtful facts." },
    red: { "claude-opus-5-5": "Opus did this job until 18 Dec." }, radar: { "claude-sonnet-5-5": "Tested on 22 Dec: about as many good links, but 28 weak ones where Opus had 2." },
  };

  // Tests run on GitHub, by the name their workflow gives them: [what it's called, the page it was for, what it tried]
  const TEST = {
    "live-only": ["Is the AI answering?", "live", "One headline, one answer"],
    "summary-check": ["Highlights on real headlines", "live", "Reads the articles and writes the Highlights of Important headlines"],
    "red-summaries": ["Highlights of Important, Sonnet and Opus", "live", "The same headlines written by both"],
    "notable-summaries": ["Highlights of Notable headlines", "live", "Which model writes them well enough"],
    "notable-missing": ["Notable headlines without Highlights", "live", "Why they had none"],
    "why-no-summary": ["Why Highlights were missing", "live", "Follows single headlines step by step"],
    "tags-proposal": ["A new list of tags", "live", "Opus proposes tags from real headlines"],
    "tags-test": ["Tags by Opus", "live", "1,000 headlines tagged again"],
    "tags-haiku": ["Tags by Haiku", "live", "1,000 headlines, compared with Opus"],
    "tags-sonnet": ["Tags by Sonnet", "live", "1,000 headlines, compared with Opus"],
    "fed-test": ["The US FED tag", "live", "Another wording of the tag list"],
    "group-test": ["Repeat check", "live", "Does it fold the right headlines together?"],
    "screen-test": ["Haiku before Opus", "live", "Does the first look pass on everything that matters?"],
    "off-test": ["Sport and politics off the feed", "live", "All headlines of six days"],
    "missed-test": ["Headlines rated too low", "live", "Rates old headlines again to find missed ones"],
    "guide-look": ["Live feed algorithm, first look", "live", "Gathers your marks"],
    "guide-test": ["Live feed algorithm, short guide", "live", "Rates your marks and ordinary headlines again"],
    "guide-base": ["Live feed algorithm, new base", "live", "Rates your marks and ordinary headlines again"],
    "week-test": ["Weekly lessons", "live", "Writes one week's lessons and tries them out"],
    "line-check": ["Line under the headline", "live", "200 lines in our own words, each checked twice"],
    "own-words": ["Our own words", "live", "Highlights and Key points with the rule against copied wording"],
    models: ["Models compared", "live", "The same headlines rated by several models"],
    "batch-usage": ["What bulk answers cost", "insights", "Only reads our own bulk answers"],
    "sift-feeds-test": ["Title check on analysis feeds", "insights", "Would it drop pieces that earned a star?"],
    "points-test": ["Key points, Sonnet and Haiku", "insights", "15 articles written by both"],
    "reads-1star-test": ["Stricter 1★", "insights", "Your keep and drop marks, scored again"],
    "reads-top-test": ["Stricter 1★ on the best picks", "insights", "Do ★★ and ★★★ picks keep their stars?"],
    "reads-whole-test": ["Stars from the whole article", "insights", "60 pieces scored on the opening and on the whole text"],
    "ask-test": ["Ask the Archive", "archive", "About 17 real questions"],
    "tweet-test": ["Suggested X posts", "x", "Posts for real headlines"],
    policy: ["Policy Highlights", "Policy", "Writes the share pictures' texts for new or changed policies"],
    altdata: ["First run of Signals", "signals", "Reads the official files before the page went live"],
    "radar-e2e": ["Radar rehearsal", "radar", "The whole of Radar once, from story to match"],
    "radar-rules": ["Radar's 13 rules", "radar", "The exam and real stories, with the old and the new rules"],
    "radar-wording": ["Reasons that aren't advice", "radar", "The same stories with and without the rule"],
    "radar-customers": ["Main customers count", "radar", "87 stories, with and without the rule"],
    "radar-review": ["Company descriptions", "radar", "Updates some and writes new ones"],
    "radar-review-2": ["Company descriptions, again", "radar", "Two companies"],
    "radar-sizes": ["Length of a description", "radar", "Small and large companies"],
    "radar-update": ["Updating a description", "radar", "With suggestions from readers"],
    "radar-long": ["Longer descriptions", "radar", "Do they link more news?"],
    "radar-improve": ["The Improve box", "radar", "Better descriptions, tried and replaced the same day"],
    "radar-cache": ["Remembered instructions", "radar", "How much they save"],
    "radar-cache-live": ["Remembered instructions, live", "radar", "Only reads our own bulk answers"],
    "radar-test": ["Radar, first try", "radar", "230 stories with Haiku and Sonnet"],
    "radar-drivers": ["What moves a company", "radar", "First texts"],
    "radar-check": ["Checking the links", "radar", "A second model looks at each link"],
    "radar-free": ["Radar without a filter", "radar", "Every story read by three models"],
    "radar-pack": ["Stories per question", "radar", "10, 25 or more at once"],
    "radar-extra": ["Radar inside the first look", "radar", "Could Haiku pick stories for Radar too?"],
    "radar-models": ["Which model for Radar", "radar", "500 stories with Sonnet and Opus"],
    "radar-both": ["Second look at the links", "radar", "78 links checked again"],
    "radar-wide": ["Any company, Opus and Sonnet", "radar", "300 stories without a Watchlist"],
    "radar-deep": ["Any company, with more thinking", "radar", "300 stories with Sonnet"],
  };

  const css = `.aic{container-type:inline-size;padding:10px 20px 30px;--c1:light-dark(#257de0,#338ced);--c2:light-dark(#f47230,#e76624);--c3:light-dark(#00b894,#00a888);--c4:light-dark(#f2a600,#d28e05);--c5:light-dark(#8d939c,#878e98)}
.aic h2{margin:0 0 4px;font-size:17px;letter-spacing:-.01em}.aic p{margin:0}
.a-top{display:flex;align-items:center;gap:12px;margin-bottom:14px}.a-tabs{display:flex;gap:2px;flex:1;min-width:0;overflow-x:auto;scrollbar-width:none;border-bottom:1px solid var(--line)}.a-tabs::-webkit-scrollbar{display:none}
.a-tabs button{all:unset;box-sizing:border-box;cursor:pointer;flex:none;padding:0 13px;height:42px;line-height:42px;font-size:14.5px;font-weight:600;color:var(--grey);white-space:nowrap}.a-tabs button:hover{color:var(--ink)}.a-tabs button[aria-pressed=true]{color:var(--ink);font-weight:700;box-shadow:inset 0 -3px #c0392f}.a-tabs button:focus-visible{outline:2px solid var(--ink);outline-offset:-3px;border-radius:8px}
.a-say{margin:0 0 14px!important;font-size:15px;color:var(--grey);max-width:75ch}
.a-t{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}.a-t>div,.a-c{border:1px solid var(--line);border-radius:14px;padding:14px 18px}.a-t span,.a-t small{display:block;font-size:13.5px;line-height:1.4;color:var(--grey)}.a-t b{display:block;margin:1px 0 2px;font-size:27px;font-weight:750;letter-spacing:-.03em;line-height:1.25;font-variant-numeric:tabular-nums}
.a-t .mt{height:6px;margin:5px 0 6px;border-radius:3px;background:var(--chip);overflow:hidden}.a-t .mt i{display:block;height:100%;border-radius:3px;background:var(--ink)}
.a-c{margin-top:14px}.a-c>p{font-size:14px;color:var(--grey);max-width:85ch;margin-bottom:10px}.a-c>p b{color:var(--ink)}.a-c>p:last-child{margin-bottom:0}.a-c>p.a-f{margin-top:12px}
.a-j{width:100%;table-layout:fixed;border-collapse:collapse;font-size:14px;line-height:1.4}.a-j th{padding:8px 12px 8px 0;text-align:left;font-size:13px;font-weight:600;color:var(--grey);vertical-align:bottom}.a-j td{padding:11px 14px 11px 0;border-top:1px solid var(--line);vertical-align:top}.a-j td b{display:block;font-size:15px;font-weight:650}.a-j td span{display:block;color:var(--grey);font-size:13.5px}.a-j .m{text-align:right;font-variant-numeric:tabular-nums}.a-j td.m{white-space:nowrap}.a-j .pu{white-space:normal}.a-j tr>:last-child{padding-right:0}.a-j .gr td{padding:18px 0 7px;border:0;font-weight:700;font-size:15px}.a-j .gr td.m,.a-j .tt td{font-weight:700}
.a-j th:nth-child(1){width:26%}.a-j th:nth-child(2){width:24%}.a-j th:nth-child(3){width:16%}.a-p th:nth-child(1){width:24%}.a-p th:nth-child(2){width:34%}.a-p th:nth-child(3){width:auto}
.a-j .go{all:unset;cursor:pointer;font-size:15px;font-weight:650;text-decoration:underline;text-decoration-color:var(--line);text-underline-offset:4px}.a-j .go:hover{text-decoration-color:currentColor}.a-j .go:focus-visible{outline:2px solid var(--ink);outline-offset:3px;border-radius:4px}
.a-l{display:flex;flex-wrap:wrap;gap:4px 18px;margin:6px 0 12px;font-size:13.5px;color:var(--grey)}.a-l i{display:inline-block;width:10px;height:10px;margin-right:6px;border-radius:3px}
.a-d{display:flex;align-items:flex-end;gap:3px;height:150px;border-bottom:1px solid var(--line)}.a-d button{all:unset;flex:1;max-width:34px;height:100%;display:flex;flex-direction:column;justify-content:flex-end;gap:2px;cursor:pointer}.a-d button:hover,.a-d button[aria-pressed=true]{background:var(--chip)}.a-d button:focus-visible{outline:2px solid var(--ink)}.a-d i{display:block;width:72%;margin:0 auto;min-height:1px}.a-d i:first-child{border-radius:4px 4px 0 0}
.a-x{display:flex;gap:3px;font-size:12.5px;color:var(--grey)}.a-x span{flex:1;max-width:34px;text-align:center;white-space:nowrap;padding-top:4px}.a-v{margin-top:10px!important;font-size:14px;min-height:1.5em}
.a-s{display:flex;flex-wrap:wrap;gap:7px;margin-bottom:12px}.a-s button{min-height:36px;padding:4px 13px;font-size:13.5px}.a-s button[aria-pressed=true]{background:var(--ink);color:var(--panel);border-color:var(--ink)}
.a-w{display:grid;grid-template-columns:minmax(0,1fr) 190px 200px 110px;gap:4px 12px;align-items:center;padding:10px 0;border-top:1px solid var(--line);font-size:14.5px}.a-w b{font-weight:650}.a-w .m{text-align:right;font-variant-numeric:tabular-nums}.a-w small{grid-column:1/-1;font-size:13px;color:var(--grey)}.a-w small:empty{display:none}.a-w select{width:100%;height:40px;padding:0 10px;border:1px solid var(--line);border-radius:10px;background:var(--panel);color:var(--ink);font:500 14px Inter}.a-w select:disabled{opacity:.6}.a-w input{width:100%;accent-color:#c0392f}.a-w .wd{grid-column:2/4;color:var(--grey);font-size:14px}
.a-o{margin-top:6px;padding:13px 16px;border-radius:12px;background:var(--chip);font-size:15px;line-height:1.55}.a-o b{font-size:20px;letter-spacing:-.02em}
@container(max-width:780px){.a-t{grid-template-columns:1fr 1fr;gap:10px}.a-t>div,.a-c{padding:12px 14px}.a-t b{font-size:22px}
.a-j,.a-j tbody{display:block}.a-j thead{display:none}.a-j tr{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:7px 10px;padding:13px 0;border-top:1px solid var(--line)}.a-j td{display:block;padding:0!important;border:0}.a-j td.w{grid-column:1/-1}.a-j .m{text-align:left}.a-j td.m{white-space:normal}.a-j .pu{display:none!important}.a-j td[data-t]::before{content:attr(data-t);display:block;font-size:12.5px;font-weight:500;color:var(--grey)}.a-j .gr{display:flex;justify-content:space-between;padding:20px 0 9px;border:0}.a-j .gr+tr{border-top:1px solid var(--line)}
.a-w{grid-template-columns:1fr 1fr}.a-w>b{grid-column:1}.a-w .m{grid-column:2;grid-row:1}.a-w .wd{grid-column:1/-1}.a-w select{font-size:16px}.a-d,.a-x{gap:2px}}
@media(max-width:760px){.aic{padding:8px 12px 24px}.a-top{gap:8px}.a-tabs button{padding:0 10px}}`;
  document.head.append(Object.assign(document.createElement("style"), { textContent: css }));

  const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { return null; } };
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  let box = null, D = null, R = null, tab = store("costTab") || "all", cur = store("costCur") || "rs", dayOn = "", allTests = false, plans = {}, cos = 0;
  const usd = (v, est) => { const x = cur === "usd" ? v : v * RS, d = !x ? 0 : cur === "usd" ? (x < .1 ? 3 : 2) : x < .1 ? 3 : x < 1 ? 2 : x < 10 ? 1 : 0, s = cur === "usd" ? "$" : "₹"; return (est ? "≈ " : "") + (x && x < .0005 ? `under ${s}0.001` : s + x.toLocaleString("en-IN", { minimumFractionDigits: d, maximumFractionDigits: d })); };
  const fmt = (t, o) => new Date(t).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", ...o });
  const dday = d => fmt(d + "T12:00:00+05:30", { day: "numeric", month: "short" }), mon = () => fmt(D.today + "T12:00:00+05:30", { month: "long" });
  const runs = n => n ? `${n.toLocaleString("en-IN")} ${n === 1 ? "run" : "runs"}` : "none";
  const last = t => !t ? "" : `last ${dday(new Date(t + 5.5 * 3600e3).toISOString().slice(0, 10)) === dday(D.today) ? "" : dday(new Date(t + 5.5 * 3600e3).toISOString().slice(0, 10)) + ", "}${fmt(t, { hour: "2-digit", minute: "2-digit", hour12: false })}`;
  const tile = (t, v, s, bar = "") => `<div><span>${t}</span><b>${v}</b>${bar}<small>${s}</small></div>`;
  const from = n => `from the last ${n === 1 ? "whole day" : n + " whole days"}`;
  const pg = () => D.pages.find(p => p.id === tab);

  // ---- one row of a jobs table: the same for every page
  function row(o) { // {name, what, when, model, bulk, plus, one (dollars), est, per, today {usd,n}, month {usd,n}, at}
    return `<tr><td class="w"><b>${o.name}</b><span>${o.what}</span></td><td class="w"><span>${o.when}</span></td><td class="w">${o.model ? `<b>${esc(mname(o.model))}</b><span>${o.bulk ? "in bulk, half price" : "at once, full price"}</span>` : ""}${o.plus ? `<span>+ ${o.plus}</span>` : ""}</td><td class="m" data-t="Price ${o.per || ""}">${o.one == null ? "–" : usd(o.one, o.est)}<span class="pu">${o.per || ""}</span></td><td class="m" data-t="Today">${usd(o.today.usd)}<span>${runs(o.today.n)}</span>${o.at ? `<span>${last(o.at)}</span>` : ""}</td><td class="m" data-t="${mon()}">${usd(o.month.usd)}<span>${runs(o.month.n)}</span></td></tr>`;
  }
  const grp = (t, v) => `<tr class="gr"><td colspan="5">${t}</td><td class="m">${usd(v)}</td></tr>`;
  const table = (body, today, month, split, foot = "") => `<div class="a-c"><h2>Every AI job</h2>${split === D.today || !split ? `<p>Costs are counted per job ${split ? "since today" : "from its next run on"}. Older days are known per model only.</p>` : ""}<table class="a-j"><thead><tr><th>Job</th><th>When it runs</th><th>Model</th><th class="m">Price</th><th class="m">Today</th><th class="m">${mon()}</th></tr></thead><tbody>${body}
<tr class="tt"><td class="w" colspan="4">All together</td><td class="m" data-t="Today">${usd(today)}</td><td class="m" data-t="${mon()}">${usd(month)}</td></tr></tbody></table><p class="a-f">≈ means expected: that job hasn't run yet since jobs are counted apart.${foot}</p></div>`;

  // ---- day by day: up to five parts, stacked
  function chart(l, K) { // l = [{d, <key>: dollars}], K = [[key, name]]
    if (!l.length) return ""; const sum = x => K.reduce((n, [k]) => n + (x[k] || 0), 0), max = Math.max(...l.map(sum), 1e-9), d = l.find(x => x.d === dayOn) || l.at(-1), step = Math.max(2, Math.ceil(l.length / (box.clientWidth < 700 ? 5 : 12)));
    return `<div class="a-c"><h2>Day by day</h2><div class="a-l">${K.map(([, t], i) => `<span><i style="background:var(--c${i + 1})"></i>${t}</span>`).join("")}</div>
<div class="a-d" role="group" aria-label="Cost of each day">${l.map(x => `<button type="button" data-cd="${x.d}" aria-pressed="${x === d}" aria-label="${dday(x.d)}: ${usd(sum(x))}" title="${dday(x.d)}: ${usd(sum(x))}">${K.map(([k], i) => x[k] > 0 ? `<i style="height:${x[k] / max * 92}%;background:var(--c${i + 1})"></i>` : "").reverse().join("")}</button>`).join("")}</div>
<div class="a-x" aria-hidden="true">${l.map((x, i) => `<span>${(l.length - 1 - i) % step ? "" : dday(x.d)}</span>`).join("")}</div>
<p class="a-v" role="status"><b>${dday(d.d)}${d.d === D.today ? " (so far)" : ""}: ${usd(sum(d))}</b>${K.length > 1 ? " · " + K.map(([k, t]) => `${t} ${usd(d[k] || 0)}`).join(" · ") : ""}</p></div>`;
  }

  // ---- all pages
  const radarOk = () => R && !R.error;
  function allPage() {
    const rows = [...D.pages.filter(p => !p.gone), ...(radarOk() ? [{ id: "radar", page: "Radar", today: R.sum.today, month: R.sum.month, usual: pace(), models: [...new Set(R.jobs.map(j => j.model))], jobs: R.jobs, days: R.days.map(x => ({ d: x.d, all: x.read + x.group + x.other })) }] : [])].sort((a, b) => b.month - a.month), gone = D.pages.filter(p => p.gone && p.month > 0);
    const waits = rows.filter(p => p.usual == null), usual = rows.reduce((n, p) => n + (p.usual || 0), 0), day = p => p.days.map(x => ({ d: x.d, v: x.all ?? Object.entries(x).reduce((n, [k, v]) => n + (k === "d" ? 0 : v), 0) }));
    const by = {}; for (const p of [...rows, ...D.pages.filter(p => p.gone)]) for (const x of day(p)) { const k = ["live", "insights", "radar"].includes(p.id) ? p.id : "rest", o = by[x.d] ||= { d: x.d }; o[k] = (o[k] || 0) + x.v; }
    const X = D.tests || { today: 0, yesterday: 0, month: 0, runs: [] }, plus = (v, t) => v > 0 ? `${usd(v)} of it test runs` : t; for (const r of X.runs) { const o = by[r.day] ||= { d: r.day }; o.tests = (o.tests || 0) + r.usd; }
    return `<div class="a-t">${tile("Today so far", usd(D.sum.today + X.today), plus(X.today, `${D.sum.n.toLocaleString("en-IN")} AI answers since midnight`))}${tile("Yesterday", usd(D.sum.yesterday + X.yesterday), plus(X.yesterday, "whole day"))}${tile(mon() + " so far", usd(D.sum.month + X.month), plus(X.month, "")? plus(X.month, "") : D.since > D.month + "-01" ? "counting began on " + dday(D.since) : "from the 1st")}${tile("A usual month", usd(usual, 1), waits.length ? `without ${waits.map(p => p.page).join(", ")}: needs one whole day` : "all pages at their usual pace, no test runs")}</div>
<div class="a-c"><h2>Each page</h2><p>Tap a page to see its jobs.</p><table class="a-j a-p"><thead><tr><th>Page</th><th>Models it uses</th><th class="m">Today</th><th class="m">${mon()}</th><th class="m">A usual month</th></tr></thead><tbody>
${rows.map(p => `<tr><td class="w"><button type="button" class="go" data-ct="${p.id}">${esc(NAME[p.id] || p.page)}</button><span>${p.jobs.length} ${p.jobs.length === 1 ? "job" : "jobs"}</span></td><td class="w"><span>${p.models.map(m => esc(mname(m))).join(", ")}</span></td><td class="m" data-t="Today">${usd(p.today)}</td><td class="m" data-t="${mon()}">${usd(p.month)}</td><td class="m" data-t="A usual month">${p.usual == null ? "not yet" : usd(p.usual, 1)}</td></tr>`).join("")}
${gone.map(p => `<tr><td class="w"><b>${esc(p.page)}</b><span>taken off the site</span></td><td class="w"></td><td class="m" data-t="Today">${usd(p.today)}</td><td class="m" data-t="${mon()}">${usd(p.month)}</td><td class="m" data-t="A usual month">–</td></tr>`).join("")}
<tr><td class="w"><button type="button" class="go" data-ct="tests">Test Runs</button><span>tries outside the site</span></td><td class="w"><span>${[...new Set(X.runs.flatMap(r => r.models))].map(m => esc(mname(m))).join(", ")}</span></td><td class="m" data-t="Today">${usd(X.today)}</td><td class="m" data-t="${mon()}">${usd(X.month)}</td><td class="m" data-t="A usual month">only when needed</td></tr>
<tr class="tt"><td class="w" colspan="2">All together</td><td class="m" data-t="Today">${usd(D.sum.today + X.today)}</td><td class="m" data-t="${mon()}">${usd(D.sum.month + X.month)}</td><td class="m" data-t="A usual month">${usd(usual, 1)}</td></tr></tbody></table>${R?.error ? `<p class="a-f">Radar's own figures can't be loaded right now: ${esc(R.error)}</p>` : ""}</div>
${chart(Object.values(by).sort((a, b) => a.d < b.d ? -1 : 1), [["live", "Live feed"], ["insights", "Insights"], ["radar", "Radar"], ["rest", "Other pages"], ["tests", "Test runs"]])}
<div class="a-c"><h2>Each model, on the site</h2><table class="a-j a-p"><thead><tr><th>Model</th><th>Price per million tokens</th><th class="m">Answers today</th><th class="m">Today</th><th class="m">${mon()}</th></tr></thead><tbody>${D.models.map(x => { const P = D.price[x.m]; return `<tr><td class="w"><b>${esc(mname(x.m))}</b></td><td class="w"><span>${P ? `$${P[0]} for reading, $${P[1]} for writing, $${P[2]} for text it remembers` : "not in our price list, counted like Opus"}</span></td><td class="m" data-t="Answers today">${x.n.toLocaleString("en-IN")}</td><td class="m" data-t="Today">${usd(x.today)}</td><td class="m" data-t="${mon()}">${usd(x.month)}</td></tr>`; }).join("")}</tbody></table>
<p class="a-f">A token is about three quarters of a word. In bulk is half price, a web search is $0.01. Every figure is the real number of tokens at Anthropic's list prices. Not in here: Cloudflare's $5 a month. Anthropic's bill has the last word.</p></div>`;
  }

  // ---- test runs
  function testPage() {
    const X = D.tests || { today: 0, yesterday: 0, month: 0, runs: [] }, l = X.runs, here = l.filter(r => r.day.startsWith(D.month)), top = [...here].sort((a, b) => b.usd - a.usd)[0], word = r => TEST[r.test] || (/claude-/.test(r.test) ? TEST.models : [esc(r.test), "", ""]);
    const say = '<p class="a-say">One-off tries on GitHub, before something new goes live. They use the same Claude key as the site, so they are on the same bill, but no reader ever causes one.</p>';
    if (!l.length) return say + '<div class="a-c"><h2>No test runs yet</h2><p>The next one shows up here by itself as soon as it has ended.</p></div>';
    const by = {}; for (const r of l) by[r.day] = (by[r.day] || 0) + r.usd; const days = []; for (let t = Date.parse(l.at(-1).day), e = Date.parse(D.today); t <= e; t += 864e5) { const d = new Date(t).toISOString().slice(0, 10); days.push({ d, tests: by[d] || 0 }); }
    const n = (d, l2 = l.filter(r => r.day === d)) => l2.length ? `${l2.length} ${l2.length === 1 ? "test" : "tests"}` : "no tests", shown = allTests ? l : l.slice(0, 15), when = r => `${dday(r.day)}, ${fmt(r.at, { hour: "2-digit", minute: "2-digit", hour12: false })}`;
    return `${say}<div class="a-t">${tile("Today so far", usd(X.today), n(D.today))}${tile("Yesterday", usd(X.yesterday), n(new Date(Date.parse(D.today) - 864e5).toISOString().slice(0, 10)))}${tile(mon() + " so far", usd(X.month), n("", here))}${top ? tile("Dearest this month", usd(top.usd, top.est), `${word(top)[0]}, ${dday(top.day)}`) : tile("Dearest this month", "–", "no tests yet")}</div>
${chart(days, [["tests", "Test runs"]])}
<div class="a-c"><h2>Every test</h2><table class="a-j a-p"><thead><tr><th>Test</th><th>What it tried</th><th class="m">When</th><th class="m">For</th><th class="m">Cost</th></tr></thead><tbody>
${shown.map(r => { const [t, pg, what] = word(r); return `<tr><td class="w"><b>${t}</b><span>${r.models.map(m => esc(mname(m))).join(", ")}</span></td><td class="w"><span>${what}</span></td><td class="m" data-t="When">${when(r)}</td><td class="m" data-t="For">${NAME[pg] || pg || "–"}</td><td class="m" data-t="Cost">${usd(r.usd, r.est)}${r.n ? `<span>${r.n.toLocaleString("en-IN")} ${r.n === 1 ? "answer" : "answers"}</span>` : ""}</td></tr>`; }).join("")}</tbody></table>
${l.length > 15 ? `<div class="a-s" style="margin:12px 0 0"><button type="button" data-cx="1">${allTests ? "Show the newest 15" : `Show all ${l.length}`}</button></div>` : ""}<p class="a-f">Each test counts its own tokens, at Anthropic's list prices.${l.some(r => !r.n) ? " Tests without a number of answers ran before 28 Dec: their cost is taken from their logs, and ≈ marks the ones that had to be estimated." : ""}</p></div>`;
  }

  // ---- one page
  function onePage() {
    const p = pg(), T = JOB[p.id], days = p.whole, ids = p.jobs.map(j => j.id), rare = ids.filter(i => T[i][3].rare), often = ids.filter(i => !T[i][3].rare), job = i => p.jobs.find(j => j.id === i), sum = l => l.reduce((n, i) => n + job(i).month.usd, 0);
    const line = i => { const j = job(i), [name, what, when, o] = T[i]; return row({ name, what, when: i === "taste" && D.today < D.tasteFrom ? `Every night from ${dday(D.tasteFrom)}, if there are new flags` : when, model: j.model, bulk: j.batch, plus: o.plus, one: (j.one ?? j.est) * (o.x || 1), est: j.one == null, per: o.per, today: j.today, month: j.month, at: j.at }); };
    const old = p.old.month.n ? row({ name: OLD[p.id]?.[0] || "Before the split", what: OLD[p.id]?.[1] || "", when: p.split ? `Until ${dday(p.split)} these were not counted apart` : "Not counted apart yet", today: p.old.today, month: p.old.month }) : "";
    const body = (often.length ? (rare.length ? grp("Every day", sum(often)) : "") + often.map(line).join("") : "") + (rare.length ? grp("Now and then", sum(rare)) + rare.map(line).join("") : "") + (old ? grp("Older days", p.old.month.usd) + old : "");
    const tot = i => p.days.reduce((n, x) => n + (x[i] || 0), 0), top = [...ids, "old"].filter(i => tot(i) > 0).sort((a, b) => tot(b) - tot(a)), keep = top.length > 4 ? top.slice(0, 3) : top, name = i => i === "old" ? "Not counted apart" : T[i][0];
    const l = p.days.map(x => { const o = { d: x.d, rest: 0 }; for (const i of top) keep.includes(i) ? o[i] = x[i] || 0 : o.rest += x[i] || 0; return o; }), K = [...keep.map(i => [i, name(i)]), ...(top.length > 4 ? [["rest", "Everything else"]] : [])];
    const avg = days ? p.usual / 30.4 : null;
    return `<p class="a-say">${SAY[p.id]}</p><div class="a-t">${tile("Today so far", usd(p.today), runs(p.n).replace("runs", "AI answers").replace(/run$/, "AI answer").replace("none", "no AI answers yet"))}${tile("A usual day", avg == null ? "Not yet" : usd(avg, 1), avg == null ? "needs one whole day" : from(days))}${tile(mon() + " so far", usd(p.month), D.since > D.month + "-01" ? "since " + dday(D.since) : "from the 1st")}${tile("A usual month", p.usual == null ? "Not yet" : usd(p.usual, 1), p.usual == null ? "needs one whole day" : `${p.usual / (total() || 1) < .01 ? "under 1" : Math.round(p.usual / (total() || 1) * 100)}% of all AI costs`)}</div>${table(body, p.today, p.month, p.split)}${chart(l, K)}${ids.some(i => T[i][3].calc) ? planner(p) : ""}`;
  }
  const total = () => D.pages.reduce((n, p) => n + (p.gone ? 0 : p.usual || 0), 0) + (radarOk() ? pace() || 0 : 0);

  // ---- the calculator of a page: the same text at another model's price
  const priceOf = m => m === "deepseek" ? DS : D.price[m] || D.price["claude-opus-5-5"];
  const words = (b, m, bulk) => { const P = priceOf(m); return ((b.i * P[0] + b.o * P[1] + b.cr * P[2] + (m === "deepseek" ? (b.cw5 + b.cw1) * P[0] : b.cw5 * P[0] * 1.25 + b.cw1 * P[0] * 2)) / 1e6 * (bulk && m !== "deepseek" ? .5 : 1) + b.ws * .01) * 30.4; };
  const calc = p => p.jobs.filter(j => JOB[p.id][j.id][3].calc), nowOf = p => Object.fromEntries(calc(p).map(j => [j.id, [j.model, j.batch]]));
  const swap = (p, to) => Object.fromEntries(calc(p).map(j => [j.id, /opus/.test(j.model) ? [to, to === "deepseek" ? 0 : j.batch] : [j.model, j.batch]]));
  const SETS = [["As it is now", nowOf], ["Opus job on Sonnet", p => swap(p, "claude-sonnet-5-5")], ["Opus job on DeepSeek", p => swap(p, "deepseek")]];
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const sel = (k, i, l, v, label, dis) => `<select data-cp="${k}" data-i="${i}" aria-label="${esc(label)}"${dis ? " disabled" : ""}>${l.map(([a, t]) => `<option value="${a}"${String(a) === String(v) ? " selected" : ""}>${t}</option>`).join("")}</select>`;
  const noteOf = (id, m, was) => m === was ? "" : TESTED[id]?.[m] || `${mname(m).split(" ")[0]} has not been tested on this job.`;
  const calcHead = (n, setups) => `<div class="a-c"><h2>Try another setup</h2><p>A calculator only: nothing on the site changes. It takes the real amount of text of ${n === 1 ? "the last whole day" : `the last ${n} whole days`} at other prices, so every figure is an estimate.</p><div class="a-s">${setups}</div>`;
  const noCalc = '<div class="a-c"><h2>Try another setup</h2><p>A calculator for other models. It needs one whole day counted per job, so it opens tomorrow.</p></div>';
  function planner(p) {
    if (!p.apart) return noCalc; const P = plans[p.id] ||= nowOf(p);
    return calcHead(p.apart, SETS.map(([t, f], i) => `<button type="button" data-cs="${i}" aria-pressed="${same(P, f(p))}">${t}</button>`).join("")) + calc(p).map(j => { const [m, b] = P[j.id], [name, , , o] = JOB[p.id][j.id];
      return `<div class="a-w"><b>${name}</b>${sel(j.id, 0, Object.entries(MODEL), m, name + ": model")}${sel(j.id, 1, o.bulk ? [[1, "In bulk"], [0, "At once"]] : [[0, "At once"]], m === "deepseek" ? 0 : b, name + ": speed", m === "deepseek" || !o.bulk)}<span class="m" data-cv="${j.id}"></span><small>${noteOf(j.id, m, j.model)}</small></div>`; }).join("") + `<div class="a-o" id="aOut" role="status"></div></div>`;
  }

  // ---- Radar: its jobs hang on the number of companies (worker/radar.js costs)
  const rj = id => R.jobs.find(j => j.id === id), one = id => rj(id).one ?? rj(id).est, guessed = id => rj(id).one === null;
  const looks = () => Math.ceil(R.policies / R.perReq), addOnce = () => one("first") + one("moves") + one("policy") * looks();
  const rare = n => n * one("check") / 3 + one("guide") * 30.4 / 7; // the quarterly checks and the Monday lesson, a month
  const pace = () => R.base && (R.base.read.usd + R.base.group.usd) * 30.4 + rare(R.cos);
  const rnow = () => ({ h: [rj("read").model, rj("read").batch], r: [rj("read").model, rj("read").batch], g: [rj("group").model, rj("group").batch] });
  const share = () => { const s = R.src, n = Object.values(s).reduce((a, b) => a + b, 0), h = (s.h || 0) + (s.pib || 0); return R.base && n ? { h: h / n, r: 1 - h / n } : null; };
  function rcost(x, [m, bulk], part, n, read) { // one job for a month with n companies
    const P = m === "deepseek" ? DS : R.price[m], f = n / R.cos, g = read ? Math.ceil(n / R.perCos) / Math.ceil(R.cos / R.perCos) : 1, half = .5 * g + .5 * f; // half of the answer grows with the list (assumption)
    const list = (1700 * g + R.aboutTokens * f) / (1700 + R.aboutTokens), c = read ? list : g; // the remembered part = instructions + the companies' descriptions
    return (x.i * (read ? g : half) * P[0] + x.o * half * P[1] + x.cr * c * P[2] + (m === "deepseek" ? (x.cw5 + x.cw1) * P[0] : x.cw5 * P[0] * 1.25 + x.cw1 * P[0] * 2) * c) / 1e6 * part * 30.4 * (bulk && m !== "deepseek" ? .5 : read ? LIVEX : 1);
  }
  function rmonth(w, n) { const s = share(), b = R.base, o = { h: rcost(b.read, w.h, s.h, n, 1), r: rcost(b.read, w.r, s.r, n, 1), g: rcost(b.group, w.g, 1, n, 0), x: rare(n) }; o.all = o.h + o.r + o.g + o.x; return o; }
  const RSETS = [["As it is now", () => rnow()], ["Headlines + PIB live", () => ({ ...rnow(), h: ["claude-opus-5-5", 0] })], ["Headlines + PIB live on DeepSeek", () => ({ ...rnow(), h: ["deepseek", 0] })], ["Everything live", () => ({ ...rnow(), h: ["claude-opus-5-5", 0], r: ["claude-opus-5-5", 0] })]];
  function radarPage() {
    if (!radarOk()) return `<div class="a-c"><p>Radar's costs can't be loaded right now: ${esc(R?.error || "no answer")}</p></div>`;
    const p = pace(), n = R.cos, r = (id, name, what, when, o = {}) => { const j = rj(id); return row({ name, what, when, model: j.model, bulk: j.batch, plus: o.plus, one: one(id) * (o.x || 1), est: guessed(id), per: o.per, today: j.today, month: j.month, at: j.at }); }, m = l => l.reduce((s, i) => s + rj(i).month.usd, 0), old = R.sum.old;
    const body = grp("Every day", m(["read", "group"])) + r("read", "Reading stories", `Checks every new story against your ${n} companies`, `As soon as ${R.perReq} stories wait, or after ${R.waitMin} minutes. Answers take minutes, at most about an hour`, { per: `for ${R.perReq} stories` }) + r("group", "Joining repeats", "Puts the same news from several sites together", "Right after stories were matched", { per: "for one round" })
      + grp("When a company is added", m(["first", "moves", "policy"])) + r("first", "First description", "Looks the company up on the web and writes what it does", "Once, within minutes. Shared by everyone who adds it", { plus: "web search", per: "for one company" }) + r("moves", "What moves it", "The 3 to 5 things that matter most to it", "After a new or changed description", { per: "for one company" }) + r("policy", "Policy check", `Goes through all ${R.policies} entries of the Policy page for it`, "Once. Companies added together share it", { per: "for one company", x: looks() })
      + grp("Now and then", m(["check", "guide"])) + r("check", "Description check", "Looks for what changed at the company", `Every 3 months, next on ${dday(R.nextQ)} (all ${n} companies: ${usd(one("check") * n, 1)}). Also the night after a mistake is reported`, { plus: "web search", per: "for one company" }) + r("guide", "Monday lesson", "Learns from your Correct and Wrong marks", `Once a week, next on ${dday(R.nextGuide)}, if there are new marks`, { per: "for one week" })
      + (old.month.usd > 0 ? grp("Older days", old.month.usd) + row({ name: OLD.radar[0], what: OLD.radar[1], when: `Until ${R.split ? dday(R.split) : "now"} these were not counted apart`, today: old.today, month: old.month }) : "");
    return `<p class="a-say">${SAY.radar}</p><div class="a-t">${tile("Today so far", usd(R.sum.today), R.capped ? `Limit of ${usd(R.limit)} reached` : `of ${usd(R.limit)} a day at most`, `<div class="mt"><i style="width:${Math.min(100, R.sum.today / R.limit * 100)}%"></i></div>`)}${tile(mon() + " so far", usd(R.sum.month), D.month === "2026-12" ? "since its first day, 22 Dec" : "from the 1st")}${tile("A usual month", p ? usd(p, 1) : "Not yet", p ? `${from(R.base.days)}, new companies left out` : "needs one whole day")}${tile("Per company a month", p && n ? usd(p / n, 1) : "Not yet", `with ${n} companies · a slot sells for ₹${SLOT}`)}</div>
${table(body, R.sum.today, R.sum.month, R.split, " Free: collecting the stories, the figures from Signals, phone alerts and people opening the page. More readers on the same companies cost nothing extra.")}
<div class="a-c"><h2>One more company</h2><p><b>${usd(addOnce(), ["first", "moves", "policy"].some(guessed))} once</b>: description ${usd(one("first"))}, what moves it ${usd(one("moves"))}, policy check ${usd(one("policy") * looks())}. ${share() ? `Then <b>${usd(rmonth(rnow(), n + 1).all - rmonth(rnow(), n).all, 1)} a month</b> on top of today's ${n}: the stories are read anyway, the list only gets longer. Past every ${R.perCos} companies all stories are read one more time, a bigger jump.` : ""}</p></div>
${chart(R.days, [["read", "Reading stories"], ["group", "Joining repeats"], ["other", "Companies, checks, lesson"]])}${rplanner()}`;
  }
  function rplanner() {
    if (!share()) return noCalc.replace("counted per job, so it opens tomorrow", "of reading");
    const P = plans.radar ||= rnow(), s = share(), pc = x => Math.round(x * 100) + "% of the stories. ", cap = Math.max(300, R.cos); cos ||= R.cos;
    const line = (k, t, sub) => { const [m, b] = P[k], read = k !== "g"; return `<div class="a-w"><b>${t}</b>${sel(k, 0, Object.entries(MODEL), m, t + ": model")}${sel(k, 1, read ? [[1, "In bulk, 1 hour"], [0, "Live, 15 min"]] : [[0, "At once"], [1, "In bulk"]], m === "deepseek" ? 0 : b, t + ": speed", m === "deepseek")}<span class="m" data-cv="${k}"></span><small>${sub}${noteOf(read ? "radar" : "group", m, rj(read ? "read" : "group").model)}</small></div>`; };
    return calcHead(R.base.days, RSETS.map(([t, f], i) => `<button type="button" data-cs="${i}" aria-pressed="${same(P, f())}">${t}</button>`).join("")) + line("h", "Headlines + PIB", pc(s.h)) + line("r", "Insights", pc(s.r)) + line("g", "Joining repeats", "After each round of reading. ")
      + `<div class="a-w"><b>Checks and Monday lesson</b><span class="wd">Opus 5.5, stays as it is</span><span class="m" data-cv="x"></span></div><div class="a-w"><b>Different companies</b><input class="wd" type="range" id="aCos" min="5" max="${cap}" value="${cos}" aria-label="Number of different companies"><span class="m" id="aCosN"></span></div><div class="a-o" id="aOut" role="status"></div></div>`;
  }
  function paintOut() {
    const out = box.querySelector("#aOut"); if (!out) return; const put = o => { for (const e of box.querySelectorAll("[data-cv]")) e.textContent = usd(o[e.dataset.cv], 1); }, diff = d => Math.abs(d) < .01 ? "" : `That is ${usd(Math.abs(d))} ${d > 0 ? "more" : "less"} than the setup of today.`;
    if (tab === "radar") {
      const v = rmonth(plans.radar, cos), each = v.all / cos * RS; put(v); box.querySelector("#aCosN").textContent = cos;
      out.innerHTML = `<b>${usd(v.all, 1)} a month</b>, ${usd(v.all / cos)} per company. ${diff(v.all - rmonth(rnow(), cos).all)}<br>With one ₹${SLOT} slot on each company, ${each > SLOT ? `the AI costs about ₹${Math.round(each - SLOT)} more than the slot brings in.` : `about ₹${Math.round(SLOT - each)} of it is left after AI.`}${v.all / 30.4 > R.limit ? ` The daily limit of ${usd(R.limit)} would have to go up.` : ""}`;
    } else {
      const p = pg(), P = plans[p.id], sum = w => { const o = {}; let all = 0; for (const j of calc(p)) all += o[j.id] = words(j.base, w[j.id][0], w[j.id][1]); return { ...o, all }; }, v = sum(P); put(v);
      out.innerHTML = `<b>${usd(v.all, 1)} a month</b> for these jobs. ${diff(v.all - sum(nowOf(p)).all)}${Object.values(P).some(x => x[0] === "deepseek") ? " DeepSeek is priced at a host in the US. It has no bulk price." : ""}`;
    }
  }

  function draw(focus) {
    if (!box?.isConnected || !D) return; const y = scrollY, x = box.querySelector(".a-tabs")?.scrollLeft; if (!NAME[tab] || !["all", "radar", "tests"].includes(tab) && !pg()) tab = "all";
    box.innerHTML = `<div class="aic"><div class="a-top"><div class="a-tabs" role="group" aria-label="Page">${Object.entries(NAME).map(([k, t]) => `<button type="button" data-ct="${k}" aria-pressed="${k === tab}">${t}</button>`).join("")}</div><div class="seg" role="group" aria-label="Currency">${[["rs", "₹", "Rupees"], ["usd", "$", "Dollars"]].map(([k, t, l]) => `<button type="button" data-cc="${k}" aria-label="${l}" aria-pressed="${cur === k}">${t}</button>`).join("")}</div></div>${tab === "all" ? allPage() : tab === "radar" ? radarPage() : tab === "tests" ? testPage() : onePage()}</div>`;
    paintOut(); const tabs = box.querySelector(".a-tabs"), on = tabs.querySelector("[aria-pressed=true]"); if (x != null) tabs.scrollLeft = x; const a = on.offsetLeft - tabs.offsetLeft; if (a < tabs.scrollLeft || a + on.offsetWidth > tabs.scrollLeft + tabs.clientWidth) tabs.scrollLeft = a - 30;
    scrollTo({ top: y, behavior: "instant" }); if (focus) box.querySelector(focus)?.focus({ preventScroll: true });
  }
  document.addEventListener("click", e => {
    const b = e.target.closest?.("[data-ct],[data-cc],[data-cd],[data-cs],[data-cx]"); if (!b || !box?.contains(b)) return; const d = b.dataset;
    if (d.ct) { const inTable = b.classList.contains("go"); tab = d.ct; store("costTab", tab); draw(`.a-tabs [data-ct="${tab}"]`); if (inTable) scrollTo({ top: 0, behavior: "instant" }); }
    else if (d.cc) { cur = d.cc; store("costCur", cur); draw(`[data-cc="${cur}"]`); }
    else if (d.cx) { allTests = !allTests; draw("[data-cx]"); }
    else if (d.cd) { dayOn = d.cd; draw(`[data-cd="${d.cd}"]`); }
    else { plans[tab] = tab === "radar" ? RSETS[+d.cs][1]() : SETS[+d.cs][1](pg()); draw(`[data-cs="${d.cs}"]`); }
  });
  document.addEventListener("change", e => {
    const { cp, i } = e.target.dataset || {}; if (!cp || !box?.contains(e.target)) return; const P = plans[tab], v = [...P[cp]]; v[+i] = +i ? +e.target.value : e.target.value; if (v[0] === "deepseek") v[1] = 0;
    plans[tab] = { ...P, [cp]: v }; draw(`[data-cp="${cp}"][data-i="${i}"]`);
  });
  document.addEventListener("input", e => { if (e.target.id === "aCos") { cos = +e.target.value; paintOut(); } });
  window.MKTCosts = { show(el, d) { box = el; D = d; R = d.radar; if (!/^(SELECT|INPUT)$/.test(document.activeElement?.tagName) || !el.contains(document.activeElement)) draw(); } }; // a choice being made isn't redrawn under the finger
})();
