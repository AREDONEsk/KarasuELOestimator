// Auto-Join (v6.6.7; v6.6.9 full-width card with a time slider): a "NEW IN KARASU ELO ESTIMATOR" card right above
// Karasu's own Join Server row in the match room. A switch turns it on, a slider (0:00–5:00, 5 s steps) picks how
// long after the server is ready to join, and both are remembered (chrome.storage.sync autoJoinOn / autoJoinAt).
// Karasu gives everyone 5:00 from "server ready" to connect, else the match is cancelled and no-shows get a queue
// cooldown, so the last 30 s of the slider are striped red (ban risk). The time is read from Karasu's own
// "Connect within" timer when the page shows it, else counted from when the Join Server button appeared.
// When the time comes it clicks Karasu's Join Server link (steam://connect). Once per match; Cancel stops it for
// that match. Never for spectators (no dot on Karasu's button) or when Karasu already shows you in the game.
// Not a popup setting on purpose: the card is the setting.
// v6.7.1: the first time it's turned on, a harmless steam:// link is opened right then (see prime()), so Chrome's
// one-time "Open Steam?" prompt shows while you're at the PC instead of blocking the real join later.
(() => {
  const WINDOW = 300; // Karasu: 5 minutes to connect from server ready
  const RISK = 30; // last 30 s striped red
  const STEP = 5;
  const EGG = 240; // little joke line once the slider reaches 4:00 (not in the README on purpose)
  const DONE_KEY = "kee-aj-done"; // sessionStorage: [[matchKey, "j" | "c"], …]
  let on = false, at = 30, mute = false, primed = false, primedNow = false;
  let host = null, root = null, ui = null;
  let armed = null; // { id, t0, timer }
  const alive = () => { try { return !!chrome.runtime?.id; } catch { return false; } };
  const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
  const clampAt = (v) => Math.max(0, Math.min(WINDOW, Math.round((Number(v) || 0) / STEP) * STEP));

  const doneList = () => { try { const v = JSON.parse(sessionStorage.getItem(DONE_KEY) || "[]"); return Array.isArray(v) ? v.filter(Array.isArray) : []; } catch { return []; } };
  const doneAs = (id) => doneList().find((x) => x[0] === id)?.[1] || null;
  const saveDone = (l) => { try { sessionStorage.setItem(DONE_KEY, JSON.stringify(l.slice(-20))); } catch { /* private mode */ } };
  const markDone = (id, kind) => saveDone([...doneList().filter((x) => x[0] !== id), [id, kind]]);
  const unmark = (id) => saveDone(doneList().filter((x) => x[0] !== id));

  // Karasu's Join Server button: <a href="steam://..."><button class="connect-action">… Join Server …</button></a>,
  // in a flex row with the copy-connect button. While you're in the lineup it carries a dot: red = not in the game yet,
  // green = connected.
  function joinLink() {
    for (const b of document.querySelectorAll("a[href] > button.connect-action")) {
      const a = b.parentElement;
      if (!a.getAttribute("href")) continue;
      const r = a.getBoundingClientRect();
      if (r.width && r.height) return a;
    }
    return null;
  }
  const inLineup = (a) => !!a.querySelector(".animate-ping");
  const inGame = (a) => !!a.querySelector(".bg-green-500");
  const matchKey = (a) => (location.pathname.match(/\/matches\/([0-9a-f-]{8,})/i)?.[1] || "") + "|" + a.getAttribute("href");
  // Karasu's "Connect within 4:12" timer (role=timer), when the page shows it: seconds left.
  function karasuLeft() {
    for (const t of document.querySelectorAll('[role="timer"]')) {
      const m = (t.textContent || "").match(/(\d+):(\d{2})/);
      if (m) return Number(m[1]) * 60 + Number(m[2]);
    }
    return null;
  }
  const elapsed = () => {
    const left = karasuLeft();
    if (left != null) return Math.max(0, WINDOW - left);
    return armed ? (Date.now() - armed.t0) / 1000 : 0;
  };

  const CSS = `
    :host { all: initial; display: block; margin: 0 0 10px; }
    * { box-sizing: border-box; }
    .card { position: relative; padding: 12px 14px 12px; border-radius: 8px; border: 1px solid hsl(var(--border, 240 4% 18%));
      background: linear-gradient(180deg, rgba(251,191,36,.06), rgba(255,255,255,.02)); color: hsl(var(--foreground, 0 0% 98%));
      font: 500 13px/1.3 "Segoe UI", system-ui, sans-serif; transition: border-color .2s, background .2s; }
    .card.mute { transition: none; }
    .card.on { border-color: rgba(251,191,36,.35); }
    .card.run { border-color: rgba(74,222,128,.5); background: linear-gradient(180deg, rgba(74,222,128,.08), rgba(255,255,255,.02)); }
    .card.risk.on, .card.risk.run { border-color: rgba(239,68,68,.55); }
    .new { display: inline-flex; align-items: center; gap: 5px; height: 18px; padding: 0 7px; border-radius: 4px; margin-bottom: 9px;
      font: 800 9.5px/1 "Segoe UI", system-ui, sans-serif; letter-spacing: .12em; color: #111; background: linear-gradient(90deg, #fbbf24, #fde68a); }
    .new i { font-style: normal; font-weight: 700; letter-spacing: .06em; opacity: .7; }
    .head { display: flex; align-items: center; gap: 10px; }
    .ico { width: 20px; height: 20px; flex: 0 0 auto; color: #fbbf24; }
    .off .ico { color: hsl(var(--muted-foreground, 240 5% 65%)); }
    .run .ico { color: #4ade80; }
    .ttl { font-weight: 700; font-size: 15px; }
    .st { margin-left: 8px; font-weight: 600; font-size: 13px; color: hsl(var(--muted-foreground, 240 5% 65%)); }
    .run .st { color: #4ade80; font-variant-numeric: tabular-nums; }
    .risk .st { color: #f87171; }
    .sp { flex: 1; }
    button { all: unset; cursor: pointer; }
    button:focus-visible, input:focus-visible { outline: 2px solid #fbbf24; outline-offset: 2px; }
    .btn { display: none; height: 30px; padding: 0 12px; border-radius: 6px; font-weight: 600; font-size: 12.5px; align-items: center;
      border: 1px solid hsl(var(--border, 240 4% 18%)); }
    .btn:hover { background: rgba(255,255,255,.07); }
    .btn.now { background: #16a34a; border-color: #16a34a; color: #fff; }
    .btn.now:hover { background: #15803d; }
    .run .btn { display: inline-flex; }
    .sw { position: relative; width: 38px; height: 22px; border-radius: 11px; background: rgba(255,255,255,.14); transition: background .15s; flex: 0 0 auto; }
    .sw::after { content: ""; position: absolute; top: 3px; left: 3px; width: 16px; height: 16px; border-radius: 50%; background: #e4e4e7; transition: transform .15s; }
    .mute .sw, .mute .sw::after { transition: none; }
    .sw[aria-checked="true"] { background: #f59e0b; }
    .sw[aria-checked="true"]::after { transform: translateX(16px); background: #fff; }
    .run .sw { display: none; }
    .sl { position: relative; margin: 14px 2px 0; height: 22px; }
    .off .sl, .off .ticks { opacity: .45; }
    .tr { position: absolute; left: 0; right: 0; top: 8px; height: 6px; border-radius: 3px; background: rgba(255,255,255,.1); overflow: hidden; }
    .zone { position: absolute; top: 0; bottom: 0; right: 0; width: ${(RISK / WINDOW) * 100}%;
      background: repeating-linear-gradient(-45deg, #ef4444 0 4px, #7f1d1d 4px 8px); }
    .fill { position: absolute; top: 0; bottom: 0; left: 0; background: #f59e0b; }
    .risk .fill { background: linear-gradient(90deg, #f59e0b, #ef4444); }
    .run .fill { background: rgba(74,222,128,.3); }
    .prog { position: absolute; top: 0; bottom: 0; left: 0; width: 0; background: #4ade80; display: none; }
    .run .prog { display: block; }
    input { position: absolute; inset: 0; width: 100%; height: 22px; margin: 0; background: none; -webkit-appearance: none; appearance: none; cursor: pointer; }
    input::-webkit-slider-runnable-track { height: 22px; background: none; }
    input::-webkit-slider-thumb { -webkit-appearance: none; width: 18px; height: 18px; margin-top: 2px; border-radius: 50%; background: #fff;
      border: 3px solid #f59e0b; box-shadow: 0 1px 4px rgba(0,0,0,.5); }
    .risk input::-webkit-slider-thumb { border-color: #ef4444; }
    .run input::-webkit-slider-thumb { border-color: #4ade80; }
    .ticks { position: relative; height: 14px; margin: 4px 2px 0; font: 600 10.5px/1 "Segoe UI", system-ui, sans-serif; color: hsl(var(--muted-foreground, 240 5% 65%)); }
    .ticks span { position: absolute; transform: translateX(-50%); }
    .ticks span:first-child { transform: none; }
    .ticks span:last-child { transform: translateX(-100%); color: #f87171; }
    .note { margin-top: 8px; font-size: 12px; color: hsl(var(--muted-foreground, 240 5% 65%)); }
    .note b { color: hsl(var(--foreground, 0 0% 98%)); font-weight: 700; }
    .risk .note { color: #fca5a5; }
    .risk .note b { color: #f87171; }
    .check { margin-top: 5px; font-size: 11.5px; color: #8b8f98; }
    .check:empty { display: none; }
    .check b { color: #e4e4e7; font-weight: 700; }
    .lk { color: #fbbf24; font-weight: 600; text-decoration: underline; text-underline-offset: 2px; }
    .lk:hover { color: #fde68a; }
    .egg { display: none; margin-top: 5px; font-size: 11.5px; font-style: italic; color: #a1a1aa; }
    .card.egg-on .egg { display: block; animation: egg .35s ease-out; }
    .card.mute.egg-on .egg { animation: none; }
    @keyframes egg { from { opacity: 0; transform: translateY(-3px); } }`;
  const ICON = `<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9.5 2h5M12 2v3"/></svg>`;

  function build(row) {
    host?.remove();
    host = document.createElement("kee-autojoin");
    host.setAttribute("data-kee-aj", "");
    root = host.attachShadow({ mode: "open" });
    const ticks = [0, 60, 120, 180, 240, 300].map((s) => `<span style="left:${(s / WINDOW) * 100}%">${mmss(s)}</span>`).join("");
    root.innerHTML = `<style>${CSS}</style><div class="card">
      <div class="new">NEW <i>IN KARASU ELO ESTIMATOR</i></div>
      <div class="head">${ICON}<div class="ttl">Auto-Join<span class="st"></span></div><div class="sp"></div>
        <button class="btn cancel" data-a="cancel" title="Don't auto-join this match">Cancel</button>
        <button class="btn now" data-a="now" title="Join the server right now">Join now</button>
        <button class="sw" role="switch" aria-checked="false" aria-label="Auto-Join" data-a="toggle" title="Turn Auto-Join on or off (remembered)"></button></div>
      <div class="sl"><div class="tr"><div class="fill"></div><div class="prog"></div><div class="zone"></div></div>
        <input type="range" min="0" max="${WINDOW}" step="${STEP}" aria-label="Join this long after the server is ready"
          title="When to join, counted from the server being ready. Red = ban risk: Karasu cancels the match at 5:00 and gives a queue cooldown to anyone not connected"></div>
      <div class="ticks">${ticks}</div>
      <div class="note"></div><div class="check"></div><div class="egg">Perfect for a quick smoking break before the match and to tilt your enemies early 🚬</div></div>`;
    ui = { card: root.querySelector(".card"), st: root.querySelector(".st"), sw: root.querySelector(".sw"), fill: root.querySelector(".fill"),
      prog: root.querySelector(".prog"), input: root.querySelector("input"), note: root.querySelector(".note"), check: root.querySelector(".check") };
    ui.input.value = at;
    root.addEventListener("click", onClick);
    ui.input.addEventListener("input", () => { at = clampAt(ui.input.value); draw(); });
    ui.input.addEventListener("change", () => {
      at = clampAt(ui.input.value);
      const set = { autoJoinAt: at };
      if (!on) { on = true; set.autoJoinOn = true; if (!primed) prime(); } // moving the slider turns it on
      chrome.storage.sync.set(set);
      const a = joinLink();
      if (a && doneAs(matchKey(a)) === "c") unmark(matchKey(a));
      scan();
    });
    row.before(host);
  }

  function draw() {
    const a = joinLink();
    if (!a) { host?.remove(); host = null; ui = null; if (armed) disarm(); return; }
    const row = a.parentElement;
    if (!host || !host.isConnected || host.nextElementSibling !== row) build(row);
    const key = matchKey(a);
    const run = !!(armed && armed.id === key);
    const risk = at > WINDOW - RISK;
    const d = doneAs(key);
    ui.card.className = `card ${run ? "run" : on ? "on" : "off"}${risk ? " risk" : ""}${at >= EGG ? " egg-on" : ""}${mute ? " mute" : ""}`;
    ui.sw.setAttribute("aria-checked", String(on));
    if (root.activeElement !== ui.input) ui.input.value = at;
    ui.fill.style.width = `${(at / WINDOW) * 100}%`;
    const when = at ? `<b>${mmss(at)}</b> after the server is ready` : `<b>as soon as</b> the server is ready`;
    if (run) {
      const e = elapsed(), left = Math.max(0, Math.ceil(at - e));
      ui.st.textContent = left ? `Joining in ${mmss(left)}` : "Joining…";
      ui.prog.style.width = `${Math.min(100, (e / WINDOW) * 100)}%`;
    } else {
      ui.st.textContent = !on ? "Off" : inGame(a) && d === "j" ? "Joined" : d === "c" ? "Cancelled for this match" : d === "j" ? "Opening Steam…" : `Join at ${mmss(at)}`;
    }
    // Only touch the HTML when it changes: draw() runs 4× a second during the countdown, and rebuilding the
    // "Test Steam link" button under the mouse ate clicks on it (mousedown and mouseup on different nodes).
    const html = (el, v) => { if (el.dataset.h !== v) { el.dataset.h = v; el.innerHTML = v; } };
    html(ui.check, primedNow
      ? `<b>Steam check:</b> if Chrome asks to open Steam, tick <b>Always allow karasu.live</b> and press Open, so Auto-Join can open Steam while you're away. <button class="lk" data-a="test">Test again</button>`
      : on ? `Make sure Chrome never stops it with an "Open Steam?" prompt: <button class="lk" data-a="test">Test Steam link</button>` : "");
    html(ui.note, risk
      ? `<b>Ban risk:</b> joins ${when}. Karasu cancels the match at 5:00 and gives a queue cooldown to anyone not in yet, and CS2 needs time to load.`
      : on ? `Joins ${when}. Karasu gives you 5:00 to connect.` : `Off. Turn it on, or drag the slider, to join ${when} in every match.`);
  }

  function onClick(e) {
    const b = e.composedPath().find((n) => n.dataset?.a);
    if (!b) return;
    e.preventDefault(); e.stopPropagation();
    const act = b.dataset.a;
    if (act === "toggle") {
      on = !on;
      chrome.storage.sync.set({ autoJoinOn: on });
      if (on && !primed) prime();
      const a = joinLink();
      if (on && a && doneAs(matchKey(a)) === "c") unmark(matchKey(a));
      if (!on) disarm();
      scan();
    } else if (act === "test") { prime(); draw(); }
    else if (act === "now") join();
    else if (act === "cancel") { if (armed) markDone(armed.id, "c"); disarm(); draw(); }
  }

  // Chrome asks "Open Steam?" the first time karasu.live opens a steam:// link, and that prompt would sit there
  // unanswered if it first popped while you're away (the join never happens). So the first time Auto-Join is
  // turned on, while you're clicking it, open a harmless steam:// link (Steam's main window) so the prompt shows
  // now and "Always allow karasu.live" can be ticked. Must run inside the click (Chrome needs a user gesture).
  function prime() {
    const a = document.createElement("a");
    a.href = "steam://open/main";
    a.style.display = "none";
    document.body.append(a);
    a.click();
    a.remove();
    primed = primedNow = true;
    chrome.storage.sync.set({ autoJoinPrimed: true });
  }

  function disarm() { if (armed) clearInterval(armed.timer); armed = null; }
  function join() {
    const a = joinLink();
    const id = armed?.id;
    disarm();
    if (!a || !id || matchKey(a) !== id) { draw(); return; }
    markDone(id, "j");
    a.click(); // Karasu's own link: Chrome hands steam://connect/... to Steam (asks "Open Steam?" unless always allowed)
    draw();
  }

  function scan() {
    if (!alive()) { observer.disconnect(); clearInterval(safety); disarm(); return; }
    const a = joinLink();
    if (!a) { if (host || armed) draw(); return; }
    const key = matchKey(a);
    if (armed && (armed.id !== key || inGame(a) || !on)) { if (inGame(a)) markDone(armed.id, "j"); disarm(); } // joined by hand during the countdown: "Joined", not "Cancelled"
    if (!armed && on && inLineup(a) && !inGame(a) && !doneAs(key)) {
      armed = { id: key, t0: Date.now() };
      armed.timer = setInterval(() => {
        if (!alive()) { disarm(); return; }
        if (elapsed() >= at) join(); else draw();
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
  const safety = setInterval(scan, 2000);

  // v6.6.7 stored autoJoinDelay (0 = off): carried over once.
  chrome.storage.sync.get({ autoJoinOn: null, autoJoinAt: null, autoJoinDelay: 0, autoJoinPrimed: false, featMuteAnim: false }, (v) => {
    primed = v.autoJoinPrimed === true;
    const old = Number(v.autoJoinDelay) || 0;
    on = typeof v.autoJoinOn === "boolean" ? v.autoJoinOn : old > 0;
    at = v.autoJoinAt != null ? clampAt(v.autoJoinAt) : old > 0 ? clampAt(old) : 30;
    mute = v.featMuteAnim === true;
    scan();
  });
  chrome.storage.onChanged.addListener((c, area) => {
    if (area !== "sync" || !alive()) return;
    if (c.autoJoinOn) on = c.autoJoinOn.newValue === true;
    if (c.autoJoinAt) at = clampAt(c.autoJoinAt.newValue);
    if (c.featMuteAnim) mute = c.featMuteAnim.newValue === true;
    if (c.autoJoinOn || c.autoJoinAt || c.featMuteAnim) scan();
  });
})();
