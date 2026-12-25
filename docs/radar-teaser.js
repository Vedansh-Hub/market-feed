// What readers see on /radar while Radar is admin-only (owner, 22 Dec: "I want to give some suspense on what to expect and
// live animations of what the product would do"; he picked the sweep page with its web of connections, and the Red sweep icon).
// Devices with the Console's key (localStorage "adminKey") get the real page instead; the Worker's adminOk stays the real lock.
// It plays by itself (owner: "he is not going to toggle them all … he actually waits to see all connections"): each story shows its
// headline and empty places first ("Which companies feel this?"), then the lines draw one by one; after the last story the whole web
// lights up and the page moves down by itself to "Six ways…" (owner, 22 Dec: no closing panel here, the page's end has it). A thin bar in
// 8 parts shows how far along it is (only to look at, not a control). Mouse over the story = pause. Slow on purpose, only dots and lines: no sweeping beam, no row of story buttons (owner, 22 Dec).
// One thing to look at (owner, 22 Dec): title, big radar, and the story with its companies UNDER the radar, sized to one screen.
// It opens by filling an example watchlist, name by name, with its dots appearing on the radar (owner, 22 Dec: a new visitor must see that the
// news is matched to THEIR companies, not a generic analysis of all stocks); the corner of the radar keeps saying "Your watchlist".
// Load it in radar.html's <head>, not deferred. To open Radar to everyone: remove that tag (and see the page's MKTDevLocked).
// Since 25 Dec (owner) the film is on top (title + video, radar-video.js) and all of the above stands below it. So the page no longer moves by
// itself on opening, the radar plays only while it is on the screen, and it moves on to "Six ways…" only when the film is not running in sight.
// The stories are examples with well-known companies, NEVER the owner's own list.
(() => {
  let admin = false; try { admin = !!localStorage.getItem("adminKey"); } catch {}
  window.MKTDevLocked = !admin;
  if (admin) return;
  document.documentElement.classList.add("tzlock");
  // Light or dark (owner, 25 Dec; was always dark): the choice made on this page, else the live feed's, else the device's (theme.js does the rest)
  try {
    const t = localStorage.getItem("theme:radar") || localStorage.getItem("theme");
    if (t === "light" || t === "dark") document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme;
  } catch {}
  const css = document.createElement("style");
  css.textContent = `
html.tzlock main{padding:0}html.tzlock main>:not(.tz){display:none!important}html.tzlock .toast,html.tzlock dialog{display:none}
@media(max-width:820px){html.tzlock header{position:sticky;top:0;z-index:12;background:var(--panel)}html.tzlock.mmenu header>a.back:not(.adm){display:inline-flex;gap:4px}}
@media(min-width:350px) and (max-width:420px){html.tzlock header:not(:has(.mkt-upd)) .back .lf{display:inline}}
@media(max-width:349px){html.tzlock header:has(.mkt-upd){padding-inline:10px;gap:5px!important}html.tzlock header:has(.mkt-upd) .back{padding-inline:8px}}
.tz{--tr:light-dark(#c0392f,#e8655a)}
.tz h1,.tz h2,.tz h3,.tz p{margin:0}
.tz svg.tzi{fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;display:block;flex:none}
.tz-v,.tz-a{--tr:light-dark(#c0392f,#e5584b);--txt:light-dark(#1d1d1f,#f4f2ef);--dim:light-dark(#5f5f63,#a5a29e);--hot:light-dark(#c0392f,#ff6a5c);color:var(--txt);background:var(--panel);text-align:center}.tz-v{padding:16px 40px 10px}.tz-a{padding:40px 40px 26px;overflow:hidden;scroll-margin-top:var(--tzh,0px)}.tz-a h2{text-wrap:balance;font-size:26px;line-height:1.2;letter-spacing:-.022em}
.tz-r{margin-top:4px}.tz-bar{display:flex;gap:5px;width:min(340px,76%);margin:4px auto 7px}.tz-bar i{flex:1;height:4px;border-radius:2px;background:light-dark(#dedbd5,#3a373d);overflow:hidden}.tz-bar i::before{content:"";display:block;height:100%;border-radius:2px;background:var(--tr);transform:scaleX(var(--v,0));transform-origin:0 50%}.tz-h{margin-top:2px}.tz-s{min-height:114px;padding-top:2px;display:grid;grid-template-columns:repeat(var(--n,1),minmax(0,265px));justify-content:center;align-content:start;column-gap:22px}.tz-s>.tz-q{grid-column:1/-1}
.tz-tag{display:inline-flex;align-items:center;gap:8px;font-size:13.5px;font-weight:650;color:var(--tr)}.tz-lo{width:38px;height:38px;border-radius:11px;background:#c0392f;color:#fff;display:grid;place-items:center}.tz-lo svg{width:26px;height:26px}.tz-hand{transform-origin:12px 12px;animation:tzsp 7s linear infinite}@keyframes tzsp{to{transform:rotate(1turn)}}.tz-tag b{font-size:22px;font-weight:800;letter-spacing:-.03em;color:var(--txt);margin:0 8px 0 2px}.tz-st{display:inline-flex;align-items:center;gap:8px;white-space:nowrap}.tz-tag em{font-style:normal;margin-left:6px;padding:3px 10px;border:1px solid light-dark(#cda868,#8a6a35);border-radius:12px;color:light-dark(#7a5310,#ecc27a);font-size:12.5px;line-height:1.35}.tz-tag i{width:9px;height:9px;border-radius:50%;background:var(--tr);animation:tzpls 2s infinite}
@keyframes tzpls{0%{box-shadow:0 0 0 0 rgba(229,88,75,.55)}70%,100%{box-shadow:0 0 0 9px rgba(229,88,75,0)}}
.tz h1{margin-top:8px;font-size:clamp(27px,3.1vw,38px);line-height:1.07;letter-spacing:-.032em;font-weight:780;text-wrap:balance}
.tz .tz-sub{margin-top:5px;font-size:16px;line-height:1.45;color:light-dark(#5f5f63,#b9b6b2)}
.tz-n{font-size:13.5px;color:var(--dim);display:flex;align-items:center;justify-content:center;gap:8px}.tz-n svg{width:17px;height:17px;color:var(--tr)}.tz-n span+span::before{content:"·";margin-right:8px}.tz-n span+span{font-variant-numeric:tabular-nums}
.tz h3{margin-top:4px;font-size:23px;line-height:1.22;letter-spacing:-.016em;font-weight:700;animation:tzup .45s both}
@keyframes tzup{from{opacity:0;transform:translateY(9px)}}
.tz-q{font-size:15px;line-height:1.4;color:light-dark(#a32d24,#ffb9b1);font-weight:600;padding:4px 0 2px;min-height:27px;animation:tzup .4s both}
.tz-l{display:grid;grid-template-columns:22px minmax(0,1fr);gap:11px;padding:6px 0;font-size:15px;line-height:1.4;min-height:55px;text-align:left}.tz-l svg{width:20px;height:20px;color:var(--tr);margin-top:1px}.tz-l b{display:block;font-size:15.5px}.tz-l span{color:light-dark(#55555a,#c4c1bc)}.tz-l.on>*{animation:tzup .45s both}
.tz-l.wait::before{content:"";width:11px;height:11px;margin:6px 0 0 4px;border-radius:50%;border:2px solid light-dark(#b5b1ab,#5a565c)}.tz-l.wait::after{content:"";height:11px;border-radius:6px;margin-top:6px;background:linear-gradient(90deg,light-dark(#eceae5,#2b292d) 20%,light-dark(#d6d2cb,#48444b) 50%,light-dark(#eceae5,#2b292d) 80%) 0/300% 100%;width:var(--w,60%);animation:tzsh 1.1s linear infinite}@keyframes tzsh{from{background-position:100% 0}to{background-position:0 0}}
.tz-scr{position:relative;aspect-ratio:1;width:min(100%,clamp(250px,100svh - var(--rest,418px),640px));margin:0 auto;container-type:inline-size}.tz-scr>svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
.tz-grid{fill:none;stroke:light-dark(#cbc7c0,#454247)}.tz-grid path{stroke:light-dark(#e3e0da,#2f2d31)}.tz-dt{fill:light-dark(#7d1a12,#ffd9d4)}
.tz-src text{fill:var(--dim);font:600 16px Inter,system-ui,sans-serif;text-anchor:middle;transition:fill .3s}.tz-src.on text{fill:var(--txt)}
.tz-src path,.tz-src circle,.tz-src rect{fill:none;stroke:light-dark(#4a4a4e,#c9c5bf);stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round;transition:stroke .3s}.tz-src .rd{fill:#c0392f;stroke:none;transition:fill .3s}.tz-src .rl{stroke:#c0392f;stroke-width:2.8}.tz-src.on :is(path,circle,rect){stroke:var(--hot)}.tz-src.on .rd{fill:var(--hot);stroke:none}
.tz-lk{fill:none;stroke:var(--tr);stroke-width:2.4;stroke-linecap:round;stroke-dasharray:1;stroke-dashoffset:1;transition:opacity .8s,stroke-width .8s;animation:tzdr 1.2s ease-out forwards}.tz-lk.old{opacity:.2;stroke-width:1.4}@keyframes tzdr{to{stroke-dashoffset:0}}
.tz-pt{fill:var(--tr);transform-box:fill-box;transform-origin:center;animation:tzpt .5s both}@keyframes tzpt{from{transform:scale(3.4);opacity:0}}
.tz-all .tz-lk{opacity:.72;stroke-width:1.7;transition-duration:1.6s}
.tz-co{position:absolute;transform:translate(-50%,-50%);display:grid;place-items:center;width:12px;height:12px}
.tz-co i{width:7px;height:7px;border-radius:50%;background:light-dark(#a19d97,#6f6b70);transition:background .3s,width .3s,height .3s}.tz-co b{position:absolute;top:13px;left:50%;transform:translateX(-50%);font-size:12.5px;line-height:1.15;font-weight:600;color:light-dark(#66666b,#8d898e);white-space:nowrap;transition:color .3s;text-shadow:0 0 5px var(--panel),0 0 3px var(--panel),0 0 2px var(--panel)}
.tz-co{transition:opacity .3s}.tz-co.off{opacity:0}.tz-co.new i{animation:tznew .9s both}@keyframes tznew{from{background:light-dark(#c0392f,#fff);transform:scale(2.6)}}
.tz-own{position:absolute;top:2px;left:min(0px,(100cqw - 400px)/2);text-align:left;font-size:12.5px;line-height:1.35;color:var(--dim);white-space:nowrap}.tz-own b{display:block;color:var(--txt);font-weight:700}.tz-own span{font-variant-numeric:tabular-nums}
.tz-cs{grid-column:1/-1;display:flex;flex-wrap:wrap;justify-content:center;gap:5px 6px;max-width:1080px;margin:0 auto}.tz-cs span{padding:2px 10px;border:1px solid light-dark(#d0ccc5,#4a464c);border-radius:14px;font-size:13px;line-height:1.4;font-weight:600;color:var(--txt);opacity:0}.tz-cs .in{opacity:1;animation:tzup .35s both}
.tz-co.may i{animation:tzmay .95s ease-in-out infinite alternate;animation-delay:var(--d,0s)}@keyframes tzmay{to{background:light-dark(#dd7468,#ffb9b1);transform:scale(1.7)}}
.tz-co.met i{background:light-dark(#d5847b,#b04a40)}.tz-co.now{z-index:2}.tz-co.now i{width:13px;height:13px;background:var(--tr);animation:tzping 2.8s infinite}.tz-co.now b{color:var(--txt);font-weight:700;top:16px}
.tz-all .tz-co.met i{width:10px;height:10px;background:var(--tr)}.tz-all .tz-co.met b{color:var(--txt)}
@keyframes tzping{0%{box-shadow:0 0 0 0 rgba(229,88,75,.75)}80%,100%{box-shadow:0 0 0 20px rgba(229,88,75,0)}}
@container (max-width:560px){.tz-co b{display:none;font-size:12px}.tz-co.now b{display:block}.tz-z{transform:scale(1.19)}}
@container (max-width:420px){.tz-z{transform:scale(1.44)}}
.tz-cta{display:inline-flex;align-items:center;min-height:44px;padding:0 20px;border-radius:22px;background:var(--ink);color:var(--panel);text-decoration:none;font-weight:650;font-size:15px}.tz-cta:hover{opacity:.88}
.tz-six{padding:44px 40px 6px;scroll-margin-top:var(--tzh,0px)}.tz-six h2{margin:0 0 20px;font-size:26px;line-height:1.2;letter-spacing:-.022em}.tz-ways{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 44px}
.tz-w{display:grid;grid-template-columns:minmax(0,1fr) 84px minmax(0,1fr);align-items:center;gap:0 14px;padding:15px 0 14px;border-top:1px solid var(--line);font-size:16px;line-height:1.3;font-weight:650}
.tz-p{position:relative;height:34px;font-size:12.5px;font-weight:650;color:var(--tr);text-align:center}.tz-p::before{content:"";position:absolute;left:0;right:0;top:25px;border-top:2px solid color-mix(in srgb,var(--tr) 38%,transparent)}.tz-p i{position:absolute;top:21px;left:0;width:10px;height:10px;border-radius:50%;background:var(--tr);animation:tzrun 2.6s cubic-bezier(.5,0,.4,1) infinite}@keyframes tzrun{0%{left:0;opacity:0}12%{opacity:1}75%{left:calc(100% - 10px);opacity:1}100%{left:calc(100% - 10px);opacity:0}}
.tz-w p{grid-column:1/-1;margin-top:5px;font-weight:400;font-size:14.5px;color:var(--grey)}
.tz-facts{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:34px;padding:44px 40px 30px}.tz-facts h2{margin:0 0 5px;font-size:18px;letter-spacing:-.012em;line-height:1.3}.tz-facts p{color:var(--grey);font-size:15px}
.tz-end{display:flex;align-items:center;gap:14px 20px;flex-wrap:wrap;padding:20px 40px 34px}.tz-end p{color:var(--grey);font-size:13px;flex:1 1 300px}
@media(max-height:940px){.tz-a{--rest:402px;padding-top:30px}.tz .tz-sub{display:none}}
@media(max-height:790px){.tz-a{--rest:362px;padding-top:24px}.tz-v{padding-top:8px}.tz h1{font-size:clamp(26px,2.7vw,33px);margin-top:4px}} /* about 30 px stays free under the reasons (owner, 22 Dec) */
@media(max-width:350px){.tz h3{min-height:49px}}
@media(max-width:820px){.tz-v{padding:10px 16px 6px}.tz-a{padding:30px 16px 22px}.tz-a h2{font-size:23px}.tz h1{font-size:23px;margin-top:6px}.tz .tz-sub{display:none}.tz-tag{flex-wrap:wrap;justify-content:center;gap:5px 8px}.tz-lo{width:32px;height:32px;border-radius:9px}.tz-lo svg{width:22px;height:22px}
.tz h3{font-size:20px}.tz-h{min-height:52px}.tz-r{margin:8px -4px 0}.tz-cs{gap:6px;margin-top:3px}.tz-cs span{padding:3px 10px}.tz-own{left:max(-34px,calc((100cqw - 100vw + var(--cpw,0px))/2 + 10px));font-size:11.5px}.tz-scr{width:min(100%,clamp(200px,100svh - 382px,560px))}.tz-s{min-height:291px;grid-template-columns:minmax(0,420px)}
.tz-six{padding:32px 18px 0}.tz-ways{grid-template-columns:1fr}.tz-six h2{font-size:23px}.tz-w{grid-template-columns:minmax(0,1fr) 72px minmax(0,1fr);font-size:15px;gap:0 10px}.tz-facts{grid-template-columns:1fr;gap:20px;padding:32px 18px 20px}.tz-end{padding:14px 18px 34px}}
@media(max-width:820px) and (max-height:600px){.tz-l{font-size:14px;min-height:47px;padding:3px 0}.tz-s{min-height:262px}.tz-scr{width:clamp(200px,100svh - 353px,560px)}}
@media(max-width:350px){.tz-cs{gap:5px}.tz-cs span{padding:2px 7px;font-size:12px}}
@media(prefers-reduced-motion:reduce){.tz *,.tz *::before,.tz *::after{animation:none!important;transition:none!important}.tz-lk{stroke-dashoffset:0}.tz-bar{display:none}.tz-p i{left:calc(100% - 10px)}}`;
  document.head.appendChild(css);
  // Phones: "← Live feed" stays at the top all the time (owner, 25 Dec: no way back to the live feed; the round menu button is hidden while the
  // film runs). As on the other side pages, it goes back to the same place in the feed when that is the page before this one.
  addEventListener("click", e => {
    const a = e.target.closest?.('a[href="./"]');
    if (!a || e.ctrlKey || e.metaKey || e.shiftKey || history.length < 2) return;
    try { const r = new URL(document.referrer); if (r.origin === location.origin && /\/(index\.html)?$/.test(r.pathname) && sessionStorage.getItem("returnCopy")) { e.preventDefault(); history.back(); } } catch {}
  });

  // The pages' own icons (as in menu.js)
  const ICON = { Headlines: '<path class="rd" d="M13 2 4 14h7l-1 8 9-12h-7z" fill="#c0392f" stroke="none"/><path d="M13 2 4 14h7l-1 8 9-12h-7z"/>', Policy: '<path d="M3 21h18M4 10h16M12 3 4 7.5V10h16V7.5zM6.5 10v8M10.5 10v8M13.5 10v8M17.5 10v8M4 18h16"/><path class="rd" d="M12 4.1 5 8.1V9h14v-.9z" fill="#c0392f" stroke="none"/>', Insights: '<path d="M4 10h12v4.5a5.5 5.5 0 0 1-5.5 5.5h-1A5.5 5.5 0 0 1 4 14.5z"/><path d="M16 11.5h1.3a2.5 2.5 0 0 1 0 5H16M8.2 3.5c-.7.9.7 1.6 0 2.6M11.8 3.5c-.7.9.7 1.6 0 2.6"/><path class="rd" d="M6.2 12.2h7.6v2.3a3.3 3.3 0 0 1-3.3 3.3h-1a3.3 3.3 0 0 1-3.3-3.3z" fill="#c0392f" stroke="none"/>',
    PIB: '<path d="M4 4h12v15a1.5 1.5 0 0 0 1.5 1.5H6A2 2 0 0 1 4 18.5z"/><path d="M16 8h3.5v11a1.5 1.5 0 0 1-3 0M7.5 14.6h5"/><path class="rd" d="M6.7 7h6.6v4.6H6.7z" fill="#c0392f" stroke="none"/>', Signals: '<path d="M2 12h4l2.5-6 4 12 3-9 2 3H22"/><path class="rl" d="M8.5 6l4 12" stroke="#c0392f" stroke-width="2.8"/>' };
  const K = Object.keys(ICON); // clockwise from the top
  // Where each company sits on the screen: [angle, distance from the middle]
  const POS={'M&M':[20,.55],'Coromandel':[62,.62],'Hindustan Unilever':[337,.82],'Tata Steel':[88,.55],'L&T':[80,.86],'Maruti':[0,.26],'MRF':[128,.45],'Apollo Tyres':[103,.79],'CEAT':[143,.84],'Muthoot':[176,.61],'Manappuram':[190,.85],'Titan':[165,.82],'Waaree':[232,.52],'Tata Power':[222,.92],'Exide':[305,.55],'Bajaj Auto':[307,.86],'IndiGo':[268,.58],'Asian Paints':[25,.86],'BPCL':[284,.88],'ONGC':[262,.88],'Voltas':[242,.8],'NTPC':[122,.24],'Varun Beverages':[210,.62],'DLF':[340,.5],'Bajaj Finance':[240,.22]};
  // [source, headline, [[company, how the story reaches it], …]]
  const WEB=[['Headlines','Strongest El Niño in 76 years',[['M&M','Farmers buy its tractors, and they pay from farm income.'],['Coromandel','Fewer acres sown means fewer acres to fertilise.'],['Hindustan Unilever','Villages buy a big share of its soap and tea.']]],
['Policy','Higher duty on imported steel',[['Tata Steel','Imported steel is what its own steel competes with.'],['Maruti','Steel is a big part of what a car costs to make.'],['L&T','It builds bridges and plants out of steel.']]],
['Insights','Rubber is up 44% this year',[['MRF','Rubber is the biggest raw material in a tyre.'],['Apollo Tyres','Same raw material, same bill.'],['CEAT','Same again: tyres are its whole business.']]],
['Headlines','Gold falls to a one-month low',[['Muthoot','Gold is the security behind its loans.'],['Manappuram','It lends against gold jewellery too.'],['Titan','Its shops sell gold, and buyers watch the price.']]],
['PIB','Rooftop solar scheme closes',[['Waaree','It makes the panels that go on those roofs.'],['Tata Power','It fits solar systems on homes.']]],
['Signals','Vehicle sales for the month are out',[['Maruti','It sells more cars in India than anyone else.'],['Bajaj Auto','Two- and three-wheelers are in the count.'],['Exide','Every new vehicle leaves with a battery.'],['MRF','And with a set of tyres.']]],
['Headlines','Crude oil jumps',[['IndiGo','Jet fuel is its biggest cost.'],['Asian Paints','Many paint ingredients are made from crude.'],['BPCL','It buys crude and turns it into petrol.'],['ONGC','It pumps crude and sells it.']]]];
  const WAYS=[['Heatwave warning for north India','Demand','Voltas','Hot weeks sell air conditioners.'],['Crude oil jumps','Costs','Asian Paints','Many paint ingredients are made from crude oil.'],['Fire at a car parts maker','Supply','Maruti Suzuki','Without the part, the car cannot leave the line.'],['New rules for gold loans','Rules','Muthoot Finance','They cap how much it can lend on each gram.'],['Gold falls to a one-month low','Loans','Manappuram Finance','Gold jewellery is the security behind its loans.'],['Delivery apps open more grocery stores','Competition','DMart','They want the same grocery shopper.']];
  const FULL = { "M&M": "Mahindra & Mahindra" };
  const X = "https://x.com/mktFlashfeed";

  const start = () => {
    const main = document.querySelector("main"), calm = matchMedia("(prefers-reduced-motion:reduce)").matches;
    const E = s => s.replace(/&/g, "&amp;"), S = d => `<svg class="tzi" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
    const R = 256, P = (a, r) => [300 + r * Math.sin(a * Math.PI / 180), 300 - r * Math.cos(a * Math.PI / 180)];
    const arrow = S('<path d="M4 12h15M13 6l6 6-6 6"/>');
    // A page's mark on the rim: its menu icon with its name, upright (owner, 22 Dec: "logos of these pages, so user can relate").
    // Top = icon left of the name; the others = icon above the name, just outside the circle.
    const mark = (k, i) => {
      const side = i > 0, [x, y] = side ? P(i * 72, R + (i === 1 || i === 4 ? 34 : 48)) : [300, 18];
      const at = `${x} ${i === 1 || i === 4 ? y - 34 : y}`; // the upper two sit a little higher, clear of the dot on the rim
      const icon = side ? "translate(0 -14) scale(1.25)" : "translate(-42 0) scale(.96)";
      return `<g class="tz-src" data-k="${k}" transform="translate(${at})"><g class="tz-z"><g transform="${icon} translate(-12 -12)">${ICON[k]}</g><text x="${side ? 0 : 13}" y="${side ? 21 : 6}">${k}</text></g></g>`;
    };
    const root = document.createElement("div"); root.className = "tz";
    root.innerHTML = `<section class="tz-v" aria-label="Radar, the film"><div class="tz-tag"><span class="tz-lo"><svg class="tzi" viewBox="0 0 24 24" aria-hidden="true"><path class="tz-hand" d="M12 12V4.6A7.4 7.4 0 0 1 18.95 9.47z" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="9.5"/><circle cx="12" cy="12" r="1.7" fill="currentColor" stroke="none"/></svg></span><b>Radar</b><span class="tz-st"><i></i>Under development<em>Premium Feature</em></span></div><h1>You pick the companies. Radar watches the news for them.</h1><div id="radarFilm"></div></section>
      <section class="tz-a" aria-label="What Radar will do"><h2>See which companies a story reaches</h2><p class="tz-sub">Radar will read every story and draw the line to the companies you follow.</p>
      <div class="tz-r"><div class="tz-scr"><svg viewBox="0 0 600 600" aria-hidden="true"><g class="tz-grid">${[1, .68, .36].map(r => `<circle cx="300" cy="300" r="${R * r}"/>`).join("")}${[36, 108, 180, 252, 324].map(a => `<path d="M300 300 ${P(a, R).join(" ")}"/>`).join("")}</g>${K.map(mark).join("")}<g class="tz-wire"></g></svg>${Object.entries(POS).map(([n, [a, r]]) => { const p = P(a, R * r); return `<span class="tz-co" data-n="${E(n)}" style="left:${p[0] / 6}%;top:${p[1] / 6}%"><i></i><b>${E(n)}</b></span>`; }).join("")}<div class="tz-own"><b>Your watchlist</b><span></span></div></div></div>
      <div class="tz-bar" aria-hidden="true">${"<i></i>".repeat(WEB.length + 1)}</div><div class="tz-h"></div><div class="tz-s"></div></section>
      <section class="tz-six"><h2>Six ways a story can reach your companies</h2><div class="tz-ways">${WAYS.map((w, i) => `<div class="tz-w"><span>${w[0]}</span><span class="tz-p">${w[1]}<i style="animation-delay:${i * .35}s"></i></span><span>${w[2]}</span><p>${w[3]}</p></div>`).join("")}</div></section>
      <section class="tz-facts"><div><h2>Any company on NSE or BSE</h2><p>Large or small, SME companies too. Pick it from the list and Radar learns what its business depends on.</p></div><div><h2>Five places, read for you</h2><p>Headlines, Policy, Insights, PIB and Signals. Every new story is checked against your list.</p></div><div><h2>Always with the reason</h2><p>One plain sentence on how the story reaches the company. It never tells you to buy or sell.</p></div></section>
      <div class="tz-end"><a class="tz-cta" href="${X}" target="_blank" rel="noopener">Hear about the launch on X</a><p>The companies and stories here are examples to show how Radar will work.</p></div>`;
    main.prepend(root);
    delete document.getElementById("themeBtn")?.dataset.default; // Radar itself opens light; this page follows the live feed's choice
    const film = window.MKTRadarVideo?.(document.getElementById("radarFilm"));
    const $ = s => root.querySelector(s), $$ = s => [...root.querySelectorAll(s)];
    const scr = $(".tz-scr"), wire = $(".tz-wire"), list = $(".tz-s"), six = $(".tz-six"), bar = $$(".tz-bar i");
    const node = Object.fromEntries($$(".tz-co").map(c => [c.dataset.n, c]));

    const LIST = 700, ADD = 150; // ms: before the first name of the watchlist, between names
    const ASK = 1400, GAP = 850, HOLD = 2700, PUSH = 2800, END = 6500; // ms: question, between lines, reading time, all lines lit before moving down, start again (slow: owner, 22 Dec)
    let i = 0, el = 0, len = 1, hit = 0, group = null, finale = false, pushed = false, hover = false, seen = false, last = 0;
    const ang = k => K.indexOf(WEB[k][0]) * 72;
    const clear = () => { $$(".tz-lk").forEach(l => l.classList.add("old")); $$(".tz-dt").forEach(d => d.remove()); $$(".tz-co").forEach(c => c.classList.remove("now", "may", "new")); };
    const wipe = () => { wire.innerHTML = ""; $$(".tz-co").forEach(c => c.classList.remove("met")); };

    // First the watchlist fills up, name by name, each with its dot on the radar
    const all = Object.keys(node), mine = all.map((_, n) => all[n * 7 % all.length]), own = $(".tz-own span");
    const count = n => { own.textContent = n === 1 ? "1 company" : `${n} companies`; };
    function intro() {
      finale = false; scr.classList.remove("tz-all"); wipe(); clear();
      i = -1; el = 0; hit = 0; len = LIST + mine.length * ADD + 2000; // 2 s to take in the full list (owner, 22 Dec: 4.3 s was too long)
      $$(".tz-src").forEach(t => t.classList.remove("on"));
      $$(".tz-co").forEach(c => c.classList.add("off"));
      count(0);
      $(".tz-h").innerHTML = `<div class="tz-n"><span>First, your watchlist</span></div><h3>Say you follow these ${mine.length}</h3>`;
      list.style.setProperty("--n", 4);
      list.innerHTML = `<p class="tz-q">Radar checks every story against them:</p><div class="tz-cs">${mine.map(n => `<span>${E(n)}</span>`).join("")}</div>`;
    }
    function add(n) {
      list.querySelectorAll(".tz-cs span")[n].classList.add("in");
      node[mine[n]].classList.remove("off"); node[mine[n]].classList.add("new"); count(n + 1);
    }

    function play(k) {
      const w = WEB[k], from = ang(k), p = P(from, R);
      i = k; el = 0; hit = 0; len = ASK + (w[2].length - 1) * GAP + HOLD;
      clear();
      $$(".tz-src").forEach(t => t.classList.toggle("on", t.dataset.k === w[0]));
      group = document.createElementNS("http://www.w3.org/2000/svg", "g"); group.innerHTML = `<circle class="tz-pt" cx="${p[0]}" cy="${p[1]}" r="8"/>`; wire.append(group);
      // who might it be? the right ones and a few others flicker
      const names = w[2].map(c => c[0]), others = Object.keys(node).filter(n => !names.includes(n)).sort(() => Math.random() - .5).slice(0, 7);
      [...names, ...others].forEach(n => { node[n].style.setProperty("--d", (-Math.random()).toFixed(2) + "s"); node[n].classList.add("may"); });
      $(".tz-h").innerHTML = `<div class="tz-n">${S(ICON[w[0]])}<span>From ${w[0]}</span><span>Story ${k + 1} of ${WEB.length}</span></div><h3>${w[1]}</h3>`;
      list.style.setProperty("--n", w[2].length);
      list.innerHTML = `<p class="tz-q">Which of your companies feel this?</p>` + w[2].map((c, j) => `<div class="tz-l wait" style="--w:${[62, 48, 70, 54][j]}%"></div>`).join("");
      if (calm) { while (hit < w[2].length) connect(hit++); }
    }
    function connect(j) {
      const w = WEB[i], [c, why] = w[2][j], a = P(ang(i), R), b = P(POS[c][0], R * POS[c][1]);
      if (!j) { $$(".tz-co").forEach(x => x.classList.remove("may")); $(".tz-q").textContent = `It reaches ${["", "one company", "two companies", "three companies", "four companies"][w[2].length]} in your watchlist:`; }
      const f = .35 * Math.min(1, Math.hypot(a[0] - b[0], a[1] - b[1]) / 260), m = [0, 1].map(n => (a[n] + b[n]) / 2 * (1 - f) + 300 * f), z = q => q.map(n => n.toFixed(1)).join(" "), d = `M${z(a)}Q${z(m)} ${z(b)}`;
      const t = document.createElementNS("http://www.w3.org/2000/svg", "g");
      t.innerHTML = `<path class="tz-lk" pathLength="1" d="${d}"/>` + (calm ? "" : `<circle class="tz-dt" r="4.5" opacity="0"><animateMotion dur="3s" begin="indefinite" repeatCount="indefinite" path="${d}"/></circle>`);
      const g = group; g.append(t);
      const row = list.querySelectorAll(".tz-l")[j]; row.className = "tz-l on"; row.innerHTML = `${arrow}<div><b>${E(FULL[c] || c)}</b><span>${why}</span></div>`;
      const land = () => { if (g !== group || finale) return node[c].classList.add("met"); node[c].classList.add("met", "now"); const q = t.querySelector(".tz-dt"); if (q) { q.setAttribute("opacity", ".95"); try { q.firstElementChild.beginElement(); } catch {} } };
      calm ? land() : setTimeout(land, 900);
    }
    function end() { // every line at once, then down to the next part
      finale = true; pushed = false; el = 0; clear(); scr.classList.add("tz-all");
      $$(".tz-src").forEach(t => t.classList.add("on"));
    }
    const stay = b => { b.addEventListener("pointerenter", e => { if (e.pointerType === "mouse") hover = true; }); b.addEventListener("pointerleave", () => { hover = false; }); };
    stay(list); stay($(".tz-h"));
    if (calm) { count(mine.length); play(0); return; }
    intro();
    new IntersectionObserver(e => { seen = e.at(-1).intersectionRatio >= .4; }, { threshold: [0, .4] }).observe($(".tz-a")); // off screen, or only its edge under the film = waits
    const frame = t => {
      const dt = Math.min(60, t - last); last = t;
      if (seen && !(hover && !finale && i >= 0 && (el > ASK + WEB[i][2].length * GAP))) {
        el += dt;
        if (finale) {
          if (!pushed && el > PUSH) { pushed = true; if (!film?.busy() && six.getBoundingClientRect().top > 120) six.scrollIntoView({ behavior: "smooth", block: "start" }); }
          if (el > END) intro();
        } else if (i < 0) {
          while (hit < mine.length && el >= LIST + hit * ADD) add(hit++);
          if (el >= len) play(0);
        }
        else {
          const w = WEB[i][2]; while (hit < w.length && el >= ASK + hit * GAP) connect(hit++);
          if (el >= len) i + 1 < WEB.length ? play(i + 1) : end();
        }
        bar.forEach((b, n) => b.style.setProperty("--v", finale || n < i + 1 ? 1 : n > i + 1 ? 0 : Math.min(1, Math.max(0, el / len)).toFixed(3)));
      }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(t => { last = t; frame(t); });
  };
  document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", start) : start();
})();
