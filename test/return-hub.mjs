// Stand-in hub: HTTP ?since / no params + WebSocket /ws, serving a patched copy of docs/.
import fs from "fs"; import path from "path"; import http from "http"; import crypto from "crypto"; import os from "os";
export function startServer(root, opts = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mkt-ret-"));
  fs.cpSync(path.join(root, "docs"), dir, { recursive: true });
  fs.rmSync(path.join(dir, "sw.js"), { force: true });
  const base = JSON.parse(fs.readFileSync(path.join(root, "test/sample-feed.json"), "utf8"));
  const shift = Date.now() - 10 * 60e3 - Date.parse(base.items[0].published); // newest headline = 10 min ago
  const state = { items: base.items.map(it => ({ ...it, published: new Date(Date.parse(it.published) + shift).toISOString(), seen: null })), v: 1, httpHits: 0, wsOpens: 0, socks: new Set() };
  const types = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".woff2": "font/woff2", ".png": "image/png" };
  const answer = since => {
    const list = since ? state.items.filter(it => Date.parse(it.published) > Date.parse(since)) : state.items.slice(0, 800);
    return { items: list, v: String(state.v), code: 25, updated: new Date().toISOString() };
  };
  const frame = s => { const b = Buffer.from(s); const h = b.length < 126 ? Buffer.from([0x81, b.length]) : Buffer.from([0x81, 126, b.length >> 8, b.length & 255]); if (b.length > 65535) throw 0; return Buffer.concat([h, b]); };
  const bigFrame = s => { const b = Buffer.from(s); if (b.length < 65536) return frame(s); const h = Buffer.alloc(10); h[0] = 0x81; h[1] = 127; h.writeBigUInt64BE(BigInt(b.length), 2); return Buffer.concat([h, b]); };
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, "http://x");
    if (url.pathname === "/api/") {
      state.httpHits++;
      if (opts.httpDelay) return setTimeout(() => { opts.httpDelay = 0; server.emit("request", req, res); state.httpHits--; }, opts.httpDelay);
      res.writeHead(200, { "content-type": "application/json", "access-control-allow-origin": "*" });
      const since = url.searchParams.get("since"), v = url.searchParams.get("v");
      if (v && v === String(state.v)) return res.end(JSON.stringify({ same: true, v: String(state.v), code: 25 }));
      return res.end(JSON.stringify(answer(since)));
    }
    let u = decodeURIComponent(url.pathname);
    if (u === "/") u = "/index.html";
    if (!path.extname(u)) u += ".html";
    const f = path.join(dir, u);
    if (!f.startsWith(dir) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { "content-type": types[path.extname(f)] || "application/octet-stream", "cache-control": "max-age=600" });
    fs.createReadStream(f).pipe(res);
  });
  server.on("upgrade", (req, sock) => {
    const key = req.headers["sec-websocket-key"];
    const acc = crypto.createHash("sha1").update(key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64");
    const go = () => {
      sock.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${acc}\r\n\r\n`);
      state.wsOpens++; state.socks.add(sock);
      sock.on("close", () => state.socks.delete(sock)); sock.on("error", () => state.socks.delete(sock));
      let buf = Buffer.alloc(0);
      sock.on("data", d => {
        buf = Buffer.concat([buf, d]);
        while (buf.length >= 6) {
          const op = buf[0] & 15; let len = buf[1] & 127, off = 2;
          if (len === 126) { len = buf.readUInt16BE(2); off = 4; }
          if (buf.length < off + 4 + len) break;
          const mask = buf.slice(off, off + 4); const data = Buffer.from(buf.slice(off + 4, off + 4 + len)).map((b, i) => b ^ mask[i % 4]);
          buf = buf.slice(off + 4 + len);
          if (op === 8) { try { sock.end(Buffer.from([0x88, 0])); } catch {} return; }
          const msg = data.toString();
          if (msg === "ping") { sock.write(frame("pong")); continue; }
          let m; try { m = JSON.parse(msg); } catch { continue; }
          if (m.since) sock.write(bigFrame(JSON.stringify({ type: "items", viewers: 3, ...answer(m.since) })));
        }
      });
    };
    opts.wsDelay ? setTimeout(go, opts.wsDelay) : go();
  });
  const push = it => { state.items.unshift(it); state.v++; const msg = bigFrame(JSON.stringify({ type: "items", items: [it], v: String(state.v), code: 25 })); for (const s of state.socks) try { s.write(msg); } catch {} };
  return new Promise(r => server.listen(0, () => {
    state.opts = opts;
    const port = server.address().port;
    let html = fs.readFileSync(path.join(dir, "index.html"), "utf8");
    html = html.replace(/const LIVE_URL = "[^"]*";/, `const LIVE_URL = "http://localhost:${port}/api/";`).replace(/connect-src [^;"]*/, m => m + ` http://localhost:${port} ws://localhost:${port}`);
    fs.writeFileSync(path.join(dir, "index.html"), html);
    r({ port, state, push, close: () => server.close(), dir });
  }));
}
