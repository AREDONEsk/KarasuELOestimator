// Steam friends: a section under Karasu's own groups in its Friends panel with your Steam friends who play on
// Karasu but aren't in your Karasu friend list. Off until you turn it on in the popup's Tools tab or with the
// "Show Steam friends" button shown here until then (steam.html); either asks Chrome for access to steamcommunity.com. background.js reads the list from Steam; one public request (per 250
// friends) to Karasu's stats API finds who plays. The result is kept 30 minutes in storage.local "steamFriends".
(() => {
  "use strict";
  const M = globalThis.KarasuEloModel;
  const ATTR = "data-kee-steam", KEY = "steamFriends", TTL = 30 * 60e3, CHUNK = 250, FIRST = 10;
  const HEX = "M21 2 39 12.5v21L21 44 3 33.5v-21Z";
  const QUERY = "query ($s: [bigint!]) { players(where: { steam_id: { _in: $s } }) { steam_id name avatar_url custom_avatar_url elo } }";
  const alive = () => { try { return !!chrome.runtime?.id; } catch { return false; } };
  const h = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt !== undefined) e.textContent = txt; return e; };
  let on = false, ready = false, hidden = false, busy = false, data = null, err = "", retryAt = 0, open = true, all = false;
  let karasu = null, online = new Set(), me = null, askedAt = 0, host = null, drawn = "";

  // Sizes and colours copied from Karasu's own Friends panel (.fp-section, .friend-row; v7.5.5).
  const CSS = `
    :host { display: block; padding-top: 10px; font-family: inherit; color: #f4f3ef; }
    * { box-sizing: border-box; }
    button { font: inherit; cursor: pointer; border: 0; background: none; color: inherit; }
    button:focus-visible, a:focus-visible { outline: 2px solid #67e8f9; outline-offset: 1px; }
    .hd { display: flex; align-items: center; gap: 6px; width: 100%; padding: 2px 8px; margin: 0 0 4px; border-radius: 4px; color: #8f8c84;
      font-size: 11px; font-weight: 700; line-height: 16.5px; letter-spacing: .44px; text-transform: uppercase; text-align: left; }
    .hd:hover { color: #f4f3ef; }
    .hd svg { width: 12px; height: 12px; transition: transform .15s; } .hd[aria-expanded=true] svg { transform: rotate(90deg); }
    .hd .ct { display: flex; flex: 1; align-items: center; gap: 6px; font-weight: 500; font-variant-numeric: tabular-nums; }
    .hd .ct::before { content: ""; flex: 1; height: 1px; background: rgba(244,243,239,.08); }
    a.rw { display: flex; align-items: center; gap: 10px; padding: 7px 8px; border-radius: 8px; color: inherit; text-decoration: none; }
    a.rw:hover { background: rgba(255,255,255,.05); }
    .av { position: relative; display: grid; place-items: center; width: 32px; height: 32px; flex: none; border-radius: 7px; background: #2a2f3a; font-size: 10px; }
    .av img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; border-radius: 7px; }
    .av i { position: absolute; right: -2px; bottom: -2px; width: 10px; height: 10px; border-radius: 50%; background: #55545a; box-shadow: 0 0 0 2px #0b0b0c; }
    .rw.on .av i { background: #22c55e; } .rw:not(.on) .av img { opacity: .6; }
    .nm { flex: 1; min-width: 0; font-size: 13px; font-weight: 600; line-height: 17px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .rw:not(.on) .nm { color: rgba(244,243,239,.72); }
    .el { display: flex; align-items: center; gap: 5px; flex: none; font-size: 12px; font-weight: 700; font-variant-numeric: tabular-nums; } .el svg { width: 14px; height: 15px; }
    .em { padding: 4px 8px 8px; font-size: 12px; line-height: 1.4; color: #8f8c84; } .em a, .em button { color: #67e8f9; text-decoration: underline; padding: 0; }
    .of { display: flex; gap: 4px; padding: 0 8px; }
    .go { flex: 1; height: 32px; border: 1px dashed rgba(255,255,255,.28); border-radius: 6px; font-size: 12px; font-weight: 600; color: #a1a1aa; }
    .go:hover { color: #fff; border-color: #16b4dc; } .x { width: 28px; font-size: 16px; color: #8f8c84; } .x:hover { color: #fff; }
    .all { width: 100%; padding: 8px; font-size: 12px; color: #8f8c84; } .all:hover { color: #fff; }`;
  const CHEV = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>';

  const ask = () => { askedAt = Date.now(); window.postMessage({ keeAsk: "party" }, location.origin); };
  window.addEventListener("message", (e) => {
    if (e.source !== window || e.data?.keeParty !== true || !on || !alive()) return;
    const d = e.data;
    if (d.ok && d.loaded) { karasu = new Set(d.friends.map((f) => f.id)); me = d.me; }
    draw();
  });
  // Who of the listed players is online, from the list Karasu's page already holds.
  window.addEventListener("message", (e) => {
    if (e.source !== window || e.data?.keeOnline !== true || !on || !alive()) return;
    online = new Set(e.data.ids);
    draw();
  });

  async function players(ids) {
    const out = [];
    for (let i = 0; i < ids.length; i += CHUNK) {
      const res = await fetch("https://api.karasu.live/v1/graphql", { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ query: QUERY, variables: { s: ids.slice(i, i + CHUNK) } }) });
      const j = await res.json();
      if (!j?.data?.players) throw new Error("no data");
      for (const p of j.data.players) out.push({ id: String(p.steam_id), name: String(p.name || p.steam_id), avatar: p.custom_avatar_url || p.avatar_url || "", elo: Number(p.elo?.competitive ?? p.elo) || null });
    }
    return out;
  }
  async function load() {
    if (busy || Date.now() < retryAt) return;
    busy = true;
    try {
      const kept = (await chrome.storage.local.get(KEY))[KEY];
      if (kept && kept.me === me && Date.now() - kept.t < TTL) { data = kept; err = ""; }
      else {
        const r = await chrome.runtime.sendMessage({ type: "kee-steam-friends" });
        if (r?.state === "ok") {
          data = { t: Date.now(), me, rows: await players(r.ids) }; err = "";
          if (on) await chrome.storage.local.set({ [KEY]: data });
        } else { data = null; err = r?.state || "error"; }
      }
    } catch { data = null; err = "error"; }
    if (err) retryAt = Date.now() + 60e3;
    busy = false;
    if (alive()) draw();
  }

  function hexIcon(elo) {
    const lv = M.level(elo), ns = "http://www.w3.org/2000/svg", s = document.createElementNS(ns, "svg");
    s.setAttribute("viewBox", "0 0 42 46"); s.setAttribute("role", "img"); s.setAttribute("aria-label", lv.label);
    const p = document.createElementNS(ns, "path"), t = document.createElementNS(ns, "text");
    p.setAttribute("d", HEX); p.setAttribute("fill", "#111319"); p.setAttribute("stroke", lv.color); p.setAttribute("stroke-width", "3.5");
    for (const [k, v] of Object.entries({ x: 21, y: 31, "text-anchor": "middle", "font-size": 22, "font-weight": 800, fill: lv.color })) t.setAttribute(k, v);
    t.textContent = lv.next ? lv.label.replace("Level ", "") : "★";
    s.append(p, t);
    return s;
  }
  function row(p) {
    const is = online.has(p.id), a = h("a", is ? "rw on" : "rw"); a.href = `/players/${p.id}`;
    const av = h("span", "av", p.name.slice(0, 2).toUpperCase());
    if (/^https:\/\//.test(p.avatar)) { const i = h("img"); i.alt = ""; i.src = p.avatar; i.addEventListener("error", () => i.remove()); av.append(i); }
    const dot = h("i"); dot.title = is ? "Online" : "Offline"; av.append(dot);
    const nm = h("span", "nm", p.name); nm.title = p.name;
    a.append(av, nm);
    if (p.elo != null) { const el = h("span", "el", String(p.elo)); el.style.color = M.level(p.elo).color; el.prepend(hexIcon(p.elo)); a.append(el); }
    return a;
  }

  // The scrolling list of Karasu's Friends panel (redesigned December 2026): .fp-section per group ("In a match",
  // "Offline"…), after the .party block. Not there on the panel's "Find players" tab.
  const list = () => document.querySelector(".friends-panel .fp-section, .friends-panel .party")?.parentElement || null;
  const typed = () => (document.querySelector(".friends-panel input")?.value || "").trim().toLowerCase();
  const drop = () => { host?.remove(); host = null; drawn = ""; };
  // The button goes on top, where it's seen; the list goes under Karasu's own groups.
  function mount(box, top) {
    if (!host?.isConnected) { host = h("div"); host.setAttribute(ATTR, ""); host.attachShadow({ mode: "open" }); drawn = ""; }
    const party = top && box.querySelector(":scope > .party");
    if (top) { if (party ? party.nextElementSibling !== host : box.firstElementChild !== host) party ? party.after(host) : box.prepend(host); }
    else if (box.lastElementChild !== host) box.append(host);
  }
  // While it's off (or Steam access was taken back in Chrome): one quiet button, with an × that hides it for good.
  function offer(box) {
    if (hidden || typed()) return drop();
    mount(box, true);
    if (drawn === "offer") return;
    drawn = "offer";
    const r = h("div", "of"), go = h("button", "go", "Show Steam friends"), x = h("button", "x", "×");
    go.type = x.type = "button"; x.title = "Hide this button"; x.setAttribute("aria-label", "Hide this button");
    go.addEventListener("click", () => { try { chrome.runtime.sendMessage({ type: "kee-steam-open" }); } catch { /* reloaded */ } });
    x.addEventListener("click", () => { hidden = true; try { chrome.storage.sync.set({ steamOfferHidden: true }); } catch { /* reloaded */ } draw(); });
    r.append(go, x);
    host.shadowRoot.replaceChildren(h("style", "", CSS), r);
  }
  function draw() {
    const box = ready && list();
    if (!box) return drop();
    if (!on || err === "off") return offer(box);
    if (Date.now() - askedAt > 15000) ask();
    if (!karasu) return; // Karasu's own list isn't loaded yet, so we can't tell who is already on it
    if (!data || data.me !== me || Date.now() - data.t > TTL) load();
    const q = typed(); // Karasu's own search box filters our list too
    const rows = (data?.rows || []).filter((p) => p.id !== me && !karasu.has(p.id) && p.name.toLowerCase().includes(q))
      .sort((a, b) => online.has(b.id) - online.has(a.id) || (b.elo || 0) - (a.elo || 0));
    const key = JSON.stringify([rows.map((p) => [p.id, p.name, p.elo, online.has(p.id)]), !!data, err, open, all, !!q]);
    if (q && !rows.length) return drop();
    mount(box);
    if (key === drawn) return;
    drawn = key;
    const out = [h("style", "", CSS)];
    const hd = h("button", "hd"); hd.type = "button"; hd.setAttribute("aria-expanded", String(open));
    hd.innerHTML = CHEV; hd.append(h("span", "", "Steam friends on Karasu"));
    if (data) hd.append(h("span", "ct", String(rows.length)));
    hd.addEventListener("click", () => { open = !open; draw(); });
    out.push(hd);
    if (open) {
      if (data) {
        if (!rows.length) out.push(h("div", "em", "No other Steam friends play on Karasu yet."));
        out.push(...(all ? rows : rows.slice(0, FIRST)).map(row));
        if (rows.length > FIRST) { const b = h("button", "all", all ? "Show fewer" : `Show all ${rows.length}`); b.type = "button"; b.addEventListener("click", () => { all = !all; draw(); }); out.push(b); }
      } else {
        const em = h("div", "em", err === "login" ? "Sign in to Steam in this browser to see them here: " : err ? "Steam or Karasu didn't answer. " : "Loading…");
        if (err === "login") { const a = h("a", "", "open Steam"); a.href = "https://steamcommunity.com/login/home/"; a.target = "_blank"; a.rel = "noopener"; em.append(a, " "); }
        if (err) { const b = h("button", "", "Try again"); b.type = "button"; b.addEventListener("click", () => { retryAt = 0; err = ""; draw(); }); em.append(b); }
        out.push(em);
      }
    }
    host.shadowRoot.replaceChildren(...out);
  }

  const setOn = (v) => { on = v === true; data = null; err = ""; retryAt = 0; if (on) ask(); draw(); };
  chrome.storage.sync.get({ featSteamFriends: false, steamOfferHidden: false }, (v) => { ready = true; hidden = v.steamOfferHidden === true; setOn(v.featSteamFriends); });
  chrome.storage.onChanged.addListener((c, area) => {
    if (!alive()) return;
    if (area === "sync" && c.featSteamFriends) setOn(c.featSteamFriends.newValue);
    if (area === "local" && c.steamAccess?.newValue && on) setOn(true); // access was just allowed
  });
  const timer = setInterval(() => {
    if (!alive()) { clearInterval(timer); return; }
    if (document.hidden) return;
    draw();
    if (on && host && data) window.postMessage({ keeAsk: "online", ids: data.rows.map((p) => p.id) }, location.origin);
  }, 1500);
})();
