// Steam friends: a STEAM tab next to Karasu's own tabs in its Friends panel (v7.5.6) with your Steam friends who play on
// Karasu but aren't in your Karasu friend list. Off until you turn it on in the popup's Tools tab or with the
// "Show Steam friends" button in the tab (steam.html); either asks Chrome for access to steamcommunity.com.
// background.js reads the list from Steam; one public request (per 250 friends) to Karasu's stats API finds who
// plays. The result is kept 30 minutes in storage.local "steamFriends".
(() => {
  "use strict";
  const M = globalThis.KarasuEloModel;
  const ATTR = "data-kee-steam", KEY = "steamFriends", TTL = 30 * 60e3, CHUNK = 250;
  const HEX = "M21 2 39 12.5v21L21 44 3 33.5v-21Z";
  const QUERY = "query ($s: [bigint!]) { players(where: { steam_id: { _in: $s } }) { steam_id name avatar_url custom_avatar_url elo } }";
  const alive = () => { try { return !!chrome.runtime?.id; } catch { return false; } };
  const h = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt !== undefined) e.textContent = txt; return e; };
  let on = false, ready = false, hidden = false, busy = false, data = null, err = "", retryAt = 0, picked = false, query = "";
  const shut = new Set(); // groups you folded
  let karasu = null, online = new Set(), me = null, askedAt = 0, host = null, tab = null, body = null, drawn = "";

  // Sizes and colours copied from Karasu's own Friends panel (.fp-section, .friend-row; v7.5.5).
  const CSS = `
    :host { font-family: inherit; color: #f4f3ef; }
    [hidden] { display: none !important; }
    .sb { padding: 12px 16px 8px; }
    .sb input { width: 100%; height: 36px; padding: 4px 12px; border: 1px solid rgba(255,255,255,.08); border-radius: 8px; background: rgba(23,23,26,.2); color: #f4f3ef; font: 400 12px Arial, Helvetica, sans-serif; }
    .sb input:focus-visible { outline: 1px solid #16b4dc; } .sb input::placeholder { color: #8f8c84; }
    .bd { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; padding: 0 8px 16px; scrollbar-width: thin; scrollbar-color: #3f3f46 transparent; }
    * { box-sizing: border-box; }
    button { font: inherit; cursor: pointer; border: 0; background: none; color: inherit; }
    button:focus-visible, a:focus-visible { outline: 2px solid #67e8f9; outline-offset: 1px; }
    .hd { display: flex; align-items: center; gap: 6px; width: 100%; padding: 2px 8px; margin: 10px 0 4px; border-radius: 4px; color: #8f8c84;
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
    .em { font-size: 12px; line-height: 1.4; color: #8f8c84; } .em a, .em button { color: #67e8f9; text-decoration: underline; padding: 0; }
    .em, .of { padding: 16px 8px; }
    .of p { margin: 0 0 12px; font-size: 12px; line-height: 1.45; color: #a1a1aa; }
    .go { display: block; width: 100%; height: 34px; border-radius: 6px; background: #16b4dc; color: #041318; font-size: 13px; font-weight: 700; } .go:hover { background: #3cc8ea; }
    .lk { display: block; margin: 10px auto 0; font-size: 12px; color: #8f8c84; } .lk:hover { color: #fff; text-decoration: underline; }`;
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
    const av = h("span", "av"), ini = h("span", "", p.name.slice(0, 2).toUpperCase()); av.append(ini);
    if (/^https:\/\//.test(p.avatar)) { const i = h("img"); i.alt = ""; i.src = p.avatar; i.addEventListener("load", () => ini.remove()); i.addEventListener("error", () => i.remove()); av.append(i); }
    const dot = h("i"); dot.title = is ? "Online" : "Offline"; av.append(dot);
    const nm = h("span", "nm", p.name); nm.title = p.name;
    a.append(av, nm);
    if (p.elo != null) { const el = h("span", "el", String(p.elo)); el.style.color = M.level(p.elo).color; el.prepend(hexIcon(p.elo)); a.append(el); }
    return a;
  }

  // Karasu's Friends panel (redesigned December 2026): .friends-panel > … > header with the [role=tablist], then one
  // [role=tabpanel] per tab. Our tab sits before the last one in that tab list and our list next to its tab panels. While ours is
  // picked, a mark on .friends-panel hides Karasu's panels; its own tabs stay as they were underneath.
  const PAGE_CSS = `
    .friends-panel[data-kee-steam-on] [role=tabpanel], .friends-panel[data-kee-steam-on] [role=tablist] > div:not([role]) { display: none !important; }
    .friends-panel[data-kee-steam-on] [role=tab]:not([data-kee-steam-tab]) { color: rgb(143,140,132) !important; }
    .friends-panel [data-kee-steam-tab] { cursor: pointer; }
    .friends-panel[data-kee-steam-on] [data-kee-steam-tab] { color: rgb(244,243,239) !important; background: rgba(244,243,239,.075) !important; box-shadow: 0 1px 2px rgba(7,7,8,.2); }
    .friends-panel [data-kee-steam-tab] small { margin-left: 4px; font-size: 11px; font-weight: 400; color: rgb(143,140,132); font-variant-numeric: tabular-nums; }`;
  function setPicked(v) {
    picked = v;
    draw();
  }
  function drop() {
    host?.remove(); tab?.remove(); host = tab = body = null; drawn = "";
    document.querySelector("[data-kee-steam-on]")?.removeAttribute("data-kee-steam-on");
  }
  function mount(panel, tabs) {
    if (!document.getElementById("kee-steam-css")) { const st = h("style", "", PAGE_CSS); st.id = "kee-steam-css"; document.head.append(st); }
    if (!tab || tab.parentElement !== tabs) {
      tab?.remove();
      const like = [...tabs.querySelectorAll("[role=tab]")].at(-1); // Find players: ours goes in front of it (v7.5.7)
      tab = h("button", like.className); // same look as Karasu's tabs, including its scoped styles
      for (const a of like.attributes) if (a.name.startsWith("data-v-")) tab.setAttribute(a.name, "");
      tab.type = "button"; tab.setAttribute("role", "tab"); tab.setAttribute("data-kee-steam-tab", "");
      tab.title = "Steam friends who play on Karasu";
      tab.append(h("span", "truncate", "STEAM"));
      tab.addEventListener("click", () => setPicked(true));
      like.before(tab);
      if (!tabs.hasAttribute("data-kee-steam-tabs")) {
        tabs.setAttribute("data-kee-steam-tabs", "");
        // Any of Karasu's own tabs, also by keyboard, goes back to Karasu's panels.
        tabs.addEventListener("click", (e) => { const t = e.target.closest?.("[role=tab]"); if (alive() && t && t !== tab && picked) setPicked(false); }, true);
      }
    }
    const last = [...panel.querySelectorAll(`[role=tabpanel]:not([${ATTR}])`)].at(-1);
    if (!host || host.parentElement !== last.parentElement) {
      host?.remove();
      host = h("div"); host.setAttribute(ATTR, ""); host.setAttribute("role", "tabpanel"); host.setAttribute("aria-label", "Steam friends");
      host.style.cssText = "display:flex!important;flex:1;flex-direction:column;min-height:0";
      const root = host.attachShadow({ mode: "open" }), sb = h("div", "sb"), inp = h("input");
      inp.type = "search"; inp.placeholder = "Search Steam friends…"; inp.setAttribute("aria-label", "Search Steam friends"); inp.value = query;
      inp.addEventListener("input", () => { query = inp.value; draw(); });
      for (const ev of ["keydown", "keyup", "keypress"]) inp.addEventListener(ev, (e) => e.stopPropagation()); // no page shortcuts while typing
      sb.append(inp); body = h("div", "bd"); root.append(h("style", "", CSS), sb, body); drawn = "";
      last.after(host);
    }
  }
  // Off (or Steam access was taken back in Chrome): what it does, and a button that asks for access.
  function offer() {
    const r = h("div", "of"), go = h("button", "go", "Show Steam friends"), x = h("button", "lk", "Hide this tab");
    go.type = x.type = "button";
    go.addEventListener("click", () => { try { chrome.runtime.sendMessage({ type: "kee-steam-open" }); } catch { /* reloaded */ } });
    x.addEventListener("click", () => { hidden = true; picked = false; try { chrome.storage.sync.set({ steamOfferHidden: true }); } catch { /* reloaded */ } draw(); });
    r.append(h("p", "", "See which of your Steam friends play on Karasu. Chrome will ask to allow Steam access."), go, x);
    return [r];
  }
  function problem() {
    const em = h("div", "em", err === "login" ? "Sign in to Steam in this browser to see them here: " : err ? "Steam or Karasu didn't answer. " : "Loading…");
    if (err === "login") { const a = h("a", "", "open Steam"); a.href = "https://steamcommunity.com/login/home/"; a.target = "_blank"; a.rel = "noopener"; em.append(a, " "); }
    if (err) { const b = h("button", "", "Try again"); b.type = "button"; b.addEventListener("click", () => { retryAt = 0; err = ""; draw(); }); em.append(b); }
    return [em];
  }
  function groups(rows) {
    const out = [];
    for (const [name, is] of [["Online", true], ["Offline", false]]) {
      const g = rows.filter((p) => online.has(p.id) === is);
      if (!g.length) continue;
      const hd = h("button", "hd"); hd.type = "button"; hd.setAttribute("aria-expanded", String(!shut.has(name)));
      hd.innerHTML = CHEV; hd.append(h("span", "", name), h("span", "ct", String(g.length)));
      hd.addEventListener("click", () => { if (!shut.delete(name)) shut.add(name); draw(); });
      out.push(hd, ...(shut.has(name) ? [] : g.map(row)));
    }
    return out;
  }
  function draw() {
    const panel = ready && document.querySelector(".friends-panel"), tabs = panel && panel.querySelector("[role=tablist]");
    if (!tabs || !panel.querySelector("[role=tabpanel]") || !tabs.querySelector("[role=tab]:not([data-kee-steam-tab])")) return drop();
    if (globalThis.KeeNoApi?.on) { picked = false; return drop(); } // the players' names and Elo come from Karasu's API
    const off = !on || err === "off";
    if (off && hidden) return drop();
    mount(panel, tabs);
    panel.toggleAttribute("data-kee-steam-on", picked);
    host.style.setProperty("display", picked ? "flex" : "none", "important");
    tab.setAttribute("aria-selected", String(picked));
    if (!off) {
      if (Date.now() - askedAt > 15000) ask();
      if (karasu && (!data || data.me !== me || Date.now() - data.t > TTL)) load(); // Karasu's own list first: it says who to leave out
    }
    const mine = off || !data || !karasu ? null : data.rows.filter((p) => p.id !== me && !karasu.has(p.id)).sort((a, b) => (b.elo || 0) - (a.elo || 0));
    const q = query.trim().toLowerCase(), rows = (mine || []).filter((p) => p.name.toLowerCase().includes(q));
    const key = JSON.stringify([off, mine && mine.map((p) => [p.id, p.name, p.elo, online.has(p.id)]), err, q, [...shut]]);
    if (key === drawn) return;
    drawn = key;
    if (!mine) tab.firstElementChild.textContent = "STEAM";
    else tab.firstElementChild.replaceChildren("STEAM ", h("small", "", `${mine.filter((p) => online.has(p.id)).length}/${mine.length}`));
    host.shadowRoot.querySelector(".sb").hidden = !mine?.length;
    body.replaceChildren(...(off ? offer() : !mine ? problem() : rows.length ? groups(rows)
      : [h("div", "em", q ? "No Steam friend with that name." : "All your Steam friends on Karasu are already in your Karasu friends list.")]));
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
