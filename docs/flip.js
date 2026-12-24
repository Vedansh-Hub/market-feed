// The light / dark change as a circle (owner, 24 Dec: the instant jump was "not very UI aesthetic"; picked "Circle" from
// a try-it page with six, project files theme-switch/, "just a little slower"). Used by the live feed, theme.js and /policy:
//   MKTFlip(button, change)   change() = switch the colours; it runs once, on every device.
// The browser takes a picture of the old page, change() runs, and the new page opens in a growing circle from the button
// while the sun turns into the moon (View Transitions). Less-motion setting or an older browser = switched at once.
(() => {
  const root = document.documentElement, calm = matchMedia("(prefers-reduced-motion: reduce)");
  const T = 750; // ms, the whole circle (the try-it page had 550)
  const css = document.createElement("style");
  css.textContent = `
html[data-flip] *,html[data-flip] ::before,html[data-flip] ::after{transition:none!important} /* red / bronze rows have a slow colour change of their own: they lagged behind the page */
html[data-flip=on] #themeBtn{view-transition-name:sunmoon}
html[data-flip=on]::view-transition-group(*),html[data-flip=on]::view-transition-image-pair(*){animation:none}
html[data-flip=on]::view-transition-old(root){animation:none;mix-blend-mode:normal}
html[data-flip=on]::view-transition-new(root){mix-blend-mode:normal;animation:flipCircle ${T}ms cubic-bezier(.45,0,.25,1) both}
html[data-flip=on]::view-transition-old(sunmoon){mix-blend-mode:normal;animation:flipOut ${T * .44}ms ease-in both}
html[data-flip=on]::view-transition-new(sunmoon){mix-blend-mode:normal;animation:flipIn ${T * .76}ms cubic-bezier(.3,1.5,.5,1) ${T * .22}ms both}
@keyframes flipCircle{from{clip-path:circle(0 at var(--fx) var(--fy))}to{clip-path:circle(var(--fr) at var(--fx) var(--fy))}}
@keyframes flipOut{to{transform:rotate(80deg) scale(.2);opacity:0}}
@keyframes flipIn{from{transform:rotate(-100deg) scale(.2);opacity:0}}`;
  document.head.append(css);

  let run = null, n = 0;
  window.MKTFlip = (btn, change) => {
    const me = ++n, end = () => { if (n === me) { run = null; delete root.dataset.flip; } };
    run?.skipTransition();
    if (!document.startViewTransition || calm.matches) {
      root.dataset.flip = "now"; change();
      return void setTimeout(end, 60);
    }
    const b = btn.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2;
    root.style.setProperty("--fx", x + "px"); root.style.setProperty("--fy", y + "px");
    root.style.setProperty("--fr", Math.ceil(Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y))) + "px");
    root.dataset.flip = "on";
    run = document.startViewTransition(change);
    run.ready.catch(() => {}); // cut short (another tap, tab hidden): the colours have changed all the same
    run.finished.then(end, end);
  };
  // While the circle grows, the browser gives every tap to the page as a whole. So a tap ends the circle at once and is
  // passed on to whatever is under the finger.
  addEventListener("click", e => {
    if (!run || e.target !== root) return;
    const go = () => setTimeout(() => { // after this tap has run its course, or "tap outside" would close what it opens
      const el = document.elementFromPoint(e.clientX, e.clientY)?.closest("a,button,label,input,textarea,summary,[role=button]");
      el?.matches("input,textarea") && el.focus(); el?.click();
    });
    const t = run; t.skipTransition(); t.finished.then(go, go);
  }, true);
})();
