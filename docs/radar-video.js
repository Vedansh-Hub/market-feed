// The Radar film at the top of the preview page (owner, 25 Dec: "put these videos on radar preview page"). radar-teaser.js calls
// MKTRadarVideo(box); devices with the Console key never load it.
//  - Four files in docs/video/: computer (wide) or phone (upright), dark or light. Same film to the frame, so when the page's light / dark
//    switch is flipped, or a phone is turned, the other file opens at the same second and takes over (owner asked for exactly that).
//    The old picture stays until the new one is running.
//  - It starts by itself without sound (browsers block sound until a tap); "Play with sound" starts it again from the beginning.
//    Data saver or the less-motion setting = it waits for a tap. Out of sight = it pauses, back in sight = it carries on.
//  - Two <video> elements for the whole visit, never new ones: Safari allows sound per element, once it has been touched by a tap.
//  - A new film = raise V, or browsers may keep the old one. sw.js leaves .mp4 files alone (they are read in pieces).
(() => {
  const V = 3;
  const css = `
.rv{--fw:max(min(100%,400px),min(100%,(100svh - var(--rvr,268px))*16/9));position:relative;margin:12px auto 0;text-align:left}
.rv.up{--fw:max(200px,min(100%,(100svh - var(--rvr,268px))*9/16))}
.rv-p{position:relative;width:var(--fw);margin:0 auto;aspect-ratio:16/9;border-radius:14px;overflow:hidden;cursor:pointer;background:#111;box-shadow:0 0 0 1px light-dark(#d9d5ce,#3a373d)}.rv.up .rv-p{aspect-ratio:9/16}
.rv.lt .rv-p{background:#f3efe8}
.rv-p video,.rv-p img{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;display:block}.rv-p video{opacity:0;transition:opacity .22s}.rv-p video.on{opacity:1}.rv-p video.top{z-index:1}
.rv-p img{z-index:2;opacity:0;transition:opacity .35s;pointer-events:none}.rv.still .rv-p img{opacity:1}
.rv button{all:unset;box-sizing:border-box;cursor:pointer;-webkit-tap-highlight-color:transparent}.rv button:focus-visible,.rv input:focus-visible{outline:2px solid var(--ink);outline-offset:2px}
.rv svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;display:block;flex:none}
.rv .rv-big{position:absolute;z-index:3;left:50%;bottom:7%;transform:translateX(-50%);display:inline-flex;align-items:center;gap:9px;min-height:46px;padding:0 20px 0 16px;border-radius:23px;background:#c0392f;color:#fff;font-size:15.5px;font-weight:650;white-space:nowrap;box-shadow:0 3px 16px rgba(0,0,0,.35)}.rv .rv-big[hidden]{display:none}.rv .rv-big:hover{background:#a93027}
.rv-b{width:max(var(--fw),min(100%,360px));margin:0 auto;display:flex;align-items:center;gap:4px;padding:5px 0 0;color:var(--txt,var(--ink))}.rv-b button{width:40px;height:40px;display:grid;place-items:center;border-radius:50%;flex:none}.rv-b button:hover{background:light-dark(#efece6,#2e2b30)}
.rv-t{font-size:13px;font-variant-numeric:tabular-nums;color:var(--grey);white-space:nowrap;padding:0 4px 0 8px}
.rv-b input{flex:1;min-width:0;height:28px;margin:0;-webkit-appearance:none;appearance:none;background:none;cursor:pointer}
.rv-b input::-webkit-slider-runnable-track{height:4px;border-radius:2px;background:linear-gradient(90deg,#c0392f var(--v,0%),light-dark(#d5d1ca,#4a464c) 0)}.rv-b input::-moz-range-track{height:4px;border-radius:2px;background:linear-gradient(90deg,#c0392f var(--v,0%),light-dark(#d5d1ca,#4a464c) 0)}
.rv-b input::-webkit-slider-thumb{-webkit-appearance:none;width:14px;height:14px;margin-top:-5px;border-radius:50%;background:#c0392f}.rv-b input::-moz-range-thumb{width:14px;height:14px;border:0;border-radius:50%;background:#c0392f}
.rv:fullscreen{width:100%;max-width:none;margin:0;background:#000;color-scheme:dark;display:flex;flex-direction:column}.rv:fullscreen .rv-p,.rv:fullscreen .rv-b{width:100%;box-sizing:border-box}.rv:fullscreen .rv-p{flex:1;min-height:0;aspect-ratio:auto;border-radius:0;box-shadow:none}.rv:fullscreen .rv-b{padding:4px 12px 8px;color:#fff}.rv:fullscreen .rv-t{color:#bbb}.rv.lt:fullscreen{background:#f3efe8;color-scheme:light}.rv.lt:fullscreen .rv-b{color:#1d1d1f}.rv.lt:fullscreen .rv-t{color:#5f5f63}
@media(max-width:350px){.rv-t span{display:none}}
@media(max-width:820px){.rv{--rvr:250px}.rv.up .rv-big{bottom:12%}
html.rvrun .pg-mbtn:not([aria-expanded=true]){opacity:0;pointer-events:none}} /* phones: the round menu button would lie on the film; it is back on pause, at the end and further down */
html.rvsee body #toTop{opacity:0;pointer-events:none}html.rvsee .pg-mbtn{border-radius:50%!important} /* "back to top" would lie on it too, and the film IS the top */
@media(prefers-reduced-motion:reduce){.rv *{transition:none!important}}`;
  const I = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  const PLAY = I('<path d="M7 4.5v15l12-7.5z" fill="currentColor"/>'), PAUSE = I('<path d="M8 5v14M16 5v14" stroke-width="3.4"/>');
  const SPK = '<path d="M4 9.5v5h3.5L12 19V5L7.5 9.5z" fill="currentColor"/>', LOUD = I(SPK + '<path d="M15.5 9a4.2 4.2 0 0 1 0 6M18.3 6.3a8 8 0 0 1 0 11.4"/>'), MUTE = I(SPK + '<path d="m16 9.5 5 5M21 9.5l-5 5"/>');
  const FULL = I('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>');
  const mmss = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

  window.MKTRadarVideo = box => {
    const root = document.documentElement, dark = matchMedia("(prefers-color-scheme: dark)"), tall = matchMedia("(max-width:820px) and (orientation:portrait)");
    const quiet = !!navigator.connection?.saveData || matchMedia("(prefers-reduced-motion:reduce)").matches;
    const st = document.createElement("style"); st.textContent = css; document.head.append(st);
    box.className = "rv";
    box.innerHTML = `<div class="rv-p"><video playsinline muted preload="none" aria-label="Film: how Radar works"></video><video playsinline muted preload="none" aria-hidden="true"></video><img alt=""><button type="button" class="rv-big" hidden></button></div>
      <div class="rv-b"><button type="button" data-a="play"></button><input type="range" min="0" max="1000" value="0" aria-label="Place in the film"><span class="rv-t">0:00</span><button type="button" data-a="sound"></button><button type="button" data-a="full" aria-label="Full screen" title="Full screen">${FULL}</button></div>`;
    const $ = s => box.querySelector(s), pic = $(".rv-p"), still = $("img"), big = $(".rv-big"), bar = $("input"), time = $(".rv-t");
    const bPlay = $("[data-a=play]"), bSound = $("[data-a=sound]"), bFull = $("[data-a=full]");
    let [v, spare] = box.querySelectorAll("video");
    let want = !quiet;     // the reader wants it running (or it started by itself)
    let sound = false, done = false, seen = true, drag = false, job = 0, file = "";
    const DUR = 78.75, dur = () => v.duration || DUR;

    const name = () => {
      const t = root.dataset.theme, d = t ? t === "dark" : dark.matches;
      return `${tall.matches ? "phone" : "computer"}-${d ? "dark" : "light"}`;
    };
    const dress = f => {
      file = f; box.classList.toggle("up", f.startsWith("phone")); box.classList.toggle("lt", f.endsWith("light"));
      still.src = `video/radar-${f}.jpg?v=${V}`;
    };
    const url = f => `video/radar-${f}.mp4?v=${V}`;

    const paint = () => {
      const on = !v.paused && !v.ended;
      bPlay.innerHTML = on ? PAUSE : PLAY; bPlay.ariaLabel = bPlay.title = on ? "Pause" : "Play";
      bSound.innerHTML = sound ? LOUD : MUTE; bSound.ariaLabel = bSound.title = sound ? "Sound off" : "Sound on";
      const label = done ? "Watch again" : sound && want ? "" : on || want ? "Play with sound" : !v.currentTime ? "Play the film" : "";
      big.hidden = !label; if (label && big.dataset.l !== label) { big.dataset.l = label; big.innerHTML = (label === "Play with sound" ? LOUD : PLAY) + `<span>${label}</span>`; }
      root.classList.toggle("rvrun", on && seen); root.classList.toggle("rvsee", seen);
      box.classList.toggle("still", done || (!want && !v.currentTime));
    };
    const clock = () => {
      const t = done ? dur() : v.currentTime;
      if (!drag) bar.value = Math.round(t / dur() * 1000);
      bar.style.setProperty("--v", bar.value / 10 + "%"); bar.setAttribute("aria-valuetext", mmss(t));
      time.innerHTML = `${mmss(drag ? bar.value / 1000 * dur() : t)}<span> / ${mmss(Math.round(dur()))}</span>`;
    };
    // Run or rest, whichever the reader's wish and the screen say. If the browser refuses sound, it goes on without.
    const run = (el = v) => {
      if (!want || !seen || done) { el.pause(); paint(); return Promise.resolve(); }
      el.muted = !sound;
      return el.play().catch(e => {
        if (e.name !== "NotAllowedError") return;
        if (sound) { sound = false; el.muted = true; return el.play().catch(() => { want = false; }); }
        want = false;
      }).finally(paint);
    };
    const begin = () => { want = true; done = false; run(); paint(); };
    const loud = () => { // from a tap: both elements get the browser's leave to make sound
      sound = true; v.muted = false; spare.muted = false;
      if (!spare.dataset.busy) spare.load();
    };

    // The other file takes over at the same second
    const swap = async () => {
      const f = name(); if (f === file || v.webkitDisplayingFullscreen) return;
      const me = ++job;
      if (!v.currentTime && v.paused || done) { // nothing on the screen but the still picture
        dress(f); delete spare.dataset.busy; v.src = url(f); clock(); if (want && !done) run(); return paint();
      }
      const n = spare, old = v, // asked again and again rather than by event: Safari says "canplay" before the jump is done, and not again after it
        wait = ok => new Promise(r => { const look = () => ok() || me !== job ? r() : setTimeout(look, 40); look(); });
      n.dataset.busy = 1; n.classList.remove("on"); n.muted = true; n.preload = "auto"; n.src = url(f); n.load();
      await wait(() => n.readyState >= 1); if (me !== job) return;
      n.currentTime = Math.min(DUR - .1, old.currentTime + (old.paused ? 0 : .5)); // a little ahead: the old one runs on while this one loads
      await wait(() => n.readyState >= 3 && !n.seeking); if (me !== job) return;
      if (old.currentTime > n.currentTime + .15) { // loading took longer than that: hold the picture and take over from there
        old.pause(); n.currentTime = old.currentTime;
        await wait(() => n.readyState >= 3 && !n.seeking); if (me !== job) return;
      }
      while (!old.paused && !old.ended && old.currentTime < n.currentTime - .02) { await new Promise(r => setTimeout(r, 12)); if (me !== job) return; }
      if (old.ended) { done = true; }
      v = n; spare = old;
      if (Math.abs(old.currentTime - n.currentTime) > .4) n.currentTime = old.currentTime; // moved by hand meanwhile
      await run(n); if (me !== job) return;
      dress(f); n.classList.add("on", "top"); old.classList.remove("top");
      n.removeAttribute("aria-hidden"); n.ariaLabel = "Film: how Radar works"; old.setAttribute("aria-hidden", "true");
      old.pause(); paint(); clock();
      setTimeout(() => { if (me !== job) return; old.classList.remove("on"); old.removeAttribute("src"); old.load(); delete old.dataset.busy; }, 260); // stop loading the old file
    };

    for (const el of [v, spare]) {
      el.addEventListener("timeupdate", () => { if (el === v) clock(); });
      el.addEventListener("loadedmetadata", () => { if (el === v) clock(); });
      for (const ev of ["play", "playing", "pause"]) el.addEventListener(ev, () => { if (el === v) paint(); });
      el.addEventListener("ended", () => { if (el !== v) return; done = true; want = false; paint(); clock(); });
      // iPhone's own full screen: its controls decide; afterwards the page's colour or shape may have changed
      el.addEventListener("webkitendfullscreen", () => { if (el !== v) return; sound = !v.muted; want = !v.paused; paint(); swap(); });
    }
    const toggle = () => {
      if (done) { v.currentTime = 0; return begin(); }
      if (want && !v.paused) { want = false; v.pause(); paint(); } else begin();
    };
    const fromStart = () => { loud(); v.currentTime = 0; begin(); };
    big.addEventListener("click", e => { e.stopPropagation(); fromStart(); });
    pic.addEventListener("click", () => (!sound || done) && !big.hidden ? fromStart() : toggle());
    bPlay.addEventListener("click", toggle);
    bSound.addEventListener("click", () => { if (sound) { sound = false; v.muted = true; } else loud(); paint(); });
    bar.addEventListener("input", () => { drag = true; clock(); });
    bar.addEventListener("change", () => { drag = false; const t = Math.min(bar.value / 1000 * dur(), dur() - .1); done = false; v.currentTime = t; if (want) run(); paint(); clock(); });
    bFull.addEventListener("click", () => {
      if (document.fullscreenElement) document.exitFullscreen();
      else if (box.requestFullscreen) box.requestFullscreen().catch(() => {});
      else if (v.webkitEnterFullscreen) try { v.webkitEnterFullscreen(); } catch {}
    });
    new IntersectionObserver(e => { const was = seen; seen = e.at(-1).intersectionRatio >= .25 || !!document.fullscreenElement; if (seen !== was) { run(); paint(); } }, { threshold: [0, .25] }).observe(pic);
    new MutationObserver(swap).observe(root, { attributes: true, attributeFilter: ["data-theme"] });
    dark.addEventListener("change", swap); tall.addEventListener("change", swap);

    dress(name()); v.classList.add("on", "top"); v.src = url(file); if (!quiet) v.preload = "auto";
    paint(); clock(); if (want) run();
    return { busy: () => !v.paused && seen }; // the page never moves by itself while the film runs in sight
  };
})();
