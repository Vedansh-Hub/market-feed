// Light / dark switch on the side pages (owner, 19 Dec: "switch on all pages, some are text heavy"; "a flip on a
// page should remain on that page only"). Each page keeps its own choice in localStorage "theme:<page>" (button's
// data-key; the <head> script reads it first). A page never flipped follows the live page's "theme", then the device.
(() => {
  if (window.MKTPane) return; // the chat beside the live feed follows the feed's light / dark (chat.html)
  const root = document.documentElement, btn = document.getElementById("themeBtn"), q = matchMedia("(prefers-color-scheme: dark)");
  const KEY = btn?.dataset.key || "theme:" + (location.pathname.split("/").pop().replace(/\.html$/, "") || "page");
  const get = k => { try { const v = localStorage.getItem(k); return v === "light" || v === "dark" ? v : null; } catch { return null; } };
  const isDark = () => { const t = root.dataset.theme; return t ? t === "dark" : q.matches; };
  const paint = () => {
    const d = isDark(); root.classList.toggle("is-dark", d);
    const m = document.getElementById("themeColor"); if (m) m.content = d ? "#171a1e" : "#fdfcfa";
    if (btn) btn.title = btn.ariaLabel = d ? "Switch this page to light mode" : "Switch this page to dark mode";
  };
  // data-default="light" on the button (owner, 19 Dec, /pib): never flipped here = that, not the live page's choice.
  const apply = () => { const t = get(KEY) || btn?.dataset.default || get("theme"); if (t) root.dataset.theme = t; else delete root.dataset.theme; paint(); };
  paint(); q.addEventListener("change", paint);
  const flip = () => {
    const next = isDark() ? "light" : "dark";
    root.dataset.theme = next; paint();
    try { localStorage.setItem(KEY, next); } catch {}
  };
  btn?.addEventListener("click", () => window.MKTFlip ? MKTFlip(btn, flip) : flip()); // the circle: docs/flip.js
  // Same page open in another tab, or the live page's choice changing (only matters until this page is flipped).
  addEventListener("storage", e => { if (e.key === KEY || e.key === "theme") apply(); });
  addEventListener("pageshow", e => { if (e.persisted) apply(); });
})();
