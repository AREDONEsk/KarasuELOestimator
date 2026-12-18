// Auto-Join (v6.6.7): a small "Auto-Join" button next to Karasu's own "Join Server" button in the match room.
// Pick a delay once (Off, 5 s, 10 s, 30 s, 60 s, 2 min); it is remembered (chrome.storage.sync autoJoinDelay, seconds, 0 = off).
// When the server is ready and you are in the lineup but not in the game yet, it counts down and then clicks
// Karasu's Join Server link for you (the same steam:// link the button opens). Once per match; × cancels it
// for that match. Not a popup setting on purpose: it lives only in the match room.
(() => {
  const KEY = "autoJoinDelay";
  const CHOICES = [0, 5, 10, 30, 60, 120];
  const DONE_KEY = "kee-aj-done"; // sessionStorage: matches already joined or cancelled in this tab
  let delay = 0, mute = false;
  let host = null, root = null, menu = null;
  let armed = null; // { id, end, timer }
  const alive = () => { try { return !!chrome.runtime?.id; } catch { return false; } };
  const fmt = (s) => (s >= 120 && s % 60 === 0 ? `${s / 60} min` : `${s}s`);

  // [[id, "j" (joined) | "c" (cancelled)], …], newest last
  const doneList = () => { try { const v = JSON.parse(sessionStorage.getItem(DONE_KEY) || "[]"); return Array.isArray(v) ? v.filter(Array.isArray) : []; } catch { return []; } };
  const doneAs = (id) => doneList().find((x) => x[0] === id)?.[1] || null;
  const saveDone = (l) => { try { sessionStorage.setItem(DONE_KEY, JSON.stringify(l.slice(-20))); } catch { /* private mode */ } };
  const markDone = (id, kind) => saveDone([...doneList().filter((x) => x[0] !== id), [id, kind]]);
  const unmark = (id) => saveDone(doneList().filter((x) => x[0] !== id));

  // Karasu's Join Server button: <a href="steam://..."><button class="connect-action">… Join Server …</button></a>.
  // While you are in the lineup it carries a dot: red = not in the game yet, green = already connected.
  function joinLink() {
    for (const b of document.querySelectorAll("a[href] > button.connect-action")) {
      const a = b.parentElement;
      if (!a.isConnected || !a.getAttribute("href")) continue;
      const r = a.getBoundingClientRect();
      if (r.width && r.height) return a;
    }
    return null;
  }
  const inLineup = (a) => !!a.querySelector(".animate-ping");
  const inGame = (a) => !!a.querySelector(".bg-green-500");
  const matchKey = (a) => (location.pathname.match(/\/matches\/([0-9a-f-]{8,})/i)?.[1] || "") + "|" + a.getAttribute("href");

  const CSS = `
    :host { all: initial; display: block; flex: 0 0 auto; }
    .w { position: relative; display: flex; height: 48px; font: 600 13px/1 "Segoe UI", system-ui, sans-serif; color: hsl(var(--foreground, 0 0% 96%)); }
    button { all: unset; box-sizing: border-box; cursor: pointer; display: flex; align-items: center; gap: 7px; height: 48px;
      border: 1px solid hsl(var(--border, 240 4% 22%)); background: hsl(var(--background, 240 6% 8%) / .4); transition: background .15s, border-color .15s; }
    button:hover { background: hsl(var(--accent, 240 4% 18%)); }
    button:focus-visible { outline: 2px solid hsl(var(--ring, 38 92% 55%)); outline-offset: 1px; }
    .main { padding: 0 12px 0 13px; border-radius: 6px 0 0 6px; border-right: 0; white-space: nowrap; }
    .pick { padding: 0 9px; border-radius: 0 6px 6px 0; color: hsl(var(--muted-foreground, 240 5% 65%)); }
    .main.solo { border-radius: 6px 0 0 6px; }
    .lbl { display: flex; flex-direction: column; gap: 3px; }
    .sub { font-weight: 500; font-size: 11px; color: hsl(var(--muted-foreground, 240 5% 65%)); }
    svg { width: 16px; height: 16px; flex: 0 0 auto; }
    .off .ico { opacity: .55; }
    .on { border-color: rgba(251, 191, 36, .45); }
    .on .ico { color: #fbbf24; }
    .run { border-color: rgba(74, 222, 128, .55); background: rgba(74, 222, 128, .08); }
    .run .ico { color: #4ade80; }
    .run .n { color: #4ade80; font-variant-numeric: tabular-nums; }
    .ring { position: relative; width: 18px; height: 18px; }
    .ring svg { width: 18px; height: 18px; transform: rotate(-90deg); }
    .ring circle { fill: none; stroke-width: 2.4; }
    .ring .bg { stroke: rgba(255,255,255,.12); }
    .ring .fg { stroke: #4ade80; stroke-linecap: round; transition: stroke-dashoffset 1s linear; }
    .mute .ring .fg { transition: none; }
    .x { padding: 0 11px; border-radius: 0 6px 6px 0; color: hsl(var(--muted-foreground, 240 5% 65%)); font-size: 15px; }
    .menu { position: fixed; z-index: 2147483000; min-width: 168px; padding: 5px; border-radius: 8px; background: #14161c;
      border: 1px solid hsl(var(--border, 240 4% 22%)); box-shadow: 0 10px 28px rgba(0,0,0,.5); font: 500 13px/1 "Segoe UI", system-ui, sans-serif;
      color: #e7e7ea; animation: pop .14s ease-out; }
    .menu.mute { animation: none; }
    @keyframes pop { from { opacity: 0; transform: translateY(-4px); } }
    .menu .hd { padding: 7px 9px 8px; font-size: 11px; font-weight: 600; letter-spacing: .06em; text-transform: uppercase; color: #9ca3af; }
    .menu button { display: flex; width: 100%; height: 32px; padding: 0 9px; border: 0; border-radius: 5px; background: none; justify-content: space-between; }
    .menu button:hover { background: rgba(255,255,255,.07); }
    .menu button.sel { color: #fbbf24; }
    .menu button.sel::after { content: "✓"; }
    .menu .ft { padding: 7px 9px 5px; font-size: 11px; line-height: 1.35; color: #8b8f98; border-top: 1px solid rgba(255,255,255,.07); margin-top: 4px; }`;
  const ICON = `<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9.5 2h5M12 2v3"/></svg>`;
  const CHEV = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>`;

  function ensureHost(a) {
    if (host && host.isConnected && host.previousElementSibling === a) return;
    host?.remove();
    sig = "";
    closeMenu();
    host = document.createElement("kee-autojoin");
    host.setAttribute("data-kee-aj", "");
    root = host.attachShadow({ mode: "open" });
    root.innerHTML = `<style>${CSS}</style><div class="w"></div>`;
    a.after(host);
    root.addEventListener("click", onClick);
  }

  let sig = "";
  function draw() {
    const a = joinLink();
    if (!a) { host?.remove(); host = null; sig = ""; closeMenu(); if (armed) disarm(); return; }
    ensureHost(a);
    const w = root.querySelector(".w");
    w.classList.toggle("mute", mute);
    root.querySelector(".menu")?.classList.toggle("mute", mute);
    const key = matchKey(a);
    if (armed && armed.id === key) {
      const left = Math.max(0, Math.ceil((armed.end - Date.now()) / 1000));
      const C = 2 * Math.PI * 7, frac = armed.total ? left / armed.total : 0;
      if (sig !== "run") {
        sig = "run";
        w.innerHTML = `<button class="main run" data-a="now" title="Click to join right now">
            <span class="ring"><svg viewBox="0 0 18 18"><circle class="bg" cx="9" cy="9" r="7"/><circle class="fg" cx="9" cy="9" r="7" stroke-dasharray="${C.toFixed(2)}" stroke-dashoffset="0"/></svg></span>
            <span class="lbl"><span>Joining in <span class="n"></span></span><span class="sub">Click to join now</span></span></button>
          <button class="x run" data-a="cancel" title="Cancel Auto-Join for this match">×</button>`;
      }
      // Only the number and the ring change while counting, so a click is never lost to a redraw.
      w.querySelector(".n").textContent = `${left}s`;
      w.querySelector(".fg").setAttribute("stroke-dashoffset", (C * (1 - frac)).toFixed(2));
      return;
    }
    const cls = delay ? "on" : "off";
    const d = doneAs(key);
    const sub = inGame(a) && d === "j" ? "Joined" : !delay ? "Off" : d === "c" ? "Cancelled for this match" : d === "j" ? "Opening Steam…" : `Joins after ${fmt(delay)}`;
    if (sig === cls + sub) return;
    sig = cls + sub;
    w.innerHTML = `<button class="main ${cls}" data-a="menu" title="Auto-Join: when the server is ready, joins it for you after the delay you pick (remembered)">
        ${ICON}<span class="lbl"><span>Auto-Join</span><span class="sub"></span></span></button>
      <button class="pick ${cls}" data-a="menu" title="Pick the Auto-Join delay">${CHEV}</button>`;
    w.querySelector(".sub").textContent = sub;
  }

  function openMenu() {
    if (menu) { closeMenu(); return; }
    const r = host.getBoundingClientRect();
    menu = document.createElement("div");
    menu.className = "menu";
    menu.innerHTML = `<div class="hd">Auto-Join after</div>` +
      CHOICES.map((s) => `<button data-a="set" data-s="${s}" class="${s === delay ? "sel" : ""}">${s ? fmt(s) : "Off"}</button>`).join("") +
      `<div class="ft">Joins the server for you once it's ready. Remembered for every match.</div>`;
    menu.classList.toggle("mute", mute);
    root.append(menu);
    const mw = menu.offsetWidth || 180, top = r.bottom + 6 + 260 > innerHeight ? Math.max(6, r.top - 6 - menu.offsetHeight) : r.bottom + 6;
    menu.style.top = `${top}px`;
    menu.style.left = `${Math.max(6, Math.min(r.right - mw, innerWidth - mw - 6))}px`;
  }
  function closeMenu() { menu?.remove(); menu = null; }

  function onClick(e) {
    const b = e.composedPath().find((n) => n.dataset?.a);
    if (!b) return;
    e.preventDefault(); e.stopPropagation();
    const act = b.dataset.a;
    if (act === "menu") openMenu();
    else if (act === "set") {
      delay = Number(b.dataset.s) || 0;
      chrome.storage.sync.set({ [KEY]: delay });
      // Picking a delay again after cancelling turns it back on for this match.
      const a = joinLink();
      if (delay && a && doneAs(matchKey(a)) === "c") unmark(matchKey(a));
      closeMenu(); disarm(); scan();
    } else if (act === "now") { join(); }
    else if (act === "cancel") { if (armed) markDone(armed.id, "c"); disarm(); draw(); }
  }
  document.addEventListener("mousedown", (e) => { if (menu && !e.composedPath().includes(host)) closeMenu(); }, true);
  window.addEventListener("scroll", closeMenu, true);
  window.addEventListener("resize", closeMenu);

  function disarm() { if (armed) clearInterval(armed.timer); armed = null; }
  function join() {
    const a = joinLink();
    const id = armed?.id;
    disarm();
    if (!a || !id || matchKey(a) !== id) { draw(); return; }
    markDone(id, "j");
    a.click(); // Karasu's own link: Chrome hands steam://connect/... to Steam (ask "Open Steam?" unless always allowed)
    draw();
  }

  function scan() {
    if (!alive()) { observer.disconnect(); clearInterval(safety); disarm(); return; }
    const a = joinLink();
    if (!a) { if (host || armed) draw(); return; }
    const key = matchKey(a);
    if (armed && (armed.id !== key || inGame(a))) { if (inGame(a)) markDone(armed.id, "c"); disarm(); }
    if (!armed && delay && inLineup(a) && !inGame(a) && !doneAs(key)) {
      armed = { id: key, total: delay, end: Date.now() + delay * 1000 };
      armed.timer = setInterval(() => {
        if (!alive()) { disarm(); return; }
        if (Date.now() >= armed.end) join(); else draw();
      }, 250);
    }
    draw();
  }

  let queued = false;
  const queueScan = () => { if (queued) return; queued = true; setTimeout(() => { queued = false; scan(); }, 150); };
  const observer = new MutationObserver((recs) => {
    if (recs.every((r) => r.target === host || (r.addedNodes.length + r.removedNodes.length > 0 && [...r.addedNodes, ...r.removedNodes].every((n) => n === host)))) return;
    queueScan();
  });
  observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "href"] });
  const safety = setInterval(scan, 2000); // background tabs: observers still fire, this is just a net

  chrome.storage.sync.get({ [KEY]: 0, featMuteAnim: false }, (v) => {
    delay = CHOICES.includes(Number(v[KEY])) ? Number(v[KEY]) : 0;
    mute = v.featMuteAnim === true;
    scan();
  });
  chrome.storage.onChanged.addListener((c, area) => {
    if (area !== "sync" || !alive()) return;
    if (c[KEY]) { delay = Number(c[KEY].newValue) || 0; disarm(); }
    if (c.featMuteAnim) mute = c.featMuteAnim.newValue === true;
    if (c[KEY] || c.featMuteAnim) scan();
  });
})();
