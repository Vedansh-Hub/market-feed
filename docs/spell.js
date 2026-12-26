// "Did you mean reliance?" (owner, 26 Dec): one spelling helper for every search box (live feed, Archive, PIB, Insights).
// It speaks up ONLY when a search finds nothing, and only offers words that do find something. It asks, never changes what
// was typed by itself. Everything runs on the reader's device after the search; no AI, $0.
//   known words = headlines (this page's, else the copy kept on the device, else the live list) + company names (stocks.json)
//   closest one = edit distance: how many letters must be added, dropped, changed or swapped to get from one word to the other
//   MKTSpell.show(place, typed, count, texts)   count(words) = how many it finds (number or promise); texts = this page's own
// Test: test/check-spell.mjs
(() => {
  const API = "https://api.mktflash.in/";
  const TRIES = 2;                  // corrected searches tried at most (each may be one request)
  // Edit distance with neighbour swaps ("relaince" → "reliance" = 1); gives up above `max`.
  function dist(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    let older = null, prev = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
      const row = [i]; let least = i;
      for (let j = 1; j <= b.length; j++) {
        let d = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d = Math.min(d, older[j - 2] + 1);
        row.push(d); if (d < least) least = d;
      }
      if (least > max) return max + 1;
      older = prev; prev = row;
    }
    return prev[b.length];
  }
  // word → in how many texts it stands. `sure` = names that count as real words even if they stand there once.
  function vocab(texts, names = []) {
    const n = new Map();
    for (const t of texts) for (const w of new Set(String(t || "").toLowerCase().match(/[a-z]{4,}/g))) n.set(w, (n.get(w) || 0) + 1);
    for (const w of [...n.keys()]) if (n.get(w) < 2) n.delete(w); // once only: may be a typo itself
    for (const t of names) for (const w of String(t).toLowerCase().match(/[a-z]{4,}/g) || []) n.set(w, Math.max(2, n.get(w) || 0));
    return n;
  }
  const near = (w, words) => {
    const max = w.length >= 6 ? 2 : 1, out = [];
    for (const [x, n] of words) {
      const d = dist(w, x, max);
      if (d > max || (d === 2 && x[0] !== w[0])) continue; // two letters off: at least the first one must be right
      out.push([x, d * 10 + (x[0] === w[0] ? 0 : 4) - Math.log2(n)]);
    }
    return out.sort((a, b) => a[1] - b[1]).slice(0, 3).map(x => x[0]);
  };
  // What may have been meant, best first; [] = every word is known, or nothing is close.
  function fix(typed, words) {
    const all = [...words.keys()], ws = String(typed).toLowerCase().split(/\s+/).filter(Boolean).slice(0, 8);
    const alt = ws.map(w => /^[a-z]{4,24}$/.test(w) && !all.some(x => x.includes(w)) ? near(w, words) : []);
    if (!alt.some(a => a.length)) return [];
    const best = ws.map((w, i) => alt[i][0] || w), out = [best.join(" ")];
    alt.forEach((a, i) => { for (const x of a.slice(1)) out.push(best.map((w, j) => j === i ? x : w).join(" ")); });
    return out;
  }

  let loaded = null;
  // For pages that don't hold the headlines themselves. Fetched once, only after a search that found nothing.
  const load = () => loaded ||= (async () => {
    const titles = l => l.map(it => `${it.title || ""} ${it.summary || ""}`);
    let texts = [], names = [];
    try { const c = JSON.parse(localStorage.getItem("deviceFeed")); texts = titles(Array.isArray(c) ? c : c.items || []); } catch {}
    const get = async u => { const r = await fetch(u); if (!r.ok) throw 0; return r.json(); };
    await Promise.all([
      texts.length >= 250 ? null : get(API).then(d => { texts = titles(d.items || []); }).catch(() => {}),
      get("stocks.json").then(d => { names = d.list.map(r => r[1]); }).catch(() => {}),
    ]);
    if (!texts.length && !names.length) loaded = null; // offline: try again next time
    return { texts, names };
  })();

  let last = null; // { key, offer }: the same empty search is often drawn again
  function offer(typed, count, texts) {
    const key = typed.trim().toLowerCase();
    if (last?.key === key && !texts) return last.offer;
    const pick = async words => {
      for (const q of fix(key, words).slice(0, TRIES)) { const n = await count(q); if (n > 0) return { q, n }; }
      return null;
    };
    const o = (texts ? Promise.resolve(vocab(texts)) : load().then(l => vocab(l.texts, l.names))).then(pick).catch(() => null);
    if (!texts) last = { key, offer: o };
    return o;
  }

  const css = document.createElement("style");
  css.textContent = `.dym{margin:12px 0 0;font:inherit;font-size:14.5px;line-height:1.5;color:var(--grey);text-align:inherit}
.dym button{all:unset;box-sizing:border-box;cursor:pointer;margin:0 2px;padding:5px 13px;border:1px solid var(--line);border-radius:16px;background:var(--chip,transparent);color:var(--ink);font-weight:700;overflow-wrap:anywhere}
.dym button:hover{border-color:var(--grey)}.dym button:focus-visible{outline:2px solid var(--ink);outline-offset:2px}`;
  document.head.append(css);

  async function show(place, typed, count, texts) {
    const box = document.querySelector("#q"), was = box?.value;
    if (!place || !box || !typed.trim()) return;
    const o = await offer(typed, count, texts);
    if (!o || !place.isConnected || box.value !== was || place.querySelector(".dym")) return; // typed on, or drawn anew meanwhile
    const p = document.createElement("p"), b = document.createElement("button");
    p.className = "dym"; b.type = "button"; b.textContent = o.q;
    b.setAttribute("aria-label", `Search for ${o.q}`);
    p.append("Did you mean ", b, "?");
    b.addEventListener("click", () => { box.value = o.q; box.dispatchEvent(new Event("input", { bubbles: true })); });
    place.append(p);
  }
  window.MKTSpell = { dist, vocab, fix, show };
})();
