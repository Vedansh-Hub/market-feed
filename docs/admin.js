// Admin-only features (owner, 20 Dec: "from now on we will be adding lots of features exclusive for admins").
// Admin = THIS device has the Console's master key (localStorage "adminKey", set by unlocking /console; it never
// syncs to other devices). Readers see nothing of these features. The real lock is on the server: every admin
// request carries the key and the Worker refuses it without the right one.
// For a page:
//   MKTAdmin.is()             → true on an admin device
//   MKTAdmin.call(path, body) → POST <Worker>/<path> with the key, answers the JSON (throws with the Worker's error)
//   MKTAdmin.tag()            → small amber "Admin" tag (HTML) to put on admin-only things
//   class="adminonly"         → hidden unless admin (html.isadmin is set on admin devices, kept up to date)
(() => {
  if (window.MKTAdmin) return;
  const key = () => { try { return localStorage.getItem("adminKey") || ""; } catch { return ""; } };
  const is = () => !!key();
  const mark = () => document.documentElement.classList.toggle("isadmin", is());
  const st = document.createElement("style");
  st.textContent = `html:not(.isadmin) .adminonly{display:none!important}
.admtag{display:inline-flex;align-items:center;gap:3px;padding:1px 6px;border-radius:5px;background:light-dark(#fbf0df,#33271a);color:light-dark(#8a5a22,#ddb07a);font:700 9.5px/1.5 Inter,system-ui,sans-serif;letter-spacing:.05em;text-transform:uppercase;vertical-align:middle}
.admtag svg{width:10px;height:10px}`;
  document.head.append(st);
  mark(); addEventListener("storage", e => { if (e.key === "adminKey" || e.key === null) mark(); });
  async function call(path, body) {
    const k = key(); if (!k) throw new Error("This device isn't unlocked as admin");
    const res = await fetch((window.MKT_API || "https://api.mktflash.in/") + String(path).replace(/^\//, ""), {
      method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + k }, body: JSON.stringify(body || {}),
    });
    let j = {}; try { j = await res.json(); } catch {}
    if (!res.ok) throw new Error(j.error || "Error " + res.status);
    return j;
  }
  const tag = () => `<span class="admtag" title="Only you see this (admin device)"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3 5 6v5c0 4.5 3 8.5 7 10 4-1.5 7-5.5 7-10V6z"/></svg>Admin</span>`;
  window.MKTAdmin = { is, call, tag };
})();
