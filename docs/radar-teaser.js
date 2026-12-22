// What readers see on /radar while Radar is admin-only (owner, 22 Dec: "I want to give some suspense on what to expect and
// live animations of what the product would do"; he picked the sweep page with its web of connections, and the Red sweep icon).
// Devices with the Console's key (localStorage "adminKey") get the real page instead; the Worker's adminOk stays the real lock.
// It plays by itself (owner: "he is not going to toggle them all … he actually waits to see all connections"): each story shows its
// headline and empty places first ("Which companies feel this?"), then the lines shoot out; the buttons fill up like a progress bar,
// the count of links rises, and after the last story the whole web lights up. Tap a button = that story; mouse over the list = pause.
// One thing to look at (owner, 22 Dec): title, big radar, and the story with its companies and buttons UNDER the radar, sized to one screen.
// Load it in radar.html's <head>, not deferred. To open Radar to everyone: remove that tag (and see the page's MKTDevLocked).
// The stories are examples with well-known companies, NEVER the owner's own list.
(() => {
  let admin = false; try { admin = !!localStorage.getItem("adminKey"); } catch {}
  window.MKTDevLocked = !admin;
  if (admin) return;
  document.documentElement.classList.add("tzlock");
  document.documentElement.dataset.theme = "dark"; // always dark, no switch (owner, 22 Dec)
  const css = document.createElement("style");
  css.textContent = `
html.tzlock{color-scheme:dark!important}html.tzlock #themeBtn{display:none}html.tzlock main{padding:0}html.tzlock main>:not(.tz){display:none!important}html.tzlock .toast,html.tzlock dialog{display:none}
.tz{--tr:light-dark(#c0392f,#e8655a)}
.tz h1,.tz h2,.tz h3,.tz p{margin:0}
.tz svg.tzi{fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;display:block;flex:none}
.tz-a{--tr:#e5584b;color:#f4f2ef;background:#181818;padding:18px 40px 26px;overflow:hidden;text-align:center}
.tz-r{margin-top:4px}.tz-h{margin-top:2px}.tz-s{min-height:114px;padding-top:2px;display:grid;grid-template-columns:repeat(var(--n,1),minmax(0,265px));justify-content:center;align-content:start;column-gap:22px}.tz-s>.tz-q,.tz-s>.tz-f{grid-column:1/-1}.tz-e{margin-top:14px;justify-content:center}
.tz-tag{display:inline-flex;align-items:center;gap:8px;font-size:13.5px;font-weight:650;color:var(--tr)}.tz-lo{width:38px;height:38px;border-radius:11px;background:#c0392f;color:#fff;display:grid;place-items:center}.tz-lo svg{width:26px;height:26px}.tz-hand{transform-origin:12px 12px;animation:tzsp 7s linear infinite}@keyframes tzsp{to{transform:rotate(1turn)}}.tz-tag b{font-size:22px;font-weight:800;letter-spacing:-.03em;color:#fff;margin:0 8px 0 2px}.tz-st{display:inline-flex;align-items:center;gap:8px;white-space:nowrap}.tz-tag em{font-style:normal;margin-left:6px;padding:3px 10px;border:1px solid #8a6a35;border-radius:12px;color:#ecc27a;font-size:12.5px;line-height:1.35}.tz-tag i{width:9px;height:9px;border-radius:50%;background:var(--tr);animation:tzpls 2s infinite}
@keyframes tzpls{0%{box-shadow:0 0 0 0 rgba(229,88,75,.55)}70%,100%{box-shadow:0 0 0 9px rgba(229,88,75,0)}}
.tz h1{margin-top:8px;font-size:clamp(27px,3.1vw,38px);line-height:1.07;letter-spacing:-.032em;font-weight:780;text-wrap:balance}
.tz .tz-sub{margin-top:5px;font-size:16px;line-height:1.45;color:#b9b6b2}
.tz-n{font-size:13.5px;color:#a5a29e;display:flex;align-items:center;justify-content:center;gap:8px}.tz-n svg{width:17px;height:17px;color:var(--tr)}.tz-n span+span::before{content:"·";margin-right:8px}.tz-n span+span{font-variant-numeric:tabular-nums}
.tz h3{margin-top:4px;font-size:23px;line-height:1.22;letter-spacing:-.016em;font-weight:700;animation:tzup .45s both}
@keyframes tzup{from{opacity:0;transform:translateY(9px)}}
.tz-q{font-size:15px;line-height:1.4;color:#ffb9b1;font-weight:600;padding:4px 0 2px;min-height:27px;animation:tzup .4s both}
.tz-l{display:grid;grid-template-columns:22px minmax(0,1fr);gap:11px;padding:6px 0;font-size:15px;line-height:1.4;min-height:55px;text-align:left}.tz-l svg{width:20px;height:20px;color:var(--tr);margin-top:1px}.tz-l b{display:block;font-size:15.5px}.tz-l span{color:#c4c1bc}.tz-l.on>*{animation:tzup .45s both}
.tz-l.wait::before{content:"";width:11px;height:11px;margin:6px 0 0 4px;border-radius:50%;border:2px solid #5a565c}.tz-l.wait::after{content:"";height:11px;border-radius:6px;margin-top:6px;background:linear-gradient(90deg,#2b292d 20%,#48444b 50%,#2b292d 80%) 0/300% 100%;width:var(--w,60%);animation:tzsh 1.1s linear infinite}@keyframes tzsh{from{background-position:100% 0}to{background-position:0 0}}
.tz-scr{position:relative;aspect-ratio:1;width:min(100%,clamp(335px,100svh - var(--rest,428px),640px));margin:0 auto;container-type:inline-size}.tz-scr>svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
.tz-beam{position:absolute;inset:7.33%;border-radius:50%;background:conic-gradient(rgba(229,88,75,0) 285deg,rgba(229,88,75,.36) 359.4deg,rgba(255,170,160,.9) 360deg);will-change:transform;transition:opacity 1s}
.tz-src{fill:#98958f;font:600 16px Inter,system-ui,sans-serif;text-anchor:middle;transition:fill .3s}.tz-src.on{fill:#fff}
.tz-lk{fill:none;stroke:#e5584b;stroke-width:2.4;stroke-linecap:round;stroke-dasharray:1;stroke-dashoffset:1;transition:opacity .8s,stroke-width .8s;animation:tzdr .75s ease-out forwards}.tz-lk.old{opacity:.2;stroke-width:1.4}@keyframes tzdr{to{stroke-dashoffset:0}}
.tz-pt{fill:#e5584b;transform-box:fill-box;transform-origin:center;animation:tzpt .5s both}@keyframes tzpt{from{transform:scale(3.4);opacity:0}}
.tz-all .tz-lk{opacity:.72;stroke-width:1.7;transition-duration:1.6s}
.tz-co{position:absolute;transform:translate(-50%,-50%);display:grid;place-items:center;width:12px;height:12px}
.tz-co i{width:7px;height:7px;border-radius:50%;background:#6f6b70;transition:background .3s,width .3s,height .3s}.tz-co b{position:absolute;top:13px;left:50%;transform:translateX(-50%);font-size:12.5px;line-height:1.15;font-weight:600;color:#8d898e;white-space:nowrap;transition:color .3s;text-shadow:0 0 5px #181818,0 0 3px #181818,0 0 2px #181818}
.tz-co.may i{animation:tzmay .5s ease-in-out infinite alternate;animation-delay:var(--d,0s)}@keyframes tzmay{to{background:#ffb9b1;transform:scale(1.7)}}
.tz-co.met i{background:#b04a40}.tz-co.now{z-index:2}.tz-co.now i{width:13px;height:13px;background:var(--tr);animation:tzping 1.8s infinite}.tz-co.now b{color:#fff;font-weight:700;top:16px}
.tz-all .tz-co i{width:10px;height:10px;background:var(--tr)}.tz-all .tz-co b{color:#f4f2ef}
@keyframes tzping{0%{box-shadow:0 0 0 0 rgba(229,88,75,.75)}80%,100%{box-shadow:0 0 0 20px rgba(229,88,75,0)}}
@container (max-width:560px){.tz-co b{display:none;font-size:12px}.tz-co.now b{display:block}.tz-src{font-size:19px}}
@container (max-width:420px){.tz-src{font-size:23px}}
.tz-e{display:flex;flex-wrap:wrap;gap:7px;align-items:center;font-size:13.5px;color:#a5a29e}.tz-c{margin-right:8px;white-space:nowrap}.tz-c b{display:inline-block;min-width:1.35em;font-size:21px;line-height:1;color:#fff;text-align:right;font-variant-numeric:tabular-nums;margin-right:4px;vertical-align:-1px}.tz-c b.up{animation:tzn .35s}@keyframes tzn{40%{transform:scale(1.35);color:#ffb9b1}}
.tz-e button{all:unset;box-sizing:border-box;cursor:pointer;position:relative;overflow:hidden;min-height:36px;display:inline-flex;align-items:center;gap:6px;padding:0 14px;border-radius:18px;background:#2a282c;color:#bdb9b5;font-weight:600;white-space:nowrap;transition:color .3s,background .3s}.tz-e button:hover{background:#37343a}.tz-e button:focus-visible{outline:2px solid #fff;outline-offset:2px}
.tz-e button i{position:absolute;inset:0;background:#c0392f;transform:scaleX(0);transform-origin:left}.tz-e button span{position:relative}.tz-e button[aria-pressed=true]{color:#fff;background:#4a3230}
.tz-e>button,.tz-e>span{flex:none}.tz-e button.done::before{content:"";width:6px;height:6px;border-radius:50%;background:var(--tr)}.tz-e button.done{color:#f4f2ef}
.tz-e button.next{animation:tznx 1.4s ease-in-out infinite alternate}@keyframes tznx{to{background:#403c43;color:#fff}}
.tz-f{animation:tzup .7s both}.tz-f{padding-top:2px}.tz-f p{font-size:17px;line-height:1.45;color:#dedbd7;text-wrap:balance}.tz-f a{margin-top:12px}
.tz-cta{display:inline-flex;align-items:center;min-height:44px;padding:0 20px;border-radius:22px;background:var(--ink);color:var(--panel);text-decoration:none;font-weight:650;font-size:15px}.tz-cta:hover{opacity:.88}.tz-a .tz-cta{background:#f4f2ef;color:#181818}
.tz-six{padding:44px 40px 6px}.tz-six h2{margin:0 0 20px;font-size:26px;line-height:1.2;letter-spacing:-.022em}.tz-ways{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 44px}
.tz-w{display:grid;grid-template-columns:minmax(0,1fr) 84px minmax(0,1fr);align-items:center;gap:0 14px;padding:15px 0 14px;border-top:1px solid var(--line);font-size:16px;line-height:1.3;font-weight:650}
.tz-p{position:relative;height:34px;font-size:12.5px;font-weight:650;color:var(--tr);text-align:center}.tz-p::before{content:"";position:absolute;left:0;right:0;top:25px;border-top:2px solid color-mix(in srgb,var(--tr) 38%,transparent)}.tz-p i{position:absolute;top:21px;left:0;width:10px;height:10px;border-radius:50%;background:var(--tr);animation:tzrun 2.6s cubic-bezier(.5,0,.4,1) infinite}@keyframes tzrun{0%{left:0;opacity:0}12%{opacity:1}75%{left:calc(100% - 10px);opacity:1}100%{left:calc(100% - 10px);opacity:0}}
.tz-w p{grid-column:1/-1;margin-top:5px;font-weight:400;font-size:14.5px;color:var(--grey)}
.tz-facts{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:34px;padding:44px 40px 30px}.tz-facts h2{margin:0 0 5px;font-size:18px;letter-spacing:-.012em;line-height:1.3}.tz-facts p{color:var(--grey);font-size:15px}
.tz-end{display:flex;align-items:center;gap:14px 20px;flex-wrap:wrap;padding:20px 40px 34px}.tz-end p{color:var(--grey);font-size:13px;flex:1 1 300px}
@media(max-height:940px){.tz-a{--rest:390px;padding-top:12px}.tz .tz-sub{display:none}}
@media(max-height:790px){.tz-a{--rest:320px}}
@media(max-width:350px){.tz h3{min-height:49px}}
@media(max-width:820px){.tz-a{padding:14px 16px 22px}.tz h1{font-size:26px;margin-top:8px}.tz .tz-sub{display:none}.tz-tag{flex-wrap:wrap;justify-content:center;gap:5px 8px}.tz-lo{width:32px;height:32px;border-radius:9px}.tz-lo svg{width:22px;height:22px}
.tz-e{flex-wrap:nowrap;justify-content:flex-start;overflow-x:auto;scrollbar-width:none;margin:12px -16px 0;padding:3px 16px}.tz-e::-webkit-scrollbar{display:none}.tz-c{position:sticky;left:-16px;z-index:2;background:#181818;margin:-3px 0 -3px -16px;padding:9px 8px 9px 16px}
.tz h3{font-size:20px}.tz-h{min-height:52px}.tz-r{margin:8px -4px 0}.tz-scr{width:min(100%,clamp(260px,100svh - 368px,560px))}.tz-f{padding-top:28px}.tz-s{min-height:291px;grid-template-columns:minmax(0,420px)}
.tz-six{padding:32px 18px 0}.tz-ways{grid-template-columns:1fr}.tz-six h2{font-size:23px}.tz-w{grid-template-columns:minmax(0,1fr) 72px minmax(0,1fr);font-size:15px;gap:0 10px}.tz-facts{grid-template-columns:1fr;gap:20px;padding:32px 18px 20px}.tz-end{padding:14px 18px 34px}}
@media(prefers-reduced-motion:reduce){.tz *,.tz *::before,.tz *::after{animation:none!important;transition:none!important}.tz-lk{stroke-dashoffset:0}.tz-beam{opacity:.3}.tz-p i{left:calc(100% - 10px)}}`;
  document.head.appendChild(css);

  // The pages' own icons (as in menu.js)
  const ICON = { Headlines: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>', Policy: '<path d="M3 21h18M4 10h16M12 3 4 7.5V10h16V7.5zM6.5 10v8M10.5 10v8M13.5 10v8M17.5 10v8M4 18h16"/>', Insights: '<path d="M4 10h12v4.5a5.5 5.5 0 0 1-5.5 5.5h-1A5.5 5.5 0 0 1 4 14.5z"/><path d="M16 11.5h1.3a2.5 2.5 0 0 1 0 5H16M8.2 3.5c-.7.9.7 1.6 0 2.6M11.8 3.5c-.7.9.7 1.6 0 2.6"/>',
    Paper: '<rect x="3" y="4" width="18" height="16" rx="1.5"/><path d="M3 8.5h18M6.5 12h5M6.5 15.5h5M14.5 12h3M14.5 15.5h3"/>', PIB: '<path d="M4 4h12v15a1.5 1.5 0 0 0 1.5 1.5H6A2 2 0 0 1 4 18.5z"/><path d="M16 8h3.5v11a1.5 1.5 0 0 1-3 0M7.5 8h5M7.5 11.5h5M7.5 15h3"/>', Signals: '<path d="M2 12h4l2.5-6 4 12 3-9 2 3H22"/>' };
  const K = Object.keys(ICON); // clockwise from the top
  // Where each company sits on the screen: [angle, distance from the middle]
  const POS={'M&M':[20,.55],'Coromandel':[52,.82],'Hindustan Unilever':[337,.82],'Tata Steel':[88,.55],'L&T':[80,.86],'Maruti':[0,.26],'MRF':[122,.56],'Apollo Tyres':[112,.86],'CEAT':[143,.84],'Muthoot':[176,.61],'Manappuram':[190,.85],'Titan':[165,.82],'Waaree':[232,.52],'Tata Power':[222,.92],'Exide':[305,.55],'Bajaj Auto':[307,.86],'IndiGo':[268,.58],'Asian Paints':[25,.86],'BPCL':[284,.88],'ONGC':[262,.88],'Voltas':[242,.8],'NTPC':[122,.24],'Varun Beverages':[210,.62],'DLF':[340,.5],'Bajaj Finance':[240,.22]};
  // [button, source, headline, [[company, how the story reaches it], …]]
  const WEB=[['El Niño','Headlines','Strongest El Niño in 76 years',[['M&M','Farmers buy its tractors, and they pay from farm income.'],['Coromandel','Fewer acres sown means fewer acres to fertilise.'],['Hindustan Unilever','Villages buy a big share of its soap and tea.']]],
['Steel duty','Policy','Higher duty on imported steel',[['Tata Steel','Imported steel is what its own steel competes with.'],['Maruti','Steel is a big part of what a car costs to make.'],['L&T','It builds bridges and plants out of steel.']]],
['Rubber','Insights','Rubber is up 44% this year',[['MRF','Rubber is the biggest raw material in a tyre.'],['Apollo Tyres','Same raw material, same bill.'],['CEAT','Same again: tyres are its whole business.']]],
['Gold','Paper','Gold falls to a one-month low',[['Muthoot','Gold is the security behind its loans.'],['Manappuram','It lends against gold jewellery too.'],['Titan','Its shops sell gold, and buyers watch the price.']]],
['Solar','PIB','Rooftop solar scheme closes',[['Waaree','It makes the panels that go on those roofs.'],['Tata Power','It fits solar systems on homes.']]],
['Car sales','Signals','Vehicle sales for the month are out',[['Maruti','It sells more cars in India than anyone else.'],['Bajaj Auto','Two- and three-wheelers are in the count.'],['Exide','Every new vehicle leaves with a battery.'],['MRF','And with a set of tyres.']]],
['Crude oil','Headlines','Crude oil jumps',[['IndiGo','Jet fuel is its biggest cost.'],['Asian Paints','Many paint ingredients are made from crude.'],['BPCL','It buys crude and turns it into petrol.'],['ONGC','It pumps crude and sells it.']]],
['Heatwave','PIB','Heatwave warning for north India',[['Voltas','Hot weeks sell air conditioners.'],['Varun Beverages','It bottles Pepsi, and summer is its season.'],['NTPC','Fans and coolers need more power.']]],
['Rate cut','Headlines','RBI cuts interest rates',[['DLF','Cheaper home loans bring in home buyers.'],['Bajaj Finance','It borrows money in order to lend it.'],['Maruti','Many cars are bought on a loan.']]]];
  const WAYS=[['Heatwave warning for north India','Demand','Voltas','Hot weeks sell air conditioners.'],['Crude oil jumps','Costs','Asian Paints','Many paint ingredients are made from crude oil.'],['Fire at a car parts maker','Supply','Maruti Suzuki','Without the part, the car cannot leave the line.'],['New rules for gold loans','Rules','Muthoot Finance','They cap how much it can lend on each gram.'],['Gold falls to a one-month low','Loans','Manappuram Finance','Gold jewellery is the security behind its loans.'],['Delivery apps open more grocery stores','Competition','DMart','They want the same grocery shopper.']];
  const FULL = { "M&M": "Mahindra & Mahindra" };
  const X = "https://x.com/mktFlashfeed";

  const start = () => {
    const main = document.querySelector("main"), calm = matchMedia("(prefers-reduced-motion:reduce)").matches;
    const E = s => s.replace(/&/g, "&amp;"), S = d => `<svg class="tzi" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
    const R = 256, P = (a, r) => [300 + r * Math.sin(a * Math.PI / 180), 300 - r * Math.cos(a * Math.PI / 180)];
    const total = WEB.reduce((n, w) => n + w[3].length, 0), arrow = S('<path d="M4 12h15M13 6l6 6-6 6"/>');
    const root = document.createElement("div"); root.className = "tz";
    root.innerHTML = `<section class="tz-a" aria-label="What Radar will do">
      <div class="tz-t"><div class="tz-tag"><span class="tz-lo"><svg class="tzi" viewBox="0 0 24 24" aria-hidden="true"><path class="tz-hand" d="M12 12V4.6A7.4 7.4 0 0 1 18.95 9.47z" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="9.5"/><circle cx="12" cy="12" r="1.7" fill="currentColor" stroke="none"/></svg></span><b>Radar</b><span class="tz-st"><i></i>Under development<em>Premium Feature</em></span></div><h1>A headline can move a company without naming it.</h1><p class="tz-sub">Radar will read every story and draw the line to the companies you follow.</p></div>
      <div class="tz-r"><div class="tz-scr"><svg viewBox="0 0 600 600" aria-hidden="true"><g fill="none" stroke="#454247">${[1, .68, .36].map(r => `<circle cx="300" cy="300" r="${R * r}"/>`).join("")}${[30, 90, 150, 210, 270, 330].map(a => `<path d="M300 300 ${P(a, R).join(" ")}" stroke="#2f2d31"/>`).join("")}</g>${K.map((k, i) => { const p = P(i * 60, i === 3 ? 288 : 276); return `<text class="tz-src" data-k="${k}" x="${p[0]}" y="${p[1] + (i % 3 ? 6 : 0)}"${i % 3 ? ` transform="rotate(${i === 1 || i === 4 ? 60 : -60} ${p[0]} ${p[1]})"` : ""}>${k}</text>`; }).join("")}<g class="tz-wire"></g></svg><div class="tz-beam"></div>${Object.entries(POS).map(([n, [a, r]]) => { const p = P(a, R * r); return `<span class="tz-co" data-n="${E(n)}" style="left:${p[0] / 6}%;top:${p[1] / 6}%"><i></i><b>${E(n)}</b></span>`; }).join("")}</div></div>
      <div class="tz-h"></div><div class="tz-s"></div>
      <div class="tz-e"><span class="tz-c"><b>0</b>links found</span>${WEB.map((w, i) => `<button type="button" data-i="${i}"><i></i><span>${w[0]}</span></button>`).join("")}</div></section>
      <section class="tz-six"><h2>Six ways a story can reach a company</h2><div class="tz-ways">${WAYS.map((w, i) => `<div class="tz-w"><span>${w[0]}</span><span class="tz-p">${w[1]}<i style="animation-delay:${i * .35}s"></i></span><span>${w[2]}</span><p>${w[3]}</p></div>`).join("")}</div></section>
      <section class="tz-facts"><div><h2>Follow any listed company</h2><p>In India or anywhere else. Type the name and Radar learns what its business depends on.</p></div><div><h2>Six places, read for you</h2><p>Headlines, Policy, Insights, Paper, PIB and Signals. Every new story is checked against your list.</p></div><div><h2>Always with the reason</h2><p>One plain sentence on how the story reaches the company. It never tells you to buy or sell.</p></div></section>
      <div class="tz-end"><a class="tz-cta" href="${X}" target="_blank" rel="noopener">Hear about the launch on X</a><p>The companies and stories here are examples to show how Radar will work.</p></div>`;
    main.prepend(root);
    const $ = s => root.querySelector(s), $$ = s => [...root.querySelectorAll(s)];
    const scr = $(".tz-scr"), wire = $(".tz-wire"), beam = $(".tz-beam"), bar = $(".tz-e"), list = $(".tz-s"), cnt = $(".tz-c b"), btns = $$(".tz-e button");
    const node = Object.fromEntries($$(".tz-co").map(c => [c.dataset.n, c]));

    const ASK = 1150, GAP = 430, HOLD = 2700, END = 10000;  // ms: question, between lines, reading time, the finale
    const done = new Set(); let links = 0, i = 0, el = 0, len = 1, hit = 0, a0 = -70, turn = 0, group = null, finale = false, hover = false, seen = true, last = 0;
    const ang = k => K.indexOf(WEB[k][1]) * 60;
    const nextOf = k => { for (let n = 1; n <= WEB.length; n++) { const j = (k + n) % WEB.length; if (!done.has(j) && j !== k) return j; } return -1; };
    const setCount = n => { if (n === links) return; links = n; cnt.textContent = n; cnt.classList.remove("up"); void cnt.offsetWidth; cnt.classList.add("up"); };
    const clear = () => { $$(".tz-lk").forEach(l => l.classList.add("old")); $$(".tz-dt").forEach(d => d.remove()); $$(".tz-co").forEach(c => c.classList.remove("now", "may")); };
    const wipe = () => { done.clear(); wire.innerHTML = ""; $$(".tz-co").forEach(c => c.classList.remove("met")); links = 0; cnt.textContent = "0"; btns.forEach(b => b.classList.remove("done")); };

    function play(k) {
      if (finale) { finale = false; scr.classList.remove("tz-all"); beam.style.opacity = ""; wipe(); }
      const w = WEB[k], from = ang(k), p = P(from, R);
      i = k; el = 0; hit = 0; len = ASK + (w[3].length - 1) * GAP + HOLD;
      clear();
      const nx = nextOf(k), to = nx < 0 ? from + 360 : ang(nx);
      a0 = from; turn = ((to - from) % 360 + 360) % 360 || 360; if (turn < 150) turn += 360; // the beam reaches the next story's source just in time
      $$(".tz-src").forEach(t => t.classList.toggle("on", t.dataset.k === w[1]));
      btns.forEach((b, j) => { b.setAttribute("aria-pressed", j === k); b.classList.toggle("next", j === nx); if (j !== k) b.firstChild.style.transform = ""; });
      if (bar.scrollWidth > bar.clientWidth) bar.scrollTo({ left: k ? btns[k].offsetLeft - 130 : 0, behavior: "smooth" });
      group = document.createElementNS("http://www.w3.org/2000/svg", "g"); group.innerHTML = `<circle class="tz-pt" cx="${p[0]}" cy="${p[1]}" r="8"/>`; wire.append(group);
      // who might it be? the right ones and a few others flicker
      const names = w[3].map(c => c[0]), others = Object.keys(node).filter(n => !names.includes(n)).sort(() => Math.random() - .5).slice(0, 7);
      [...names, ...others].forEach(n => { node[n].style.setProperty("--d", (-Math.random()).toFixed(2) + "s"); node[n].classList.add("may"); });
      $(".tz-h").innerHTML = `<div class="tz-n">${S(ICON[w[1]])}<span>From ${w[1]}</span><span>Story ${k + 1} of ${WEB.length}</span></div><h3>${w[2]}</h3>`;
      list.style.setProperty("--n", w[3].length);
      list.innerHTML = `<p class="tz-q">Which companies feel this?</p>` + w[3].map((c, j) => `<div class="tz-l wait" style="--w:${[62, 48, 70, 54][j]}%"></div>`).join("");
      if (calm) { while (hit < w[3].length) connect(hit++); finish(); }
    }
    function connect(j) {
      const w = WEB[i], [c, why] = w[3][j], a = P(ang(i), R), b = P(POS[c][0], R * POS[c][1]);
      if (!j) { $$(".tz-co").forEach(x => x.classList.remove("may")); $(".tz-q").textContent = `It reaches ${["", "one company", "two companies", "three companies", "four companies"][w[3].length]}:`; }
      const f = .35 * Math.min(1, Math.hypot(a[0] - b[0], a[1] - b[1]) / 260), m = [0, 1].map(n => (a[n] + b[n]) / 2 * (1 - f) + 300 * f), z = q => q.map(n => n.toFixed(1)).join(" "), d = `M${z(a)}Q${z(m)} ${z(b)}`;
      const t = document.createElementNS("http://www.w3.org/2000/svg", "g");
      t.innerHTML = `<path class="tz-lk" pathLength="1" d="${d}"/>` + (calm ? "" : `<circle class="tz-dt" r="4.5" fill="#ffd9d4" opacity="0"><animateMotion dur="1.6s" begin="indefinite" repeatCount="indefinite" path="${d}"/></circle>`);
      const g = group; g.append(t);
      const row = list.querySelectorAll(".tz-l")[j]; row.className = "tz-l on"; row.innerHTML = `${arrow}<div><b>${E(FULL[c] || c)}</b><span>${why}</span></div>`;
      if (!done.has(i)) setCount(links + 1);
      const land = () => { if (g !== group || finale) return node[c].classList.add("met"); node[c].classList.add("met", "now"); const q = t.querySelector(".tz-dt"); if (q) { q.setAttribute("opacity", ".95"); try { q.firstElementChild.beginElement(); } catch {} } };
      calm ? land() : setTimeout(land, 520);
    }
    const finish = () => { done.add(i); btns[i].classList.add("done"); btns[i].firstChild.style.transform = ""; };
    function end() { // every line at once
      finale = true; el = 0; clear(); scr.classList.add("tz-all"); beam.style.opacity = "0";
      btns.forEach(b => { b.setAttribute("aria-pressed", "false"); b.classList.remove("next"); });
      $$(".tz-src").forEach(t => t.classList.add("on"));
      $(".tz-h").innerHTML = `<div class="tz-n"><span>That was under a minute</span></div><h3>${WEB.length} stories. ${total} links.</h3>`;
      list.innerHTML = `<div class="tz-f"><p>Now picture it with your own companies, for every story, all day long.</p><a class="tz-cta" href="${X}" target="_blank" rel="noopener">Hear about the launch on X</a></div>`;
      if (bar.scrollWidth > bar.clientWidth) bar.scrollTo({ left: 0, behavior: "smooth" });
    }
    const stay = b => { b.addEventListener("pointerenter", e => { if (e.pointerType === "mouse") hover = true; }); b.addEventListener("pointerleave", () => { hover = false; }); };
    stay(list); stay($(".tz-h"));
    btns.forEach(b => b.addEventListener("click", () => { if (!finale && el >= len - 600) finish(); play(+b.dataset.i); }));
    play(0);
    if (calm) return;
    new IntersectionObserver(e => { seen = e.at(-1).isIntersecting; }, { threshold: .12 }).observe($(".tz-a")); // off screen = waits
    const frame = t => {
      const dt = Math.min(60, t - last); last = t;
      if (seen && !(hover && (finale || el > ASK + WEB[i][3].length * GAP))) {
        el += dt;
        if (finale) { if (el > END) play(0); }
        else {
          const w = WEB[i][3]; while (hit < w.length && el >= ASK + hit * GAP) connect(hit++);
          const f = Math.min(1, el / len); btns[i].firstChild.style.transform = `scaleX(${f})`; beam.style.transform = `rotate(${(a0 + turn * f) % 360}deg)`;
          if (f === 1) { finish(); const n = nextOf(i); n < 0 ? end() : play(n); }
        }
      }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(t => { last = t; frame(t); });
  };
  document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", start) : start();
})();
