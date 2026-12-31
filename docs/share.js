// MKT Flash share cards (owner, 20 Dec; plan https://claude.ai/artifact/N2QQtF1kiheMNH4KUhWo4L).
// One engine for every page: the Share menu (Picture | Picture + Link | Link, then "Send to") and the
// picture itself, drawn on the reader's own device (canvas; no server, no AI, nothing on the headline path).
// Every picture has the same frame as the headline card the owner picked (design "B v2"): red top line,
// white banner with the MKT FLASH logo + one label pill, the card's own middle, footer "… · mktflash.in" (a publisher's story: "Full story · <publisher>").
// Owner's rules: HD with no compromise (1440 px wide PNG; only a card too tall for iPhones' ~16.7 M pixel
// limit drops to 1080 / 720 wide), and long cards are NEVER cut: the picture just gets longer.
// A page calls MKTShare.open(button, item):
//   item = { title, link, copy?, copied?, chat?, waText?, card: () => spec }
//   pics: false = no Picture / Picture + Link buttons (Insights, owner 31 Dec); X then opens its post box with title + link at once,
//   on the owner's device the X card with Link + the "Post for @mktFlashfeed" box
//   spec = { label?: {t, c, edge?, fill?}, blocks: [...], footL?, footR?, story?, bg?, name? }
// Blocks (drawn top to bottom inside the body): meta, title, tags, box, text, bullets, rows, list, verdict,
// stats, big, chart, gap. Rich text = a string or an array of segments {t, w, c, i (italic), del, ins, serif}.
(() => {
  if (window.MKTShare) return;
  const INTER = "Inter,system-ui,sans-serif", SERIF = "Newsreader,Georgia,serif";
  const P = 20, MAXPX = 16e6, W0 = 360; let W = W0, IN = W - 2 * P; // iPhone canvases stop at ~16.7 M pixels
  const RED = "#c0392f", INK = "#1d1f22", TXT = "#3d4046", GREY = "#8f949b", LINE = "#f0eeea";

  // ---------- text ----------
  const segsOf = t => Array.isArray(t) ? t : [{ t: String(t ?? "") }];
  const fontOf = s => `${s.i ? "italic " : ""}${s.w || 400} ${s.s || 13}px ${s.serif ? SERIF : INTER}`;
  function spacing(x, v) { if (x.letterSpacing !== undefined) x.letterSpacing = v; }
  // Words (with their own fonts) → lines of runs that fit in max px. A word longer than a line stays whole.
  function lay(x, segs, max, base) {
    const lines = [[]]; let lw = 0;
    for (const s0 of segsOf(segs)) {
      const s = { ...base, ...s0 };
      for (const w of String(s.t).replace(/\s+/g, " ").split(/( )/).filter(Boolean)) {
        x.font = fontOf(s); spacing(x, s.ls || "0px");
        const cur = lines[lines.length - 1];
        if (w === " ") { if (cur.length) { const wd = x.measureText(" ").width; cur.push({ ...s, t: " ", x: lw, wd }); lw += wd; } continue; }
        const wd = x.measureText(w).width;
        if (lw + wd > max && cur.some(r => r.t !== " ")) {
          while (cur.length && cur[cur.length - 1].t === " ") cur.pop();
          lines.push([]); lw = 0;
        }
        lines[lines.length - 1].push({ ...s, t: w, x: lw, wd }); lw += wd;
      }
    }
    while (lines.length > 1 && !lines[lines.length - 1].length) lines.pop();
    return lines;
  }
  function drawLine(x, line, left, base) {
    for (const r of line) {
      x.font = fontOf(r); spacing(x, r.ls || "0px");
      if (r.ins && r.t !== " ") { x.fillStyle = "#e3efdf"; x.fillRect(left + r.x - 1, base - (r.s || 13) * .85, r.wd + 2, (r.s || 13) * 1.2); }
      x.fillStyle = r.c || TXT; x.fillText(r.t, left + r.x, base);
      if (r.del && r.t !== " ") { x.fillStyle = r.c || TXT; x.fillRect(left + r.x, base - (r.s || 13) * .32, r.wd, 1); }
    }
    spacing(x, "0px");
  }
  // Rich text block: returns the new y. lh = line height; first baseline at y + lh * .75.
  function para(x, d, segs, left, y, max, base, lh) {
    const lines = lay(x, segs, max, base);
    if (d) lines.forEach((l, i) => drawLine(x, l, left, y + lh * (i + .74)));
    return y + lines.length * lh;
  }
  const rr = (x, X, Y, w, h, r) => { x.beginPath(); x.roundRect ? x.roundRect(X, Y, w, h, r) : x.rect(X, Y, w, h); };

  // ---------- blocks: each draws (when d) and returns the new y ----------
  const BLOCKS = {
    gap: (x, d, b, y) => y + (b.h || 8),
    by(x, d, b, y) { // who wrote it, right under the publisher's line
      return para(x, d, "By " + b.t, P, y - 7, IN, { w: 600, s: 12.5, c: "#5b5f66" }, 18) + 8;
    },
    meta(x, d, b, y) { // small grey caps line, optional coloured dot
      const left = P + (b.dot ? 14 : 0);
      if (d && b.dot) { x.fillStyle = b.dot; x.beginPath(); x.arc(P + 4, y + 7.5, 4, 0, 7); x.fill(); }
      return para(x, d, String(b.t).toUpperCase(), left, y, IN - (left - P), { w: 700, s: 11.5, c: GREY, ls: ".4px" }, 16) + 8;
    },
    title(x, d, b, y) {
      return b.serif ? para(x, d, b.t, P, y, IN, { w: 600, s: 25, c: b.c || INK, serif: true }, 30.5) + 12
        : para(x, d, b.t, P, y, IN, { w: 800, s: 22, c: b.c || INK }, 27.5) + 12;
    },
    tags(x, d, b, y) {
      if (!b.t?.length) return y;
      x.font = `700 10px ${INTER}`; const rows = [[]]; let tx = 0;
      for (const t0 of b.t) { const t = String(t0).toUpperCase(), tw = x.measureText(t).width + 16; if (tx && tx + tw > IN) { rows.push([]); tx = 0; } rows[rows.length - 1].push([t, tw]); tx += tw + 5; }
      for (const row of rows) { let rx = P; if (d) for (const [t, tw] of row) { x.fillStyle = "#f1efeb"; rr(x, rx, y, tw, 20, 5); x.fill(); x.font = `700 10px ${INTER}`; x.fillStyle = "#2b2d31"; x.fillText(t, rx + 8, y + 13.5); rx += tw + 5; } y += 25; }
      return y + 8;
    },
    box(x, d, b, y) { // tinted box with a small caps label (Highlights / AI note)
      const lines = lay(x, b.t, IN - 26, { s: 13, c: TXT }), bh = 34 + lines.length * 21 + 6;
      if (d) {
        x.fillStyle = b.bg || "#f6f5f2"; rr(x, P, y, IN, bh, 10); x.fill();
        x.font = `700 10.5px ${INTER}`; spacing(x, ".5px"); x.fillStyle = b.c || "#686c72"; x.fillText(b.label || "HIGHLIGHTS", P + 13, y + 22); spacing(x, "0px");
        lines.forEach((l, i) => drawLine(x, l, P + 13, y + 22 + 21 * (i + 1)));
      }
      return y + bh + 12;
    },
    text(x, d, b, y) {
      const base = { s: b.s || 13, c: b.c || TXT, i: b.i, serif: b.serif, w: b.w };
      return para(x, d, b.t, P, y, IN, base, b.lh || Math.round((b.s || 13) * 1.62)) + (b.after ?? 10);
    },
    bullets(x, d, b, y) {
      for (const it of b.items) {
        if (d) { x.fillStyle = b.dot || RED; x.beginPath(); x.arc(P + 5, y + 10, 3, 0, 7); x.fill(); }
        y = para(x, d, it, P + 16, y, IN - 16, { s: 13, c: TXT }, 19.5) + 8;
      }
      return y + 4;
    },
    rows(x, d, b, y) { // label | value, thin line above each row
      const kw = b.kw || 96;
      for (const [k, v] of b.rows) {
        if (d) { x.fillStyle = LINE; x.fillRect(P, y, IN, 1); }
        const y1 = para(x, d, String(k).toUpperCase(), P, y + 7, kw - 8, { w: 700, s: 10.5, c: GREY, ls: ".3px" }, 18);
        const y2 = para(x, d, v, P + kw, y + 7, IN - kw, { s: 12.5, c: TXT }, 18);
        y = Math.max(y1, y2) + 7;
      }
      return y + 8;
    },
    list(x, d, b, y) { // time | headline + source (Important today)
      const tw = 60;
      for (const it of b.items) {
        if (d) { x.fillStyle = LINE; x.fillRect(P, y, IN, 1); }
        if (d) { x.font = `700 11.5px ${INTER}`; x.fillStyle = GREY; x.fillText(it.a || "", P, y + 8 + 14); }
        let y2 = para(x, d, it.t, P + tw, y + 8, IN - tw, { w: 700, s: 13, c: it.c || b.c || RED }, 18.5);
        if (it.sub) y2 = para(x, d, String(it.sub).toUpperCase(), P + tw, y2 + 2, IN - tw, { w: 700, s: 10, c: GREY, ls: ".3px" }, 14);
        y = y2 + 8;
      }
      return y + 8;
    },
    verdict(x, d, b, y) {
      if (d) { x.font = `800 30px ${INTER}`; spacing(x, "-.5px"); x.fillStyle = b.c || INK; x.fillText(b.big, P, y + 28); const w = x.measureText(b.big).width; spacing(x, "0px");
        if (b.small) { x.font = `700 11.5px ${INTER}`; spacing(x, ".4px"); x.fillStyle = GREY; x.fillText(String(b.small).toUpperCase(), P + w + 10, y + 27); spacing(x, "0px"); } }
      return y + 40;
    },
    stats(x, d, b, y) { // name … value, value coloured
      for (const [k, v, c] of b.rows) {
        if (d) { x.fillStyle = LINE; x.fillRect(P, y, IN, 1); x.font = `700 12.5px ${INTER}`; x.fillStyle = c || INK; const vw = x.measureText(v).width; x.fillText(v, P + IN - vw, y + 20); }
        x.font = `700 12.5px ${INTER}`; const vw = x.measureText(v).width;
        y = para(x, d, k, P, y + 6, IN - vw - 12, { s: 12.5, c: TXT }, 19) + 7;
      }
      if (b.note) y = para(x, d, b.note, P, y + 2, IN, { s: 11.5, c: "#686c72" }, 17);
      return y + 12;
    },
    big(x, d, b, y) { // a large number + its change
      y = para(x, d, b.v, P, y, IN, { w: 800, s: 30, c: INK, ls: "-.5px" }, 36);
      if (b.sub) y = para(x, d, b.sub, P, y, IN, { w: 800, s: 15, c: b.c || INK }, 21);
      return y + 10;
    },
    chart(x, d, b, y) { // last 12 values vs the year before; a = newest series, b = year before (same length)
      const h = 130, left = P + 26, right = P + IN - 4, top = y + 8, bot = y + h - 18;
      const vals = [...b.a, ...(b.b || [])].filter(v => v != null && isFinite(v));
      if (!vals.length) return y;
      let lo = Math.min(...vals), hi = Math.max(...vals); if (hi === lo) { hi += 1; lo -= 1; }
      const pad = (hi - lo) * .08; lo -= pad; hi += pad;
      const n = b.a.length, X = i => left + (n === 1 ? 0 : i * (right - left) / (n - 1)), Y = v => bot - (v - lo) / (hi - lo) * (bot - top);
      if (d) {
        x.font = `400 9px ${INTER}`; x.fillStyle = GREY;
        for (let k = 0; k < 3; k++) { const v = lo + (hi - lo) * (k + .5) / 3, yy = Y(v); x.fillStyle = LINE; x.fillRect(left, yy, right - left, 1); x.fillStyle = GREY; x.fillText(b.fmt ? b.fmt(v) : String(+v.toPrecision(3)), P, yy + 3); }
        const line = (arr, c, wd) => { x.strokeStyle = c; x.lineWidth = wd; x.lineJoin = "round"; x.lineCap = "round"; x.beginPath(); let on = false;
          arr.forEach((v, i) => { if (v == null || !isFinite(v)) { on = false; return; } on ? x.lineTo(X(i), Y(v)) : x.moveTo(X(i), Y(v)); on = true; }); x.stroke(); };
        if (b.b) line(b.b, "#c9c6c0", 2);
        line(b.a, b.c || "#1b64be", 2.6);
        const li = b.a.map((v, i) => v != null && isFinite(v) ? i : -1).filter(i => i >= 0).pop();
        if (li != null) { x.fillStyle = b.c || "#1b64be"; x.beginPath(); x.arc(X(li), Y(b.a[li]), 3.5, 0, 7); x.fill(); }
        x.font = `400 9px ${INTER}`; x.fillStyle = GREY; x.textAlign = "center";
        (b.labels || []).forEach((l, i) => { if (l && (i % Math.ceil(n / 6) === 0 || i === n - 1)) x.fillText(l, X(i), bot + 14); });
        x.textAlign = "left";
        const ly = y + h + 14; x.font = `800 11px ${INTER}`; x.fillStyle = b.c || "#1b64be"; x.fillText("━", P, ly); x.font = `400 11px ${INTER}`; x.fillStyle = "#686c72";
        x.fillText(b.la || "Last 12 months", P + 14, ly); const w1 = x.measureText(b.la || "Last 12 months").width;
        if (b.b) { x.font = `800 11px ${INTER}`; x.fillStyle = "#c9c6c0"; x.fillText("━", P + 26 + w1, ly); x.font = `400 11px ${INTER}`; x.fillStyle = "#686c72"; x.fillText(b.lb || "Year before", P + 40 + w1, ly); }
      }
      return y + h + 28;
    }
  };

  // ---------- the frame ----------
  function paint(x, spec, d, H) {
    let y = 4 + 56 + 18;
    if (d) {
      x.fillStyle = "#ffffff"; x.fillRect(0, 0, W, H);
      if (spec.bg) { x.fillStyle = spec.bg; x.fillRect(0, 61, W, H - 61 - 44); }
      x.fillStyle = RED; x.fillRect(0, 0, W, 4);
      // logo: MKT + red pill with the bolt + FLASH (copy of the page's .brand: change together)
      x.font = `800 18px ${INTER}`; x.fillStyle = "#2b2d31"; x.fillText("MKT", P, 38); const lx = P + x.measureText("MKT").width + 5;
      x.font = `800 14.4px ${INTER}`; const fw = x.measureText("FLASH").width + 1.5;
      x.fillStyle = RED; rr(x, lx, 22, fw + 25, 22, 5); x.fill();
      x.save(); x.translate(lx + 6, 26.5); x.scale(.76 * 9 / 26, 13 / 54); x.fillStyle = "#fff";
      x.beginPath(); x.moveTo(24, 0); x.lineTo(0, 32); x.lineTo(12, 32); x.lineTo(8, 54); x.lineTo(34, 20); x.lineTo(20, 20); x.lineTo(26, 0); x.closePath(); x.fill(); x.restore();
      x.font = `800 14.4px ${INTER}`; x.fillStyle = "#fff"; spacing(x, ".4px"); x.fillText("FLASH", lx + 18, 38.5); spacing(x, "0px");
      const L = spec.label;
      if (L?.t) { x.font = `800 10.5px ${INTER}`; spacing(x, "1px"); const lw = x.measureText(L.t).width + 18;
        x.fillStyle = L.fill || "#fff"; rr(x, W - P - lw, 20, lw, 24, 12); x.fill(); x.strokeStyle = L.edge || L.c; x.lineWidth = 1.5; x.stroke();
        x.fillStyle = L.c; x.fillText(L.t, W - P - lw + 9.5, 36); spacing(x, "0px"); }
      x.fillStyle = "#ebe9e5"; x.fillRect(0, 60, W, 1);
    }
    for (const b of spec.blocks) if (b && BLOCKS[b.k]) y = BLOCKS[b.k](x, d, b, y);
    if (spec.story) y += 15; // room for "Full story at <publisher>", just above the bottom divider
    y = Math.ceil(y + 6 + 44);
    if (d) {
      if (spec.story) { x.font = `400 11.5px ${INTER}`; x.fillStyle = GREY; const t = "Full story at "; x.fillText(t, P, H - 56); const w = x.measureText(t).width;
        x.font = `800 12px ${INTER}`; x.fillStyle = "#2b2d31"; x.fillText(spec.story, P + w, H - 56); }
      x.fillStyle = LINE; x.fillRect(0, H - 44, W, 1);
      x.font = `400 11.5px ${INTER}`; x.fillStyle = GREY; x.fillText(spec.footL ?? "Get headlines first", P, H - 18);
      x.font = `800 12px ${INTER}`; x.fillStyle = RED; const r = spec.footR || "mktflash.in"; x.fillText(r, W - P - x.measureText(r).width, H - 18);
    }
    return y;
  }
  const setW = w => { W = w; IN = W - 2 * P; };
  // X size (owner, 20 Dec): X shows a single picture whole only down to 4:5 (width:height), taller ones are cut
  // in the feed. So the X picture is drawn on a WIDER virtual card (same fonts = relatively smaller text, fewer
  // lines) until it fits 4:5, then scaled to 1440 px wide. Nothing is ever dropped; a card that already fits
  // stays as it is. Past 3x smaller text it stops shrinking and just gets taller (never cut).
  const XR = 1.25, XMAX = 3;
  function xWidth(x, spec) {
    let w = W0; setW(w); if (paint(x, spec, false, 0) <= w * XR) return w;
    let lo = W0, hi = W0 * XMAX; setW(hi); if (paint(x, spec, false, 0) > hi * XR) return hi;
    while (hi - lo > 4) { const m = (lo + hi) / 2; setW(m); if (paint(x, spec, false, 0) <= m * XR) hi = m; else lo = m; }
    return Math.ceil(hi);
  }
  function canvas(spec, forX) {
    const c = document.createElement("canvas"); let x = c.getContext("2d"); x.textBaseline = "alphabetic";
    try {
      setW(forX ? xWidth(x, spec) : W0);
      const H = paint(x, spec, false, 0);
      let S = 4 * W0 / W; while (S > 1 && W * S * H * S > MAXPX) S -= W0 / W; // 1440 wide; only a very long card goes 1080 / 720
      c.width = Math.round(W * S); c.height = Math.round(H * S); x = c.getContext("2d"); x.scale(S, S); x.textBaseline = "alphabetic";
      paint(x, spec, true, H);
    } finally { setW(W0); }
    return c;
  }
  function file(spec, forX) { // synchronous (toDataURL), so the share stays inside the tap
    const url = canvas(spec, forX).toDataURL("image/png"), bin = atob(url.split(",")[1]), u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    const name = "mktflash-" + (forX ? "x-" : "") + (String(spec.name || "card").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "card") + ".png";
    const f = new File([u8], name, { type: "image/png" }); f.dataUrl = url; return f;
  }

  // ---------- toast (a page can set MKTShare.toast to use its own) ----------
  function ownToast(msg) {
    let t = document.getElementById("mktShareToast");
    if (!t) { t = document.createElement("div"); t.id = "mktShareToast"; t.setAttribute("role", "status"); document.body.append(t); }
    t.textContent = msg; t.classList.add("on"); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove("on"), 2600);
  }
  const say = msg => (api.toast || ownToast)(msg);
  // Toast with a "Copy link" button (computers, Picture + Link): the clipboard holds one thing, so the link is a 2nd step.
  const esc = v => String(v).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  function xToast(msg, url) {
    let t = document.getElementById("mktShareLink");
    if (!t) { t = document.createElement("div"); t.id = "mktShareLink"; t.setAttribute("role", "status"); document.body.append(t); }
    t.innerHTML = `<span></span><button type="button">Open X</button><button type="button" class="x" aria-label="Close">✕</button>`;
    t.firstChild.textContent = msg;
    const hide = () => { t.classList.remove("on"); clearTimeout(t._h); };
    t.querySelector("button").onclick = () => { window.open(url, "_blank", "noopener"); hide(); };
    t.querySelector(".x").onclick = hide;
    t.classList.add("on"); clearTimeout(t._h); t._h = setTimeout(hide, 30000);
  }
  function linkToast(msg, caption, paste) {
    let t = document.getElementById("mktShareLink");
    if (!t) { t = document.createElement("div"); t.id = "mktShareLink"; t.setAttribute("role", "status"); document.body.append(t); }
    t.innerHTML = `<span></span><button type="button">Copy link</button><button type="button" class="x" aria-label="Close">✕</button>`;
    t.firstChild.textContent = msg;
    const hide = () => { t.classList.remove("on"); clearTimeout(t._h); };
    t.querySelector("button").onclick = async () => {
      try { await navigator.clipboard.writeText(caption); t.firstChild.textContent = `Link copied. Paste it with ${paste}`; t.querySelector("button").remove(); clearTimeout(t._h); t._h = setTimeout(hide, 3500); }
      catch { t.firstChild.textContent = "Couldn't copy the link"; }
    };
    t.querySelector(".x").onclick = hide;
    t.classList.add("on"); clearTimeout(t._h); t._h = setTimeout(hide, 20000);
  }

  async function sharePicture(item, withLink, forX) {
    let f; try { f = file(item.card(), forX); } catch (e) { console.error(e); say("Couldn't make the picture"); return; }
    // Computers (mouse, no touch): the system share box (Windows) can't paste as a picture, so the
    // picture goes on the clipboard AS AN IMAGE (owner, 20 Dec). Phones keep the share sheet.
    const desktop = matchMedia("(pointer: fine)").matches && !matchMedia("(pointer: coarse)").matches;
    if (!desktop && navigator.canShare?.({ files: [f] })) {
      // Picture (+ Link): picture and text in one go; on X an admin's suggested post rides along (Android's X fills both).
      const say2 = [forX ? tweetOf(item) : "", withLink && item.link ? `Read more: ${item.link}` : ""].filter(Boolean).join("\n\n");
      try { await navigator.share(say2 ? { files: [f], text: say2 } : { files: [f] }); return; }
      catch (e) { if (e?.name === "AbortError") return; } // closed the share sheet = fine
    }
    const paste = /Mac|iPhone|iPad/.test(navigator.platform || "") ? "⌘V" : "Ctrl+V";
    if (forX && desktop) { // computers: picture on the clipboard, then X's post box opens (with the link when asked)
      let ok = false; try { if (window.ClipboardItem && navigator.clipboard?.write) { await navigator.clipboard.write([new ClipboardItem({ "image/png": f })]); ok = true; } } catch {}
      if (!ok) { const a = document.createElement("a"); a.href = URL.createObjectURL(f); a.download = f.name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 10000); }
      const post = [tweetOf(item), withLink && item.link ? `Read more: ${item.link}` : ""].filter(Boolean).join("\n\n"); // admin's suggested post typed in
      // X's website can't take a picture from another site, so the reader pastes it. Say so BEFORE X opens
      // (owner, 21 Dec: a toast left behind on our tab was never seen, X showed only the text).
      xToast(ok ? `Picture copied. In X's post box, press ${paste} to add it.` : "Picture saved to Downloads. Add it in X's post box.",
        "https://x.com/intent/post" + (post ? "?text=" + encodeURIComponent(post) : ""));
      return;
    }
    const caption = withLink && item.link ? `Read more: ${item.link}` : "";
    let copied = false;
    try {
      if (window.ClipboardItem && navigator.clipboard?.write) {
        // Picture + Link: one clipboard entry with the picture AND the caption (as html + plain text).
        // Mail / Docs paste both; apps that only take the picture (WhatsApp Web, X) get the
        // "Copy link" button in the toast for the second paste.
        const parts = { "image/png": f };
        if (caption) {
          const href = esc(item.link);
          parts["text/html"] = new Blob([`<img src="${f.dataUrl}" alt="${esc(item.title || "")}"><p>Read more: <a href="${href}">${href}</a></p>`], { type: "text/html" });
          parts["text/plain"] = new Blob([caption], { type: "text/plain" });
        }
        try { await navigator.clipboard.write([new ClipboardItem(parts)]); copied = true; }
        catch { if (caption) { await navigator.clipboard.write([new ClipboardItem({ "image/png": f })]); copied = true; } }
      }
    } catch {}
    if (copied && caption) { linkToast(`Picture copied. Paste it with ${paste}, then`, caption, paste); return; }
    if (copied) { say(`Picture copied. Paste it with ${paste}`); return; }
    const a = document.createElement("a"); a.href = URL.createObjectURL(f); a.download = f.name; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    say("Picture saved to your Downloads");
  }

  // ---------- X review queue (ADMIN-ONLY, owner 21 Dec; docs/admin.js + worker/xpost.js) ----------
  // The card as plain text for the AI: every words field of every block (colours, sizes and chart numbers left out).
  const SKIP = new Set(["k", "c", "bg", "edge", "fill", "dot", "fmt", "w", "s", "i", "serif", "lh", "ls", "kw", "a", "b", "del"]);
  function cardText(item) {
    let spec; try { spec = item.card(); } catch { return String(item.title || ""); }
    const words = v => {
      if (v == null || typeof v === "function" || typeof v === "boolean") return "";
      if (typeof v === "string") return /^#[0-9a-f]{3,8}$/i.test(v) ? "" : v;
      if (typeof v === "number") return "";
      if (Array.isArray(v)) {
        if (v.length && v.every(x => x && typeof x === "object" && !Array.isArray(x) && "t" in x && !("k" in x) && !("sub" in x) && !("a" in x))) return v.map(x => x.t).join(""); // rich text
        return v.map(words).filter(Boolean).join(v.some(x => Array.isArray(x) || (x && typeof x === "object")) ? "\n" : " · ");
      }
      if (typeof v === "object") return Object.entries(v).filter(([k]) => !SKIP.has(k)).map(([, x]) => words(x)).filter(Boolean).join(" · ");
      return "";
    };
    const lines = [];
    if (spec.label?.t) lines.push("Label: " + spec.label.t);
    for (const b of spec.blocks || []) if (b && b.k !== "gap") { const t = (b.k === "chart" ? b.la || "" : words(b)).replace(/[ \t]+/g, " ").trim(); if (t) lines.push(t); }
    return lines.join("\n").slice(0, 4000);
  }
  // X review queue (ADMIN-ONLY, owner 21 Dec; worker/xpost.js): Share → X → "Send to review" sends the X-sized picture + the
  // card's words to the Console's X queue. There the AI writes the post text, the owner edits it, asks for another version,
  // and approves (now or at a time) or rejects. Nothing is posted from here and no AI runs here.
  // Suggested post (ADMIN-ONLY; owner 20 Dec, removed 21 Dec morning, BACK 21 Dec evening: "put it back"): the AI's
  // hook line(s) for this card (worker/tweet.js), editable here, Copy / New version. Picture on X uses it (phones: the
  // share sheet gets picture + text; computers: X's post box opens with it typed in), and Send to review carries it to
  // the Console's X queue as the first version.
  const tweets = new Map(); // card key + card text → {text, rejected: [], busy, error, copied}
  const fnv = t => { let x = 0x811c9dc5; for (let i = 0; i < t.length; i++) { x ^= t.charCodeAt(i); x = Math.imul(x, 0x01000193); } return (x >>> 0).toString(36); };
  const twKey = it => { const id = qKey(it); return id && id + "#" + fnv(cardText(it)); };
  async function askTweet(it, fresh) {
    const k = twKey(it); if (!k) return;
    const s = tweets.get(k) || { rejected: [] }; tweets.set(k, s);
    if (s.busy || (s.text && !fresh)) return paintTweet();
    s.busy = true; s.error = ""; s.copied = false; paintTweet();
    try { const j = await window.MKTAdmin.call("ai/tweet", { k: qKey(it), card: cardText(it), fresh: !!fresh, rejected: s.rejected }); s.text = j.text || ""; if (!s.text) s.error = "No suggestion came back"; }
    catch (e) { s.error = e.message || "Couldn't write a suggestion"; }
    s.busy = false; paintTweet();
  }
  const tweetOf = it => { if (!it || !window.MKTAdmin?.is()) return ""; const s = tweets.get(twKey(it)); return s && !s.busy && s.text ? s.text.trim() : ""; };
  const fitTw = t => { if (t) { t.style.height = "auto"; t.style.height = t.scrollHeight + 2 + "px"; } };
  // ONE admin box (owner, 21 Dec evening: "no need for 2 separate boxes"): picture + the AI's post text under it (where the
  // note used to be) + Copy / New version + Send to review. Picture on X and Send to review both use this text.
  function paintTweet() {
    const box = menu?.querySelector(".shtw"); if (!box || !cur) return;
    const s = tweets.get(twKey(cur.item)) || {}, q = queued.get(qKey(cur.item)) || {};
    const ready = !!(s.text && !s.busy), n = ready ? [...s.text].length : 0;
    let img = ""; try { img = xPicture(cur.item); } catch {}
    const link = `<a class="twq" href="console#xq">Open X queue →</a>`;
    box.innerHTML = `<div class="twhead">Post for @mktFlashfeed ${window.MKTAdmin.tag()}<span class="twn${n > 280 ? " over" : ""}">${ready ? n + "/280" : ""}</span></div>` +
      (img ? `<img class="twimg" src="${img}" alt="The picture that will be posted">` : "") +
      (s.busy || (!s.text && !s.error) ? `<p class="twbusy"><span class="twdots"><i></i><i></i><i></i></span>AI is writing the post…</p>`
        : s.error && !s.text ? `<p class="twerr">${esc(s.error)}</p>`
        : `<textarea class="twtext twedit" rows="2" maxlength="1000" aria-label="Post text">${esc(s.text)}</textarea>`) +
      `<div class="twbtns"><button type="button" data-tw="copy"${ready ? "" : " disabled"}>${s.copied ? "Copied ✓" : "Copy"}</button>` +
      `<button type="button" data-tw="reject"${s.busy ? " disabled" : ""}>${s.error && !s.text ? "Try again" : "New version"}</button></div>` +
      (q.done ? `<p class="twdone">Sent for review ✓</p><p class="twnote">Approve or schedule it in the Console. ${link}</p>`
        : `<div class="twbtns one"><button type="button" data-tw="send"${q.busy || s.busy ? " disabled" : ""}>${q.busy ? "Sending…" : q.waiting ? "Send again anyway" : "Send to review"}</button></div>` +
          (q.err ? `<p class="twerr">${esc(q.err)}${q.waiting ? " " + link : ""}</p>` : `<p class="twnote">Picture + this text go to the Console's X queue together. Nothing is posted until you approve it there.</p>`));
    fitTw(box.querySelector("textarea")); place();
  }
  const paintQ = paintTweet;
  const queued = new Map(); // card key → {busy, done, err, waiting, note}
  // One card = its title AND link: all Mint stories on one printed page share a link, so with the link alone sending one made
  // the others say "Sent for review" too, and the queue refused them as "already waiting" (owner, 22 Dec).
  const qKey = it => [it.title, it.link].filter(Boolean).join(" | ").slice(0, 500);
  function xImage(spec) {
    const c = canvas(spec, true), img = c.toDataURL("image/png");
    return img.length * 0.75 > 4.5e6 ? c.toDataURL("image/jpeg", 0.92) : img;
  }
  function xPicture(it) { // the X-sized picture as a data URL (PNG; JPEG when the PNG is over X's limit)
    if (cur && cur.item === it && cur.xImg) return cur.xImg;
    const img = xImage(it.card());
    if (cur && cur.item === it) cur.xImg = img;
    return img;
  }
  async function sendQ(it, again) {
    const k = qKey(it), s = queued.get(k) || {}; queued.set(k, s);
    if (s.busy) return;
    s.busy = true; s.err = ""; s.waiting = false; paintQ();
    try {
      await window.MKTAdmin.call("ai/x/queue", { k, title: it.title || "", link: it.link || "", card: cardText(it), note: "", text: tweetOf(it), image: xPicture(it), again: !!again });
      s.done = true;
    } catch (e) { s.err = e.message || "Couldn't send"; s.waiting = /already waiting/i.test(s.err); }
    s.busy = false; paintQ();
  }

  // ---------- the menu ----------
  const CSS = `
.shmenu{position:fixed;z-index:60;width:300px;max-width:calc(100vw - 16px);max-height:calc(100dvh - 16px);overflow-y:auto;overscroll-behavior:contain;box-sizing:border-box;padding:8px;border:1px solid var(--line);border-radius:14px;background:var(--panel);color:var(--ink);box-shadow:0 8px 24px rgba(0,0,0,.16);font:14px/1.4 Inter,system-ui,sans-serif;text-align:left}
.shmenu[hidden]{display:none}
.shmenu button{border:0;background:none;color:var(--ink);font:inherit;cursor:pointer}
.shmenu svg{width:19px;height:19px;flex:none}
.sh2{display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px}
.sh2.one{grid-template-columns:1fr}
.sh2.one button{flex-direction:row;gap:8px;min-height:44px;font-size:13.5px}
.sh2 button{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:5px;min-height:58px;padding:6px 2px;border-radius:10px;background:var(--chip,light-dark(#f1efeb,#262a30));font-size:12.5px;font-weight:600;line-height:1.2;white-space:nowrap}
.sh2 button:hover{background:light-dark(#e8e5df,#2a2f36)}
.sh2 svg{width:18px;height:18px;color:var(--grey)}
.shcap{margin:10px 8px 4px;font-size:11px;font-weight:700;letter-spacing:.06em;color:var(--grey)}
.shapps{display:grid;grid-auto-flow:column;grid-auto-columns:1fr;gap:4px;padding:2px 0 4px}
.shapps button{display:flex;flex-direction:column;align-items:center;gap:6px;padding:4px 0;border-radius:10px;font-size:12px;font-weight:500;color:var(--grey)}
.shapps button:hover{background:var(--chip,light-dark(#f1efeb,#262a30))}
.shapps .ci{display:grid;place-items:center;width:46px;height:46px;border-radius:50%;background:var(--chip,light-dark(#f1efeb,#262a30));color:var(--ink)}
.shapps .ci svg{width:21px;height:21px}
.shapps .ci.wa{background:light-dark(#e3f5ea,#1f3a2c);color:light-dark(#1a8a4a,#5ad48a)}
.shapps .ci .cbolt{fill:#c0392f;stroke:#c0392f;stroke-width:1}
#mktShareToast{position:fixed;left:50%;bottom:calc(84px + env(safe-area-inset-bottom));transform:translate(-50%,12px);z-index:70;max-width:calc(100vw - 32px);padding:10px 16px;border-radius:10px;background:#2b2d31;color:#fff;font:600 13.5px/1.3 Inter,system-ui,sans-serif;opacity:0;pointer-events:none;transition:opacity .2s,transform .2s}
#mktShareToast.on{opacity:1;transform:translate(-50%,0)}
#mktShareLink{position:fixed;left:50%;bottom:calc(84px + env(safe-area-inset-bottom));transform:translate(-50%,12px);z-index:71;max-width:calc(100vw - 32px);display:flex;align-items:center;gap:10px;padding:8px 8px 8px 16px;border-radius:10px;background:#2b2d31;color:#fff;font:600 13.5px/1.3 Inter,system-ui,sans-serif;opacity:0;pointer-events:none;transition:opacity .2s,transform .2s;box-shadow:0 6px 20px rgba(0,0,0,.25)}
#mktShareLink.on{opacity:1;transform:translate(-50%,0);pointer-events:auto}
#mktShareLink button{border:0;border-radius:7px;padding:7px 12px;background:#fff;color:#1f2023;font:700 13px Inter,system-ui,sans-serif;cursor:pointer;white-space:nowrap}
#mktShareLink button.x{background:transparent;color:#bbb;padding:7px 8px}
.shnote{margin:6px 8px 2px;font-size:11.5px;line-height:1.4;color:var(--grey)}
.shx{display:flex;align-items:center;gap:8px;margin:0 0 8px;font-weight:700;font-size:14px}
.shx .ci{display:grid;place-items:center;width:28px;height:28px;border-radius:50%;background:var(--ink);color:var(--panel)}
.shx .ci svg{width:14px;height:14px}
.shmenu .shback{display:grid;place-items:center;width:30px;height:30px;border-radius:50%;color:var(--grey)}
.shmenu .shback:hover{background:var(--chip,light-dark(#f1efeb,#262a30))}
.shtw{margin:10px 2px 2px;padding:9px 10px 8px;border:1px solid light-dark(#ecd9bd,#4a3a26);border-radius:11px;background:light-dark(#fffaf2,#211b14)}
.twhead{display:flex;align-items:center;gap:6px;white-space:nowrap;font-size:11px;font-weight:700;letter-spacing:.05em;color:var(--grey)}
.twn{margin-left:auto;font-weight:600;letter-spacing:0;text-transform:none;font-variant-numeric:tabular-nums}
.twn.over{color:light-dark(#9a3d2c,#e08a78)}
.twdots{display:inline-flex;gap:3px;margin-right:8px;vertical-align:middle}
.twdots i{width:5px;height:5px;border-radius:50%;background:currentColor;opacity:.35;animation:twd 1s infinite}
.twdots i:nth-child(2){animation-delay:.15s}.twdots i:nth-child(3){animation-delay:.3s}
@keyframes twd{50%{opacity:1}}
@media (prefers-reduced-motion:reduce){.twdots i{animation:none}}
.twtext{margin:6px 0 8px;white-space:pre-line;font-size:14px;line-height:1.45;color:var(--ink);user-select:text}
.twbusy,.twerr{margin:8px 0 10px;font-size:13px;color:var(--grey)}
.twerr{color:light-dark(#9a3d2c,#e08a78)}
.twbtns{display:grid;grid-template-columns:1fr 1fr;gap:6px}
.shmenu .twbtns button{padding:7px 0;border-radius:8px;background:var(--chip,light-dark(#f1efeb,#262a30));font-size:13px;font-weight:600}
.shmenu .twbtns button[data-tw=copy]{background:var(--ink);color:var(--panel)}
.shmenu .twbtns button:disabled{opacity:.45;cursor:default}
.twbtns.three{grid-template-columns:1fr 1fr}
.shmenu .twbtns.three>:last-child{grid-column:1/-1}
.shmenu .twbtns button[data-tw=post]{background:#1d9bf0;color:#fff}
.shmenu .twbtns button[data-tw=post].sure{background:#c0392f}
.twdone{grid-column:1/-1;display:block;padding:7px 0;border-radius:8px;background:light-dark(#e3f5ea,#1f3a2c);color:light-dark(#1a7a42,#5ad48a);font-size:13px;font-weight:700;text-align:center;text-decoration:none}
textarea.twtext:focus{border-color:#1d9bf0}
textarea.twtext{display:block;width:100%;box-sizing:border-box;min-height:44px;margin:8px 0;resize:none;overflow:hidden;padding:8px 10px;border:1px solid var(--line);border-radius:9px;background:var(--panel);color:var(--ink);outline:0;font:inherit;font-size:14px;line-height:1.45}
.twnote{margin:6px 0 0;font-size:11.5px;color:var(--grey)}
.twimg{display:block;width:100%;max-height:180px;object-fit:contain;margin:8px 0;border:1px solid var(--line);border-radius:8px;background:#fff}
.twbtns.one{margin-top:6px}
.twbtns.one{grid-template-columns:1fr}
.shmenu .twbtns button[data-tw=send]{background:#1d9bf0;color:#fff}
.twq{color:#1d9bf0;font-weight:700;text-decoration:none;white-space:nowrap}
p.twdone{margin:0}
.shbtn{display:inline-grid;place-items:center;width:34px;height:34px;padding:0;border:0;border-radius:50%;background:none;color:var(--grey);cursor:pointer;flex:none}
.shbtn:hover{background:var(--chip,light-dark(#f1efeb,#262a30));color:var(--ink)}
.shbtn svg{width:19px;height:19px}`;
  let menu = null, cur = null;
  function ensure() {
    if (menu) return menu;
    menu = document.getElementById("shareMenu");
    if (!menu) { menu = document.createElement("div"); menu.id = "shareMenu"; menu.className = "shmenu"; menu.setAttribute("role", "menu"); menu.hidden = true; document.body.append(menu); }
    menu.addEventListener("click", async e => {
      const tw = e.target.closest("[data-tw]");
      if (tw && cur) {
        if (tw.dataset.tw === "send") { const s = queued.get(qKey(cur.item)); sendQ(cur.item, !!s?.waiting); }
        const t = tweets.get(twKey(cur.item)) || {};
        if (tw.dataset.tw === "copy" && t.text) { try { await navigator.clipboard.writeText(t.text.trim()); t.copied = true; paintTweet(); } catch { say("Couldn't copy"); } }
        else if (tw.dataset.tw === "reject") { if (t.text) t.rejected = [...(t.rejected || []), t.text].slice(-5); t.text = ""; askTweet(cur.item, true); }
        return;
      }
      const b = e.target.closest("[data-sh]"); if (!b || !cur) return;
      const it = cur.item, k = b.dataset.sh;
      if (k === "x" && (it.pics !== false || window.MKTAdmin?.is())) { holdPage(true); paintX(); return; }
      if (k === "back") { holdPage(false); cur.y = scrollY; paintMain(); return; }
      close();
      const text = it.copy || [it.title, it.link].filter(Boolean).join("\n");
      if (k === "copy") { try { await navigator.clipboard.writeText(text); say(it.copied || "Link copied"); } catch { say("Couldn't copy"); } }
      else if (k === "pic" || k === "piclink") sharePicture(it, k === "piclink");
      else if (k === "chat") { // the live feed opens its own chat; side pages the one beside them (menu.js); no room = the Chat page
        const u = "chat#discuss=" + encodeURIComponent(it.link) + "&t=" + encodeURIComponent(it.title);
        if (api.openPage) api.openPage(u); else if (!window.MKTChatShare?.(u)) location.assign(u);
      }
      else if (k === "wa") window.open("https://wa.me/?text=" + encodeURIComponent((it.waText || text) + "\n\nvia MKT Flash"), "_blank", "noopener");
      else if (k === "xpic" || k === "xpiclink") sharePicture(it, k === "xpiclink", true);
      else if (k === "xlink" || k === "x") window.open("https://x.com/intent/post?text=" + encodeURIComponent(it.title) + (it.link ? "&url=" + encodeURIComponent(it.link) : ""), "_blank", "noopener");
      else if (k === "more") { try { await navigator.share({ title: it.title, text: it.link ? undefined : text, url: it.link || undefined }); } catch {} }
    });
    menu.addEventListener("input", e => { // the owner edits the suggestion
      if (!e.target.classList.contains("twedit") || !cur) return;
      const s = tweets.get(twKey(cur.item)); if (!s) return;
      s.text = e.target.value; s.copied = false; fitTw(e.target);
      const n = menu.querySelector(".twn"); if (n) { const c = [...s.text].length; n.textContent = c + "/280"; n.classList.toggle("over", c > 280); }
    });
    document.addEventListener("click", e => { if (cur && e.target.isConnected && !e.target.closest("#shareMenu") && !cur.btn.contains(e.target)) close(); }, true);
    addEventListener("scroll", () => { if (cur && !held && Math.abs(scrollY - cur.y) > 40 && !/twedit/.test(document.activeElement?.className || "")) close(); }, { passive: true }); // the page itself scrolled away (not a row of chips, not a 1 px nudge)
    addEventListener("resize", () => { if (held && cur) return place(); if (!/twedit/.test(document.activeElement?.className || "")) close(); }); // a phone keyboard opening for the post text must not close it
    document.addEventListener("keydown", e => { if (e.key === "Escape") close(); });
    return menu;
  }
  // The X card is tall (picture + post text): while it is open the PAGE is held still (owner, 21 Dec: "scrolling screen and
  // card don't go well": the wheel moved the page under the card, which then closed itself, or the card wouldn't scroll).
  // Wheel/swipe now scroll the card only; it closes on Esc, a tap outside it or a share choice, never by scrolling. Back releases the page.
  let held = null;
  function holdPage(on) {
    const de = document.documentElement;
    if (on && !held) { held = { o: de.style.overflow, p: de.style.paddingRight }; const g = innerWidth - de.clientWidth; de.style.overflow = "hidden"; if (g > 0) de.style.paddingRight = g + "px"; }
    else if (!on && held) { de.style.overflow = held.o; de.style.paddingRight = held.p; held = null; }
  }
  function close() { if (!menu || menu.hidden) return; holdPage(false); menu.hidden = true; cur?.btn?.setAttribute("aria-expanded", "false"); cur = null; }
  function open(btn, item) {
    const m = ensure();
    if (!m.hidden && cur?.btn === btn) return close();
    close(); cur = { btn, item, y: scrollY };
    if (queued.get(qKey(item))?.done) queued.delete(qKey(item)); // "Sent ✓" only right after sending: it may have been posted or rejected since; the queue itself refuses a double
    try { document.fonts?.load(`800 22px ${INTER}`, (item.title || "") + "₹"); document.fonts?.load(`600 25px ${SERIF}`, item.title || "a"); document.fonts?.load(`italic 400 15px ${SERIF}`, "a"); } catch {} // ready before Picture is tapped
    paintMain();
    m.hidden = false; place();
    btn.setAttribute("aria-expanded", "true");
  }
  function place() {
    const m = menu, r = cur.btn.getBoundingClientRect(), w = m.offsetWidth, h = m.offsetHeight;
    m.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.right - w)) + "px";
    m.style.top = (r.bottom + h + 8 > innerHeight ? Math.max(8, r.top - h - 4) : r.bottom + 4) + "px";
  }
  const ic = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const PIC = '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-9 9"/>';
  const PICLINK = PIC + '<path d="M14.5 3.5h6v6M20.5 3.5 14 10" stroke-width="1.8"/>';
  const LINK = '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/>';
  const XLOGO = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M17.8 3h3.1l-6.8 7.8 8 10.2h-6.3l-4.9-6.4L5.3 21H2.2l7.3-8.3L1.8 3h6.4l4.4 5.9zm-1.1 16.2h1.7L7.4 4.7H5.6z"/></svg>';
  function paintX() { // X's own sizes: picture fitted to 4:5, nothing dropped (owner, 20 Dec)
    const m = menu, pics = cur.item.pics !== false, b = (k, svg, t) => `<button type="button" role="menuitem" data-sh="${k}">${ic(svg)}${t}</button>`;
    m.innerHTML = `<div class="shx"><button type="button" class="shback" data-sh="back" aria-label="Back">${ic('<path d="M15 18l-6-6 6-6"/>')}</button><span class="ci">${XLOGO}</span>Share on X</div>` +
      `<div class="sh2${pics ? "" : " one"}">${pics ? b("xpic", PIC, "Picture") + b("xpiclink", PICLINK, "Picture + Link") : ""}${b("xlink", LINK, "Link")}</div>` +
      (!pics ? "" : `<p class="shnote">Sized for X: the whole card shows in the post, smaller text, nothing left out. For the full-size picture, go back and tap Picture.</p>`) +
      (window.MKTAdmin?.is() ? `<div class="shtw"></div>` : ""); // admin-only: one box = picture + AI post text + send to the X review queue (readers: nothing, no request)
    place(); m.querySelector("[data-sh=xpic],[data-sh=xlink]")?.focus({ preventScroll: true });
    if (window.MKTAdmin?.is()) { paintTweet(); askTweet(cur.item); } // the picture is drawn after the menu shows
  }
  // Approved chat members see Chat in every Share menu (owner, 25 Dec); item.chat = false leaves it out.
  const chatMember = () => { try { return localStorage.getItem("chatOk") === "1"; } catch { return false; } };
  function paintMain() {
    const m = menu, item = cur.item;
    const app = (k, cls, svg, name) => `<button type="button" role="menuitem" data-sh="${k}"><span class="ci${cls ? " " + cls : ""}">${svg}</span>${name}</button>`;
    const pics = item.pics !== false;
    m.innerHTML = `<div class="sh2${pics ? "" : " one"}">` + (pics ?
      `<button type="button" role="menuitem" data-sh="pic">${ic(PIC)}Picture</button>` +
      `<button type="button" role="menuitem" data-sh="piclink">${ic(PICLINK)}Picture + Link</button>` : "") +
      `<button type="button" role="menuitem" data-sh="copy">${ic(LINK)}Link</button></div>` +
      `<div class="shcap">SEND TO</div><div class="shapps">` + [
      app("wa", "wa", ic('<path d="M3.5 20.5l1.3-4.1A8.5 8.5 0 1 1 8 19.4z"/><path d="M9 8.5c0 3.5 2.5 6.5 6.5 6.5l1-1.6-2-1-1 1c-1.3-.5-2.4-1.6-2.9-2.9l1-1-1-2z"/>'), "WhatsApp"),
      app("x", "", XLOGO, "X"),
      item.link && (item.chat ?? chatMember()) ? app("chat", "", ic('<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/><path class="cbolt" d="M13 5.8 9.5 11h3l-1.2 4.2L15 10h-3z"/>'), "Chat") : "",
      navigator.share ? app("more", "", '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>', "More") : ""
    ].join("") + `</div>` +
      (!pics ? "" : `<p class="shnote">Posting a picture on X? Tap X above: it fits the picture to X's size, so nothing gets cut off.</p>`);
    if (!m.hidden) place();
  }
  // The same share icon on every page (a page can use its own button instead).
  const ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/></svg>';
  const button = (attrs = "") => `<button type="button" class="shbtn" title="Share" aria-label="Share" aria-haspopup="menu" aria-expanded="false" ${attrs}>${ICON}</button>`;
  // Headline / article card (live feed, Archive, Notebook): the design the owner picked.
  const LEVELS = { hot: { t: "IMPORTANT", c: "#b83a34", edge: "#b83a34", fill: "#fff", box: "#f6f5f2" }, soft: { t: "NOTABLE", c: "#7a4a12", edge: "#a8681f", fill: "#f6e6cf", box: "#f8ecda" } };
  // A publisher's story (owner, 25 + 26 Dec): "Full story at Business Standard" just above the bottom divider, our own line under it.
  // Government releases (PIB, RBI, SEBI) and our own pages have only our line.
  const OFFICIAL = /^(PIB|RBI|SEBI)\b/;
  const storyFoot = site => site && !OFFICIAL.test(site) ? { story: site, footL: "Get headlines first", footR: "mktflash.in" } : null;
  function headlineSpec(h) { // h = {title, site, au (author), when, level ("hot"|"soft"|""), tags, ai (summary), desc}
    const L = LEVELS[h.level];
    return { name: h.title, label: L, ...storyFoot(h.site), blocks: [
      { k: "meta", t: [h.site, h.when].filter(Boolean).join(" · ") },
      h.au ? { k: "by", t: h.au } : null,
      { k: "title", t: h.title },
      { k: "tags", t: (h.tags || []).slice(0, 4) },
      h.ai ? { k: "box", t: h.ai, c: L ? L.c : "#686c72", bg: L ? L.box : "#f6f5f2" }
        : h.desc ? { k: "text", t: h.desc, c: "#686c72" } : null
    ] };
  }
  // A stored headline (Archive, Notebook: the raw fields the Worker sends) → the same card as the live feed.
  function storedHeadline(it) {
    const TZ = "Asia/Kolkata", d = new Date(it.published), ai = it.ai || {};
    const day = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, day: "numeric", month: "short" }).format(d);
    const when = isNaN(d) ? "" : it.dateOnly ? day : day + ", " + new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit", hour12: true }).format(d);
    const level = ai.l === "major" ? "hot" : ai.l === "notable" ? "soft" : "";
    const sum = level && ai.s && ai.sv >= 2 ? String(ai.s).replace(/\s+/g, " ").trim() : "";
    const desc = !sum && it.summary && String(it.summary).trim() !== String(it.title).trim() ? String(it.summary).replace(/\s+/g, " ").trim() : "";
    return headlineSpec({ title: it.title, site: it.site, au: it.au, when, level, tags: Array.isArray(ai.t) ? ai.t : it.tags || [], ai: sum, desc });
  }
  // PIB's daily brief (the PIB page's Share, and the Console's X queue, which draws it each morning): d = {day, n, b: [bullets]}.
  function briefSpec(d) {
    const when = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", weekday: "long", day: "numeric", month: "short", year: "numeric" }).format(new Date(d.day + "T12:00:00+05:30"));
    const bullet = x => { const m = /^([^:]{2,48}):\s+(.*)$/s.exec(String(x)); return m ? [{ t: m[1] + ": ", w: 700, c: "#1d1f22" }, { t: m[2] }] : String(x); };
    return { name: "pib-brief-" + d.day, when, footL: "Daily PIB brief", footR: "mktflash.in/pib", label: { t: "PIB BRIEF", c: "#2b2d31" },
      blocks: [
        { k: "meta", t: `${when} · from ${d.n} important release${d.n === 1 ? "" : "s"}` },
        { k: "title", t: "What the government announced" },
        { k: "bullets", items: d.b.map(bullet), dot: "#b83a34" }
      ] };
  }
  { const st = document.createElement("style"); st.textContent = CSS; document.head.append(st); } // the share icon is styled from the start
  const api = window.MKTShare = { open, close, canvas, file, button, ICON, headlineSpec, storedHeadline, storyFoot, briefSpec, xImage, toast: null, openPage: null };
})();
