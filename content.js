(() => {
  const M = globalThis.KarasuEloModel;
  const BOX = "data-kee-box";
  const RANGE = { bad: 0.6, great: 1.69 };

  // Feature switches from the popup's Settings tab (on unless turned off there). Only the keys in
  // FEATURES can be switched off; every other feature is always on, so an "off" value stored by an
  // older version (featPanel, featRows, featParties, featLeaderboard, featClashes, featOverviewElo,
  // featQueue, or the old master "on" key) is ignored.
  const FEATURES = { featLadder: true, featProfile: true, featMaps: true, featHideWL: true, featMatches: true, featTilt: true, featHidePromos: true, featSession: true, featXp: true, featFancyQueue: true };
  let settings = { ...FEATURES, rating: 1.0, ratingAuto: false, myElo: null, ratingLow: null, ratingHigh: null, mySteam: null };
  // Page only (noapi.js: no API key yet, a refused one, No API mode by hand, or Karasu's API doesn't answer): nothing is asked
  // from Karasu. What the page itself shows keeps working: Elo, win chance, form on profiles and in the match room, premades,
  // and the form of players seen there on the queue page and leaderboard (seenForms). Everything that needs an answer of
  // Karasu's public API (api.js) is hidden: the features in API_FEATS, and whatever asks apiFeat().
  const Api = globalThis.KeeApi;
  const noApi = () => settings.noApi === true || !Api || globalThis.KeeNoApi?.on !== false;
  const API_FEATS = new Set(["featMaps", "featTilt", "featSession", "featXp", "featOverviewElo"]);
  const feat = (k) => (!(k in FEATURES) || settings[k] !== false) && !(API_FEATS.has(k) && noApi());
  const apiFeat = (k) => !noApi() && feat(k);
  const rolesOn = () => !!settings.queueRoles && !noApi();
  let lastKey = "";

  // Match result count-up state (see "Match result count-up" below); declared up here because the
  // queue page and refresh() use it before that section has run.
  const XBOX = "data-kee-result";
  // Explanations for short labels, shown by the hover tooltips (v4.8.5).
  const FORM_TIP = "Form Elo: the Elo their last-30 HLTV plays like. A 1.10 HLTV plays like their own Elo; higher plays above it, lower below.";
  const TIPS = {
    "result ELO": "Your Karasu Elo: before → after this match, and the change.",
    "result FORM": "Form Elo: the Elo your last-30 HLTV plays like (a 1.10 HLTV plays like your own Elo), before → after this match.",
    "Net Elo": "Elo won or lost in today's session.",
    "W–L": "Wins and losses in today's session.",
    "Avg HLTV": "Your average HLTV rating over today's games.",
    "K/D": "Kills per death over today's games.",
    "ADR": "Average damage per round over today's games.",
    "Form Elo": FORM_TIP + " Before your first game today → now.",
    Streak: "Your current run of wins (W) or losses (L).",
    Longest: "Your longest run of wins / losses today.",
    "Avg kills": "Average kills per game today.",
  };
  const RES_KEY = "lastResult"; // { k, from, to, at, id, ff, ft, fs: "wait" | "ok" | "none", floatDone, queueDone, closed,
                                //   gf, gt, cf, ct, cc, lb: "wait" | "ok" | "none" (leaderboard places before / after, v4.6.6) }
  const RES_MAX = 90;           // bigger jumps aren't one game (or a misread)
  const RES_QUEUE_FOR = 20 * 60e3;
  let pageElo = null;           // your sidebar Elo as last read on this page
  let lastResult = null;
  let xpMine = null;            // your Karasu XP level as last seen: { steam, lv, y } (chrome.storage.local "xpMine", v7.0.1 Karasu+ moment)
  const QUEUE_COUNT_MS = 2600; // the queue strip's Elo count and the ladder slide (v3.6.8, Miroslav: slower than the card's 1.3 s)
  let ladderAnim = null; // queue ladder after-game slide { k, from, to, t0, sched } (v3.6.7)
  const resultViews = new Set(); // shown rows waiting for the form: { k, form }
  const RANK_KEY = "myRank";     // your leaderboard places as last seen: { steam, elo, g, c, cc, at } (v4.6.6)
  let rankSnap = null;
  const xpViews = new Set();     // queue strips waiting for the game's XP: { k, set(r) } (v8.0.2)
  const rankViews = new Set();   // queue strips waiting for the after-game places: { k, set(r) }
  let swLiveM = null;             // v4.8.0: your live match for the session bar (chrome.storage.local "liveMatch"); here, not in that section, so the match room can use it early
  const liveSeen = new Set();    // match pages seen Live on this page

  // After the extension is reloaded or updated, this copy of the script keeps running in tabs that
  // were already open but can no longer reach chrome.storage ("Extension context invalidated").
  // Every storage write goes through save(), which does nothing then instead of throwing.
  // v6.5.0: the first time alive() sees that, this copy shuts itself down: every interval is cleared, every
  // observer disconnects the next time it fires, and timers still waiting do nothing when they fire (setTimeout / setInterval /
  // MutationObserver / ResizeObserver below are this script's own guarded copies, so no timer can reach
  // chrome.* after the extension is gone). Reloading the tab starts the new copy.
  let dead = false;
  const liveIv = new Set();
  const die = () => {
    if (dead) return;
    dead = true;
    for (const id of liveIv) window.clearInterval(id);
    liveIv.clear();
  };
  const alive = () => {
    if (dead) return false;
    let ok = false;
    try { ok = !!chrome.runtime?.id; } catch { /* context gone */ }
    if (!ok) die();
    return ok;
  };
  const guard = (fn) => function (...a) {
    if (!alive()) return;
    try { return fn.apply(this, a); } catch (e) { if (/context invalidated/i.test(e?.message || "")) { die(); return; } throw e; }
  };
  const setTimeout = (fn, ms, ...a) => window.setTimeout(guard(fn), ms, ...a);
  const setInterval = (fn, ms, ...a) => { if (dead) return 0; const id = window.setInterval(guard(fn), ms, ...a); liveIv.add(id); return id; };
  const clearInterval = (id) => { liveIv.delete(id); window.clearInterval(id); };
  // Observers disconnect themselves the next time they fire after the extension is gone.
  const watched = (Base) => class extends Base {
    constructor(cb) { const run = guard(cb); super((recs, obs) => { if (!alive()) { obs.disconnect(); return; } run(recs, obs); }); }
    observe(...a) { if (!dead) super.observe(...a); }
  };
  const MutationObserver = watched(window.MutationObserver);
  const ResizeObserver = watched(window.ResizeObserver);
  // Anything that still slips through (a click handler, a promise) is caught here instead of showing up as
  // "Uncaught Error: Extension context invalidated" on chrome://extensions.
  const swallowGone = (e, err) => { if (/context invalidated/i.test(err?.message || String(err || ""))) { die(); e.preventDefault(); } };
  window.addEventListener("error", (e) => swallowGone(e, e.error || e.message));
  window.addEventListener("unhandledrejection", (e) => swallowGone(e, e.reason));
  const save = (area, data) => {
    if (!alive()) return;
    try { chrome.storage[area].set(data); } catch { /* extension reloaded meanwhile */ }
  };
  // Panels you opened or closed (v6.2.1): stay that way after a reload and in other tabs.
  const FOLD_KEY = "uiFold";
  const saveFold = () => save("local", { [FOLD_KEY]: { bmOpen } });

  // ---------- Performance mode + Diagnostics (v6.1.8, the popup's Tools tab) ----------
  // Performance mode (sync key perfMode, off unless turned on) is for slow PCs: our animations jump straight
  // to their end, number count-ups are skipped, page changes are re-checked at most once a second instead of
  // ~4 times, and a tab in the background does no redraws until you come back to it.
  // Animations end at once instead of being removed, so anything that waits for animationend still runs.
  let perfOn = false;
  const PERF_RULE = "{ animation-duration: 1ms !important; animation-delay: 0s !important; animation-iteration-count: 1 !important; transition-duration: 0s !important; transition-delay: 0s !important; }";
  const perfSheet = new CSSStyleSheet();
  // Every shadow root this script makes (most of our boxes) gets perfSheet. Patching attachShadow here only
  // changes this extension's own calls: Karasu's page scripts run in another JavaScript world.
  try {
    const attach = Element.prototype.attachShadow;
    Element.prototype.attachShadow = function (init) {
      const root = attach.call(this, init);
      try { root.adoptedStyleSheets = [...root.adoptedStyleSheets, perfSheet]; } catch { /* old browser: animations stay */ }
      return root;
    };
  } catch { /* nothing to patch */ }
  // Our marks on Karasu's own elements (HLTV tiers, gold Elo, Ultimate names, row tints, podium...) animate
  // through page-level styles; these selectors reach them.
  const PERF_ATTRS = ["hl", "ult", "gold", "tint", "row", "podium", "fc-cy", "sc-row", "lbsc", "qrole", "pbrow", "pframe", "left", "box", "xp", "xpname"];
  // Mute animations (sync key featMuteAnim, v6.2.1, the Tools tab; off unless turned on): glows, pulses and
  // shimmers stop and text glows go, but every colour, gradient and tier stays. Unlike Performance mode it
  // keeps transitions, count-ups and the normal redraw speed. Both share the sheets below.
  let muteOn = false;
  const MUTE_RULE = "{ animation-duration: 1ms !important; animation-delay: 0s !important; animation-iteration-count: 1 !important; text-shadow: none !important; }";
  const PERF_MUTE_RULE = PERF_RULE.replace(" }", " text-shadow: none !important; }");
  const motionRule = () => (perfOn && muteOn ? PERF_MUTE_RULE : perfOn ? PERF_RULE : muteOn ? MUTE_RULE : "");
  const PERF_SEL = PERF_ATTRS.map((a) => `[data-kee-${a}], [data-kee-${a}]::before, [data-kee-${a}]::after, [data-kee-${a}] *, [data-kee-${a}] *::before, [data-kee-${a}] *::after`).join(",\n")
    + ",\n.match-overview__player.is-mvp::before, .match-overview__player.is-mvp::after"; // our MVP row shimmer + running light
  function applyMotion() {
    const rule = motionRule();
    try { perfSheet.replaceSync(rule ? `*, *::before, *::after, :host, :host::before, :host::after ${rule}` : ""); } catch { /* no constructable sheets */ }
    let st = document.getElementById("kee-perf-css");
    if (rule) {
      if (!st) {
        st = document.createElement("style");
        st.id = "kee-perf-css";
        (document.head || document.documentElement).append(st);
      }
      const css = `${PERF_SEL} ${rule}`;
      if (st.textContent !== css) st.textContent = css;
    } else st?.remove();
  }
  function setPerf(on) { perfOn = !!on; applyMotion(); }
  function setMute(on) { muteOn = !!on; applyMotion(); }

  // Diagnostics: this tab's counters (Karasu API requests, cache hits, redraws, errors), kept in
  // chrome.storage.local under "diag:<random id>" so every open tab reports on its own and the popup adds
  // them up. Written at most every 3 s, and only after something changed. Nothing leaves your PC.
  const DIAG_KEY = "diag:" + Math.random().toString(36).slice(2, 10);
  const diagZero = () => ({ req: 0, ok: 0, err: 0, r429: 0, ms: 0, slowMs: 0, hit: 0, stale: 0, miss: 0,
    draws: 0, drawMs: 0, maxDrawMs: 0, skipped: 0, jsErr: 0, lastOk: 0, lastErr: null, since: Date.now() });
  let diag = diagZero(), diagTimer = 0;
  const diagPage = () => {
    const p = location.pathname.split("/")[1] || "home";
    return /^[a-z-]{1,20}$/i.test(p) ? p : "other";
  };
  function diagNote(fn) {
    try { fn(diag); } catch { return; }
    if (diagTimer || !alive()) return;
    diagTimer = setTimeout(() => {
      diagTimer = 0;
      if (!alive()) return;
      let v = "";
      try { v = chrome.runtime.getManifest?.().version || ""; } catch { return; } // extension reloaded meanwhile
      save("local", { [DIAG_KEY]: { ...diag, t: Date.now(), page: diagPage(), perf: perfOn, v } });
    }, 3000);
  }
  Api?.onNote((what, x) => diagNote((d) => {
    if (what === "hit") d.hit++;
    else if (what === "stale") d.stale++;
    else if (what === "miss") d.miss++;
    else if (what === "fail") { d.req++; d.err++; d.lastErr = { t: Date.now(), where: "api", msg: x?.message === "Failed to fetch" ? "No connection to Karasu" : String(x?.message || x).slice(0, 160) }; }
    else {
      d.req++; d.ms += x.ms; d.slowMs = Math.max(d.slowMs, x.ms);
      if (x.ok) { d.ok++; d.lastOk = Date.now(); return; }
      d.err++; if (x.status === 429) d.r429++;
      d.lastErr = { t: Date.now(), where: "api", msg: `HTTP ${x.status}` };
    }
  }));
  const diagErr = (where, e) => diagNote((d) => { d.lastErr = { t: Date.now(), where, msg: String(e?.message || e || "error").slice(0, 160) }; });
  try {
    chrome.storage.onChanged.addListener((c, area) => {
      // "Reset" in the popup: start counting again from zero.
      if (area === "local" && c.diagReset) { diag = diagZero(); clearTimeout(diagTimer); diagTimer = 0; }
    });
  } catch { /* extension reloaded meanwhile */ }
  window.addEventListener("error", (e) => {
    let mine = false;
    try { mine = alive() && String(e.filename || "").startsWith(chrome.runtime.getURL("")); } catch { /* reloaded */ }
    if (!mine) return;
    diagNote((d) => { d.jsErr++; });
    diagErr("script", e.error || e.message);
  });


  // ---------- reading the page ----------
  const ELO_INLINE = /^(\d{1,3}(?:[ ,.'\u00a0\u2009\u202f]?\d{3})*)\s*elo$/i;
  const toInt = (s) => parseInt(s.replace(/\D/g, ""), 10);

  // Karasu keeps hidden copies of some Elo text in the page; only read what's actually on screen.
  const visible = (el) => (el.checkVisibility
    ? el.checkVisibility({ opacityProperty: true, visibilityProperty: true, checkOpacity: true, checkVisibilityCSS: true })
    : el.offsetParent !== null);

  // Karasu shows "Live" or "Finished" in the match panel's status line; fall back to any "Finished" label.
  const isFinished = () => {
    const status = document.querySelector(".match-room__panel-context");
    if (status) return /finished/i.test(status.textContent);
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      if (/^finished$/i.test(n.nodeValue.trim()) && !n.parentElement.closest(`[${BOX}]`)) return true;
    }
    return false;
  };

  // Elo values inside one element: the smallest elements whose whole text is like "1,280 Elo".
  // Values inside one element: the smallest visible elements whose whole text matches `re`.
  function valuesIn(root, re, read) {
    const clean = (el) => el.textContent.replace(/\s+/g, " ").trim();
    const out = [];
    for (const el of root.querySelectorAll("*")) {
      if (el.closest(`[${BOX}]`)) continue;
      const m = clean(el).match(re);
      if (!m) continue;
      if ([...el.children].some((ch) => re.test(clean(ch)))) continue; // a smaller element holds it
      if (!visible(el)) continue;
      const v = read(m);
      if (v !== null) out.push(v);
    }
    return out;
  }
  // Elo values, read first from the element that holds the "Elo" word itself (v4.0.4): its own text
  // nodes plus a child that is just "Elo", as in Karasu's <span>921 <span>Elo</span></span>. Anything
  // another extension puts in there (e.g. Ravenwatch's level hex "3") is skipped, so "3 921 Elo" can no
  // longer read as 3,921. Falls back to the whole-text search when nothing is laid out that way.
  const ownElo = (el) => {
    let t = "";
    for (const n of el.childNodes) {
      if (n.nodeType === 3) t += n.nodeValue;
      else if (n.nodeType === 1 && /^\s*elo\s*$/i.test(n.textContent)) t += " " + n.textContent;
    }
    return t.replace(/\s+/g, " ").trim();
  };
  const eloFrom = (m) => { const v = toInt(m[1]); return v < 10000 ? v : null; };
  function elosIn(root) {
    const out = [];
    for (const el of root.querySelectorAll("*")) {
      if (el.closest(`[${BOX}]`)) continue;
      const m = ownElo(el).match(ELO_INLINE);
      if (!m || !visible(el)) continue;
      const v = eloFrom(m);
      if (v !== null) out.push(v);
    }
    return out.length ? out : valuesIn(root, ELO_INLINE, eloFrom);
  }

  // Player names in one overview card: the first piece of text in each player's identity block.
  function namesIn(card) {
    const names = [];
    for (const id of card.querySelectorAll(".match-overview__identity")) {
      const w = document.createTreeWalker(id, NodeFilter.SHOW_TEXT);
      for (let t = w.nextNode(); t; t = w.nextNode()) {
        const v = t.nodeValue.trim();
        if (v) { names.push(v); break; }
      }
    }
    return names;
  }

  // Each player in one overview card: name, shown Elo, and Karasu's own last-30 HLTV rating with
  // how many games it covers, from
  //   <li class="match-overview__player"> ... <button class="match-overview__player-name">Name</button>
  //   ... 1,525 Elo ... <dl class="match-overview__history" aria-label="Based on 30 completed matches, ...">
  //   <div class="match-overview__rating"><dt>Rating</dt><dd>1.50</dd></div>
  function playersIn(card) {
    const out = [];
    const names = namesIn(card);
    const rows = card.querySelectorAll(".match-overview__player, .match-overview__roster > li");
    [...new Set(rows)].forEach((li, i) => {
      const elo = elosIn(li)[0];
      if (elo === undefined) return;
      const name = li.querySelector(".match-overview__player-name")?.textContent.trim() || names[i] || "";
      out.push({ name, elo, ...rowStats(li) });
    });
    return out.slice(0, 5);
  }

  // Preferred: Karasu's match overview has one <article class="match-overview__team"> per team.
  function readFromOverview() {
    const cards = [...document.querySelectorAll("article.match-overview__team")];
    if (cards.length !== 2) return null;
    const teams = cards.map((card) => ({
      header: card.querySelector("header.match-overview__heading") || card.firstElementChild,
      name: (card.querySelector("h2, h3") || {}).textContent?.trim() || "Team",
      elos: elosIn(card.querySelector(".match-overview__roster") || card).slice(0, 5),
      players: playersIn(card),
      card,
    }));
    return teams.every((t) => t.header && t.elos.length) ? teams : null;
  }

  function readTeams() {
    const teams = readFromOverview() || [];
    return { teams, finished: isFinished() };
  }

  // ---------- HLTV rating colours (one look everywhere, v3.5.1) ----------
  const hltvTier = (r) => (r < 1 ? "bad" : r < 1.1 ? "low" : r < 1.25 ? "mid" : r < 1.6 ? "good" : r < 1.85 ? "gold" : "ult");
  const hltvTone = (r) => `kee-hl kee-hl-${hltvTier(r)}`;
  const HL_COL = { bad: "#f87171", low: "#fb7a3c", mid: "#ffffff", good: "#4ade80" };
  const HL_CSS = `
    ${Object.entries(HL_COL).map(([t, c]) => `.kee-hl-${t}, [data-kee-hl="${t}"] { color: ${c} !important; -webkit-text-fill-color: ${c} !important; }`).join("\n    ")}
    .kee-hl-gold, [data-kee-hl="gold"] { color: #fbbf24 !important; -webkit-text-fill-color: transparent !important; text-shadow: none !important;
      background-image: linear-gradient(90deg, #fbbf24, #fff7d6, #fbbf24) !important; background-size: 200% 100% !important;
      background-repeat: repeat !important; background-position: 0 0 !important;
      -webkit-background-clip: text !important; background-clip: text !important; }
    /* v5.6.1 (Miroslav): a very faint glow around the cyan, gold in v5.6.1, cyan since v5.6.2, stronger in v5.6.3, v5.6.4 a thin dark edge first keeps the digits crisp (drop-shadow, since text-shadow would paint over the clipped gradient). v6.0.0 (Miroslav, "A+B"): the halo made it muddy; now a full-width deep cyan → white → cyan sweep with only a 1.5px edge glow; v6.0.1 the highlight is light cyan #a5f3fc, not white. v6.0.3: Karasu puts its own white-ish text-shadow glow on exceptional ratings, which paints over a clipped gradient and washed the cyan out; text-shadow is now forced off on gold/ult. */
    .kee-hl-ult, [data-kee-hl="ult"] { color: #22d3ee !important; -webkit-text-fill-color: transparent !important;
      filter: drop-shadow(0 0 1.5px rgba(34, 211, 238, .55)) !important; text-shadow: none !important; box-shadow: none !important;
      background-image: linear-gradient(90deg, #06b6d4 0%, #22d3ee 30%, #a5f3fc 50%, #22d3ee 70%, #06b6d4 100%) !important; background-size: 100% 100% !important;
      background-repeat: repeat !important; background-position: 0 0 !important;
      -webkit-background-clip: text !important; background-clip: text !important; }
    [data-kee-hl] .profile-form-tile-sub { -webkit-text-fill-color: currentColor !important; }`;
  // Mark (or unmark) one of Karasu's own rating numbers with our tier.
  // ADR on the same five tiers (v4.4.5), cut at about the same shares of players as the HLTV
  // tiers (last-30 ADR of 1,838 active players, 2026-12-06: median 78, p90 95, p99 110).
  const adrTier = (a) => (a < 65 ? "bad" : a < 75 ? "low" : a < 85 ? "mid" : a < 105 ? "good" : "gold");
  function markHltv(el, r, tier) {
    const t = tier || (Number.isFinite(r) && r > 0 ? hltvTier(r) : null);
    if (!t) { el.removeAttribute("data-kee-hl"); return; }
    if (el.getAttribute("data-kee-hl") !== t) el.setAttribute("data-kee-hl", t);
    if (!document.getElementById("kee-hl-css")) {
      const st = document.createElement("style");
      st.id = "kee-hl-css";
      st.textContent = HL_CSS;
      (document.head || document.documentElement).append(st);
    }
  }

  // ---------- drawing ----------
  // Each box lives in a shadow root, so Karasu's own CSS can't bend it and ours can't leak.
  const CSS = `
    :host { all: initial; display: block; margin: 0 0 14px; font-family: Oxanium, "Segoe UI", Inter, system-ui, sans-serif; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
    @media (max-width: 900px) { .grid { grid-template-columns: 1fr; } }
    .team { font-size: 14px; font-weight: 700; color: #fff; margin-bottom: 8px;
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .note { margin-top: 8px; font-size: 10.5px; font-weight: 500; color: #a1a1aa; }
    .card { --c: #4ade80; --c2: rgba(74,222,128,.14);
      position: relative; width: 100%; box-sizing: border-box;
      padding: 12px 14px 11px; border-radius: 12px; overflow: hidden;
      background: radial-gradient(120% 140% at 0% 0%, var(--c2), transparent 55%),
                  linear-gradient(180deg, #16181f, #0f1116);
      border: 1px solid rgba(255,255,255,.07);
      box-shadow: 0 8px 24px rgba(0,0,0,.35), inset 0 1px 0 rgba(255,255,255,.04);
      font: 600 12px/1.3 Oxanium, "Segoe UI", Inter, system-ui, sans-serif; color: #e7e7ea;
      animation: in .35s ease-out both; }
    .card.bad { --c: #f87171; --c2: rgba(248,113,113,.14); }
    .card::before { content: ""; position: absolute; left: 0; top: 0; bottom: 0; width: 3px;
      background: var(--c); box-shadow: 0 0 12px var(--c); }
    @keyframes in { from { opacity: 0; transform: translateY(-4px); } }

    .head { display: flex; align-items: flex-end; justify-content: space-between; }
    .lbl { font-size: 9.5px; letter-spacing: .12em; text-transform: uppercase; color: #8a8b96; font-weight: 700; }
    .pct { font-size: 26px; font-weight: 800; letter-spacing: 0; color: var(--c);
      text-shadow: 0 0 18px var(--c2); line-height: 1; margin-top: 3px; font-variant-numeric: tabular-nums; }
    .avg { text-align: right; }
    .avg b { display: block; font-size: 15px; color: #fff; margin-top: 3px; font-variant-numeric: tabular-nums; }
    .avg small { color: #6f707b; font-weight: 500; font-size: 10.5px; }
    .lvl { display: inline-block; margin: 3px 0 2px; padding: 1px 6px; border-radius: 4px;
      font-size: 10px; font-weight: 700; letter-spacing: .03em; color: var(--lc);
      background: color-mix(in srgb, var(--lc) 14%, transparent);
      border: 1px solid color-mix(in srgb, var(--lc) 30%, transparent); }
    .lvl.ult { background-image: linear-gradient(100deg, #0ea5c9, #67e8f9 35%, #fff 50%, #67e8f9 65%, #0ea5c9);
      background-size: 220% 100%; -webkit-background-clip: text; background-clip: text; color: transparent;
      box-shadow: 0 0 8px rgba(14,165,201,.35); animation: shine 2.4s linear infinite, zap 3.4s infinite; }
    @keyframes shine { to { background-position: -220% 0; } }
    @keyframes zap { 0%, 85%, 89%, 100% { filter: none; } 87%, 91% { filter: brightness(2) drop-shadow(0 0 6px #67e8f9); } }
    .lvl.l10 { background-image: linear-gradient(100deg, #facc15, #fde047 35%, #fef9c3 50%, #eab308 65%, #facc15);
      background-size: 220% 100%; -webkit-background-clip: text; background-clip: text; color: transparent;
      animation: shine 4s linear infinite, flame 2.6s ease-in-out infinite; }
    @keyframes flame { 0%, 100% { box-shadow: 0 0 4px rgba(250,204,21,.25); } 30% { box-shadow: 0 0 8px rgba(234,179,8,.4); }
      75% { box-shadow: 0 0 7px rgba(253,224,71,.35); } }
    .proj { margin-top: 6px; font-size: 10.5px; font-weight: 600; color: #a1a1aa; font-variant-numeric: tabular-nums;
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .me { --lc: #8a8b96; display: flex; align-items: center; gap: 12px; margin-bottom: 12px; padding: 10px 14px;
      border-radius: 12px; border: 1px solid rgba(255,255,255,.07);
      background: radial-gradient(120% 160% at 0% 0%, color-mix(in srgb, var(--lc) 12%, transparent), transparent 55%),
                  linear-gradient(180deg, #16181f, #0f1116);
      font: 600 12px/1.3 Oxanium, "Segoe UI", Inter, system-ui, sans-serif; color: #e7e7ea; animation: in .35s ease-out both; }
    .hex { position: relative; width: 32px; height: 35px; flex: none;
      filter: drop-shadow(0 0 6px color-mix(in srgb, var(--lc) 45%, transparent)); }
    .hex svg { display: block; width: 100%; height: 100%; }
    .hex path { fill: color-mix(in srgb, var(--lc) 18%, #111319); stroke: var(--lc); stroke-width: 2.5; }
    .me .info { flex: 1; min-width: 0; }
    .me .name span { color: var(--lc); font-size: 14px; font-weight: 800; }
    .me .name small { margin-left: 8px; color: #8a8b96; font-size: 11px; font-weight: 600; }
    .me .bar { height: 4px; margin: 5px 0 3px; border-radius: 3px; background: rgba(255,255,255,.08); overflow: hidden; }
    .me .bar i { display: block; height: 100%; border-radius: 3px; background: var(--lc); box-shadow: 0 0 6px var(--lc); }
    .me .next { font-size: 10.5px; font-weight: 500; color: #7a7b86; }
    .me.ult .name span { background-image: linear-gradient(100deg, #0ea5c9, #67e8f9 35%, #fff 50%, #67e8f9 65%, #0ea5c9);
      background-size: 220% 100%; -webkit-background-clip: text; background-clip: text; color: transparent;
      animation: shine 2.4s linear infinite; }
    .me.ult .hex { animation: zap 3.4s infinite; }
    .me.l10 .name span { background-image: linear-gradient(100deg, #facc15, #fde047 35%, #fef9c3 50%, #eab308 65%, #facc15);
      background-size: 220% 100%; -webkit-background-clip: text; background-clip: text; color: transparent;
      animation: shine 4s linear infinite; }
    .me.l10 .hex { animation: flameh 2.6s ease-in-out infinite; }
    @keyframes flameh { 0%, 100% { filter: drop-shadow(0 0 5px rgba(250,204,21,.4)); }
      30% { filter: drop-shadow(0 0 9px rgba(234,179,8,.55)); } 75% { filter: drop-shadow(0 0 8px rgba(253,224,71,.5)); } }
    @media (prefers-reduced-motion: reduce) { .lvl.ult, .lvl.l10, .me, .me .name span, .me .hex { animation: none; } }

    .split { position: relative; height: 6px; margin: 10px 0 11px; border-radius: 4px;
      background: rgba(255,255,255,.08); overflow: hidden; }
    .split i { position: absolute; left: 0; top: 0; bottom: 0; border-radius: 4px; background: var(--c);
      box-shadow: 0 0 10px var(--c); animation: grow .6s cubic-bezier(.2,.8,.2,1) both; }
    .split::after { content: ""; position: absolute; left: 50%; top: -2px; bottom: -2px; width: 1px;
      background: rgba(255,255,255,.35); }
    @keyframes grow { from { width: 0 !important; } }

    .tiles { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
    .tile { min-width: 0; padding: 8px 10px 9px; border-radius: 9px; border: 1px solid; }
    .tile.w { background: rgba(74,222,128,.07); border-color: rgba(74,222,128,.18); }
    .tile.l { background: rgba(248,113,113,.07); border-color: rgba(248,113,113,.18); }
    .big { font-size: 21px; font-weight: 800; margin-top: 2px; font-variant-numeric: tabular-nums; }
    .w .big { color: #4ade80; } .l .big { color: #f87171; }
    .meter { position: relative; height: 4px; margin: 7px 0 4px; border-radius: 3px; }
    .w .meter { background: linear-gradient(90deg, rgba(74,222,128,.15), rgba(74,222,128,.55)); }
    .l .meter { background: linear-gradient(90deg, rgba(248,113,113,.15), rgba(248,113,113,.55)); }
    .meter b { position: absolute; top: 50%; width: 9px; height: 9px; margin: -4.5px 0 0 -4.5px;
      border-radius: 50%; background: #fff; box-shadow: 0 0 0 2px #0f1116, 0 0 8px rgba(255,255,255,.6); }
    .w .meter.rng { background: rgba(74,222,128,.13); } .l .meter.rng { background: rgba(248,113,113,.13); }
    .meter i { position: absolute; top: -2px; bottom: -2px; border-radius: 4px; }
    .w .meter i { background: #4ade80; box-shadow: 0 0 10px rgba(74,222,128,.55); }
    .l .meter i { background: #f87171; box-shadow: 0 0 10px rgba(248,113,113,.55); }
    .meter.rng b { width: 6px; height: 6px; margin: -3px 0 0 -3px; box-shadow: 0 0 0 2px #0f1116; }
    /* Streak (v5.0.7/5.0.8): one piece with the green band, a short green-to-gold fade, then gold. */
    .w .meter i.to-sb { border-radius: 4px 0 0 4px; }
    .w .meter i.sb { background: linear-gradient(90deg, #4ade80, #fbbf24 22%, #fbbf24 70%, #fde68a); border-radius: 0 4px 4px 0;
      box-shadow: 0 0 10px rgba(251,191,36,.5); margin-left: -1px; padding-left: 1px; }
    .w .meter i.sb.fade { background: linear-gradient(90deg, rgba(74,222,128,.55), #fbbf24 65%, #fde68a); }
    /* Loss streak (v7.6.3): a win that pays less. Pale, drained green number, lost Elo striped red. */
    .w.cut .big { color: #a9c7b0; }
    .w .meter i.lost { background: repeating-linear-gradient(135deg, #f87171 0 3px, #4a1d22 3px 6px); border-radius: 0 4px 4px 0; box-shadow: none; }
    .ends .was { color: #f87171; opacity: .7; text-decoration: line-through; }
    .ends .sbl { color: #f87171; opacity: .8; font-weight: 700; letter-spacing: .04em; text-transform: uppercase; font-size: .9em; }
    .ends .sbx { color: #fbbf24; font-weight: 700; letter-spacing: .04em; text-transform: uppercase; font-size: .9em; }
    .streak { margin-left: 6px; padding: 0 5px; border-radius: 4px; font-size: 9px; letter-spacing: .04em; color: #fbbf24;
      background: rgba(251,191,36,.12); border: 1px solid rgba(251,191,36,.35); vertical-align: 1px; }
    .fire { margin-left: 5px; letter-spacing: 0; font-size: 11px; filter: drop-shadow(0 0 4px rgba(251,146,60,.7)); }
    .big .to { font-size: 14px; font-weight: 700; color: #7a7b86; margin: 0 4px; }
    .ends { display: flex; justify-content: space-between; font-size: 10px; font-weight: 500; color: #7a7b86;
      font-variant-numeric: tabular-nums; }
    .foot { margin-top: 9px; font-size: 10px; font-weight: 500; color: #62636e; }
    .foot b { color: #a1a1aa; font-weight: 600; }
    .sub { font-size: 10.5px; font-weight: 600; color: #8a8b96; margin-top: 2px; }
    .sub b { font-weight: 800; }
    .avg small.fsub { display: block; margin-top: 2px; }
    .up-t { color: #4ade80; } .dn-t { color: #f87171; }
    .chips { display: flex; gap: 6px; margin: 10px 0 2px; }
    .chip { position: relative; flex: 1; min-width: 0; padding: 6px 7px 7px; border-radius: 8px; box-sizing: border-box;
      background: rgba(255,255,255,.035); border: 1px solid rgba(255,255,255,.06); font-variant-numeric: tabular-nums; }
    .chip.you { border-color: color-mix(in srgb, var(--lc) 45%, transparent); }
    .chip .cn { display: flex; align-items: center; gap: 6px; font-size: 10.5px; font-weight: 700; color: #e7e7ea; }
    .chip .nm { min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .chip .hr { display: flex; align-items: center; gap: 4px; }
    .chip .hr .ht { flex: none; white-space: nowrap; }
    .chip .hr .flag { min-width: 0; overflow: hidden; }
    /* Narrow chips (Karasu's chat panel open, players in a stack): keep the HLTV number whole and
       shrink or drop the "HLTV" word and the flag instead of cutting the number to "HLTV 1...". */
    .chip { container-type: inline-size; }
    @container (max-width: 84px) {
      .chip .hr { gap: 3px; } .chip .hr .hk { font-size: 8px; letter-spacing: -.01em; } .chip .flag { font-size: 10px; }
      .chip .ce, .chip .cn { font-size: 9.5px; } .chip .cn { gap: 4px; }
    }
    @container (max-width: 74px) { .chip .hr .hk { display: none; } }
    @container (max-width: 56px) { .chip .ce .ek { display: none; } }
    @container (max-width: 46px) { .chip .flag { display: none; } }
    .chip .flag { margin-left: auto; flex: none; font-size: 12px; line-height: 1;
      font-family: "Twemoji Country Flags", "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif; }
    .chip .ce { font-size: 9.5px; font-weight: 600; color: #7a7b86; margin-top: 1px; line-height: 1.35; }
    .chip .ce .hl { font-weight: 700; }
    .chip .mb { position: relative; height: 3px; border-radius: 2px; margin-top: 5px; background: rgba(255,255,255,.07); overflow: hidden; }
    .chip .mb i { position: absolute; top: 0; bottom: 0; border-radius: 2px; }
    .mhex { position: relative; flex: none; width: 17px; height: 19px;
      filter: drop-shadow(0 0 4px color-mix(in srgb, var(--lc) 45%, transparent)); }
    .mhex svg { display: block; width: 100%; height: 100%; }
    .mhex path { fill: color-mix(in srgb, var(--lc) 18%, #111319); stroke: var(--lc); stroke-width: 3.5; }
    .legend { margin-top: 6px; }
    .chip { cursor: pointer; transition: border-color .15s, background .15s, box-shadow .15s; }
    .chip:hover { border-color: rgba(255,255,255,.22); }
    .chip:focus-visible { outline: 2px solid rgba(255,255,255,.5); outline-offset: 1px; }
    .chip.sel { border-color: rgba(255,255,255,.7); background: rgba(255,255,255,.07);
      box-shadow: 0 0 0 1px rgba(255,255,255,.35), 0 0 12px rgba(255,255,255,.12); }
    .tile .lbl { display: flex; align-items: center; white-space: nowrap; overflow: hidden; }
    .tile .lbl .lt { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
    .tile .lbl .fire, .tile .lbl .streak { flex: none; }
    .chips.has-grp { margin-top: 15px; }
    .grp { position: relative; display: flex; flex: var(--n); min-width: 0; border-radius: 8px;
      box-shadow: 0 0 0 1.5px var(--pc), 0 0 12px color-mix(in srgb, var(--pc) 30%, transparent); }
    .grp > .chip { border-radius: 0; border-color: transparent; background: color-mix(in srgb, var(--pc) 6%, rgba(255,255,255,.03)); }
    .grp > .chip:first-of-type { border-radius: 8px 0 0 8px; } .grp > .chip:last-child { border-radius: 0 8px 8px 0; }
    .grp > .chip + .chip { border-left: 1px dashed color-mix(in srgb, var(--pc) 45%, transparent); }
    .grp > .chip.sel { border-color: rgba(255,255,255,.7); }
    .grp-l { position: absolute; top: -9px; left: 50%; transform: translateX(-50%); z-index: 2; display: inline-flex; align-items: center; gap: 3px;
      padding: 1px 6px; border-radius: 9px; background: #13151b; border: 1px solid var(--pc); color: var(--pc);
      font-size: 8.5px; font-weight: 800; line-height: 12px; letter-spacing: .08em; text-transform: uppercase; white-space: nowrap; }
    .solo-l { position: absolute; top: -9px; left: 50%; transform: translateX(-50%); z-index: 2;
      padding: 1px 6px; border-radius: 9px; background: #13151b; border: 1px solid rgba(255,255,255,.16); color: #8a8b96;
      font-size: 8.5px; font-weight: 800; line-height: 12px; letter-spacing: .08em; text-transform: uppercase; white-space: nowrap; }
    .kee-flash { animation: kflash 1s ease-out; }
    @keyframes kflash { 0%, 25% { filter: brightness(1.7) drop-shadow(0 0 7px currentColor); } 100% { filter: none; } }
    @media (prefers-reduced-motion: reduce) { .kee-flash { animation: none; } }
    .grp-l svg { width: 9px; height: 9px; fill: none; stroke: currentColor; stroke-width: 3; stroke-linecap: round; stroke-linejoin: round; }
    .maps { margin-top: 12px; padding: 12px 14px 10px; border-radius: 12px; border: 1px solid rgba(255,255,255,.07);
      background: linear-gradient(180deg, #16181f, #0f1116); box-shadow: 0 8px 24px rgba(0,0,0,.35);
      font: 600 12px/1.3 Oxanium, "Segoe UI", Inter, system-ui, sans-serif; color: #e7e7ea; animation: in .35s ease-out both; }
    .mhead { display: flex; align-items: baseline; justify-content: space-between; margin-bottom: 10px; }
    .mhead .lbl b { color: #fff; letter-spacing: .06em; }
    .mside { font-size: 10px; font-weight: 600; color: #6f707b; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 50%; }
    .mtiles { display: grid; grid-template-columns: repeat(auto-fill, minmax(168px, 1fr)); gap: 8px; }
    .mt { --c: #4ade80; --c2: rgba(74,222,128,.16); position: relative; overflow: hidden; border-radius: 10px; padding: 10px 11px 9px;
      border: 1px solid rgba(255,255,255,.09); isolation: isolate; font-variant-numeric: tabular-nums;
      background: #12141a; box-shadow: inset 0 1px 0 rgba(255,255,255,.05); }
    .mt::before { content: ""; position: absolute; inset: 0; z-index: -2; background: var(--art) center / cover no-repeat;
      opacity: .38; filter: saturate(.8); transition: opacity .2s, transform .4s; }
    .mt::after { content: ""; position: absolute; inset: 0; z-index: -1;
      background: linear-gradient(180deg, rgba(12,13,18,.35), rgba(12,13,18,.92) 62%),
                  radial-gradient(120% 90% at 0% 0%, var(--c2), transparent 60%); }
    .mt:hover::before { opacity: .55; transform: scale(1.04); }
    .mt.bad { --c: #f87171; --c2: rgba(248,113,113,.16); }
    .mt-top { display: flex; align-items: center; gap: 6px; }
    .mt-name { font-size: 13.5px; font-weight: 800; color: #fff; letter-spacing: .01em; text-shadow: 0 1px 6px rgba(0,0,0,.8);
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .mt-tag { margin-left: auto; flex: none; padding: 1px 6px; border-radius: 4px; font-size: 9px; font-weight: 800; letter-spacing: .08em;
      text-transform: uppercase; color: #cbd5e1; background: rgba(15,17,22,.75); border: 1px solid rgba(255,255,255,.14); }
    .mt-tag + .mt-tag { margin-left: 0; }
    .mt-tag.best { color: #4ade80; border-color: rgba(74,222,128,.45); box-shadow: 0 0 8px rgba(74,222,128,.25); }
    .mt-tag.worst { color: #f87171; border-color: rgba(248,113,113,.45); }
    .mt-tag.play { color: #fbbf24; border-color: rgba(251,191,36,.45); box-shadow: 0 0 8px rgba(251,191,36,.25); }
    .mt-pct { display: flex; align-items: baseline; gap: 7px; margin-top: 8px; }
    .mt-pct b { font-size: 24px; font-weight: 800; letter-spacing: 0; line-height: 1; color: var(--c); text-shadow: 0 0 16px var(--c2); }
    .mt-pct small { font-size: 10px; font-weight: 700; color: #8a8b96; }
    .mt-bar { position: relative; height: 4px; margin: 7px 0 8px; border-radius: 3px; background: rgba(255,255,255,.1); overflow: hidden; }
    .mt-bar i { position: absolute; left: 0; top: 0; bottom: 0; border-radius: 3px; background: var(--c); box-shadow: 0 0 8px var(--c);
      animation: grow .6s cubic-bezier(.2,.8,.2,1) both; }
    .mt-bar::after { content: ""; position: absolute; left: 50%; top: -2px; bottom: -2px; width: 1px; background: rgba(255,255,255,.35); }
    .mt-rec { display: flex; align-items: baseline; gap: 6px; font-size: 12px; white-space: nowrap; }
    .mt-rec i { font-style: normal; font-size: 9px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: #6f707b; margin-right: 2px; }
    .mt-rec .vs { font-size: 9.5px; font-weight: 700; color: #62636e; text-transform: uppercase; }
    .mbans { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: 8px; }
    .mbans .lbl { margin-right: 2px; }
    .mban { position: relative; overflow: hidden; isolation: isolate; padding: 3px 9px; border-radius: 6px; font-size: 10.5px; font-weight: 700;
      color: #8a8b96; border: 1px solid rgba(255,255,255,.08); background: #12141a; text-decoration: line-through;
      text-decoration-color: rgba(248,113,113,.6); }
    .mban::before { content: ""; position: absolute; inset: 0; z-index: -1; background: var(--art) center / cover; opacity: .18; filter: grayscale(1); }
    .mp { color: #e7e7ea; font-weight: 700; } .mp.bad { color: #f87171; } .mp.good { color: #4ade80; }
    @media (prefers-reduced-motion: reduce) { .card, .split i, .maps, .mt-bar i { animation: none; } .mt::before { transition: none; } }
    :host([data-calm]) .card, :host([data-calm]) .me, :host([data-calm]) .maps, :host([data-calm]) .split i, :host([data-calm]) .mt-bar i { animation: none; }
    /* v4.9.2 compact panel (buildWide) */
    .wwrap { container-type: inline-size; }
    .wcard { position: relative; display: grid; grid-template-columns: minmax(0, 1fr) minmax(270px, 330px) minmax(0, 1fr);
      align-items: center; gap: 12px 14px; padding: 12px 14px; border-radius: 12px; box-sizing: border-box;
      background: linear-gradient(180deg, #16181f, #0f1116); border: 1px solid rgba(255,255,255,.07);
      box-shadow: 0 8px 24px rgba(0,0,0,.35), inset 0 1px 0 rgba(255,255,255,.04);
      font: 600 12px/1.3 Oxanium, "Segoe UI", Inter, system-ui, sans-serif; color: #e7e7ea; animation: in .35s ease-out both; }
    .wcard .note { grid-column: 1 / -1; margin-top: 0; text-align: center; }
    .side { min-width: 0; }
    .side .tn { display: flex; align-items: center; gap: 7px; min-width: 0; }
    .side.right .tn { justify-content: flex-end; }
    .side .tnm { font-size: 13.5px; font-weight: 800; color: #fff; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .side .tn .lvl { flex: none; margin: 0; font-size: 9.5px; white-space: nowrap; font-variant-numeric: tabular-nums; }
    .side .meta { margin-top: 2px; font-size: 10px; font-weight: 600; color: #7a7b86; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .side.right .meta { text-align: right; }
    .row2 { display: flex; align-items: flex-start; gap: 3px; margin-top: 8px; }
    .row2.has-grp { margin-top: 14px; }
    .side.right .row2 { justify-content: flex-end; }
    /* v5.0.0: fitNames sets --bw to the name's width (60-110px) so names aren't cut; a name still too long gets a smaller font. */
    .pb { flex: 0 1 var(--bw, 60px); min-width: 0; display: flex; flex-direction: column; align-items: center; gap: 3px;
      padding: 6px 2px; border-radius: 8px; border: 1px solid transparent; box-sizing: border-box; cursor: pointer;
      transition: border-color .15s, background .15s, box-shadow .15s; font-variant-numeric: tabular-nums; }
    .pb:hover { background: rgba(255,255,255,.045); }
    .pb:focus-visible { outline: 2px solid rgba(255,255,255,.5); outline-offset: 1px; }
    .pb.sel { border-color: rgba(255,255,255,.55); background: rgba(255,255,255,.06); box-shadow: 0 0 12px rgba(255,255,255,.12); }
    .pb .pn { max-width: 100%; height: 14px; line-height: 14px; text-align: center; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 10.5px; font-weight: 700; color: #e7e7ea; }
    .pb.you .pn { color: #fff; }
    .bhex { position: relative; width: 26px; height: 29px; flex: none; filter: drop-shadow(0 0 5px color-mix(in srgb, var(--lc) 45%, transparent)); }
    .bhex svg { display: block; width: 100%; height: 100%; }
    .bhex path { fill: color-mix(in srgb, var(--lc) 18%, #111319); stroke: var(--lc); stroke-width: 3.5; }
    .pb.sel .bhex { filter: drop-shadow(0 0 6px rgba(255,255,255,.55)); }
    .pb .bv { font-size: 10.5px; font-weight: 700; color: var(--lc); white-space: nowrap; }
    .pb .hb { max-width: 100%; box-sizing: border-box; padding: 1px 5px; border-radius: 5px; font-size: 9.5px; font-weight: 800; white-space: nowrap;
      overflow: hidden; background: rgba(255,255,255,.05); border: 1px solid rgba(255,255,255,.1); }
    .pb .hb i { font-style: normal; font-size: 8px; color: #7a7b86; letter-spacing: .06em; margin-right: 3px; }
    .pb { container-type: inline-size; }
    @container (max-width: 50px) { .pb .hb i { display: none; } }
    .duo { position: relative; display: flex; flex: 0 1 var(--dw, calc(var(--n) * 60px)); min-width: 0; border-radius: 9px;
      box-shadow: 0 0 0 1.5px var(--pc), 0 0 10px color-mix(in srgb, var(--pc) 25%, transparent); }
    .duo > .pb { flex: 1 1 var(--bw, 60px); }
    .duo-l { position: absolute; top: -8px; left: 50%; transform: translateX(-50%); z-index: 1; padding: 0 5px; border-radius: 6px;
      background: #14161c; border: 1px solid var(--pc); color: var(--pc); font-size: 7.5px; font-weight: 800; line-height: 11px;
      letter-spacing: .08em; text-transform: uppercase; white-space: nowrap; }
    .ctr { display: flex; flex-direction: column; gap: 7px; min-width: 0; }
    .tg { align-self: center; display: inline-flex; padding: 2px; border-radius: 7px; background: #111319; border: 1px solid rgba(255,255,255,.1); }
    .tg button { all: unset; padding: 3px 10px; border-radius: 5px; font-size: 9px; font-weight: 800; letter-spacing: .1em; color: #6b6c77; cursor: pointer; }
    .tg button:hover { color: #a1a1aa; }
    .tg button:focus-visible { outline: 2px solid rgba(255,255,255,.5); }
    .tg button.on { color: #fbbf24; background: rgba(251,191,36,.12); box-shadow: inset 0 0 0 1px rgba(251,191,36,.35); }
    .chs { display: flex; align-items: baseline; justify-content: center; gap: 10px; font-weight: 800; }
    .chs .pct { margin: 0; font-size: 27px; line-height: 1; text-shadow: none; }
    .chs .pct.g { color: #4ade80; text-shadow: 0 0 16px rgba(74,222,128,.25); }
    .chs .pct.r { color: #f87171; text-shadow: 0 0 16px rgba(248,113,113,.25); }
    .chs .x { font-size: 9.5px; color: #6b6c77; letter-spacing: .12em; text-transform: uppercase; }
    .tug { position: relative; height: 6px; border-radius: 4px; overflow: hidden; background: #f87171; }
    .tug.r { background: #4ade80; }
    .tug i { position: absolute; left: 0; top: 0; bottom: 0; background: #4ade80; animation: grow .6s cubic-bezier(.2,.8,.2,1) both; }
    .tug.r i { background: #f87171; }
    .tug b { position: absolute; left: 50%; top: 0; bottom: 0; width: 2px; margin-left: -1px; background: #0f1116; }
    .sub.sub2 { margin: 0; text-align: center; font-size: 10px; }
    .wcard .tiles { gap: 7px; }
    .wcard .tile { padding: 6px 9px 7px; }
    .wcard .tile .lbl { font-size: 8.5px; }
    .wcard .big { font-size: 18px; margin-top: 1px; }
    .wcard .big .to { font-size: 12px; margin: 0 3px; }
    .wcard .meter { margin: 6px 0 3px; }
    .wcard .ends { font-size: 9px; }
    .wcard .proj { margin-top: 4px; font-size: 9.5px; }
    .wcard .foot { margin-top: -2px; font-size: 9.5px; text-align: center; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    /* Narrower match room (chat open): teams side by side on top, the middle below them. */
    @container (max-width: 940px) {
      .wcard { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
      .wcard .ctr { grid-column: 1 / -1; grid-row: 2; width: 100%; max-width: 440px; justify-self: center; }
    }
    @container (max-width: 600px) {
      .wcard { grid-template-columns: minmax(0, 1fr); }
      .side.right .tn, .side.right .row2 { justify-content: flex-start; } .side.right .meta { text-align: left; }
      .wcard .ctr { grid-row: auto; }
    }
    @media (prefers-reduced-motion: reduce) { .wcard, .tug i { animation: none; } }
    :host([data-calm]) .wcard, :host([data-calm]) .tug i { animation: none; }
    ${HL_CSS}`;


  const h = (tag, cls, txt) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (txt !== undefined) e.textContent = txt;
    return e;
  };

  // Skeleton (v6.2.1): grey placeholder bars where a profile card will be while its stats load, so the
  // page doesn't jump when it arrives. It carries the card's own box attribute, so the card's decorator
  // keeps it in place and swaps it for the real card (or removes it) once the data is in. `widths` are
  // the bars' widths in %, the first one drawn as the card's small title.
  const SKEL_CSS = `
    :host { display: block; margin-top: 8px; font-family: inherit; }
    .sk { padding: 11px 13px 12px; border-radius: 10px; border: 1px solid rgba(255,255,255,.06);
      background: linear-gradient(180deg, rgba(22,24,31,.85), rgba(15,17,22,.85)); display: flex; flex-direction: column; gap: 8px; }
    .sk i { display: block; height: 10px; border-radius: 4px;
      background: linear-gradient(90deg, rgba(255,255,255,.05) 30%, rgba(255,255,255,.11) 50%, rgba(255,255,255,.05) 70%) 0 0 / 220% 100%;
      animation: skel 1.4s linear infinite; }
    .sk i.t { height: 8px; margin-bottom: 2px; opacity: .8; }
    @keyframes skel { from { background-position: 110% 0; } to { background-position: -110% 0; } }
    @media (prefers-reduced-motion: reduce) { .sk i { animation: none; } }
  `;
  function skeleton(attr, widths) {
    const host = document.createElement("div");
    host.setAttribute(attr, "");
    host.dataset.keeSkel = "";
    const root = host.attachShadow({ mode: "open" });
    const box = h("div", "sk");
    box.setAttribute("aria-busy", "true");
    widths.forEach((w, i) => { const b = h("i", i ? "" : "t"); b.style.width = `${w}%`; box.append(b); });
    root.append(h("style", "", SKEL_CSS), box);
    return host;
  }

  // Marker position of `at` inside [lo, hi], as a percentage.
  const pos = (at, lo, hi) => (hi === lo ? 50 : Math.max(0, Math.min(100, ((at - lo) / (hi - lo)) * 100)));

  // Your Elo as last read from Karasu's sidebar, or null if it hasn't been seen yet.
  const myElo = () => {
    const v = settings.myElo;
    return v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Math.round(Number(v));
  };

  const HEX = "M21 2 39 12.5v21L21 44 3 33.5v-21Z";

  // Where a win or loss would leave you: "→ 1,646 · Level 5", or "▼ Level 4" if it changes level.
  function proj(elo, change) {
    const after = Math.max(0, elo + change);
    const was = M.level(elo), now = M.level(after);
    const p = h("div", "proj", `→ ${after.toLocaleString()} · `);
    const lb = h("b", "", now.label === was.label ? now.label : `${change > 0 ? "▲" : "▼"} ${now.label}`);
    lb.style.color = now.color;
    p.append(lb);
    return p;
  }

  // A win or loss tile. With your usual rating range known, the big number is the range of
  // Elo from your usual bad game to your usual good game, the meter highlights that band and
  // a small dot marks your average. Without it, one number and a dot at your average.
  // streak (win tile only, v5.0.6): { x, hi } — the streak multiplier and the top of the usual range
  // WITHOUT it. The range in the big number stays the plain one; the extra the streak adds on a strong
  // game is a gold piece of the bar past it, and the right end turns gold.
  function tile(kind, label, sign, at, worst, best, usual, flame, streak, cut) {
    const t = h("div", `tile ${kind}${cut ? " cut" : ""}`);
    // Loss-streak penalty (v7.6.3): the bar keeps its uncut length, and the Elo the penalty takes away is
    // the red striped part at its end (the reverse of the gold streak part).
    const top = best;
    if (cut) best = cut.best;
    const big = h("div", "big");
    const m = h("div", "meter");
    if (usual) {
      // Same order as the bar: your weak game (left end side) first, your strong game second.
      const a = usual.lo, b = streak ? Math.min(usual.hi, streak.hi) : usual.hi;
      if (a === b) big.textContent = `${sign}${a}`;
      else if (streak && usual.hi > b) big.append(`${sign}${a}`, h("span", "to", "to"), h("span", "sbn kee-hl kee-hl-gold", `${sign}${usual.hi}`));
      else big.append(`${sign}${a}`, h("span", "to", "to"), `${sign}${b}`);
      m.classList.add("rng");
      const band = h("i");
      const p1 = pos(usual.lo, worst, best), p2 = pos(b, worst, best);
      band.style.left = `${Math.min(p1, p2)}%`;
      band.style.width = `${Math.max(Math.abs(p2 - p1), 2)}%`;
      m.append(band);
      if (streak && usual.hi > b) {
        band.classList.add("to-sb"); // square right end so the gold carries straight on from it
        const g = h("i", "sb");
        const p3 = pos(usual.hi, worst, best);
        g.style.left = `${p2}%`;
        g.style.width = `${Math.max(p3 - p2, 2)}%`;
        g.title = `Streak ×${streak.x}: a win above the team's average can reach ${sign}${usual.hi}`;
        m.append(g);
      }
    } else {
      // No usual range: one plain number; the streak's extra is gold from the plain top of the bar to its end.
      big.textContent = `${sign}${streak ? streak.at : at}`;
      if (streak && best > streak.hi) {
        const g = h("i", "sb fade");
        const p2 = pos(streak.hi, worst, best);
        g.style.left = `${p2}%`;
        g.style.width = `${Math.max(100 - p2, 2)}%`;
        g.title = `Streak ×${streak.x}: a win above the team's average can reach ${sign}${best}`;
        m.append(g); // the meter keeps its normal green fade underneath (v5.0.7)
      }
    }
    if (cut) {
      const from = usual ? usual.hi : top, to = usual ? cut.hi : best;
      if (to > from) {
        const g = h("i", "lost");
        const p1 = pos(from, worst, best), p2 = pos(to, worst, best);
        g.style.left = `${p1}%`;
        g.style.width = `${Math.max(p2 - p1, 2)}%`;
        g.title = `Loss streak ×${cut.x}: ${sign}${to} becomes ${sign}${from}`;
        if (usual) m.querySelector("i").classList.add("to-sb"); // square end, so the stripes carry straight on
        m.append(g);
      }
      big.title = cut.title;
    }
    // Equal tiles (v5.0.4): the label text shortens with "…" so the 🔥 and Streak pill never widen one tile.
    const lbl = h("div", "lbl");
    lbl.append(h("span", "lt", label));
    if (flame) {
      const f = h("span", "fire", "🔥");
      f.title = `Flame game (HLTV ${M.FLAME_RATING}+): Karasu's bonus tops out around here (1.5x)`;
      lbl.append(f);
    }
    t.append(lbl, big);
    const dot = h("b");
    dot.style.left = `${pos(streak && !usual ? streak.at : at, worst, best)}%`;
    dot.title = `At your average: ${sign}${at}`;
    m.append(dot);
    const ends = h("div", "ends");
    if (streak) {
      const sx = h("span", "sbx", `streak ×${streak.x}`);
      sx.title = streak.title;
      const e = h("span", "sbe", `${sign}${best}`);
      e.title = streak.title;
      ends.append(h("span", "", `${sign}${worst}`), sx, e);
    } else if (cut) {
      const cx = h("span", "sbl", `loss streak ×${cut.x}`), e = h("span", "was", `${sign}${best}`);
      cx.title = cut.title;
      e.title = `Without the loss streak a great game would give ${sign}${best}; now ${sign}${top}`;
      ends.append(h("span", "", `${sign}${worst}`), cx, e);
    } else ends.append(h("span", "", `${sign}${worst}`), h("span", "", `${sign}${best}`));
    t.append(m, ends);
    return t;
  }

  // Small level hexagon, like the big one in your strip. The digit is SVG text placed by its measured
  // ink box (hexSvg), not HTML text centred by grid: Oxanium's digits sit high and HTML text snaps to
  // whole pixels on its own, so at this size the number looked off-centre.
  function miniHex(lv) {
    const hex = h("span", "mhex");
    hex.append(hexSvg(lv, 22));
    return hex;
  }

  // Premade group: the party's chips are joined into one block in the party's colour, with a
  // "🔗 Duo" / "Trio" / "4-stack" / "Full stack" badge on top.
  const LINK = ["M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71", "M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"];
  const partyName = (n) => (n === 2 ? "Duo" : n === 3 ? "Trio" : n === 4 ? "4-stack" : n === 5 ? "Full stack" : `Party of ${n}`);
  function partyBadge(party) {
    const ns = "http://www.w3.org/2000/svg";
    const t = h("span", "grp-l");
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    for (const d of LINK) {
      const path = document.createElementNS(ns, "path");
      path.setAttribute("d", d);
      svg.append(path);
    }
    t.append(svg, partyName(party.names.length));
    return t;
  }
  const partyText = (party, name) => `${partyName(party.names.length).toLowerCase()} premade with ${party.names.filter((x) => x !== name).join(", ")}`;

  // One chip per player: level, name, how much win chance they add vs a team-average player
  // (using HLTV form), their Elo and last-30 HLTV, and their country flag bottom right.
  // Clicking a chip shows that player's win/lose Elo in the tiles above; clicking it again
  // (or your own chip) goes back to you, or to the team's first player when you aren't in the match.
  function playerChips(form, selected, onPick, meIn = true) {
    const wrap = h("div", "chips");
    const me = myName();
    const groups = new Map(); // party -> its joined group of chips
    for (const p of form.players) {
      const lv = M.level(p.pre);
      const isMe = !!me && p.name === me;
      const chip = h("div", "chip");
      if (isMe) chip.classList.add("you");
      const isSel = selected ? p.name === selected : isMe;
      if (isSel) chip.classList.add("sel");
      chip.tabIndex = 0;
      chip.setAttribute("role", "button");
      chip.setAttribute("aria-pressed", String(isSel));
      const pick = () => onPick(isMe || p.name === selected ? null : p.name);
      chip.addEventListener("click", pick);
      chip.addEventListener("keydown", (ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); pick(); } });
      chip.style.setProperty("--lc", lv.color);
      midProfile(chip, lineupInfo(p.name)?.steam);
      const n = h("div", "cn");
      n.append(miniHex(lv), h("span", "nm", p.name));
      const party = partyOf(p.name);
      const e = h("div", "ce", `${Math.round(p.pre).toLocaleString()}`);
      e.append(h("span", "ek", " Elo"));
      // HLTV row, with the country flag at its right end.
      const hr = h("div", "hr");
      const ht = h("span", "ht");
      if (Number.isFinite(p.rating)) {
        ht.append(h("span", "hk", "HLTV "), h("b", `hl ${hltvTone(p.rating)}`, p.rating.toFixed(2)));
      } else ht.append(h("span", "hk", "HLTV "), "–");
      hr.append(ht);
      const cc = lineupInfo(p.name)?.country;
      if (cc) {
        const f = h("span", "flag", flagEmoji(cc));
        f.title = countryName(cc);
        hr.append(f);
      }
      e.append(hr);
      const mb = h("div", "mb");
      const bar = h("i");
      const frac = Math.min(1, Math.abs(p.vsAvg) / 200) * 50;
      bar.style.cssText = p.vsAvg >= 0 ? `left:50%;width:${frac}%;background:#4ade80` : `right:50%;width:${frac}%;background:#f87171`;
      mb.append(bar);
      chip.title = (p.map
        ? `${p.name}: HLTV ${p.rating.toFixed(2)} on ${p.map} (${p.mapGames} game${p.mapGames === 1 ? "" : "s"} there, blended with their usual ${Number.isFinite(p.usual) ? p.usual.toFixed(2) : "1.00"})`
        : `${p.name}: ${Number.isFinite(p.rating) ? `HLTV ${p.rating.toFixed(2)}` : "no HLTV rating"}`)
        + `${Number.isFinite(p.games) ? ` over ${p.games} game${p.games === 1 ? "" : "s"}` : ""}`
        + `${Number.isFinite(p.games) && p.games < M.FORM_FULL_GAMES ? ` (counted as ${M.formRating(p.rating, p.games).toFixed(2)}: few games)` : ""}`
        + ` · form Elo ${Math.round(p.eff).toLocaleString()} · bar = form vs team average`
        + (party ? ` · ${partyText(party, p.name)}` : "")
        + (isMe ? "" : isSel ? (meIn ? " · click to show yours again" : "") : " · click to see their win/lose Elo")
        + (lineupInfo(p.name)?.steam ? " · middle-click opens their profile" : "");
      chip.append(n, e, mb);
      // Party members go next to each other inside one joined group (where the first of them is).
      if (party) {
        let g = groups.get(party);
        if (!g) {
          g = h("div", "grp");
          g.style.setProperty("--pc", party.color);
          g.title = `${partyName(party.names.length)}: ${party.names.join(", ")} queued together`;
          g.append(partyBadge(party));
          groups.set(party, g);
          wrap.append(g);
          wrap.classList.add("has-grp");
        }
        g.append(chip);
        g.style.setProperty("--n", String(g.querySelectorAll(".chip").length));
      } else {
        if (isSolo(p.name)) {
          const sb = h("span", "solo-l", "Solo");
          sb.title = `${p.name} queued alone`;
          chip.append(sb);
          wrap.classList.add("has-grp");
        }
        wrap.append(chip);
      }
    }
    // A "party" whose other members aren't on this card (shouldn't happen) is just a normal chip.
    for (const g of groups.values()) if (g.querySelectorAll(".chip").length < 2) { g.replaceWith(...g.querySelectorAll(".chip")); }
    if (!wrap.querySelector(".grp, .solo-l")) wrap.classList.remove("has-grp");
    return wrap;
  }

  // The win/lose tiles and the line explaining them, for you (who = null) or for a player picked
  // from the chips. A picked player is worked out at their last-30 HLTV average (1.00 if Karasu
  // shows none), with their own usual range once it has loaded from Karasu's API.
  function rangeParts(ownAvg, enemyAvg, finished, who, meIn = true) {
    const other = who && Number.isFinite(who.rating) ? who.rating : 1;
    const r = who ? r2(other) : (myMapRating ?? settings.rating);
    // Pre-match Elo of whoever the tiles are for, so the loss never goes below 0 Elo. On a finished
    // match your sidebar Elo already includes the result, so it is only used before the end.
    const elo = who ? (Number.isFinite(who.pre) ? Math.round(who.pre) : null) : myElo();
    const capElo = who ? elo : finished ? undefined : elo ?? undefined;
    // Hot streak (v4.2.7): yours from your Steam ID, a picked player's from their lineup entry.
    // v4.2.9: read from the games just before THIS match, so an old match shows the streak they had then.
    const { hot, cold, sure } = streakOf(who ? who.name : null, finished);
    const est = (a, b, x) => M.estimate(a, b, x, capElo ?? undefined, hot, cold);
    const now = est(ownAvg, enemyAvg, r);
    const range = who ? null : usualRange();
    // Bar ends: a 0.6 and a 1.69 game, widened to take in the range and average, so the
    // range in the big number never sits outside the bar.
    const lowR = Math.min(RANGE.bad, r, ...(range ? [range[0]] : []));
    const highR = Math.max(RANGE.great, r, ...(range ? [range[1]] : []));
    const bad = est(ownAvg, enemyAvg, lowR);
    const great = est(ownAvg, enemyAvg, highR);
    const lo = range && est(ownAvg, enemyAvg, range[0]);
    const hi = range && est(ownAvg, enemyAvg, range[1]);

    const tiles = h("div", "tiles");
    // Win: a bad game gains least, a great game most. Loss: a great game loses least.
    // 🔥 when the average, or the top of your usual range, reaches the flame threshold.
    // Not on a finished match (v5.0.6, Miroslav): the game is over, a "could be a flame game" hint is noise.
    const flame = !finished && (range ? range[1] : r) >= M.FLAME_RATING;
    const nm = who ? shortName(who.name) : "you"; // capped like the badges (v5.0.5): a long name no longer widens the tiles
    // Hot streak (v5.0.6): no pill in the label any more; the win bar shows it in gold past the usual range.
    let streak = null;
    if (hot >= 2) {
      const x = M.streakBonus(hot, 9).toFixed(2).replace(/0$/, "");
      const plain = (rr) => M.estimate(ownAvg, enemyAvg, rr, capElo ?? undefined, 0).win;
      streak = { x, hi: plain(range ? range[1] : highR), at: plain(r),
        title: sure ? `You won your last ${hot} games, probably above the team's average (kills and deaths). Karasu multiplies a win by ×${x} (after the 40 cap) when this game is above the team's average too, about HLTV 1.15+.`
          : `${who ? `${who.name} is` : "You are"} on a win streak. If those wins were above the team's average, Karasu multiplies the next win by ×${x} (after the 40 cap) when this game is above it too, about HLTV 1.15+.` };
    }
    // Loss streak (v7.6.3): the same tile the other way round, a pale number and the lost Elo striped red.
    let cut = null;
    if (cold >= 3) {
      const x = M.lossPenalty(cold);
      const plain = (rr) => M.estimate(ownAvg, enemyAvg, rr, capElo ?? undefined, 0).win;
      cut = { x, hi: plain(range ? range[1] : highR), best: plain(highR),
        title: `You lost your last ${cold >= 6 ? "6 or more" : cold} games, probably playing below the team's average (kills and deaths). Karasu then cuts the next win to ×${x}, however well this game goes. The Elo shown already counts it.` };
    }
    const tw = tile("w", `If ${nm} win${who ? "s" : ""}`, "+", now.win, bad.win, great.win, range && { lo: lo.win, hi: hi.win }, flame, streak, cut);
    const tl = tile("l", `If ${nm} lose${who ? "s" : ""}`, "−", now.loss, bad.loss, great.loss, range && { lo: lo.loss, hi: hi.loss });
    if (who) [tw, tl].forEach((t) => t.querySelector("b").title = `At ${who.name}'s ${r.toFixed(2)} average`);
    if (elo !== null && !finished) { tw.append(proj(elo, now.win)); tl.append(proj(elo, -now.loss)); }
    tiles.append(tw, tl);

    const foot = h("div", "foot");
    const ends = ` · ends = ${lowR.toFixed(2)} to ${highR.toFixed(2)} game`;
    if (who) {
      foot.append(h("b", "", shortName(who.name)), range ? "'s usual HLTV " : " at ");
      if (range) foot.append(h("b", "", `${range[0].toFixed(2)}–${range[1].toFixed(2)}`), " · dot = their ", h("b", hltvTone(r), r.toFixed(2)), " average");
      else if (who.map) foot.append(`their ${who.map} HLTV `, h("b", hltvTone(r), r.toFixed(2)), ` (${who.mapGames} game${who.mapGames === 1 ? "" : "s"} there, blended with their usual form)`);
      else if (Number.isFinite(who.rating)) foot.append("their last-30 HLTV ", h("b", hltvTone(r), r.toFixed(2)),
        Number.isFinite(who.games) ? ` (${who.games} game${who.games === 1 ? "" : "s"})` : "");
      else foot.append("HLTV ", h("b", "", "1.00"), " (no rating shown)");
      foot.append(meIn ? `${ends} · click again for yours` : `${ends} · not your match, so showing the first player`);
    } else if (range) foot.append("Your usual HLTV ", h("b", "", `${range[0].toFixed(2)}–${range[1].toFixed(2)}`),
      " · dot = your ", h("b", hltvTone(r), r.toFixed(2)), ` average${ends}`);
    else foot.append("At your ", h("b", hltvTone(r), r.toFixed(2)), ` HLTV rating${ends}`);
    return { tiles, foot };
  }

  // Which chip is picked in each team card, kept across redraws until you leave the match page.
  const picked = { path: "", names: [null, null] };
  const pickedFor = (i) => (picked.path === location.pathname ? picked.names[i] : null);
  function setPicked(i, name) {
    if (picked.path !== location.pathname) picked.names = [null, null];
    picked.path = location.pathname;
    picked.names[i] = name;
  }

  // v4.8.0: your live match, for the session bar on every Karasu page / tab: the same Elo numbers as
  // your own "If you win / lose" tiles (your HLTV average, usual range, Elo floor, win-streak bonus and loss-streak penalty),
  // the map once picked, and the win chance. Written only when it changes; cleared when the match
  // room sees it finished.
  let liveKey = "";
  function saveLiveMatch(ownAvg, enemyAvg, chance) {
    const id = pageMatchId();
    if (!id) return;
    const r = myMapRating ?? settings.rating;
    const { hot, cold } = streakOf(null, false);
    const elo = myElo();
    const est = (x) => M.estimate(ownAvg, enemyAvg, x, elo ?? undefined, hot, cold);
    const now = est(r), range = usualRange();
    const lo = range && est(range[0]), hi = range && est(range[1]);
    const map = mapData.get(id)?.state.map?.label || null;
    const m = { id, map, win: now.win, loss: now.loss, chance, hot, cold, rating: r,
      winLo: lo ? lo.win : null, winHi: hi ? hi.win : null, lossLo: hi ? hi.loss : null, lossHi: lo ? lo.loss : null };
    const k = JSON.stringify(m);
    if (k === liveKey) return;
    liveKey = k;
    save("local", { liveMatch: { ...m, at: swLiveM?.id === id ? swLiveM.at : Date.now() } });
  }

  // The line under the win chance: "Elo only 34% · HLTV form +5%" (and the map's own share), or
  // "Elo only" for a one-sided match. null without HLTV form.
  function chanceSub(ownAvg, enemyAvg, form, pct, eloPct) {
    if (form?.eloOnly) {
      const sub = h("div", "sub", "Elo only");
      sub.title = `One-sided match: ${Math.min(eloPct, 100 - eloPct)}% for the weaker side on Elo, so HLTV form isn't counted.`;
      return sub;
    } else if (form) {
      const sign = (x) => h("b", x >= 0 ? "up-t" : "dn-t", `${x >= 0 ? "+" : "−"}${Math.abs(x)}%`);
      // Map picked (v4.2.5): split the shift into usual HLTV form and the map's own part, so the
      // map number is the one capped at ±5% (MAP_CAP). Before, "<Map> form" showed both together.
      const usualPct = form.map && form.usual ? Math.round(M.shownChance(ownAvg, enemyAvg, form.usual.own, form.usual.enemy) * 100) : null;
      const d = (usualPct ?? pct) - eloPct;
      const sub = h("div", "sub", `Elo only ${eloPct}% · ${form.map && usualPct === null ? `${form.map} form` : "HLTV form"} `);
      sub.append(sign(d));
      if (usualPct !== null) {
        const md = pct - usualPct;
        sub.append(` · ${form.map} `, sign(md));
        sub.title = `${eloPct}% on Elo alone. Each player's usual last-30 HLTV form moves it ${d >= 0 ? "up" : "down"} ${Math.abs(d)}% (at most ${FORM_CAP * 100}%), and how they play on ${form.map} moves it ${md >= 0 ? "up" : "down"} ${Math.abs(md)}% more (the map counts for at most ${MAP_CAP * 100}% either way).`;
      } else if (form.map) {
        sub.title = `${eloPct}% on Elo alone. Counting how each player has been playing on ${form.map} moves it ${d >= 0 ? "up" : "down"} ${Math.abs(d)}%.`;
      } else sub.title = `${eloPct}% on Elo alone. Counting how each player has been playing lately moves it ${d >= 0 ? "up" : "down"} ${Math.abs(d)}% (form counts for at most ${FORM_CAP * 100}% either way).`;
      return sub;
    }
    return null;
  }

  function buildCard(team, ownAvg, enemyAvg, finished, approx, form, idx, meIn = true) {
    const card = h("div", "card");
    // The big win chance uses HLTV form when Karasu shows ratings; the win/lose tiles stay on plain
    // Elo, because Karasu works out the Elo change from plain Elo averages.
    // Both shown chances count the Elo gap at 0.85 (M.shownChance, v2.7.4), so the +/- is form only.
    const eloPct = Math.round(M.shownChance(ownAvg, enemyAvg) * 100);
    const pct = form ? Math.round(M.shownChance(ownAvg, enemyAvg, form.own, form.enemy) * 100) : eloPct;
    if (pct < 50) card.classList.add("bad");

    const left = h("div");
    left.append(h("div", "lbl", "Win chance"), h("div", "pct", `${pct}%`));
    const sub = chanceSub(ownAvg, enemyAvg, form, pct, eloPct);
    if (sub) left.append(sub);
    const avg = h("div", "avg");
    const diff = Math.round(ownAvg - enemyAvg);
    const lv = M.level(ownAvg);
    const num = h("b", "", String(Math.round(ownAvg)));
    num.style.color = lv.color;
    const pill = h("span", "lvl", lv.label);
    pill.style.setProperty("--lc", lv.color);
    if (lv.next) pill.title = `${lv.next.toGo} Elo to ${lv.next.label}`;
    else pill.classList.add("ult");
    if (lv.label === "Level 10") pill.classList.add("l10");
    const tagRow = h("div");
    tagRow.append(pill);
    avg.append(h("div", "lbl", "Team avg"), num, tagRow,
               h("small", "", `${diff >= 0 ? "+" : ""}${diff} vs enemy`));
    if (form && !form.eloOnly) {
      // The team's real form average, before the caps shift it for the win chance.
      const fo = form.raw || form;
      const fd = Math.round(fo.own - fo.enemy);
      avg.append(h("small", "fsub", `form avg ${Math.round(fo.own)} · ${fd >= 0 ? "+" : ""}${fd} vs enemy`));
    }
    const head = h("div", "head");
    head.append(left, avg);

    const split = h("div", "split");
    const fill = h("i");
    fill.style.width = `${pct}%`;
    split.append(fill);

    // A picked player the page no longer shows falls back to you. When you aren't in this match,
    // the tiles default to the team's first player (usually the captain) instead of your rating.
    const first = !meIn && form?.players.length ? form.players[0].name : null;
    const find = (name) => (name && form?.players.find((p) => p.name === name)) || null;
    const whoFor = (name) => find(name) || find(first);
    let who = whoFor(pickedFor(idx));
    let { tiles, foot } = rangeParts(ownAvg, enemyAvg, finished, who, meIn);
    card.append(h("div", "team", team.name), head, split, tiles);
    if (!finished && meIn && form?.players.some((p) => p.name === myName())) saveLiveMatch(ownAvg, enemyAvg, pct);
    if (form && form.players.length) {
      // Picking a chip swaps only the tiles, chips and footer line, so nothing else re-animates.
      let chips;
      const pick = (name) => {
        setPicked(idx, name);
        who = whoFor(name);
        const next = rangeParts(ownAvg, enemyAvg, finished, who, meIn);
        tiles.replaceWith(next.tiles); foot.replaceWith(next.foot);
        ({ tiles, foot } = next);
        tweenNumbers(tiles);
        const c = playerChips(form, who && who.name, pick, meIn);
        chips.replaceWith(c); chips = c;
        chips.querySelector(".chip.sel")?.focus({ preventScroll: true });
      };
      chips = playerChips(form, who && who.name, pick, meIn);
      card.append(chips);
      const legend = h("div", "foot legend", `${form.map ? `HLTV = on ${form.map}, blended with last-30 form · ` : ""}Bar = form Elo vs team average · click a player to see their win/lose Elo`);
      card.append(legend);
    }
    card.append(foot);
    if (approx) card.append(h("div", "note", "Match finished: approximate, using players' current Elo."));
    else if (finished) card.append(h("div", "note", "Match finished: using each player's Elo from before the match."));
    return card;
  }

  // v4.9.2 compact panel (Miroslav's pick "2A"): one card with each team's players as badges on
  // its side (name, level hex, Elo or form Elo, "HLTV x.xx" box; premades framed together), and in
  // the middle the ELO | FORM toggle, both win chances with a tug bar, and the win/lose tiles.
  // Clicking a badge switches the tiles to that player; clicking it again goes back to you.
  // The toggle (sync key panelMode) changes only what the badges and team averages show.
  // "Legacy UI" (sync featLegacy) brings back the two team cards (buildCard).
  const wpick = { path: "", team: -1, name: null };
  function buildWide(teams, avg, finished, approx, forms, meIn) {
    const me = myName();
    const hasForm = !!forms?.some((f) => f && f.players.length);
    const mode = hasForm && settings.panelMode === "form" ? "form" : "elo";
    // Each side's players: HLTV form players when Karasu shows ratings, else plain Elo.
    const plist = teams.map((t, i) => (forms?.[i]?.players.length ? forms[i].players
      : t.players.map((p) => ({ ...p, pre: p.elo, eff: p.elo }))));
    const myTeam = plist.findIndex((ps) => !!me && ps.some((p) => p.name === me));
    // Who the tiles are for when nothing is picked: you, or the first team's first player.
    const def = meIn ? { team: myTeam < 0 ? 0 : myTeam, name: null } : { team: 0, name: plist[0][0]?.name || null };
    if (wpick.path !== location.pathname) Object.assign(wpick, { path: location.pathname, team: -1, name: null });
    const cur = () => {
      const ok = wpick.team >= 0 && plist[wpick.team]?.some((p) => p.name === wpick.name);
      return ok ? { team: wpick.team, name: wpick.name } : def;
    };
    const card = h("div", "wcard");
    const eloPct = Math.round(M.shownChance(avg[0], avg[1]) * 100);
    const pct0 = forms?.[0] ? Math.round(M.shownChance(avg[0], avg[1], forms[0].own, forms[0].enemy) * 100) : eloPct;
    const pcts = [pct0, 100 - pct0];

    const badges = [];
    const side = (i) => {
      const s = h("div", `side${i ? " right" : ""}`);
      const f = forms?.[i];
      const fo = f && (f.raw || f);
      const v = mode === "form" ? fo.own : avg[i];
      const d = Math.round(mode === "form" ? fo.own - fo.enemy : avg[i] - avg[1 - i]);
      const lv = M.level(v);
      const pill = h("span", "lvl", i ? `${lv.label} · ${Math.round(v).toLocaleString()}` : `${Math.round(v).toLocaleString()} · ${lv.label}`);
      pill.style.setProperty("--lc", lv.color);
      if (lv.next) pill.title = `${lv.next.toGo} Elo to ${lv.next.label}`; else pill.classList.add("ult");
      if (lv.label === "Level 10") pill.classList.add("l10");
      const nm = h("div", "tn");
      const tname = h("span", "tnm", teams[i].name);
      if (i) nm.append(pill, tname); else nm.append(tname, pill);
      const what = mode === "form" ? "form avg" : "avg Elo";
      const vs = `${d >= 0 ? "+" : "−"}${Math.abs(d)} vs enemy`;
      const meta = h("div", "meta", i ? `${vs} · ${what}` : `${what} · ${vs}`);
      if (mode === "form") meta.title = "Form Elo = Elo shifted by last-30 HLTV form: the level each player has been playing like";
      const row = h("div", "row2");
      const groups = new Map();
      for (const p of plist[i]) {
        const b = badge(p, i, mode);
        badges.push(b);
        const party = partyOf(p.name);
        if (party) {
          let g = groups.get(party);
          if (!g) {
            g = h("div", "duo");
            g.style.setProperty("--pc", party.color);
            g.title = `${partyName(party.names.length)}: ${party.names.join(", ")} queued together`;
            g.append(h("span", "duo-l", partyName(party.names.length)));
            groups.set(party, g);
            row.append(g);
          }
          g.append(b);
          g.style.setProperty("--n", String(g.querySelectorAll(".pb").length));
        } else row.append(b);
      }
      for (const g of groups.values()) if (g.querySelectorAll(".pb").length < 2) g.replaceWith(...g.querySelectorAll(".pb"));
      if (row.querySelector(".duo")) row.classList.add("has-grp");
      s.append(nm, meta, row);
      return s;
    };
    const badge = (p, i, mode) => {
      const v = mode === "form" ? p.eff : p.pre;
      const lv = M.level(v);
      const b = h("div", "pb");
      b.dataset.team = String(i);
      b.dataset.name = p.name;
      if (me && p.name === me) b.classList.add("you");
      b.tabIndex = 0;
      b.setAttribute("role", "button");
      b.style.setProperty("--lc", lv.color);
      const hx = h("span", "bhex");
      hx.append(hexSvg(lv, 22));
      const num = h("span", "bv", Math.round(v).toLocaleString());
      const hb = h("span", "hb");
      hb.append(h("i", "", "HLTV"), Number.isFinite(p.rating) ? h("b", hltvTone(p.rating), p.rating.toFixed(2)) : h("b", "", "–"));
      // Names capped at NAME_MAX characters (v5.0.4, Miroslav: long names spread the badges out); full name on hover.
      b.append(h("span", "pn", shortName(p.name)), hx, num, hb);
      const party = partyOf(p.name);
      const cc = lineupInfo(p.name)?.country;
      b.title = `${p.name}${cc ? ` (${countryName(cc)})` : ""}: Elo ${Math.round(p.pre).toLocaleString()}`
        + (hasForm ? ` · form Elo ${Math.round(p.eff).toLocaleString()}` : "")
        + (p.map && Number.isFinite(p.rating) ? ` · HLTV ${p.rating.toFixed(2)} on ${p.map} (${p.mapGames} game${p.mapGames === 1 ? "" : "s"} there, blended with their usual form)`
          : Number.isFinite(p.rating) ? ` · last-30 HLTV ${p.rating.toFixed(2)}${Number.isFinite(p.games) ? ` over ${p.games} game${p.games === 1 ? "" : "s"}` : ""}` : "")
        + (party ? ` · ${partyText(party, p.name)}` : "")
        + " · click to see their win/lose Elo"
        + (lineupInfo(p.name)?.steam ? " · middle-click opens their profile" : "");
      midProfile(b, lineupInfo(p.name)?.steam);
      const go = () => pick(i, p.name);
      b.addEventListener("click", go);
      b.addEventListener("keydown", (ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); go(); } });
      return b;
    };

    // Centre: toggle, win chances, tug bar, the line under it, tiles.
    const ctr = h("div", "ctr");
    if (hasForm) {
      const tg = h("div", "tg");
      tg.setAttribute("role", "group");
      for (const [m, label, tip] of [["elo", "ELO", "Badges and team averages show each player's Elo and level"],
        ["form", "FORM", "Badges and team averages show form Elo: Elo shifted by last-30 HLTV form, the level they've been playing like"]]) {
        const b = h("button", m === mode ? "on" : "", label);
        b.type = "button";
        b.title = tip;
        b.setAttribute("aria-pressed", String(m === mode));
        b.addEventListener("click", () => {
          if (m === mode) return;
          settings.panelMode = m;
          save("sync", { panelMode: m });
          refresh(true);
        });
        tg.append(b);
      }
      ctr.append(tg);
    }
    const chs = h("div", "chs");
    const tone = (x) => (x >= 50 ? "g" : "r");
    chs.append(h("span", `pct lt ${tone(pcts[0])}`, `${pcts[0]}%`), h("span", "x", "Win chance"), h("span", `pct rt ${tone(pcts[1])}`, `${pcts[1]}%`));
    chs.title = `${teams[0].name} ${pcts[0]}% · ${teams[1].name} ${pcts[1]}%`;
    const tug = h("div", `tug ${tone(pcts[0])}`);
    const fill = h("i");
    fill.style.width = `${pcts[0]}%`;
    tug.append(fill, h("b"));
    ctr.append(chs, tug);
    const sub = chanceSub(avg[0], avg[1], forms?.[0], pcts[0], eloPct);
    if (sub) { sub.classList.add("sub2"); ctr.append(sub); }

    let tiles, foot;
    const whoOf = (c) => (c.name ? plist[c.team].find((p) => p.name === c.name) || null : null);
    const parts = (c) => rangeParts(avg[c.team], avg[1 - c.team], finished, whoOf(c), meIn);
    const mark = () => {
      const c = cur();
      const sel = c.name ?? me;
      for (const b of badges) {
        const on = Number(b.dataset.team) === c.team && b.dataset.name === sel;
        b.classList.toggle("sel", on);
        b.setAttribute("aria-pressed", String(on));
      }
    };
    const showTiles = () => {
      const c = cur();
      const next = parts(c);
      next.foot.title = next.foot.textContent;
      if (tiles) { tiles.replaceWith(next.tiles); foot.replaceWith(next.foot); tweenNumbers(next.tiles); }
      ({ tiles, foot } = next);
    };
    const pick = (team, name) => {
      const c = cur();
      const isDef = (team === def.team && (def.name ? name === def.name : name === me));
      const same = c.team === team && (c.name ?? me) === name;
      Object.assign(wpick, same || isDef ? { team: -1, name: null } : { team, name });
      mark();
      showTiles();
      card.querySelector(".pb.sel")?.focus({ preventScroll: true });
    };
    showTiles();
    ctr.append(tiles, foot);

    card.append(side(0), ctr, side(1));
    mark();
    if (approx) card.append(h("div", "note", "Match finished: approximate, using players' current Elo."));
    else if (finished) card.append(h("div", "note", "Match finished: using each player's Elo from before the match."));
    if (!finished && meIn && myTeam >= 0 && hasForm) saveLiveMatch(avg[myTeam], avg[1 - myTeam], pcts[myTeam]);
    const wrap = h("div", "wwrap");
    wrap.append(card);
    // v5.0.0 (Miroslav): long names shrink to fit their badge instead of being cut ("Grievous…").
    // Runs once the card is laid out and again whenever its width changes.
    try { new ResizeObserver(() => fitNames(card)).observe(card); } catch { /* old browser: ellipsis stays */ }
    return wrap;
  }

  // Widens each badge to its name (60-110px, the row shrinks them back if space runs out), then shrinks any
  // name that still doesn't fit (10.5px down to 7px); below that the ellipsis is left.
  const NAME_MAX = 10;
  const shortName = (n) => { const c = [...(n || "")]; return c.length > NAME_MAX ? c.slice(0, NAME_MAX).join("") + "…" : n; };
  function fitNames(card) {
    const pns = [...card.querySelectorAll(".pb .pn")];
    for (const pn of pns) pn.style.fontSize = "";
    for (const pn of pns) pn.parentElement.style.setProperty("--bw", `${Math.round(Math.min(110, Math.max(60, pn.scrollWidth + 8)))}px`);
    for (const d of card.querySelectorAll(".duo")) {
      const w = [...d.querySelectorAll(".pb")].reduce((a, b) => a + (parseFloat(b.style.getPropertyValue("--bw")) || 60), 0);
      d.style.setProperty("--dw", `${w}px`);
    }
    for (const pn of pns) {
      if (!pn.clientWidth) continue;
      let fs = 10.5;
      while (pn.scrollWidth > pn.clientWidth + 0.5 && fs > 7) { fs -= 0.5; pn.style.fontSize = `${fs}px`; }
    }
  }

  // One panel with both teams, placed just above Karasu's overview section.
  // Number polish: the big numbers count up when the panel first appears on a match, and when one
  // changes later (veto, map pick, match end, picking another player) it counts from the old value
  // to the new one with a short glow. Unchanged numbers don't move, so redraws stay calm.
  const numMemo = new Map(); // "path|card|slot|n" -> last shown value
  const NUM_RE = /\d+(?:,\d{3})*/;
  const calm = () => perfOn || matchMedia("(prefers-reduced-motion: reduce)").matches; // Performance mode counts as reduced motion
  function numSlot(el) {
    const card = el.closest(".card");
    const ci = card ? [...card.parentElement.children].indexOf(card) : "x";
    const tile = el.closest(".tile");
    return `${location.pathname}|${ci}|${tile ? [...tile.classList].join(".") : el.className || el.tagName}`;
  }
  function tweenNumbers(root) {
    const now0 = performance.now();
    const firstTime = ![...numMemo.keys()].some((k) => k.startsWith(`${location.pathname}|`));
    for (const el of root.querySelectorAll(".pct, .tile .big, .avg b")) {
      const slot = numSlot(el);
      const texts = [];
      const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      while (walk.nextNode()) if (NUM_RE.test(walk.currentNode.nodeValue)) texts.push(walk.currentNode);
      let changed = false;
      const jobs = [];
      texts.forEach((node, n) => {
        const raw = node.nodeValue.match(NUM_RE)[0];
        const to = Number(raw.replace(/,/g, ""));
        const key = `${slot}|${n}`;
        const old = numMemo.get(key);
        let run;
        if (old && old.v === to) {
          // Same number: if it's still counting (the panel was redrawn mid-way), carry on from there.
          if (now0 < old.t0 + old.dur) run = old;
        } else {
          if (old) changed = true;
          const from = old ? old.v : firstTime ? 0 : to;
          run = { v: to, from, t0: now0, dur: old ? 550 : 750 };
          numMemo.set(key, run);
          if (from === to) run = null;
        }
        if (run) jobs.push({ node, tpl: node.nodeValue, raw, run, comma: raw.includes(",") });
      });
      if (!jobs.length || calm()) continue;
      const fmt = (j, v) => j.tpl.replace(j.raw, j.comma ? Math.round(v).toLocaleString("en-US") : String(Math.round(v)));
      const step = (now) => {
        let more = false;
        for (const j of jobs) {
          const t = Math.min(1, Math.max(0, (now - j.run.t0) / j.run.dur)), e = 1 - Math.pow(1 - t, 3);
          j.node.nodeValue = t < 1 ? fmt(j, j.run.from + (j.run.v - j.run.from) * e) : j.tpl;
          if (t < 1) more = true;
        }
        if (more && el.isConnected) requestAnimationFrame(step);
        else for (const j of jobs) j.node.nodeValue = j.tpl;
      };
      step(now0);
      if (changed) { el.classList.remove("kee-flash"); void el.offsetWidth; el.classList.add("kee-flash"); }
    }
  }

  // prev: the panel this one replaces on the same match page. Then it is a quiet redraw (v4.4.9):
  // no fade-in and no growing bars, so new data doesn't look like a reload.
  function drawPanel(teams, avg, finished, approx, forms, prev) {
    const section = document.querySelector("section.match-overview");
    if (!section) return;
    const host = document.createElement("div");
    host.setAttribute(BOX, "");
    if (prev) host.setAttribute("data-calm", "");
    host.title = "Unofficial estimate based on real Karasu matches, usually within 1–2 Elo.";
    const root = host.attachShadow({ mode: "open" });
    root.append(h("style", "", CSS));
    // Are you one of the players? If not, each card's tiles show its first player instead of you.
    const me = myName();
    const meIn = !forms || !forms.some((f) => f && f.players.length) || (!!me && forms.some((f) => f?.players.some((p) => p.name === me)));
    let grid;
    // The Legacy UI switch is gone (v5.0.4): a stored featLegacy is ignored. The old two-card layout
    // (buildCard) is still drawn for the test fixtures that set window.__keeLegacyTest.
    if (settings.featLegacy === true && globalThis.__keeLegacyTest === true) {
      grid = h("div", "grid");
      grid.append(buildCard(teams[0], avg[0], avg[1], finished, approx, forms && forms[0], 0, meIn),
                  buildCard(teams[1], avg[1], avg[0], finished, approx, forms && forms[1], 1, meIn));
    } else grid = buildWide(teams, avg, finished, approx, forms, meIn);
    // No Level Bar above the team cards any more (v4.9.1, Miroslav: it doesn't need to be there).
    root.append(grid);
    const maps = mapStrip(teams, avg, forms, meIn);
    if (maps) root.append(maps);
    if (prev?.isConnected) prev.replaceWith(host);
    else section.insertAdjacentElement("beforebegin", host);
    panelHost = host;
    tweenNumbers(root);
  }

  // HLTV form for both teams, or null when Karasu shows no ratings at all.
  // Each player's Elo is their pre-match Elo when it is known; otherwise their shown Elo,
  // shifted so the team still averages `avg`. Team form average = avg + the mean form bonus.
  function teamForms(teams, avg) {
    if (!teams.some((t) => t.players.some((p) => Number.isFinite(p.rating)))) return null;
    const bonus = (p) => M.formElo(0, p.rating, p.games);
    const base = teams.map((t, i) => {
      const ps = t.players;
      if (!ps.length) return { own: avg[i], players: [] };
      const shift = avg[i] - ps.reduce((s, p) => s + p.elo, 0) / ps.length;
      const players = ps.map((p) => {
        const pre = p.elo + shift;
        return { ...p, pre, eff: pre + bonus(p) };
      });
      return { own: avg[i] + players.reduce((s, p) => s + bonus(p), 0) / players.length, players };
    });
    return base.map((f, i) => {
      const enemy = base[1 - i].own;
      const players = f.players.map((p) => ({
        ...p,
        vsAvg: p.eff - f.own,
      }));
      return { own: f.own, enemy, players };
    });
  }

  let myMapRating = null; // your map HLTV while a map is picked, for your win/lose tiles
  // Match room flicker fix (v4.4.9). The panel used to be torn down and drawn again, fade-in and all,
  // once per arriving piece (two settings reads, line-up, map records, hot streak): it looked like
  // the page reloading ~4 times. Now refresh waits for both settings reads (booting), the first draw
  // on a match waits up to HOLD_MS for those lookups (instant when cached), and later redraws on the
  // same page are quiet (see drawPanel's prev).
  let booting = 2;
  let panelPath = "";
  // The panel on the page, so it can be put straight back if Karasu's own re-render drops it (v5.0.3).
  // Karasu scrolls the match room inside its own container; when the panel (about 500 px tall) is
  // missing for even one frame while you're scrolled down, the container jumps back to the top.
  let panelHost = null;
  function keepPanel() {
    if (!panelHost || panelHost.isConnected || location.pathname !== panelPath) return;
    const section = document.querySelector("section.match-overview");
    if (section) section.insertAdjacentElement("beforebegin", panelHost);
  }
  const HOLD_MS = 1500;
  let holdFor = "", holdT0 = 0, holdTimer = 0;
  function holdFirstDraw(id) {
    if (!id || noApi()) return false;
    if (holdFor !== id) { holdFor = id; holdT0 = Date.now(); }
    const left = HOLD_MS - (Date.now() - holdT0);
    if (left <= 0) return false;
    const lu = lineups.get(id);
    const waiting = lu === null;
    if (!waiting) return false;
    clearTimeout(holdTimer);
    holdTimer = setTimeout(() => { if (alive() && pageMatchId() === id) refresh(true); }, left + 20);
    return true;
  }
  // Every redraw goes through here: Performance mode holds them while the tab is in the background, and
  // Diagnostics times them.
  let hiddenDirty = false;
  function refresh(force) {
    if (!alive() || booting) return;
    if (perfOn && document.hidden) { hiddenDirty = true; diagNote((d) => { d.skipped++; }); return; }
    const t0 = performance.now();
    try { refreshCore(force); } catch (e) { diagErr("redraw", e); throw e; } finally {
      const ms = performance.now() - t0;
      diagNote((d) => { d.draws++; d.drawMs += ms; d.maxDrawMs = Math.max(d.maxDrawMs, ms); });
    }
  }
  document.addEventListener("visibilitychange", () => {
    if (document.hidden || !hiddenDirty) return;
    hiddenDirty = false;
    if (alive()) refresh(true);
  });
  function refreshCore(force) {
    const old = document.querySelectorAll(`[${BOX}]`);
    rememberMyElo();
    rememberMyRating();
    rememberMyRange();
    rememberMySession();
    refreshProfile();
    decorateMercurial();
    decorateTotalMatches();
    decorateBestMap();
    decorateClashes();
    decorateXpProfile();
    decorateCompareBtn();
    compactStats();
    decorateRows();
    compactLeftPills();
    tintSiteRatings();
    decoratePartyFrames();
    hideRecentResults();
    hideSidebarPromos();
    decorateLauncher();
    sponsorLow();
    rowLayoutCss();
    decorateLeaderboard();
    decorateOverviewDrawer();
    decorateQueue();
    decorateSession();
    decorateFriends();
    decorateMapPrefs();
    const dropVeto = () => document.querySelectorAll(`[${VBOX}]`).forEach((x) => x.remove());
    if (!feat("featPanel")) { old.forEach((b) => b.remove()); panelHost = null; dropVeto(); lastKey = ""; return; }
    const { teams, finished } = readTeams();
    // A match room going from Live to Finished: a game just ended, ask for your games now (this is
    // how the result card notices the game when your sidebar is hidden).
    if (teams.length === 2) { if (!finished) liveSeen.add(location.pathname); else if (liveSeen.delete(location.pathname)) sessionDirty = true; }
    if (finished && swLiveM?.id && swLiveM.id === pageMatchId()) { swLiveM = null; liveKey = ""; save("local", { liveMatch: null }); } // v4.8.0
    // Same match page but the overview is mid-redraw (Karasu re-rendering): keep the panel where it is
    // so the page doesn't get shorter (v5.0.3). It goes only when you leave the match.
    if (teams.length !== 2 && old.length && location.pathname === panelPath) { dropVeto(); return; }
    if (teams.length !== 2) { old.forEach((b) => b.remove()); panelHost = null; dropVeto(); lastKey = ""; holdFor = ""; return; }
    // Finished match: the overview's Elo is each player's current one, so the estimate is marked approximate.
    const shownAvg = (t) => t.elos.reduce((a, b) => a + b, 0) / t.elos.length;
    const avg = teams.map(shownAvg);
    const approx = finished;
    // Map picked (and the map switch on): each player's HLTV becomes their map HLTV, blended with
    // their last-30 form, so the chips, the big win chance and the win/lose tiles all use it.
    const playing = feat("featMaps") ? mapData.get(pageMatchId())?.state.map : null;
    const rated = playing && teams.some((t) => t.players.some((p) => Number.isFinite(p.rating)));
    const formTeams = rated ? teams.map((t) => ({ ...t, players: t.players.map((p) => ({ ...p,
      usual: p.rating, usualGames: p.games, mapGames: mapRec([p.name], playing.name).n, map: playing.label,
      rating: mapRating(p.name, playing.name, M.formRating(p.rating, p.games)), games: undefined })) })) : teams;
    const forms = teamForms(formTeams, avg);
    if (forms && rated) forms.forEach((f) => { f.map = playing.label; });
    // v4.5.2 caps: usual HLTV form moves the win chance at most FORM_CAP from the Elo-only chance,
    // then the map at most MAP_CAP from that. A one-sided match (Elo-only chance 10% or less for a
    // side, ONE_SIDED) counts no form at all: the cards show the Elo chance only.
    const usualForms = forms && rated ? teamForms(teams, avg) : null;
    if (forms) {
      forms.forEach((f) => { f.raw = { own: f.own, enemy: f.enemy }; });
      const e0 = Math.round(M.shownChance(avg[0], avg[1]) * 100);
      const eloOnly = e0 <= ONE_SIDED * 100 || e0 >= 100 - ONE_SIDED * 100;
      const elo = { own: avg[0], enemy: avg[1] };
      const u0 = eloOnly ? elo : capForm(avg[0], avg[1], elo, usualForms ? usualForms[0] : forms[0], FORM_CAP);
      const m0 = eloOnly || !usualForms ? u0 : capForm(avg[0], avg[1], u0, forms[0], MAP_CAP);
      forms[0].own = m0.own; forms[0].enemy = m0.enemy;
      forms[1].own = m0.enemy; forms[1].enemy = m0.own;
      forms.forEach((f, i) => {
        f.eloOnly = eloOnly;
        // Keep the usual-form pair too, so the card can show the map's own (capped) share apart.
        if (usualForms && !eloOnly) f.usual = i ? { own: u0.enemy, enemy: u0.own } : { own: u0.own, enemy: u0.enemy };
      });
    }
    const meMap = rated ? forms.flatMap((f) => f.players).find((p) => p.name === myName()) : null;
    myMapRating = meMap ? r2(meMap.rating) : null;
    // Your average isn't known until you've opened My Stats once: use the one Karasu shows in your row.
    if (!meMap && !settings.ratingAuto && settings.rating === 1) {
      const row = teams.flatMap((t) => t.players).find((p) => p.name && p.name === myName());
      if (Number.isFinite(row?.rating)) myMapRating = r2(row.rating);
    }
    readPageLines();
    loadLineup();
    loadMaps();
    const me = myName();
    const meIn = !forms || !forms.some((f) => f && f.players.length) || (!!me && forms.some((f) => f?.players.some((p) => p.name === me)));
    decorateVeto(teams, avg, forms, meIn);
    const key = `${lineups.get(pageMatchId())?.size || 0}|${feat("featMaps") && mapKey()}|${avg}|${finished}|${approx}|${settings.rating}|${settings.myElo}|${settings.ratingLow}|${settings.ratingHigh}|${settings.featLegacy}|${settings.panelMode}`
      + `|${myName()}|${teams.map((t) => t.players.map((p) => `${p.name}:${p.elo}:${p.rating}:${p.games}`).join(",")).join(";")}|${teams.map((t) => t.players.map((p) => Object.values(streakOf(p.name, finished)).join("")).join(",")).join(";")}`;
    if (!force && key === lastKey && old.length === 1 && old[0].isConnected) return;
    if (!old.length && holdFirstDraw(pageMatchId())) return;
    const prev = old.length && panelPath === location.pathname ? old[old.length - 1] : null;
    // The new panel takes the old one's place in a single step (v5.0.2). Removing the old one first
    // let the page get shorter for a moment, and the browser clamped the scroll position: people
    // scrolled down the match room were thrown back up on every redraw.
    drawPanel(teams, avg, finished, approx, forms, prev);
    old.forEach((b) => { if (b.isConnected) b.remove(); });
    lastKey = key;
    panelPath = location.pathname;
  }

  // Your own Elo, from the user block at the bottom of Karasu's left sidebar:
  //   <button aria-label="ELO, primary Level 3 894"><span>894</span></button>
  // Other players can get the same button, so take the visible one lowest down the left edge.
  // Karasu removes the sidebar on narrow windows; then nothing is read and the last value stays.
  let meBlock = null; // your sidebar user block, once found
  // The button your Elo was last read from. Once found it is kept for as long as it stays on the
  // page (v5.0.9): a fresh scan of the left edge could pick another player's ELO button, e.g. the
  // bottom row of the left team in the minimal match room opened from a profile's match history,
  // which made the Match result card show "1,462 −89" for a −12 game. A value from a fresh scan is
  // never taken as an Elo change (myEloFresh); a real game still reaches the card through the
  // session cache.
  let meBtn = null, myEloFresh = false;
  function readMyElo() {
    if (meBtn && meBtn.isConnected && visible(meBtn)) {
      const v = toInt(meBtn.textContent);
      if (Number.isFinite(v) && v < 10000) { myEloFresh = false; return v; }
    }
    let best = null, bestTop = -1, bestBtn = null;
    const me = karasuMe() || (settings.mySteam ? String(settings.mySteam) : null);
    const lu = me ? lineups.get(pageMatchId()) : null;
    for (const b of document.querySelectorAll('button[aria-label^="ELO"]')) {
      if (b.closest(`[${BOX}]`) || !visible(b)) continue;
      // Hover cards, menus and tooltips can show another player's ELO button down the left edge
      // (v4.6.2): never take your Elo or name from one of those.
      if (b.closest('[role="dialog"], [role="tooltip"], [role="menu"], [data-radix-popper-content-wrapper], section.match-overview')) continue;
      // Nor from a player row of the match on this page: a button next to a link to another
      // player's profile, or next to the name of another player in this match (v5.0.9).
      const blk = b.closest(".min-w-0:has(.truncate)") || b.parentElement?.parentElement?.parentElement;
      if (me && blk) {
        const link = b.closest('a[href*="/players/"]') || blk.querySelector?.('a[href*="/players/"]');
        const id = link?.getAttribute("href").match(/\/players\/(\d+)/)?.[1];
        if (id && id !== me) continue;
        const name = blk.querySelector?.(".truncate")?.textContent.trim();
        const p = name && lu ? lu.get(name) : null;
        if (p && p.steam != null && String(p.steam) !== me) continue;
      }
      const r = b.getBoundingClientRect();
      if (r.left > 340 || r.top < innerHeight * 0.5 || r.top < bestTop) continue;
      const v = toInt(b.textContent);
      if (Number.isFinite(v) && v < 10000) {
        best = v; bestTop = r.top; bestBtn = b;
        meBlock = blk;
      }
    }
    if (bestBtn) { meBtn = bestBtn; myEloFresh = true; }
    return best;
  }

  // Save it when it changes; note when it was last seen at most once a minute.
  let seenWritten = 0;
  function rememberMyElo() {
    const v = readMyElo();
    if (v === null) return;
    // Only a change on the same sidebar button is a game ending (v5.0.9, see meBtn).
    if (pageElo !== null && v !== pageElo && !myEloFresh) eloMoved(pageElo, v);
    pageElo = v;
    const now = Date.now();
    if (v !== settings.myElo) {
      if (settings.myElo != null) sessionDirty = true; // your Elo moved: a game just ended
      settings.myElo = v;
      save("sync", { myElo: v });
    } else if (now - seenWritten < 60000) return;
    seenWritten = now;
    save("local", { myEloSeen: now });
  }

  // Your Steam ID, saved so the popup's session tracker and the profile Clashes button know who you
  // are. Karasu keeps the signed-in user in localStorage ("karasu:me", cleared on logout); the
  // sidebar's old "My stats" link (gone from Karasu by v2.9.7) and your own profile's address are
  // fallbacks. The session cache is refreshed here at most every 2 minutes, and right away when your
  // Elo changes (a game just ended).
  let sessionAt = 0, sessionDirty = false;
  function karasuMe() {
    try { const id = JSON.parse(localStorage.getItem("karasu:me") || "null")?.steam_id; return id ? String(id) : null; } catch { return null; }
  }
  function rememberMySteam() {
    let id = karasuMe();
    if (!id) for (const a of document.querySelectorAll('a[href*="/players/"]')) {
      if (/my stats/i.test(a.textContent)) { id = a.getAttribute("href").match(/\/players\/(\d+)/)?.[1]; break; }
    }
    // (Until v2.9.9 your own profile's address was a fallback too, but on Karasu's single-page app
    // the address changes before the old profile is swapped out, so visiting someone's profile could
    // save THEIR Steam ID as yours. The queue page's own card is used instead, see decorateQueue.)
    if (id) learnMySteam(id);
    return settings.mySteam || null;
  }
  function learnMySteam(id) {
    if (id && id !== settings.mySteam) { settings.mySteam = id; save("sync", { mySteam: id }); }
  }
  function rememberMySession() {
    const steam = rememberMySteam();
    const S = globalThis.KarasuSession;
    if (!steam || !S || noApi()) return;
    const changed = sessionDirty;
    if (!changed && Date.now() - sessionAt < S.FRESH) return;
    sessionAt = Date.now(); sessionDirty = false;
    // Karasu may take a few seconds to record a finished game, so after an Elo change ask again shortly.
    S.load(steam, tookMe, changed);
    if (changed) setTimeout(() => alive() && S.load(steam, tookMe, true), 25000);
  }

  // Your own API answer (session.js asks for it): your XP, form, place and maps come with it, and the last game's result strip.
  let meAns = null; // { steam, d }
  function tookMe(cache, d) {
    const steam = String(d?.player?.steam_id || "");
    if (!steam || steam !== me17() || !alive()) return;
    meAns = { steam, d };
    noteForm(steam, d);
    feedResult(steam, d);
    const x = xpOf(d), elo = Number(d.elo?.current), pos = Number(d.leaderboard?.position);
    if (x) { xpCache.set(steam, x.level); xpSeen(steam, x.level, x.xp); }
    if (Number.isFinite(elo) && pos > 0 && (rankSnap?.steam !== steam || rankSnap.elo !== elo || rankSnap.g !== pos || Date.now() - rankSnap.at > 10 * MIN)) {
      rankSnap = { steam, elo, g: pos, at: Date.now() };
      save("local", { [RANK_KEY]: rankSnap });
    }
    decorateXpProfile(); decorateMapPrefs(); decorateQueue();
  }

  // Your name, from the sidebar block: <div class="truncate min-w-0"><span>AREDONE</span></div>.
  // When the sidebar block isn't there (collapsed sidebar on a narrow or zoomed window, e.g. a
  // half-screen browser while streaming), fall back to your saved Steam ID and find it in this
  // match's line-up (v2.8.9), so your own chip still gets picked.
  const sidebarName = () => meBlock?.querySelector(".truncate")?.textContent.trim() || null;
  // v4.6.2: on a match page whose line-up has loaded, your Steam ID decides, not the sidebar name.
  // Miroslav (viewing someone else's match room, live or finished) saw a later quiet redraw switch
  // the first player's tiles to "If you win" with HIS streak and range: the name read from the page
  // matched a player in the match although he wasn't one. With your Steam ID known, you are in the
  // match only if that ID is in the line-up.
  function myName() {
    const steam = karasuMe() || settings.mySteam;
    const lu = steam ? lineups.get(pageMatchId()) : null;
    if (lu && lu.size) return nameBySteam(steam);
    return sidebarName() || nameBySteam(settings.mySteam);
  }
  function nameBySteam(steam) {
    const lu = steam ? lineups.get(pageMatchId()) : null;
    if (!lu) return null;
    for (const [name, v] of lu) if (String(v.steam) === String(steam)) return name;
    return null;
  }

  // True only on your own profile (/players/<your Steam ID>). The sidebar's "My Stats" link points
  // there if Karasu gives it an address; otherwise the profile must show your sidebar name.
  function onMyProfile() {
    const m = location.pathname.match(/^\/players\/([^/?#]+)/);
    if (!m) return false;
    const me = karasuMe();
    if (me) return me === m[1];
    for (const a of document.querySelectorAll('a[href*="/players/"]')) {
      if (/my stats/i.test(a.textContent)) return a.getAttribute("href").split("/players/")[1].split(/[/?#]/)[0] === m[1];
    }
    // Last resort: the profile's own name heading must be your sidebar name. (Until v2.9.9 any text
    // on the page matching your name counted, so another player's profile listing you in a recent
    // match passed as yours.)
    const name = sidebarName();
    const el = document.querySelector(".profile-identity-name");
    const shown = (el?.getAttribute("title") || el?.textContent || "").trim();
    return !!name && shown === name;
  }

  // Karasu's "Last 30 games" profile card. Its label is "Last N games", so a player with fewer than
  // 30 games has e.g. "Last 29 games" (v6.0.9: Compare with me was missing there).
  function profileFormCard() {
    return document.querySelector('section.profile-summary-panel[aria-label^="Last "][aria-label$=" games"]')
      || document.querySelector(".profile-form-tiles")?.closest("section");
  }

  // Your average HLTV rating over the last 30 games, from your profile's "Last 30 games" box:
  //   <div class="profile-form-tile"><dt>Rating</dt><dd>1.03 <span>Average</span></dd></div>
  let ratingSeenWritten = 0;
  function rememberMyRating() {
    if (!onMyProfile()) return;
    const tile = [...document.querySelectorAll(".profile-form-tile")]
      .find((t) => /^rating$/i.test(t.querySelector("dt")?.textContent.trim() || ""));
    const m = tile?.querySelector("dd")?.textContent.match(/\d+\.\d+/);
    if (!m) return;
    const r = Math.round(Math.min(2.5, Math.max(0.3, Number(m[0]))) * 100) / 100;
    const now = Date.now();
    if (r !== settings.rating || !settings.ratingAuto) {
      settings.rating = r;
      settings.ratingAuto = true;
      save("sync", { rating: r, ratingAuto: true });
    } else if (now - ratingSeenWritten < 60000) return;
    ratingSeenWritten = now;
    save("local", { ratingSeen: now });
  }

  // ---------- Karasu's public API ----------
  // api.js asks, keeps the answers (24 hours at most) and stays within Karasu's 10 requests a minute. How long an answer
  // counts as fresh here: people change with every game, a finished match doesn't.
  const MIN = 60000;
  const TTL = { profile: 30 * MIN, others: 120 * MIN, live: 3 * MIN, match: 10 * MIN, done: 24 * 60 * MIN };
  const me17 = () => karasuMe() || (settings.mySteam ? String(settings.mySteam) : null);
  const statTtl = (steam) => (String(steam) === me17() ? TTL.profile : TTL.others);
  // One player's answer (yours comes with your XP). Throws when there is none.
  const getPlayer = async (steam, o = {}) => (await (String(steam) === me17() ? Api.me(steam, o) : Api.player(steam, o))).data;
  const matchDone = (d) => !!d?.match?.ended_at && !!d.teams?.some((t) => t.players?.some((p) => p.match));
  const getMatch = async (id, o = {}) => (await Api.match(id, { ttl: (d) => (matchDone(d) ? TTL.done : o.live || TTL.match), ...o })).data;
  // Last-20 HLTV of the API as a form: { r, n, t }. Someone with 30+ games counts as a full sample, as with the page's last 30.
  const apiForm = (d) => {
    const r = Number(d?.last_20?.rating), n = Number(d?.last_20?.matches) || 0;
    return { r: d?.last_20?.rating != null && Number.isFinite(r) && n ? r : null, n: n >= 20 ? Math.max(n, Math.min(M.FORM_GAMES, Number(d.total_matches) || n)) : n, r10: null, r30: null };
  };
  // "de_mirage", "Mirage" and "MIRAGE" are the same map.
  const mapId = (m) => String(m || "").trim().toLowerCase().replace(/^[a-z]{2}_/, "").replace(/[\s_]+/g, "");
  const mapLabel = (m) => String(m || "").trim().replace(/^[a-z]{2}_/i, "").replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
  // Your usual HLTV range: the 10th to 90th percentile of the game ratings your own profile shows (Recent matches, or the longer
  // Matches tab), so one freak game either way doesn't stretch it. With fewer than RANGE_MIN games on the page the last one stays.
  const RANGE_MIN = 10;
  const pctl = (sorted, p) => {
    const i = (sorted.length - 1) * p, a = Math.floor(i), b = Math.ceil(i);
    return sorted[a] + (sorted[b] - sorted[a]) * (i - a);
  };
  const r2 = (x) => Math.round(Math.min(2.5, Math.max(0.3, x)) * 100) / 100;
  function rememberMyRange() {
    if (!onMyProfile()) return;
    const num = (el) => parseFloat((el?.firstChild?.nodeType === 3 ? el.firstChild.textContent : el?.textContent || "").replace(",", "."));
    let xs = [...document.querySelectorAll(".profile-form-cell > .sr-only")].filter((x) => x.textContent.trim().toLowerCase() === "rating")
      .map((x) => num(x.parentElement.querySelector(".profile-form-cell-value")));
    for (const { cells } of ratingGrids()) if (cells.length > xs.length) xs = cells.map(num);
    xs = xs.filter((x) => x > 0 && x < 5).slice(0, 30).sort((a, b) => a - b);
    if (xs.length < RANGE_MIN) return;
    const low = r2(pctl(xs, 0.1)), high = r2(pctl(xs, 0.9));
    if (low === settings.ratingLow && high === settings.ratingHigh) return;
    settings.ratingLow = low; settings.ratingHigh = high;
    save("sync", { ratingLow: low, ratingHigh: high });
  }

  // The players of this match. From the page itself: country (the flag) and who queued together (Karasu's coloured bracket in
  // front of a premade's rows). From the public API, one request a match: Steam ID, team, streak and map records.
  const lineups = new Map(); // match ID -> Map(name -> { steam, team, p: the API's player }), or null while loading
  let pageLines = new Map(); // name -> { country, party, solo } of the match page being shown
  // One colour (and letter, for colour-blind eyes) per premade in the match. Kept clear of the
  // win/lose green and red.
  const PARTY_COLORS = ["#60a5fa", "#c084fc", "#facc15", "#22d3ee", "#f472b6"];
  const partyOf = (name) => (feat("featParties") ? lineupInfo(name)?.party || null : null);
  const isSolo = (name) => feat("featParties") && !!lineupInfo(name)?.solo;
  const pageMatchId = () => location.pathname.match(/\/matches?\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i)?.[1];
  function lineupInfo(name) {
    const id = noApi() ? null : pageMatchId();
    const a = (id && lineups.get(id)?.get(name)) || null, b = pageLines.get(name);
    return a || b ? { ...b, ...a } : null;
  }
  const flagCc = (t) => { const c = [...String(t || "").trim()].map((x) => x.codePointAt(0) - 0x1f1e6); return c.length === 2 && c.every((x) => x >= 0 && x < 26) ? String.fromCharCode(...c.map((x) => 65 + x)) : null; };
  function readPageLines() {
    const map = new Map(), groups = [];
    for (const team of document.querySelectorAll("article.match-overview__team")) {
      let cur = null;
      for (const li of new Set(team.querySelectorAll(".match-overview__player, .match-overview__roster > li"))) {
        const name = li.querySelector(".match-overview__player-name")?.textContent.trim();
        if (!name) continue;
        map.set(name, { country: flagCc(li.querySelector(".timezone-flag")?.textContent), party: null, solo: false });
        const br = [...li.querySelectorAll('span[aria-hidden][style*="border-color"]')].find((x) => !x.closest(`[${RBOX}]`) && /\bborder-l-2\b/.test(x.className));
        if (!br) { cur = null; continue; }
        const col = br.style.borderColor;
        // A rounded top is a premade's first row.
        if (!cur || cur.col !== col || /\brounded-tl/.test(br.className)) groups.push(cur = { col, names: [] });
        cur.names.push(name);
      }
    }
    const real = groups.filter((g) => g.names.length > 1);
    real.forEach((g, n) => {
      const party = { tag: String.fromCharCode(65 + n), color: PARTY_COLORS[n % PARTY_COLORS.length], names: g.names };
      for (const nm of g.names) map.get(nm).party = party;
    });
    if (real.length) for (const v of map.values()) v.solo = !v.party;
    // The same object while nothing changed, so frames built from a party stay.
    const key = JSON.stringify([...map]);
    if (key !== readPageLines.key) { readPageLines.key = key; pageLines = map; }
  }
  const rooms = new Map(); // match ID -> the API's answer about it
  function takeRoom(id, d) {
    const map = new Map();
    (d?.teams || []).forEach((t, i) => { for (const p of t.players || []) if (p?.name) map.set(p.name, { steam: p.steam_id ? String(p.steam_id) : null, team: i + 1, p }); });
    rooms.set(id, d);
    lineups.set(id, map);
    mapData.delete(id);
    if (map.size && alive()) refresh(true);
  }
  async function loadLineup() {
    const id = pageMatchId();
    if (noApi() || !id || lineups.has(id)) return;
    lineups.set(id, null);
    const here = () => pageMatchId() === id;
    try { takeRoom(id, await getMatch(id, { prio: 5, want: here, fresh: (d) => takeRoom(id, d) })); }
    // Not shown to others before it starts (404), or Karasu is down: again later, not on every redraw.
    catch (e) { setTimeout(() => { if (lineups.get(id) === null) lineups.delete(id); if (alive() && here()) refresh(false); }, e?.code === 0 ? 0 : e?.code === 404 ? 90000 : 30000); }
  }
  // Win / loss streak going into this match, for the win-streak bonus and the loss-streak penalty: { hot, cold, sure }.
  // Yours: your recent games with a guess from kills and deaths whether each was above the team's average (session.js, sure).
  // Anyone else's: the API's streak length, or Karasu's own flame on the row; whether those wins were above average isn't known,
  // so a loss streak isn't counted for them. A finished match's streaks are the ones of today, so only the flame is used.
  function streakOf(name, finished) {
    const S = globalThis.KarasuSession, mine = !name || name === myName();
    if (mine && !finished && !noApi() && sesCache && String(sesCache.steam) === me17() && sesCache.games?.length) {
      const hot = S.hotStreak(sesCache.games), cold = S.coldStreak(sesCache.games);
      return { hot, cold, sure: hot >= 2 };
    }
    const nm = name || myName(), st = finished ? null : lineupInfo(nm)?.p?.streak;
    return { hot: st ? (st.result === "win" ? Number(st.matches) || 0 : 0) : pageHot(nm), cold: 0, sure: false };
  }

  // ---------- map records ----------
  // Each player's record and HLTV on each map (the API's: their last 100 rated 5v5 matches), plus the map being played or, during
  // the veto, the maps left on Karasu's own veto cards. Info only: in a backtest on 1,998 Karasu matches (Nov 2026), map win rate
  // and map HLTV predicted nothing once Elo and last-30 form were known.
  const mapData = new Map(); // match ID -> { recs: Map(Steam ID -> Map(mapId -> { w, l, hs, hn })), state: { map, left, banned } }
  function recsOf(p) {
    const m = new Map();
    for (const x of p?.maps || []) {
      const n = Number(x.played) || 0, w = Number(x.wins) || 0, r = Number(x.rating);
      if (n && x.map) m.set(mapId(x.map), { w, l: Math.max(0, n - w), hs: x.rating != null && Number.isFinite(r) ? r * n : 0, hn: x.rating != null && Number.isFinite(r) ? n : 0 });
    }
    return m;
  }
  const MAP_POLL = 60000;
  let mapPollAt = 0, mapPolls = 0, mapPollFor = "";
  function loadMaps() {
    const id = pageMatchId();
    if (noApi() || !id || !feat("featMaps") || !feat("featPanel")) return;
    const lu = lineups.get(id), d = rooms.get(id);
    if (!lu?.size || !d) return;
    const cards = [...document.querySelectorAll("button.veto-map")].map((b) => ({ name: vetoMapName(b), used: b.classList.contains("is-used") })).filter((x) => x.name);
    const played = d.maps?.[0]?.map, of = (n) => ({ name: mapId(n), label: mapLabel(n) });
    const old = mapData.get(id);
    mapData.set(id, { recs: old?.recs || new Map([...lu.values()].filter((v) => v.steam).map((v) => [v.steam, recsOf(v.p)])),
      state: { map: played ? of(played) : null, left: cards.filter((x) => !x.used).map((x) => of(x.name)), banned: cards.filter((x) => x.used).map((x) => of(x.name)) } });
    // The veto is over but the answer is from before it: ask again, once a minute at most, until the map is in.
    if (mapPollFor !== id) { mapPollFor = id; mapPolls = 0; mapPollAt = Date.now(); }
    if (!played && !cards.some((x) => !x.used) && mapPolls < 6 && Date.now() - mapPollAt > (mapPolls ? MAP_POLL : 5000)) {
      mapPollAt = Date.now(); mapPolls++;
      getMatch(id, { prio: 4, force: true, want: () => pageMatchId() === id }).then((x) => { if (x?.maps?.[0]?.map) takeRoom(id, x); }, () => {});
    }
  }
  const mapKey = () => { const d = mapData.get(pageMatchId()); return d ? `${d.state.map?.name || ""}:${d.state.left.map((m) => m.name)}` : ""; };

  // A team's (or player's) record on one map: { w, l, n, pct, hltv }.
  function mapRec(names, map) {
    const d = mapData.get(pageMatchId());
    const t = { w: 0, l: 0, hs: 0, hn: 0 };
    for (const name of names) {
      const r = d?.recs.get(String(lineupInfo(name)?.steam))?.get(mapId(map));
      if (r) { t.w += r.w; t.l += r.l; t.hs += r.hs; t.hn += r.hn; }
    }
    const n = t.w + t.l;
    return { w: t.w, l: t.l, n, pct: n ? (t.w / n) * 100 : null, hltv: t.hn ? t.hs / t.hn : null };
  }
  const MAP_MIN = 5; // fewer games than this: shown, but not coloured
  const pctCell = (r, cls = "mp") => {
    const e = h("span", cls, r.pct === null ? "–" : `${Math.round(r.pct)}%`);
    if (r.n >= MAP_MIN && r.pct !== null) { const t = winTone(r.pct); if (t) e.classList.add(t); }
    return e;
  };

  // Per-map estimate. "Map form": each player's last-30 HLTV form, blended with their HLTV on this
  // map as if the usual form were MAP_BLEND extra games (5 Mirage games at 1.40 for a usual 1.00
  // player count as 1.13), then turned into form Elo the same way the main win chance does.
  // Veto tiles show the win chance and each team's map win rate; once the map is picked, the same
  // map ratings feed the team cards instead (chips, win chance, win/lose tiles).
  const MAP_BLEND = 10;
  // v3.9.9 (Miroslav's call): the map can move the win chance at most 5% either way from the
  // usual-form chance, so a few hot or cold games on one map can't swing the estimate.
  const MAP_CAP = 0.05;
  // v4.5.2 (Miroslav's call): usual HLTV form moves the win chance at most 5% either way from the
  // Elo-only chance, and in a one-sided match (10% or less on Elo) form isn't counted at all.
  const FORM_CAP = 0.05;
  const ONE_SIDED = 0.10;
  // Shift a form pair { own, enemy } so its shown chance stays within `cap` of the base pair's.
  function capForm(ownElo, enemyElo, usual, map, cap) {
    const pu = M.shownChance(ownElo, enemyElo, usual.own, usual.enemy);
    const pm = M.shownChance(ownElo, enemyElo, map.own, map.enemy);
    const target = Math.min(pu + cap, Math.max(pu - cap, pm));
    if (target === pm) return { own: map.own, enemy: map.enemy };
    const k = 1 - M.ELO_SCALE;
    const gap = 400 * Math.log10(target / (1 - target));
    const now = (map.own - k * ownElo) - (map.enemy - k * enemyElo);
    const d = gap - now;
    return { own: map.own + d / 2, enemy: map.enemy - d / 2 };
  }
  const mapArt = (name) => `https://karasu.live/_ipx/s_480x270/img/maps/screenshots/${encodeURIComponent(name)}.webp`;
  function mapRating(name, map, base) {
    const r = mapData.get(pageMatchId())?.recs.get(String(lineupInfo(name)?.steam))?.get(mapId(map));
    return r && r.hn ? (r.hs + MAP_BLEND * base) / (r.hn + MAP_BLEND) : base;
  }
  // Everything a map tile needs, from the side of team `t`.
  function mapEstimate(map, ctx) {
    const { teams, avg, forms, who } = ctx;
    const own = teams.map((team, i) => {
      const ps = forms?.[i]?.players?.length ? forms[i].players : team.players.map((p) => ({ ...p, pre: p.elo }));
      if (!ps.length) return avg[i];
      return ps.reduce((sum, p) => sum + (p.pre ?? p.elo) + M.formElo(0, mapRating(p.name, map, M.formRating(p.usual ?? p.rating, p.usualGames ?? p.games))), 0) / ps.length;
    });
    const usual = teams.map((team, i) => {
      const ps = forms?.[i]?.players?.length ? forms[i].players : team.players.map((p) => ({ ...p, pre: p.elo }));
      if (!ps.length) return avg[i];
      return ps.reduce((sum, p) => sum + (p.pre ?? p.elo) + M.formElo(0, M.formRating(p.usual ?? p.rating, p.usualGames ?? p.games)), 0) / ps.length;
    });
    const t = who.team;
    const clamp = (x, mid, cap) => Math.min(mid + cap * 100, Math.max(mid - cap * 100, x));
    const eloPct = M.shownChance(avg[t], avg[1 - t]) * 100;
    const usualPct = M.shownChance(avg[t], avg[1 - t], usual[t], usual[1 - t]) * 100;
    const raw = M.shownChance(avg[t], avg[1 - t], own[t], own[1 - t]) * 100;
    // Same caps as the team cards: form ±FORM_CAP from Elo (none when one-sided), map ±MAP_CAP.
    const oneSided = Math.round(eloPct) <= ONE_SIDED * 100 || Math.round(eloPct) >= 100 - ONE_SIDED * 100;
    const base = oneSided ? eloPct : clamp(usualPct, eloPct, FORM_CAP);
    const chance = clamp(base + raw - usualPct, base, MAP_CAP);
    return { chance, recs: [mapRec(ctx.names[t], map), mapRec(ctx.names[1 - t], map)] };
  }

  // Ban suggestion (v3.1.x): which map left in the veto to ban, from the viewer's side. Each map's
  // score is the gap between the two teams' map win rates, each pulled toward 50% as if they had
  // BAN_PRIOR extra games at 50% (so 3–0 on a map counts for little), plus how far the map's win
  // chance sits from the overall one. Lowest score = ban, highest = keep. Info only: the backtest
  // (Nov 2026) found map records barely predict results, so it is a nudge, not a forecast.
  const BAN_PRIOR = 10;
  const shrunk = (r) => ((r.w + BAN_PRIOR / 2) / (r.n + BAN_PRIOR)) * 100;
  function banScore(e, ctx) {
    const edge = shrunk(e.recs[0]) - shrunk(e.recs[1]);
    return { edge, score: edge + (e.chance - ctx.base) };
  }
  // items: [{ e }] for the maps still in play. Returns { ban, keep } (items), or {} when there's
  // nothing to choose (one map left, or every map scores the same).
  function banPick(items, ctx) {
    if (items.length < 2) return {};
    for (const it of items) Object.assign(it, banScore(it.e, ctx));
    const by = [...items].sort((x, y) => x.score - y.score);
    if (by[by.length - 1].score - by[0].score < 1) return {};
    return { ban: by[0], keep: by[by.length - 1] };
  }
  const banWhy = (it, ctx) => {
    const [a, b] = it.e.recs.map((r) => (r.pct === null ? "no games" : `${Math.round(r.pct)}%`));
    return `Suggested ban for ${ctx.teamName}: map win rate ${a} vs the enemy's ${b}, win chance ${Math.round(it.e.chance)}% (overall ${Math.round(ctx.base)}%). A rough guide: map records only weakly predict results.`;
  };

  function mapTile(map, ctx, opts = {}) {
    const e = mapEstimate(map.name, ctx);
    const tile = h("div", "mt");
    tile.style.setProperty("--art", `url("${mapArt(map.name)}")`);
    if (e.chance < 50) tile.classList.add("bad");
    const top = h("div", "mt-top");
    top.append(h("span", "mt-name", map.label));
    if (opts.tag) top.append(h("span", `mt-tag ${opts.tagCls || ""}`, opts.tag));
    const pct = h("div", "mt-pct");
    pct.append(h("b", "", `${Math.round(e.chance)}%`));
    const d = Math.round(e.chance - ctx.base);
    pct.append(h("small", d > 0 ? "up-t" : d < 0 ? "dn-t" : "", d === 0 ? "same as overall" : `${d > 0 ? "+" : "−"}${Math.abs(d)}% vs overall`));
    pct.title = `${ctx.teamName}'s win chance on ${map.label}, counting how each player does on this map (${Math.round(ctx.base)}% on any map)`;
    const bar = h("div", "mt-bar");
    const fill = h("i");
    fill.style.width = `${Math.round(e.chance)}%`;
    bar.append(fill);
    // One row: "Win rate 42% vs 52%" (your team first, then the enemy's), on this map.
    const rec = h("div", "mt-rec");
    rec.append(h("i", "", "Win rate"), pctCell(e.recs[0]), h("span", "vs", "vs"), pctCell(e.recs[1]));
    rec.title = e.recs.map((r, i) => `${i ? "Enemy" : ctx.teamName}: ${r.pct === null ? "no games" : `${Math.round(r.pct)}%`} on ${map.label}`).join(" · ");
    tile.append(top, pct, bar, rec);
    return { tile, e };
  }

  // Whose side the veto numbers are seen from: yours when you play, otherwise the first team's.
  function vetoCtx(teams, avg, forms, meIn) {
    const names = teams.map((t) => t.players.map((p) => p.name));
    // Seen from your side when you play; otherwise from the first team's first player.
    const me = myName();
    let team = meIn && me ? names.findIndex((ns) => ns.includes(me)) : -1;
    let who;
    if (team >= 0) who = { name: me, team, base: settings.rating || 1, label: "You" };
    else {
      team = 0;
      const p = teams[0].players[0];
      if (!p) return null;
      who = { name: p.name, team, base: M.formRating(p.rating, p.games), label: p.name };
    }
    const baseChance = M.shownChance(avg[team], avg[1 - team], forms?.[team]?.own, forms?.[team]?.enemy) * 100;
    return { teams, avg, forms, names, who, team, base: baseChance, teamName: teams[team].name };
  }

  // The map section under the two team cards, or null when there's nothing to show yet. Only a
  // fallback now: when Karasu shows its own veto cards, the numbers go on those (decorateVeto).
  function mapStrip(teams, avg, forms, meIn) {
    const d = mapData.get(pageMatchId());
    // Once the map is picked, its numbers go straight into the cards above instead.
    if (!d || !feat("featMaps") || d.state.map || document.querySelector("button.veto-map")) return null;
    const ctx = vetoCtx(teams, avg, forms, meIn);
    if (!ctx) return null;
    const { team } = ctx;

    const box = h("div", "maps");
    const head = h("div", "mhead");
    const ttl = h("div", "lbl", "Map veto · ");
    ttl.append(h("b", "", `${d.state.left.length} left`));
    const side = h("span", "mside", `${teams[team].name}'s view`);
    head.append(ttl, side);
    box.append(head);

    {
      if (!d.state.left.length) return null;
      const built = d.state.left.map((m) => ({ m, ...mapTile(m, ctx) })).sort((x, y) => y.e.chance - x.e.chance);
      const { ban } = banPick(built, ctx);
      if (ban) {
        const tag = (x, txt, cls, why) => { const t = h("span", `mt-tag ${cls}`, txt); if (why) t.title = why; x.tile.querySelector(".mt-top").append(t); };
        const best = built.find((x) => x !== ban);
        if (best.e.chance - ban.e.chance >= 1) tag(best, "Best", "best");
        tag(ban, "⊘ Ban", "worst", banWhy(ban, ctx));
      }
      const grid = h("div", "mtiles");
      for (const x of built) grid.append(x.tile);
      box.append(grid);
      if (d.state.banned?.length) {
        const row = h("div", "mbans");
        row.append(h("span", "lbl", "Banned"));
        for (const m of d.state.banned) {
          const t = h("span", "mban", m.label);
          t.style.setProperty("--art", `url("${mapArt(m.name)}")`);
          row.append(t);
        }
        box.append(row);
      }
    }
    const foot = h("div", "foot", "Win chance with each player's HLTV on the map blended with their last-30 form · win rate = your team vs the enemy on that map. A rough guide: map records only weakly predict results.");
    box.append(foot);
    return box;
  }

  // ---------- numbers on Karasu's own veto cards ----------
  // Karasu's veto grid (component MapSelector):
  //   <div class="veto-map-grid"><button class="veto-map [is-used is-ban is-pick]" title="Dust2 · Banned · Team">
  //     <img class="veto-map__img" src=".../de_dust2.webp"> <span class="veto-map__shade">
  //     [<span class="veto-map__tag">1 Banned</span>]  (top left, only once banned/picked)
  //     [check or side icon]                              (top right)
  //     <span class="veto-map__label"><span class="veto-map__name">Dust2</span>…</span>  (bottom left)
  // Each map still in play gets an overlay top left: win chance, then "42% vs 52%" map win rate (YOU / THEM caps above).
  // The suggested ban (banPick) gets a red frame and a BAN pill; the best win chance left a green frame. Read from the DOM, so a ban shows at once.
  const VBOX = "data-kee-veto";
  const VETO_CSS = `
    :host { all: initial; position: absolute; inset: 0; pointer-events: none; z-index: 2; border-radius: inherit;
      font: 700 11px/1.15 Oxanium, "Segoe UI", Inter, system-ui, sans-serif; color: #e7e7ea; font-variant-numeric: tabular-nums; }
    .frame { position: absolute; inset: 0; border-radius: inherit; }
    .frame.best { box-shadow: inset 0 0 0 2px #4ade80, inset 0 0 18px rgba(74,222,128,.25); }
    .frame.worst { box-shadow: inset 0 0 0 2px #f87171, inset 0 0 18px rgba(248,113,113,.22); }
    .top { position: absolute; left: 4px; top: 4px; max-width: calc(100% - 8px); box-sizing: border-box; padding: 2px 5px 2px;
      border-radius: 4px; background: rgba(0,0,0,.74); box-shadow: 0 1px 6px rgba(0,0,0,.4); }
    .row { display: flex; align-items: baseline; gap: 4px; white-space: nowrap; }
    .pct { font-size: 13px; font-weight: 800; letter-spacing: 0; }
    .pct.good { color: #4ade80; } .pct.bad { color: #f87171; }
    .wr { display: inline-grid; grid-template-columns: auto auto auto; column-gap: 4px; align-items: baseline; margin-top: 1px;
      font-size: 10px; line-height: 1.05; white-space: nowrap; }
    .wr > * { justify-self: center; }
    .wr i { font-style: normal; font-size: 8px; font-weight: 700; color: rgba(255,255,255,.55); text-transform: uppercase; }
    .wr i.lab { font-size: 7px; letter-spacing: .04em; }
    .wr .good { color: #4ade80; } .wr .bad { color: #f87171; }
    .ban { align-self: center; padding: 1px 4px 0; border-radius: 3px; pointer-events: auto; cursor: help;
      background: #dc2626; color: #fff; font-size: 9px; font-weight: 800; letter-spacing: .05em; text-transform: uppercase; }
    @media (prefers-reduced-motion: no-preference) { .top:not(.still) { animation: in .3s ease-out both; } }
    @keyframes in { from { opacity: 0; transform: translateY(-2px); } }`;
  function vetoMapName(btn) {
    const m = (btn.querySelector("img.veto-map__img")?.getAttribute("src") || "").match(/(de_[a-z0-9_]+)\.(?:webp|png|jpe?g)/i);
    return mapId(m ? m[1] : btn.querySelector(".veto-map__name")?.textContent) || null;
  }
  const vetoSeen = new Set(); // "match|map" boxes already faded in once
  function decorateVeto(teams, avg, forms, meIn) {
    const tiles = [...document.querySelectorAll("button.veto-map")];
    const d = mapData.get(pageMatchId());
    const ctx = tiles.length && d && !d.state.map && feat("featMaps") && feat("featPanel") ? vetoCtx(teams, avg, forms, meIn) : null;
    if (!ctx) { document.querySelectorAll(`[${VBOX}]`).forEach((x) => x.remove()); return; }
    const items = [];
    for (const btn of tiles) {
      const host = btn.querySelector(`:scope > [${VBOX}]`);
      const name = btn.classList.contains("is-used") ? null : vetoMapName(btn);
      if (!name) { host?.remove(); continue; }
      items.push({ btn, host, name, e: mapEstimate(name, ctx) });
    }
    // Red frame and a BAN pill on the suggested ban; green frame on the best win chance left.
    const { ban } = banPick(items, ctx);
    const best = ban ? [...items].filter((x) => x !== ban).sort((x, y) => y.e.chance - x.e.chance)[0] : null;
    for (const it of items) {
      const tag = it === ban ? "worst" : it === best ? "best" : "";
      const pct = Math.round(it.e.chance);
      const wr = it.e.recs.map((r) => (r.pct === null ? "–" : Math.round(r.pct)));
      const key = `${pct}|${wr}|${tag}`;
      if (it.host && it.host.dataset.k === key) continue;
      it.host?.remove();
      const host = document.createElement("span");
      host.setAttribute(VBOX, "");
      host.dataset.k = key;
      const root = host.attachShadow({ mode: "open" });
      const frame = h("div", `frame ${tag}`);
      // Win chance on this map, then the map win rates: yours vs the enemy's.
      const top = h("div", "top");
      // Fade in only the first time on this match (v4.5.6): a pick or ban (or Karasu redrawing its
      // tiles) puts the box back without replaying the fade, so the veto doesn't flicker.
      const seen = `${pageMatchId()}|${it.name}`;
      if (vetoSeen.has(seen)) top.classList.add("still"); else vetoSeen.add(seen);
      const row = h("div", "row");
      row.append(h("b", `pct ${pct >= 50 ? "good" : "bad"}`, `${pct}%`));
      if (tag === "worst") {
        const pill = h("span", "ban", "Ban");
        pill.title = banWhy(it, ctx);
        row.append(pill);
      }
      top.append(row);
      // v5.7.1 (Miroslav): tiny YOU / THEM caps above the two win rates, "vs" centred between them.
      const rec = h("div", "wr");
      rec.append(h("i", "lab", meIn ? "You" : "Team 1"), h("i", "lab"), h("i", "lab", meIn ? "Them" : "Team 2"));
      it.e.recs.forEach((r, i) => {
        if (i) rec.append(h("i", "vs", "vs"));
        const c = h("span", "", r.pct === null ? "–" : `${Math.round(r.pct)}%`);
        if (r.n >= MAP_MIN && r.pct !== null) { const t = winTone(r.pct); if (t) c.classList.add(t); }
        rec.append(c);
      });
      rec.title = meIn ? "Win rate on this map: your team vs the enemy" : `Win rate on this map: ${teams.map((t) => t.name).join(" vs ")}`;
      top.append(rec);
      root.append(h("style", "", VETO_CSS), frame, top);
      it.btn.append(host);
    }
  }

  // The win streak from Karasu's own flame on the player's match row (.is-streak). Its
  // number when it shows one, otherwise 3 (Karasu shows a streak from 3 wins). The page doesn't say whether those wins
  // were above the team's average, so the bonus may turn out not to apply; the tile's hover text says so.
  function pageHot(name) {
    if (!name) return 0;
    for (const li of document.querySelectorAll(".match-overview__player")) {
      if (li.querySelector(".match-overview__player-name")?.textContent.trim() !== name) continue;
      const b = li.querySelector(".match-overview__badge.is-streak");
      if (!b) return 0;
      const said = [b.textContent, ...["aria-label", "title", "data-karasu-title"].map((a) => b.getAttribute(a))].filter(Boolean).join(" ");
      if (/\b(loss|losses|losing|lost|cold)\b/i.test(`${said} ${b.className.replace(/[-_]/g, " ")}`)) return 0;
      const n = parseInt(said.match(/\d+/)?.[0] ?? "", 10);
      return n > 0 ? n : 3;
    }
    return 0;
  }
  // "SK" -> 🇸🇰 (Karasu loads a flag font, so this shows as a flag on Windows too).
  const flagEmoji = (cc) => /^[A-Za-z]{2}$/.test(cc) ? String.fromCodePoint(...[...cc.toUpperCase()].map((c) => 0x1f1a5 + c.charCodeAt(0))) : "";
  function countryName(cc) {
    try { return new Intl.DisplayNames(["en"], { type: "region" }).of(cc.toUpperCase()) || cc; } catch { return cc; }
  }

  // [low, high] if known; the average is kept inside it.
  function usualRange() {
    const lo = Number(settings.ratingLow), hi = Number(settings.ratingHigh), r = settings.rating;
    if (!settings.ratingAuto || !(lo > 0) || !(hi > 0) || hi < lo) return null;
    return [Math.min(lo, r), Math.max(hi, r)];
  }

  // A level hexagon with its number drawn inside the same SVG, centred on the digit's actual ink
  // (measured with the page's font), so it sits dead centre whatever the font's spacing. `fs` is the
  // font size in viewBox units (the hexagon is 42 x 46).
  const inkCtx = document.createElement("canvas").getContext("2d");
  const inkCache = new Map();
  function inkBox(text, fs) {
    const fam = getComputedStyle(document.body).fontFamily;
    const key = `${fam}|${fs}|${text}`;
    if (inkCache.has(key)) return inkCache.get(key);
    inkCtx.font = `800 ${fs}px ${fam}`;
    const m = inkCtx.measureText(text);
    const box = { l: m.actualBoundingBoxLeft, r: m.actualBoundingBoxRight, a: m.actualBoundingBoxAscent, d: m.actualBoundingBoxDescent };
    if (document.fonts?.status === "loaded") inkCache.set(key, box);
    return box;
  }
  function hexSvg(lv, fs) {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 42 46");
    const path = document.createElementNS(ns, "path");
    path.setAttribute("d", HEX);
    const label = lv.next ? lv.label.replace("Level ", "") : "★";
    const t = document.createElementNS(ns, "text");
    const place = () => {
      const b = inkBox(label, fs);
      t.setAttribute("x", (21 + (b.l - b.r) / 2).toFixed(2));
      t.setAttribute("y", (23 + (b.a - b.d) / 2).toFixed(2));
    };
    place();
    // Built before the page font finished loading: measured with the fallback font, so place it again.
    if (document.fonts && document.fonts.status !== "loaded") document.fonts.ready.then(place);
    t.setAttribute("font-size", fs);
    t.setAttribute("font-weight", "800");
    t.style.fill = "var(--lc)";
    t.textContent = label;
    svg.append(path, t);
    return svg;
  }

  // ---------- match overview rows: level badge by the name, form Elo by the Elo ----------
  // Form Elo this far above real Elo gets a highlight (profile card, leaderboard), in two tiers:
  // "Strong form" (+250, a last-30 HLTV of 1.40, v5.2.7; +200 before) is the quiet version,
  // "Overperforming" (+450, about 1.55) the full animated one, and "Unstoppable" (+660, 1.65,
  // v5.2.7) the third tier: cyan triple chevron and lightning round the queue card.
  const WARM_FORM = 250;
  const HOT_FORM = 450;
  const ULTRA_FORM = 660;
  // Tiers by level (v5.6.6, Miroslav): a fixed 1.40 lit up 75% of 1600+ players and 2% of those under 800, because
  // HLTV rises with Elo on Karasu. Now Strong form = the top ~15% of form at the player's Elo, Overperforming the top ~3%,
  // Unstoppable the top ~1%. Measured on 2,587 players active since Nov 20 (15+ rated games, faded last-30 HLTV,
  // 2026-12-11) by 200-Elo bands; each row is [band's median Elo, Strong, Overperforming, Unstoppable] in last-30 HLTV,
  // read in between by straight lines. Kept monotone, with floors (1.15 / 1.30 / 1.40) so a below-average game
  // never counts as strong at the bottom of the ladder. v5.6.7 (Miroslav): capped at the old fixed lines (TIER_CAP,
  // 1.40 / 1.55 / 1.65) because the bands above ~1300 Elo hold only ~100 players and their cut-offs (up to 1.80) were
  // noise; so the table only LOWERS the lines for lower levels, and Level 4+ keep the old ones. A fixed table: re-measure it now and then (the shares drift
  // slowly as the player base changes). WARM_FORM / HOT_FORM / ULTRA_FORM stay as the fallback with no Elo.
  const TIER_BY_ELO = [
    [100, 1.15, 1.30, 1.40], [300, 1.19, 1.30, 1.40], [500, 1.31, 1.43, 1.51], [900, 1.33, 1.43, 1.51],
    [1100, 1.41, 1.53, 1.59], [1300, 1.50, 1.68, 1.80], [1500, 1.57, 1.73, 1.80], [1750, 1.64, 1.73, 1.80]];
  const TIER_CAP = { warm: 1.40, hot: 1.55, ultra: 1.65 };
  function tierLines(elo) {
    const L = tierLinesRaw(elo);
    return { warm: Math.min(L.warm, TIER_CAP.warm), hot: Math.min(L.hot, TIER_CAP.hot), ultra: Math.min(L.ultra, TIER_CAP.ultra) };
  }
  function tierLinesRaw(elo) {
    const T = TIER_BY_ELO, e = Number(elo);
    if (!(e > T[0][0])) return { warm: T[0][1], hot: T[0][2], ultra: T[0][3] };
    const i = T.findIndex((x) => x[0] >= e);
    if (i < 0) { const x = T[T.length - 1]; return { warm: x[1], hot: x[2], ultra: x[3] }; }
    const a = T[i - 1], b = T[i], f = (e - a[0]) / (b[0] - a[0]), at = (k) => Math.round((a[k] + (b[k] - a[k]) * f) * 100) / 100;
    return { warm: at(1), hot: at(2), ultra: at(3) };
  }
  // HLTV line -> the form gap it gives (formBonus of a full 30 games), so tiers still compare the same gap as before.
  const lineGap = (r) => M.formElo(0, r, M.FORM_GAMES);
  // Heating up (v5.6.6, Miroslav): last 10 games at least HEAT_STEP above the last 30, and the last 10 alone at Strong
  // form for their level, lifts the tier one step (no tier -> Strong form, Strong form -> Overperforming, and since
  // v5.6.8 at Miroslav's request Overperforming -> Unstoppable). Needs HEAT_GAMES games. About 9% of players get a badge from it they wouldn't have otherwise.
  const HEAT_STEP = 0.10, HEAT_GAMES = 15;
  const heatOf = (r10, r30, n, elo) => Number.isFinite(r10) && Number.isFinite(r30) && n >= HEAT_GAMES && Number.isFinite(elo)
    && r10 - r30 >= HEAT_STEP - 1e-9 && r10 >= tierLines(elo).warm ? { r10, r30 } : null;
  const heatOfC = (c, elo) => (c ? heatOf(c.r10, c.r30 ?? c.r, c.n, elo) : null);
  const TIER_ORDER = ["", "warm", "hot", "ultra"];
  // The tier without the Heating up step (by level when the Elo is known).
  function baseTier(gap, elo) {
    if (!Number.isFinite(gap)) return "";
    if (!Number.isFinite(elo)) return gap >= ULTRA_FORM ? "ultra" : gap >= HOT_FORM ? "hot" : gap >= WARM_FORM ? "warm" : "";
    const L = tierLines(elo);
    return gap >= lineGap(L.ultra) ? "ultra" : gap >= lineGap(L.hot) ? "hot" : gap >= lineGap(L.warm) ? "warm" : "";
  }
  const formTier = (gap, elo, heat) => {
    const b = TIER_ORDER.indexOf(baseTier(gap, elo));
    return TIER_ORDER[heat && b < 3 ? b + 1 : b];
  };
  // Plain words for why a tier shows (tooltips).
  function tierWhy(gap, elo, heat, who = "their") {
    const tier = formTier(gap, elo, heat);
    if (!tier) return "";
    const lifted = heat && baseTier(gap, elo) !== tier;
    if (!Number.isFinite(elo)) return `${TIER_NAME[tier]}: playing ${Math.round(gap).toLocaleString()} Elo above ${who} real Elo`;
    const L = tierLines(elo), top = { warm: "15%", hot: "3%", ultra: "1%" };
    const base = baseTier(gap, elo);
    let t = base ? `${TIER_NAME[base]}: top ${top[base]} of form at ${Math.round(elo).toLocaleString()} Elo (HLTV ${L[base].toFixed(2)}+)` : "";
    if (lifted) t += `${t ? ". " : ""}Heating up: last 10 games ${heat.r10.toFixed(2)} vs ${heat.r30.toFixed(2)} over the last 30, so ${TIER_NAME[tier]}`;
    return t;
  }
  const TIER_NAME = { warm: "Strong form", hot: "Overperforming", ultra: "Unstoppable" };
  // Chevron paths per tier: one (Strong form), two (Overperforming), three (Unstoppable).
  const CHEVRONS = {
    warm: ["0 1 9 7", [["M1 6.5 4.5 3 8 6.5", "a"]]],
    hot: ["0 0 9 11", [["M1 9.5 4.5 6 8 9.5", "a"], ["M1 5 4.5 1.5 8 5", "b"]]],
    ultra: ["0 0 9 14", [["M1 12.5 4.5 9 8 12.5", "a"], ["M1 8.5 4.5 5 8 8.5", "b"], ["M1 4.5 4.5 1 8 4.5", "c"]]],
  };
  // Unstoppable's lightning: small jagged bolts round a card's edges that strike out of step with
  // each other (each mostly dark, then a quick double flash). Placed as [css position, rotation,
  // length px, duration s, delay s]; BOLT_CSS styles them under any parent class/attribute.
  const BOLTS = [
    [{ left: "-7px", top: "16%" }, 10, 30, 3.1, 0], [{ right: "-7px", top: "40%" }, -12, 34, 3.7, 1.2],
    [{ left: "24%", top: "-16px" }, 64, 26, 2.9, 0.6], [{ right: "22%", top: "-16px" }, -60, 28, 3.4, 2.1],
    [{ left: "-6px", top: "66%" }, -8, 26, 4.1, 2.6], [{ right: "-6px", top: "78%" }, 14, 24, 3.3, 0.3],
  ];
  const BOLT_PATHS = ["M6 0 3 9 8 12 2 22 7 25 4 34", "M5 0 8 8 3 13 7 19 2 27 5 34", "M7 0 4 7 8 11 3 18 6 22 3 34"];
  function boltsInto(box, inside) {
    const NS = "http://www.w3.org/2000/svg";
    BOLTS.forEach(([pos, rot, len, d, dl], i) => {
      // inside: the card clips its overflow (profile), so the bolts sit just within its edges.
      if (inside) pos = Object.fromEntries(Object.entries(pos).map(([k, v]) => [k, v === "-16px" ? "-9px" : v.startsWith("-") ? "3px" : v]));
      const svg = document.createElementNS(NS, "svg");
      svg.setAttribute("viewBox", "0 0 10 34");
      svg.setAttribute("class", "kb");
      Object.assign(svg.style, pos, { height: `${len}px`, width: `${Math.round(len * 10 / 34)}px`, rotate: `${rot}deg`,
        animationDuration: `${d}s`, animationDelay: `${dl}s` });
      const p = document.createElementNS(NS, "path");
      p.setAttribute("d", BOLT_PATHS[i % BOLT_PATHS.length]);
      svg.append(p);
      box.append(svg);
    });
    return box;
  }
  const BOLT_CSS = (sel) => `
    ${sel} { position: absolute; inset: 0; pointer-events: none; z-index: 3; }
    ${sel} .kb { position: absolute; overflow: visible; opacity: 0; animation: keeBolt 3s linear infinite;
      filter: drop-shadow(0 0 2px #22d3ee) drop-shadow(0 0 6px rgba(14,165,201,.9)); }
    ${sel} .kb path { fill: none; stroke: #ecfeff; stroke-width: 1.4; stroke-linecap: round; stroke-linejoin: round; }
    @keyframes keeBolt { 0%, 78% { opacity: 0; } 80% { opacity: 1; } 83% { opacity: .15; } 86% { opacity: .95; } 92%, 100% { opacity: 0; } }
    @media (prefers-reduced-motion: reduce) { ${sel} .kb { animation: none; opacity: .5; } }`;
  // The tier mark next to a form number (leaderboard and match rows): Overperforming gets a gold
  // double chevron pulsing upward with a few very faint sparks; Strong form a single, slower chevron
  // running red to yellow. Returns the number wrapped with its mark, or the number alone.
  const TIER_CSS = `
    .hotv { position: relative; display: inline-flex; align-items: center; gap: 5px; cursor: help; }
    .hotv .spk { position: absolute; width: 2px; height: 2px; border-radius: 50%; background: #fde68a; pointer-events: none;
      box-shadow: 0 0 3px #fbbf24; opacity: 0; animation: lbTwinkle 2.8s ease-in-out infinite; }
    @keyframes lbTwinkle { 0%, 100% { opacity: 0; transform: scale(.5); } 50% { opacity: .35; transform: scale(1); } }
    .hotv svg { display: block; width: 9px; height: 11px; overflow: visible; }
    .hotv svg path { fill: none; stroke: #fbbf24; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round;
      opacity: .55; animation: lbChev 1.5s ease-in-out infinite; }
    .hotv svg path.b { animation-delay: .25s; }
    .hotv.warm svg { height: 7px; } .hotv.warm svg path { stroke: url(#keeWarm); opacity: .7; animation-duration: 2.2s; }
    .hotv svg path.c { animation-delay: .5s; }
    .hotv.ultra svg { height: 14px; } .hotv.ultra svg path { stroke: #22d3ee; animation-duration: 1.1s;
      filter: drop-shadow(0 0 2px rgba(34,211,238,.7)); }
    .hotv.ultra .spk { background: #cffafe; box-shadow: 0 0 3px #22d3ee; animation-duration: 1.9s; }
    @keyframes lbChev { 0%, 100% { opacity: .55; transform: translateY(1px); } 40% { opacity: 1; transform: translateY(-1px); } }
    @media (prefers-reduced-motion: reduce) { .hotv svg path { animation: none; opacity: 1; } .hotv .spk { animation: none; } }`;
  function tierMark(v, gap, elo, heat) {
    const tier = formTier(gap, elo, heat), hot = tier !== "warm";
    if (!tier) return v;
    const wrap = h("span", tier === "hot" ? "hotv" : "hotv " + tier);
    const NS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", CHEVRONS[tier][0]);
    if (!hot) {
      svg.innerHTML = '<defs><linearGradient id="keeWarm" gradientUnits="userSpaceOnUse" x1="0" y1="6.5" x2="0" y2="3">'
        + '<stop offset="0" stop-color="#ef4444"/><stop offset="1" stop-color="#fde047"/></linearGradient></defs>';
    }
    for (const [d, cls] of CHEVRONS[tier][1]) {
      const p = document.createElementNS(NS, "path");
      p.setAttribute("d", d);
      p.setAttribute("class", cls);
      svg.append(p);
    }
    wrap.append(v, svg);
    if (hot) for (const [top, left, delay] of [["-3px", "8%", 0], ["-2px", "62%", 1.1], ["calc(100% + 1px)", "30%", 0.5], ["calc(100% + 0px)", "85%", 1.7], ["40%", "-5px", 2.2]]) {
      const sp = h("span", "spk");
      Object.assign(sp.style, { top, left, animationDelay: `${delay}s` });
      wrap.append(sp);
    }
    wrap.title = tierWhy(gap, elo, heat);
    return wrap;
  }

  const RBOX = "data-kee-row";
  const RCSS = TIER_CSS + `
    :host { display: inline-flex; align-items: center; vertical-align: middle; font-family: inherit; }
    :host([data-kee-row="lv"]) { margin-left: 6px; }
    :host([data-kee-row="form"]) { margin: 0 0 0 3px; } /* tighter so Form and last-5 fit one line (v3.0.0) */
    .hx { --lc: #8a8b96; position: relative; width: 17px; height: 19px; flex: none; }
    .hx svg { display: block; width: 100%; height: 100%; }
    .hx path { fill: color-mix(in srgb, var(--lc) 18%, #111319); stroke: var(--lc); stroke-width: 3.5; }
    .f { --lc: #8a8b96; display: inline-flex; align-items: center; gap: 5px; padding: var(--kee-fpad, 2px 8px 2px 7px); border-radius: 6px; white-space: nowrap;
      background: none; /* no tint (v2.5.8) and no outline (v2.5.7) */
      border: 1px solid transparent; /* keeps the same size so the Form column stays aligned */
      font-size: 11px; font-weight: 600; color: #8a8b96; font-variant-numeric: tabular-nums; line-height: 1.5; }
    .f .fl { display: var(--kee-fl, inline); font-size: 8.5px; font-weight: 800; letter-spacing: .12em; text-transform: uppercase; color: color-mix(in srgb, var(--lc) 70%, #fff); }
    .f b { font-weight: 800; font-size: 13px; }
    .f .hx { width: 16px; height: 18px; margin: -1px 0 -1px -2px; } .f .u { color: #4ade80; } .f .d { color: #f87171; }
    .tr { font-weight: 800; font-size: 1.2em; line-height: 1; cursor: help; }
  `;
  // Last-30 HLTV average and how many games it covers, from one overview row. Once the match's
  // faded forms are in (v4.6.3, newest games count more, see M.fadeAvg) that replaces Karasu's flat
  // average for the form; Karasu's own Rating cell keeps showing its plain average.
  function rowStats(li) {
    const rating = parseFloat(li.querySelector(".match-overview__rating dd")?.textContent.replace(",", ".") || "");
    const hist = li.querySelector(".match-overview__history");
    const games = parseInt((hist?.getAttribute("aria-label") || hist?.title || "").match(/(\d+)\s+(?:completed\s+|rated\s+)?match/i)?.[1] ?? "", 10);
    return { rating: rating > 0 && rating < 5 ? rating : NaN, games };
  }
  // Put (or keep) one decoration of `kind` right after `anchor`; rebuilt only when `key` changes.
  function rowDeco(li, anchor, kind, key, build) {
    let host = li.querySelector(`[${RBOX}="${kind}"]`);
    if (host && host.dataset.key === key && host.previousElementSibling === anchor) return;
    host?.remove();
    host = document.createElement("span");
    host.setAttribute(RBOX, kind);
    host.dataset.key = key;
    const root = host.attachShadow({ mode: "open" });
    const style = document.createElement("style");
    style.textContent = RCSS;
    root.append(style, build());
    anchor.after(host);
  }
  // Colour Karasu's own last-30 stats in each row: Rating (shared HLTV tiers), Avg kills and Win rate.
  const TINT = { bad: "#f87171", "": "#ffffff", good: "#4ade80", gold: "#fbbf24" };
  const killsTone = (k) => (k <= 11 ? "bad" : k < 14 ? "" : k < 18 ? "good" : "gold");
  const winTone = (w) => (w < 45 ? "bad" : w > 55 ? "good" : "");
  function tintStats(li, on) {
    for (const dd of li.querySelectorAll(".match-overview__history dd")) {
      const label = dd.parentElement?.querySelector("dt")?.textContent.trim().toLowerCase() || "";
      const v = parseFloat(dd.textContent.replace(",", ".").replace(/[^\d.]/g, ""));
      if (label === "rating" || label === "adr") {
        if (dd.hasAttribute("data-kee-tint")) { dd.style.removeProperty("color"); dd.removeAttribute("data-kee-tint"); }
        if (label === "adr") markHltv(dd, NaN, on && v > 0 ? adrTier(v) : null);
        else markHltv(dd, on ? v : NaN);
        continue;
      }
      const tone = !on || !Number.isFinite(v) ? null
        : /avg\.?\s*kills/.test(label) ? killsTone(v)
        : /win\s*rate/.test(label) ? winTone(v) : null;
      if (tone === null) {
        if (dd.hasAttribute("data-kee-tint")) { dd.style.removeProperty("color"); dd.removeAttribute("data-kee-tint"); }
        continue;
      }
      if (dd.getAttribute("data-kee-tint") === tone) continue;
      dd.style.setProperty("color", TINT[tone], "important");
      dd.setAttribute("data-kee-tint", tone);
    }
  }

  // Karasu's own HLTV numbers outside the match rows: the profile's Recent matches Rating column
  // and its last-30 Rating tile. The site colours these itself; markHltv overrides with our tiers.
  function tintSiteRatings() {
    const num = (el) => parseFloat((el.firstChild?.nodeType === 3 ? el.firstChild.textContent : el.textContent).replace(",", "."));
    for (const sr of document.querySelectorAll(".profile-form-cell > .sr-only")) {
      if (sr.textContent.trim().toLowerCase() !== "rating") continue;
      const v = sr.parentElement.querySelector(".profile-form-cell-value");
      if (v) markHltv(v, num(v));
    }
    for (const dt of document.querySelectorAll(".profile-form-tile > dt")) {
      if (dt.textContent.trim().toLowerCase() !== "rating") continue;
      const dd = dt.parentElement.querySelector("dd");
      if (dd) markHltv(dd, num(dd));
    }
    for (const { cells } of ratingGrids()) for (const cell of cells) markHltv(cell, num(cell));
    // The match page's Match Stats scoreboard (v3.5.5): HLTV column = .match-scoreboard__rating with the
    // number in a .flip-stat (one span per character, coloured inline by the site).
    for (const r of document.querySelectorAll(".match-scoreboard__rating")) {
      const v = r.querySelector(".flip-stat") || r;
      markHltv(v, parseFloat(v.textContent.replace(",", ".")));
    }
  }
  // The profile's Matches tab (v3.5.4): a Tailwind grid table with an "HLTV Rating" header cell and no semantic classes.
  // Find the header grid, take that column's index, and take the same cell of every row grid that shares its grid-cols-[…] template.
  function* ratingGrids() {
    for (const hdr of document.querySelectorAll("div.grid")) {
      if (!hdr.textContent.includes("HLTV Rating")) continue;
      const idx = [...hdr.children].findIndex((c) => c.textContent.trim() === "HLTV Rating");
      const tok = [...hdr.classList].find((c) => c.startsWith("grid-cols-["));
      if (idx < 0 || !tok) continue;
      yield { cells: [...hdr.parentElement?.parentElement?.querySelectorAll("div.grid") || []]
        .filter((row) => row !== hdr && row.classList.contains(tok)).map((row) => row.children[idx])
        .filter((cell) => cell && /^\d+[.,]\d+$/.test(cell.textContent.trim())) };
    }
  }

  function decorateRows() {
    const rows = document.querySelectorAll("article.match-overview__team .match-overview__player, article.match-overview__team .match-overview__roster > li");
    if (!feat("featRows")) { document.querySelectorAll(`[${RBOX}]:not([${RBOX}^="lb"])`).forEach((x) => x.remove()); rows.forEach((li) => tintStats(li, false)); document.getElementById("kee-hide-strong")?.remove(); return; }
    if (!document.getElementById("kee-hide-strong")) {
      const st = document.createElement("style");
      st.id = "kee-hide-strong";
      st.textContent = ".match-overview__badge.is-strong, .match-overview__badge.is-mvp { display: none !important; }" + MVP_ROW_CSS;
      document.head.append(st);
    }
    for (const li of new Set(rows)) {
      tintStats(li, true);
      const elo = elosIn(li)[0];
      if (elo === undefined) continue;
      const { rating, games } = rowStats(li);
      // No rated games yet (v2.7.7): their form is just their Elo, with their real level and no tier.
      const hasForm = Number.isFinite(rating);
      const pn = li.querySelector(".match-overview__player-name")?.textContent.trim();
      if (hasForm && pn) seeForm(lineupInfo(pn)?.steam, pn, elo, rating, games);
      const fe = hasForm ? Math.max(0, Math.round(M.formElo(elo, rating, games))) : elo;
      // The badge is the level their form Elo would be (their real level if there's no rating).
      const lv = M.level(fe);
      const name = li.querySelector(".match-overview__player-name");
      const rank = li.querySelector(".match-overview__rank");
      // With a form pill the badge sits inside it, in front of "FORM"; otherwise after the name.
      const inPill = !!rank;
      if (inPill) li.querySelector(`[${RBOX}="lv"]`)?.remove();
      else if (name) rowDeco(li, name, "lv", lv.label, () => {
        const x = h("span", "hx");
        x.style.setProperty("--lc", lv.color);
        x.title = hasForm ? `Form level: ${lv.label} (form ${fe.toLocaleString()}, real ${M.level(elo).label})` : `${lv.label} · ${elo.toLocaleString()} Elo`;
        x.append(hexSvg(lv, 22));
        return x;
      });
      rowTier(li, hasForm ? fe - elo : 0, rating, games, elo, null);
      if (!rank) { li.querySelector(`[${RBOX}="form"]`)?.remove(); continue; }
      // No trend arrow in the match room (v4.6.4, Miroslav): just the form level and number.
      rowDeco(li, rank, "form", `${fe}|${elo}|${hasForm}`, () => {
        const f = h("span", "f");
        f.style.setProperty("--lc", M.level(fe).color);
        const x = h("span", "hx");
        x.style.setProperty("--lc", lv.color);
        x.title = `Form level: ${lv.label} (real ${M.level(elo).label})`;
        x.append(hexSvg(lv, 22));
        const v = h("b", "", fe.toLocaleString());
        v.style.color = M.level(fe).color;
        // No chevrons here any more (v3.2.0): the tier is a text pill after the name instead.
        f.append(x, h("span", "fl", "Form"), v);
        if (!hasForm) { f.title = `No rated games yet, so form = their Elo (${elo.toLocaleString()}) · ${lv.label}`; return f; }
        f.title = formPlain(elo, fe, rating, games);
        return f;
      });
    }
    decorateMvp(rows);
    decorateXp(rows);
    decorateRowRoles(rows);
    decorateLeft(rows);
    watchTeams();
    fitNamesSoon();
  }

  // ---------- Karasu's "Left match" pill, compact (v5.8.5) ----------
  // Karasu puts a wide red "Left match" pill on the name line of a player who abandoned the match.
  // Next to our Verified / PC checked / tier pills it pushed the match room name line over the
  // Role tile, and on the Match Stats scoreboard over the role pill. It now
  // reads "ABANDONED" (v5.8.6; "LEFT" in v5.8.5), same red, and both name lines may shrink (the name
  // truncates) instead of running over their neighbours.
  const LEFT_CSS = `
    [data-kee-left] { font-size: 0 !important; padding: 1px 4px !important; line-height: 1 !important; cursor: help; flex: none !important; }
    html[data-kee-rows-on] .match-overview__name > [data-kee-left="row"] { display: none !important; } /* v5.8.8: shown under the row instead */
    [data-kee-left]::after { content: "ABANDONED"; font-size: 8.5px; font-weight: 800; letter-spacing: .1em; line-height: 1; }
    .match-overview__name { max-width: calc(100% - var(--kee-fcw, 0px)); }
    .match-overview__name[data-kee-close] { gap: 2px; }
    .match-overview__name > .match-overview__player-name { min-width: 3ch; flex-shrink: 1; }
    .match-overview__name > [data-kee-row="tier"] { position: relative; z-index: 5; } /* its hover label overlays, it never pushes */
    .match-scoreboard-row .match-player-compact > div:has([data-kee-left]),
    .match-scoreboard-row .match-player-compact .text-left > div:has(> [data-kee-left]),
    .match-scoreboard-row .match-player-compact .text-left > div:has(> [data-kee-left]) > div { min-width: 0; }
    .match-scoreboard-row .match-player-compact .text-left > div:has(> [data-kee-left]) > div > button { min-width: 3ch; }
  `;
  function compactLeftPills() {
    if (!document.getElementById("kee-left-css")) {
      const st = document.createElement("style");
      st.id = "kee-left-css";
      st.textContent = LEFT_CSS;
      document.head.append(st);
    }
    for (const sp of document.querySelectorAll(".match-overview__name > span.text-destructive:not([data-kee-left]), .match-scoreboard-row span.text-destructive:not([data-kee-left])")) {
      if (sp.textContent.trim().toLowerCase() !== "left match") continue;
      sp.setAttribute("data-kee-left", sp.closest(".match-overview__name") ? "row" : "");
      sp.title = "Abandoned: this player left the match";
    }
    // v5.8.8: with "Match rows" on, the match room's pill is hidden and ABANDONED sits on the
    // its own line under the row (decorateLeft), so the badges keep their words.
    const rowsOn = feat("featRows");
    if (rowsOn !== document.documentElement.hasAttribute("data-kee-rows-on")) document.documentElement.toggleAttribute("data-kee-rows-on", rowsOn);
    fitNameLines();
  }
  // v7.6.1: the name line must hold the name, the flag and up to six badges beside the Role tile. When they don't all fit
  // (lobby chat open, small window), the badges give way before the name does: Verified / PC checked go icon-only
  // first, then the MVP pill keeps only its trophy, then the gaps close up. Hover still explains each one. Everything
  // comes back as soon as there is room. Widths are worked out from the text, not from a badge that is still sliding.
  const NAME_WANT = 120; // px: a longer name may be cut with "…" before the badges lose their words
  function fitNameLines() {
    if (!alive()) return;
    const rowsOn = feat("featRows");
    for (const line of document.querySelectorAll("article.match-overview__team .match-overview__name")) {
      const btn = line.querySelector(".match-overview__player-name");
      if (!btn || !line.clientWidth) continue;
      const vb = line.querySelector(`:scope > [${RBOX}="vb"]`), mvp = line.querySelector(`:scope > [${RBOX}="mvp"]`);
      const set = (el, name, on) => { if (el && el.hasAttribute(name) !== on) el.toggleAttribute(name, on); };
      const shortMvp = !!mvp?.hasAttribute("data-short");
      if (shortMvp) mvp.removeAttribute("data-short");
      const mvpW = mvp ? mvp.getBoundingClientRect().width : 0;
      const pills = vb ? [...vb.shadowRoot.querySelectorAll(".kp")] : [];
      const vbShort = pills.length * 20 + Math.max(0, pills.length - 1) * 4;
      const vbFull = vbShort + pills.reduce((t, x) => t + x.querySelector(".lb").scrollWidth + 5, 0);
      const others = [...line.children].filter((c) => c !== btn && c !== vb && c !== mvp && c.getBoundingClientRect().width);
      const n = others.length + (vb ? 1 : 0) + (mvp ? 1 : 0);
      const gap = 6;
      const base = Math.min(btn.scrollWidth, NAME_WANT) + n * gap + [...others, vb, mvp].reduce((t, c) => {
        if (!c) return t;
        const cs = getComputedStyle(c);
        return t + (c === vb || c === mvp ? 0 : c.getBoundingClientRect().width) + (parseFloat(cs.marginLeft) || 0) + (parseFloat(cs.marginRight) || 0);
      }, 0);
      const room = line.clientWidth + 0.5;
      // v5.8.6: always icon-only on a row whose "Left match" pill is still on the name line.
      const left = !rowsOn && !!line.querySelector(":scope > [data-kee-left]");
      const s1 = left || base + vbFull + mvpW > room;
      const s2 = s1 && base + vbShort + mvpW > room;
      const s3 = s2 && base + vbShort + (mvp ? 18 : 0) > room;
      set(vb, "data-short", s1);
      set(mvp, "data-short", s2);
      set(line, "data-kee-close", s3);
      if (line.style.getPropertyValue("--kee-nw")) xpBrushWidth(line, btn);
    }
  }
  let fitAsked = false;
  // One fit per frame however many badges arrive.
  function fitNamesSoon() {
    if (fitAsked) return;
    fitAsked = true;
    requestAnimationFrame(() => { fitAsked = false; fitNameLines(); });
  }

  // ---------- Our form tier as a text pill after the name (v5.8.5) ----------
  // Replaces Karasu's own "Strong form" trend icon (hidden in decorateRows): "Strong form" (+250), "Unstoppable" (+660) or
  // "Overperforming" (+450), styled like the tags on the profile Plays like card.
  const TIERCSS = `
    :host { display: inline-flex; align-items: center; flex: none; font-family: inherit; }
    .t { display: inline-flex; align-items: center; height: 18px; box-sizing: border-box; padding: 0 4px; border-radius: 4px;
      font-size: 8.5px; font-weight: 800; letter-spacing: .1em; text-transform: uppercase; line-height: 1; white-space: nowrap; cursor: help;
      background: transparent; transition: background-color .2s ease, padding .25s ease; }
    .t svg { display: block; width: 9px; height: 11px; flex: none; overflow: visible; }
    .t svg path { fill: none; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; animation: lbChev 1.5s ease-in-out infinite; }
    .t svg path.b { animation-delay: .25s; }
    @keyframes lbChev { 0%, 100% { opacity: .55; transform: translateY(1px); } 40% { opacity: 1; transform: translateY(-1px); } }
    /* At rest just the animated chevron, like the leaderboard (v3.2.3); on hover it becomes the
       Strong form / Overperforming tag and the words slide out. */
    .t .lbl { display: inline-block; max-width: 0; opacity: 0; overflow: hidden; margin-left: 0;
      transition: max-width .25s ease, opacity .2s ease, margin-left .25s ease; }
    .t:hover { padding: 0 6px 0 5px; }
    .t:hover .lbl { max-width: 120px; opacity: 1; margin-left: 5px; }
    .t:hover svg path { animation: none; opacity: 1; transform: none; stroke: currentColor; }
    .warm svg { height: 7px; } .warm svg path { stroke: url(#keeWarmT); animation-duration: 2.2s; }
    .warm:hover { color: #fff; background: linear-gradient(180deg, #dc2626, #b91c1c); box-shadow: inset 0 0 0 1px rgba(254,202,202,.25); }
    .hot svg path { stroke: #fbbf24; }
    .t svg path.c { animation-delay: .5s; }
    .ultra svg { height: 14px; } .ultra svg path { stroke: #22d3ee; animation-duration: 1.1s; filter: drop-shadow(0 0 2px rgba(34,211,238,.7)); }
    .ultra:hover { color: #021a20; background: linear-gradient(90deg, #0ea5c9, #cffafe, #0ea5c9); background-size: 200% 100%;
      animation: hotShine 1.6s linear infinite; box-shadow: 0 0 8px rgba(34,211,238,.45); }
    .ultra:hover svg path { filter: none; }
    .hot:hover { color: #1a1205; background: linear-gradient(90deg, #f59e0b, #fde68a, #f59e0b); background-size: 200% 100%;
      animation: hotShine 2.2s linear infinite; }
    @keyframes hotShine { to { background-position: -200% 0; } }
    @media (prefers-reduced-motion: reduce) { .t, .t svg path { animation: none !important; } .t, .t .lbl { transition: none; } }
  `;
  function rowTier(li, gap, rating, games, elo, heat) {
    const nameRow = li.querySelector(".match-overview__name");
    const tier = formTier(gap, elo, heat);
    let host = li.querySelector(`[${RBOX}="tier"]`);
    if (!nameRow || !tier) { host?.remove(); return; }
    const key = `${tier}|${gap}`;
    // Always last on the name line, where Karasu's own Strong form icon sat.
    if (host && host.dataset.key === key && host.parentElement === nameRow && !host.nextElementSibling) return;
    host?.remove();
    host = document.createElement("span");
    host.setAttribute(RBOX, "tier");
    host.dataset.key = key;
    const root = host.attachShadow({ mode: "open" });
    const st = document.createElement("style");
    st.textContent = TIERCSS;
    const hot = tier !== "warm";
    const t = h("span", "t " + tier);
    const NS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", CHEVRONS[tier][0]);
    if (!hot) {
      svg.innerHTML = '<defs><linearGradient id="keeWarmT" gradientUnits="userSpaceOnUse" x1="0" y1="6.5" x2="0" y2="3">'
        + '<stop offset="0" stop-color="#ef4444"/><stop offset="1" stop-color="#fde047"/></linearGradient></defs>';
    }
    for (const [d, cls] of CHEVRONS[tier][1]) {
      const p = document.createElementNS(NS, "path");
      p.setAttribute("d", d);
      p.setAttribute("class", cls);
      svg.append(p);
    }
    t.append(svg, h("span", "lbl", TIER_NAME[tier]));
    t.title = tierWhy(gap, elo, heat)
      + (Number.isFinite(rating) ? ` (${rating.toFixed(2)} HLTV average${Number.isFinite(games) ? ` over their last ${games} game${games === 1 ? "" : "s"}` : ""})` : "");
    root.append(st, t);
    nameRow.append(host);
  }

  // ---------- MVP (v3.2.1) ----------
  // Karasu marks the MVP row with li.is-mvp and a small amber "MVP" icon (hidden in decorateRows).
  // Ours is a cyan pill (Ultimate level colour, v3.2.2) with that player's HLTV rating for this match (rounds-weighted over its maps,
  // one request per match), and the whole row gets a faint cyan edge and glow.
  const MVP_ROW_CSS = `
    .match-overview__player.is-mvp { isolation: isolate; }
    /* The fill lines up with a premade frame (3px in, 10px corners) so there's no double edge, and
       the running light sits just inside the frame's line, leaving the row's content its room (v3.2.5). */
    .match-overview__player.is-mvp::after { content: ""; position: absolute; inset: 3px; z-index: -1; pointer-events: none; border-radius: 10px;
      /* v4.6.1 (Miroslav): gold and cyan shimmer. A wide gold/cyan gradient drifts slowly to and fro. */
      background: linear-gradient(100deg, rgba(251,191,36,.30), rgba(14,165,201,.24) 22%, rgba(251,191,36,.14) 44%, rgba(14,165,201,.10) 66%, rgba(251,191,36,.05) 84%, rgba(14,165,201,.02));
      background-size: 220% 100%;
      box-shadow: inset 20px 0 24px -16px rgba(251,191,36,.55);
      animation: keeMvpGlow 3.2s ease-in-out infinite, keeMvpShimmer 7s ease-in-out infinite alternate; }
    @keyframes keeMvpGlow { 0%, 100% { opacity: .85; } 50% { opacity: 1; } }
    @keyframes keeMvpShimmer { from { background-position: 0% 0; } to { background-position: 100% 0; } }
    /* A light running round the row's border (v3.2.4), like the Overperforming card's ring. */
    @property --kee-mvp-a { syntax: "<angle>"; inherits: false; initial-value: 0deg; }
    .match-overview__player.is-mvp::before { content: ""; position: absolute; inset: 4.5px; z-index: 1; pointer-events: none; border-radius: 8.5px;
      padding: 1.5px; box-sizing: border-box;
      background: conic-gradient(from var(--kee-mvp-a), rgba(34,211,238,.26) 0 12%, rgba(251,191,36,.75) 22%, #fde68a 28%, #fff 29%, rgba(251,191,36,.26) 37% 62%, rgba(34,211,238,.75) 72%, #a5f3fc 78%, #fff 79%, rgba(34,211,238,.26) 87%);
      -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0); -webkit-mask-composite: xor;
      mask: linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0);
      filter: drop-shadow(0 0 3px rgba(251,191,36,.45)) drop-shadow(0 0 3px rgba(34,211,238,.45)); animation: keeMvpSpin 3.2s linear infinite; }
    @keyframes keeMvpSpin { to { --kee-mvp-a: 360deg; } }
    @media (prefers-reduced-motion: reduce) { .match-overview__player.is-mvp::after, .match-overview__player.is-mvp::before { animation: none; } }`;
  const MVPCSS = `
    :host { display: inline-flex; align-items: center; flex: none; font-family: inherit; }
    .m { display: inline-flex; align-items: center; gap: 4px; height: 18px; box-sizing: border-box; padding: 0 6px 0 5px; border-radius: 4px;
      font-size: 8.5px; font-weight: 800; letter-spacing: .1em; text-transform: uppercase; line-height: 1; white-space: nowrap; cursor: help;
      /* v4.6.1 (Miroslav): gold pill with a soft cyan/white shine sweeping across it. */
      color: #2a1700; background: linear-gradient(105deg, transparent 38%, rgba(165,243,252,.55) 46%, rgba(255,255,255,.85) 50%, rgba(165,243,252,.55) 54%, transparent 62%) 150% 0 / 250% 100% no-repeat, linear-gradient(180deg, #fde68a, #f59e0b);
      box-shadow: 0 0 8px rgba(251,191,36,.35), 0 0 10px rgba(34,211,238,.2), inset 0 0 0 1px rgba(255,255,255,.35);
      animation: keeMvpPill 3.2s ease-in-out infinite; }
    @keyframes keeMvpPill { 0% { background-position: 150% 0, 0 0; } 60%, 100% { background-position: -50% 0, 0 0; } }
    @media (prefers-reduced-motion: reduce) { .m { animation: none; } }
    .m svg { width: 10px; height: 10px; flex: none; }
    .m b { font-size: 10px; letter-spacing: 0; font-variant-numeric: tabular-nums; padding-left: 4px; border-left: 1px solid rgba(42,23,0,.3); }
    :host([data-short]) .m { padding: 0 4px; }
    :host([data-short]) :is(.w, b) { display: none; }
  `;
  const TROPHY_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6M18 9h1.5a2.5 2.5 0 0 0 0-5H18M4 22h16M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 17.75 7 20 7 22M14 14.66V17c0 .55.47.98.97 1.21C16.15 17.75 17 20 17 22M18 2H6v7a6 6 0 0 0 12 0V2Z"/></svg>';
  function decorateMvp(rows) {
    for (const li of new Set(rows)) {
      let host = li.querySelector(`[${RBOX}="mvp"]`);
      const nameRow = li.querySelector(".match-overview__name");
      if (!li.classList.contains("is-mvp") || !nameRow) { host?.remove(); continue; }
      // Last on the name line (only our tier pill may follow it).
      const nx = host?.nextElementSibling;
      if (host && host.parentElement === nameRow && (!nx || nx.getAttribute(RBOX) === "tier")) continue;
      host?.remove();
      host = document.createElement("span");
      host.setAttribute(RBOX, "mvp");
      const root = host.attachShadow({ mode: "open" });
      const st = document.createElement("style");
      st.textContent = MVPCSS;
      const m = h("span", "m");
      m.innerHTML = TROPHY_SVG;
      m.append(h("span", "w", "MVP"));
      m.title = "MVP: the best scoreboard rating on the server (Karasu's pick, from KAST, kills, deaths, assists and damage)";
      root.append(st, m);
      const tierHost = nameRow.querySelector(`:scope > [${RBOX}="tier"]`);
      if (tierHost) tierHost.before(host); else nameRow.append(host);
    }
  }

  // ---------- Karasu XP levels (v6.8.6 hover card frame, v6.8.7 match room) ----------
  // v6.8.6: the hover card's frame is in the player's Karasu XP level colour (Progression update, 2026-12-21).
  // Karasu's public REST endpoint gives anyone's level ({ level, equippedTitle, medals }); the colours are
  // Karasu's own table (it changes every 50 levels) and level 1000 gets its turning rainbow ring.
  // Level 0 (no XP yet this year) keeps the plain frame. Miroslav: colour only, no XP text on the card.
  const XP_MAX = 1000;
  const XP_STEP = 600; // XP per level
  const XP_WAIT = 2 * 60e3; // how long the Last match strip waits for a game's XP
  const XP_MIN = 21; // v6.9.7 (Miroslav): low levels get no frame, ring, brush or coloured name, like level 0; v7.0.0: 1–20 (was 1–49)

  // 950–999: the Ultimate level cyan (rgb 14 165 201) instead of Karasu's near-white #eef2ff (v6.9.5, Miroslav).
  const XP_COLOURS = [[0, "#7d8590"], [50, "#b8c2cc"], [100, "#5fbf7a"], [150, "#2fbfa0"], [200, "#22b8c9"], [250, "#3fa9f0"],
    [300, "#5e98d9"], [350, "#4b69ff"], [400, "#6c5cff"], [450, "#8847ff"], [500, "#b03cf0"], [550, "#d32ce6"], [600, "#e83aa8"],
    [650, "#f0466e"], [700, "#eb4b4b"], [750, "#f0703a"], [800, "#f5992e"], [850, "#e4ae39"], [900, "#ffd75e"], [950, "#0ea5c9"], [1000, "#ffd75e"]];
  const xpColour = (lv) => { let c = XP_COLOURS[0][1]; for (const [at, col] of XP_COLOURS) if (lv >= at) c = col; return c; };
  // Your XP this year from the API's /me answer: { level, xp (all of it) }, or null (only the key's owner gets it).
  function xpOf(d) {
    const p = d?.progress, lv = Number(p?.level), xp = Number(p?.xp);
    return p && Number.isFinite(lv) && p.level != null ? { level: lv, xp: Number.isFinite(xp) && p.xp != null ? xp : null } : null;
  }
  const xpCache = new Map(); // Steam ID -> level, or null while loading
  // "XP rank visuals" switch (featXp, v7.2.6, on by default): off = no level to draw from, so every XP visual clears
  // itself, and no request. Not part of it: the Karasu+ moment, which needs your own level (own = ask for it anyway).
  function xpLevel(steam, own) {
    if (!steam) return undefined;
    const lv = xpCache.get(String(steam)), on = feat("featXp");
    if (lv === undefined && (on || own) && String(steam) === me17()) loadXp(String(steam));
    return on ? lv : undefined;
  }
  async function loadXp(steam, re) {
    if (noApi()) return false;
    if (!re && xpCache.has(steam)) return;
    if (!re) xpCache.set(steam, null);
    try {
      const lv = xpOf(await getPlayer(steam, { ttl: TTL.live, fresh: () => loadXp(steam, true) }))?.level;
      xpCache.set(steam, Number.isFinite(lv) ? lv : 0);
      if (alive()) { decorateXp(); decorateXpProfile(); decorateQueueXp(); decorateFan(); }
    } catch { if (!re) setTimeout(() => xpCache.delete(steam), 60000); }
  }
  // v6.9.2 (Miroslav): Karasu+ players keep their own avatar border, so their NAME takes the XP colour
  // instead, with a 1px dark outline so it can't blend in (v6.9.4, Miroslav: white outlines looked odd).
  // Level 1000: rainbow name. Used in the match room and on the queue page party cards.
  const XP_NAME_CSS = `
    [data-kee-xpname] { color: var(--kee-xc) !important; -webkit-text-fill-color: var(--kee-xc) !important;
      filter: drop-shadow(1px 0 0 var(--kee-xo)) drop-shadow(-1px 0 0 var(--kee-xo)) drop-shadow(0 1px 0 var(--kee-xo)) drop-shadow(0 -1px 0 var(--kee-xo))
      drop-shadow(0 0 6px color-mix(in srgb, var(--kee-xc) 55%, transparent)); }
    /* v7.2.9 (Miroslav): Karasu+ below level 100: slight glow, cyan from 50, gold (v7.3.1) from 25. The repeated attribute outranks the match room's own glow rule. */
    [data-kee-xpname="low"][data-kee-xpname][data-kee-xpname] { filter: drop-shadow(1px 0 0 #000) drop-shadow(-1px 0 0 #000) drop-shadow(0 1px 0 #000) drop-shadow(0 -1px 0 #000)
      drop-shadow(0 0 5px rgba(34, 211, 238, .7)) !important; }
    [data-kee-xpname="lowgold"][data-kee-xpname][data-kee-xpname] { filter: drop-shadow(1px 0 0 #000) drop-shadow(-1px 0 0 #000) drop-shadow(0 1px 0 #000) drop-shadow(0 -1px 0 #000)
      drop-shadow(0 0 5px rgba(251, 191, 36, .7)) !important; }
    /* v7.0.3 (Miroslav): 900–949 and 950–999 get the HLTV gold / Ultimate cyan shimmer text (same gradients as [data-kee-hl]). */
    [data-kee-xpname="gold"] { background: linear-gradient(90deg, #fbbf24, #fff7d6, #fbbf24) 0 0 / 200% 100% !important; -webkit-background-clip: text !important;
      background-clip: text !important; -webkit-text-fill-color: transparent !important; color: transparent !important; }
    [data-kee-xpname="ult"] { background: linear-gradient(90deg, #06b6d4 0%, #22d3ee 30%, #a5f3fc 50%, #22d3ee 70%, #06b6d4 100%) !important; -webkit-background-clip: text !important;
      background-clip: text !important; -webkit-text-fill-color: transparent !important; color: transparent !important; }
    /* v7.3.2 (Miroslav): the rainbow name glows on the queue page too, in the match room's purple. */
    [data-kee-xpname="max"][data-kee-xpname] { filter: drop-shadow(1px 0 0 #000) drop-shadow(-1px 0 0 #000) drop-shadow(0 1px 0 #000) drop-shadow(0 -1px 0 #000)
      drop-shadow(0 0 6px rgba(136, 71, 255, .5)); }
    /* v7.0.3 (Miroslav): the level 1000 rainbow drifts through the name (Mute animations / Performance mode stop it). */
    /* v7.3.5 (Miroslav): one whole rainbow always fits the name, short or long (one loop in 4 s since v7.3.6; 8 s felt too slow): the gradient holds two, at twice the text's width, and slides
       by one. Queue cards put the name in a span inside a full-width block, so there the span carries it (the block keeps the glow). */
    @keyframes keeXpRain { from { background-position: 100% 0; } to { background-position: 0 0; } }
    [data-kee-xpname="max"], [data-kee-xpname="max"] > span:only-child { animation: keeXpRain 4s linear infinite; background: linear-gradient(90deg,
      #22d3ee, #8847ff, #d32ce6, #eb4b4b, #e4ae39, #22d3ee, #8847ff, #d32ce6, #eb4b4b, #e4ae39, #22d3ee) 0 0 / 200% 100% repeat-x; -webkit-background-clip: text !important;
      background-clip: text !important; -webkit-text-fill-color: transparent !important; color: transparent !important; }
    [data-kee-xpname="max"]:has(> span:only-child) { animation: none; background: none; }
    @media (prefers-reduced-motion: reduce) { [data-kee-xpname="max"], [data-kee-xpname="max"] > span:only-child { animation: none !important; } }`;
  // Karasu+ players below XP level 100 (Karasu's grey / white steps) keep a white name with a slight glow (v7.2.9;
  // steps v7.3.1, Miroslav): 0–24 none, 25–49 gold, 50–99 cyan. Everyone else's visuals start at XP_MIN.
  const KP_MIN = 25, KP_CYAN = 50, KP_LOW = 100;
  const xpMin = (plus) => (plus ? KP_MIN : XP_MIN);
  function xpName(el, lv, on) {
    if (!el) return;
    const v = on ? (lv >= XP_MAX ? "max" : lv >= 950 ? "ult" : lv >= 900 ? "gold" : lv < KP_CYAN ? "lowgold" : lv < KP_LOW ? "low" : "on") : null;
    if (!v) { if (el.hasAttribute("data-kee-xpname")) { el.removeAttribute("data-kee-xpname"); el.style.removeProperty("--kee-xo"); el.style.removeProperty("--kee-xc"); } return; }
    const col = v === "low" || v === "lowgold" ? "#fff" : xpColour(lv), o = "#000";
    if (el.getAttribute("data-kee-xpname") !== v) el.setAttribute("data-kee-xpname", v);
    if (el.style.getPropertyValue("--kee-xc") !== col) el.style.setProperty("--kee-xc", col);
    if (el.style.getPropertyValue("--kee-xo") !== o) el.style.setProperty("--kee-xo", o);
  }
  // v6.8.7 (Miroslav picked A + glow): in the match room every player's avatar gets a ring in their XP
  // level colour (level 1000: Karasu's turning rainbow ring), except Karasu+ avatars, which keep their own
  // cosmetic border; and every name gets a soft glow behind it in the same colour. Level 0: nothing.
  // A rough brush stroke (drawn for this, 400x100, stretched to the name) used as a mask.
  const XP_BRUSH = "data:image/svg+xml," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 100" preserveAspectRatio="none"><path d="M20.0 29.7 L26.0 25.1 L32.0 19.2 L38.0 23.0 L44.0 24.2 L50.0 15.6 L56.0 17.7 L62.0 15.3 L68.0 17.7 L74.0 17.0 L80.0 18.8 L86.0 16.5 L92.0 19.3 L98.0 19.0 L104.0 20.0 L110.0 15.4 L116.0 20.1 L122.0 15.4 L128.0 14.2 L134.0 15.9 L140.0 20.4 L146.0 17.8 L152.0 14.4 L158.0 15.8 L164.0 21.5 L170.0 22.6 L176.0 20.7 L182.0 10.0 L188.0 9.2 L194.0 16.1 L200.0 18.1 L206.0 22.0 L212.0 18.1 L218.0 21.7 L224.0 16.1 L230.0 20.1 L236.0 19.1 L242.0 21.8 L248.0 18.0 L254.0 17.5 L260.0 18.4 L266.0 11.8 L272.0 21.0 L278.0 19.9 L284.0 19.9 L290.0 17.3 L296.0 17.6 L302.0 16.0 L308.0 20.9 L314.0 19.3 L320.0 20.4 L326.0 15.9 L332.0 16.1 L338.0 16.5 L344.0 16.8 L350.0 16.6 L356.0 20.1 L362.0 23.5 L368.0 24.6 L374.0 31.0 L380.0 34.2 L388.0 23.9 L385.6 27.4 L392.8 28.6 L385.9 32.1 L386.9 37.3 L381.5 40.8 L390.1 43.1 L379.6 46.6 L397.0 49.3 L378.2 52.8 L391.9 57.2 L378.1 60.7 L395.2 63.3 L382.1 66.8 L401.7 69.3 L384.3 72.8 L385.9 79.9 L380.1 83.4 L380.0 67.9 L374.0 70.1 L368.0 70.6 L362.0 74.9 L356.0 78.4 L350.0 83.9 L344.0 81.9 L338.0 82.5 L332.0 79.9 L326.0 84.7 L320.0 84.6 L314.0 83.4 L308.0 81.7 L302.0 91.3 L296.0 81.8 L290.0 85.8 L284.0 81.1 L278.0 85.6 L272.0 83.1 L266.0 85.6 L260.0 86.3 L254.0 84.5 L248.0 78.9 L242.0 85.3 L236.0 89.0 L230.0 88.8 L224.0 86.4 L218.0 81.5 L212.0 81.9 L206.0 80.8 L200.0 81.3 L194.0 83.5 L188.0 81.2 L182.0 81.5 L176.0 87.1 L170.0 85.1 L164.0 83.5 L158.0 82.6 L152.0 83.8 L146.0 84.2 L140.0 81.8 L134.0 83.3 L128.0 82.3 L122.0 77.6 L116.0 82.1 L110.0 83.5 L104.0 82.4 L98.0 82.9 L92.0 84.5 L86.0 79.4 L80.0 86.4 L74.0 82.1 L68.0 80.6 L62.0 81.2 L56.0 78.5 L50.0 79.4 L44.0 75.2 L38.0 76.3 L32.0 73.7 L26.0 67.1 L20.0 64.3 L14.9 82.1 L13.4 78.6 L16.3 76.1 L13.2 72.6 L15.7 65.8 L3.9 62.3 L20.1 60.3 L14.7 56.8 L21.0 54.9 L13.5 51.4 L14.5 45.5 L5.9 42.0 L14.5 40.3 L0.2 36.8 L14.5 32.6 L7.4 29.1 L18.4 25.5 L3.5 22.0Z"/><circle cx="29.6" cy="15.3" r="1.9"/><circle cx="329.3" cy="95.4" r="1.0"/><circle cx="355.1" cy="12.8" r="1.2"/><circle cx="310.8" cy="94.7" r="2.1"/><circle cx="249.7" cy="15.6" r="0.9"/><circle cx="334.2" cy="88.1" r="2.1"/><circle cx="114.1" cy="7.6" r="2.1"/><circle cx="373.6" cy="86.2" r="1.7"/><circle cx="211.5" cy="8.5" r="1.2"/><circle cx="312.4" cy="17.9" r="1.8"/><circle cx="218.9" cy="89.7" r="0.9"/><circle cx="318.0" cy="89.9" r="2.2"/><circle cx="128.9" cy="8.6" r="2.0"/><circle cx="276.5" cy="88.9" r="2.2"/><circle cx="324.7" cy="91.5" r="1.4"/><circle cx="35.5" cy="88.6" r="1.6"/><circle cx="271.3" cy="86.2" r="1.4"/><circle cx="112.4" cy="95.7" r="1.1"/><circle cx="372.3" cy="9.7" r="1.3"/><circle cx="46.0" cy="9.3" r="1.5"/><circle cx="16.8" cy="85.1" r="1.6"/><circle cx="160.8" cy="9.6" r="1.6"/></svg>`);
  const XP_ROW_CSS = `
    @property --kee-xs { syntax: "<angle>"; inherits: false; initial-value: 0deg; }
    [data-kee-xp] .match-overview__avatar[data-kee-xpring] { border-color: transparent !important;
      box-shadow: 0 0 0 2px var(--kee-xc), 0 0 10px color-mix(in srgb, var(--kee-xc) 45%, transparent); }
    [data-kee-xp] .match-overview__avatar[data-kee-xpring="max"] { position: relative; box-shadow: 0 0 12px #e4ae3966, 0 0 18px #8847ff44; }
    [data-kee-xp] .match-overview__avatar[data-kee-xpring="max"]::before { content: ""; position: absolute; inset: -3px; z-index: 2; border-radius: 10px;
      padding: 2px; pointer-events: none; animation: kee-xspin 6s linear infinite;
      background: conic-gradient(from var(--kee-xs), #22d3ee, #8847ff, #d32ce6, #eb4b4b, #e4ae39, #22d3ee);
      -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0); -webkit-mask-composite: xor;
      mask: linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0); }
    @keyframes kee-xspin { to { --kee-xs: 360deg; } }
    @media (prefers-reduced-motion: reduce) { [data-kee-xpring="max"]::before { animation: none !important; } }
    [data-kee-xp] .match-overview__name { position: relative; isolation: isolate; }
    /* v6.9.6 (Miroslav picked B): a brush stroke in the XP colour at 60% behind the name instead of the soft glow. */
    [data-kee-xp] .match-overview__name::before { content: ""; position: absolute; z-index: -1; pointer-events: none; left: -6px; top: -4px; bottom: -4px;
      width: calc(var(--kee-nw, 60px) + 18px); background: var(--kee-xc); opacity: .6; transform: rotate(-1.5deg);
      -webkit-mask: url("${XP_BRUSH}") center / 100% 100% no-repeat; mask: url("${XP_BRUSH}") center / 100% 100% no-repeat; }
    [data-kee-xp="1000"] .match-overview__name::before { background: linear-gradient(90deg, #22d3ee, #8847ff, #d32ce6, #eb4b4b, #e4ae39); }
    /* v7.2.1 (Miroslav): Karasu+ players get no brush; their name is in the XP colour (dark outline) with a faint glow instead. */
    [data-kee-xpplus] .match-overview__name::before { display: none; }
    [data-kee-xpplus] .match-overview__player-name[data-kee-xpname] { filter: drop-shadow(1px 0 0 #000) drop-shadow(-1px 0 0 #000) drop-shadow(0 1px 0 #000) drop-shadow(0 -1px 0 #000)
      drop-shadow(0 0 6px color-mix(in srgb, var(--kee-xc) 55%, transparent)) !important; }
    [data-kee-xpplus][data-kee-xp="1000"] .match-overview__player-name[data-kee-xpname] { filter: drop-shadow(1px 0 0 #000) drop-shadow(-1px 0 0 #000) drop-shadow(0 1px 0 #000) drop-shadow(0 -1px 0 #000)
      drop-shadow(0 0 6px rgba(136, 71, 255, .5)) !important; }
    [data-kee-xp] .match-overview__player-name { filter: drop-shadow(0 1px 1px rgba(0,0,0,.6)); }${XP_NAME_CSS}`;
  // Karasu+ avatars carry Karasu's cosmetic classes (kp-cosmetic / kp-avatar-*).
  const kpAvatar = (av) => !!av && [av, ...av.querySelectorAll("*")].some((e) => e.classList?.contains("kp-cosmetic") || [...(e.classList || [])].some((c) => c.startsWith("kp-avatar")));
  function decorateXp(rows) {
    rows = rows || document.querySelectorAll("article.match-overview__team .match-overview__player, article.match-overview__team .match-overview__roster > li");
    for (const li of new Set(rows)) {
      const nameBtn = li.querySelector(".match-overview__player-name");
      const name = nameBtn?.textContent.trim();
      const steam = name ? lineupInfo(name)?.steam : null;
      const lv = xpLevel(steam);
      const av = li.querySelector(".match-overview__avatar");
      const plus = kpAvatar(av);
      if (!(lv >= xpMin(plus))) {
        if (li.hasAttribute("data-kee-xp")) { li.removeAttribute("data-kee-xp"); li.removeAttribute("data-kee-xpplus"); li.style.removeProperty("--kee-xc"); av?.removeAttribute("data-kee-xpring"); }
        xpName(nameBtn, 0, false);
        continue;
      }
      if (!document.getElementById("kee-xp-css")) {
        const st = document.createElement("style");
        st.id = "kee-xp-css";
        st.textContent = XP_ROW_CSS;
        (document.head || document.documentElement).append(st);
      }
      const col = xpColour(lv);
      if (li.getAttribute("data-kee-xp") !== String(lv)) li.setAttribute("data-kee-xp", String(lv));
      if (li.style.getPropertyValue("--kee-xc") !== col) li.style.setProperty("--kee-xc", col);
      li.toggleAttribute("data-kee-xpplus", plus);
      const ring = plus ? null : lv >= XP_MAX ? "max" : "on";
      xpName(nameBtn, lv, plus); // v7.2.1: Karasu+ names coloured again (no brush for them)
      if (av && (av.getAttribute("data-kee-xpring") || null) !== ring) { if (ring) av.setAttribute("data-kee-xpring", ring); else av.removeAttribute("data-kee-xpring"); }
      // Brush width: from the start of the name line (the country flag sits before the name) to the end of the name.
      const nb = li.querySelector(".match-overview__name");
      if (nb) xpBrushWidth(nb, nameBtn);
    }
  }
  function xpBrushWidth(line, btn) {
    const nw = `${Math.round(btn.getBoundingClientRect().right - line.getBoundingClientRect().left)}px`;
    if (line.style.getPropertyValue("--kee-nw") !== nw) line.style.setProperty("--kee-nw", nw);
  }

  // v6.9.1 (Miroslav): the same XP ring on the queue page party card avatars (round, 64px), from the
  // Steam IDs decorateQueue already worked out. Karasu+ avatars keep their cosmetic border; level 0: nothing.
  // Level 1000: the rainbow turns in the avatar's own 2px border (the avatar clips anything outside it).
  const QXP_CSS = `
    @property --kee-xs { syntax: "<angle>"; inherits: false; initial-value: 0deg; }
    .party-avatar[data-kee-xpring] { border-color: var(--kee-xc) !important; box-shadow: 0 0 12px color-mix(in srgb, var(--kee-xc) 50%, transparent); }
    .party-avatar[data-kee-xpring="max"] { border-color: transparent !important; box-shadow: 0 0 14px #e4ae3966, 0 0 22px #8847ff55;
      background: linear-gradient(#27272a, #27272a) padding-box, conic-gradient(from var(--kee-xs), #22d3ee, #8847ff, #d32ce6, #eb4b4b, #e4ae39, #22d3ee) border-box; animation: kee-qxspin 6s linear infinite; }
    @keyframes kee-qxspin { to { --kee-xs: 360deg; } }
    @media (prefers-reduced-motion: reduce) { .party-avatar[data-kee-xpring="max"] { animation: none !important; } }${XP_NAME_CSS}`;
  const ensureCss = (id, css) => {
    if (document.getElementById(id)) return;
    const st = document.createElement("style");
    st.id = id;
    st.textContent = css;
    (document.head || document.documentElement).append(st);
  };
  let qxpCards = []; // [{ card, steam }] from the last decorateQueue
  function decorateQueueXp(list) {
    if (list) qxpCards = list;
    for (const { card, steam } of qxpCards) {
      const av = card?.isConnected ? card.querySelector(".party-avatar") : null;
      if (!av) continue;
      const lv = xpLevel(steam, String(steam) === String(settings.mySteam || ""));
      const kp = !!card.querySelector(".kp-cosmetic, [class*='kp-avatar']");
      const ring = !(lv >= XP_MIN) || kp ? null : lv >= XP_MAX ? "max" : "on";
      const nm = card.querySelector(".bottom-0.text-center")?.firstElementChild;
      const named = kp && lv >= xpMin(true);
      if (named) ensureCss("kee-qxp-css", QXP_CSS);
      xpName(nm, lv, named);
      if ((av.getAttribute("data-kee-xpring") || null) === ring && (!ring || av.style.getPropertyValue("--kee-xc") === xpColour(lv))) continue;
      if (!ring) { av.removeAttribute("data-kee-xpring"); av.style.removeProperty("--kee-xc"); continue; }
      ensureCss("kee-qxp-css", QXP_CSS);
      av.setAttribute("data-kee-xpring", ring);
      av.style.setProperty("--kee-xc", xpColour(lv));
    }
  }

  // v6.8.8 (Miroslav picked block A): a progression block on every profile (v6.9.0: compact, one row,
  // above Plays like in the Elo card): an "XP" circle and "<level> / 1000" in the XP level colour, a bar across the year with a tick
  // every 50 levels, and Karasu's own Karasu+ badge filling from the bottom toward the next free week
  // (every 50 levels). Level 1000: rainbow ring, full badge, "Max level". Levels reset every January.
  const XPP = "data-kee-xpprof";
  const XP_HEPT = "data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A//www.w3.org/2000/svg%22%20viewBox%3D%220%200%20500%20500%22%3E%3Cpath%20transform%3D%22matrix%280.73657%200%200%200.73657%2065.8575%2060.7575%29%22%20d%3D%22M250%208.991%20L434.547%2097.864%20L480.127%20297.561%20L352.416%20457.705%20L147.584%20457.705%20L19.873%20297.561%20L65.453%2097.864%20Z%22/%3E%3C/svg%3E";
  const XP_PLUS = "/badges/karasu-plus.svg?v=2"; // Karasu's Karasu+ badge (crow in a heptagon), read from the site
  const XPP_CSS = `
    :host { display: block; font-family: Oxanium, "Segoe UI", Inter, system-ui, sans-serif; }
    .b { position: relative; display: flex; align-items: center; gap: 12px; padding: 8px 12px; border-radius: 8px; color: #fafafa;
      background: linear-gradient(100deg, color-mix(in srgb, var(--xc) 14%, transparent), color-mix(in srgb, var(--xc) 3%, transparent) 70%);
      border: 1px solid color-mix(in srgb, var(--xc) 38%, transparent); box-shadow: 0 0 16px -8px color-mix(in srgb, var(--xc) 60%, transparent); }
    .lc { position: relative; flex: none; width: 36px; height: 36px; border-radius: 50%; display: grid; place-items: center; font-weight: 800; font-size: 11px;
      letter-spacing: .04em; color: var(--xc); background: color-mix(in srgb, var(--xc) 8%, transparent);
      box-shadow: inset 0 0 0 2px var(--xc), 0 0 10px color-mix(in srgb, var(--xc) 40%, transparent); }
    .lc.max { color: #fff; background: transparent; box-shadow: 0 0 14px #e4ae3966, 0 0 22px #8847ff44; }
    .lc.max i { position: absolute; inset: 0; border-radius: 50%; padding: 2px; overflow: hidden;
      -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0); -webkit-mask-composite: xor;
      mask: linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0); }
    .lc.max i::before { content: ""; position: absolute; inset: -20%; background: conic-gradient(#22d3ee, #8847ff, #d32ce6, #eb4b4b, #e4ae39, #22d3ee);
      animation: xpSpin 6s linear infinite; }
    @keyframes xpSpin { to { transform: rotate(360deg); } }
    @media (prefers-reduced-motion: reduce) { .lc.max i::before { animation: none; } }
    .mid { flex: 1; min-width: 0; }
    .top { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
    .yk { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 8px; font-weight: 600; letter-spacing: .05em; text-transform: uppercase; color: #a1a1aa; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
    .big { font-size: 17px; font-weight: 700; line-height: 1.1; margin-top: 2px; font-variant-numeric: tabular-nums; white-space: nowrap; }
    .big b { color: var(--xc); text-shadow: 0 0 10px color-mix(in srgb, var(--xc) 50%, transparent); }
    .big span { color: #71717a; font-size: 11px; font-weight: 600; }
    .bar { position: relative; height: 4px; border-radius: 9px; background: rgba(255,255,255,.08); margin-top: 5px; overflow: hidden; }
    .bar i { position: absolute; inset: 0 auto 0 0; border-radius: 9px; background: var(--xc); box-shadow: 0 0 6px var(--xc); }
    .bar u { position: absolute; top: 0; bottom: 0; width: 1px; background: #0a0a0c; }
    .kp { flex: none; display: flex; align-items: center; gap: 6px; }
    .cr { position: relative; flex: none; width: 44px; height: 44px; } /* v7.1.7/7.1.8 (Miroslav): bigger badge, bar a bit taller */
    .cr span { position: absolute; inset: 0; }
    .cr .ic { -webkit-mask: url("${XP_PLUS}") center / contain no-repeat; mask: url("${XP_PLUS}") center / contain no-repeat; }
    .cr .hf { -webkit-mask: url("${XP_HEPT}") center / contain no-repeat; mask: url("${XP_HEPT}") center / contain no-repeat;
      background: linear-gradient(0deg, color-mix(in srgb, var(--xc) 70%, transparent), color-mix(in srgb, var(--xc) 35%, transparent)); }
    .cr .hf.full { background: linear-gradient(180deg, #22d3ee99, #8847ff99, #e4ae3999); }
    .cr .bg { background: rgba(255,255,255,.25); }
    .cr .fg { background: #fff; filter: drop-shadow(0 0 3px var(--xc)); }
    .cr .hf, .cr .fg { clip-path: inset(calc(100% - var(--f)) 0 0 0); }
    .kp small { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 8.5px; font-weight: 700; letter-spacing: .05em; color: #7fdcf2;
      line-height: 1.25; text-transform: uppercase; }
    .kp small span { display: block; white-space: nowrap; }
    .kp small b { color: #fff; }
    /* Level 1000 (Miroslav): rainbow, not gold. */
    .b.max { border-color: transparent; background: linear-gradient(100deg, rgba(34,211,238,.14), rgba(136,71,255,.11) 35%, rgba(211,44,230,.07) 60%, rgba(228,174,57,.05)) padding-box,
      linear-gradient(#0c0c10, #0c0c10) padding-box, linear-gradient(100deg, #22d3ee, #8847ff, #d32ce6, #eb4b4b, #e4ae39) border-box; box-shadow: 0 0 16px -6px rgba(136,71,255,.6), 0 0 22px -10px rgba(34,211,238,.5); }
    .b.max .big b { background: linear-gradient(90deg, #22d3ee, #8847ff, #d32ce6, #eb4b4b, #e4ae39); -webkit-background-clip: text; background-clip: text;
      color: transparent; text-shadow: none; filter: drop-shadow(0 0 6px rgba(136,71,255,.5)); }
    .b.max .bar i { background: linear-gradient(90deg, #22d3ee, #8847ff, #d32ce6, #eb4b4b, #e4ae39); box-shadow: 0 0 6px rgba(136,71,255,.7); }
    .b.max .cr .fg { filter: drop-shadow(0 0 3px #8847ff); }
    `;
  let xppKey = "";
  function decorateXpProfile() {
    const old = document.querySelectorAll(`[${XPP}]`);
    const steam = location.pathname.match(/^\/players\/(\d+)/)?.[1];
    // v6.9.0 (Miroslav): inside the Elo card, above Plays like (our form card);
    // at the end of the card when none of those is there yet.
    const standing = document.querySelector(".profile-identity-standing");
    const spot = standing?.querySelector(`:scope > [${PBOX}]`) || null;
    const lv = xpLevel(steam);
    // null = still loading or failed (before v7.5.3 that drew "null / 1000").
    if (!steam || !standing || lv == null) { old.forEach((x) => x.remove()); xppKey = ""; return; }
    const key = `${steam}|${lv}`;
    if (key === xppKey && old.length === 1 && old[0].parentElement === standing && old[0].nextElementSibling === spot) return;
    old.forEach((x) => x.remove());
    xppKey = key;
    const max = lv >= XP_MAX, col = xpColour(lv);
    const next = max ? null : (Math.floor(lv / 50) + 1) * 50;
    const fill = max ? 100 : Math.round(((lv % 50) / 50) * 100);
    const host = document.createElement("div");
    host.setAttribute(XPP, "");
    host.style.containerType = "inline-size";
    const root = host.attachShadow({ mode: "open" });
    const st = document.createElement("style");
    st.textContent = XPP_CSS;
    const b = h("div", max ? "b max" : "b");
    b.style.setProperty("--xc", col);
    const lc = h("div", max ? "lc max" : "lc", "XP");
    if (max) lc.prepend(h("i"));
    const mid = h("div", "mid");
    const big = h("div", "big");
    big.append(h("b", "", String(lv)), " ", h("span", "", `/ ${XP_MAX}`));
    const bar = h("div", "bar");
    const fl = h("i"); fl.style.width = `${Math.min(100, lv / 10)}%`;
    bar.append(fl);
    for (let i = 1; i < 20; i++) { const u = h("u"); u.style.left = `${i * 5}%`; bar.append(u); }
    // v7.2.0 (Miroslav): "<year> PROGRESSION" on its own line above the level (beside it, it overlapped the badge).
    mid.append(h("div", "yk", `${new Date().getFullYear()} Progression`), big, bar);
    const kp = h("div", "kp");
    const cr = h("div", "cr");
    cr.style.setProperty("--f", `${fill}%`);
    const bg = h("span", "ic bg"), hf = h("span", max ? "hf full" : "hf"), fg = h("span", "ic fg");
    cr.append(hf, bg, fg);
    const sm = h("small");
    if (next) sm.append(h("span", "", "Free Karasu+ week"), h("b", "", `at ${next}`)); else sm.append(h("b", "", "Max level"));
    kp.append(cr, sm);
    kp.title = next ? `A free week of Karasu+ every 50 levels: the next one at level ${next} (${next - lv} to go)` : "Level 1000: the top of this year's progression";
    b.title = `Karasu XP level ${lv} of ${XP_MAX} this year (levels reset every January)`;
    b.append(lc, mid, kp);
    root.append(st, b);
    if (spot) spot.before(host); else standing.append(host);
  }

  // ---------- ABANDONED line (v5.8.8) ----------
  // Match room (v5.8.8, Miroslav): the player abandoned the match. Karasu's "Left match" pill moves off the
  // name line into a tiny ABANDONED line under the Elo / FORM line, with a faint red wash behind the row.
  const BS_ROW_CSS = `
    :host { position: absolute; inset: 3px; z-index: -1; pointer-events: none; border-radius: 10px; overflow: hidden; font-family: inherit; }
    .wash { position: absolute; inset: 0; border-radius: inherit; background: linear-gradient(90deg, rgba(239,68,68,.09), rgba(239,68,68,.04) 40%, transparent);
      box-shadow: inset 0 -1.5px 0 rgba(239,68,68,.45); }
    .t { position: absolute; bottom: 3px; display: flex; gap: 5px; white-space: nowrap; font-size: 7px; font-weight: 800; line-height: 1;
      letter-spacing: .14em; pointer-events: auto; cursor: help; }
    .ab { color: rgba(248,113,113,.95); }`;
  function leftRowHost() {
    const host = document.createElement("span");
    host.setAttribute(RBOX, "bs");
    const root = host.attachShadow({ mode: "open" });
    const st = document.createElement("style");
    st.textContent = BS_ROW_CSS;
    const t = h("span", "t"), a = h("span", "ab", "ABANDONED");
    a.title = "Abandoned: this player left the match";
    t.append(a);
    root.append(st, h("span", "wash"), t);
    return host;
  }
  // Karasu's "Left match" pill on a match room row (also once it is restyled or hidden by us).
  const leftPillOf = (li) => [...li.querySelectorAll(".match-overview__name > span.text-destructive")].find((x) => x.textContent.trim().toLowerCase() === "left match") || null;
  // The text line starts under the Elo / FORM line (the identity column).
  function placeLeft(li, host) {
    const t = host.shadowRoot?.querySelector(".t");
    const id = li.querySelector(".match-overview__meta") || li.querySelector(".match-overview__identity");
    if (!t || !id) return;
    const left = Math.round(id.getBoundingClientRect().left - host.getBoundingClientRect().left);
    if (left >= 0) t.style.left = `${left}px`;
    // Make room under the lowest line of the identity column (Elo / FORM, or the last-5 strip) when the row has none.
    const idBox = li.querySelector(".match-overview__identity") || id;
    const gap = host.getBoundingClientRect().bottom - 3 - idBox.getBoundingClientRect().bottom - t.offsetHeight;
    const cur = parseFloat(getComputedStyle(li).paddingBottom) || 0;
    li.dataset.keeBsPad ??= String(cur);
    if (gap < 2) li.style.paddingBottom = `${Math.ceil(cur + 2 - gap)}px`;
  }
  function unLeft(li) {
    li.querySelector(`[${RBOX}="bs"]`)?.remove();
    if (li.dataset.keeBsPad == null) return;
    li.style.paddingBottom = "";
    delete li.dataset.keeBsPad;
  }
  function decorateLeft(rows) {
    rows = rows || document.querySelectorAll("article.match-overview__team .match-overview__player, article.match-overview__team .match-overview__roster > li");
    for (const li of new Set(rows)) {
      let host = li.querySelector(`[${RBOX}="bs"]`);
      if (!leftPillOf(li)) { if (host || li.dataset.keeBsPad != null) unLeft(li); continue; }
      if (!host || host.parentElement !== li) {
        host?.remove();
        host = leftRowHost();
        if (getComputedStyle(li).position === "static") li.style.position = "relative";
        li.style.isolation = "isolate";
        li.append(host);
      }
      placeLeft(li, host);
    }
  }

  // v7.6.0: a live room's team chat opens beside the teams after the rows are drawn, which narrows them with no
  // window resize and no change inside the rows. Watch each team's width and fit the name lines again.
  const teamW = new WeakMap(); // team article -> its last seen width
  const teamRO = new ResizeObserver((entries) => {
    if (!alive()) return;
    let changed = false;
    for (const { target, contentRect } of entries) {
      if (Math.abs(contentRect.width - (teamW.get(target) || 0)) > 1) { teamW.set(target, contentRect.width); changed = true; }
    }
    if (changed) fitNamesSoon();
  });
  const watchTeams = () => document.querySelectorAll("article.match-overview__team").forEach((t) => { if (!teamW.has(t)) { teamW.set(t, 0); teamRO.observe(t); } });

  // Karasu's last-5 W/L strip next to each player's Elo, hidden by default (Settings: "Hide last-5
  // results") because it mostly fuels blaming. One page-level style rule; removed when switched off.
  // Karasu's country flag goes in front of the nickname (between avatar and name), via CSS order,
  // and the Elo labels get one width so the Form pills form a column.
  // inside its flex row, so Karasu's own DOM is left as it is.
  // v7.6.8 (Miroslav): Karasu's green "Ready" mark is a small check inside the avatar's bottom right corner at every
  // size, without the word, so it takes no room in the row and never lands on our tiles. The avatar is 36px, 8px in.
  const READY_CSS = `
    .match-overview__markers:has(> .match-overview__ready) { position: absolute !important; left: 29px; top: calc(50% + 2px); margin: 0 !important; z-index: 3; pointer-events: none; }
    .match-overview__markers > .match-overview__ready { font-size: 0 !important; gap: 0 !important; padding: 1px; border-radius: 50%; background: #0b0c10; }
    .match-overview__markers > .match-overview__ready svg { width: 13px !important; height: 13px !important; }
    @container roster (max-width: 719.98px) { /* the avatar sits in the first grid row here, not in the middle of the whole row */
      .match-overview__markers:has(> .match-overview__ready) { grid-area: 1 / 1 !important; align-self: center; justify-self: end; margin: 21px 0 0 !important; position: relative !important; left: auto; top: auto; }
    }`;
  function rowLayoutCss() {
    let st = document.getElementById("kee-row-css");
    if (!feat("featRows")) { st?.remove(); return; }
    if (st) return;
    st = document.createElement("style");
    st.id = "kee-row-css";
    // Same width for every Elo label ("505 Elo" and "1 507 Elo"), so the Form pills line up.
    st.textContent = ".match-overview__name > .timezone-flag { order: -1; } .match-overview__rank { min-width: 4.4em; }" + READY_CSS;
    document.head.append(st);
  }
  // When the last-5 strip is shown (v3.1.2): it gets a line of its own under Elo / Form, inside
  // Karasu's wrapping meta row (order + a 100% right margin, so the button stays only as wide as the strip).
  // Karasu wraps the button in a display:contents span,
  // so the button itself is the flex item (hence the descendant selectors).
  const WL_SLOT_CSS = `
    .match-overview__meta { row-gap: 4px; }
    .match-overview__meta .match-overview__form { order: 99; flex: none !important; width: max-content !important; margin: 0 100% 0 0 !important; min-height: 0 !important; height: auto !important; gap: 2px !important; padding: 0 !important; }
    .match-overview__meta .match-overview__form > span { width: 13px !important; flex: none; }
    .match-overview__meta .match-overview__form > kee-total { width: auto !important; }
  `;
  // Strip hidden but "Matches played" on (v4.0.5): only the results go, the count stays on that
  // line, and the button no longer reacts to clicks (there's nothing of the strip left to open).
  const WL_COUNT_ONLY_CSS = `
    .match-overview__meta .match-overview__form > :not(kee-total) { display: none !important; }
    .match-overview__meta .match-overview__form { pointer-events: none !important; cursor: default !important; background: none !important; }
    .match-overview__meta .match-overview__form > kee-total { margin-left: 0 !important; }
    .match-overview__meta .match-overview__form:not(:has(> kee-total)) { display: none !important; }
  `;
  function hideRecentResults() {
    let st = document.getElementById("kee-hide-wl");
    let slot = document.getElementById("kee-wl-slot");
    const strip = !feat("featHideWL");
    if (strip || feat("featMatches")) {
      st?.remove();
      const css = strip ? WL_SLOT_CSS : WL_SLOT_CSS + WL_COUNT_ONLY_CSS;
      if (!slot) { slot = document.createElement("style"); slot.id = "kee-wl-slot"; document.head.append(slot); }
      if (slot.textContent !== css) slot.textContent = css;
      return;
    }
    slot?.remove();
    if (st) return;
    st = document.createElement("style");
    st.id = "kee-hide-wl";
    st.textContent = ".match-overview__form { display: none !important; }";
    document.head.append(st);
  }

  // ---------- compact player stats (v4.4.3, part of the "Matches played" switch featMatches) ----------
  // In Dec 2026 Karasu's match room rows grew a 7-stat grid (Matches, Win rate, Rating, K/D/A, K/D,
  // K/R, ADR) that wraps onto two lines. With the switch on, each row goes back to one line:
  // Matches, Rating, ADR, Win rate (v4.4.6, Miroslav's pick: ADR replaced v4.4.3's Avg kills and
  // is coloured on the HLTV tiers by adrTier; K/D dropped; Karasu's own Matches cell replaces our
  // MATCHES N line). Matching is by Karasu's English title attributes; while a cell is hovered
  // Karasu moves its title into data-karasu-title (its own tooltip), so both are matched, else the
  // hovered cell hid itself and flickered (v4.4.7). This is the "Matches
  // played" switch: off = Karasu's full grid (it has its own Matches cell).
  // v4.5.9 (Miroslav's pick, option 5): each stat is a soft tile, label over value, grouped at the
  // right. When the roster is wide enough the tiles move up onto the name row,
  // so each player is one line; on a narrow roster (chat open) they keep their own line.
  // v4.6.0: tiles hug their content (no 62px minimum, Miroslav found them too big) and the
  // one-line cutoff is 500px, because Windows display scaling made his roster ~530 CSS px.
  // v7.5.9: between 500 and 620px the Role tile (v5.2.5) left too little room for Elo + FORM, so
  // every row grew. Gaps and paddings are tighter there, and if
  // that still isn't enough fcAlign sets data-kee-tight on the team, which drops the word FORM.
  const PAD_ICON = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#000" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 11h4M8 9v4M15 12h.01M18 10h.01"/><path d="M17.3 5H6.7a4 4 0 0 0-4 3.6C2.6 9.4 2 14.5 2 16a3 3 0 0 0 3 3c1 0 1.5-.5 2-1l1.4-1.4a2 2 0 0 1 1.4-.6h4.4a2 2 0 0 1 1.4.6L17 18c.5.5 1 1 2 1a3 3 0 0 0 3-3c0-1.500-.6-6.600-.7-7.300A4 4 0 0 0 17.300 5z"/></svg>');
  const COMPACT_CSS = `
    .match-overview__team .match-overview__history { grid-template-columns: repeat(4, max-content) !important; justify-content: end !important; column-gap: 4px !important; }
    .match-overview__team .match-overview__history > div:not(.match-overview__rating):not([${RBOX}]):not(:is([title="Matches"], [data-karasu-title="Matches"])):not(:is([title="Win rate"], [data-karasu-title="Win rate"])):not(:is([title="ADR"], [data-karasu-title="ADR"])) { display: none !important; }
    .match-overview__team .match-overview__history > div { flex-direction: column !important; align-items: flex-end !important; justify-content: flex-start !important; gap: 1px !important; border: 0 !important; padding: 3px 6px !important; border-radius: 6px !important; background: hsl(var(--foreground) / .04) !important; }
    .match-overview__team .match-overview__history > :is([title="Matches"], [data-karasu-title="Matches"]) { order: 1; }
    .match-overview__team .match-overview__history > :is([title="ADR"], [data-karasu-title="ADR"]) { order: 2; }
    .match-overview__team .match-overview__history > .match-overview__rating { order: 3; }
    .match-overview__team .match-overview__history > :is([title="Win rate"], [data-karasu-title="Win rate"]) { order: 4; }
    /* v7.6.6 (Miroslav): at every size a gamepad stands for "Matches" and "Win %" for "Win rate", so the tiles are about as wide as their numbers; the hover title keeps the full words. */
    .match-overview__team .match-overview__history > :is([title="Matches"], [data-karasu-title="Matches"], [title="Win rate"], [data-karasu-title="Win rate"]) dt { font-size: 0 !important; gap: 0 !important; }
    .match-overview__team .match-overview__history > :is([title="Matches"], [data-karasu-title="Matches"], [title="Win rate"], [data-karasu-title="Win rate"]) dt > * { display: none !important; }
    /* v7.6.7 (Miroslav): a barely there Ultimate cyan behind the gamepad tile. */
    .match-overview__team .match-overview__history > div:is([title="Matches"], [data-karasu-title="Matches"]) { background: rgba(34, 211, 238, .09) !important; }
    .match-overview__team .match-overview__history > :is([title="Win rate"], [data-karasu-title="Win rate"]) dt::after { content: "Win %"; font-size: 10px; }
    .match-overview__team .match-overview__history > :is([title="Matches"], [data-karasu-title="Matches"]) dt::after { content: ""; width: 14px; height: 14px; background: currentColor;
      -webkit-mask: url("${PAD_ICON}") center / contain no-repeat; mask: url("${PAD_ICON}") center / contain no-repeat; }
    @container roster (min-width: 500px) {
      .match-overview__team .match-overview__history { grid-area: 1 / 3 !important; align-self: center !important; }
      .match-overview__team .match-overview__markers:empty { display: none !important; }
    }
    @container roster (min-width: 500px) and (max-width: 619.98px) {
      .match-overview__team .match-overview__history { column-gap: 3px !important; }
      .match-overview__team .match-overview__history > div:not([${RBOX}="role"]) { padding: 3px 4px !important; }
      .match-overview__team .match-overview__meta { column-gap: 5px !important; --kee-fpad: 2px 2px 2px 3px; --kee-fcpl: 2px; }
      .match-overview__team[data-kee-tight] .match-overview__meta { --kee-fl: none; }
    }
    @container roster (max-width: 359.98px) { /* v7.6.1: a phone-sized window */
      .match-overview__team .match-overview__meta { column-gap: 5px !important; --kee-fpad: 2px 2px 2px 3px; --kee-fcpl: 2px; --kee-fl: none; }
    }
  `;
  function compactStats() {
    // v4.4.3/4.4.4's cloned Avg kills cells, if a page still has them.
    document.querySelectorAll(`.match-overview__history > [${RBOX}="ak"]`).forEach((x) => x.remove());
    let st = document.getElementById("kee-compact");
    if (!feat("featMatches")) { st?.remove(); return; }
    if (!st) { st = document.createElement("style"); st.id = "kee-compact"; st.textContent = COMPACT_CSS; document.head.append(st); }
  }

  // ---------- hide the sidebar promos (v3.7.4, switch featHidePromos, on by default since v4.3.8) ----------
  // Karasu's left sidebar ends with "Join our Discord" and an "Install App" button above your
  // profile block. With the switch on, both are hidden so only the profile is left. They are found
  // by their exact text and must sit in the left sidebar (so the landing page's own Discord
  // buttons are left alone). A wrapper that holds nothing but the entry is hidden with it.
  const PROMO = "data-kee-promo";
  const PROMO_TEXT = new Set(["join our discord", "install app"]);
  function hideSidebarPromos() {
    let st = document.getElementById("kee-hide-promos");
    if (!feat("featHidePromos")) {
      if (st) { st.remove(); document.querySelectorAll(`[${PROMO}]`).forEach((e) => e.removeAttribute(PROMO)); }
      return;
    }
    if (!st) {
      st = document.createElement("style");
      st.id = "kee-hide-promos";
      st.textContent = `[${PROMO}] { display: none !important; }`;
      document.head.append(st);
    }
    for (const e of document.querySelectorAll("a, button")) {
      if (e.hasAttribute(PROMO) || e.closest(`[${PROMO}], [${BOX}], [class*="landing"]`)) continue;
      const t = e.textContent.replace(/\s+/g, " ").trim().toLowerCase();
      if (!PROMO_TEXT.has(t)) continue;
      const r = e.getBoundingClientRect();
      if (!r.width || r.left > 340 || r.width > 340) continue;
      const p = e.parentElement;
      const solo = p && p.children.length === 1 && p.textContent.trim() === e.textContent.trim() && p.getBoundingClientRect().width <= 340;
      (solo ? p : e).setAttribute(PROMO, "");
    }
  }

  // ---------- Launcher mode (v6.4.6, the popup's Tools tab; sync featLauncher, off unless turned on) ----------
  // For karasu.live in its own app window (Chrome's "Install page as app" / "Open as window", or the Tools
  // tab's "Open app window"): Karasu's left sidebar keeps only My stats, Queue and Leaderboard, and every
  // other entry (Skins etc.) moves into a ☰ More menu at the end of the list, so nothing is lost. The
  // entries are only hidden, never moved, so Karasu's own pages keep working: a pick in the menu clicks
  // the hidden original. With "Only in the app window" (launcherApp, on unless turned off) a normal tab
  // keeps the full sidebar. Entries are told apart by their text or address, like the sidebar promos.
  const LAUNCH = "data-kee-launch";
  const LAUNCH_KEEP = new Set(["my stats", "stats", "my profile", "profile", "queue", "play", "leaderboard", "leaderboards", "progress", "progression"]);
  const LAUNCH_CSS = `
    :host { display: block; list-style: none; }
    button { all: unset; box-sizing: border-box; display: flex; align-items: center; gap: 8px; width: 100%; height: 32px; padding: 0 8px;
      border-radius: 6px; font: 500 14px/1 inherit; color: inherit; cursor: pointer; opacity: .85; white-space: nowrap; overflow: hidden; }
    button:hover, button:focus-visible, button[aria-expanded="true"] { background: rgba(255,255,255,.07); opacity: 1; }
    svg { flex: none; width: 16px; height: 16px; stroke: currentColor; stroke-width: 2; stroke-linecap: round; fill: none; }
    :host([data-c]) .lbl { display: none; }
    :host([data-c]) button { justify-content: center; padding-left: 0; padding-right: 0; }
  `;
  const LAUNCH_POP_CSS = `
    :host { position: fixed; z-index: 2147483000; }
    .pop { min-width: 200px; max-width: 280px; max-height: calc(100vh - 24px); overflow: auto; padding: 6px; box-sizing: border-box;
      background: #111318; border: 1px solid rgba(255,255,255,.1); border-radius: 10px; box-shadow: 0 12px 32px rgba(0,0,0,.55);
      font: 500 13px/1.2 Inter, "Segoe UI", system-ui, sans-serif; color: #e4e4e7; }
    .gl { padding: 8px 8px 4px; font-size: 10.5px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: #71717a; }
    .it { all: unset; box-sizing: border-box; display: flex; align-items: center; gap: 9px; width: 100%; padding: 8px; border-radius: 6px; cursor: pointer; }
    .it:hover, .it:focus-visible { background: rgba(255,255,255,.07); }
    .it svg, .it img { flex: none; width: 16px; height: 16px; object-fit: contain; }
    .it .ic { flex: none; width: 16px; height: 16px; display: grid; place-items: center; }
  `;
  const MENU_SVG = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg>`;
  let launchPop = null; // the open ☰ menu's host, or null
  const launchText = (e) => e.textContent.replace(/\s+/g, " ").trim();
  // The same with a space between separate parts ("Versuz" over "Karasu+ hosting"), for the ☰ menu.
  function launchLabel(e) {
    const tw = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
    let out = "";
    for (let n = tw.nextNode(); n; n = tw.nextNode()) { const t = n.textContent.trim(); if (t) out += (out && /^[\p{L}\d]/u.test(t) ? " " : "") + t; }
    return out.replace(/\s+/g, " ");
  }
  // True in an app window: an installed Karasu app, "Open as window", or a popup window (no address bar).
  // The Tools tab's "Open app window" adds ?kee-app=1; the window remembers it for its lifetime (sessionStorage)
  // and the address is put back without it.
  try {
    const u = new URL(location.href);
    if (u.searchParams.has("kee-app")) {
      sessionStorage.setItem("kee-app", "1");
      u.searchParams.delete("kee-app");
      history.replaceState(history.state, "", u.pathname + u.search + u.hash);
    }
  } catch { /* no storage: the other checks still work */ }
  const launchAppWin = () => matchMedia("(display-mode: standalone), (display-mode: minimal-ui), (display-mode: window-controls-overlay)").matches
    || window.locationbar?.visible === false || (() => { try { return sessionStorage.getItem("kee-app") === "1"; } catch { return false; } })();
  function launchKeep(btn) {
    const t = launchText(btn).toLowerCase();
    if (LAUNCH_KEEP.has(t)) return true;
    const a = btn.closest("a[href]") || btn.querySelector("a[href]");
    let p = "";
    try { p = a ? new URL(a.href, location.href).pathname.replace(/\/+$/, "") : ""; } catch { /* not a link */ }
    // Karasu's own entries (layouts.app_nav in its bundle, labels translated): My Stats = /me, Queue = /play,
    // Leaderboard = /leaderboard. The address decides in every language.
    return /^\/(me|play|queue|leaderboard|progress)$/.test(p) || (!!settings.mySteam && p === `/players/${settings.mySteam}`);
  }
  // v6.9.1 (Miroslav): Progress (Karasu's XP page, /progress) stays too, right below Leaderboard.
  const launchPath = (btn) => {
    const a = btn.closest("a[href]") || btn.querySelector("a[href]");
    try { return a ? new URL(a.href, location.href).pathname.replace(/\/+$/, "") : ""; } catch { return ""; }
  };
  const launchIs = (x, word, path) => launchPath(x.btn) === path || launchText(x.btn).toLowerCase().startsWith(word);
  // The sidebar's menu entries: shadcn-vue menu buttons, or (if Karasu drops those) the links and buttons
  // of the left sidebar's content part. The header (logo) and footer (Install App, your profile) stay.
  function launchEntries() {
    const side = document.querySelector('[data-side="left"] [data-sidebar="sidebar"]') || document.querySelector('[data-sidebar="sidebar"]');
    const content = side?.querySelector('[data-sidebar="content"]') || side;
    if (!content) return [];
    let btns = [...content.querySelectorAll('[data-sidebar="menu-button"], [data-sidebar="menu-sub-button"]')];
    if (!btns.length) btns = [...content.querySelectorAll("a[href], button")].filter((b) => !b.parentElement.closest("a[href], button"));
    return btns.filter((b) => !b.closest(`[${BOX}], [${LAUNCH}="more"], [${LAUNCH}="prog"], [data-sidebar="footer"], [data-sidebar="header"]`) && launchText(b))
      .map((b) => ({ btn: b, item: b.closest('[data-sidebar="menu-item"], [data-sidebar="menu-sub-item"]') || b }));
  }
  function launchClear() {
    document.getElementById("kee-launch-css")?.remove();
    document.querySelectorAll(`[${LAUNCH}]`).forEach((e) => (e.getAttribute(LAUNCH) !== "hide" ? e.remove() : e.removeAttribute(LAUNCH)));
    launchClose();
  }
  function launchClose() {
    if (!launchPop) return;
    launchPop.remove(); launchPop = null;
    document.querySelector(`[${LAUNCH}="more"] > div`)?.shadowRoot?.querySelector("button")?.setAttribute("aria-expanded", "false");
    removeEventListener("pointerdown", launchOutside, true);
    removeEventListener("keydown", launchKey, true);
  }
  function launchOutside(ev) { if (!ev.composedPath().some((n) => n === launchPop || n?.getAttribute?.(LAUNCH) === "more")) launchClose(); }
  function launchKey(ev) { if (ev.key === "Escape") launchClose(); }
  // True while Launcher mode applies to this window (v6.4.9: the session tracker stays hidden then).
  function launchActive() { return settings.featLauncher === true && (settings.launcherApp === false || launchAppWin()); }
  function decorateLauncher() {
    if (!launchActive()) { if (document.querySelector(`[${LAUNCH}], #kee-launch-css`)) launchClear(); return; }
    const all = launchEntries();
    let keep = all.filter((x) => launchKeep(x.btn));
    // Progress goes right below Leaderboard. Where Karasu puts it elsewhere, the original is hidden and a copy
    // (data-kee-launch="prog", clicks the original) stands after Leaderboard. Karasu's nodes are never moved.
    const lb = keep.find((x) => launchIs(x, "leaderboard", "/leaderboard"));
    const pg = keep.find((x) => launchIs(x, "progress", "/progress"));
    let prog = null;
    if (lb && pg && pg !== lb) {
      let n = lb.item.nextElementSibling;
      while (n && n !== pg.item && ["hide", "prog", "more"].includes(n.getAttribute(LAUNCH))) n = n.nextElementSibling;
      if (n !== pg.item) { keep = keep.filter((x) => x !== pg); prog = pg; }
    }
    // Not the sidebar we know (nothing to keep, or nothing to hide): leave it as it is.
    if (!keep.length || keep.length === all.length) { if (document.querySelector(`[${LAUNCH}]`)) launchClear(); return; }
    if (!document.getElementById("kee-launch-css")) {
      const st = document.createElement("style");
      st.id = "kee-launch-css";
      st.textContent = `[${LAUNCH}="hide"] { display: none !important; }`;
      document.head.append(st);
    }
    const hidden = [];
    for (const x of all) {
      const k = keep.includes(x);
      if (k) { if (x.item.getAttribute(LAUNCH) === "hide") x.item.removeAttribute(LAUNCH); continue; }
      if (x.item.getAttribute(LAUNCH) !== "hide") x.item.setAttribute(LAUNCH, "hide");
      if (x !== prog) hidden.push(x);
    }
    // A group whose entries are all hidden loses its label too.
    for (const g of document.querySelectorAll('[data-side="left"] [data-sidebar="group"], [data-sidebar="sidebar"] [data-sidebar="group"]')) {
      const items = all.filter((x) => g.contains(x.item));
      const empty = items.length && items.every((x) => !keep.includes(x));
      if (empty && g.getAttribute(LAUNCH) !== "hide") g.setAttribute(LAUNCH, "hide");
      else if (!empty && g.getAttribute(LAUNCH) === "hide") g.removeAttribute(LAUNCH);
    }
    let copy = document.querySelector(`[${LAUNCH}="prog"]`);
    if (!prog) copy?.remove();
    else {
      const src = prog.item.outerHTML;
      if (!copy || copy._keeSrc !== src || copy._keeBtn !== prog.btn || copy.previousElementSibling !== lb.item) {
        copy?.remove();
        copy = prog.item.cloneNode(true);
        copy.removeAttribute("id"); copy.querySelectorAll("[id]").forEach((e) => e.removeAttribute("id"));
        copy.setAttribute(LAUNCH, "prog");
        copy._keeSrc = src;
        const orig = copy._keeBtn = prog.btn; // Karasu may draw the same entry again: the copy must click the new one
        copy.addEventListener("click", (ev) => { ev.preventDefault(); ev.stopPropagation(); orig.isConnected && orig.click(); }, true);
        lb.item.after(copy);
      }
    }
    // The ☰ More entry, right after the last kept one (after the Progress copy when that follows it).
    let last = keep[keep.length - 1].item;
    if (copy?.isConnected && last === lb?.item) last = copy;
    let more = document.querySelector(`[${LAUNCH}="more"]`);
    if (!more || more.previousElementSibling !== last) {
      more?.remove();
      more = document.createElement(last.tagName === "LI" ? "li" : "div");
      more.setAttribute(LAUNCH, "more");
      more.style.listStyle = "none";
      const host = document.createElement("div"); // an <li> can't hold a shadow root itself
      more.append(host);
      const root = host.attachShadow({ mode: "open" });
      root.innerHTML = `<style>${LAUNCH_CSS}</style><button type="button" aria-haspopup="menu" aria-expanded="false" title="More: everything else from Karasu's menu">${MENU_SVG}<span class="lbl">More</span></button>`;
      root.querySelector("button").addEventListener("click", (ev) => { ev.stopPropagation(); launchPop ? launchClose() : launchOpen(more); });
      last.after(more);
    }
    const side = more.closest('[data-sidebar="sidebar"]')?.getBoundingClientRect();
    more.firstElementChild.toggleAttribute("data-c", !!side && side.width < 100); // sidebar collapsed to its icon rail
    more._kee = hidden;
  }
  function launchOpen(more) {
    const hidden = (more._kee || []).filter((x) => x.btn.isConnected);
    if (!hidden.length) return;
    const host = document.createElement("div");
    host.setAttribute(LAUNCH, "pop");
    const root = host.attachShadow({ mode: "open" });
    root.innerHTML = `<style>${LAUNCH_POP_CSS}</style><div class="pop" role="menu"></div>`;
    const pop = root.querySelector(".pop");
    let group = null;
    for (const x of hidden) {
      const g = x.item.closest('[data-sidebar="group"]');
      const gl = g?.querySelector('[data-sidebar="group-label"]');
      if (g !== group) {
        group = g;
        if (gl && launchText(gl)) { const h = document.createElement("div"); h.className = "gl"; h.textContent = launchText(gl); pop.append(h); }
      }
      const it = document.createElement("button");
      it.type = "button"; it.className = "it"; it.setAttribute("role", "menuitem");
      const ic = document.createElement("span"); ic.className = "ic";
      const svg = x.btn.querySelector("svg, img");
      if (svg) ic.append(svg.cloneNode(true));
      const tx = document.createElement("span"); tx.textContent = x.btn.getAttribute("aria-label") || launchLabel(x.btn);
      it.append(ic, tx);
      it.addEventListener("click", () => { launchClose(); x.btn.click(); });
      pop.append(it);
    }
    document.body.append(host);
    launchPop = host;
    const b = more.getBoundingClientRect();
    const h = host.getBoundingClientRect().height;
    host.style.left = `${Math.round(b.right + 8)}px`;
    host.style.top = `${Math.round(Math.max(12, Math.min(b.top, innerHeight - h - 12)))}px`;
    more.firstElementChild.shadowRoot.querySelector("button").setAttribute("aria-expanded", "true");
    addEventListener("pointerdown", launchOutside, true);
    addEventListener("keydown", launchKey, true);
  }

  // ---------- Sponsor under the Queue button (v6.4.8, Miroslav) ----------
  // On /play Karasu's partner strip (.partner-strip, its PartnerStrip component) sits above the queue. Its
  // scroll area (the parent of the strip and the role="main" page) becomes a flex column and the strip is
  // ordered after the page. Karasu has since put the maps and more under the Queue button, so the strip ended
  // up far below the screen: with a .queue-actions row it is now laid right under it (v7.0.8), in room kept
  // free by that row's margin. Only CSS: Karasu's own elements are not moved.
  const SPONSOR_LOW = "data-kee-sponsor-low";
  let sponsorRO = null, sponsorSeen = [];
  function sponsorPlace(box, strip) {
    const act = box.querySelector(".queue-actions"), hgt = strip.offsetHeight;
    if (!act?.offsetHeight || !hgt) { box.setAttribute(SPONSOR_LOW, ""); return; }
    const set = (k, v) => { if (box.style.getPropertyValue(k) !== v) box.style.setProperty(k, v); };
    set("--kee-sph", `${hgt}px`);
    if (box.getAttribute(SPONSOR_LOW) !== "mid") box.setAttribute(SPONSOR_LOW, "mid");
    set("--kee-spt", `${Math.round(act.getBoundingClientRect().bottom - box.getBoundingClientRect().top - box.clientTop + box.scrollTop + 12)}px`);
  }
  function sponsorLow() {
    const strip = document.querySelector(".partner-strip");
    const box = strip?.parentElement;
    const on = !!box && /^\/play\/?$/.test(location.pathname) && !!box.querySelector(':scope > [role="main"]');
    document.querySelectorAll(`[${SPONSOR_LOW}]`).forEach((e) => { if (!on || e !== box) e.removeAttribute(SPONSOR_LOW); });
    if (!on) { document.getElementById("kee-sponsor-low")?.remove(); sponsorRO?.disconnect(); sponsorRO = null; sponsorSeen = []; return; }
    if (!box.hasAttribute(SPONSOR_LOW)) box.setAttribute(SPONSOR_LOW, "");
    if (!document.getElementById("kee-sponsor-low")) {
      const st = document.createElement("style");
      st.id = "kee-sponsor-low";
      st.textContent = `[${SPONSOR_LOW}] { display: flex !important; flex-direction: column; }
        [${SPONSOR_LOW}] > * { flex-shrink: 0; }
        [${SPONSOR_LOW}] > .partner-strip { order: 1; padding-top: 0 !important; margin-bottom: 16px; }
        [${SPONSOR_LOW}="mid"] { position: relative; }
        [${SPONSOR_LOW}="mid"] .queue-actions { margin-bottom: calc(var(--kee-sph) + 12px) !important; }
        [${SPONSOR_LOW}="mid"] > .partner-strip { position: absolute; left: 0; right: 0; top: var(--kee-spt); margin-top: 0; margin-bottom: 0; }
        /* Its banner is narrower than the strip and sat at the left: under the Queue button instead (v7.0.9). */
        [${SPONSOR_LOW}="mid"] > .partner-strip > * { justify-self: center; width: fit-content; max-width: 100%; }`;
      document.head.append(st);
    }
    // The page above it grows and shrinks (flags, the Last match strip, the strip's own picture).
    const watch = [strip, box, box.querySelector(':scope > [role="main"]'), box.querySelector(".queue-party"), box.querySelector(".queue-actions")];
    if (!sponsorRO || watch.some((e, i) => e !== sponsorSeen[i])) {
      sponsorRO?.disconnect();
      sponsorRO = new ResizeObserver(() => { if (alive() && strip.isConnected && box.hasAttribute(SPONSOR_LOW)) sponsorPlace(box, strip); });
      watch.forEach((e) => e && sponsorRO.observe(e));
      sponsorSeen = watch;
    }
    sponsorPlace(box, strip);
  }

  // ---------- premade frames on Karasu's own player rows ----------
  // The same joined look as the chips: one frame in the party's colour around the rows of players
  // who queued together, with the Duo / Trio / 4-stack / Full stack badge on its top edge. It is an
  // overlay on top of the team box (pointer-events: none), so Karasu's own rows are never moved or
  // wrapped; it is re-measured whenever the page changes or the box resizes.
  const PFBOX = "data-kee-pframe";
  const PFCSS = `
    :host { position: absolute; inset: 0; pointer-events: none; z-index: 2; }
    .pf { position: absolute; box-sizing: border-box; border-radius: 10px; border: 1.5px solid var(--pc);
      background: color-mix(in srgb, var(--pc) 3%, transparent); }
    .pl { position: absolute; top: -9px; left: 50%; transform: translateX(-50%); display: inline-flex; align-items: center; gap: 3px;
      padding: 1px 7px; border-radius: 9px; background: #101217; border: 1px solid var(--pc); color: var(--pc); white-space: nowrap;
      font: 800 9px/13px Oxanium, "Segoe UI", system-ui, sans-serif; letter-spacing: .08em; text-transform: uppercase; pointer-events: auto; cursor: help; }
    .pl svg { width: 10px; height: 10px; fill: none; stroke: currentColor; stroke-width: 3; stroke-linecap: round; stroke-linejoin: round; }
  `;
  const pfResize = new ResizeObserver(() => { if (alive()) decoratePartyFrames(); });
  const pfWatched = new WeakSet();
  function decoratePartyFrames() {
    for (const team of document.querySelectorAll("article.match-overview__team")) {
      let host = team.querySelector(`:scope > [${PFBOX}]`);
      const rows = [...team.querySelectorAll(".match-overview__roster > li, .match-overview__player")].filter((li, i, a) => a.indexOf(li) === i);
      // Runs of neighbouring rows from the same party (a party split up in Karasu's order gets one frame per run).
      const runs = [];
      for (const li of rows) {
        const name = li.querySelector(".match-overview__player-name")?.textContent.trim();
        const party = name ? partyOf(name) : null;
        const last = runs[runs.length - 1];
        if (party && last && last.party === party && last.rows[last.rows.length - 1] === rows[rows.indexOf(li) - 1]) last.rows.push(li);
        else if (party) runs.push({ party, rows: [li] });
      }
      const show = runs.filter((r) => r.rows.length > 1);
      if (!show.length) { host?.remove(); continue; }
      if (getComputedStyle(team).position === "static") team.style.position = "relative";
      const base = team.getBoundingClientRect();
      const boxes = show.map((r) => {
        const a = r.rows[0].getBoundingClientRect(), b = r.rows[r.rows.length - 1].getBoundingClientRect();
        return { r, x: Math.round(a.left - base.left + 3), y: Math.round(a.top - base.top + 3),
          w: Math.round(Math.max(a.right, b.right) - a.left - 6), hgt: Math.round(b.bottom - a.top - 6) };
      });
      const key = boxes.map((b) => `${b.r.party.color}:${b.r.party.names.length}:${b.x},${b.y},${b.w},${b.hgt}`).join("|");
      if (host && host.dataset.key === key) continue;
      host?.remove();
      host = document.createElement("div");
      host.setAttribute(PFBOX, "");
      host.dataset.key = key;
      const root = host.attachShadow({ mode: "open" });
      root.append(h("style", "", PFCSS));
      for (const b of boxes) {
        const f = h("div", "pf");
        f.style.cssText = `--pc:${b.r.party.color};left:${b.x}px;top:${b.y}px;width:${b.w}px;height:${b.hgt}px`;
        const l = partyBadge(b.r.party);
        l.className = "pl";
        l.title = `${partyName(b.r.party.names.length)}: ${b.r.party.names.join(", ")} queued together (one matchmaking party)`;
        f.append(l);
        root.append(f);
      }
      team.append(host);
      if (!pfWatched.has(team)) { pfWatched.add(team); pfResize.observe(team); }
    }
  }

  // ---------- leaderboard: a Form column ----------
  // Karasu's leaderboard has no ratings and its API answers for one player at a time, so the column shows the form of
  // players you have come across in the last 24 hours (match rooms, profiles, hover cards) and a dash for the rest.
  // It is their form Elo, coloured and badged by the level that form Elo would be.
  const LB_KEY = "lbForm";
  const LB_SORT = "lbSortForm";
  let lbSort = false; // sort the page's rows by form (remembered)
  let lbCache = null; // steam ID -> { r: last-20 HLTV or null, n: games, r10, r30: null, t: as of } from the API's answers
  const r3 = (x) => Math.round(x * 1000) / 1000;
  // Forms seen on Karasu's pages (v7.8.9, Miroslav: No API mode's FORM on the queue page and leaderboard; everyone's since v8.0.9). Match rooms and
  // profiles show a player's Elo and last-30 HLTV, so they are noted as you see them, by Steam ID when it's known
  // (profiles; match rooms with an API key) and by name. A name counts only near the same Elo, because names aren't unique.
  const SEEN_KEY = "seenForms", SEEN_MAX = 600, SEEN_FOR = 24 * 3600e3 /* Karasu: 24 hours at most */, SEEN_ELO = 250;
  let seenForms = null; // "s:<Steam ID>" | "n:<name>" -> { r: last-30 HLTV, n: games, e: Elo, t: seen at }
  let seenT = 0;
  const seenTrim = (m) => Object.fromEntries(Object.entries(m).filter(([, v]) => Date.now() - v.t < SEEN_FOR).sort((a, b) => b[1].t - a[1].t).slice(0, SEEN_MAX));
  const seenMerge = (a, b) => { const m = { ...a }; for (const [k, v] of Object.entries(b || {})) if (!(m[k]?.t >= v.t)) m[k] = v; return m; };
  function seeForm(steam, name, elo, rating, games) {
    if (!seenForms || !Number.isFinite(rating) || !Number.isFinite(elo) || !(games > 0)) return;
    const v = { r: r3(rating), n: Math.min(games, M.FORM_GAMES), e: elo, t: Date.now() };
    for (const k of [steam && `s:${steam}`, name && `n:${name}`]) {
      const o = k && seenForms[k];
      if (!k || (o && o.r === v.r && o.n === v.n && o.e === v.e && v.t - o.t < 3600e3)) continue;
      seenForms[k] = v;
      if (!seenT) seenT = setTimeout(() => {
        seenT = 0;
        if (!alive()) return;
        // Another tab may have noted others meanwhile: keep the newest of both.
        try { chrome.storage.local.get({ [SEEN_KEY]: {} }, (x) => { seenForms = seenTrim(seenMerge(seenForms, x?.[SEEN_KEY])); save("local", { [SEEN_KEY]: seenForms }); }); } catch { /* reloaded */ }
      }, 1500);
    }
  }
  // A player's form for the queue page and leaderboard: the newest one known, from the API or from the pages you saw (.seen: when).
  function knownForm(steam, name, elo) {
    const byName = name ? seenForms?.[`n:${name}`] : null, now = Date.now();
    const got = [steam && lbCache?.[steam], steam && seenForms?.[`s:${steam}`], byName && Math.abs(byName.e - elo) <= SEEN_ELO ? byName : null]
      .filter((x) => x && now - x.t < SEEN_FOR).sort((a, b) => b.t - a.t)[0];
    return got ? { r10: null, r30: null, ...got, seen: got.t } : null;
  }
  function seenAgo(c) {
    const m = c?.seen ? Math.round((Date.now() - c.seen) / 60000) : 0;
    return m < 60 ? "" : ` Seen ${Math.round(m / 60)} h ago.`;
  }
  let lbSaveT = 0;
  function noteForm(steam, d) {
    if (!lbCache || !steam || !d?.last_20) return;
    const now = Date.now(), at = Date.parse(d.updated_at), t = at > 0 && at < now ? at : now;
    if (now - t > SEEN_FOR || lbCache[steam]?.t >= t) return;
    lbCache[steam] = { ...apiForm(d), t };
    if (!lbSaveT) lbSaveT = setTimeout(() => {
      lbSaveT = 0;
      for (const [k, v] of Object.entries(lbCache)) if (Date.now() - v.t > SEEN_FOR) delete lbCache[k];
      save("local", { [LB_KEY]: lbCache });
    }, 1000);
  }
  // Your party's forms on the queue page: one request a player, at most five.
  const formAsked = new Map(); // steam -> asked at
  const partyAns = new Map(); // steam -> the API's player (streak and role on the party cards)
  async function loadForms(ids) {
    if (noApi()) return false;
    const now = Date.now(), want = ids.filter((s) => /^\d{5,20}$/.test(s) && !(now - formAsked.get(s) < 10 * MIN)).slice(0, 5);
    for (const s of want) {
      formAsked.set(s, now);
      const put = (d) => { partyAns.set(s, d); noteForm(s, d); if (alive()) decorateQueue(); };
      getPlayer(s, { ttl: statTtl(s), prio: 4, want: () => !!document.querySelector(".party-slots"), fresh: put }).then(put, () => formAsked.set(s, Date.now() - 9 * MIN));
    }
  }

  // ELO / Form headers look like sort buttons (v2.8.7, ELO v3.7.1): a pill with a sort icon, lit up when that
  // sort is on, so people can tell they're clickable. One page-level style rule.
  const SORT_ICON = '<svg viewBox="0 0 12 12" aria-hidden="true"><path class="u" d="M3.5 5 6 2.5 8.5 5"/><path class="d" d="M3.5 7 6 9.5 8.5 7"/></svg>';
  function sortHead(th, label, on) {
    if (!document.getElementById("kee-sort-css")) {
      const st = document.createElement("style");
      st.id = "kee-sort-css";
      st.textContent = `.kee-sb { display: inline-flex; align-items: center; gap: 5px; padding: 3px 7px 3px 9px; border-radius: 6px;
          border: 1px solid rgba(255,255,255,.14); background: rgba(255,255,255,.04); transition: background .15s, border-color .15s, color .15s; }
        .kee-sb svg { width: 11px; height: 11px; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
        .kee-sb svg path { opacity: .45; }
        th:hover > .kee-sb { border-color: rgba(255,255,255,.32); background: rgba(255,255,255,.09); color: #fff; }
        .kee-sb.on { color: #fbbf24; border-color: rgba(251,191,36,.55); background: rgba(251,191,36,.10); }
        .kee-sb.on svg path.d { opacity: 1; } .kee-sb.on svg path.u { opacity: .2; }`;
      document.head.append(st);
    }
    const key = `${label}|${on}`;
    if (th.dataset.keeSb === key) return;
    th.dataset.keeSb = key;
    th.textContent = "";
    const b = document.createElement("span");
    b.className = "kee-sb" + (on ? " on" : "");
    b.append(label);
    b.insertAdjacentHTML("beforeend", SORT_ICON);
    th.append(b);
  }

  // ---------- leaderboard: Friends board (v6.6.6, Miroslav's QoL pick 48) ----------
  // An extra board next to Karasu's Global / Weekly / Country tabs: you and your Karasu friends ranked by Elo. Names, pictures
  // and Elo are the ones Karasu's own page already holds in its friend list (page-bridge.js reads them there), so it asks for nothing.
  // It is our own table with Karasu's classes, in place of Karasu's results (hidden, never edited), so the Form column and
  // sorting work on it too. Any Karasu tab goes back.
  let lbx = null; // null | { kind: "friends" }
  try { lbx = JSON.parse(sessionStorage.getItem("kee-lbx") || "null"); } catch { lbx = null; }
  if (lbx?.kind !== "friends") lbx = null;
  let lbxQuery = "", lbxData = null, lbxErr = "", lbxRun = 0, lbxBusy = false, lbxSearchT = 0;
  let lbxHead = ["#", "Player", "ELO", "Lvl"];
  const LBX_TH = "px-4 py-2.5 text-left font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground";
  const lbxMe = () => karasuMe() || (settings.mySteam ? String(settings.mySteam) : null);
  function lbxSet(v) {
    lbx = v;
    lbxData = null; lbxErr = ""; lbxRun++; lbxBusy = false;
    lbxQuery = (document.querySelector(".leaderboard-search input")?.value || "").trim();
    try { if (v) sessionStorage.setItem("kee-lbx", JSON.stringify(v)); else sessionStorage.removeItem("kee-lbx"); } catch { /* private mode */ }
    if (!v) { document.documentElement.removeAttribute("data-kee-lbx"); document.querySelector("[data-kee-lbx-panel]")?.remove(); }
    else lbxLoad();
    decorateLeaderboard();
  }
  // The friend list from Karasu's page (page-bridge.js). null if the bridge didn't answer.
  const lbxAskFriends = () => new Promise((res) => {
    const on = (e) => {
      if (e.source !== window || !e.data || e.data.keeFriendElo !== true) return;
      window.removeEventListener("message", on); clearTimeout(t); res(e.data);
    };
    const t = setTimeout(() => { window.removeEventListener("message", on); res(null); }, 1500);
    window.addEventListener("message", on);
    window.postMessage({ keeAsk: "friendElo" }, location.origin);
  });
  async function lbxFriends() {
    const me = lbxMe();
    if (!me) throw new Error("login");
    let a = null;
    for (let i = 0; i < 8; i++) { // Karasu fills its friend list a moment after the page loads
      a = await lbxAskFriends();
      if (!a || a.list?.length) break;
      await new Promise((r) => setTimeout(r, 700));
    }
    if (!a) throw new Error("bridge");
    const rows = (a.list || []).filter((f) => !f.pending && /^\d{5,20}$/.test(f.id) && f.id !== me && Number.isFinite(f.elo)).map((f) => ({ steam_id: f.id, name: f.name, avatar_url: f.avatar, elo: f.elo }));
    let self = null;
    try { self = JSON.parse(localStorage.getItem("karasu:me") || "null"); } catch { /* not there */ }
    const elo = myElo() ?? settings.myElo;
    if (Number.isFinite(elo)) rows.push({ steam_id: me, name: self?.name || sidebarName() || "You", avatar_url: self?.avatar_url || "", elo });
    rows.sort((x, y) => y.elo - x.elo || x.name.localeCompare(y.name)).forEach((r, i) => { r.rank = i + 1; });
    return { rows, me };
  }
  async function lbxLoad() {
    if (!lbx) return;
    const run = ++lbxRun;
    lbxBusy = true;
    try {
      const data = await lbxFriends();
      if (run !== lbxRun) return;
      lbxData = data; lbxErr = "";
    } catch (e) {
      if (run !== lbxRun) return;
      lbxData = null; lbxErr = e?.message === "login" ? "login" : "error";
    }
    lbxBusy = false;
    if (alive()) decorateLeaderboard();
  }
  function lbxCss() {
    if (document.getElementById("kee-lbx-css")) return;
    const st = document.createElement("style");
    st.id = "kee-lbx-css";
    st.textContent = `
      html[data-kee-lbx] .leaderboard-results:not([data-kee-lbx-panel]), html[data-kee-lbx] .leaderboard-podium { display: none !important; }
      html[data-kee-lbx] .leaderboard-board.is-active:not([data-kee-lbt]) { color: rgb(143,140,132) !important; background: rgba(244,243,239,.035) !important; }
      [data-kee-lbx-panel] .kee-lbx-info { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; padding: 10px 16px; border-bottom: 1px solid hsl(var(--border));
        font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 11px; letter-spacing: .12em; text-transform: uppercase; color: hsl(var(--muted-foreground)); }
      [data-kee-lbx-panel] .kee-lbx-info b { color: hsl(var(--foreground)); font-weight: 700; letter-spacing: .06em; }
      [data-kee-lbx-panel] .kee-lbx-info .you { color: #67e8f9; }
      [data-kee-lbx-panel] .kee-lbx-msg { padding: 40px 16px; text-align: center; font-size: 13px; color: hsl(var(--muted-foreground)); }
      [data-kee-lbx-panel] .kee-lbx-msg b { display: block; margin-bottom: 4px; font-size: 14px; color: hsl(var(--foreground)); }`;
    document.head.append(st);
  }
  function lbxToolbar() {
    const boards = document.querySelector(".leaderboard-boards");
    const on = /^\/leaderboard/.test(location.pathname) && !!boards && feat("featLeaderboard");
    if (!on) {
      document.documentElement.removeAttribute("data-kee-lbx");
      document.querySelectorAll("[data-kee-lbt], [data-kee-lbx-panel]").forEach((x) => x.remove());
      return false;
    }
    lbxCss();
    const kb = [...boards.querySelectorAll(".leaderboard-board:not([data-kee-lbt])")];
    if (kb.length < 3) return false;
    if (!boards.dataset.keeLbx) {
      boards.dataset.keeLbx = "1";
      // Any of Karasu's own tabs takes you back to Karasu's board.
      boards.addEventListener("click", (e) => { const b = e.target.closest(".leaderboard-board"); if (b && !b.hasAttribute("data-kee-lbt") && lbx) lbxSet(null); }, true);
    }
    const input = document.querySelector(".leaderboard-search input");
    if (input && !input.dataset.keeLbx) {
      input.dataset.keeLbx = "1";
      input.addEventListener("input", () => {
        if (!lbx) return;
        clearTimeout(lbxSearchT);
        lbxSearchT = setTimeout(() => {
          lbxQuery = input.value.trim();
          decorateLeaderboard();
        }, 300);
      });
    }
    let fb = boards.querySelector('[data-kee-lbt="friends"]');
    if (!fb) {
      fb = h("button", "", "Friends");
      fb.type = "button";
      fb.setAttribute("data-kee-lbt", "friends");
      fb.title = "You and your Karasu friends, ranked by Elo (Karasu ELO Estimator)";
      fb.addEventListener("click", () => { if (lbx?.kind !== "friends") lbxSet({ kind: "friends" }); });
    }
    // After Karasu's own buttons (outside its list).
    if (boards.lastElementChild !== fb) boards.append(fb);
    const cls = "leaderboard-board " + (lbx ? "is-active" : "text-muted-foreground hover:text-foreground");
    if (fb.className !== cls) fb.className = cls;
    fb.setAttribute("aria-pressed", String(!!lbx));
    if (lbx) document.documentElement.setAttribute("data-kee-lbx", lbx.kind); else document.documentElement.removeAttribute("data-kee-lbx");
    return true;
  }
  // Our board's results box (built after Karasu's, which our CSS hides). Returns its table, or null.
  function lbxPanel(onPage) {
    const orig = document.querySelector(".leaderboard-results:not([data-kee-lbx-panel])");
    let panel = document.querySelector("[data-kee-lbx-panel]");
    if (!lbx || !onPage || !orig) { panel?.remove(); return null; }
    // Header words from Karasu's own table (its language).
    const kt = orig.querySelector("table.leaderboard-table");
    if (kt?.tHead?.rows[0]) {
      const t = [...kt.tHead.rows[0].cells].filter((c) => !c.hasAttribute(RBOX)).map((c) => c.textContent.trim());
      if (t.length >= 4) lbxHead = t.slice(0, 4);
    }
    if (!lbxData && !lbxBusy && !lbxErr) lbxLoad();
    const me = lbxMe();
    let rows = lbxData?.rows || [];
    const q = lbxQuery.toLowerCase();
    if (q) rows = rows.filter((r) => String(r.name).toLowerCase().includes(q));
    const key = JSON.stringify([q, lbxErr, !!lbxData, lbxHead, me, rows.map((r) => [r.rank, r.steam_id, r.name, r.elo, r.avatar_url])]);
    if (panel && panel.dataset.key === key && panel.previousElementSibling === orig) return panel.querySelector("table");
    panel?.remove();
    panel = h("div", "leaderboard-results mt-6");
    panel.setAttribute("data-kee-lbx-panel", "");
    panel.dataset.key = key;
    // Info line: which board, how many players, your place.
    const info = h("div", "kee-lbx-info");
    info.append(h("b", "", "Friends"), `·  ${lbxData ? `${lbxData.rows.length} player${lbxData.rows.length === 1 ? "" : "s"}` : "…"}`);
    const mine = lbxData?.rows.find((r) => r.steam_id === lbxData.me);
    if (mine) info.append(h("span", "you", `·  You #${mine.rank}`));
    panel.append(info);
    const msg = (title, text) => { const m = h("div", "kee-lbx-msg"); m.append(h("b", "", title), text || ""); panel.append(m); };
    let table = null;
    if (lbxErr === "login") msg("Log in to see your friends", "Your friend list comes from your Karasu account.");
    else if (lbxErr) msg("Couldn't read your friend list", "Reload the page and try again.");
    else if (!lbxData) msg("Loading…");
    else if (!rows.length) {
      if (q) msg("No players found");
      else msg("No friends yet", "Add friends on Karasu and they'll show up here.");
    } else {
      const wrap = h("div", "overflow-x-auto");
      table = h("table", "leaderboard-table w-full border-collapse");
      const htr = h("tr", "border-b border-border");
      const thx = ["w-14 text-center", "", "text-right", "text-center"];
      lbxHead.forEach((t, i) => htr.append(h("th", `${LBX_TH} ${thx[i]}`.trim(), t)));
      table.createTHead().append(htr);
      const body = table.createTBody();
      for (const r of rows) {
        const steam = String(r.steam_id || "");
        const elo = Number(r.elo) || 0;
        const tr = h("tr", "leaderboard-row relative cursor-pointer transition-colors " + (steam === me ? "bg-primary/10" : "hover:bg-muted/40"));
        tr.tabIndex = 0;
        const go = () => { if (/^\d+$/.test(steam)) location.assign(`/players/${steam}`); };
        tr.addEventListener("click", (e) => { if (!e.target.closest("a")) go(); });
        tr.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target === tr) go(); });
        const rk = h("span", "font-mono text-[13px] font-bold [font-variant-numeric:tabular-nums]", String(r.rank));
        rk.style.color = r.rank === 1 ? "hsl(45 95% 60%)" : r.rank <= 3 ? "hsl(var(--primary))" : "hsl(var(--muted-foreground))";
        const c0 = h("td", "relative px-4 py-3 text-center"); c0.append(rk);
        const a = h("a", "grid min-h-12 cursor-pointer group/playerlink gap-2 grid-cols-[52px_1fr] leaderboard-player");
        a.href = `/players/${steam}`;
        const av = h("div", "flex flex-col relative items-center justify-center");
        const box = h("span", "inline-flex items-center justify-center font-normal text-foreground select-none shrink-0 bg-secondary overflow-hidden h-10 w-10 text-xs rounded-md outline-2 outline-offset-2 outline-transparent transition-[transform,outline-color] duration-150 group-hover/playerlink:scale-[1.06] group-hover/playerlink:outline-[hsl(var(--tac-amber))]");
        if (/^https:\/\//.test(r.avatar_url || "")) {
          const img = h("img", "h-full w-full object-cover select-none");
          img.setAttribute("role", "img"); img.src = r.avatar_url; img.alt = r.name; img.draggable = false;
          box.append(img);
        } else box.textContent = String(r.name || "?").slice(0, 2).toUpperCase();
        av.append(box);
        const nm = h("div", "flex items-center");
        const nm2 = h("div", "text-left text-sm");
        nm2.append(h("div", "transition-colors group-hover/playerlink:text-[hsl(var(--tac-amber))]", r.name));
        nm.append(nm2);
        a.append(av, nm);
        const c1 = h("td", "px-4 py-2.5"); c1.append(a);
        const c2 = h("td", "px-4 py-3 text-right font-mono text-sm font-bold text-foreground [font-variant-numeric:tabular-nums]", elo.toLocaleString());
        const lv = M.level(elo);
        const ls = h("span", "leaderboard-level font-mono text-xs font-bold", lv.label);
        ls.style.color = lv.color;
        const c3 = h("td", "px-4 py-3 text-center"); c3.append(ls);
        tr.append(c0, c1, c2, c3);
        body.append(tr);
      }
      wrap.append(table);
      panel.append(wrap);
    }
    orig.after(panel);
    return table;
  }

  function decorateLeaderboard() {
    const lbxOn = lbxToolbar();
    const lbxT = lbxPanel(lbxOn);
    const table = lbx && lbxOn ? lbxT : document.querySelector("table.leaderboard-table");
    const ours = table ? table.querySelectorAll(`[${RBOX}="lbh"], [${RBOX}="lb"], [${RBOX}="lbeh"]`) : [];
    const unhideElo = () => table?.querySelectorAll("th[data-kee-elo-hidden]").forEach((x) => { x.style.display = ""; x.removeAttribute("data-kee-elo-hidden"); });
    if (!table || !feat("featLeaderboard") || !/^\/leaderboard/.test(location.pathname)) { ours.forEach((x) => x.remove()); unhideElo(); formPodium(null); return; }
    if (!lbCache) return; // still reading the stored cache
    const head = table.tHead?.rows[0];
    const ths = head ? [...head.cells].filter((c) => !c.hasAttribute(RBOX)) : [];
    const eloCol = ths.findIndex((c) => /^elo$/i.test(c.textContent.trim()));
    const lvlCol = ths.findIndex((c) => /^lvl$/i.test(c.textContent.trim()));
    if (eloCol < 0) { ours.forEach((x) => x.remove()); unhideElo(); return; }
    // ELO header as a sort button too (v3.7.1): lit while the page is in Karasu's own Elo order;
    // clicking it switches the Form sort off. Karasu's own header is only hidden (never
    // edited, so its re-renders keep working) and our copy stands in its place.
    let eth = head.querySelector(`[${RBOX}="lbeh"]`);
    if (!eth || eth.nextElementSibling !== ths[eloCol]) {
      eth?.remove();
      eth = ths[eloCol].cloneNode(false);
      eth.removeAttribute("style");
      eth.setAttribute(RBOX, "lbeh");
      eth.style.cursor = "pointer";
      eth.style.userSelect = "none";
      eth.addEventListener("click", () => { if (!lbSort) return; lbSort = false; save("local", { [LB_SORT]: false }); decorateLeaderboard(); });
      ths[eloCol].before(eth);
    }
    if (ths[eloCol].style.display !== "none") { ths[eloCol].style.display = "none"; ths[eloCol].setAttribute("data-kee-elo-hidden", ""); }
    const byElo = !lbSort;
    sortHead(eth, "ELO", byElo);
    eth.title = byElo ? "Karasu's Elo order (sorted by Elo)." : "Click to sort this page by Elo again (Karasu's order).";
    const after = lvlCol >= 0 ? lvlCol : eloCol;
    let th = head.querySelector(`[${RBOX}="lbh"]`);
    if (!th) {
      th = ths[after].cloneNode(false);
      th.setAttribute(RBOX, "lbh");
      th.style.cursor = "pointer";
      th.style.userSelect = "none";
      th.addEventListener("click", () => { lbSort = !lbSort; save("local", { [LB_SORT]: lbSort }); decorateLeaderboard(); });
      ths[after].after(th);
    }
    sortHead(th, "Form", lbSort);
    th.title = "Form: the Elo each player's HLTV plays like, and the level that would be, for players you came across in the last 24 hours. A 1.10 HLTV plays like their own Elo. "
      + (lbSort ? "Sorted by form on this page; click to go back to Karasu's order." : "Click to sort this page by form.");
    for (const tr of table.querySelectorAll("tr.leaderboard-row")) {
      const steam = tr.querySelector('a[href*="/players/"]')?.getAttribute("href").match(/\/players\/(\d+)/)?.[1];
      const cells = [...tr.cells].filter((c) => !c.hasAttribute(RBOX));
      const elo = cells[eloCol] ? toInt(cells[eloCol].textContent) : NaN;
      let td = tr.querySelector(`[${RBOX}="lb"]`);
      if (!steam || !Number.isFinite(elo) || !cells[after]) { td?.remove(); continue; }
      const link = tr.querySelector('a[href*="/players/"]');
      const c = knownForm(steam, tr.querySelector("img[role=img]")?.alt || link.textContent.trim(), elo);
      tr.dataset.keeFe = !c ? "" : c.r !== null ? Math.max(0, Math.round(M.formElo(elo, c.r, c.n))) : elo;
      const key = c ? `${steam}|${elo}|${c.r}|${c.n}` : `${steam}|${elo}|-`;
      if (td && td.dataset.key === key && td.previousElementSibling === cells[after]) continue;
      td?.remove();
      td = cells[after].cloneNode(false);
      td.removeAttribute("style");
      td.setAttribute(RBOX, "lb");
      td.dataset.key = key;
      const host = h("span");
      const root = host.attachShadow({ mode: "open" });
      const style = h("style");
      style.textContent = RCSS + `.lbf { display: inline-flex; align-items: center; justify-content: flex-start; gap: 6px; font-size: 13px; font-weight: 800;
        font-variant-numeric: tabular-nums; white-space: nowrap; min-width: 118px; text-align: left; vertical-align: middle; } .lbf.wait { color: #4b4c55; font-weight: 600; }
`;
      if (!c) {
        root.append(style, h("span", "lbf wait", "–"));
        td.title = "Not seen lately. Their form shows here after you've seen them in a match room or opened their profile.";
      } else if (c.r === null) {
        // No rated games yet (v2.7.7): form = their Elo, with their real level and no tier or trend.
        const lv = M.level(elo);
        const box = h("span", "lbf");
        const x = h("span", "hx");
        x.style.setProperty("--lc", lv.color);
        x.append(hexSvg(lv, 22));
        const v = h("span", "", elo.toLocaleString());
        v.style.color = lv.color;
        box.append(x, v);
        root.append(style, box);
        td.title = `No rated games yet, so form = their Elo · ${lv.label}`;
      } else {
        const fe = Math.max(0, Math.round(M.formElo(elo, c.r, c.n)));
        const lv = M.level(fe);
        const box = h("span", "lbf");
        const x = h("span", "hx");
        x.style.setProperty("--lc", lv.color);
        x.append(hexSvg(lv, 22));
        const gap = fe - elo, tier = formTier(gap, elo);
        const v = h("span", "", fe.toLocaleString());
        v.style.color = lv.color;
        box.append(x, tierMark(v, gap, elo));
        root.append(style, box);
        td.title = (tier ? `${tierWhy(gap, elo)}. ` : "") + formPlain(elo, fe, c.r, c.n) + seenAgo(c);
      }
      td.append(host);
      cells[after].after(td);
    }
    sortLeaderboard(table);
    formPodium(table, eloCol);
  }

  // While the page is sorted by form, Karasu's top-3 podium is hidden and a copy of it shows the
  // page's top 3 by form instead: same cards, with their form Elo as the big number (coloured by the
  // level it would be) and their real Elo underneath. Switching the sort off removes the copy and
  // shows Karasu's podium again. Karasu's own podium is never edited, only hidden, so its re-renders
  // keep working. Clicking a card opens the player through the row's own link (no page reload).
  function formPodium(table, eloCol) {
    const orig = document.querySelector(".leaderboard-podium:not([data-kee-podium])");
    let copy = document.querySelector("[data-kee-podium]");
    const off = () => { copy?.remove(); if (orig && orig.style.display === "none") orig.style.display = ""; };
    if (!table || !lbSort || !orig) return off();
    const head = [...table.tHead.rows[0].cells].filter((c) => !c.hasAttribute(RBOX));
    const wlCol = head.findIndex((c) => /w\/l\s*%/i.test(c.textContent));
    const top = [...table.querySelectorAll("tr.leaderboard-row")]
      .filter((tr) => tr.dataset.keeFe !== "" && tr.dataset.keeFe !== undefined)
      .sort((a, b) => Number(b.dataset.keeFe) - Number(a.dataset.keeFe)).slice(0, 3)
      .map((tr) => {
        const cells = [...tr.cells].filter((c) => !c.hasAttribute(RBOX));
        const link = tr.querySelector('a[href*="/players/"]');
        const img = tr.querySelector("img[role=img]") || tr.querySelector("img");
        return { tr, link, href: link?.getAttribute("href") || "", avatar: img?.src || "", name: img?.alt || link?.textContent.trim() || "",
          flag: tr.querySelector(".timezone-flag"), elo: toInt(cells[eloCol]?.textContent || ""), fe: Number(tr.dataset.keeFe),
          wl: wlCol >= 0 ? (cells[wlCol]?.textContent.trim() || "") : "" };
      });
    if (top.length < 3) return off();
    const key = top.map((t) => `${t.href}|${t.fe}|${t.elo}|${t.wl}`).join(",");
    if (copy && copy.dataset.keePodium === key && copy.previousElementSibling === orig) { orig.style.display = "none"; return; }
    copy?.remove();
    copy = orig.cloneNode(true);
    copy.setAttribute("data-kee-podium", key);
    copy.classList.remove("opacity-0", "translate-y-5");
    copy.style.display = ""; // the original is usually hidden by now, and the clone would inherit that
    copy.style.opacity = "1";
    copy.style.transform = "none";
    copy.title = "Top 3 of this page by form (Karasu ELO Estimator). Click the Form header to go back to Karasu's podium.";
    for (const card of copy.querySelectorAll("a.podium-card")) {
      const place = toInt(card.querySelector(".podium-placement")?.textContent || "");
      const t = top[place - 1];
      if (!t) continue;
      card.setAttribute("href", t.href);
      card.addEventListener("click", (e) => { if (t.link && !e.ctrlKey && !e.metaKey && !e.shiftKey && e.button === 0) { e.preventDefault(); t.link.click(); } });
      // The cards carry the original players' own cosmetics (card background, avatar effect, Karasu+ badge): drop them.
      card.querySelectorAll(".podium-player-surface > .bg-cover, .podium-premium-badge").forEach((x) => x.remove());
      card.querySelectorAll(".kp-cosmetic").forEach((x) => { x.className = "rounded-full"; });
      const img = card.querySelector(".podium-player-avatar img");
      if (img) { img.src = t.avatar; img.alt = t.name; }
      const flag = card.querySelector(".podium-name .timezone-flag");
      if (flag && t.flag) flag.replaceWith(t.flag.cloneNode(true)); else flag?.remove();
      const nm = card.querySelector(".podium-name .truncate");
      if (nm) nm.textContent = t.name;
      const lv = M.level(t.fe);
      const pe = card.querySelector(".podium-player-elo");
      if (pe) pe.textContent = `${t.elo.toLocaleString()} ELO`;
      const rec = card.querySelector(".podium-record");
      if (rec) rec.textContent = t.wl ? `${t.wl} W/L%` : "";
      const score = card.querySelector(".podium-score");
      if (score) {
        const strong = score.querySelector("strong"), unit = score.querySelector("span");
        if (strong) { strong.textContent = t.fe.toLocaleString(); strong.style.color = lv.color; }
        if (unit) unit.textContent = "FORM";
      }
      card.title = `${t.name}: form ${t.fe.toLocaleString()} (${t.fe - t.elo >= 0 ? "+" : "−"}${Math.abs(t.fe - t.elo).toLocaleString()} on their ${t.elo.toLocaleString()} Elo)`;
    }
    orig.style.display = "none";
    orig.after(copy);
  }

  // The # cell's own text node (Karasu's rank). We only ever change its value, never replace it,
  // so Karasu's re-render keeps working. Original rank lives in data-kee-rank; when Karasu writes a
  // new number (another page), the text no longer matches what we wrote and is read afresh.
  const rankNode = (tr) => {
    const cell = tr.cells[0];
    if (!cell) return null;
    const w = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) if (/\d/.test(n.nodeValue)) return n;
    return null;
  };
  function origRank(tr, i) {
    const node = rankNode(tr);
    const shown = node ? node.nodeValue.trim() : "";
    if (!tr.dataset.keeRank || shown !== tr.dataset.keeShown) {
      const n = parseInt(shown.replace(/\D/g, ""), 10);
      tr.dataset.keeRank = Number.isFinite(n) ? n : 1e6 + i;
      tr.dataset.keeShown = shown;
    }
    return Number(tr.dataset.keeRank);
  }
  function showRank(tr, n) {
    const node = rankNode(tr);
    if (!node) return;
    const txt = String(n);
    if (node.nodeValue.trim() !== txt) node.nodeValue = txt;
    tr.dataset.keeShown = txt;
  }

  // Sorting by form only moves the 50 rows already on the page (sorting all 11,000 players would
  // need everyone's rating). The order is worked out fresh every time, so it holds when Karasu
  // redraws the rows, and switching it off puts them back in Karasu's rank order. While sorted, the # column counts
  // 1, 2, 3… in form order (from the page's first rank, so page 2 starts at 51); switching back
  // restores Karasu's ranks.
  function sortLeaderboard(table) {
    const rows = [...table.querySelectorAll("tr.leaderboard-row")];
    const on = lbSort;
    if (!rows.length || (!on && !table.dataset.keeSorted)) return;
    const val = (x) => (x ? Number(x) : -1);
    const keyed = rows.map((tr, i) => ({ tr, rank: origRank(tr, i), fe: val(tr.dataset.keeFe) }));
    keyed.sort((a, b) => (on ? b.fe - a.fe : 0) || a.rank - b.rank);
    const first = Math.min(...keyed.map((k) => k.rank).filter((r) => r < 1e6));
    keyed.forEach((k, i) => {
      if (on) showRank(k.tr, (Number.isFinite(first) ? first : 1) + i);
      else if (k.rank < 1e6) showRank(k.tr, k.rank);
    });
    if (on) table.dataset.keeSorted = "1"; else delete table.dataset.keeSorted;
    if (keyed.every((k, i) => k.tr === rows[i])) return;
    // Move the rows only among themselves: Karasu's (Vue) row list is fenced by empty text anchors
    // in the tbody, and a row appended after the closing anchor sits outside the list, so Karasu's
    // next redraw (Global / Weekly / Country) put rows in the wrong places (fixed v3.7.2).
    const body = rows[0].parentElement;
    const end = rows[rows.length - 1].nextSibling;
    for (const k of keyed) if (k.tr.parentElement === body) body.insertBefore(k.tr, end);
  }

  // ---------- profile page: Plays like (form Elo) ----------
  // Under "Level 3 · 294 to next" on any player's profile: the same HLTV-form Elo the match room uses
  // (Elo + 700 x (rating − 1.10)) as the level they're playing at. The Level outlook card that sat under it
  // (Elo per game, games to the next level, leaderboard race) was removed in v6.0.9.
  const PBOX = "data-kee-profile";
  const PCSS = `
    :host { display: block; margin-top: 8px; font-family: inherit; }
    .est { --c: #a1a1aa; --c2: rgba(161,161,170,.10);
      position: relative; overflow: hidden; padding: 9px 11px 9px 13px; border-radius: 10px; color: #e7e7ea;
      background: radial-gradient(120% 160% at 0% 0%, var(--c2), transparent 55%), linear-gradient(180deg, #16181f, #0f1116);
      border: 1px solid rgba(255,255,255,.07);
      box-shadow: 0 8px 24px rgba(0,0,0,.35), inset 0 1px 0 rgba(255,255,255,.04);
      font-size: 12px; font-weight: 600; line-height: 1.3; animation: in .35s ease-out both; }
    .est.up { --c: #4ade80; --c2: rgba(74,222,128,.14); }
    .est.dn { --c: #f87171; --c2: rgba(248,113,113,.14); }
    .est::before { content: ""; position: absolute; left: 0; top: 0; bottom: 0; width: 3px;
      background: var(--c); box-shadow: 0 0 12px var(--c); }
    @keyframes in { from { opacity: 0; transform: translateY(-4px); } }

    .head { display: flex; align-items: flex-end; justify-content: space-between; gap: 12px; }
    .tag { font-size: 9.5px; letter-spacing: .12em; text-transform: uppercase; color: #8a8b96; font-weight: 700; }
    .go { margin-top: 2px; font-size: 16px; font-weight: 800; color: #fff; letter-spacing: -.01em; white-space: nowrap; }
    .go .ar { color: var(--c); text-shadow: 0 0 12px var(--c); margin-right: 4px; }
    .go small { font-size: 12px; font-weight: 600; color: #a1a1aa; margin-left: 6px; }
    .lbp { margin-top: 2px; font-size: 11.5px; font-weight: 600; color: #a1a1aa; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .head > div:first-child { min-width: 0; }
    .lbp b { color: var(--rc, rgb(14 165 201)); font-weight: 800; }
    .pace { text-align: right; flex: none; }
    .pace b { display: block; font-size: 20px; font-weight: 800; line-height: 1; color: var(--c);
      text-shadow: 0 0 18px var(--c2); font-variant-numeric: tabular-nums; letter-spacing: -.02em; }
    .pace small { font-size: 10px; color: #6f707b; font-weight: 600; }

    .track { display: flex; align-items: center; gap: 8px; margin: 8px 0 1px; }
    .hex { --lc: #8a8b96; position: relative; width: 24px; height: 26px; flex: none; }
    .hex svg { display: block; width: 100%; height: 100%; filter: drop-shadow(0 0 5px color-mix(in srgb, var(--lc) 45%, transparent)); }
    .hex path { fill: color-mix(in srgb, var(--lc) 18%, #111319); stroke: var(--lc); stroke-width: 3; }
    .hex.dim { opacity: .45; }
    .inf { --lc: #8a8b96; width: 24px; height: 26px; flex: none; display: grid; place-items: center; font-size: 24px; font-weight: 700; line-height: 1;
      color: var(--lc); text-shadow: 0 0 8px color-mix(in srgb, var(--lc) 60%, transparent); cursor: help; }
    .inf.rk { width: auto; min-width: 24px; font-size: 14px; font-weight: 800; font-variant-numeric: tabular-nums; }
    .rail { position: relative; flex: 1; height: 6px; border-radius: 4px; background: rgba(255,255,255,.07); }
    .rail .now { position: absolute; left: 0; top: 0; bottom: 0; border-radius: 4px; opacity: .9;
      background: linear-gradient(90deg, var(--lc, #8a8b96), var(--lc2, var(--lc, #8a8b96))); }
    .rail .ghost { position: absolute; top: 0; bottom: 0; border-radius: 4px;
      background: repeating-linear-gradient(135deg, var(--c) 0 4px, color-mix(in srgb, var(--c) 35%, transparent) 4px 8px);
      box-shadow: 0 0 10px var(--c2); animation: pulse 2.2s ease-in-out infinite; }
    .rail .dot { position: absolute; top: 50%; width: 10px; height: 10px; margin: -5px 0 0 -5px; border-radius: 50%;
      background: #fff; box-shadow: 0 0 0 2px #0f1116, 0 0 8px rgba(255,255,255,.6); }
    @keyframes pulse { 50% { opacity: .55; } }
    .track.hasf { margin-top: 26px; }
    .rail .lens { position: absolute; top: -6px; bottom: -6px; border-radius: 7px;
      background: linear-gradient(90deg, transparent, rgba(255,255,255,.07) 12%, rgba(255,255,255,.07) 88%, transparent); }
    .rail .mtk { position: absolute; top: -4px; width: 1px; height: 3px; background: rgba(255,255,255,.28); }
    .rail .mtk::after { content: ""; position: absolute; top: 9px; left: 0; width: 1px; height: 3px; background: rgba(255,255,255,.28); }
    .rail .dot { z-index: 3; }
    .rail .pin { position: absolute; top: 50%; width: 0; z-index: 2; cursor: help; }
    .rail .pin::before { content: ""; position: absolute; left: -1.5px; width: 3px; height: 22px; border-radius: 2px; }
    .rail .pin.f::before { bottom: -8px; background: #22d3ee; box-shadow: 0 0 0 1px #0f1116, 0 0 8px rgba(34,211,238,.6); }
    .rail .pin.b::before { top: -8px; background: #f87171; box-shadow: 0 0 0 1px #0f1116, 0 0 8px rgba(248,113,113,.5); }
    .rail a.chip { text-decoration: none; cursor: pointer; transition: filter .15s, box-shadow .15s; }
    .rail a.chip:hover { filter: brightness(1.25); text-decoration: none; }
    .rail a.chip:hover .nm { text-decoration: underline; text-underline-offset: 2px; }
    .rail .chip { position: absolute; left: 0; transform: translateX(-50%); display: inline-flex; gap: 4px; align-items: center;
      white-space: nowrap; padding: 2px 6px; border-radius: 5px; font-size: 10px; font-weight: 600; line-height: 1.2; font-style: normal; }
    .rail .pin.l .chip { transform: translateX(-3px); } .rail .pin.r .chip { transform: translateX(calc(-100% + 3px)); }
    .rail .chip b { color: #fff; font-weight: 800; }
    .rail .chip .nm { max-width: 92px; overflow: hidden; text-overflow: ellipsis; }
    .rail .chip em { font-style: normal; font-weight: 800; margin-left: 2px; }
    .rail .chip .oa { font-weight: 800; font-size: 12px; line-height: 1; opacity: .8; }
    .rail .pin.out::before { opacity: .6; }
    .rail .pin.f .chip { bottom: 14px; color: #cffafe; background: color-mix(in srgb, #22d3ee 14%, #14161c);
      border: 1px solid rgba(34,211,238,.55); box-shadow: 0 0 10px rgba(34,211,238,.25); }
    .rail .pin.b .chip { top: 14px; color: #fecaca; background: color-mix(in srgb, #f87171 12%, #14161c); border: 1px solid rgba(248,113,113,.5); }
    .rail .pin.f .chip em { color: #22d3ee; } .rail .pin.b .chip em { color: #f87171; }
    .scale { display: flex; justify-content: space-between; align-items: center; margin: 10px 0 0; font-size: 10px; font-weight: 600;
      color: #6f707b; font-variant-numeric: tabular-nums; }
    .scale.hasb { margin-top: 26px; margin-bottom: -12px; }
    .scale.hasme { margin-top: 22px; margin-bottom: -6px; }
    .scale.hasme .end { top: -18px; }
    .rail .pin.me { z-index: 4; cursor: default; } .rail .pin.me::before { display: none; }
    .rail .pin.me .chip { top: 9px; padding: 1px 7px; gap: 3px; align-items: baseline; color: #111319; font-size: 11.5px; font-weight: 800;
      font-variant-numeric: tabular-nums; background: #fff; border: 0; border-radius: 9px; box-shadow: 0 0 0 2px #0f1116, 0 0 8px rgba(255,255,255,.45); }
    .rail .pin.me .chip b { color: #111319; }
    .rail .pin.me .chip::before { content: ""; position: absolute; left: clamp(8px, calc(50% - var(--pt, 0px)), calc(100% - 8px)); top: -3px; width: 6px; height: 6px; margin-left: -3px; background: #fff; transform: rotate(45deg); z-index: -1; }
    .rail .pin.l.me .chip::before { left: 9px; } .rail .pin.r.me .chip::before { left: calc(100% - 9px); }
    .rail .pin.me .chip small { font-size: 8.5px; font-weight: 800; letter-spacing: .1em; color: #52525b; }
    .scale .end { width: 24px; display: flex; justify-content: center; white-space: nowrap; color: #8a8b96; position: relative; top: -6px; }
    .scale.hasb .end { top: -22px; }
    .scale .mid.prj { display: inline-flex; align-items: center; gap: 5px; padding: 2px 7px 2px 5px; border-radius: 5px;
      background: color-mix(in srgb, var(--c) 10%, transparent); border: 1px solid color-mix(in srgb, var(--c) 35%, transparent);
      color: #a1a1aa; font-size: 10.5px; }
    .scale .mid.prj s { display: inline-block; width: 14px; height: 5px; border-radius: 3px; text-decoration: none;
      background: repeating-linear-gradient(135deg, var(--c) 0 3px, color-mix(in srgb, var(--c) 35%, transparent) 3px 6px); }
    .scale .mid.prj i { font-style: normal; font-weight: 800; font-size: 11.5px; color: var(--c); }

    .pills { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 7px; }
    .pill { display: inline-flex; align-items: center; gap: 4px; padding: 2px 6px; border-radius: 5px;
      background: rgba(255,255,255,.04); border: 1px solid rgba(255,255,255,.07);
      font-size: 10.5px; font-weight: 600; color: #a1a1aa; white-space: nowrap; font-variant-numeric: tabular-nums; }
    .pill b { color: #fff; font-weight: 800; }
    .pill b.bad { color: #f87171; } .pill b.good { color: #4ade80; }
    .pill b.up { color: #4ade80; } .pill b.dn { color: #f87171; }
    .pill .hex { width: 14px; height: 15px; }
    .pill .tr { font-weight: 800; font-size: 12px; line-height: 1; cursor: help; }
    .pill.warn { border-color: rgba(251,191,36,.35); color: #fbbf24; }
    .pl { --c: var(--lc); --c2: color-mix(in srgb, var(--lc) 16%, transparent); margin-bottom: 8px;
      display: flex; align-items: center; gap: 11px; }
    .pl .hex { width: 34px; height: 37px; }
    .pl .mid { flex: 1; min-width: 0; }
    .pl .big { margin-top: 2px; font-size: 17px; font-weight: 800; color: #fff; letter-spacing: -.01em; white-space: nowrap; }
    .pl .big .lvn { color: var(--lc); text-shadow: 0 0 12px var(--c2); }
    .pl .big small { font-size: 12px; font-weight: 600; color: #a1a1aa; margin-left: 6px; font-variant-numeric: tabular-nums; }
    .pl .why { margin-top: 2px; font-size: 10.5px; font-weight: 500; color: #8a8b96; font-variant-numeric: tabular-nums;
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .pl .why b { font-weight: 700; color: #d4d4d8; } .pl .why .up { color: #4ade80; } .pl .why .dn { color: #f87171; }
    /* Make "Plays like" stand out: the hex breathes in its level colour. (The sweeping sheen across the card was removed in v2.5.2.) */
    .pl .hex svg { animation: plGlow 2.6s ease-in-out infinite; }
    @keyframes plGlow {
      0%, 100% { filter: drop-shadow(0 0 3px color-mix(in srgb, var(--lc) 35%, transparent)); }
      50% { filter: drop-shadow(0 0 9px color-mix(in srgb, var(--lc) 85%, transparent)); } }
    .pl .big .lvn { animation: plText 2.6s ease-in-out infinite; }
    @keyframes plText { 50% { text-shadow: 0 0 14px color-mix(in srgb, var(--lc) 70%, transparent); } }
    /* Overperforming (form Elo 450+ above real Elo; 500+ before v2.4.9): a light runs round the card's border in
       the form level's colour and gold, the card glows, and the tag and +diff shimmer gold. */
    .pl.hot { border-color: transparent; animation: in .35s ease-out both, hotGlow 2.4s ease-in-out infinite; }
    @keyframes hotGlow {
      0%, 100% { box-shadow: 0 8px 24px rgba(0,0,0,.35), 0 0 0 rgba(0,0,0,0); }
      50% { box-shadow: 0 8px 24px rgba(0,0,0,.35), 0 0 18px color-mix(in srgb, var(--lc) 45%, transparent); } }
    .pl .ring { position: absolute; inset: 0; border-radius: inherit; padding: 1.5px; pointer-events: none; overflow: hidden;
      -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0); -webkit-mask-composite: xor;
      mask: linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0); }
    .pl .ring::before { content: ""; position: absolute; left: 50%; top: 50%; width: 150%; aspect-ratio: 1; translate: -50% -50%;
      background: conic-gradient(from 0deg, rgba(255,255,255,.06) 0 50%, var(--lc) 72%, #fde68a 82%, #fff 84%, rgba(255,255,255,.06) 92%);
      animation: hotSpin 3.2s linear infinite; }
    @keyframes hotSpin { to { rotate: 360deg; } }
    .pl .tag .hotTag { margin-left: 6px; padding: 1px 5px; border-radius: 4px; letter-spacing: .1em;
      color: #1a1205; background: linear-gradient(90deg, #f59e0b, #fde68a, #f59e0b); background-size: 200% 100%;
      animation: hotShine 2.2s linear infinite; }
    /* Unstoppable (+660, v5.2.7): the Overperforming card in Ultimate cyan, faster, with lightning. */
    .pl.ultra { animation: in .35s ease-out both, ultraGlow 1.8s ease-in-out infinite; }
    @keyframes ultraGlow {
      0%, 100% { box-shadow: 0 8px 24px rgba(0,0,0,.35), 0 0 6px rgba(34,211,238,.25); }
      50% { box-shadow: 0 8px 24px rgba(0,0,0,.35), 0 0 22px rgba(34,211,238,.55); } }
    .pl.ultra .ring::before { background: conic-gradient(from 0deg, rgba(255,255,255,.06) 0 45%, #0ea5c9 66%, #fde68a 78%, #fff 80%, #22d3ee 86%, rgba(255,255,255,.06) 94%);
      animation-duration: 2.2s; }
    .pl .tag .ultraTag { margin-left: 6px; padding: 1px 5px; border-radius: 4px; letter-spacing: .1em;
      color: #021a20; background: linear-gradient(90deg, #0ea5c9, #cffafe, #0ea5c9); background-size: 200% 100%;
      animation: hotShine 1.6s linear infinite; box-shadow: 0 0 8px rgba(34,211,238,.5); }
    .pl.ultra .why b { background: linear-gradient(90deg, #22d3ee, #ecfeff, #22d3ee) !important; background-size: 200% 100% !important;
      -webkit-background-clip: text !important; background-clip: text !important; }
    ${BOLT_CSS(".pl .bolts")}
    .pl.hot .why b { background: linear-gradient(90deg, #fbbf24, #fff7d6, #fbbf24); background-size: 200% 100%;
      -webkit-background-clip: text; background-clip: text; color: transparent; animation: hotShine 2.2s linear infinite; }
    @keyframes hotShine { to { background-position: -200% 0; } }
    /* Strong form (form Elo 300+ above real Elo): "on fire", kept small. The bottom edge is a thin
       line of heat that flickers red to orange, and a few tiny embers lift off it, drift and sway
       upward and burn out before they reach the text. Nothing covers the card. (v2.5.4; v2.5.3
       had big soft flames, v2.5.0 a heartbeat.) */
    .pl.warm { border-color: rgba(239,68,68,.4); }
    .pl.warm > :not(.flames):not(.side) { position: relative; z-index: 1; } /* .side stays absolute, top right (v3.6.1) */
    .pl .flames { position: absolute; left: 0; right: 0; bottom: 0; height: 34px; pointer-events: none; z-index: 0; }
    .pl .flames::before { content: ""; position: absolute; left: 0; right: 0; bottom: 0; height: 1.5px;
      background: linear-gradient(90deg, #b91c1c, #dc2626 12%, #f97316 35%, #fde68a 50%, #f97316 65%, #dc2626 88%, #b91c1c);
      background-size: 200% 100%; box-shadow: 0 0 6px rgba(249,115,22,.55), 0 0 14px rgba(239,68,68,.25);
      animation: warmHeat 3.4s ease-in-out infinite, warmFlicker 1.3s steps(6, end) infinite; }
    @keyframes warmHeat { 0%, 100% { background-position: 0 0; } 50% { background-position: 100% 0; } }
    @keyframes warmFlicker { 0%, 100% { opacity: .85; } 20% { opacity: .6; } 45% { opacity: 1; } 70% { opacity: .7; } }
    .pl .flames i { position: absolute; bottom: 1px; width: var(--s); height: var(--s); border-radius: 50%; opacity: 0;
      background: radial-gradient(circle, #fff7ed, #fb923c 45%, rgba(239,68,68,0) 75%); box-shadow: 0 0 4px rgba(249,115,22,.8);
      animation: warmEmber var(--d) ease-out infinite; animation-delay: var(--dl); }
    @keyframes warmEmber {
      0% { opacity: 0; transform: translate(0, 0) scale(1); }
      12% { opacity: .9; }
      50% { transform: translate(var(--sx), -14px) scale(.8); }
      100% { opacity: 0; transform: translate(calc(var(--sx) * -.5), -28px) scale(.3); } }
    .pl .tag .warmTag { margin-left: 6px; padding: 1px 5px; border-radius: 4px; vertical-align: 1px;
      font-size: 8px; letter-spacing: .09em; color: #fff;
      background: linear-gradient(180deg, #dc2626, #b91c1c); box-shadow: inset 0 0 0 1px rgba(254,202,202,.25); }
    .pl.warm .why b { color: #f87171; }
    @media (prefers-reduced-motion: reduce) { .pl .flames::before { animation: none; } .pl .flames i { display: none; } }
    @media (prefers-reduced-motion: reduce) { .pl.hot, .pl .ring::before, .pl .tag .hotTag, .pl .tag .ultraTag, .pl.hot .why b { animation: none; } }
    @media (prefers-reduced-motion: reduce) { .pl .hex svg, .pl .big .lvn, .pl .side .tr { animation: none; } }
    @media (prefers-reduced-motion: reduce) { .est, .rail .ghost { animation: none; } }
    .pl .why .hlv { font-weight: 700; }
    ${HL_CSS}
  `;
  // Plain-language form tooltip (v3.6.0, Miroslav: no formula walls): what Elo their HLTV plays like, and why.
  function formPlain(elo, fe, rating, games) {
    const d = Math.round(fe - elo);
    return `Plays like ${Math.round(fe).toLocaleString()} Elo (${M.level(fe).label}): `
      + (Math.abs(d) < 5 ? `about their own Elo` : `${d > 0 ? "+" : "−"}${Math.abs(d).toLocaleString()} for`)
      + ` a ${rating.toFixed(2)} HLTV` + (Number.isFinite(games) ? ` over the last ${games} games, newest counting most` : "") + `.`
      + (Number.isFinite(games) && games < M.FORM_FULL_GAMES ? ` Only ${games} game${games === 1 ? "" : "s"}, so pulled toward average.` : "")
      + ` (1.10 HLTV is par.)`;
  }



  // The numbers this needs, read from the profile: Elo, last-30 W/L and HLTV rating average.
  function readProfile() {
    const standing = document.querySelector(".profile-identity-standing");
    const eloEl = standing?.querySelector(".profile-identity-elo");
    if (!standing || !eloEl) return null;
    const elo = toInt(eloEl.textContent);
    const tile = (re) => [...document.querySelectorAll(".profile-form-tile")]
      .find((t) => re.test(t.querySelector("dt")?.textContent.trim() || ""))?.querySelector("dd");
    const wl = tile(/^wins\s*\/\s*losses$/i)?.firstChild?.textContent.match(/(\d+)\s*\/\s*(\d+)/);
    const rt = tile(/^rating$/i)?.textContent.match(/\d+\.\d+/);
    const gained = tile(/^elo gained$/i)?.firstChild?.textContent.trim().replace("−", "-").match(/^[+-]?\d+/);
    if (!Number.isFinite(elo) || !wl || !rt) return null;
    const wins = +wl[1], losses = +wl[2];
    if (wins + losses === 0) return null;
    return { standing, elo, wins, losses, rating: Number(rt[0]), gained: gained ? Number(gained[0]) : null };
  }

  let profileKey = "";
  function refreshProfile() {
    const old = document.querySelectorAll(`[${PBOX}]`);
    const p = feat("featProfile") && /^\/players\//.test(location.pathname) ? readProfile() : null;
    if (!p) { old.forEach((b) => b.remove()); profileKey = ""; return; }
    const steam = location.pathname.match(/^\/players\/(\d+)/)?.[1] || null;
    if (steam) seeForm(steam, document.querySelector(".profile-identity-name")?.getAttribute("title"), p.elo, p.rating, p.wins + p.losses);
    const key = `${location.pathname}|${p.elo}|${p.wins}|${p.losses}|${p.rating}|${p.gained}`;
    if (key === profileKey && old.length === 1 && p.standing.contains(old[0])) return;
    const spot = old[0]?.parentElement === p.standing ? old[0].nextElementSibling : null;
    old.forEach((b) => b.remove());
    profileKey = key;
    const games = p.wins + p.losses;
    const host = document.createElement("div");
    host.setAttribute(PBOX, "");
    const root = host.attachShadow({ mode: "open" });
    const style = document.createElement("style");
    style.textContent = PCSS;
    const hexOf = (l, dim, fs = 18.5) => {
      const x = h("span", `hex${dim ? " dim" : ""}`);
      x.style.setProperty("--lc", l.color);
      x.append(hexSvg(l, fs));
      return x;
    };
    const fe = Math.max(0, Math.round(M.formElo(p.elo, p.rating, games)));
    const flv = M.level(fe);

    // "Plays like": their form Elo (Elo + 700 x (HLTV − 1.10), the number the match-room win chance
    // uses) as the level they're playing at right now, in its own card above the outlook.
    const pl = h("div", "est pl");
    pl.style.setProperty("--lc", flv.color);
    const plMid = h("div", "mid");
    const plBig = h("div", "big");
    plBig.append(h("span", "lvn", flv.label), h("small", "", `${fe.toLocaleString()} form Elo`));
    const diff = fe - p.elo, real = M.level(p.elo);
    const plWhy = h("div", "why");
    const steps = M.levels.findIndex(([, l]) => l === real.label) - M.levels.findIndex(([, l]) => l === flv.label);
    plWhy.append(
      steps > 0 ? h("span", "up", `${steps === 1 ? "A level" : `${steps} levels`} above`) : steps < 0 ? h("span", "dn", `${-steps === 1 ? "A level" : `${-steps} levels`} below`) : "Same as",
      ` ${onMyProfile() ? "your" : "their"} ${real.label} · `, h("b", "", `${diff >= 0 ? "+" : "−"}${Math.abs(diff)}`), " · HLTV ", h("span", `hlv ${hltvTone(p.rating)}`, p.rating.toFixed(2)));
    // Overperforming: form 450+ Elo above their real Elo gets the animated "hot" card;
    // Strong form (300+) gets the red "on fire" one: a heat line and tiny embers on the bottom edge.
    const tier = formTier(diff, p.elo), hot = tier === "hot" || tier === "ultra";
    const whyTier = tierWhy(diff, p.elo, null, onMyProfile() ? "your" : "their");
    const plTag = h("div", "tag", "Plays like");
    if (tier === "warm") {
      pl.classList.add("warm");
      const wt = h("span", "warmTag", "Strong form");
      wt.title = whyTier;
      plTag.append(wt);
      // A heat line on the bottom edge with a few tiny embers lifting off it, out of step with each other.
      const fl = h("div", "flames");
      [[14, 2, 2.6, 0, 4], [27, 1.5, 3.1, 1.4, -5], [41, 2.5, 2.8, 0.7, 3], [56, 1.5, 3.3, 2.0, -4],
        [68, 2, 2.7, 0.3, 5], [81, 1.5, 3.0, 1.7, -3], [91, 2, 2.9, 1.0, 4]]
        .forEach(([left, size, d, dl, sx]) => {
          const f = h("i");
          f.style.left = `${left}%`;
          Object.entries({ "--s": `${size}px`, "--d": `${d}s`, "--dl": `${dl}s`, "--sx": `${sx}px` }).forEach(([k, v]) => f.style.setProperty(k, v));
          fl.append(f);
        });
      pl.append(fl);
    }
    if (hot) {
      const ultra = tier === "ultra";
      pl.classList.add("hot");
      if (ultra) pl.classList.add("ultra");
      const ht = h("span", ultra ? "ultraTag" : "hotTag", TIER_NAME[tier]);
      ht.title = whyTier;
      plTag.append(ht);
      pl.append(h("div", "ring"));
      if (ultra) pl.append(boltsInto(h("div", "bolts"), true));
    }
    plMid.append(plTag, plBig, plWhy);
    pl.append(hexOf(flv, false), plMid);
    pl.title = formPlain(p.elo, fe, p.rating, games);
    root.append(style, pl);
    if (spot && spot.parentElement === p.standing) spot.before(host); else p.standing.append(host);
  }

  // A card whose data couldn't be loaded: asked again after a minute.
  function failedCard(map, steam, draw) {
    map.set(steam, { failed: true });
    setTimeout(() => { if (map.get(steam)?.failed) map.delete(steam); if (alive() && location.pathname.startsWith(`/players/${steam}`)) draw(); }, MIN);
  }

  // ---------- Best map: under Recent matches (v5.3.3) ----------
  // Miroslav picked mockup 1 (big banner for the best map, a line for the worst) with a toggle that opens
  // mockup 2 (every map: win-rate bar, W–L, HLTV). Karasu's API counts the last 100 rated 5v5 matches. Best = win rate plus half the map
  // HLTV's lead over their overall HLTV, both pulled toward the player's overall numbers by BM_PRIOR
  // games, so one 1–0 map doesn't win; a map needs BM_MIN games to be best or worst.
  const BM_BOX = "data-kee-bestmap";
  const BM_MIN = 3, BM_PRIOR = 3;
  let bmOpen = false; // "All N maps" open; v6.2.1 remembered across reloads (local uiFold.bmOpen)
  function bestMapOf(d) {
    const num = (x) => (x == null || !Number.isFinite(Number(x)) ? null : Number(x));
    const all = (d?.maps || []).filter((x) => x?.map && Number(x.played) > 0).map((x) => {
      const n = Number(x.played), w = Math.min(n, Number(x.wins) || 0);
      return { name: x.map, label: mapLabel(x.map), n, w, l: n - w, wr: w / n, hr: num(x.rating), adr: num(x.adr) };
    });
    const games = all.reduce((t, m) => t + m.n, 0);
    if (!games) return { games: 0, maps: [] };
    const rated = all.filter((m) => m.hr != null), rn = rated.reduce((t, m) => t + m.n, 0);
    const wAll = all.reduce((t, m) => t + m.w, 0) / games, rAll = rn ? rated.reduce((t, m) => t + m.hr * m.n, 0) / rn : 1;
    const maps = all.map((m) => {
      const ws = (m.w + BM_PRIOR * wAll) / (m.n + BM_PRIOR);
      const rs = m.hr == null ? rAll : (m.hr * m.n + BM_PRIOR * rAll) / (m.n + BM_PRIOR);
      return { ...m, score: ws + 0.5 * (rs - rAll) };
    }).sort((a, b) => (b.n >= BM_MIN) - (a.n >= BM_MIN) || b.score - a.score);
    const ok = maps.filter((m) => m.n >= BM_MIN);
    return { games, maps, best: ok[0] || null, worst: ok.length >= 2 ? ok[ok.length - 1] : null };
  }
  // The profile you're looking at, from the API: Best map and Total matches share this one request.
  const profiles = new Map(); // steam -> the API's player, null while loading, { failed }
  const profileOf = (steam) => {
    if (!profiles.has(steam)) loadProfile(steam);
    return profiles.get(steam);
  };
  async function loadProfile(steam) {
    if (noApi()) return false;
    profiles.set(steam, null);
    const here = () => location.pathname.startsWith(`/players/${steam}`), put = (d) => {
      profiles.set(steam, d);
      if (alive()) { decorateTotalMatches(); decorateBestMap(); }
    };
    try { put(await getPlayer(steam, { ttl: statTtl(steam), prio: 4, want: here, fresh: put })); }
    catch { failedCard(profiles, steam, () => { decorateTotalMatches(); decorateBestMap(); }); put(profiles.get(steam)); }
  }
  const BM_CSS = `
    :host { display: block; font-family: inherit; }
    .bm { margin-top: 12px; padding-top: 14px; border-top: 1px solid rgba(255,255,255,.07); color: #8f8c84; animation: in .35s ease-out both; }
    @keyframes in { from { opacity: 0; transform: translateY(-4px); } }
    @media (prefers-reduced-motion: reduce) { .bm, .list { animation: none; } }
    .head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px; }
    .ttl { display: flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 700; color: #fff; }
    .info { width: 13px; height: 13px; border-radius: 50%; border: 1px solid #55555e; color: #77777f; font-size: 9px; font-weight: 700;
      display: inline-flex; align-items: center; justify-content: center; cursor: help; }
    .head small { font-size: 11px; color: #6f6f78; }
    .art { position: relative; border-radius: 10px; overflow: hidden; background: #1a1712 center / cover no-repeat; }
    .hero { height: 112px; padding: 12px 14px; display: flex; flex-direction: column; justify-content: flex-end; border: 1px solid rgba(251,191,36,.25); }
    .hero .sh { position: absolute; inset: 0; background: linear-gradient(90deg, rgba(5,6,8,.93) 0%, rgba(5,6,8,.6) 60%, rgba(5,6,8,.3)); }
    .hero > * { position: relative; }
    .crown { position: absolute; top: 11px; left: 14px; font-size: 9.5px; letter-spacing: .14em; font-weight: 800; color: #fbbf24; }
    .mn { font-size: 24px; font-weight: 900; letter-spacing: .04em; color: #fff; text-transform: uppercase; line-height: 1; }
    .ms { display: flex; gap: 12px; margin-top: 7px; font-size: 11.5px; color: #c4c4cc; }
    .ms b { color: #fff; font-size: 13.5px; margin-right: 3px; font-variant-numeric: tabular-nums; }
    .wr { position: absolute; right: 14px; top: 50%; transform: translateY(-50%); text-align: right; }
    .wr .p { font-size: 28px; font-weight: 900; line-height: 1; font-variant-numeric: tabular-nums; }
    .wr small { display: block; font-size: 10.5px; color: #c4c4cc; margin-top: 3px; }
    .worst { display: flex; justify-content: space-between; gap: 8px; font-size: 11.5px; margin-top: 7px; padding: 7px 11px; border-radius: 8px;
      background: rgba(240,82,82,.06); border: 1px solid rgba(240,82,82,.18); }
    .worst b { color: #fff; }
    .tog { display: flex; align-items: center; justify-content: center; gap: 5px; width: 100%; margin-top: 7px; padding: 5px; border-radius: 7px;
      background: rgba(255,255,255,.03); border: 1px solid rgba(255,255,255,.07); color: #a1a1aa; font: inherit; font-size: 11px; font-weight: 600; cursor: pointer; }
    .tog:hover { background: rgba(255,255,255,.06); color: #fff; }
    .tog i { font-style: normal; transition: transform .2s; } .tog.open i { transform: rotate(180deg); }
    .list { display: flex; flex-direction: column; gap: 3px; margin-top: 7px; animation: in .25s ease-out both; }
    .lr { display: grid; grid-template-columns: 42px minmax(0, 120px) 1fr 38px 34px; gap: 8px; align-items: center; font-size: 11.5px;
      padding: 3px 7px 3px 3px; border-radius: 7px; border: 1px solid transparent; }
    .lr .th { height: 24px; border-radius: 5px; }
    .lr .nm { color: #fff; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .lr .bar { height: 5px; border-radius: 3px; background: #1c1c21; position: relative; overflow: hidden; }
    .lr .bar i { position: absolute; inset: 0 auto 0 0; border-radius: 3px; }
    .lr .wl { text-align: right; color: #8f8c84; font-variant-numeric: tabular-nums; white-space: nowrap; }
    .lr .hl { text-align: right; font-weight: 700; font-variant-numeric: tabular-nums; }
    .lr.best { border-color: rgba(251,191,36,.45); background: rgba(251,191,36,.05); }
    .lr.worst { border-color: rgba(240,82,82,.35); background: rgba(240,82,82,.05); }
    .lr.few { opacity: .45; }
    .pill { font-size: 8px; font-weight: 800; letter-spacing: .1em; padding: 2px 4px; border-radius: 3px; margin-left: 5px; vertical-align: 1px; }
    .pill.b { background: rgba(251,191,36,.15); color: #fbbf24; } .pill.w { background: rgba(240,82,82,.14); color: #fca5a5; }
    .foot { font-size: 10.5px; color: #6f6f78; margin-top: 5px; }
    ${HL_CSS}`;
  const bmWinCol = (p) => (p >= 0.6 ? "#34d399" : p >= 0.45 ? "#e4e4e7" : "#f05252");
  let bmKey = "";
  function decorateBestMap() {
    const old = document.querySelectorAll(`[${BM_BOX}]`);
    const steam = location.pathname.match(/^\/players\/(\d+)/)?.[1];
    const card = document.querySelector('section.profile-summary-panel[aria-label="Recent matches"]')
      || document.querySelector("ul.profile-form-matches")?.closest("section");
    if (!steam || !card || !apiFeat("featProfile")) { old.forEach((x) => x.remove()); bmKey = ""; return; }
    const p0 = profileOf(steam), r = p0 && (p0.failed ? p0 : bestMapOf(p0));
    const after = card.querySelector(`:scope > [${TM_BOX}]`) || card.querySelector(":scope > ul.profile-form-matches");
    const key = `${steam}|${bmOpen}|${r ? `${r.games}|${r.best?.name}|${r.best?.w}-${r.best?.l}|${r.worst?.name}` : "…"}`;
    const host0 = old[0];
    if (key === bmKey && old.length === 1 && host0.parentElement === card && (!after || host0.previousElementSibling === after)) return;
    old.forEach((x) => x.remove());
    bmKey = key;
    if (r == null) { const sk = skeleton(BM_BOX, [30, 100, 60]); if (after) after.after(sk); else card.append(sk); return; } // still loading (v6.2.1)
    if (!r || r.failed || !r.best) return; // nothing to show until one map has BM_MIN games
    const host = document.createElement("div");
    host.setAttribute(BM_BOX, "");
    const root = host.attachShadow({ mode: "open" });
    const st = document.createElement("style");
    st.textContent = BM_CSS;
    const box = h("div", "bm");
    const head = h("div", "head");
    const ttl = h("span", "ttl");
    const info = h("span", "info", "i");
    info.title = `The map with the best mix of win rate and HLTV rating in the last ${r.games} rated 5v5 matches. Maps with few games are pulled toward the`
      + ` player's usual numbers, and a map needs ${BM_MIN} games to count as best or worst.`;
    ttl.append("Best map", info);
    head.append(ttl, h("small", "", `last ${r.games} match${r.games === 1 ? "" : "es"}`));
    const b = r.best;
    const hero = h("div", "art hero");
    hero.style.backgroundImage = `url("${mapArt(b.name)}")`;
    const sh = h("div", "sh");
    const ms = h("div", "ms");
    const stat = (v, lab, cls) => { const s = h("span"); const x = h("b", cls || "", v); s.append(x, lab); return s; };
    ms.append(stat(`${b.w}–${b.l}`, "W–L"));
    if (b.hr != null) ms.append(stat(b.hr.toFixed(2), "HLTV", hltvTone(b.hr)));
    if (b.adr != null) ms.append(stat(String(Math.round(b.adr)), "ADR"));
    const wr = h("div", "wr");
    const pc = h("div", "p", `${Math.round(b.wr * 100)}%`);
    pc.style.color = bmWinCol(b.wr);
    wr.append(pc, h("small", "", `win rate · ${b.n} game${b.n === 1 ? "" : "s"}`));
    hero.append(sh, h("span", "crown", "★ BEST MAP"), h("div", "mn", b.label), ms, wr);
    hero.title = `${b.label}: won ${b.w} of ${b.n}${b.hr != null ? `, average HLTV ${b.hr.toFixed(2)}` : ""}.`;
    box.append(head, hero);
    if (r.worst) {
      const w = r.worst, row = h("div", "worst");
      const l = h("span", "", "Worst: "); l.append(h("b", "", w.label));
      const rt = h("span");
      const wp = h("b", "", `${Math.round(w.wr * 100)}%`); wp.style.color = bmWinCol(w.wr);
      rt.append(wp, ` · ${w.w}–${w.l}`);
      if (w.hr != null) { rt.append(" · HLTV "); rt.append(h("b", hltvTone(w.hr), w.hr.toFixed(2))); }
      row.append(l, rt);
      box.append(row);
    }
    if (r.maps.length > 1) {
      const tog = h("button", `tog${bmOpen ? " open" : ""}`);
      tog.type = "button";
      tog.append(bmOpen ? "Hide maps" : `All ${r.maps.length} maps`, h("i", "", "▾"));
      tog.addEventListener("click", () => { bmOpen = !bmOpen; saveFold(); bmKey = ""; decorateBestMap(); });
      box.append(tog);
      if (bmOpen) {
        const list = h("div", "list");
        for (const m of r.maps) {
          const isB = m === r.best, isW = m === r.worst;
          const row = h("div", `lr${isB ? " best" : ""}${isW ? " worst" : ""}${m.n < BM_MIN ? " few" : ""}`);
          const th = h("div", "th art");
          th.style.backgroundImage = `url("${mapArt(m.name)}")`;
          const nm = h("span", "nm", m.label);
          if (isB) nm.append(h("span", "pill b", "BEST"));
          if (isW) nm.append(h("span", "pill w", "WORST"));
          const bar = h("div", "bar");
          const fi = h("i"); fi.style.width = `${Math.round(m.wr * 100)}%`; fi.style.background = bmWinCol(m.wr);
          bar.append(fi);
          row.append(th, nm, bar, h("span", "wl", `${m.w}–${m.l}`), h("span", `hl ${m.hr != null ? hltvTone(m.hr) : ""}`, m.hr != null ? m.hr.toFixed(2) : "–"));
          row.title = `${m.label}: won ${m.w} of ${m.n} (${Math.round(m.wr * 100)}%)${m.hr != null ? `, average HLTV ${m.hr.toFixed(2)}` : ""}${m.n < BM_MIN ? `. Under ${BM_MIN} games, so it can't be best or worst yet` : ""}.`;
          list.append(row);
        }
        box.append(list, h("div", "foot", `Faded maps have under ${BM_MIN} games.`));
      }
    }
    root.append(st, box);
    if (after) after.after(host); else card.append(host);
  }

  // ---------- Mercurial: moved from the profile's left card to the middle (v7.9.8, Miroslav) ----------
  // Karasu's own button (left card) is hidden while ours stands in the middle; a click on ours clicks it, so it still opens
  // the Mercurial tab. It says what Karasu's button says and asks for nothing.
  const MC_BOX = "data-kee-mercurial";
  const MC_CSS = `
    :host { display: block; font-family: inherit; }
    .mc { margin-top: 14px; padding-top: 14px; border-top: 1px solid rgba(255,255,255,.07); color: #8f8c84; animation: in .35s ease-out both; }
    @keyframes in { from { opacity: 0; transform: translateY(-4px); } }
    @media (prefers-reduced-motion: reduce) { .mc { animation: none; } }
    /* v8.0.8 (Miroslav): opening must not move the page. An invisible closed copy (.gh) holds the space; the real card lies on it and opens over what's below. */
    .wr { position: relative; }
    .bx { box-sizing: border-box; border: 1px solid rgba(255,255,255,.09); border-radius: 10px; background: #0c0c0d; overflow: hidden; }
    .bx:not(.gh) { position: absolute; top: 0; left: 0; right: 0; z-index: 5; transition: box-shadow .25s ease; } .bx.gh { visibility: hidden; pointer-events: none; }
    .bx.fo:hover, .bx.fo:has(:focus-visible) { box-shadow: 0 14px 28px rgba(0,0,0,.65); }
    .hd { all: unset; box-sizing: border-box; width: 100%; display: flex; align-items: center; gap: 10px; padding: 12px 14px; cursor: pointer; }
    .hd:hover { background: rgba(255,255,255,.04); } .hd:focus-visible { outline: 2px solid #22d3ee; outline-offset: -2px; }
    .hd img { width: 28px; height: 28px; flex: none; border-radius: 6px; }
    .nm { font-size: 16px; font-weight: 700; color: #fff; }
    .bd { padding: 3px 10px; border-radius: 6px; font-size: 14px; font-weight: 700; color: var(--b); background: color-mix(in srgb, var(--b) 18%, transparent); }
    .nt { font-size: 12px; }
    /* One line high: when the tag leaves no room, the "+N empty" part wraps out of sight instead of squeezing the rest. */
    .tt { margin-left: auto; min-width: 0; display: flex; flex-wrap: wrap; justify-content: flex-end; column-gap: 4px; height: 18px; line-height: 18px; overflow: hidden; font-size: 12px; white-space: nowrap; } .tt b { color: #fff; }
    .go { flex: none; display: block; } .hd > .go:not(.tt + .go) { margin-left: auto; }
    .rs { padding: 4px 14px 10px; border-top: 1px solid rgba(255,255,255,.06); }
    .r { display: grid; grid-template-columns: 74px minmax(0, 1fr) 34px 84px; gap: 10px; align-items: center; min-height: 27px; font-size: 13px; }
    .r .k { color: var(--b); font-weight: 700; }
    .r .t { height: 5px; border-radius: 3px; background: #25252b; overflow: hidden; } .r .t i { display: block; height: 100%; border-radius: 3px; background: var(--b); }
    .r .v { text-align: right; color: #fff; font-weight: 700; font-size: 14px; font-variant-numeric: tabular-nums; }
    .r .d { text-align: right; font-size: 12px; white-space: nowrap; font-variant-numeric: tabular-nums; }
    .r.z .k, .r.z .v, .r.z .d { color: #5f5f68; font-weight: 500; }
    /* v8.0.6 (Miroslav, like the old Nemeses card): scores without demos are folded away and slide open while the pointer or keyboard focus is on the card. */
    .zf { display: grid; grid-template-rows: 0fr; opacity: 0; visibility: hidden; transition: grid-template-rows .25s ease, opacity .2s ease, visibility .25s; }
    .zf > div { overflow: hidden; min-height: 0; }
    .bx:hover .zf, .bx:has(:focus-visible) .zf { grid-template-rows: 1fr; opacity: 1; visibility: visible; }
    @media (prefers-reduced-motion: reduce) { .zf { transition: none; } }
    .lm { display: flex; align-items: center; gap: 10px; min-height: 27px; margin-bottom: 4px; padding-bottom: 4px; border-bottom: 1px solid rgba(255,255,255,.06); font-size: 13px; } /* v8.0.0 (Miroslav) */
    .lm .k { width: 74px; flex: none; color: #fff; font-weight: 700; white-space: nowrap; }
    .lm .mp { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .lm .bd { padding: 1px 8px; border-radius: 5px; font-size: 12px; } .lm .d { margin-left: auto; font-size: 12px; white-space: nowrap; font-variant-numeric: tabular-nums; }
    .cut { height: 1px; margin: 5px 0; background: rgba(255,255,255,.16); } /* v7.9.9 (Miroslav): Clean to Moderate usually don't mean cheating */
  `;
  // v8.0.1 (Miroslav): Karasu's "View history" at the bottom of this card stands right under Mercurial, so it opens the Mercurial tab too.
  document.addEventListener("click", (e) => {
    const link = e.target instanceof Element && e.target.closest(".profile-panel-footer .profile-panel-link");
    if (!link || !alive() || !feat("featProfile")) return;
    const card = profileFormCard(), src = document.querySelector("button.mercurial-summary");
    if (!src || !card?.contains(link) || !card.querySelector(`[${MC_BOX}]`)) return;
    e.preventDefault(); e.stopImmediatePropagation();
    src.click();
  }, true);
  let mcKey = "";
  function decorateMercurial() {
    const old = document.querySelectorAll(`[${MC_BOX}]`);
    const steam = location.pathname.match(/^\/players\/(\d+)/)?.[1];
    const card = profileFormCard(), src = document.querySelector("button.mercurial-summary");
    const show = (b) => { b.style.removeProperty("display"); b.removeAttribute("data-kee-moved"); };
    if (!steam || !card || !src || !feat("featProfile")) { old.forEach((x) => x.remove()); document.querySelectorAll("button.mercurial-summary[data-kee-moved]").forEach(show); mcKey = ""; return; }
    const pill = src.querySelector(".mercurial-summary__band"), band = pill?.textContent.trim() || "", col = pill?.style.getPropertyValue("--band").trim() || "#a1a1aa";
    const note = band ? "" : src.querySelector(".mercurial-summary__note")?.textContent.trim() || "";
    const key = `${steam}|${band}|${note}`;
    const after = card.querySelector(":scope > .profile-rating-range") || card.querySelector(":scope > .profile-form-tiles");
    if (!src.hasAttribute("data-kee-moved")) { src.style.setProperty("display", "none", "important"); src.setAttribute("data-kee-moved", ""); }
    const host0 = old[0];
    if (key === mcKey && old.length === 1 && host0.parentElement === card) {
      if (after && host0.previousElementSibling !== after) after.after(host0);
      return;
    }
    old.forEach((x) => x.remove());
    mcKey = key;
    const host = document.createElement("div");
    host.setAttribute(MC_BOX, "");
    const root = host.attachShadow({ mode: "open" });
    const box = h("div", "mc"), bx = h("div", "bx"), hd = h("button", "hd");
    hd.type = "button";
    hd.title = "Mercurial checks match demos for cheating. Click for the full Mercurial tab.";
    hd.addEventListener("click", () => document.querySelector("button.mercurial-summary")?.click());
    const img = h("img");
    img.src = "/partners/mercurial-logo.svg"; img.alt = "";
    hd.append(img, h("span", "nm", "Mercurial"));
    if (band) { const b = h("span", "bd", band); b.style.setProperty("--b", col); hd.append(b); } else if (note) hd.append(h("span", "nt", note));
    hd.insertAdjacentHTML("beforeend", `<svg class="go" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg>`);
    bx.append(hd);
    box.append(bx);
    root.append(h("style", "", MC_CSS), box);
    if (after) after.after(host); else card.append(host);
  }

  // ---------- Total matches played: between Recent matches and Best map (v5.8.9) ----------
  const TM_BOX = "data-kee-totalmatches";
  const TM_CSS = `
    :host { display: block; font-family: inherit; }
    .tm { margin-top: 12px; padding-top: 14px; border-top: 1px solid rgba(255,255,255,.07); color: #8f8c84; animation: in .35s ease-out both; }
    @keyframes in { from { opacity: 0; transform: translateY(-4px); } }
    @media (prefers-reduced-motion: reduce) { .tm { animation: none; } }
    .head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px; }
    .ttl { display: flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 700; color: #fff; }
    .info { width: 13px; height: 13px; border-radius: 50%; border: 1px solid #55555e; color: #77777f; font-size: 9px; font-weight: 700;
      display: inline-flex; align-items: center; justify-content: center; cursor: help; }
    .head small { font-size: 11px; color: #6f6f78; }
    .body { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 12px 14px; border-radius: 10px;
      background: rgba(255,255,255,.025); border: 1px solid rgba(255,255,255,.07); }
    .big { display: flex; align-items: baseline; gap: 7px; }
    .big b { font-size: 30px; font-weight: 900; line-height: 1; color: #fff; font-variant-numeric: tabular-nums; }
    .big span { font-size: 10px; font-weight: 800; letter-spacing: .14em; text-transform: uppercase; color: #71717a; }
    .wl { text-align: right; font-size: 11.5px; line-height: 1.5; }
    .wl b { font-variant-numeric: tabular-nums; font-size: 13px; }
    .wl .w { color: #34d399; } .wl .l { color: #f05252; }
    .wl small { display: block; font-size: 11px; color: #8f8c84; }
    .bar { display: flex; height: 4px; border-radius: 2px; overflow: hidden; margin-top: 8px; background: #1c1c21; }
    .bar i { display: block; height: 100%; } .bar .w { background: #34d399; } .bar .l { background: #f05252; }
    .modes { display: flex; gap: 6px; flex-wrap: wrap; margin-top: 7px; font-size: 11px; }
    .modes span { padding: 2px 7px; border-radius: 5px; background: rgba(255,255,255,.04); border: 1px solid rgba(255,255,255,.06); }
    .modes b { color: #fff; margin-left: 4px; font-variant-numeric: tabular-nums; }`;
  let tmKey = "";
  function decorateTotalMatches() {
    const old = document.querySelectorAll(`[${TM_BOX}]`);
    const steam = location.pathname.match(/^\/players\/(\d+)/)?.[1];
    const card = document.querySelector('section.profile-summary-panel[aria-label="Recent matches"]')
      || document.querySelector("ul.profile-form-matches")?.closest("section");
    if (!steam || !card || !apiFeat("featProfile")) { old.forEach((x) => x.remove()); tmKey = ""; return; }
    const p = profileOf(steam);
    const after = card.querySelector(":scope > ul.profile-form-matches");
    const key = `${steam}|${p ? p.total_matches : "…"}`;
    const host0 = old[0];
    if (key === tmKey && old.length === 1 && host0.parentElement === card && (!after || host0.previousElementSibling === after)) return;
    old.forEach((x) => x.remove());
    tmKey = key;
    if (p == null) { const sk = skeleton(TM_BOX, [42, 60, 100]); if (after) after.after(sk); else card.append(sk); return; } // still loading (v6.2.1)
    const n = Number(p.total_matches);
    if (p.failed || !Number.isFinite(n)) return;
    const host = document.createElement("div");
    host.setAttribute(TM_BOX, "");
    const root = host.attachShadow({ mode: "open" });
    const st = document.createElement("style");
    st.textContent = TM_CSS;
    const box = h("div", "tm");
    const head = h("div", "head");
    const ttl = h("span", "ttl");
    const info = h("span", "info", "i");
    info.title = "Every match this player has played on Karasu.";
    ttl.append("Total matches played", info);
    head.append(ttl);
    const body = h("div", "body");
    const big = h("div", "big");
    big.append(h("b", "", n.toLocaleString()), h("span", "", n === 1 ? "match" : "matches"));
    body.append(big);
    body.title = `${n.toLocaleString()} matches on Karasu.`;
    box.append(head, body);
    root.append(st, box);
    if (after) after.after(host); else card.append(host);
  }

  // ---------- Hover cards on player names (v5.3.6) ----------
  // Hover a player's name anywhere on Karasu (match room, leaderboard, queue party cards, friend lists, any
  // profile link) for a mini profile: Elo, Plays like (form Elo, in its level's colour), role and
  // the last 20 matches. Miroslav picked mockup 1 (tiles). Nothing is asked for until the pointer has
  // rested on a name for HC_DELAY ms, and the answer is the same one the profile and the match room use (api.js keeps it).
  const HC_DELAY = 600, HC_HIDE = 180;
  function hcFrame(c, xp) {
    c.classList.remove("xp", "xmax");
    c.style.removeProperty("--xc");
    if (!(xp >= XP_MIN)) return;
    c.classList.add("xp");
    c.style.setProperty("--xc", xpColour(xp));
    if (xp >= XP_MAX) { c.classList.add("xmax"); const r = h("i", "ring"); r.append(h("b")); c.prepend(r); }
  }
  const hcData = new Map(); // steam -> Promise of the card's numbers
  async function hcLoad(steam) {
    const d = await getPlayer(steam, { ttl: statTtl(steam), prio: 6 }), num = (x) => (x == null || !Number.isFinite(Number(x)) ? null : Number(x));
    const l = d?.last_20 || {}, f = apiForm(d), elo = num(d?.elo?.current), games = num(l.matches) || 0;
    const out = { elo: elo === null ? null : Math.round(elo), n: games, r: f.r, name: d?.player?.name || null, xp: xpOf(d)?.level,
      kd: num(l.kd), adr: num(l.adr), wr: num(l.win_rate), hs: num(l.hs_pct), total: num(d?.total_matches), streak: d?.streak || null, role: roleOf(d?.role), bm: bestMapOf(d) };
    noteForm(steam, d);
    if (out.elo !== null && f.r !== null) out.fe = Math.max(0, Math.round(M.formElo(out.elo, f.r, f.n)));
    return out;
  }
  function hcGet(steam) {
    if (!hcData.has(steam)) {
      const p = hcLoad(steam);
      hcData.set(steam, p);
      p.catch(() => hcData.delete(steam));
      setTimeout(() => { if (hcData.get(steam) === p) hcData.delete(steam); }, TTL.live); // the cache keeps it across tabs
    }
    return hcData.get(steam);
  }
  // The first bit of text in the element: the name, without the Elo or badges next to it.
  function hcNameOf(el) {
    const tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), got = [];
    for (let n = tw.nextNode(); n; n = tw.nextNode()) { const t = n.textContent.trim(); if (t && !/^[\d\s,.]+$/.test(t)) got.push(t); }
    // Without a picture the avatar shows the name's first letters: skip those for the name itself.
    const init = got[0]?.length <= 2 ? got.slice(1).find((t) => t.toLowerCase().startsWith(got[0].toLowerCase())) : null;
    return (init || got[0] || "").slice(0, 32);
  }
  const hcSteamIn = (a) => a?.getAttribute("href")?.match(/\/players\/(\d{6,})/)?.[1] || null;
  // What the pointer is on: { el: the element the card hangs from, steam } or { el, name, elo }, or null.
  function hcTarget(t) {
    if (t && t.nodeType === 3) t = t.parentElement;
    if (!t || t.nodeType !== 1 || t.closest("[data-kee-hc]")) return null;
    // Friends panel (v7.7.8): Karasu's friend rows carry no Steam ID, so it comes from the page's own friend list.
    const fr = t.closest(".friend-row__main");
    if (fr) {
      const name = fr.querySelector(".friend-row__name")?.textContent.trim(), f = friendOf(fr);
      if (!name || f === null) return null; // two friends share this name and can't be told apart
      return { el: fr, steam: f?.id || null, name, elo: f?.elo ?? null, beside: fr.closest(".friends-panel") };
    }
    const a = t.closest('a[href*="/players/"]');
    if (a) {
      const steam = hcSteamIn(a);
      const mine = a.getRootNode().host; // a row of our STEAM tab (steam.js)
      if (steam && mine?.hasAttribute?.("data-kee-steam")) return { el: a, steam, name: a.querySelector(".nm")?.textContent || "", beside: mine.closest(".friends-panel") };
      // Not a link to the profile you're already on, and not a big block (a whole card or row) that merely links.
      if (!steam || location.pathname.startsWith(`/players/${steam}`)) return null;
      const r = a.getBoundingClientRect();
      if (r.height > 120 || r.width > 520) {
        const leaf = t.closest("span, b, strong, p, div, h1, h2, h3, h4, img");
        if (!leaf || !a.contains(leaf) || !/\S/.test(leaf.textContent) && leaf.tagName !== "IMG") return null;
        return { el: leaf, steam };
      }
      return { el: a, steam };
    }
    // Match room rows (v5.4.1): Karasu's name is a button, not a link, so the Steam ID comes from the
    // match line-up we already load for the row badges (by name).
    const mb = t.closest(".match-overview__player-name");
    if (mb) {
      const name = mb.textContent.trim();
      const meta = mb.closest(".match-overview__player, li")?.querySelector(".match-overview__rank");
      const info = name ? lineupInfo(name) : null;
      return name ? { el: mb, steam: info?.steam ? String(info.steam) : null, name, elo: meta ? elosIn(meta)[0] ?? null : null } : null;
    }
    const party = t.closest(".party-card");
    if (party) {
      const nm = party.querySelector(".bottom-0.text-center")?.firstElementChild;
      if (!nm || !nm.contains(t)) return null;
      const info = nm.parentElement;
      const name = nm.textContent.trim(), elo = elosIn(info)[0] ?? null;
      const own = party.closest(".party-card-own") || party.parentElement?.classList.contains("party-card-own");
      const steam = cardSteam(party) || partySteam(name) || (own ? karasuMe() || (settings.mySteam ? String(settings.mySteam) : null) : null);
      return name ? { el: nm, steam, name, elo } : null;
    }
    const inv = t.closest(".invite-friend-name");
    if (inv) {
      const row = inv.closest("li.invite-friend");
      const meta = row?.querySelector(".invite-friend-meta");
      return { el: inv, steam: cardSteam(row), name: inv.textContent.trim(), elo: meta ? elosIn(meta)[0] ?? null : null };
    }
    return null;
  }
  const HC_CSS = `
    :host { all: initial; position: fixed; z-index: 2147483000; font-family: Inter, system-ui, sans-serif; }
    .c { width: 320px; box-sizing: border-box; padding: 13px; border-radius: 12px; background: #0d0d10; border: 1px solid #2a2a31;
      box-shadow: 0 18px 40px rgba(0,0,0,.7), 0 0 0 1px rgba(0,0,0,.6); color: #a1a1aa; font-size: 12px; line-height: 1.3;
      animation: hcIn .14s ease-out both; }
    @keyframes hcIn { from { opacity: 0; transform: translateY(var(--dy, -4px)); } }
    @media (prefers-reduced-motion: reduce) { .c, .sk i { animation: none !important; } }
    /* v6.8.6: frame in the player's XP level colour; level 1000 gets Karasu's turning rainbow ring. */
    .c.xp { border-color: var(--xc); box-shadow: 0 18px 40px rgba(0,0,0,.7), 0 0 0 1px color-mix(in srgb, var(--xc) 45%, transparent),
      0 0 16px color-mix(in srgb, var(--xc) 32%, transparent); }
    .c.xmax { position: relative; border-color: transparent; box-shadow: 0 18px 40px rgba(0,0,0,.7), 0 0 22px #e4ae3966, 0 0 34px #8847ff44; }
    .ring { position: absolute; inset: -1px; border-radius: 12px; padding: 2px; overflow: hidden; pointer-events: none;
      -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0); -webkit-mask-composite: xor;
      mask: linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0); }
    .ring b { position: absolute; left: 50%; top: 50%; width: 680px; height: 680px; margin: -340px 0 0 -340px;
      background: conic-gradient(#22d3ee, #8847ff, #d32ce6, #eb4b4b, #e4ae39, #22d3ee); animation: hcSpin 6s linear infinite; }
    @keyframes hcSpin { to { transform: rotate(360deg); } }
    @media (prefers-reduced-motion: reduce) { .ring b { animation: none !important; } }
    .hd { display: flex; align-items: center; gap: 10px; }
    .hx { --lc: #8a8b96; width: 30px; height: 33px; flex: none; }
    /* v5.9.7: role emblems on the header hex, round like the queue card's avatar emblems. */
    .hd > .hx { position: relative; }
    .rem { position: absolute; display: grid; place-items: center; border-radius: 50%; color: var(--rc); background: #0b0c10;
      box-shadow: 0 0 0 1.5px var(--rc), 0 0 0 3px #0d0d10; }
    .rem.r1 { width: 15px; height: 15px; right: -6px; bottom: -3px; } .rem.r1 svg { width: 9px; height: 9px; }
    .rem.r2 { width: 12px; height: 12px; left: -5px; bottom: -2px; opacity: .85; } .rem.r2 svg { width: 7px; height: 7px; }
    .rl { font-size: 10.5px; font-weight: 700; margin-top: 2px; white-space: nowrap; letter-spacing: .02em; }
    .rl span + span { color: #8a8a93; font-weight: 600; margin-left: 5px; }
    .hx > svg { display: block; width: 100%; height: 100%; }
    .hx > svg path { fill: color-mix(in srgb, var(--lc) 18%, #0d0d10); stroke: var(--lc); stroke-width: 2.5; }
    .who { min-width: 0; flex: 1; }
    .nm { font-size: 15px; font-weight: 800; color: #fff; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .sub { font-size: 11.5px; color: #8a8a93; margin-top: 1px; white-space: nowrap; }
    .pill { flex: none; font-size: 9.5px; font-weight: 800; letter-spacing: .06em; padding: 3px 7px; border-radius: 999px; text-transform: uppercase; }
    .pill.warm { background: rgba(239,68,68,.16); color: #fca5a5; }
    .pill.hot { background: rgba(251,191,36,.16); color: #fbbf24; }
    .pill.ultra { background: rgba(34,211,238,.16); color: #67e8f9; }
    .fl { --lc: #8a8b96; margin: 11px 0; padding: 9px 11px; border-radius: 9px; display: flex; align-items: center; gap: 10px;
      background: linear-gradient(90deg, color-mix(in srgb, var(--lc) 13%, transparent), color-mix(in srgb, var(--lc) 2%, transparent));
      border: 1px solid color-mix(in srgb, var(--lc) 30%, transparent); }
    .fl .hx { width: 24px; height: 27px; }
    .fl .grow { flex: 1; min-width: 0; }
    .k { font-size: 10.5px; color: #8a8a93; font-weight: 600; }
    .fe { font-size: 19px; font-weight: 800; color: var(--lc); font-variant-numeric: tabular-nums; white-space: nowrap; }
    .fe small { font-size: 12px; font-weight: 700; margin-left: 6px; } .up { color: #34d399; } .dn { color: #f87171; }
    .hl { text-align: right; } .hl b { display: block; font-size: 16px; font-weight: 800; margin-top: 1px; font-variant-numeric: tabular-nums; }
    .tiles { display: grid; grid-template-columns: repeat(2, 1fr); gap: 7px; }
    .ti { position: relative; overflow: hidden; min-height: 80px; padding: 8px 8px 7px; border-radius: 9px; background: #131317; border: 1px solid #1f1f24; box-sizing: border-box; }
    .ti .v { font-size: 19px; font-weight: 800; margin-top: 6px; line-height: 1; font-variant-numeric: tabular-nums; }
    .ti .v.wd { font-size: 12.5px; line-height: 19px; white-space: nowrap; }
    .ti .v.wd.long { font-size: 9.5px; letter-spacing: -.02em; } /* Unsportsmanlike */
    .ti .s { font-size: 10.5px; font-weight: 700; margin-top: 5px; }
    .ti .none { font-size: 11px; color: #6b6b74; margin-top: 8px; line-height: 1.35; }
    .ti svg.ic { position: absolute; right: 7px; top: 23px; width: 26px; height: 26px; }
    .ti.beh svg.ic { top: 6px; width: 20px; height: 20px; } /* beside the label, so the longest rank fits */
    .ti .s small { display: block; color: #8a8a93; font-weight: 600; margin-top: 2px; }
    .foot { display: flex; justify-content: space-between; font-size: 10.5px; color: #5f5f68; margin-top: 9px; }
    /* v5.5.3 (Miroslav): a button row like Karasu's own friend card. */
    .acts { display: flex; justify-content: space-around; margin: 10px -13px -13px; padding: 7px 8px; border-top: 1px solid #1f1f25; }
    .acts a, .acts button { all: unset; box-sizing: border-box; width: 34px; height: 30px; border-radius: 7px; display: inline-flex; align-items: center;
      justify-content: center; color: #8f8f99; cursor: pointer; transition: background .12s, color .12s; }
    .acts a:hover, .acts button:hover { background: #1c1c22; color: #fff; }
    .acts .ok { color: #4ade80 !important; }
    .acts svg { width: 17px; height: 17px; display: block; }
    .msg { font-size: 12px; color: #8a8a93; margin: 10px 0; }
    .sk i { display: block; height: 10px; border-radius: 5px; background: linear-gradient(90deg, #17171b, #222228, #17171b); background-size: 200% 100%;
      animation: hcSk 1.1s linear infinite; margin-top: 8px; }
    @keyframes hcSk { to { background-position: -200% 0; } }
    ${HL_CSS}`;
  let hcHost = null, hcFor = null, hcShowT = 0, hcHideT = 0, hcSeq = 0, hcShut = null; // hcShut: the name you clicked, no card on it until you leave it
  function hcClose() {
    clearTimeout(hcShowT); clearTimeout(hcHideT);
    hcSeq++;
    hcHost?.remove(); hcHost = null; hcFor = null;
  }
  function hcPlace({ el: anchor, beside }) {
    if (!hcHost) return;
    const r = anchor.getBoundingClientRect(), c = hcHost.shadowRoot.querySelector(".c");
    const w = c.offsetWidth, ht = c.offsetHeight, vw = innerWidth, vh = innerHeight;
    // A narrow list (the Friends panel): next to it, so the card doesn't cover the other rows and their buttons.
    const p = beside?.getBoundingClientRect();
    const x = !p ? -1 : p.left - 8 - w >= 8 ? p.left - 8 - w : p.right + 8 + w <= vw - 8 ? p.right + 8 : -1;
    if (x >= 0) {
      hcHost.style.top = `${Math.round(Math.max(8, Math.min(vh - ht - 8, r.top)))}px`;
      hcHost.style.left = `${Math.round(x)}px`;
      return;
    }
    const below = r.bottom + 8 + ht <= vh - 8 || r.top - 8 - ht < 8;
    const top = below ? r.bottom + 8 : r.top - 8 - ht;
    const left = Math.max(8, Math.min(vw - w - 8, r.left));
    hcHost.style.top = `${Math.round(Math.max(8, top))}px`;
    hcHost.style.left = `${Math.round(left)}px`;
    c.style.setProperty("--dy", below ? "-4px" : "4px");
  }
  function hcHexEl(lv) { const x = h("span", "hx"); x.style.setProperty("--lc", lv.color); x.append(hexSvg(lv, 21)); return x; }
  function hcFill(c, tg, d) {
    c.textContent = "";
    hcFrame(c, feat("featXp") ? d?.xp : null);
    const name = tg.name || hcNameOf(tg.el);
    const hd = h("div", "hd");
    const who = h("div", "who");
    const nm = h("div", "nm", d?.name || name || "Player");
    who.append(nm);
    if (d && d.elo !== null) {
      const lv = M.level(d.elo);
      const hx = hcHexEl(lv);
      hd.append(hx);
      who.append(h("div", "sub", `${d.elo.toLocaleString()} Elo · ${lv.label}`));
      if (d.role && settings.queueRoles) hcRole(hx, who, d.role, d.name || name || "Player");
    } else if (d) who.append(h("div", "sub", "No rated games yet"));
    hd.append(who);
    const tier = d?.fe != null ? formTier(d.fe - d.elo, d.elo) : "";
    if (tier) hd.append(Object.assign(h("span", `pill ${tier}`, TIER_NAME[tier]), { title: tierWhy(d.fe - d.elo, d.elo) }));
    c.append(hd);
    if (!d) { // still loading
      const sk = h("div", "sk"); sk.append(h("i"), h("i"), h("i")); sk.lastChild.style.width = "60%";
      c.append(sk);
      return;
    }
    if (d.failed) { c.append(h("div", "msg", "Couldn't load this player right now.")); return; }
    if (d.fe != null) {
      const flv = M.level(d.fe), gap = d.fe - d.elo;
      const fl = h("div", "fl");
      fl.style.setProperty("--lc", flv.color);
      const g = h("div", "grow");
      const fe = h("div", "fe", d.fe.toLocaleString());
      if (gap) fe.append(h("small", gap > 0 ? "up" : "dn", `${gap > 0 ? "+" : "−"}${Math.abs(gap).toLocaleString()}`));
      g.append(h("div", "k", "Plays like"), fe);
      const hl = h("div", "hl");
      hl.append(h("div", "k", `HLTV · last ${d.n}`), h("b", hltvTone(d.r), d.r.toFixed(2)));
      fl.append(g, hl, hcHexEl(flv));
      fl.title = formPlain(d.elo, d.fe, d.r, d.n);
      c.append(fl);
    } else c.append(h("div", "msg", "Not enough rated games for Plays like yet."));
    const tiles = h("div", "tiles");
    const tile = (k, v, col, sub, tip) => {
      const t = h("div", "ti"), b = h("div", "v", v);
      if (col) b.style.color = col;
      t.append(h("div", "k", k), b);
      if (sub) t.append(h("div", "s", sub));
      if (tip) t.title = tip;
      tiles.append(t);
    };
    if (d.kd !== null) tile("K/D", d.kd.toFixed(2), cmpSolid(cmpTier(d.kd, CMP_CUT.kd)));
    if (d.adr !== null) tile("ADR", String(Math.round(d.adr)), cmpSolid(cmpTier(d.adr, CMP_CUT.adr)));
    if (d.wr !== null) tile("Win rate", `${Math.round(d.wr)}%`, TINT[winTone(d.wr)]);
    const sn = Number(d.streak?.matches) || 0, sr = d.streak?.result;
    if (sn && (sr === "win" || sr === "loss")) tile("Streak", `${sn}${sr === "win" ? "W" : "L"}`, sr === "win" ? TINT.good : TINT.bad, "", `${sn} ${sr === "win" ? (sn === 1 ? "win" : "wins") : (sn === 1 ? "loss" : "losses")} in a row`);
    const foot = h("div", "foot");
    foot.append(h("span", "", d.n ? `Last ${d.n} games` : "No games yet"));
    if (d.total !== null) foot.append(h("span", "", `${d.total.toLocaleString()} matches in all`));
    c.append(tiles, foot);
    if (tg.steam) c.append(hcActs(tg.steam));
  }
  // v5.9.7: the role emblem bottom-right on the hex, and its name on a short line under the Elo.
  function hcRole(hx, who, role, name) {
    const e = h("span", "rem r1");
    e.style.setProperty("--rc", ROLE_LOOK[role][1]);
    e.innerHTML = ROLE_ICON[role];
    hx.append(e);
    hx.title = roleTip(name, role);
    const rl = h("div", "rl"), t = h("span", "", ROLE_LOOK[role][0]);
    t.style.color = ROLE_LOOK[role][1];
    rl.append(t);
    rl.title = hx.title;
    who.append(rl);
  }
  // Profile, Steam profile, copy Steam ID. Karasu's own chat / invite / remove-friend buttons need its signed-in
  // session, so they stay on Karasu's card.
  const HC_ICON = {
    profile: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>',
    steam: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><circle cx="15.5" cy="9.5" r="2.5"/><path d="m2.6 14.2 5.2 2.2"/><circle cx="9.5" cy="16.8" r="1.9"/><path d="m13.6 11.2-2.6 3.8"/></svg>',
    copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="8" y="8" width="13" height="13" rx="2"/><path d="M4 16V5a2 2 0 0 1 2-2h11"/></svg>',
    done: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 5 5 9-10"/></svg>',
  };
  function hcActs(steam) {
    const row = h("div", "acts");
    const link = (href, icon, title, blank) => {
      const a = document.createElement("a");
      a.href = href; a.title = title; a.innerHTML = HC_ICON[icon];
      if (blank) { a.target = "_blank"; a.rel = "noopener noreferrer"; } else a.addEventListener("click", () => setTimeout(hcClose, 0));
      return a;
    };
    const cp = document.createElement("button");
    cp.title = "Copy Steam ID"; cp.innerHTML = HC_ICON.copy;
    cp.addEventListener("click", async (e) => {
      e.preventDefault(); e.stopPropagation();
      try { await navigator.clipboard.writeText(steam); } catch { return; }
      cp.innerHTML = HC_ICON.done; cp.classList.add("ok"); cp.title = "Copied";
      setTimeout(() => { cp.innerHTML = HC_ICON.copy; cp.classList.remove("ok"); cp.title = "Copy Steam ID"; }, 1400);
    });
    row.append(link(`/players/${steam}`, "profile", "Open Karasu profile"), link(`https://steamcommunity.com/profiles/${steam}`, "steam", "Open Steam profile", true), cp);
    return row;
  }
  async function hcOpen(tg) {
    const seq = ++hcSeq;
    hcHost?.remove();
    hcHost = document.createElement("div");
    hcHost.setAttribute("data-kee-hc", "");
    hcFor = tg.el;
    const root = hcHost.attachShadow({ mode: "open" });
    const st = document.createElement("style");
    st.textContent = HC_CSS;
    const c = h("div", "c");
    root.append(st, c);
    hcHost.addEventListener("mouseenter", () => clearTimeout(hcHideT));
    hcHost.addEventListener("mouseleave", () => { clearTimeout(hcHideT); hcHideT = setTimeout(hcClose, HC_HIDE); });
    document.body.append(hcHost);
    hcFill(c, tg, null);
    hcPlace(tg);
    // Scrolling inside our own shadow roots (the STEAM tab) never reaches the document's scroll listener.
    const within = tg.el.getRootNode();
    if (within !== document) within.addEventListener("scroll", hcClose, { passive: true, capture: true, once: true });
    let d;
    try { d = await hcGet(tg.steam); } catch { d = { failed: true }; }
    if (seq !== hcSeq || !hcHost) return;
    hcFill(c, tg, d);
    hcPlace(tg);
  }
  function hcOver(e) {
    if (!alive() || noApi()) return; // hover cards are always on (v5.6.5, no switch), but need Karasu's answers
    if (hcHost && (e.composedPath?.() || []).includes(hcHost)) { clearTimeout(hcHideT); return; }
    // The innermost element, also inside our own (open) shadow roots, whose events are retargeted to the host.
    let tg = hcTarget(e.composedPath?.()[0] || e.target);
    if (!tg?.steam) tg = null; // the API knows players by Steam ID only
    if (tg && tg.el === hcFor) { clearTimeout(hcHideT); return; }
    clearTimeout(hcShowT);
    if (tg && tg.el === hcShut) return;
    hcShut = null;
    if (!tg) { if (hcHost) { clearTimeout(hcHideT); hcHideT = setTimeout(hcClose, HC_HIDE); } return; }
    if (hcHost) { clearTimeout(hcHideT); hcHideT = setTimeout(hcClose, HC_HIDE); }
    hcShowT = setTimeout(() => { if (tg.el.isConnected && tg.el.matches(":hover")) hcOpen(tg); }, HC_DELAY);
  }
  document.addEventListener("mouseover", hcOver, { passive: true });
  document.addEventListener("scroll", () => { if (hcHost) hcClose(); }, { passive: true, capture: true });
  document.addEventListener("pointerdown", (e) => {
    const path = e.composedPath?.() || [];
    if (hcHost && path.includes(hcHost)) return;
    hcClose();
    hcShut = hcTarget(path[0])?.el || null;
  }, true);
  addEventListener("popstate", hcClose);


  // ---------- Clashes: have you played with or against this player? ----------
  // On someone else's profile, a full-width "Clashes" button in the profile card's standing column, under the Elo progress
  // bar and above Plays like. It opens Karasu's own "Have we met?" page for the two of you (v8.0.9: Karasu has it in the
  // profile's ⋮ menu; before that our own list of shared matches). Your Steam ID comes from rememberMySteam.
  const CBOX = "data-kee-clash";
  const CLASH_CSS = `
    :host { position: relative; display: block; margin-top: 10px; z-index: 30;
      font-family: inherit; color: #e4e4e7; }
    .btn { all: unset; box-sizing: border-box; width: 100%; display: flex; align-items: center; justify-content: center; gap: 6px; height: 30px; padding: 0 10px;
      border-radius: 6px; border: 1px solid rgba(34,211,238,.65); background: #15171b; box-shadow: 0 0 8px rgba(34,211,238,.12); color: #d4d4d8; cursor: pointer;
      font-family: inherit; font-size: 11px; font-weight: 600; line-height: 1; letter-spacing: .04em; white-space: nowrap; transition: color .15s, border-color .15s, background .15s; }
    .btn:hover, .btn.open { color: #f4f4f5; border-color: rgba(34,211,238,.8); background: #172027; }
    .btn.none { border-color: rgba(255,255,255,.14); color: #a1a1aa; }
    .btn:focus-visible { outline: 2px solid #22d3ee; outline-offset: 1px; }
    .btn svg { width: 13px; height: 13px; flex: none; overflow: visible; color: #67e8f9; }
    .btn.none svg { color: inherit; }
    /* Clash: every few seconds the swords draw apart about their hilts, strike together with a
       small cyan flash, and settle. Still when there are no clashes or motion is reduced. */
    .btn svg g { transform-box: view-box; }
    .btn .sw-a { transform-origin: 17.5px 17.5px; } .btn .sw-b { transform-origin: 6.5px 17.5px; }
    .btn:not(.none) .sw-a { animation: kee-clash-a 3.2s ease-in-out infinite; }
    .btn:not(.none) .sw-b { animation: kee-clash-b 3.2s ease-in-out infinite; }
    .btn:not(.none) svg { animation: kee-clash-flash 3.2s ease-out infinite; }
    @keyframes kee-clash-a { 0%, 26%, 100% { transform: rotate(0); } 9% { transform: rotate(-10deg); } 15% { transform: rotate(5deg); } 20% { transform: rotate(-2deg); } }
    @keyframes kee-clash-b { 0%, 26%, 100% { transform: rotate(0); } 9% { transform: rotate(10deg); } 15% { transform: rotate(-5deg); } 20% { transform: rotate(2deg); } }
    @keyframes kee-clash-flash { 0%, 13%, 32%, 100% { filter: none; } 15% { filter: drop-shadow(0 0 3px rgba(103,232,249,.9)); } }
    @media (prefers-reduced-motion: reduce) { .btn svg, .btn svg g { animation: none !important; } }
    .btn .n { margin-left: 2px; min-width: 16px; padding: 2px 4px; border-radius: 4px; background: rgba(34,211,238,.16); color: #67e8f9; font-size: 10px; text-align: center;
      font-variant-numeric: tabular-nums; }
    .btn.none .n { background: rgba(255,255,255,.07); color: #71717a; }
    .pop { box-sizing: border-box; width: 100%; padding: 12px;
      border-radius: 10px; border: 1px solid rgba(255,255,255,.1); background: #121215; box-shadow: 0 16px 40px rgba(0,0,0,.6);
      font-size: 12px; line-height: 1.35; cursor: default; }
    .ttl { display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 10px; }
    .ttl b { font-size: 13px; color: #f4f4f5; }
    .ttl small { color: #71717a; font-size: 10.5px; }
    .sum { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; margin-bottom: 10px; }
    .tile { padding: 7px 9px; border-radius: 7px; border: 1px solid rgba(255,255,255,.07); background: rgba(255,255,255,.03); }
    .tile .k { display: block; font-size: 9.5px; letter-spacing: .12em; text-transform: uppercase; color: #71717a; margin-bottom: 3px; }
    .tile .v { font-size: 14px; font-weight: 700; color: #f4f4f5; font-variant-numeric: tabular-nums; }
    .tile .v small { font-size: 11px; font-weight: 600; margin-left: 4px; color: #a1a1aa; }
    .tile.with { border-color: rgba(96,165,250,.3); } .tile.vs { border-color: rgba(251,146,60,.3); }
    .list { display: flex; flex-direction: column; gap: 4px; max-height: 420px; overflow-y: auto; margin: 0 -4px; padding: 0 4px; }
    a.row { display: grid; grid-template-columns: 42px 20px 1fr auto; align-items: center; gap: 7px; padding: 6px 8px; border-radius: 6px;
      background: rgba(255,255,255,.03); color: inherit; text-decoration: none; }
    a.row:hover { background: rgba(255,255,255,.07); }
    .tag { font-size: 9px; font-weight: 700; letter-spacing: .1em; text-align: center; padding: 2px 0; border-radius: 4px; }
    .tag.with { color: #93c5fd; background: rgba(96,165,250,.14); } .tag.vs { color: #fdba74; background: rgba(251,146,60,.14); }
    .res { font-weight: 800; text-align: center; } .res.w { color: #4ade80; } .res.l { color: #f87171; } .res.live { color: #facc15; font-size: 9px; }
    .mid { min-width: 0; } .mid .m { color: #f4f4f5; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .mid .m span { color: #a1a1aa; font-weight: 500; font-variant-numeric: tabular-nums; margin-left: 4px; }
    .mid .s { color: #71717a; font-size: 10.5px; font-variant-numeric: tabular-nums; }
    .mid .s b { font-weight: 600; } .good { color: #4ade80; } .bad { color: #f87171; }
    .d { font-weight: 700; font-size: 11px; font-variant-numeric: tabular-nums; text-align: right; }
    .d.u { color: #4ade80; } .d.n { color: #f87171; } .d.z { color: #71717a; }
    .empty { color: #a1a1aa; padding: 10px 2px 4px; }
    ${HL_CSS}
  `;
  // Two swords in their own groups so each can swing about its hilt (see .sw-a / .sw-b in CLASH_CSS).
  const SWORDS = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><g class="sw-a"><path d="M14.5 17.5 3 6V3h3l11.5 11.5"/><path d="m13 19 6-6"/><path d="m16 16 4 4"/><path d="m19 21 2-2"/></g><g class="sw-b"><path d="M14.5 6.5 18 3h3v3l-3.5 3.5"/><path d="m5 14 4 4"/><path d="m7 17-3 3"/><path d="m3 19 2 2"/></g></svg>`;

  let clashKey = "";
  function decorateClashes() {
    const old = document.querySelectorAll(`[${CBOX}]`);
    const them = location.pathname.match(/^\/players\/(\d+)/)?.[1];
    const standing = document.querySelector(".profile-identity-standing");
    const after = standing?.querySelector(":scope > .profile-identity-progress") || standing?.querySelector(":scope > .profile-identity-rating-line");
    const me = settings.mySteam ? String(settings.mySteam) : null;
    if (!feat("featClashes") || !them || !after || !me || me === them) { old.forEach((x) => x.remove()); clashKey = ""; return; }
    const key = `${me}|${them}`;
    if (key === clashKey && old.length === 1 && old[0].previousElementSibling === after) return;
    old.forEach((x) => x.remove());
    clashKey = key;
    const host = document.createElement("span");
    host.setAttribute(CBOX, "btn");
    const root = host.attachShadow({ mode: "open" });
    const name = document.querySelector(".profile-identity-name")?.getAttribute("title") || document.querySelector(".profile-identity-heading .profile-name")?.textContent.trim() || "this player";
    const btn = h("a", "btn");
    btn.href = `/have-we-met?a=${me}&b=${them}`;
    btn.innerHTML = SWORDS;
    btn.append("Clashes");
    btn.title = `Matches you and ${name} played together or against each other (Karasu's "Have we met?")`;
    root.append(h("style", "", CLASH_CSS), btn);
    after.after(host);
  }

  // ---------- Compare with me (v5.5.6) ----------
  // A "Compare with me" button in the "Last 30 games" card header on someone else's profile opens a side-by-side panel:
  // you on the left, them on the right. Data is the hover card's loader (hcGet), so it shares the
  // lookup cache and costs nothing extra when the hover card or profile already fetched it.
  // Design picked by Miroslav (2026-12-11): mirrored solid bars, Elo / Form Elo in level colours,
  // HLTV / ADR / K/D in 5 tiers (red, white, green, gold shimmer, cyan shimmer), the lower side a darker shade.
  const KBOX = "data-kee-cmp";
  let cmpThem = null;
  const CMP_CUT = { r: [1.0, 1.25, 1.6, 1.85], adr: [65, 80, 95, 105], kd: [0.9, 1.15, 1.5, 1.8] };
  const CMP_TYP = { r: 1.19, adr: 78, kd: 1.05, wr: 50 }; // typical player (medians, rough)
  const CMP_MAX = { r: 1.9, adr: 120, kd: 2, wr: 100, hs: 100 };
  const cmpTier = (x, cut) => (x < cut[0] ? "#f87171" : x < cut[1] ? "#ffffff" : x < cut[2] ? "#4ade80" : x < cut[3] ? "gold" : "ult");
  const cmpEsc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const CMP_CSS = `
    :host { position: fixed; inset: 0; z-index: 2147483000; display: flex; align-items: flex-start; justify-content: center;
      padding: 48px 16px; overflow-y: auto; background: rgba(0,0,0,.62); font-family: inherit; color: #e4e4e7; }
    .panel { position: relative; width: 760px; max-width: 100%; background: #0d0d10; border: 1px solid #2a2a31; border-radius: 14px;
      box-shadow: 0 20px 50px rgba(0,0,0,.7); font-size: 13px; line-height: 1.3; }
    .ph { display: flex; align-items: center; padding: 14px 18px; border-bottom: 1px solid #1c1c21; font-size: 12px; color: #8a8a93; font-weight: 700; letter-spacing: .1em; }
    .x { all: unset; margin-left: auto; cursor: pointer; color: #71717a; font-size: 18px; line-height: 1; padding: 2px 6px; border-radius: 6px; }
    .x:hover { color: #fff; background: rgba(255,255,255,.06); }
    .top { display: grid; grid-template-columns: 1fr 140px 1fr; padding: 16px 20px 8px; align-items: center; }
    .p { display: flex; gap: 9px; align-items: center; min-width: 0; } .p.r { justify-content: flex-end; text-align: right; }
    .p .hx { width: 30px; height: 33px; flex: none; } .p .hx svg { width: 100%; height: 100%; }
    .hx path { fill: color-mix(in srgb, var(--lc) 18%, #0d0d10); stroke: var(--lc); stroke-width: 2.5; } .hx text { fill: var(--lc); font-weight: 800; }
    .nm { font-size: 16px; font-weight: 800; color: #fff; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .sub { font-size: 11.5px; color: #8a8a93; }
    .bf { padding: 0 20px 6px; }
    .sec { font-size: 10.5px; letter-spacing: .14em; color: #5f5f68; font-weight: 800; padding: 12px 0 4px; text-align: center; }
    .br { display: grid; grid-template-columns: 60px 1fr 120px 1fr 60px; align-items: center; gap: 8px; height: 30px; }
    .br .vl { text-align: right; font-weight: 800; font-size: 13.5px; } .br .vr { font-weight: 800; font-size: 13.5px; }
    .br .k { text-align: center; font-size: 11.5px; color: #a1a1aa; font-weight: 600; }
    .trk { height: 10px; background: #16161a; border-radius: 5px; position: relative; }
    .trk i { position: absolute; top: 0; bottom: 0; border-radius: 5px; } .trk.L i { right: 0; } .trk.R i { left: 0; }
    .trk .avg { position: absolute; top: -2px; bottom: -2px; width: 2px; background: #52525b; }
    .gold { background: linear-gradient(90deg,#fbbf24,#fff7d6,#fbbf24); -webkit-background-clip: text; background-clip: text; -webkit-text-fill-color: transparent; }
    .ult { background: linear-gradient(90deg, #06b6d4 0%, #22d3ee 30%, #a5f3fc 50%, #22d3ee 70%, #06b6d4 100%); -webkit-background-clip: text; background-clip: text; -webkit-text-fill-color: transparent; filter: drop-shadow(0 0 1.5px rgba(34, 211, 238, .55)); }
    .gr { display: grid; grid-template-columns: 1fr 150px 1fr; align-items: center; padding: 4px 0; }
    .gr .l { display: flex; justify-content: flex-end; align-items: center; gap: 10px; padding-right: 14px; } .gr .r { display: flex; align-items: center; gap: 10px; padding-left: 14px; }
    .gr .k { text-align: center; font-size: 12.5px; color: #d4d4d8; font-weight: 700; } .gr .k small { display: block; font-size: 10.5px; color: #6b6b74; margin-top: 2px; font-weight: 600; }
    .gr .w { font-size: 12px; font-weight: 800; }
    .badge { display: flex; align-items: center; gap: 8px; } .badge b { font-size: 18px; }
    .lo { opacity: .5; }
    .bm { display: grid; grid-template-columns: 1fr 40px 1fr; align-items: baseline; padding: 2px 0 6px; }
    .bm .l { text-align: right; font-weight: 800; font-size: 15px; color: #fff; } .bm .r { font-weight: 800; font-size: 15px; color: #fff; }
    .bm small { font-size: 11.5px; font-weight: 700; color: #34d399; margin-left: 5px; } .bm .k { text-align: center; color: #71717a; }
    .na { color: #52525b; font-weight: 700; }
    .foot { font-size: 11px; color: #5f5f68; padding: 8px 20px 14px; display: flex; justify-content: space-between; gap: 10px; }
    .foot i { display: inline-block; width: 10px; height: 2px; background: #52525b; vertical-align: middle; margin-right: 5px; }
    .msg { padding: 40px 20px; text-align: center; color: #a1a1aa; }
    @media (max-width: 640px) { .br { grid-template-columns: 48px 1fr 70px 1fr 48px; } .gr { grid-template-columns: 1fr 90px 1fr; } }
  `;
  const cmpFill = (c) => (c === "gold" ? "linear-gradient(90deg,#fbbf24,#fff7d6,#fbbf24)" : c === "ult" ? "linear-gradient(90deg,#22d3ee,#e0fbff,#22d3ee)" : c);
  const cmpSolid = (c) => (c === "gold" ? "#fbbf24" : c === "ult" ? "#22d3ee" : c);
  const cmpTxt = (c, t) => (c === "gold" || c === "ult" ? `<span class="${c}">${t}</span>` : `<span style="color:${c}">${t}</span>`);
  function cmpHex(elo) {
    const lv = M.level(elo), x = h("span", "hx");
    x.style.setProperty("--lc", lv.color);
    x.append(hexSvg(lv, 21));
    return x.outerHTML;
  }
  // One mirrored bar row. a / b: numbers (null = no data); col(v) → colour or "gold"/"ult"; fmt(v) → text.
  function cmpBar(label, a, b, max, col, fmt, typ) {
    const side = (v, o, L) => {
      if (v == null) return `<div class="trk ${L ? "L" : "R"}"></div>`;
      const c = col(v), lead = o == null || v >= o, w = Math.max(2, Math.min(100, (v / max) * 100));
      const bg = lead ? cmpFill(c) : (c === "gold" || c === "ult" ? cmpFill(c) : `color-mix(in srgb, ${c} 32%, #16161a)`);
      const op = !lead && (c === "gold" || c === "ult") ? ";opacity:.38" : "";
      const tick = typ != null ? `<span class="avg" style="${L ? "right" : "left"}:${(typ / max) * 100}%"></span>` : "";
      return `<div class="trk ${L ? "L" : "R"}"><i style="width:${w}%;background:${bg}${op}"></i>${tick}</div>`;
    };
    const val = (v) => (v == null ? `<span class="na">—</span>` : cmpTxt(col(v), fmt(v)));
    return `<div class="br"><div class="vl">${val(a)}</div>${side(a, b, true)}<div class="k">${label}</div>${side(b, a, false)}<div class="vr">${val(b)}</div></div>`;
  }
  function cmpHtml(a, b, them) {
    const S = Object.fromEntries(["elo", "fe", "r", "adr", "kd", "wr", "hs"].map((k) => [k, [a, b].map((d) => (Number.isFinite(d?.[k]) ? (k === "adr" ? Math.round(d[k]) : d[k]) : null))]));
    const who = (d, name, right) => {
      const hx = d?.elo != null ? cmpHex(d.elo) : "";
      const tier = d?.fe != null && d.elo != null ? formTier(d.fe - d.elo, d.elo) : "";
      const sub = right ? (tier ? TIER_NAME[tier] : d?.elo != null ? `${d.elo.toLocaleString()} Elo` : "") : cmpEsc(d?.name || "");
      const txt = `<div style="min-width:0"><div class="nm">${right ? cmpEsc(name) : "You"}</div><div class="sub">${sub}</div></div>`;
      return `<div class="p${right ? " r" : ""}">${right ? txt + hx : hx + txt}</div>`;
    };
    const eloMax = Math.max(2000, ...[...S.elo, ...S.fe].filter((x) => x != null)) * 1.08;
    const lvCol = (v) => M.level(v).color;
    const fmtInt = (v) => Math.round(v).toLocaleString();
    let o = `<div class="top">${who(a, "You", false)}<div></div>${who(b, them, true)}</div><div class="bf">`; // no "X leads a–b" (v5.5.7, Miroslav)
    o += `<div class="sec">ELO &amp; FORM</div>`;
    o += cmpBar("ELO", S.elo[0], S.elo[1], eloMax, lvCol, fmtInt);
    o += cmpBar("Form Elo", S.fe[0], S.fe[1], eloMax, lvCol, fmtInt);
    o += `<div class="sec">LAST 20 GAMES</div>`;
    const st = (k) => (v) => cmpTier(v, CMP_CUT[k]);
    o += cmpBar("HLTV", S.r[0], S.r[1], CMP_MAX.r, st("r"), (v) => v.toFixed(2), CMP_TYP.r);
    o += cmpBar("ADR", S.adr[0], S.adr[1], CMP_MAX.adr, st("adr"), (v) => String(v), CMP_TYP.adr);
    o += cmpBar("K/D", S.kd[0], S.kd[1], CMP_MAX.kd, st("kd"), (v) => v.toFixed(2), CMP_TYP.kd);
    o += cmpBar("Win rate", S.wr[0], S.wr[1], CMP_MAX.wr, (v) => TINT[winTone(v)], (v) => `${Math.round(v)}%`, CMP_TYP.wr);
    o += cmpBar("Headshots", S.hs[0], S.hs[1], CMP_MAX.hs, () => "#ffffff", (v) => `${Math.round(v)}%`);
    const bmA = a?.bm?.best, bmB = b?.bm?.best;
    if (bmA || bmB) {
      const m = (x) => (x ? `${cmpEsc(x.label)}<small>${Math.round(x.wr * 100)}% won</small>` : `<span class="na">—</span>`);
      o += `<div class="sec">BEST MAP</div><div class="bm"><div class="l">${m(bmA)}</div><div class="k">★</div><div class="r">${m(bmB)}</div></div>`;
    }
    o += `</div><div class="foot"><span><i></i>typical player</span><span>Last 20 games</span></div>`;
    return o;
  }
  function cmpClose() {
    cmpThem = null;
    document.querySelectorAll(`[${KBOX}]`).forEach((x) => x.remove());
  }
  async function cmpOpen(me, them, name) {
    cmpClose();
    cmpThem = them;
    const host = document.createElement("div");
    host.setAttribute(KBOX, "");
    const root = host.attachShadow({ mode: "open" });
    const style = document.createElement("style");
    style.textContent = CMP_CSS;
    const panel = h("div", "panel");
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-label", `Compare with ${name}`);
    const head = h("div", "ph", "COMPARE WITH ME");
    const x = h("button", "x", "✕");
    x.type = "button"; x.title = "Close (Esc)";
    x.addEventListener("click", cmpClose);
    head.append(x);
    const body = h("div");
    body.append(h("div", "msg", "Loading both players…"));
    panel.append(head, body);
    root.append(style, panel);
    host.addEventListener("click", (e) => { if (!e.composedPath().includes(panel)) cmpClose(); });
    document.body.append(host);
    const [a, b] = await Promise.all([hcGet(me).catch(() => null), hcGet(them).catch(() => null)]);
    if (cmpThem !== them || !host.isConnected) return;
    if (!a && !b) { body.textContent = ""; body.append(h("div", "msg", "Couldn't load the stats from Karasu. Try again in a moment.")); return; }
    body.innerHTML = cmpHtml(a, b, b?.name || name);
  }

  // v5.5.7 (Miroslav: the Clashes corner is too busy): the button lives in the "Last 30 games" card.
  // v5.5.9 (Miroslav): a wide bar, the last cell of Karasu's Current ELO / Peak grid (spanning both columns).
  const KBTN = "data-kee-cmpbtn";
  const CMPB_CSS = `
    :host { grid-column: 1 / -1; display: block; margin-top: 14px; }
    button { all: unset; box-sizing: border-box; display: flex; width: 96%; margin: 0 auto; justify-content: center; align-items: center; gap: 7px; height: 34px; padding: 0 12px; cursor: pointer;
      border-radius: 6px; border: 1px solid rgba(34,211,238,.4); background: rgba(34,211,238,.06); color: #67e8f9;
      border-radius: 8px; font-family: inherit; font-size: 12.5px; font-weight: 700; letter-spacing: .03em; white-space: nowrap; transition: color .15s, border-color .15s, background .15s; }
    button:hover { color: #fff; border-color: rgba(34,211,238,.7); background: rgba(34,211,238,.14); }
    button:focus-visible { outline: 2px solid #22d3ee; outline-offset: 1px; }
    svg { width: 15px; height: 15px; }
  `;
  function decorateCompareBtn() {
    const them = location.pathname.match(/^\/players\/(\d+)/)?.[1];
    if (cmpThem && cmpThem !== them) cmpClose(); // moved to another page with the panel open
    const me = settings.mySteam ? String(settings.mySteam) : null;
    const head = profileFormCard()?.querySelector(":scope > .profile-rating-range");
    const old = document.querySelector(`[${KBTN}]`);
    if (!apiFeat("featProfile") || !them || !me || me === them || !head) { old?.remove(); return; }
    if (old && old.parentElement === head && old.getAttribute(KBTN) === them) return;
    old?.remove();
    const host = document.createElement("span");
    host.setAttribute(KBTN, them);
    const root = host.attachShadow({ mode: "open" });
    const st = document.createElement("style");
    st.textContent = CMPB_CSS;
    const name = document.querySelector(".profile-identity-name")?.getAttribute("title") || "this player";
    const b = document.createElement("button");
    b.type = "button";
    b.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 7h13l-4-4M17 17H4l4 4"/></svg>`;
    b.append("Compare with me");
    b.title = `Your stats side by side with ${name}'s`;
    b.addEventListener("click", (e) => { e.stopPropagation(); cmpOpen(me, them, name); });
    root.append(st, b);
    head.append(host);
  }
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && cmpThem) cmpClose(); });
  addEventListener("popstate", () => { if (cmpThem) cmpClose(); });
  addEventListener("resize", () => { if (!alive()) return; if (feat("featRows")) { decorateLeft(); fitNamesSoon(); } });

  // ---------- Elo change in the Match overview drawer ----------
  // The Matches page opens a quick "Match overview" drawer (div.overview-drawer) with a scoreboard
  // per team, but no Elo change. For a finished match the public API has each player's change (one request a match):
  // a +/- badge goes in each player cell. Rows are matched by the player's profile link (/players/<Steam ID>).
  const DBOX = "data-kee-delta";
  const DELTA_CSS = `
    :host { display: inline-flex; flex: none; margin-left: 8px; vertical-align: middle; }
    .d { display: inline-flex; align-items: center; justify-content: center; gap: 3px; min-width: 34px; padding: 1px 6px; border-radius: 4px; border: 1px solid;
      font: 700 11px/1.5 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-variant-numeric: tabular-nums; white-space: nowrap; }
    .u { color: #4ade80; border-color: rgba(74,222,128,.55); background: rgba(74,222,128,.10); }
    .n { color: #f87171; border-color: rgba(248,113,113,.55); background: rgba(248,113,113,.10); }
    .z { color: #a1a1aa; border-color: rgba(161,161,170,.45); background: rgba(161,161,170,.08); }
    .d i { font-style: normal; font-size: 8px; }
    /* Win-streak bonus: the profile's gold Elo (GOLD_ELO_CSS). */
    .g { color: #fbbf24; border-color: rgba(251,191,36,.55); background: linear-gradient(180deg, rgba(251,191,36,.20), rgba(251,191,36,.07)); cursor: help; }
    .g b { font-weight: 700; color: #fbbf24; -webkit-text-fill-color: transparent; background-image: linear-gradient(90deg, #fbbf24, #fff7d6, #fbbf24);
      -webkit-background-clip: text; background-clip: text; }
  `;
  const eloDeltas = new Map(); // match ID -> { map: Map(steam -> change) | null while loading, t }
  async function loadDeltas(id) {
    if (noApi()) return false;
    eloDeltas.set(id, { map: null, t: Date.now() });
    const map = new Map();
    try {
      const d = await getMatch(id, { prio: 3, live: 2 * MIN, want: () => !!document.querySelector(`.overview-drawer a[href*="${id}"]`) });
      for (const p of (d?.teams || []).flatMap((t) => t.players || [])) if (p?.steam_id && Number.isFinite(p.match?.elo_change)) map.set(String(p.steam_id), p.match.elo_change);
      eloDeltas.set(id, { map, t: Date.now() });
    } catch (e) { if (e?.code === 0) eloDeltas.delete(id); else eloDeltas.set(id, { map, t: Date.now() }); }
    if (map.size && alive()) decorateOverviewDrawer();
  }
  function decorateOverviewDrawer() {
    const drawers = document.querySelectorAll(".overview-drawer");
    if (!feat("featOverviewElo")) { document.querySelectorAll(`[${DBOX}]`).forEach((x) => x.remove()); return; }
    for (const dr of drawers) {
      // Concluded matches only: Karasu writes a player's Elo change once the match has ended, so
      // live or cancelled matches simply get no rows back and no badges.
      const id = dr.querySelector('a[href*="/matches/"]')?.getAttribute("href")
        .match(/\/matches\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i)?.[1];
      if (!id) { dr.querySelectorAll(`[${DBOX}]`).forEach((x) => x.remove()); continue; }
      const got = eloDeltas.get(id);
      // Live, cancelled or only just ended: asked again after 2 minutes at the earliest.
      if (!got || (got.map && !got.map.size && Date.now() - got.t > 120000)) { loadDeltas(id); continue; }
      if (!got.map || !got.map.size) continue;
      for (const tr of dr.querySelectorAll("table tbody tr")) {
        const link = tr.querySelector('a[href*="/players/"]');
        const steam = link?.getAttribute("href").match(/\/players\/(\d+)/)?.[1];
        const d = steam != null ? got.map.get(steam) : undefined;
        let host = tr.querySelector(`[${DBOX}]`);
        if (d === undefined) { host?.remove(); continue; }
        const key = `${id}|${d}`;
        if (host && host.dataset.key === key && host.previousElementSibling === link) continue;
        host?.remove();
        host = document.createElement("span");
        host.setAttribute(DBOX, "");
        host.dataset.key = key;
        const root = host.attachShadow({ mode: "open" });
        const style = document.createElement("style");
        style.textContent = DELTA_CSS;
        const b = h("span", `d ${d > 0 ? "u" : d < 0 ? "n" : "z"}`);
        if (d) b.append(h("i", "", d > 0 ? "▲" : "▼"));
        b.append(d > 0 ? `+${d}` : d < 0 ? `−${-d}` : "±0");
        b.title = `Elo ${d > 0 ? "gained" : d < 0 ? "lost" : "change"} in this match (Karasu Elo Estimator)`;
        root.append(style, b);
        link.after(host);
      }
    }
  }

  // ---------- queue page (/play): your form and your party's cards ----------
  // Karasu's queue page has a stat bar (Your ELO · Players queued · Elapsed) above up to five party
  // cards. We add "Your form" to that bar, using
  // Karasu's own stat classes so the columns line up exactly, and on every party card the player's
  // form Elo above the avatar plus a border glow in their form level's colour. Strong form (+250), Unstoppable (+660, cyan cap + lightning)
  // and Overperforming (+450) get a cap in the chevron colour along the top edge (red with a touch of
  // amber in the middle, or gold) that fades into the form level colour, blended in OKLCH so it never
  // goes muddy, and slowly drifts a little further down and back (v2.6.6, Miroslav's picks).
  // The numbers themselves never glow.
  // Party cards carry no profile link, so the Steam ID comes from the card itself when Karasu puts one in its markup (a link,
  // image or data attribute), and otherwise from the party Karasu's own page holds (page-bridge.js "party"), by name.
  const QBOX = "data-kee-queue";
  const QSLOT = "data-kee-qform";
  const QELO = "data-kee-qelo"; // Karasu's Your ELO number we coloured (v3.7.4)
  let partyIds = {}, partyAskedAt = 0, partyAskT = 0; // name -> Steam ID of the people in your party, null when two share it
  const partySteam = (name) => partyIds[name] || null;
  function askParty() {
    if (partyAskT) return;
    partyAskT = setTimeout(() => { partyAskT = 0; partyAskedAt = Date.now(); window.postMessage({ keeAsk: "party" }, location.origin); }, Math.max(0, partyAskedAt + 3000 - Date.now()));
  }
  window.addEventListener("message", (e) => {
    if (e.source !== window || e.data?.keeParty !== true || !e.data.ok || !alive()) return;
    const ids = {};
    for (const p of Array.isArray(e.data.lobby) ? e.data.lobby : []) if (p?.name && STEAM_RE.test(p.id)) ids[p.name] = p.name in ids && ids[p.name] !== p.id ? null : String(p.id);
    if (JSON.stringify(ids) === JSON.stringify(partyIds)) return;
    partyIds = ids;
    decorateQueue();
  });
  const STEAM_RE = /\b(7656119\d{10})\b/;
  function cardSteam(card) {
    if (!card) return null;
    for (const el of [card, ...card.querySelectorAll("*")]) {
      for (const a of el.attributes) { const m = a.value.match(STEAM_RE); if (m) return m[1]; }
    }
    return null;
  }
  const QUEUE_CSS = `
    @property --kee-d { syntax: "<percentage>"; inherits: true; initial-value: 0%; }
    [${QSLOT}] > .party-card { background: color-mix(in srgb, var(--kee-lc) 80%, transparent) !important; }
    [${QSLOT}="warm"], [${QSLOT}="hot"], [${QSLOT}="ultra"] { animation: keeDrift 7s ease-in-out infinite; }
    [${QSLOT}="ultra"] { animation-duration: 4.5s; }
    /* Unstoppable (v5.2.7): a gold tip burning into a cyan flame, then the level colour. */
    [${QSLOT}="ultra"] > .party-card { background: radial-gradient(ellipse 14% 5% at 50% 0%, #fde68a, transparent),
      linear-gradient(180deg in oklch, #ecfeff 0%, #22d3ee calc(5% + var(--kee-d)), #0ea5c9 calc(10% + var(--kee-d)),
      color-mix(in oklch, #0ea5c9 50%, var(--kee-lc)) calc(17% + var(--kee-d)), color-mix(in oklch, #0ea5c9 20%, var(--kee-lc)) calc(23% + var(--kee-d)),
      var(--kee-lc) calc(30% + var(--kee-d))) !important; }
    [${QSLOT}="ultra"] > .party-card > .party-card-surface { inset: 2px; }
    [${QBOX}="glow"].ultra > i { background: radial-gradient(ellipse 14% 6% at 50% 0%, #fbbf24, transparent),
      linear-gradient(180deg in oklch, #22d3ee 0%, #22d3ee calc(9% + var(--kee-d)),
      color-mix(in oklch, #22d3ee 45%, var(--kee-lc)) calc(18% + var(--kee-d)), var(--kee-lc) calc(32% + var(--kee-d))); }
    [${QBOX}="glow"].ultra { animation: keeStorm 3.1s linear infinite; }
    @keyframes keeStorm { 0%, 100% { opacity: .6; } 40% { opacity: .85; } 79% { opacity: .7; } 80% { opacity: 1; } 83% { opacity: .65; } 86% { opacity: 1; } 92% { opacity: .75; } }
    [${QBOX}="embers"].ultra > i { background: radial-gradient(circle, #ecfeff, #22d3ee 45%, rgba(14,165,201,0) 75%); box-shadow: 0 0 5px rgba(34,211,238,.9); }
    [${QBOX}="embers"].ultra > i:nth-child(even) { background: radial-gradient(circle, #fffbeb, #fbbf24 45%, rgba(245,158,11,0) 75%); box-shadow: 0 0 4px rgba(251,191,36,.8); }
    ${BOLT_CSS(`[${QBOX}="bolts"]`)}
    [${QSLOT}="warm"] > .party-card { background: radial-gradient(ellipse 12% 5% at 50% 0%, #f59e0b, transparent),
      linear-gradient(180deg in oklch, #dc2626 0%, #dc2626 calc(7% + var(--kee-d)), color-mix(in oklch, #dc2626 55%, var(--kee-lc)) calc(13% + var(--kee-d)),
      color-mix(in oklch, #dc2626 20%, var(--kee-lc)) calc(19% + var(--kee-d)), var(--kee-lc) calc(26% + var(--kee-d))) !important; }
    [${QSLOT}="hot"] > .party-card { background: linear-gradient(180deg in oklch, #fde68a 0%, #fbbf24 calc(6% + var(--kee-d)),
      color-mix(in oklch, #fbbf24 55%, var(--kee-lc)) calc(13% + var(--kee-d)), color-mix(in oklch, #fbbf24 20%, var(--kee-lc)) calc(19% + var(--kee-d)),
      var(--kee-lc) calc(27% + var(--kee-d))) !important; }
    [${QSLOT}="warm"] > .party-card > .party-card-surface, [${QSLOT}="hot"] > .party-card > .party-card-surface { inset: 2px; }
    [${QBOX}="glow"] { position: absolute; inset: -14px; pointer-events: none; filter: blur(9px); opacity: var(--kee-go, .4); }
    [${QBOX}="glow"] > i { position: absolute; inset: 14px; background: var(--kee-lc);
      clip-path: polygon(14px 0, calc(100% - 14px) 0, 100% 14px, 100% calc(100% - 14px), calc(100% - 14px) 100%, 14px 100%, 0 calc(100% - 14px), 0 14px); }
    [${QBOX}="glow"].warm > i { background: radial-gradient(ellipse 12% 6% at 50% 0%, #f59e0b, transparent),
      linear-gradient(180deg in oklch, #dc2626 0%, #dc2626 calc(8% + var(--kee-d)), color-mix(in oklch, #dc2626 40%, var(--kee-lc)) calc(16% + var(--kee-d)), var(--kee-lc) calc(28% + var(--kee-d))); }
    [${QBOX}="glow"].hot > i { background: linear-gradient(180deg in oklch, #fbbf24 0%, #fbbf24 calc(7% + var(--kee-d)),
      color-mix(in oklch, #fbbf24 40%, var(--kee-lc)) calc(16% + var(--kee-d)), var(--kee-lc) calc(29% + var(--kee-d))); }
    [${QBOX}="glow"].warm { animation: keeHeat 2.4s ease-in-out infinite; }
    [${QBOX}="glow"].hot { animation: keePulse 2s ease-in-out infinite; }
    @keyframes keeDrift { 0%, 100% { --kee-d: 0%; } 50% { --kee-d: 9%; } }
    @keyframes keeHeat { 0%, 100% { opacity: .5; } 35% { opacity: .68; } 55% { opacity: .55; } 75% { opacity: .72; } }
    @keyframes keePulse { 0%, 100% { opacity: .55; } 50% { opacity: .85; } }
    /* Embers lifting off the top edge of Strong form (red-orange) and Overperforming (gold) cards,
       the same tiny sparks as the profile's Strong form card (v2.7.2). */
    [${QBOX}="embers"] { position: absolute; left: 10px; right: 10px; top: 0; height: 0; pointer-events: none; z-index: 2; }
    [${QBOX}="embers"] > i { position: absolute; bottom: -1px; width: var(--s); height: var(--s); border-radius: 50%; opacity: 0;
      background: radial-gradient(circle, #fff7ed, #fb923c 45%, rgba(239,68,68,0) 75%); box-shadow: 0 0 4px rgba(249,115,22,.8);
      animation: keeEmber var(--d) ease-out infinite; animation-delay: var(--dl); }
    [${QBOX}="embers"].hot > i { background: radial-gradient(circle, #fffbeb, #fbbf24 45%, rgba(245,158,11,0) 75%); box-shadow: 0 0 4px rgba(251,191,36,.8); }
    @keyframes keeEmber {
      0% { opacity: 0; transform: translate(0, 0) scale(1); }
      12% { opacity: .9; }
      50% { transform: translate(var(--sx), -14px) scale(.8); }
      100% { opacity: 0; transform: translate(calc(var(--sx) * -.5), -28px) scale(.3); } }
    [${QBOX}="card"] { position: absolute; left: 50%; top: calc(50% - 94px); transform: translateX(-50%); z-index: 25; pointer-events: auto; }
    /* Roles inside the card (v5.1.5). */
    [${QBOX}="rtint"] { position: absolute; inset: 0; pointer-events: none;
      background: linear-gradient(180deg, transparent 38%, color-mix(in srgb, var(--rc) 14%, transparent) 76%, color-mix(in srgb, var(--rc) 24%, transparent) 100%); }
    [data-kee-qrole] .bottom-0.text-center { padding-bottom: 30px !important; }
    /* Small windows have shorter cards: the picture steps up and shrinks so it isn't under the name (v7.8.2). */
    @media (max-width: 639px) { html:not([data-kee-fancy]) [data-kee-qrole] .party-card-surface > .top-1\\/2 { top: 33% !important; scale: .78; } }
    @media (min-width: 640px) and (max-width: 1023px) { html:not([data-kee-fancy]) [data-kee-qrole] .party-card-surface > .top-1\\/2 { top: 27% !important; scale: .6; } }
    [${QBOX}="rbar"] { position: absolute; left: 16px; right: 16px; bottom: 12px; z-index: 21; pointer-events: auto; }
    [${QBOX}="rbar"] .lb { display: flex; justify-content: space-between; margin-bottom: 4px; white-space: nowrap;
      font: 700 8.5px/1 Oxanium, "Segoe UI", Inter, system-ui, sans-serif; letter-spacing: .14em; text-transform: uppercase; }
    [${QBOX}="rbar"] .lb .r2 { opacity: .7; }
    [${QBOX}="rbar"] .lb span:only-child { margin: 0 auto; }
    [${QBOX}="rbar"] .lb.none { justify-content: center; color: #71717a; }
    [${QBOX}="rbar"] .bar { display: flex; gap: 2px; height: 3px; }
    [${QBOX}="rbar"] .bar i { background: var(--rc); border-radius: 2px; box-shadow: 0 0 6px color-mix(in srgb, var(--rc) 60%, transparent); }
    /* Round (Miroslav: emblems stay round; the square-ish try in v5.1.6 was reverted in v5.1.7). */
    [${QBOX}="remb"] { position: absolute; display: grid; place-items: center; border-radius: 50%; color: var(--rc); background: #0b0c10; z-index: 2;
      border: 1.5px solid var(--rc); box-shadow: 0 0 8px color-mix(in srgb, var(--rc) 45%, transparent); pointer-events: auto; }
    [${QBOX}="remb"].r1 { width: 24px; height: 24px; right: -6px; bottom: -4px; }
    [${QBOX}="remb"].r1 svg { width: 13px; height: 13px; }
    [${QBOX}="remb"].r2 { width: 18px; height: 18px; left: -4px; bottom: -2px; opacity: .85; }
    [${QBOX}="remb"].r2 svg { width: 10px; height: 10px; }
    /* Ultimate cards (by Elo, v5.8.4): a highlight travels round the cyan rim, the glow behind drifts
       cyan / indigo / teal and breathes, and a faint aurora sits along the top. The form tiers' own
       looks (warm, hot, ultra) win when they apply. */
    @property --kee-ua { syntax: "<angle>"; inherits: false; initial-value: 0deg; }
    [data-kee-ult]:not([${QSLOT}="warm"]):not([${QSLOT}="hot"]):not([${QSLOT}="ultra"]) > .party-card {
      background: conic-gradient(from var(--kee-ua), #0e7490, #0ea5c9 12%, #67e8f9 20%, #fff 24%, #67e8f9 28%, #0ea5c9 38%, #0e7490 55%, #0ea5c9 70%, #0e7490) !important;
      animation: keeUltSpin 6s linear infinite; }
    [data-kee-ult]:not([${QSLOT}="warm"]):not([${QSLOT}="hot"]):not([${QSLOT}="ultra"]) > .party-card > .party-card-surface { inset: 2px; }
    [data-kee-ult]:not([${QSLOT}="warm"]):not([${QSLOT}="hot"]):not([${QSLOT}="ultra"]) > .party-card::after { content: ""; position: absolute; inset: 2px; pointer-events: none;
      clip-path: polygon(13.5px 0, calc(100% - 13.5px) 0, 100% 13.5px, 100% calc(100% - 13.5px), calc(100% - 13.5px) 100%, 13.5px 100%, 0 calc(100% - 13.5px), 0 13.5px);
      background: radial-gradient(ellipse 80% 30% at 50% 0%, rgba(34,211,238,.22), transparent 70%), radial-gradient(ellipse 60% 25% at 30% 0%, rgba(129,140,248,.16), transparent 70%);
      animation: keeUltWash 5s ease-in-out infinite alternate; }
    [data-kee-ult] > [${QBOX}="glow"]:not(.warm):not(.hot):not(.ultra) { animation: keeUltBreath 3s ease-in-out infinite; }
    [data-kee-ult] > [${QBOX}="glow"]:not(.warm):not(.hot):not(.ultra) > i { background: linear-gradient(120deg, #22d3ee, #818cf8, #5eead4, #22d3ee); background-size: 300% 300%;
      animation: keeUltAur 6s ease-in-out infinite alternate; }
    @keyframes keeUltSpin { to { --kee-ua: 360deg; } }
    @keyframes keeUltBreath { 0%, 100% { opacity: .35; } 50% { opacity: .6; } }
    @keyframes keeUltAur { from { background-position: 0% 50%; } to { background-position: 100% 50%; } }
    @keyframes keeUltWash { to { filter: hue-rotate(40deg); opacity: .7; } }
    @media (prefers-reduced-motion: reduce) { [${QSLOT}], [${QBOX}="glow"], [${QBOX}="glow"] > i, [data-kee-ult] > .party-card, [data-kee-ult] > .party-card::after { animation: none !important; } [${QBOX}="embers"] { display: none; } }
    /* Karasu puts a loss's "-22" chip to the LEFT of Your ELO (right: calc(100% + 6px)), where it covered
       our level hex; with the hex there it goes on the right like a win's "+12" (v4.0.2, Miroslav). */
    .queue-stat-value:has(> [${QBOX}="myhex"]) .queue-elo-delta.is-loss { left: calc(100% + 6px); right: auto; }
    @media (max-width: 480px) { .queue-stat-value:has(> [${QBOX}="myhex"]) .queue-elo-delta.is-loss { left: auto; right: -6px; } }`;
  // Shadow-root styles: the card label reuses the match rows' Form pill; the stat bar's value is
  // drawn at the bar's own font size (the hex and chevron scale with it).
  const QCSS = RCSS + `
    :host([${QBOX}="card"]) { display: block; font-family: Oxanium, "Segoe UI", Inter, system-ui, sans-serif; }
    :host([${QBOX}="card"]) .f { background: rgba(10, 11, 15, .72); border-color: rgba(255,255,255,.08); padding: 3px 9px 3px 7px; }
    /* Your ELO hex and Your form value share one layout (v3.8.7): top-aligned boxes one line tall, the hex
       centred in it, so both columns line up with each other and with the digits. */
    :host([${QBOX}="val"]) { display: inline-flex; font: inherit; vertical-align: top; }
    :host([${QBOX}="myhex"]) { display: inline-flex; font: inherit; vertical-align: top; margin-right: .22em; }
    .fi button { font: 700 10.5px/14px Oxanium, "Segoe UI", Inter, system-ui, sans-serif; letter-spacing: .08em; text-transform: uppercase; white-space: nowrap;
      padding: 6px 12px; border-radius: 5px; border: 1px solid rgba(255,255,255,.16); background: rgba(10, 11, 15, .72); color: #a1a1aa; cursor: pointer; }
    .fi button:hover { color: #fff; border-color: rgba(255,255,255,.35); }
    .fi .go { background: #16b4dc; border-color: #16b4dc; color: #041318; }
    .fi .go:hover { background: #3cc8ea; border-color: #3cc8ea; color: #041318; }
    .fi .back { color: #ff6b6b; border-color: rgba(239,68,68,.65); background: rgba(239,68,68,.12); }
    .fi .back:hover { color: #fff; border-color: #ef4444; background: rgba(239,68,68,.32); }
    .fi .stay { color: #4ade80; border-color: rgba(34,197,94,.65); background: rgba(34,197,94,.12); }
    .fi .stay:hover { color: #fff; border-color: #22c55e; background: rgba(34,197,94,.32); }
    .fi button:focus-visible { outline: 2px solid #67e8f9; outline-offset: 2px; }
    .sv { --lc: #8a8b96; display: inline-flex; align-items: center; gap: .22em; font: inherit; line-height: inherit; min-height: 1lh; }
    .sv .hx { width: .62em; height: .68em; margin-right: .06em; }
    /* Level 10 / Ultimate hexes glow like the popup's level list and the friend lists (v3.8.9), glows
       scaled to this bigger hex: a flickering warm flame for Level 10, an electric pulse with two flashes for Ultimate. */
    .sv.l10 .hx { animation: keeQFlame 2.6s ease-in-out infinite; }
    .sv.ult .hx { animation: keeQZap 3.4s infinite; }
    @keyframes keeQFlame {
      0%, 100% { filter: drop-shadow(0 0 6px rgba(250,204,21,.45)); }
      30% { filter: drop-shadow(0 0 10px rgba(234,179,8,.6)); }
      55% { filter: drop-shadow(0 0 7px rgba(250,204,21,.45)); }
      75% { filter: drop-shadow(0 0 11px rgba(253,224,71,.55)); } }
    @keyframes keeQZap {
      0%, 84%, 100% { filter: drop-shadow(0 0 7px rgba(14,165,201,.5)); }
      86%, 90% { filter: drop-shadow(0 0 14px #67e8f9) brightness(1.6); }
      88% { filter: drop-shadow(0 0 4px rgba(14,165,201,.3)); } }
    @media (prefers-reduced-motion: reduce) { .sv .hx { animation: none; } }
    .sv b { font: inherit; font-weight: 700; }
    .sv .hotv { gap: .14em; }
    .sv .hotv svg { width: .26em; height: .32em; } .sv .hotv.warm svg { height: .2em; }
    /* Fancy Queue Page: the FORM plate, in flag units. */
    :host([${QBOX}="card"]):host-context(html[data-kee-fancy]) .f { height: calc(var(--kee-u) * 46); box-sizing: border-box; padding: 0 calc(var(--kee-u) * 11); gap: calc(var(--kee-u) * 8);
      border-radius: calc(var(--kee-u) * 8); background: #0b0e14; border-color: rgba(255,255,255,.12); }
    :host([${QBOX}="card"]):host-context(html[data-kee-fancy]) .f .hx { width: calc(var(--kee-u) * 26); height: calc(var(--kee-u) * 29); margin: 0; }
    :host([${QBOX}="card"]):host-context(html[data-kee-fancy]) .f .fl { font-size: max(9px, calc(var(--kee-u) * 14)); letter-spacing: .04em; }
    :host([${QBOX}="card"]):host-context(html[data-kee-fancy]) .f b { font: 700 calc(var(--kee-u) * 23)/1 Quantico, Oxanium, sans-serif; }`;
  function queueCss(on) {
    let st = document.getElementById("kee-queue-css");
    if (!on) { st?.remove(); return; }
    if (st) return;
    st = document.createElement("style");
    st.id = "kee-queue-css";
    st.textContent = QUEUE_CSS + FANCY_CSS;
    document.head.append(st);
  }
  // One player's form (knownForm): { elo, fe, gap, lv, c }.
  function queueForm(elo, steam, name, own) {
    let c = knownForm(steam, name, elo);
    // Your own card without a note yet: the average saved from your profile.
    if (!c && own && settings.ratingAuto) c = { r: settings.rating, n: M.FORM_GAMES };
    if (!c || !Number.isFinite(elo)) return null;
    const fe = Math.max(0, Math.round(M.formElo(elo, c.r ?? NaN, c.n)));
    return { elo, fe, gap: fe - elo, lv: M.level(fe), c };
  }
  const formWhy = (f) => f.c.r != null ? formPlain(f.elo, f.fe, f.c.r, f.c.n) : `No rated games yet, so they play like their own ${f.elo.toLocaleString()} Elo.`;
  const glowCls = (lv) => (!lv.next ? " ult" : lv.label === "Level 10" ? " l10" : "");
  function formValue(f, cls) {
    const v = h("span", cls + (cls === "sv" ? glowCls(f.lv) : ""));
    v.style.setProperty("--lc", f.lv.color);
    const x = h("span", "hx");
    x.style.setProperty("--lc", f.lv.color);
    x.append(hexSvg(f.lv, 22));
    const b = h("b", "", f.fe.toLocaleString());
    b.style.color = f.lv.color;
    v.append(x);
    if (cls === "f") v.append(h("span", "fl", "Form"));
    v.append(tierMark(b, f.gap, f.elo, heatOfC(f.c, f.elo)));
    if (cls === "sv") fitHexGap(x, b, b.textContent.trim()[0]);
    return v;
  }
  // The stat bar's hex sits .28em before the number's INK, not its glyph box: digits start at different
  // distances inside their box ("8" further in than "7"), which made Your ELO and Your form look unevenly
  // spaced (v3.8.7). Measured in the number's own font once it is on the page, again when fonts load.
  function fitHexGap(x, el, ch) {
    if (!ch) return;
    const go = () => {
      if (!el.isConnected) return;
      const cs = getComputedStyle(el);
      inkCtx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
      const lsb = Math.max(0, -inkCtx.measureText(ch).actualBoundingBoxLeft);
      x.style.marginRight = `calc(.06em - ${lsb.toFixed(2)}px)`;
    };
    requestAnimationFrame(go);
    document.fonts?.ready.then(go);
  }
  function shadowHost(tag, kind, key, build) {
    const host = document.createElement(tag);
    host.setAttribute(QBOX, kind);
    host.dataset.key = key;
    const root = host.attachShadow({ mode: "open" });
    const style = document.createElement("style");
    style.textContent = QCSS;
    root.append(style, build());
    return host;
  }

  // ---------- Player roles on queue party cards (v5.1.5) ----------
  // On each party card: the player's role, as Karasu's API gives it (v8.0.9: one main role; before that also a second one).
  // Switch: the popup's "Display Roles" (sync key queueRoles, on by default), which covers the match room rows too.
  const ROLE_LOOK = { sniper: ["Sniper", "rgb(167, 139, 250)"], entry: ["Entry", "rgb(248, 113, 113)"],
    support: ["Support", "#38bdf8"], rifler: ["Rifler", "rgb(74, 222, 128)"], // green since v5.6.9 (Miroslav)
    unknown: ["Role unknown", "rgb(113, 113, 122)"] }; // v5.6.9: grey "?" emblem when Karasu has no role for them
  function roleOf(r) {
    const k = String(r ?? "").toLowerCase();
    return k === "awper" ? "sniper" : k !== "unknown" && k in ROLE_LOOK ? k : k ? "rifler" : "unknown";
  }
  const roleTip = (name, role) => (role === "unknown" ? "Role unknown · not enough games yet" // short on purpose (v5.7.0, Miroslav)
    : `${name}: ${ROLE_LOOK[role][0]} · their main role on Karasu`);
  // v7.0.7 (Miroslav): the normal page asks "Try out the new queue page" / "Keep current design" (Display Roles stays in
  // the popup). Only Keep current hides it; after Revert it asks again (v7.0.9). Under the Queue row since v7.4.8 (fancyAsk).
  const setSync = (o) => { Object.assign(settings, o); try { chrome.storage.sync.set(o); } catch { /* reloaded */ } decorateQueue(); };
  // Inside the card (v5.1.5, Miroslav picked from mockups): the card's lower half tinted in the role's colour, its name
  // over a bar along the bottom, and its round emblem on the avatar.
  const ROLE_ICON = {
    sniper: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="8" cy="8" r="5"/><path d="M8 1v4M8 11v4M1 8h4M11 8h4"/><circle cx="8" cy="8" r=".8" fill="currentColor"/></svg>',
    entry: '<svg viewBox="0 0 16 16" fill="currentColor"><path d="M9.5 1 3 9h4l-1 6 6.5-8h-4z"/></svg>',
    support: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M8 1.5 2.5 3.5v4c0 3.3 2.3 5.8 5.5 7 3.2-1.2 5.5-3.7 5.5-7v-4z"/><path d="M8 5v5M5.5 7.5h5"/></svg>',
    rifler: '<svg viewBox="0 0 16 16" fill="currentColor"><path d="M3 6.5c0-2 .7-3.5 1.5-4.5.8 1 1.5 2.5 1.5 4.5V14H3zM6.5 6.5c0-2 .7-3.5 1.5-4.5.8 1 1.5 2.5 1.5 4.5V14h-3zM10 6.5c0-2 .7-3.5 1.5-4.5.8 1 1.5 2.5 1.5 4.5V14h-3z"/></svg>',
    unknown: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M5.6 5.6a2.5 2.5 0 1 1 3.4 2.3c-.6.3-1 .8-1 1.5v.6"/><circle cx="8" cy="13" r="1.05" fill="currentColor" stroke="none"/></svg>',
  };
  // ---------- Role tile in match room rows (v5.2.5) ----------
  // Miroslav's pick from mockups (style 2, cut down): a tile in front of the row's stat tiles,
  // shaped like Karasu's own (label over value, so it is the same height): "Role" over the main
  // role's round emblem. Hovering the tile slides out the role's name. It comes with the match's API answer. The tile copies a Karasu stat cell (its classes and scoped attribute) so the
  // label looks like theirs; it is appended and placed first with order, so Vue's own cells keep
  // their places.
  // v5.2.6: with compact stats off (Karasu's full 4-column grid, label and value side by side),
  // the tile is a plain cell like theirs, "Role" + emblem on one line, in the free slot after ADR
  // at the end of the second line; the names pop up above it on hover instead of widening the
  // column. The compact look (tinted tile first in the row, names sliding out) is scoped to
  // html:has(#kee-compact), the compact stats style.
  const ROW_ROLE_CSS = `
    .match-overview__team .match-overview__history > div[${RBOX}="role"] { display: flex !important; order: 99 !important; flex-direction: row !important;
      align-items: center !important; position: relative; cursor: default; border-right: 0 !important; }
    [${RBOX}="role"] .kee-rc { display: flex; flex-direction: row; align-items: center; gap: 6px; }
    [${RBOX}="role"] dt { margin: 0 !important; }
    [${RBOX}="role"] .kee-ems { position: relative; width: 15px; height: 15px; flex: none; }
    [${RBOX}="role"] .kee-em { position: absolute; inset: 0; border-radius: 50%; display: grid; place-items: center; color: var(--kc); background: #0b0c10;
      border: 1.5px solid var(--kc); box-shadow: 0 0 8px color-mix(in srgb, var(--kc) 50%, transparent); box-sizing: border-box; }
    [${RBOX}="role"] .kee-em svg { width: 9px; height: 9px; }
    [${RBOX}="role"] .kee-em2 { position: absolute; right: -5px; bottom: -2px; width: 9px; height: 9px; border-radius: 50%; display: grid; place-items: center;
      color: var(--kc2); background: #0b0c10; border: 1px solid var(--kc2); opacity: .9; box-sizing: border-box; }
    [${RBOX}="role"] .kee-em2 svg { width: 5px; height: 5px; }
    [${RBOX}="role"] .kee-more { position: absolute; z-index: 30; right: 0; bottom: calc(100% + 6px); display: flex; flex-direction: column; align-items: flex-start; gap: 2px;
      padding: 5px 9px; border-radius: 6px; background: #0b0c10; border: 1px solid color-mix(in srgb, var(--kc) 45%, transparent);
      box-shadow: 0 6px 18px rgba(0,0,0,.5); white-space: nowrap; opacity: 0; pointer-events: none; transform: translateY(3px); transition: opacity .15s, transform .15s; }
    [${RBOX}="role"]:hover .kee-more { opacity: 1; transform: none; }
    [${RBOX}="role"] .kee-rn { font-weight: 800; letter-spacing: .08em; text-transform: uppercase; font-size: 11px; line-height: 1.1; color: var(--kc); }
    [${RBOX}="role"] .kee-r2 { font-size: 8.5px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; line-height: 1.1; color: var(--kc2); }
    html:has(#kee-compact) .match-overview__team .match-overview__history:has(> [${RBOX}="role"]) { grid-template-columns: repeat(5, max-content) !important; }
    html:has(#kee-compact) .match-overview__team .match-overview__history > div[${RBOX}="role"] { order: -1 !important; justify-content: flex-start !important; gap: 0 !important;
      padding: 3px 7px 3px 9px !important; border: 0 !important; border-radius: 6px !important;
      background: linear-gradient(90deg, color-mix(in srgb, var(--kc) 14%, transparent), transparent 90%) !important; transition: background .2s; }
    html:has(#kee-compact) .match-overview__team .match-overview__history > div[${RBOX}="role"]:hover {
      background: linear-gradient(90deg, color-mix(in srgb, var(--kc) 22%, transparent), color-mix(in srgb, var(--kc2) 10%, transparent)) !important; }
    html:has(#kee-compact) [${RBOX}="role"]::before { content: ""; position: absolute; left: 0; top: 3px; bottom: 3px; width: 2px; border-radius: 2px; background: var(--kc); box-shadow: 0 0 6px var(--kc); }
    html:has(#kee-compact) [${RBOX}="role"] .kee-rc { flex-direction: column; gap: 1px; }
    html:has(#kee-compact) [${RBOX}="role"] .kee-ems { width: 17px; height: 17px; }
    html:has(#kee-compact) [${RBOX}="role"] .kee-em svg { width: 10px; height: 10px; }
    html:has(#kee-compact) [${RBOX}="role"] .kee-em2 { width: 10px; height: 10px; }
    html:has(#kee-compact) [${RBOX}="role"] .kee-em2 svg { width: 6px; height: 6px; }
    html:has(#kee-compact) [${RBOX}="role"] .kee-more { position: static; padding: 0; border: 0; border-radius: 0; background: none; box-shadow: none; transform: none;
      max-width: 0; overflow: hidden; transition: max-width .25s ease, opacity .2s, margin .25s; }
    html:has(#kee-compact) [${RBOX}="role"]:hover .kee-more { max-width: 120px; margin-left: 9px; }
  `;
  function rowRoleTile(cell, role, name) {
    const t = cell.cloneNode(false);
    t.removeAttribute("title");
    t.removeAttribute("data-karasu-title");
    t.removeAttribute("aria-label");
    t.setAttribute(RBOX, "role");
    t.style.setProperty("--kc", ROLE_LOOK[role][1]);
    t.style.setProperty("--kc2", ROLE_LOOK[role][1]);
    const dt = (cell.querySelector("dt") || document.createElement("dt")).cloneNode(false);
    dt.textContent = "Role";
    const col = h("span", "kee-rc"), ems = h("span", "kee-ems"), em = h("span", "kee-em");
    em.innerHTML = ROLE_ICON[role];
    ems.append(em);
    col.append(dt, ems);
    t.append(col);
    if (role !== "unknown") { const more = h("span", "kee-more"); more.append(h("span", "kee-rn", ROLE_LOOK[role][0])); t.append(more); } // no sliding name for the "?" (v5.7.0)
    t.title = roleTip(name, role); // v6.2.1: every role tile explains itself on hover
    t.setAttribute("aria-label", role === "unknown" ? "Role unknown" : `Role: ${ROLE_LOOK[role][0]}`);
    return t;
  }
  function decorateRowRoles(rows) {
    if (!rolesOn()) { document.querySelectorAll(`[${RBOX}="role"]`).forEach((x) => x.remove()); return; }
    let any = false;
    for (const li of new Set(rows)) {
      const hist = li.querySelector(".match-overview__history");
      const old = hist?.querySelector(`:scope > [${RBOX}="role"]`) || li.querySelector(`[${RBOX}="role"]`);
      const name = li.querySelector(".match-overview__player-name")?.textContent.trim();
      const p = hist && name ? lineupInfo(name)?.p : null;
      const cell = hist && [...hist.children].find((c) => c.tagName === "DIV" && !c.hasAttribute(RBOX) && !c.classList.contains("match-overview__rating") && c.querySelector("dt"));
      if (!p || !cell) { old?.remove(); continue; }
      any = true;
      const key = roleOf(p.role);
      if (old && old.parentElement === hist && old.dataset.key === key) continue;
      old?.remove();
      const t = rowRoleTile(cell, key, name);
      t.dataset.key = key;
      hist.append(t);
    }
    if (any) ensureCss("kee-row-roles", ROW_ROLE_CSS);
  }
  const ROLE_PARTS = ["rtint", "rbar", "remb"];
  function clearRoles(w) {
    w.querySelectorAll(ROLE_PARTS.map((k) => `[${QBOX}="${k}"]`).join(",")).forEach((x) => x.remove());
    w.removeAttribute("data-kee-qrole");
  }
  const partyRole = (steam) => {
    const d = !rolesOn() || !steam ? null : partyAns.get(String(steam)) || (meAns?.steam === String(steam) ? meAns.d : null);
    return d ? roleOf(d.role) : null;
  };
  function decorateRoles(players) {
    for (const p of players) {
      const role = partyRole(p.steam);
      const surf = p.card?.querySelector(".party-card-surface") || p.card;
      if (!role || !surf) { clearRoles(p.w); continue; }
      const none = role === "unknown";
      const bar = surf.querySelector(`:scope > [${QBOX}="rbar"]`);
      // Karasu may redraw the card's insides: everything is checked, not only the bar.
      const av = p.card.querySelector('[class*="top-1/2"] > .relative') || p.card.querySelector('[class*="top-1/2"] > *');
      const embOk = !av || av.querySelector(`:scope > [${QBOX}="remb"]`);
      if (bar?.dataset.key === role && embOk && (none || surf.querySelector(`:scope > [${QBOX}="rtint"]`))) continue;
      clearRoles(p.w);
      p.w.setAttribute("data-kee-qrole", "");
      const tip = roleTip(p.name, role), c = ROLE_LOOK[role][1];
      if (av) {
        const e = document.createElement("span");
        e.setAttribute(QBOX, "remb");
        e.className = "r1";
        e.style.setProperty("--rc", c);
        e.innerHTML = ROLE_ICON[role];
        e.title = tip;
        av.append(e);
      }
      if (!none) {
        const tint = document.createElement("div");
        tint.setAttribute(QBOX, "rtint");
        tint.style.setProperty("--rc", c);
        // After Karasu's background layers (custom profile banner, then its dark shade) and before the
        // avatar block, so the tint shows over a custom banner too (v5.2.0: prepending put it under the banner).
        const avBox = surf.querySelector(':scope > [class*="top-1/2"]');
        if (avBox) avBox.before(tint); else surf.append(tint);
      }
      const b = document.createElement("div");
      b.setAttribute(QBOX, "rbar");
      b.dataset.key = role;
      b.title = tip;
      const lb = h("div", "lb" + (none ? " none" : "")), line = h("div", "bar"), x = h("i"), t = h("span", "r1", none ? "No role yet" : ROLE_LOOK[role][0]);
      if (!none) t.style.color = c;
      x.style.flex = "1";
      x.style.setProperty("--rc", none ? "#3f3f46" : c);
      lb.append(t);
      line.append(x);
      b.append(lb, line);
      surf.append(b);
    }
  }

  // ---------- Fancy Queue Page (v7.0.7, Miroslav's "Flags" design; on by default since v7.4.4) ----------
  // Karasu's own party cards restyled as hanging flags, so inviting, kicking and profiles keep working: the
  // cloth in the Elo level's colour fading to near-black at the Elo, the form tier on the top edge only, a big
  // round avatar with the XP ring, then role, name, Elo, XP rank, a gold tail with the win-streak bonus, and
  // the synergy % in the notch. Karasu's stat bar is hidden; its players / matches live / elapsed numbers sit
  // next to the Queue button. Sizes are in --kee-u (a flag is 224 of them wide), set from the room there is.
  // Too narrow (phones): the normal page. Switch: featFancyQueue (popup), or the buttons on the page.
  const FQ = "data-kee-fancy";
  // On both designs (v7.4.8, Miroslav): our Queue row instead of Karasu's stat bar (Elo, players, elapsed, form).
  const QBAR = "data-kee-qbar";
  const FLAG = { w: 224, h: 556, own: 584, notch: 40, gap: 20 };
  const fancyHtml = () => document.documentElement;
  const isFancy = () => fancyHtml().hasAttribute(FQ);
  let fancyRO = null, fancyAt = 0, fancyStrip = null;
  function fancyLayout(slots) {
    const party = document.querySelector(".queue-party"), html = fancyHtml();
    const n = slots.length;
    const pcs = party && getComputedStyle(party);
    const room = party ? party.clientWidth - parseFloat(pcs.paddingLeft) - parseFloat(pcs.paddingRight) : 0;
    const row = n > 0 && room >= 640 && !!document.querySelector(".queue-actions"), on = row && settings.featFancyQueue === true;
    if (!row) { html.removeAttribute(QBAR); playTime(""); } // too narrow: Karasu's own row and stat bar (fancyInfo cleans up)
    if (!on) {
      html.removeAttribute(FQ);
      document.querySelectorAll(`[${QBOX}="fan"]`).forEach((x) => x.remove());
      document.querySelectorAll("[data-kee-fslot]").forEach((w) => { w.removeAttribute("data-kee-fslot"); w.removeAttribute("data-kee-fban"); w.removeAttribute("data-kee-ftorn"); ["--kee-az", "--kee-nf", "--kee-fc", "--kee-to", "--kee-ti"].forEach((k) => w.style.removeProperty(k)); });
    }
    // Watched on both designs, also when it was too narrow: opening or closing a sidebar changes the room.
    if (party && fancyAt !== party) {
      fancyRO?.disconnect();
      fancyRO = new ResizeObserver(() => { if (alive()) requestAnimationFrame(() => alive() && decorateQueue()); });
      fancyRO.observe(party.parentElement); fancyAt = party; fancyStrip = null;
    } else if (!party && fancyRO) { fancyRO.disconnect(); fancyRO = null; fancyAt = 0; fancyStrip = null; }
    if (!row) return false;
    const set = (k, v) => { if (html.style.getPropertyValue(k) !== v) html.style.setProperty(k, v); };
    // The Queue row and the Level Bar: a little wider than the flags or cards.
    const setRow = (w) => { set("--kee-fw", `${Math.round(Math.max(w, Math.min(room, Math.max(860, w * 1.08))))}px`); html.setAttribute(QBAR, ""); };
    if (!on) {
      const rs = slots.map((w) => w.getBoundingClientRect()).filter((r) => r.width);
      setRow(rs.length ? Math.min(room, Math.max(...rs.map((r) => r.right)) - Math.min(...rs.map((r) => r.left))) : 0);
      return false;
    }
    // The width for all the flags, and the height so that the Queue button stays on screen.
    // The outermost scroll box is the visible page; the inner ones on /play are as tall as their content.
    let sc = null;
    for (let e = party.parentElement; e && e !== document.body; e = e.parentElement) if (/(auto|scroll)/.test(getComputedStyle(e).overflowY)) sc = e;
    const tall = Math.min(innerHeight, sc?.clientHeight || innerHeight - 70);
    // Last match strip and Tilt warning, each with the room round it.
    const strips = [["result", 24], ["tilt", 32]].map(([k, gap]) => { const e = document.querySelector(`[${QBOX}="${k}"]`); return e ? e.offsetHeight + gap : 0; });
    const last = strips[0] + strips[1], least = strips.every(Boolean) ? 0.42 : 0.5;
    const ladder = feat("featLadder") ? document.querySelector(`[${QBOX}="ladder"]`)?.offsetHeight || 66 : -15;
    const byW = room / (n * FLAG.w + (n - 1) * FLAG.gap),
      // The captain's crown (18) and the Kick buttons (34). With a strip on the page their room is always counted, so the
      // flags don't change size whenever someone joins or leaves (v7.8.6).
      extra = (document.querySelector("[data-kee-parties]")?.offsetHeight || 0) + (last || party.querySelector(".party-captain-crown") ? 18 : 0) + (last || party.querySelector(".party-kick") ? 34 : 0),
      // The sponsor strip sits under the Queue button (sponsorLow): it must stay on screen too (v7.0.8).
      strip = document.querySelector(`[${SPONSOR_LOW}] > .partner-strip`), low = strip ? strip.offsetHeight + 12 : 0,
      // With a strip the flags shrink only as far as the Queue button needs to stay on screen (v7.4.4, the warning and the
      // room above the queue, Karasu's top row, v7.8.6).
      above = last && sc ? Math.max(0, Math.round(party.parentElement.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop)) : 0,
      byQ = last ? Math.max(least, (tall - above - extra - last - 114 - ladder) / (FLAG.own + 50)) : 1,
      byH = (tall - extra - low - (feat("featLadder") ? 242 : 168)) / (FLAG.own + 50);
    if (strip && fancyStrip !== strip) { if (fancyStrip) fancyRO.unobserve(fancyStrip); fancyRO.observe(strip); fancyStrip = strip; } // its picture loads late
    // Never more than about half the window (v7.0.8, Miroslav: "the flags are huge").
    const u = Math.max(least, Math.min(0.8, byW, tall * 0.48 / FLAG.own, Math.max(0.56, byH), byQ));
    const flags = u * (n * FLAG.w + (n - 1) * FLAG.gap);
    set("--kee-u", `${u.toFixed(3)}px`);
    setRow(flags);
    // "still": the crown's and Kick's room is kept free as well while a strip shows, so nothing moves when the party changes (v7.8.6).
    const look = last ? "still" : "";
    if (html.getAttribute(FQ) !== look) html.setAttribute(FQ, look);
    return true;
  }
  const FU = (n) => `calc(var(--kee-u) * ${n})`;
  const QH = `html[${QBAR}]`, FH = `html[${FQ}]`, FS = `${FH} [data-kee-fslot]`;
  const FSHAPE = `polygon(0 0, 100% 0, 100% 100%, 50% calc(100% - ${FU(FLAG.notch)}), 0 100%)`;
  const FTIER = [':not([data-kee-ult]):not([data-kee-fslot="free"])', ...["warm", "hot", "ultra"].map((t) => `:not([data-kee-qform="${t}"])`)].join("");
  const FDASH = `url("data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 224 556" preserveAspectRatio="none"><path d="M1.500 1.500H222.500V553.500L112 514L1.500 553.500Z" fill="#0b0e14" fill-opacity=".55" stroke="#fff" stroke-opacity=".28" stroke-width="2" stroke-dasharray="9 8"/></svg>')}")`;
  const FANCY_CSS = `
    ${QH} dl.queue-stats { display: none !important; }
    ${FH} .party-slots { grid-template-columns: repeat(var(--party-slot-count, 5), ${FU(FLAG.w)}) !important; gap: ${FU(FLAG.gap)} !important; align-items: start !important;
      min-width: 0 !important; padding: 16px 0 ${FU(47)} !important; }
    ${FH} .party-slots:has(.party-captain-crown), html[${FQ}="still"] .party-slots { padding-top: 34px !important; }
    ${FH} .party-slots:has(.party-kick), html[${FQ}="still"] .party-slots { padding-bottom: calc(${FU(52)} + 34px) !important; }
    ${FH} .party-strip { overflow: visible !important; }
    ${FS} { aspect-ratio: auto !important; height: ${FU(FLAG.h)}; transform: none !important; }
    ${FS}[data-kee-fslot="own"] { height: ${FU(FLAG.own)}; }
    ${FS} > .party-card { clip-path: ${FSHAPE} !important; }
    ${FS}${FTIER} > .party-card { background: var(--kee-fc, #52525b) !important; }
    ${FS} > .party-card > .party-card-surface { --b: max(3px, ${FU(4)}); inset: 0 !important;
      clip-path: polygon(var(--b) var(--b), calc(100% - var(--b)) var(--b), calc(100% - var(--b)) calc(100% - var(--b) * 1.42), 50% calc(100% - ${FU(FLAG.notch)} - var(--b) * 1.07), var(--b) calc(100% - var(--b) * 1.42)) !important;
      background: linear-gradient(180deg, color-mix(in srgb, var(--kee-fc, #52525b) 36%, transparent), color-mix(in srgb, var(--kee-fc, #52525b) 26%, transparent) 30%,
        color-mix(in srgb, var(--kee-fc, #52525b) 14%, transparent) 45%, color-mix(in srgb, var(--kee-fc, #52525b) 3%, transparent) 58%,
        color-mix(in srgb, var(--kee-fc, #52525b) 2%, transparent) 74%, color-mix(in srgb, var(--kee-fc, #52525b) 12%, transparent)), #0b0e14 !important; }
    /* A loss-streak penalty: the end of the flag is torn (v7.7.0). */
    ${FS}[data-kee-ftorn] > .party-card { clip-path: var(--kee-to) !important; }
    ${FS}[data-kee-ftorn] > .party-card > .party-card-surface { clip-path: var(--kee-ti) !important; }
    /* Karasu's banner and its shade: plain cloth instead. */
    ${FS} .party-card-surface > span.absolute.inset-0, ${FS} [${QBOX}="rtint"], ${FS} [${QBOX}="rbar"], ${FS} [${QBOX}="remb"].r2 { display: none !important; }
    ${FS}[data-kee-ult] > .party-card::after { clip-path: ${FSHAPE} !important; }
    /* A Karasu+ player's own card picture is the cloth instead (v7.2.2, Miroslav); Karasu's shade over it is redrawn so the text stays readable. */
    ${FS}[data-kee-fban] .party-card-surface > span.absolute.inset-0 { display: block !important; }
    ${FS}[data-kee-fban] .party-card-surface > span.absolute.inset-0:not([style*="url("]) { background: linear-gradient(180deg, rgba(5,7,11,.3), rgba(5,7,11,.22) 26%, rgba(5,7,11,.7) 44%, rgba(5,7,11,.8) 60%, rgba(5,7,11,.84)) !important; }
    /* A free place: a dashed flag, the + in a dashed ring. */
    ${FS}[data-kee-fslot="free"] > .party-card { background: none !important; clip-path: none !important; }
    ${FS}[data-kee-fslot="free"] > .party-card > .party-card-surface { clip-path: ${FSHAPE} !important; background: ${FDASH} 0 0 / 100% 100% no-repeat !important; }
    ${FS}[data-kee-fslot="free"] button { justify-content: flex-start !important; padding-top: ${FU(124)}; }
    ${FS}[data-kee-fslot="free"] button > div { width: ${FU(84)}; height: ${FU(84)}; border: 1.5px dashed rgba(255,255,255,.4); border-radius: 50%; }
    ${FS}[data-kee-fslot="free"] button:hover > div { border-color: #16b4dc; }
    /* Only the form tiers glow, along the top. */
    ${FS} > [${QBOX}="glow"] > i { clip-path: ${FSHAPE} !important; }
    ${FS} > [${QBOX}="glow"] { -webkit-mask: linear-gradient(#000, transparent 130px); mask: linear-gradient(#000, transparent 130px); }
    ${FS}:not([data-kee-ult]) > [${QBOX}="glow"]:not(.warm):not(.hot):not(.ultra) { display: none; }
    ${FS} > [${QBOX}="card"] { top: ${FU(20)} !important; }
    /* Avatar: Karasu's own (with its Karasu+ border), scaled up to 124 units (164 at first, 146 in v7.2.2). */
    ${FS} .party-card-surface > .absolute[class*="top-1/2"] { top: ${FU(106)} !important; transform: none !important; translate: none !important; }
    ${FS} .party-card-surface > .absolute[class*="top-1/2"] > .relative { scale: var(--kee-az, 2); transform-origin: 50% 0; }
    ${FS} .party-card-surface > .absolute[class*="top-1/2"] > .relative > .absolute.right-0.top-0 { scale: 1.3; transform-origin: 100% 0; }
    ${FS} [${QBOX}="remb"].r1 { width: calc(${FU(37)} / var(--kee-az, 2)); height: calc(${FU(37)} / var(--kee-az, 2)); right: 0; bottom: 0; border-width: 1px; }
    ${FS} [${QBOX}="remb"].r1 svg { width: 56%; height: 56%; }
    ${FS} .party-card-surface > .bottom-0.text-center { top: ${FU(286)} !important; bottom: auto !important; padding: 0 ${FU(9)} !important; }
    ${FS} .party-card-surface > .bottom-0.text-center > :first-child { font-size: calc(${FU(34)} * var(--kee-nf, 1)) !important; line-height: ${FU(42)} !important; font-family: Oxanium, "Segoe UI", system-ui, sans-serif; }
    ${FS}[data-kee-felo] .party-card-surface > .bottom-0.text-center > .font-mono { position: absolute !important; clip-path: inset(100%) !important; pointer-events: none; } /* clipped, so still "visible" for elosIn */
    ${FS} .party-pending-caption { position: absolute; left: 0; right: 0; top: ${FU(132)}; margin: 0 !important; }
    ${FS} .party-member-status { left: ${FU(12)} !important; top: ${FU(74)} !important; }
    ${FS} > .party-kick { top: calc(100% + ${FU(50)}) !important; }
    ${FS}[data-kee-fslot="own"] > .party-kick { top: calc(100% + ${FU(22)}) !important; }
    ${FH} [${QBOX}="fan"] { position: absolute; inset: 0; z-index: 22; pointer-events: none; }
    ${FH} [${QBOX}="ladder"] { margin: -10px auto 0 !important; }
    /* Controls: mode and maps on the left, Queue in the middle, the numbers on the right. */
    ${QH} .queue-actions { max-width: var(--kee-fw); grid-template-columns: minmax(0, 1fr) minmax(0, 34%) minmax(0, 1fr) !important; align-items: start !important; padding-top: 14px !important; gap: 0 !important; }
    ${QH} .queue-actions > * { grid-row: 1; min-width: 0; }
    ${QH} .queue-actions > .queue-mode-bar { grid-column: 1; justify-self: start !important; margin: 16px 0 0 !important; }
    ${QH} .queue-actions > .queue-map-modes { grid-column: 1; justify-self: start !important; margin: 16px 0 0 calc(var(--kee-fw) * .155 + 8px) !important; }
    ${QH} .queue-actions .queue-control-select { width: calc(var(--kee-fw) * .155); padding-inline: 10px 26px; }
    ${QH} .queue-actions .queue-control-select > svg { right: 10px; }
    ${QH} .queue-actions > .queue-play-action { grid-column: 2; padding: 0 !important; }
    ${QH} .queue-play-button { clip-path: none !important; min-height: 64px; padding: 8px 12px !important; border-radius: 0; font: 700 25px/1.15 Quantico, Oxanium, sans-serif !important; }
    /* Searching: Karasu's own label small on top, the time big under it, inside the button (v7.1.1). */
    ${QH} .queue-play-button[data-kee-time] { position: relative !important; height: 64px !important; padding: 9px 12px 35px !important; font-size: 13px !important; line-height: 1.2 !important; letter-spacing: .08em; }
    ${QH} .queue-play-button[data-kee-time] * { font-size: inherit !important; }
    ${QH} .queue-play-button[data-kee-time] svg { width: 13px !important; height: 13px !important; }
    ${QH} .queue-play-button[data-kee-time]::after { content: attr(data-kee-time) !important; position: absolute !important; inset: auto 0 8px 0 !important; width: auto !important; height: auto !important; display: block !important; opacity: 1 !important;
      background: none !important; transform: none !important; animation: none !important; text-align: center; font: 700 27px/1 Quantico, Oxanium, sans-serif; letter-spacing: .02em; font-variant-numeric: tabular-nums; pointer-events: none; }
    ${QH} [${QBOX}="finfo"] { grid-column: 3; justify-self: end; width: calc(100% - 20px); }
    /* Revert / Keep current: a row of their own under all of it, half each. Karasu Match Alerts (the bell link that
       offers Karasu's own alert extension) is not shown here (v7.4.6, Miroslav; normal page too since v7.4.8). */
    ${QH} .queue-actions > [${QBOX}="fback"] { grid-row: 2; grid-column: 1 / -1; }
    ${QH} .queue-play-action > button:has(.lucide-bell-ring) { display: none !important; }`;
  // Inside the flag, over Karasu's card: role, Elo, XP rank and the gold tail.
  const FAN_CSS = `
    :host { display: block; font-family: Oxanium, "Segoe UI", Inter, system-ui, sans-serif; }
    .r { position: absolute; left: 0; right: 0; text-align: center; white-space: nowrap; }
    .q { font-family: Quantico, Oxanium, sans-serif; font-weight: 700; font-variant-numeric: tabular-nums; }
    .role { top: ${FU(257)}; font-size: ${FU(20)}; line-height: ${FU(26)}; font-weight: 700; color: color-mix(in srgb, var(--rc) 72%, #fff); text-shadow: 0 1px 3px rgba(0,0,0,.75); }
    .role span { pointer-events: auto; }
    .elo { top: ${FU(335)}; height: ${FU(42)}; display: flex; align-items: center; justify-content: center; gap: ${FU(9)}; font-size: ${FU(29)}; line-height: 1; color: color-mix(in srgb, var(--lc) 82%, #fff); }
    .hx { --lc: inherit; width: ${FU(29)}; height: ${FU(32)}; flex: none; } .hx svg { display: block; width: 100%; height: 100%; }
    .hx path { fill: color-mix(in srgb, var(--lc) 18%, #0b0e14); stroke: var(--lc); stroke-width: 3; }
    .xp { top: ${FU(383)}; display: flex; align-items: baseline; justify-content: center; gap: ${FU(7)}; font-size: max(9.5px, ${FU(14)}); font-weight: 700; color: #c3cad4; }
    .xp b { font-size: ${FU(18)}; color: color-mix(in srgb, var(--xc) 82%, #fff); }
    .xp b.max { background: linear-gradient(90deg, #22d3ee, #a78bfa, #e879f9, #fb7185, #e4ae39); -webkit-background-clip: text; background-clip: text; color: transparent; }
    .tail { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
    /* The streak hem moves only now and then (v7.7.0, Miroslav: not distracting): a shine over the gold one, the torn end flares up. */
    .tail .shine { transform: translateX(-160px); animation: shine 14s linear 2s infinite; }
    .tail .burn { opacity: .15; animation: burn 14s ease-in-out 2s infinite; }
    @keyframes shine { 0% { transform: translateX(-160px); } 9%, 100% { transform: translateX(300px); } }
    @keyframes burn { 0%, 16%, 100% { opacity: .15; } 8% { opacity: .5; } }
    @media (prefers-reduced-motion: reduce) { .tail .shine, .tail .burn { animation: none; } }
    .next { bottom: ${FU(84)}; font-size: max(8.5px, ${FU(14.5)}); line-height: ${FU(18)}; font-weight: 700; letter-spacing: .07em; color: #f3dc9f; }
    .next.cut { color: #fecaca; }
    .bon { bottom: ${FU(52)}; display: flex; align-items: center; justify-content: center; gap: ${FU(5)}; font-size: ${FU(29)}; line-height: 1; color: #fcd34d; }
    .bon.cut { color: #fff1f1; }
    /* 1px black outline on the red hem's light text (v7.7.2, Miroslav; no icons since v7.8.0); the stroke is painted under the letters. */
    .next.cut, .bon.cut { -webkit-text-stroke: 2px #000; paint-order: stroke fill; }
    .bon span { pointer-events: auto; display: inline-flex; align-items: center; gap: inherit; }
    .bon i { font-style: normal; font-size: max(9.5px, ${FU(18)}); align-self: flex-end; line-height: 1.25; }`;
  // The streak hem at the end of a flag of height H (v7.7.0, Miroslav's pick from mockups, was a plain gold or striped
  // red tail): a stitched black and gold band for the win-streak bonus, a red one with a torn end for the
  // loss-streak penalty. The tear is deeper the longer the streak; it stays shallow in the middle, under the number.
  const TEAR = [[224, 8], [215, 0], [208, 30], [199, 8], [196, 14], [190, 34], [177, 12], [163, 2], [155, 22], [147, 5], [134, 0], [127, 11], [118, 3], [106, 0], [98, 12], [89, 4], [76, 0], [68, 24], [60, 7], [49, 2], [36, 34], [30, 16], [24, 6], [16, 32], [8, 0], [0, 12]];
  const HEM = 88;
  function tearPoints(H, cold) {
    const k = 0.55 + 0.15 * Math.min(3, cold - 2);
    return TEAR.map(([x, d]) => [x, H - FLAG.notch * (1 - Math.abs(x - 112) / 112) - d * k]);
  }
  // The flag's clip path with the torn end; o: inset of the level-colour border.
  const tearClip = (H, pts, o) => `polygon(${[[o, o], [224 - o, o], ...pts.map(([x, y]) => [Math.max(o, Math.min(224 - o, x)), y])]
    .map(([x, y]) => `${(x / 2.24).toFixed(2)}% ${((y / H) * 100).toFixed(2)}%`).join(", ")})`;
  function hemSvg(H, pts) {
    const A = H - FLAG.notch, cut = !!pts, c = cut ? "#ef4444" : "#fbbf24";
    // Gold (v7.7.6, Miroslav): dark behind the text, brighter towards the left and right, a gold outline all round.
    const cloth = (cut ? [[0, "#7f1d1d"], [0.5, "#a32020"], [1, "#7f1d1d"]] : [[0, "#594011"], [0.27, "#2d220a"], [0.73, "#2d220a"], [1, "#594011"]])
      .map(([o, f]) => `<stop offset="${o}" stop-color="${f}"/>`).join("");
    const band = (o, k) => `M-.5 ${H - o}L112 ${A - o}L224.5 ${H - o}V${H - o - k}L112 ${A - o - k}L-.5 ${H - o - k}Z`; // half a unit over the edge: no hairline of the border
    const line = cut ? `M${pts.map(([x, y]) => `${Math.max(2, Math.min(222, x))} ${y.toFixed(1)}`).join("L")}` : "";
    const shape = cut ? `M-.5 0H224.5L${pts.map(([x, y]) => `${x === 224 ? 224.5 : x || -0.5} ${y.toFixed(1)}`).join("L")}Z` : `M-.5 0H224.5V${H}L112 ${A}L-.5 ${H}Z`;
    const stitch = `M8 ${H - HEM + 7}L112 ${A - HEM + 10}L216 ${H - HEM + 7}${cut ? "" : `M10 ${H - 13}L112 ${A - 10}L214 ${H - 13}`}`;
    return `<svg class="tail" viewBox="0 0 224 ${H}" preserveAspectRatio="none" aria-hidden="true"><defs>
      <clipPath id="c"><path d="${shape}"/></clipPath><clipPath id="m"><path d="${band(0, HEM)}"/></clipPath>
      <linearGradient id="g" x1="0" x2="1">${cloth}</linearGradient>
      <linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c}" stop-opacity="0"/><stop offset="1" stop-color="${c}"/></linearGradient>
      <linearGradient id="w" x1="0" x2="1"><stop offset="0" stop-color="#ffe49a" stop-opacity="0"/><stop offset=".5" stop-color="#ffe49a" stop-opacity=".5"/><stop offset="1" stop-color="#ffe49a" stop-opacity="0"/></linearGradient>
      <filter id="b" x="-20%" y="-80%" width="140%" height="260%"><feGaussianBlur stdDeviation="7"/></filter></defs>
      <g clip-path="url(#c)"><path d="${band(HEM - 12, 20)}" fill="${c}" filter="url(#b)" opacity=".5"/>
        <path d="M0 ${H - HEM - 90}H4.5V${H - HEM + 4}H0ZM219.5 ${H - HEM - 90}H224V${H - HEM + 4}H219.5Z" fill="url(#s)"/>
        <path d="${band(-2, HEM + 2)}" fill="url(#g)"/>${cut ? `<path d="${band(HEM - 3, 3)}" fill="#fca5a5"/>` : ""}
        <path d="${stitch}" fill="none" stroke="${cut ? "#3b0a0d" : "#d9a02a"}" stroke-width="2" stroke-dasharray="8 5" opacity=".8"/>
        ${cut ? `<path class="burn" d="${line}" fill="none" stroke="#ff6b4a" stroke-width="16" filter="url(#b)"/>` : ""}</g>
      ${cut ? `<path d="${line}" fill="none" stroke="#ef4444" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/>`
        : `<g clip-path="url(#m)"><path d="${band(0, HEM)}" fill="none" stroke="#fbbf24" stroke-width="9"/><g class="shine"><path d="M40 ${H - 140}H110L70 ${H}H0Z" fill="url(#w)"/></g></g>`}</svg>`;
  }
  // Each player's win-streak bonus going into their next game. Yours also counts below-average wins out and shows the loss-streak
  // penalty (session.js, a guess from your K/D); for teammates the API gives only how many games in a row they won.
  function fanStreak(steam, own) {
    if (noApi() || !steam) return { hot: 0, cold: 0 };
    if (own) return streakOf(null, false);
    const st = partyAns.get(String(steam))?.streak;
    return { hot: st?.result === "win" ? Number(st.matches) || 0 : 0, cold: 0 };
  }
  let fanCards = [];
  function decorateFan(players) {
    if (players) fanCards = players;
    if (!isFancy()) return;
    for (const p of fanCards) {
      const { w, card, name, own, steam, elo } = p;
      if (!w.isConnected) continue;
      const put = (k, v) => { if (w.style.getPropertyValue(k) !== v) w.style.setProperty(k, v); };
      const kind = own ? "own" : name ? "mate" : "free";
      if (w.getAttribute("data-kee-fslot") !== kind) w.setAttribute("data-kee-fslot", kind);
      let host = w.querySelector(`:scope > [${QBOX}="fan"]`);
      const known = Number.isFinite(elo);
      w.toggleAttribute("data-kee-felo", !!name && known);
      w.toggleAttribute("data-kee-fban", !!name && !!card.querySelector('.party-card-surface > span.absolute.inset-0[style*="url("]'));
      if (!name) { host?.remove(); w.removeAttribute("data-kee-ftorn"); ["--kee-az", "--kee-nf", "--kee-fc", "--kee-to", "--kee-ti"].forEach((k) => w.style.removeProperty(k)); continue; }
      const lv = known ? M.level(elo) : null;
      if (lv) put("--kee-fc", lv.color); else w.style.removeProperty("--kee-fc");
      const u = parseFloat(fancyHtml().style.getPropertyValue("--kee-u")) || 1;
      const av = card.querySelector(".party-avatar"), aw = av ? av.offsetWidth : 0;
      if (aw > 0) put("--kee-az", ((124 * u) / aw).toFixed(3));
      inkCtx.font = `700 34px Oxanium, "Segoe UI", system-ui, sans-serif`;
      put("--kee-nf", Math.max(0.5, Math.min(1, 200 / (inkCtx.measureText(name).width || 1))).toFixed(3));
      const role = partyRole(steam);
      const xp = steam && feat("featXp") ? xpCache.get(String(steam)) : null;
      const { hot, cold } = fanStreak(steam, own);
      const x = hot >= 2 ? String(+M.streakBonus(hot, 9).toFixed(2)) : "";
      const cx = cold >= 3 ? String(M.lossPenalty(cold)) : "";
      w.toggleAttribute("data-kee-ftorn", !!cx);
      const key = [kind, elo, role, xp, x, hot, cx, cold].join("|");
      if (host?.dataset.key === key) continue;
      host?.remove();
      host = document.createElement("div");
      host.setAttribute(QBOX, "fan");
      host.dataset.key = key;
      const root = host.attachShadow({ mode: "open" });
      const st = document.createElement("style");
      st.textContent = FAN_CSS;
      root.append(st);
      const row = (cls, ...kids) => { const d = h("div", `r ${cls}`); d.append(...kids); root.append(d); return d; };
      if (x || cx) {
        const H = own ? FLAG.own : FLAG.h, pts = cx ? tearPoints(H, cold) : null, t = h("div");
        t.innerHTML = hemSvg(H, pts);
        if (pts) { put("--kee-to", tearClip(H, pts, 0)); put("--kee-ti", tearClip(H, pts, 4.5)); }
        root.append(t.firstChild);
        const b = h("span", "q");
        // In plain words (v7.7.9, Miroslav): "+20% ELO" instead of "×1.2".
        const pc = Math.round(((cx || x) - 1) * 100), off = Math.abs(pc);
        b.append(`${pc < 0 ? "−" : "+"}${off}%`, h("i", "", "ELO"));
        b.title = cx ? `Loss streak: you lost the last ${cold >= 6 ? "6 or more" : cold} games, most likely below the team's average, so your next win gives about ${off}% less Elo` : `Win-streak bonus: ${own ? "you" : "they"} won the last ${hot} games. If those were above the team's average, ${own ? "your" : "their"} next win like that gives ${off}% more Elo`;
        row(cx ? "next cut" : "next", "NEXT WIN");
        row(cx ? "bon cut" : "bon", b);
      }
      if (role) {
        const s = h("span", "", role === "unknown" ? "No role yet" : ROLE_LOOK[role][0]);
        s.title = roleTip(name, role);
        row("role", s).style.setProperty("--rc", ROLE_LOOK[role][1]);
      }
      if (lv) {
        const hx = h("span", "hx");
        hx.append(hexSvg(lv, 20));
        row("elo q", hx, h("span", "", Math.round(elo).toLocaleString())).style.setProperty("--lc", lv.color);
      }
      if (xp != null) {
        const b = h("b", `q${xp >= XP_MAX ? " max" : ""}`, String(xp));
        row("xp", h("span", "", "XP RANK:"), b).style.setProperty("--xc", xp >= XP_MIN ? xpColour(xp) : "#8a8b96");
      }
      w.append(host);
    }
  }
  // Players in queue and matches live, read from Karasu's hidden stat bar; its Elapsed time goes inside the
  // Queue button while searching (an attribute shown by CSS, so Karasu's button is not touched).
  // Not once a match is found (v8.0.4): Karasu keeps counting Elapsed through the ready check, also when somebody
  // dodges it, and hides its own "In queue" time then. The button has its --found class for exactly that long.
  const playTime = (t) => document.querySelectorAll(".queue-play-button").forEach((b) => {
    if (!t || b.classList.contains("queue-play-button--found")) b.removeAttribute("data-kee-time"); else if (b.getAttribute("data-kee-time") !== t) b.setAttribute("data-kee-time", t);
  });
  const FINFO_CSS = `
    :host { display: block; font-family: Oxanium, "Segoe UI", Inter, system-ui, sans-serif; }
    .fi { display: flex; flex-direction: column; align-items: flex-end; gap: 12px; }
    .br { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; width: 100%; padding-top: 12px; }
    .fi .br button { min-width: 0; padding: 9px 8px; font-size: 12px; letter-spacing: .04em; text-align: center; }
    .br[hidden] { display: none; }
    .p { display: flex; align-items: stretch; width: 100%; height: 64px; box-sizing: border-box; border: 1px solid rgba(255,255,255,.12); border-radius: 8px; background: #0d1118; }
    .s { flex: 1 1 0; min-width: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; white-space: nowrap; }
    .s + .s { border-left: 1px solid rgba(255,255,255,.12); }
    .s[hidden] { display: none; }
    .s b { font: 700 25px/1 Quantico, Oxanium, sans-serif; color: #fff; font-variant-numeric: tabular-nums; }
    .s.many b { color: #4ade80; }
    .s.few b { color: #f87171; }
    .s span { display: flex; align-items: center; gap: 5px; font-size: 11.5px; line-height: 1.1; font-weight: 600; color: #b4bdc9; }
    .s i { width: 7px; height: 7px; border-radius: 50%; background: #ef4444; }`;
  // Side by side under the Queue row: Revert / Keep current on the fancy page (v7.4.6), Try out / Keep current on the
  // normal page (v7.4.8, above the cards before).
  function fancyAsk(act) {
    const fancy = isFancy(), kind = fancy ? "fancy" : "normal";
    let host = document.querySelector(`[${QBOX}="fback"]`);
    if (host && (host.parentElement !== act || host.dataset.kind !== kind)) { host.remove(); host = null; }
    if (!host) {
      host = shadowHost("div", "fback", "", () => {
        const box = h("div", "fi"), row = h("div", "br");
        const go = fancy ? h("button", "back", "Revert back to Karasu design") : h("button", "go", "Try out the new queue page");
        go.type = "button";
        if (!fancy) go.title = "Switch to the Fancy Queue Page. You can go back at any time.";
        go.addEventListener("click", () => setSync(fancy ? { featFancyQueue: false, fancyKeep: false } : { featFancyQueue: true, fancyKeep: false, fancyStay: false }));
        // Keep current (v7.2.4, Miroslav): hides both buttons; the popup's Fancy Queue Page switch still changes it.
        const stay = h("button", "stay", "Keep current design");
        stay.type = "button";
        stay.title = `Hide these buttons. The ${fancy ? "old" : "new"} design stays in the extension's Settings (Fancy Queue Page).`;
        stay.addEventListener("click", () => setSync(fancy ? { fancyStay: true } : { fancyKeep: true }));
        row.append(go, stay);
        box.append(row);
        return box;
      });
      const st = document.createElement("style");
      st.textContent = FINFO_CSS;
      host.shadowRoot.append(st);
      host.dataset.kind = kind;
      act.append(host);
    }
    const br = host.shadowRoot.querySelector(".br"), stay = (fancy ? settings.fancyStay : settings.fancyKeep) === true;
    if (br.hidden !== stay) br.hidden = stay;
  }
  function fancyInfo(bar) {
    const act = document.querySelector(".queue-actions");
    let host = document.querySelector(`[${QBOX}="finfo"]`);
    if (!fancyHtml().hasAttribute(QBAR) || !act) { host?.remove(); document.querySelector(`[${QBOX}="fback"]`)?.remove(); playTime(""); return; }
    if (host && host.parentElement !== act) { host.remove(); host = null; }
    if (!host) {
      host = shadowHost("div", "finfo", "", () => {
        const box = h("div", "fi"), p = h("div", "p");
        for (const [k, label] of [["q", "players in queue"], ["m", "matches live"]]) {
          const s = h("div", `s ${k}`), l = h("span");
          if (k === "m") l.append(h("i"));
          l.append(label);
          s.append(h("b"), l);
          p.append(s);
        }
        box.append(p);
        return box;
      });
      const st = document.createElement("style");
      st.textContent = FINFO_CSS;
      host.shadowRoot.append(st);
      act.append(host);
    }
    fancyAsk(act);
    // Karasu's columns: Your ELO, Players queued (matches live under it), Elapsed.
    const cols = [...bar.querySelectorAll(`:scope > .queue-stat:not([${QBOX}])`)];
    const col = (re, i) => cols.find((c) => re.test(c.querySelector(".queue-stat-label")?.textContent || "")) || cols[i];
    const pq = col(/players/i, 1), el = col(/elapsed/i, 2);
    const time = (el?.querySelector(".queue-stat-value")?.textContent || "").trim();
    const put = (k, v) => {
      const s = host.shadowRoot.querySelector(`.s.${k}`), b = s.querySelector("b");
      if (s.hidden !== !v) s.hidden = !v;
      if (v && b.textContent !== v) b.textContent = v;
    };
    put("q", (pq?.querySelector(".queue-stat-value")?.textContent || "").trim());
    put("m", (pq?.querySelector(".queue-stat-detail")?.textContent.match(/\d[\d.,]*/) || [""])[0]);
    // Players queuing against players in matches, 10 to a match (v7.5.0, Miroslav): over 17% green, under 10% red (v7.8.1; 20% and amber before).
    const num = (k) => { const s = host.shadowRoot.querySelector(`.s.${k}`); return s.hidden ? NaN : toInt(s.querySelector("b").textContent); };
    const q = num("q"), inPlay = num("m") * 10, many = q > inPlay * 0.17, few = q < inPlay * 0.1;
    const qs = host.shadowRoot.querySelector(".s.q"), qn = qs.querySelector("b"), tip = many || few ? `${many ? "Busy" : "Quiet"} queue: ${many ? "more than 17%" : "less than 10%"} as many players queuing as playing (10 per live match)` : "";
    qs.classList.toggle("many", many);
    qs.classList.toggle("few", few);
    if (qn.title !== tip) qn.title = tip;
    playTime(/\d/.test(time) ? time : "");
    const one = host.shadowRoot.querySelector(".s.m span").lastChild, word = host.shadowRoot.querySelector(".s.m b").textContent === "1" ? "match live" : "matches live";
    if (one.nodeValue !== word) one.nodeValue = word;
  }

  function decorateQueue() {
    const bar = document.querySelector("dl.queue-stats");
    const slots = [...document.querySelectorAll(".party-slots > div")];
    const off = !feat("featQueue") || !bar;
    if (off) {
      document.querySelectorAll(`[${QBOX}]`).forEach((x) => x.remove());
      document.querySelectorAll(`[${QSLOT}]`).forEach((w) => { w.removeAttribute(QSLOT); w.style.removeProperty("--kee-lc"); });
      document.querySelectorAll("[data-kee-ult]").forEach((w) => w.removeAttribute("data-kee-ult"));
      document.querySelectorAll(`[${QELO}]`).forEach((x) => { x.removeAttribute(QELO); x.style.removeProperty("color"); });
      document.querySelectorAll("[data-kee-qrole]").forEach((x) => x.removeAttribute("data-kee-qrole"));
      document.querySelectorAll(".party-avatar[data-kee-xpring]").forEach((x) => { x.removeAttribute("data-kee-xpring"); x.style.removeProperty("--kee-xc"); });
      document.querySelectorAll(".party-card [data-kee-xpname]").forEach((x) => xpName(x, 0, false));
      qxpCards = [];
      if (bar) { bar.style.removeProperty("grid-template-columns"); bar.style.removeProperty("max-width"); }
      fancyLayout([]);
      queueCss(false);
      return;
    }
    queueCss(true);
    // Before the layout, which leaves room for them. Always in this order under the bar: Last match, Tilt warning.
    decorateResult(bar);
    decorateTilt(bar);
    const fancy = fancyLayout(slots);
    const me = myName();
    const players = [];
    const steams = [], qxp = [];
    let unknown = false;
    for (const w of slots) {
      const card = w.querySelector(":scope > .party-card");
      const info = card?.querySelector(".bottom-0.text-center");
      const name = info?.firstElementChild?.textContent.trim() || "";
      const own = w.classList.contains("party-card-own") || (!!me && name === me);
      // Your own card can show a made-up Elo for a while (December, xmMirror): work from the real one.
      const fake = xmOf(own);
      const elo = fake ? fake.real : info ? elosIn(info)[0] : undefined;
      // Your own card: Karasu's signed-in user first, then the card itself, and only then the saved ID, which may be stale.
      let steam = cardSteam(card) || partySteam(name);
      if (own) {
        const signed = karasuMe();
        if (signed) steam = signed;
        else if (steam) learnMySteam(steam);
        else steam = settings.mySteam ? String(settings.mySteam) : null;
      } else if (name && !steam) unknown = true;
      if (steam && name) steams.push(steam);
      const f = name ? queueForm(elo, steam, name, own) : null;
      // While your card shows a made-up Elo (xmMirror), its form number moves by the same amount.
      // Display only: the tier, and everything else keep the real form.
      const fx = fake && f ? xmForm(f, fake) : f;
      // Ultimate by the Elo on the card (the made-up one while Santa has it).
      const cardElo = fake ? fake.shown : elo;
      w.toggleAttribute("data-kee-ult", Number.isFinite(cardElo) && !M.level(cardElo).next);
      players.push({ w, card, name, own, steam, elo: cardElo, real: elo, invited: !!card?.classList.contains("is-invited"), f, fx });
      qxp.push({ card, steam });
      // The card: glow behind it, border in the form level's colour, form label above the avatar.
      if (!f) {
        w.querySelectorAll(`:scope > [${QBOX}]:not([${QBOX}="fan"])`).forEach((x) => x.remove());
        if (w.hasAttribute(QSLOT)) { w.removeAttribute(QSLOT); w.style.removeProperty("--kee-lc"); }
        continue;
      }
      const tier = formTier(f.gap, f.elo, heatOfC(f.c, f.elo));
      w.setAttribute(QSLOT, tier || "lv");
      w.style.setProperty("--kee-lc", fancy && Number.isFinite(cardElo) ? M.level(cardElo).color : fx.lv.color);
      let glow = w.querySelector(`:scope > [${QBOX}="glow"]`);
      if (!glow) {
        glow = document.createElement("div");
        glow.setAttribute(QBOX, "glow");
        glow.append(document.createElement("i"));
        w.prepend(glow); // painted first, so only the part outside the card shows
      }
      glow.className = tier;
      // Tiny embers rising off the top edge for Strong form and Overperforming.
      let emb = w.querySelector(`:scope > [${QBOX}="embers"]`);
      if (!tier) emb?.remove();
      else {
        if (!emb) {
          emb = document.createElement("div");
          emb.setAttribute(QBOX, "embers");
          [[14, 2, 2.6, 0, 4], [27, 1.5, 3.1, 1.4, -5], [41, 2.5, 2.8, 0.7, 3], [56, 1.5, 3.3, 2.0, -4],
            [68, 2, 2.7, 0.3, 5], [81, 1.5, 3.0, 1.7, -3], [91, 2, 2.9, 1.0, 4]]
            .forEach(([left, size, d, dl, sx]) => {
              const f = document.createElement("i");
              f.style.left = `${left}%`;
              Object.entries({ "--s": `${size}px`, "--d": `${d}s`, "--dl": `${dl}s`, "--sx": `${sx}px` }).forEach(([k, v]) => f.style.setProperty(k, v));
              emb.append(f);
            });
          w.append(emb);
        }
        emb.className = tier;
      }
      // Lightning round Unstoppable cards.
      let bolts = w.querySelector(`:scope > [${QBOX}="bolts"]`);
      if (tier !== "ultra") bolts?.remove();
      else if (!bolts) {
        bolts = document.createElement("div");
        bolts.setAttribute(QBOX, "bolts");
        w.append(boltsInto(bolts));
      }
      // Brighter the further form is above real Elo: 0.25 at or below it, up to 0.6 at +450.
      if (!tier) glow.style.setProperty("--kee-go", (0.25 + 0.35 * Math.min(1, Math.max(0, f.gap) / HOT_FORM)).toFixed(2));
      else glow.style.removeProperty("--kee-go");
      const key = `${fx.fe}|${f.gap}|${f.c.r}`;
      const old = w.querySelector(`:scope > [${QBOX}="card"]`);
      if (!old || old.dataset.key !== key) {
        old?.remove();
        const host = shadowHost("div", "card", key, () => formValue(fx, "f"));
        host.title = formWhy(f) + (tier ? ` · ${TIER_NAME[tier]}` : "");
        w.append(host);
      }
    }
    if (unknown && !noApi()) askParty();
    if (steams.length && lbCache) loadForms(steams);
    decorateQueueXp(qxp);
    decorateRoles(players);
    decorateFan(players);
    fancyInfo(bar);

    // The stat bar: "Your form". (A "Party form" column was tried in v2.6.4–2.7.0 and removed in
    // v2.7.1: Miroslav found it too much text for too little information.)
    const mine = players.find((p) => p.own && p.f)?.fx || null;
    const stats = [];
    if (mine) {
      const d = mine.gap;
      stats.push({ kind: "me", label: "Your form", f: mine, title: formWhy(mine),
        sub: [`${d > 0 ? "+" : d < 0 ? "−" : "±"}${Math.abs(d).toLocaleString()} vs Elo`, mine.c.r != null ? { hltv: mine.c.r } : null], tone: d > 0 ? "#4ade80" : d < 0 ? "#f87171" : "" });
    }
    const ours = [...bar.querySelectorAll(`:scope > [${QBOX}]`)];
    const tag = [...bar.querySelector(".queue-stat:not([" + QBOX + "])")?.attributes || []].find((a) => a.name.startsWith("data-v-"))?.name;
    const want = stats.map((s) => `${s.kind}|${s.f.fe}|${s.f.elo}|${s.sub.map((t) => t?.hltv?.toFixed(2) ?? t).join("|")}`);
    if (ours.length !== stats.length || ours.some((x, i) => x.dataset.key !== want[i])) {
      ours.forEach((x) => x.remove());
      stats.forEach((s, i) => {
        const col = document.createElement("div");
        col.className = "queue-stat";
        col.setAttribute(QBOX, s.kind);
        col.dataset.key = want[i];
        const dt = h("dt", "queue-stat-label", s.label);
        const dv = h("dd", "queue-stat-value");
        const ds = h("dd", "queue-stat-detail");
        dv.append(shadowHost("span", "val", "", () => formValue(s.f, "sv")));
        dv.title = s.title;
        s.sub.filter(Boolean).forEach((t, j) => {
          if (j) ds.append(" · ");
          if (t.hltv != null) { const v = h("span", "", t.hltv.toFixed(2)); markHltv(v, t.hltv); ds.append("HLTV ", v); return; }
          const sp = h("span", "", t);
          if (j === 0 && s.tone) sp.style.color = s.tone;
          ds.append(sp);
        });
        if (tag) for (const el of [col, dt, dv, ds]) el.setAttribute(tag, "");
        col.append(dt, dv, ds);
        bar.append(col);
      });
    }
    const n = bar.querySelectorAll(":scope > .queue-stat").length;
    if (stats.length) {
      bar.style.setProperty("grid-template-columns", `repeat(${n}, minmax(0, 1fr))`);
      bar.style.setProperty("max-width", `${Math.min(1200, Math.round((880 / 3) * n))}px`);
    } else { bar.style.removeProperty("grid-template-columns"); bar.style.removeProperty("max-width"); }
    decorateMyElo(bar);
    decorateLadder(players.find((p) => p.own) || null);
  }

  // Karasu's "Your ELO" stat (v3.7.4, Miroslav): your level's hex before the number, and the number in
  // that level's colour, like Your form next to it. Karasu's +N chip after it keeps its own colours.
  function decorateMyElo(bar) {
    const col = [...bar.querySelectorAll(":scope > .queue-stat:not([" + QBOX + "])")]
      .find((c) => /your\s*elo/i.test(c.querySelector(".queue-stat-label")?.textContent || ""));
    const dd = col?.querySelector(".queue-stat-value");
    if (!dd) return;
    // Karasu's markup: dd > span.queue-elo-figure holding the Elo as its first text node, then (after a
    // game) its "+12" delta spans. With the delta in there the figure has children, which the plain
    // "leaf element with only digits" search missed, so the badge vanished after a game (v3.8.6).
    const fig = dd.querySelector(":scope > .queue-elo-figure");
    const num = fig || [...dd.querySelectorAll("span, b, strong")].find((x) => !x.closest(`[${QBOX}]`) && !x.children.length && /^\d[\d,.\s\u00a0\u202f]*$/.test(x.textContent.trim()));
    const raw = fig ? ([...fig.childNodes].find((n) => n.nodeType === 3 && n.textContent.trim())?.textContent || "") : num?.textContent || "";
    const elo = /^\d[\d,.\s\u00a0\u202f]*$/.test(raw.trim()) ? toInt(raw.trim().replace(/[\s\u00a0\u202f]/g, "")) : NaN;
    let hx = dd.querySelector(`:scope > [${QBOX}="myhex"]`);
    if (!num || !Number.isFinite(elo)) { hx?.remove(); return; }
    const lv = M.level(elo);
    if (num.style.color !== lv.color) { num.style.color = lv.color; num.setAttribute(QELO, ""); }
    const ch = raw.trim()[0];
    if (!(hx?.dataset.key === lv.label && hx.nextElementSibling === num)) {
      hx?.remove();
      hx = shadowHost("span", "myhex", lv.label, () => { const v = h("span", "sv" + glowCls(lv)); v.style.setProperty("--lc", lv.color); const x = h("span", "hx"); x.style.setProperty("--lc", lv.color); x.append(hexSvg(lv, 22)); v.append(x); return v; });
      hx.title = `${lv.label} (${lv.min.toLocaleString()}${lv.next ? `–${(lv.next.at - 1).toLocaleString()}` : "+"} Elo)`;
      num.before(hx);
    }
    // The Elo can change without the level changing (827 → 785): fit the gap to the new first digit too.
    if (hx.dataset.ch !== ch) { hx.dataset.ch = ch; fitHexGap(hx.shadowRoot.querySelector(".hx"), num, ch); }
  }

  // ---------- December queue visitor ----------
  // In December, now and then while you queue (a roll every 30 seconds after the first minute:
  // 1 in 40 Santa, 1 in 80 the reindeer below; at most one visit a queue), a sleigh flies in and carries your Elo
  // off in a present: the number on your own card counts down to 1, with its level and colour following it down
  // (v7.4.9; before that the Your ELO figure in Karasu's stat bar, which is still used where that bar shows).
  // Only ever your own number (v7.5.2, Miroslav): your teammates' cards are left alone.
  // Clicking the sleigh brings it down and the number counts back up. Shoot him down and for the
  // next 2 hours, in this browser, he comes back battered (bandaged all over, sleigh wrecked); let
  // him get away and he is fine again. Rarer still: only his bandaged reindeer drags the broken
  // sleigh in and drops off 2,000 Elo (v5.7.6, v5.7.8, v6.0.6, v6.0.7).
  // Display only: the text is put back exactly as Karasu wrote it when the queue ends, and the
  // sidebar Elo is never touched.
  const XM_MIN = 60; // no visit in the first minute of a queue
  const XM_ROLL = 30; // seconds between rolls
  const XM_SANTA = 1 / 40; // chance per roll of Santa
  const XM_DEER = 1 / 80; // chance per roll of the reindeer with the gift
  const XM_HURT_MS = 2 * 3600e3; // how long he stays battered after being shot down
  const XM_HURT_KEY = "keeXmHurt"; // localStorage: when he was last shot down
  const XM_GIFT_ELO = 2000;
  const XM_BOX = "data-kee-xm";
  const XM_ESCAPE = 5000; // ms he hovers with the present before getting away
  let xm = null; // the running visit
  let xmDone = false; // this queue has had its visit
  let xmRoll = -1; // the last 30-second slot rolled this queue
  // How this queue has gone so far, kept in the tab's sessionStorage so a refresh (F5) doesn't reset
  // it: the queue is known by when it started (now minus Elapsed). out: "escaped" (the figure stays
  // at 1) or "gift" (+2,000) until the queue ends. A refresh in the middle of a visit counts as
  // him getting away (or, for the reindeer, as the gift given).
  const XM_KEY = "keeXm";
  // amt: the reindeer's gift, rolled once when it starts (a 1 in 4 critical hit doubles it, v5.8.2).
  let xmQ = null, xmOut = null, xmAmt = 0;
  const XM_CRIT = 0.25;
  const xmSave = () => { try { sessionStorage.setItem(XM_KEY, JSON.stringify({ q: xmQ, done: xmDone, roll: xmRoll, out: xmOut, amt: xmAmt })); } catch {} };
  function xmQueue(secs) {
    const q = Date.now() - secs * 1000;
    if (xmQ !== null && Math.abs(q - xmQ) < 15000) return;
    let r = null;
    try { r = JSON.parse(sessionStorage.getItem(XM_KEY) || "null"); } catch {}
    if (r && Math.abs(q - r.q) < 15000) { xmQ = r.q; xmDone = !!r.done; xmRoll = r.roll ?? -1; xmOut = r.out; xmAmt = r.amt || 0; }
    else { xmQ = q; xmDone = false; xmRoll = Math.floor(secs / XM_ROLL); xmOut = null; xmAmt = 0; xmSave(); }
  }
  const xmHurt = () => { try { return Date.now() - (+localStorage.getItem(XM_HURT_KEY) || 0) < XM_HURT_MS; } catch { return false; } };
  const xmSetHurt = (on) => { try { if (on) localStorage.setItem(XM_HURT_KEY, String(Date.now())); else localStorage.removeItem(XM_HURT_KEY); } catch {} };
  function queueSecs(bar) {
    const col = [...bar.querySelectorAll(":scope > .queue-stat")]
      .find((c) => /elapsed|in queue|wait/i.test(c.querySelector(".queue-stat-label")?.textContent || ""));
    const t = (col?.querySelector(".queue-stat-value")?.textContent || "").trim();
    let m = t.match(/(?:(\d+):)?(\d{1,3}):(\d{2})/);
    if (m) return (+(m[1] || 0)) * 3600 + +m[2] * 60 + +m[3];
    m = t.match(/(?:(\d+)\s*m)?\s*(?:(\d+)\s*s)?/i);
    return m && (m[1] || m[2]) ? +(m[1] || 0) * 60 + +(m[2] || 0) : null;
  }
  // Where our Queue row replaces Karasu's stat bar the number is the one on your own party card.
  function xmFigure(bar) {
    if (fancyHtml().hasAttribute(QBAR)) {
      const w = xmOwnSlot(), node = w && xmCardNode(w);
      return node ? { w, node } : null;
    }
    const col = [...bar.querySelectorAll(":scope > .queue-stat:not([" + QBOX + "])")]
      .find((c) => /your\s*elo/i.test(c.querySelector(".queue-stat-label")?.textContent || ""));
    const fig = col?.querySelector(".queue-stat-value > .queue-elo-figure");
    const node = fig && [...fig.childNodes].find((n) => n.nodeType === 3 && /\d/.test(n.textContent));
    return node ? { fig, node } : null;
  }
  const XM_NUM = /\d[\d,.\s  ]*\d|\d/;
  function xmTick() {
    if (!alive()) return;
    const bar = document.querySelector("dl.queue-stats");
    const secs = bar ? queueSecs(bar) : null;
    const ok = bar && new Date().getMonth() === 11 && feat("featQueue") && !matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (secs !== null) xmQueue(secs);
    if (xm) {
      // Karasu wrote a new value (a game ended) or the figure went away: just leave.
      if (!xm.node.isConnected || xm.node.nodeValue !== xm.wrote) return xmEnd(false);
      if (!ok || secs === null || secs < XM_MIN) return xmEnd(true);
      // The stat bar came or went (window resized): start over from the number shown now.
      if (xm.onCard !== fancyHtml().hasAttribute(QBAR)) return xmEnd(true);
      xm.secs = secs;
      return;
    }
    if (!ok || secs === null || secs < XM_MIN) return;
    const hold = xmDone && xmOut;
    let kind = 0;
    if (xmDone && !hold) return;
    if (!hold) {
      const slot = Math.floor(secs / XM_ROLL);
      if (slot === xmRoll || document.hidden) return;
      xmRoll = slot; xmSave();
      const r = Math.random();
      if (r >= XM_DEER + XM_SANTA) return;
      kind = r < XM_DEER ? 2 : xmHurt() ? 1 : 0;
    }
    const f = xmFigure(bar);
    const raw = f?.node.nodeValue || "";
    const m = raw.match(XM_NUM);
    const real = m ? toInt(m[0]) : NaN;
    if (!Number.isFinite(real) || real < 2) return;
    if (hold) return xmHold(bar, f, raw, m[0], xmOut === "gift" ? real + (xmAmt || XM_GIFT_ELO) : 1, real);
    xmStart(bar, f, raw, m[0], real, kind, secs);
  }
  setInterval(xmTick, 1000);

  // Scope cursor: red ring with ticks and a centre dot, white outline so it shows on any background.
  const XM_SCOPE = `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">
    <g fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".85"><circle cx="16" cy="16" r="10"/><path d="M16 1v7M16 24v7M1 16h7M24 16h7"/></g>
    <g fill="none" stroke="#dc2626" stroke-width="2" stroke-linecap="round"><circle cx="16" cy="16" r="10"/><path d="M16 1v7M16 24v7M1 16h7M24 16h7"/></g>
    <circle cx="16" cy="16" r="2" fill="#dc2626" stroke="#fff" stroke-width="1"/></svg>`)}") 16 16, crosshair`;
  const XM_SVG = `<svg viewBox="0 0 200 90" width="200" height="90" aria-hidden="true">
    <defs>
      <radialGradient id="nz"><stop offset="0" stop-color="#fff5f5"/><stop offset=".35" stop-color="#ef4444"/><stop offset="1" stop-color="#ef4444" stop-opacity="0"/></radialGradient>
      <linearGradient id="fur" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#a86b34"/><stop offset="1" stop-color="#6e4220"/></linearGradient>
      <linearGradient id="coat" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f43f3f"/><stop offset="1" stop-color="#991b1b"/></linearGradient>
      <linearGradient id="sled" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#dc2626"/><stop offset=".6" stop-color="#991b1b"/><stop offset="1" stop-color="#5f0f0f"/></linearGradient>
      <linearGradient id="gold" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#b8860b"/><stop offset=".45" stop-color="#fde68a"/><stop offset="1" stop-color="#ca8a04"/></linearGradient>
      <linearGradient id="sack" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#c2a27a"/><stop offset="1" stop-color="#7c5a36"/></linearGradient>
      <radialGradient id="skin" cx=".45" cy=".4"><stop offset="0" stop-color="#ffe0c7"/><stop offset="1" stop-color="#eab896"/></radialGradient>
      <linearGradient id="bw" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset=".55" stop-color="#eef2f6"/><stop offset="1" stop-color="#c9d1dc"/></linearGradient>
      <pattern id="gz" width="1.6" height="1.6" patternUnits="userSpaceOnUse" patternTransform="rotate(30)"><path d="M0 .8H1.6M.8 0V1.6" stroke="#94a3b8" stroke-width=".22" opacity=".32"/></pattern>
      <radialGradient id="soot"><stop offset="0" stop-color="#0c0a09" stop-opacity=".85"/><stop offset="1" stop-color="#0c0a09" stop-opacity="0"/></radialGradient>
      <radialGradient id="stain"><stop offset="0" stop-color="#b91c1c" stop-opacity=".75"/><stop offset="1" stop-color="#b91c1c" stop-opacity="0"/></radialGradient>
    </defs>
    <g class="deer">
      <path d="M46 44 Q63 47 81 53" stroke="url(#gold)" stroke-width="1.6" fill="none"/>
      <g class="legs" stroke="#5a3418" stroke-width="3" stroke-linecap="round">
        <line class="lf" x1="22" y1="48" x2="16" y2="62"/><line class="lb" x1="26" y1="49" x2="28" y2="63"/>
        <line class="rf" x1="40" y1="49" x2="36" y2="63"/><line class="rb" x1="45" y1="48" x2="52" y2="61"/>
        <line class="lf band" x1="22" y1="48" x2="16" y2="62" stroke="#f1f5f9" stroke-width="5" stroke-dasharray="0 3.5 9 100" stroke-linecap="butt"/>
        <line class="rb band2" x1="45" y1="48" x2="52" y2="61" stroke="#f1f5f9" stroke-width="5" stroke-dasharray="0 3 9 100" stroke-linecap="butt"/>
      </g>
      <ellipse cx="33" cy="44" rx="16" ry="8.5" fill="url(#fur)"/>
      <path d="M22 47 Q33 51 46 46" stroke="#e8d8c0" stroke-width="1.5" fill="none" opacity=".55"/>
      <path d="M48 42 Q55 37 53 46 Z" fill="#f1e6d4"/>
      <path d="M20 42 L13 30 L21 28 L27 40 Z" fill="url(#fur)"/>
      <path d="M18 40 Q22 36 26 39 L24 42 Q21 40 19 43 Z" fill="#b91c1c"/>
      <circle cx="21" cy="43" r="2.2" fill="url(#gold)" stroke="#92400e" stroke-width=".5"/><circle cx="21" cy="43.6" r=".6" fill="#78350f"/>
      <ellipse cx="11" cy="28" rx="8" ry="5.5" fill="url(#fur)"/>
      <ellipse cx="7" cy="30.5" rx="4" ry="2.6" fill="#c89666"/>
      <ellipse cx="17" cy="23" rx="2.2" ry="3.5" fill="#5a3418" transform="rotate(30 17 23)"/>
      <g stroke="#d6b27a" stroke-width="1.8" stroke-linecap="round" fill="none">
        <path d="M12 24 L9 12 M10 17 L5 14 M9.5 13 L12 8"/><path d="M15 23 L17 11 M16.2 16 L21 13 M16.8 12 L15 7"/>
      </g>
      <circle cx="10" cy="26.5" r="1.2" fill="#111"/><circle cx="10.4" cy="26.1" r=".4" fill="#fff"/>
      <circle class="glow" cx="3.5" cy="29" r="8" fill="url(#nz)"/>
      <circle cx="3.5" cy="29" r="2.9" fill="#ef4444"/><circle cx="2.6" cy="28.1" r=".9" fill="#fecaca"/>
      <g class="band">
        <path d="M4.6 25.2 Q11 21.6 18.6 25.6 L18 28.6 Q11 24.8 5.2 28.2 Z" fill="url(#bw)" stroke="#aab4c2" stroke-width=".45"/><path d="M4.6 25.2 Q11 21.6 18.6 25.6 L18 28.6 Q11 24.8 5.2 28.2 Z" fill="url(#gz)"/>
        <path d="M18 26.5 Q21.5 25 23 27.6 L21.6 28.6 Q20.4 27 18.2 28.2 Z" fill="#e2e8f0" stroke="#aab4c2" stroke-width=".4"/>
        <path d="M35.5 35.6 Q38.5 35 41.5 35.8 L41.8 52.6 Q38.6 53.4 35.6 52.6 Z" fill="url(#bw)" stroke="#aab4c2" stroke-width=".45"/><path d="M35.5 35.6 Q38.5 35 41.5 35.8 L41.8 52.6 Q38.6 53.4 35.6 52.6 Z" fill="url(#gz)"/>
        <path d="M35.7 40 Q38.6 41.2 41.6 40 M35.7 45 Q38.6 46.2 41.7 45 M35.7 49.6 Q38.6 50.8 41.7 49.6" stroke="#aab4c2" stroke-width=".45" fill="none"/>
      </g>
      <g class="band2">
        <circle cx="10" cy="26.5" r="2.4" fill="#6d28d9" opacity=".5"/>
        <path d="M26 36.4 Q29 35.8 32 36.6 L32.2 52.4 Q29 53.2 26 52.4 Z" fill="url(#bw)" stroke="#aab4c2" stroke-width=".45"/><path d="M26 36.4 Q29 35.8 32 36.6 L32.2 52.4 Q29 53.2 26 52.4 Z" fill="url(#gz)"/>
        <path d="M15.6 22.5 L19.5 14.5 L21 15.3 L17.4 23.2 Z" fill="#0b0d12"/>
        <path d="M15.4 17 L20.8 20" stroke="#e2e8f0" stroke-width="2.4"/>
      </g>
    </g>
    <path d="M30 41 Q60 30 114 36" stroke="#7c2d12" stroke-width="1" fill="none" opacity=".9"/>
    <path class="run" d="M78 75 L154 75 Q167 75 163 63" stroke="url(#gold)" stroke-width="2.6" fill="none" stroke-linecap="round"/>
    <path d="M78 75 Q64 75 68 66 Q72 59 80 64 Q76 68 72 67" stroke="url(#gold)" stroke-width="2.4" fill="none" stroke-linecap="round"/>
    <path d="M92 66 L92 75 M138 66 L138 75" stroke="url(#gold)" stroke-width="2"/>
    <g class="santa">
      <path d="M140 40 Q136 18 150 16 Q166 16 162 40 Z" fill="url(#sack)"/>
      <path d="M146 18 Q150 12 155 17" stroke="#7c5a36" stroke-width="1.6" fill="none"/>
      <rect x="148" y="21" width="9" height="8" rx="1" fill="#2563eb" transform="rotate(-12 152 25)"/><rect x="151.5" y="20.5" width="2" height="9" fill="#facc15" transform="rotate(-12 152 25)"/>
      <rect x="141" y="24" width="8" height="7" rx="1" fill="#a855f7" transform="rotate(10 145 27)"/><rect x="144" y="23.5" width="2" height="8" fill="#f8fafc" transform="rotate(10 145 27)"/>
      <ellipse cx="128" cy="40" rx="14" ry="13" fill="url(#coat)"/>
      <path d="M128 28 L128 52" stroke="#f8fafc" stroke-width="3.2"/>
      <rect x="114" y="42" width="28" height="4" fill="#111827"/><rect x="125" y="41" width="6" height="6" rx="1" fill="none" stroke="url(#gold)" stroke-width="1.6"/>
      <circle cx="127" cy="22" r="8" fill="url(#skin)"/>
      <circle cx="122.5" cy="24" r="1.8" fill="#f9a8a8" opacity=".75"/><circle cx="131.5" cy="24" r="1.8" fill="#f9a8a8" opacity=".75"/>
      <path d="M118.5 23 Q118 37 127 38.5 Q136 37 135.5 23 Q131.5 28.5 127 27.5 Q122.5 28.5 118.5 23 Z" fill="#f8fafc"/>
      <path d="M121 31 Q127 36 133 31" stroke="#e2e8f0" stroke-width="1" fill="none"/>
      <path d="M122.5 26 Q125 24.4 127 25.8 Q129 24.4 131.5 26" stroke="#f1f5f9" stroke-width="2.2" fill="none" stroke-linecap="round"/>
      <circle cx="124.3" cy="21" r="1.9" fill="none" stroke="#a16207" stroke-width=".7"/><circle cx="129.7" cy="21" r="1.9" fill="none" stroke="#a16207" stroke-width=".7"/><path d="M126.2 21 L127.8 21" stroke="#a16207" stroke-width=".7"/>
      <circle cx="124.3" cy="21" r=".8" fill="#111"/><circle cx="129.7" cy="21" r=".8" fill="#111"/>
      <circle cx="127" cy="23.4" r="1.6" fill="#f0a58a"/>
      <path d="M118 17 Q124 2 138 5 Q145 7 143.5 14 L136 15 Z" fill="url(#coat)"/>
      <rect x="117" y="14" width="21" height="5" rx="2.5" fill="#f8fafc"/>
      <circle cx="143.5" cy="14" r="3.3" fill="#f8fafc"/>
      <path class="arm" d="M118 36 Q110 32 108 24" stroke="url(#coat)" stroke-width="5.5" fill="none" stroke-linecap="round"/>
      <path d="M110.5 27.5 L106 26" stroke="#f8fafc" stroke-width="3" stroke-linecap="round"/>
      <circle cx="108" cy="22" r="3.4" fill="#14532d"/>
      <g class="band">
        <circle cx="129.7" cy="21.2" r="3" fill="#7c3aed" opacity=".45"/>
        <path d="M117.6 16.8 Q122.4 13.4 128.6 15.6 Q134.6 18 137 24 L134.5 26.8 Q132.4 21.4 127.8 19.4 Q122.8 17.4 118.4 20.4 Z" fill="url(#bw)" stroke="#aab4c2" stroke-width=".45"/><path d="M117.6 16.8 Q122.4 13.4 128.6 15.6 Q134.6 18 137 24 L134.5 26.8 Q132.4 21.4 127.8 19.4 Q122.8 17.4 118.4 20.4 Z" fill="url(#gz)"/>
        <path d="M118 19.4 Q123.4 16.4 129.4 18.6 Q134.4 20.6 136.4 25.4 L135.4 26.5 Q133.2 22.2 128.6 20.6 Q123.4 19 118.4 21.6 Z" fill="url(#bw)" stroke="#aab4c2" stroke-width=".45"/><path d="M118 19.4 Q123.4 16.4 129.4 18.6 Q134.4 20.6 136.4 25.4 L135.4 26.5 Q133.2 22.2 128.6 20.6 Q123.4 19 118.4 21.6 Z" fill="url(#gz)"/>
        <path d="M118.4 19.6 Q114.6 21.4 113.2 25.4 L115.2 26.2 Q116.2 23 119 21.4 Z" fill="url(#bw)" stroke="#aab4c2" stroke-width=".45"/>
        <rect x="117" y="18.6" width="2.6" height="1.6" rx=".4" fill="#94a3b8"/>
        <circle cx="131.6" cy="20.6" r="1.6" fill="url(#stain)"/>
        <g fill="#e7c9a0" stroke="#c9a77a" stroke-width=".3"><rect x="120" y="25.4" width="6" height="2" rx=".6" transform="rotate(35 123 26.4)"/><rect x="120" y="25.4" width="6" height="2" rx=".6" transform="rotate(-35 123 26.4)"/></g>
        <path d="M118 36 Q110 32 108 24" stroke="url(#bw)" stroke-width="6.6" fill="none" stroke-dasharray="0 3 11 100" stroke-linecap="butt"/>
        <path d="M113.6 32.6 L116.4 29.4 M111.8 30.6 L114.8 27.8 M110.4 28.4 L113.4 26" stroke="#aab4c2" stroke-width=".45"/>
      </g>
      <g class="band2">
        <path d="M117.8 17.6 Q127 21.4 136.4 17.6 L136.6 21.4 Q127 25.2 117.6 21.4 Z" fill="url(#bw)" stroke="#aab4c2" stroke-width=".45"/><path d="M117.8 17.6 Q127 21.4 136.4 17.6 L136.6 21.4 Q127 25.2 117.6 21.4 Z" fill="url(#gz)"/>
        <path d="M119 27.4 Q127 31.4 135 27.4 L134.6 31 Q127 35 119.4 31 Z" fill="url(#bw)" stroke="#aab4c2" stroke-width=".45"/><path d="M119 27.4 Q127 31.4 135 27.4 L134.6 31 Q127 35 119.4 31 Z" fill="url(#gz)"/>
        <path d="M131.4 12.6 Q137.4 18.6 135.8 31 L133 31.4 Q134.2 20 128.6 14.4 Z" fill="url(#bw)" stroke="#aab4c2" stroke-width=".45"/><path d="M131.4 12.6 Q137.4 18.6 135.8 31 L133 31.4 Q134.2 20 128.6 14.4 Z" fill="url(#gz)"/>
        <circle cx="124.3" cy="21.2" r="1.25" fill="#111"/><circle cx="124.3" cy="21.2" r="2.2" fill="none" stroke="#a16207" stroke-width=".7"/>
        <path d="M122 23.4 L126.6 23.4" stroke="#a16207" stroke-width=".5" opacity=".7"/>
        <circle cx="133.4" cy="22" r="2.2" fill="url(#stain)"/><circle cx="121" cy="30" r="1.4" fill="url(#stain)"/>
        <path d="M113 33 L131 46 L118 47 Z" fill="url(#bw)" stroke="#aab4c2" stroke-width=".45"/><path d="M113 33 L131 46 L118 47 Z" fill="url(#gz)"/>
        <path d="M118 36 Q110 32 108 24" stroke="url(#bw)" stroke-width="7.4" fill="none" stroke-dasharray="0 1 14 100" stroke-linecap="butt"/>
        <path d="M117 34.4 L118.6 31.4 M114.8 33 L116.4 30 M112.6 31 L114.4 28.2 M110.8 28.6 L113 26.4" stroke="#aab4c2" stroke-width=".45"/>
        <g class="dizzy" fill="#fde047"><path d="M117 4 l1 2 2 .2 -1.6 1.4 .5 2 -1.9 -1 -1.9 1 .5 -2 -1.6 -1.4 2 -.2Z"/><path d="M137 1 l.8 1.6 1.7 .2 -1.3 1.1 .4 1.7 -1.6 -.9 -1.6 .9 .4 -1.7 -1.3 -1.1 1.7 -.2Z"/><path d="M128 -3 l.7 1.4 1.5 .1 -1.1 1 .3 1.5 -1.4 -.8 -1.4 .8 .3 -1.5 -1.1 -1 1.5 -.1Z"/></g>
      </g>
    </g>
    <path d="M80 46 Q78 66 96 66 L150 66 Q162 66 161 52 L161 36 Q151 37 147 47 L93 47 Q87 40 80 46 Z" fill="url(#sled)"/>
    <path d="M86 51 Q94 61 104 59 Q113 57 118 61 Q124 64 132 59 Q140 55 148 60" stroke="url(#gold)" stroke-width="1.3" fill="none"/>
    <circle cx="104" cy="56" r="1.6" fill="url(#gold)"/><circle cx="132" cy="56" r="1.6" fill="url(#gold)"/>
    <path d="M80 46 Q87 40 93 47 L147 47 Q151 37 161 36" stroke="url(#gold)" stroke-width="2" fill="none"/>
    <path d="M96 64 L150 64" stroke="#000" stroke-width="2" opacity=".18"/>
    <g class="band">
      <ellipse cx="150" cy="44" rx="11" ry="7" fill="url(#soot)"/>
      <ellipse cx="102" cy="58" rx="6" ry="3.4" fill="#3b0707" opacity=".6"/><path d="M97 57 Q102 55.6 107 57.4" stroke="#f87171" stroke-width=".5" opacity=".5" fill="none"/>
      <ellipse cx="141" cy="55" rx="4.4" ry="2.8" fill="#3b0707" opacity=".55"/>
      <path d="M118 47.4 L121 52 L117.6 55.4 L121.4 60.6" stroke="#2a0505" stroke-width="1.1" fill="none"/>
      <g fill="#e7c9a0" stroke="#b08a5c" stroke-width=".4"><rect x="121" y="52.5" width="20" height="5" rx="1" transform="rotate(28 131 55)"/><rect x="121" y="52.5" width="20" height="5" rx="1" transform="rotate(-28 131 55)"/></g>
      <g fill="#c9a77a"><circle cx="126" cy="53" r=".5"/><circle cx="136" cy="53" r=".5"/><circle cx="126" cy="57.2" r=".5"/><circle cx="136" cy="57.2" r=".5"/></g>
      <path d="M154 75 Q160 76 161 71" stroke="#0b0d12" stroke-width="3.4" fill="none"/>
      <path d="M154 75 Q158 77.5 163 73.5" stroke="url(#gold)" stroke-width="2.4" fill="none" stroke-linecap="round"/>
    </g>
    <g class="band2">
      <path d="M128 47.6 L131 50.4 L129.4 52.6 L133.6 55 L131 58.6 L135.6 60.4 L140.4 57 L138.4 54 L142 51.4 L139.2 47.6 Z" fill="#160303"/>
      <path d="M131 50.4 L127.8 49 M133.6 55 L130.4 56.6 M140.4 57 L143.4 59.4 M142 51.4 L145 50" stroke="#d6b27a" stroke-width=".8" stroke-linecap="round"/>
      <path d="M86 47.4 L89.6 52.6 L86.6 56.4 L91 62 L88.6 65.6" stroke="#160303" stroke-width="1.4" fill="none"/>
      <ellipse cx="96" cy="52" rx="9" ry="5.6" fill="url(#soot)"/><ellipse cx="160" cy="40" rx="6" ry="9" fill="url(#soot)"/>
      <g transform="rotate(-8 102 56)"><rect x="93" y="50.6" width="19" height="6" rx=".8" fill="#92643a" stroke="#5c3d1e" stroke-width=".5"/>
        <path d="M95 52.6 H110 M95 54.6 H109" stroke="#6b4423" stroke-width=".35"/><circle cx="95.4" cy="53.6" r=".7" fill="#9ca3af"/><circle cx="109.6" cy="53.6" r=".7" fill="#9ca3af"/></g>
      <path d="M78 75 L117 75" stroke="url(#gold)" stroke-width="2.6" stroke-linecap="round"/>
      <path d="M123 75.6 L146 84.5" stroke="url(#gold)" stroke-width="2.6" stroke-linecap="round"/>
      <path d="M117 75 L119 73.4 M123 75.6 L121.4 77.4" stroke="#fde68a" stroke-width="1" stroke-linecap="round"/>
      <path d="M152 74.6 Q160 75 162 67 Q163 63 160.5 61" stroke="url(#gold)" stroke-width="2.6" fill="none" stroke-linecap="round"/>
      <path d="M138 66 L141 74" stroke="#0b0d12" stroke-width="2.6"/><path d="M138 66 L136 71.4" stroke="url(#gold)" stroke-width="2"/>
    </g>
  </svg>`;
  const XM_GIFT = `<svg viewBox="0 0 30 30" width="30" height="30" aria-hidden="true">
    <g class="lid"><rect x="2" y="8" width="26" height="6" rx="1" fill="#16a34a"/><rect x="13" y="8" width="4" height="6" fill="#facc15"/>
      <path d="M15 8 Q8 0 7 5 Q7 9 15 8 Q22 9 23 5 Q22 0 15 8 Z" fill="none" stroke="#facc15" stroke-width="2"/></g>
    <rect x="4" y="14" width="22" height="15" rx="1" fill="#15803d"/><rect x="13" y="14" width="4" height="15" fill="#facc15"/>
    <rect x="4" y="14" width="22" height="2" fill="#000" opacity=".18"/>
  </svg>`;
  const XM_CSS = `
    :host { all: initial; }
    .root { position: fixed; inset: 0; pointer-events: none; z-index: 2147483000; overflow: hidden; font-family: Quantico, Oxanium, system-ui, sans-serif; }
    .sl { position: absolute; left: 0; top: 0; width: 200px; height: 90px; will-change: transform; }
    .sl svg { display: block; overflow: visible; pointer-events: none; transform: scaleX(-1); } /* art faces left; flipped so he flies in from the left, heading right */
    .hit { position: absolute; left: 32px; top: 4px; width: 168px; height: 74px; pointer-events: auto; }
    .deer { animation: xmBob .5s ease-in-out infinite alternate; transform-origin: 33px 44px; }
    .legs line { transform-box: fill-box; transform-origin: top center; animation: xmLeg .32s ease-in-out infinite alternate; }
    .legs .lb, .legs .rf { animation-direction: alternate-reverse; }
    .glow { animation: xmNose 1.1s ease-in-out infinite; }
    .band, .band2 { display: none; }
    .sl.hurt .band, .sl.hurt2 .band2 { display: inline; }
    .sl.hurt2 .run { display: none; }
    .sl.empty .santa { display: none; }
    .sl.hurt .legs line { animation-duration: .45s; }
    .sl.hurt2 .legs line { animation-duration: 1.2s; }
    .sl.hurt2 .deer, .sl.hurt2 .santa { animation-duration: 1.7s; }
    .sl.hurt2 .glow { animation-duration: 2.6s; }
    .dizzy { transform-box: view-box; transform-origin: 127px 2px; animation: xmDizzy 2.4s linear infinite; }
    @keyframes xmDizzy { to { transform: rotate(360deg); } }
    .santa { animation: xmBob .9s ease-in-out infinite alternate; }
    .sl.mock .santa { animation: xmLaugh .16s ease-in-out 6 alternate; }
    .sl.fall .deer, .sl.fall .legs line, .sl.fall .santa { animation-play-state: paused; }
    @keyframes xmBob { to { transform: translateY(-2px); } }
    @keyframes xmLeg { from { transform: rotate(-26deg); } to { transform: rotate(26deg); } }
    @keyframes xmNose { 50% { opacity: .35; } }
    @keyframes xmLaugh { to { transform: translateY(-2.5px) rotate(-2deg); } }
    .gift { position: absolute; left: 0; top: 0; width: 30px; height: 30px; }
    .gift svg { display: block; overflow: visible; transform-origin: 50% 100%; }
    .gift .lid { transform-box: view-box; transform-origin: 15px 14px; }
    .gift.open .lid { animation: xmLid .7s cubic-bezier(.2,.7,.4,1) forwards; }
    @keyframes xmLid { to { transform: translate(10px, -22px) rotate(38deg); opacity: 0; } }
    .gift.full svg { animation: xmShake .45s ease-in-out infinite; }
    @keyframes xmShake { 0%, 100% { rotate: 0deg; } 25% { rotate: -5deg; } 75% { rotate: 5deg; } }
    .tag { position: absolute; left: 50%; top: 31px; transform: translateX(-50%); padding: 1px 5px; border-radius: 3px;
      background: #f8fafc; color: #0f172a; font: 700 10px/1.2 Quantico, system-ui, sans-serif; white-space: nowrap;
      box-shadow: 0 1px 3px rgba(0,0,0,.4); opacity: 0; transition: opacity .3s; }
    .tag::before { content: ""; position: absolute; left: 50%; top: -5px; width: 1px; height: 5px; background: #facc15; }
    .gift.full .tag { opacity: 1; }
    .say { position: absolute; left: 70px; top: -24px; padding: 3px 8px; border-radius: 10px 10px 10px 2px; background: #f8fafc; color: #b91c1c;
      font: 700 12px/1.2 Quantico, system-ui, sans-serif; letter-spacing: .04em; white-space: nowrap; box-shadow: 0 2px 6px rgba(0,0,0,.35);
      opacity: 0; transform: translateY(4px) scale(.9); transform-origin: 0 100%; transition: opacity .25s, transform .25s; }
    .say.on { opacity: 1; transform: none; }
    .dot { position: absolute; left: 0; top: 0; width: 7px; height: 7px; margin: -3.5px 0 0 -3.5px; border-radius: 2px; }
    .spark { position: absolute; left: 0; top: 0; width: 3px; height: 3px; margin: -1.5px; border-radius: 50%; background: #fef9c3; box-shadow: 0 0 6px #fde047; }
    .puff { position: absolute; left: 0; top: 0; width: 16px; height: 16px; margin: -8px; border-radius: 50%; background: radial-gradient(#9ca3af, rgba(75,85,99,0)); }
    .boom { position: absolute; left: 0; top: 0; width: 0; height: 0; }
    .boom i { position: absolute; left: -2px; top: -16px; width: 4px; height: 14px; border-radius: 2px; background: linear-gradient(#fff7ae, #f97316); transform-origin: 2px 16px; }
    .boom b { position: absolute; left: -30px; top: -30px; width: 60px; height: 60px; border-radius: 50%; background: radial-gradient(#fffbe6 0 20%, #fbbf24 40%, rgba(249,115,22,0) 70%); }
    .boom span { position: absolute; left: -26px; top: -44px; width: 52px; text-align: center; color: #fde047; font: 900 15px/1 Quantico, system-ui, sans-serif;
      -webkit-text-stroke: 1px #7c2d12; letter-spacing: .06em; }
    .miss { position: absolute; left: 0; top: 0; width: 0; height: 0; }
    .miss b { position: absolute; left: -5px; top: -5px; width: 10px; height: 10px; border-radius: 50%; background: radial-gradient(#111 0 35%, #57534e 45%, rgba(87,83,78,0) 72%); }
    .miss span { position: absolute; left: -24px; top: -26px; width: 48px; text-align: center; color: #e5e7eb; font: 900 12px/1 Quantico, system-ui, sans-serif;
      letter-spacing: .1em; -webkit-text-stroke: .6px #111; animation: xmMiss 1.1s ease-out forwards; }
    @keyframes xmMiss { to { transform: translateY(-14px); } }
    .snow { position: absolute; left: 0; top: 0; width: 6px; height: 4px; }
    .crit { position: absolute; left: 0; top: 0; width: 0; height: 0; }
    .crit b { position: absolute; left: -80px; top: -14px; width: 160px; text-align: center; white-space: nowrap; font: 900 24px/1 Quantico, system-ui, sans-serif;
      letter-spacing: .06em; color: #fde047; -webkit-text-stroke: 1.2px #7c2d12; text-shadow: 0 0 10px rgba(250,204,21,.8), 0 2px 0 #b45309; }
    .crit i { position: absolute; left: 52px; top: -30px; font: 900 16px/1 Quantico, system-ui, sans-serif; font-style: normal; color: #fff;
      -webkit-text-stroke: 1px #b45309; transform: rotate(12deg); }
    .flash { position: absolute; left: 0; top: 0; width: 120px; height: 120px; margin: -60px; border-radius: 50%; background: radial-gradient(#fffbe6, rgba(253,224,71,.6) 35%, rgba(253,224,71,0) 70%); }`;

  // Thousands separator as in the text itself; without one to go by: a comma in the stat bar, none on the cards.
  const xmFmt = (numTxt, bare) => {
    const grp = (numTxt.match(/\d([,.\s\u00a0\u202f])\d{3}/) || [])[1] || (bare || /\d{4}/.test(numTxt) ? "" : ",");
    return (v) => String(v).replace(/\B(?=(\d{3})+$)/g, grp);
  };
  // While the figure shows a made-up number (v5.8.2): your own party card shows it too, and the Level Bar
  // slides with it. Everything that works something out from an Elo (form, glow, lookups) keeps using the real one:
  // see xmOf() in decorateQueue.
  const xmFaking = () => !!xm && xm.wrote !== xm.raw;
  // The made-up number on your own card: { real, shown }, or null when the card shows its real one.
  const xmOf = (own) => (own && xmFaking() ? xm : null);
  const xmOwnSlot = () => {
    const me = myName();
    return document.querySelector(".party-slots > div.party-card-own")
      || [...document.querySelectorAll(".party-slots > div")].find((x) => me && x.querySelector(".bottom-0.text-center")?.firstElementChild?.textContent.trim() === me);
  };
  function xmCardNode(w) {
    const info = w?.querySelector(".party-card .bottom-0.text-center");
    if (!info) return null;
    for (const el of info.querySelectorAll("*")) {
      if (el.closest(`[${BOX}]`) || el.closest(`[${QBOX}]`) || !ELO_INLINE.test(ownElo(el))) continue;
      const n = [...el.childNodes].find((t) => t.nodeType === 3 && /\d/.test(t.nodeValue));
      if (n) return n;
    }
    return null;
  }
  // The number as you see it on a card: on the fancy page our flag's own Elo line, else Karasu's.
  const xmFanElo = (w) => (isFancy() ? w?.querySelector(`:scope > [${QBOX}="fan"]`)?.shadowRoot.querySelector(".elo") : null);
  const xmSpot = (w, node) => xmFanElo(w)?.lastElementChild || node.parentElement;
  // The flag's Elo line and colour at once; decorateFan draws it again in full (its key no longer fits).
  function xmFan(w, n) {
    const el = xmFanElo(w);
    if (!el) return;
    const lv = M.level(n);
    el.lastElementChild.textContent = n.toLocaleString();
    if (el.dataset.lv !== String(lv.min)) {
      el.dataset.lv = lv.min;
      el.querySelector(".hx")?.replaceChildren(hexSvg(lv, 20));
      el.style.setProperty("--lc", lv.color);
      w.style.setProperty("--kee-fc", lv.color);
    }
    el.getRootNode().host.dataset.key = "xm";
  }
  function xmForm(f, e) {
    const fe = Math.max(1, f.fe + e.shown - e.real);
    return { ...f, fe, lv: M.level(fe) };
  }
  // Show n on your card and the Level Bar too.
  function xmMirror(v, n) {
    if (v.card === undefined) {
      const node = v.onCard ? null : xmCardNode(xmOwnSlot());
      v.card = node ? { node, raw: node.nodeValue, fmt: xmFmt((node.nodeValue.match(XM_NUM) || [""])[0], true) } : null;
    }
    const c = v.card;
    if (c && c.node.isConnected && (c.wrote === undefined || c.node.nodeValue === c.wrote)) {
      c.wrote = n === v.real ? c.raw : c.raw.replace(XM_NUM, c.fmt(n));
      c.node.nodeValue = c.wrote;
    }
    xmFan(xmOwnSlot(), n);
    const root = document.querySelector(`[${QBOX}="ladder"]`)?.shadowRoot;
    let box = root?.querySelector(".lad");
    if (!box?._move) return;
    if (M.level(n).min !== box._lv.min) {
      const b = ladderBox(n, null);
      if (box.querySelector(".track")?.classList.contains("r1")) b.querySelector(".track")?.classList.add("r1");
      box.replaceWith(b);
      box = b;
    }
    box._move(n);
  }
  // After a refresh: the figure goes straight back to what he left it at, no sleigh.
  function xmHold(bar, f, raw, numTxt, n, real) {
    const wrote = raw.replace(XM_NUM, xmFmt(numTxt, !f.fig)(n));
    xm = { host: document.createElement("div"), node: f.node, onCard: !f.fig, raw, wrote, real, shown: n, bar, raf: 0, timers: [], away: true };
    f.node.nodeValue = wrote;
    decorateMyElo(bar);
    xmMirror(xm, n);
  }
  // kind: 0 Santa, 1 battered Santa, 2 just the reindeer and the wrecked sleigh, bringing 2,000 Elo.
  function xmStart(bar, f, raw, numTxt, real, kind, secs) {
    const bribe = kind === 2, fmt = xmFmt(numTxt, !f.fig);
    const host = document.createElement("div");
    host.setAttribute(XM_BOX, "");
    const root = host.attachShadow({ mode: "open" });
    const st = document.createElement("style");
    st.textContent = XM_CSS;
    const box = h("div", "root");
    const sl = h("div", "sl" + (kind ? " hurt hurt2" : "") + (bribe ? " empty" : ""));
    // Where the present sits in the (flipped) art: Santa's hand, or the empty sleigh's seat.
    const hx = bribe ? 80 : 94, hy = bribe ? 21 : 20;
    sl.innerHTML = XM_SVG;
    const hit = h("div", "hit");
    const say = h("div", "say");
    const gift = h("div", "gift");
    gift.innerHTML = XM_GIFT;
    sl.append(hit, say);
    box.append(sl, gift);
    root.append(st, box);
    document.body.append(host);

    const v = xm = { host, node: f.node, get fig() { return f.fig || xmSpot(f.w, f.node); }, onCard: !f.fig, raw, wrote: raw, real, shown: real, bar, raf: 0, timers: [], secs };
    xmDone = true;
    xmOut = bribe ? "gift" : "escaped";
    if (!bribe) xmSetHurt(false); // back to fine unless he is shot down (a refresh now counts as an escape)
    const crit = bribe && Math.random() < XM_CRIT;
    if (bribe) xmAmt = crit ? XM_GIFT_ELO * 2 : XM_GIFT_ELO;
    xmSave();
    const show = (n) => {
      if (n === v.shown || !v.node.isConnected) return;
      v.shown = n;
      v.wrote = n === real ? raw : raw.replace(XM_NUM, fmt(n));
      v.node.nodeValue = v.wrote;
      decorateMyElo(v.bar);
      xmMirror(v, n);
    };
    v.show = show;
    const later = (fn, ms) => v.timers.push(setTimeout(() => { if (xm === v) fn(); }, ms));
    const anchorOf = (el) => {
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top, b: r.bottom };
    };
    const anchor = () => anchorOf(v.fig);
    // The number he is after: where it is and its level colour now.
    const target = () => ({ ...anchor(), color: M.level(v.shown).color });
    const place = (el, x, y, extra = "") => { el.style.transform = `translate(${x}px, ${y}px)${extra}`; };
    // Where the sleigh hovers: the hand (200-wide art, flipped, hand at x 94 y 22) over the figure.
    // With no room above the stat bar it hovers to the right of the figure instead, never over it.
    const hoverAt = (t) => {
      const r = v.fig.getBoundingClientRect();
      const bob = Math.sin(t / 700) * 6;
      if (r.top >= 112) return { x: r.left + r.width / 2 - hx, y: r.top - 104 + bob };
      return { x: r.right + 30, y: Math.max(4, r.top - 34) + bob };
    };
    // A scope cursor over the whole page while he has the present.
    // A click anywhere else while aiming is a miss: a MISS mark where it landed and a taunt. The click
    // itself still goes through to the page, so buttons under it keep working (not over the party cards, see below).
    const miss = (ev) => {
      if (xm !== v || ev.composedPath().includes(hit) || ev.button !== 0) return;
      const m = bit("miss", ev.clientX, ev.clientY);
      m.append(h("b"), h("span", "", "MISS"));
      // Over the party a stray shot stops here: it must not kick, invite or open anyone.
      if (ev.target.closest?.(".queue-party")) { ev.preventDefault(); ev.stopImmediatePropagation(); }
      m.animate([{ opacity: 1 }, { opacity: 1, offset: 0.6 }, { opacity: 0 }], { duration: 1100, fill: "forwards" }).finished.then(() => m.remove(), () => {});
    };
    const aim = (on) => {
      document.querySelector(`style[${XM_BOX}]`)?.remove();
      document.removeEventListener("click", miss, true);
      if (!on) return;
      document.addEventListener("click", miss, true);
      const css = document.createElement("style");
      css.setAttribute(XM_BOX, "");
      css.textContent = `html, html * { cursor: ${XM_SCOPE} !important; }`;
      document.head.append(css);
    };
    v.aim = aim;
    const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
    const talk = (txt, ms = 1600) => {
      say.textContent = txt; say.classList.add("on");
      sl.classList.add("mock");
      later(() => { say.classList.remove("on"); sl.classList.remove("mock"); }, ms);
    };
    const fly = (el, from, to, ms, opts = {}) => el.animate([
      { transform: `translate(${from.x}px, ${from.y}px) scale(${opts.s0 ?? 1})`, opacity: opts.o0 ?? 1 },
      { transform: `translate(${to.x}px, ${to.y}px) scale(${opts.s1 ?? 1})`, opacity: opts.o1 ?? 1 }], { duration: ms, easing: opts.ease || "ease-out", fill: "forwards" });
    const bit = (cls, x, y, color) => { const d = h("div", cls); if (color) d.style.background = color; place(d, x, y); box.append(d); return d; };
    const puff = (x, y) => {
      const p = bit("puff", x, y);
      fly(p, { x, y }, { x: x - 8 - Math.random() * 14, y: y - 16 }, 1100, { s1: 2.2, o1: 0 }).finished.then(() => p.remove(), () => {});
    };
    const sparkle = (x, y) => {
      const s = bit("spark", x, y);
      fly(s, { x, y }, { x: x - 10 - Math.random() * 24, y: y + (Math.random() - 0.3) * 26 }, 700, { o1: 0, s1: 0.3 }).finished.then(() => s.remove(), () => {});
    };

    const t0 = performance.now();
    let phase = "in", tGrab = 0, tHover = 0, tAway = 0, from = null, given = false;
    const startX = -240, startY = Math.max(6, anchor().y - 260);
    const inMs = [2400, 2800, 6500][kind];
    let giftFollow = bribe; // the third time he brings it with him
    gift.style.opacity = bribe ? "1" : "0";
    if (bribe) gift.classList.add("full");
    const loop = (now) => {
      if (xm !== v) return;
      const t = now - t0;
      if (phase === "in") {
        // Swoop in from the top left (the third time a slow, wobbly limp in).
        const k = Math.min(1, t / inMs), e = bribe ? k * (2 - k) : 1 - Math.pow(1 - k, 3);
        const to = hoverAt(t);
        const x = startX + (to.x - startX) * e, y = startY + (to.y - startY) * e - Math.sin(k * Math.PI) * (bribe ? 12 : 40);
        place(sl, x, y, bribe ? ` rotate(${(Math.sin(t / 260) * 7).toFixed(2)}deg)` : "");
        if (Math.random() < (bribe ? 0.15 : 0.6)) sparkle(x + 50, y + 70);
        if (kind && Math.random() < (bribe ? 0.12 : 0.04)) puff(x + 130, y + 50);
        if (k >= 1 && bribe) {
          phase = "plead"; tGrab = now; aim(true);
          later(() => give(), 1800);
        } else if (k >= 1) { phase = "grab"; tGrab = now; talk(kind ? "Ho... ho... ow." : "HO HO HO!"); gift.style.opacity = "1"; giftFollow = true; aim(true); }
      } else if (phase === "plead") {
        const p = hoverAt(t * 0.5);
        place(sl, p.x, p.y, ` rotate(${(Math.sin(t / 260) * 4).toFixed(2)}deg)`);
        if (Math.random() < 0.06) puff(p.x + 130, p.y + 50);
      } else if (phase === "grab" || phase === "hover") {
        const p = hoverAt(t);
        // Holding the present he slowly makes off to the right (40 px a second) until he gets away.
        if (phase === "hover") p.x += (now - tHover) * 0.04;
        place(sl, p.x, p.y);
        if (Math.random() < 0.25) sparkle(p.x + 50, p.y + 72); // a little magic off the runners
        if (phase === "grab") {
          // The figure drains into the present: 1.0 s of nothing, then 3.6 s of counting down.
          const k = Math.max(0, Math.min(1, (now - tGrab - 600) / 3600));
          show(Math.max(1, Math.round(real - (real - 1) * ease(k))));
          if (k > 0 && k < 1 && Math.random() < 0.5) {
            const a = target();
            const d = bit("dot", a.x + (Math.random() - 0.5) * 40, a.y + 18, a.color);
            fly(d, { x: a.x + (Math.random() - 0.5) * 40, y: a.y + 18 }, { x: p.x + 94, y: p.y + 26 }, 520, { s1: 0.4, ease: "ease-in" })
              .finished.then(() => d.remove(), () => {});
          }
          gift.firstElementChild.style.scale = String(0.55 + 0.45 * k);
          if (k >= 1) { phase = "hover"; tHover = now; gift.classList.add("full"); }
        } else if (now - tHover > XM_ESCAPE) {
          // Too slow: he gets away with it, and the figure stays at 1 until this queue ends.
          phase = "away"; tAway = now; from = p;
          aim(false); hit.remove();
          say.textContent = "Thanks for the ELO!"; say.classList.add("on"); sl.classList.add("mock");
        }
      } else if (phase === "away") {
        const k = Math.min(1, (now - tAway) / (bribe ? 7000 : 2200)), e = k * k;
        if (bribe && Math.random() < 0.06) puff(from.x + (innerWidth + 260 - from.x) * e + 130, from.y + 50);
        const x = from.x + (innerWidth + 260 - from.x) * e, y = from.y - 150 * e + Math.sin(k * Math.PI) * 10;
        place(sl, x, y);
        if (Math.random() < 0.6) sparkle(x + 50, y + 72);
        if (k >= 1) { v.host.remove(); v.away = true; return; }
      }
      if (giftFollow) {
        const r = sl.style.transform.match(/-?[\d.]+/g) || [0, 0];
        place(gift, +r[0] + hx - 15, +r[1] + hy);
      }
      v.raf = requestAnimationFrame(loop);
    };
    v.raf = requestAnimationFrame(loop);

    hit.addEventListener("click", (ev) => {
      if (phase === "in" || phase === "down" || (phase === "away" && !bribe) || xm !== v) return;
      ev.preventDefault(); ev.stopPropagation();
      phase = "down";
      giftFollow = false;
      aim(false);
      cancelAnimationFrame(v.raf);
      hit.remove();
      // Bang at the click.
      const boom = bit("boom", ev.clientX, ev.clientY);
      boom.append(h("b"), h("span", "", "POW!"));
      for (let i = 0; i < 9; i++) { const s = h("i"); s.style.rotate = `${i * 40}deg`; boom.append(s); }
      boom.animate([{ transform: `translate(${ev.clientX}px, ${ev.clientY}px) scale(.3)`, opacity: 1 },
        { transform: `translate(${ev.clientX}px, ${ev.clientY}px) scale(1.25)`, opacity: 1, offset: 0.4 },
        { transform: `translate(${ev.clientX}px, ${ev.clientY}px) scale(1.4)`, opacity: 0 }], { duration: 650, fill: "forwards" })
        .finished.then(() => boom.remove(), () => {});
      // The sleigh spins down off the screen, trailing smoke.
      const [sx, sy] = (sl.style.transform.match(/-?[\d.]+/g) || [0, 0]).map(Number);
      if (!bribe) { say.textContent = "Ho ho NOOO!"; say.classList.add("on"); }
      sl.classList.add("fall");
      const fall = sl.animate([
        { transform: `translate(${sx}px, ${sy}px) rotate(0deg)` },
        { transform: `translate(${sx + 60}px, ${sy + 40}px) rotate(25deg)`, offset: 0.25 },
        { transform: `translate(${sx + 180}px, ${innerHeight + 120}px) rotate(200deg)` }], { duration: 1500, easing: "cubic-bezier(.45,0,.9,.6)", fill: "forwards" });
      const smoke = setInterval(() => {
        const r = sl.getBoundingClientRect();
        const x = r.left + r.width / 2, y = r.top + r.height / 2;
        const p = bit("puff", x, y);
        fly(p, { x, y }, { x: x + (Math.random() - 0.5) * 20, y: y - 20 }, 900, { s1: 2.6, o1: 0 }).finished.then(() => p.remove(), () => {});
      }, 70);
      v.timers.push(smoke);
      fall.finished.then(() => clearInterval(smoke), () => clearInterval(smoke));
      if (!bribe) {
        // The Elo counts back up. For the next 2 hours he comes back in bandages.
        xmOut = null; xmSave(); xmSetHurt(true);
        burst(sx, sy, 1, real, () => {
          v.fig.animate([{ transform: "scale(1)" }, { transform: "scale(1.12)" }, { transform: "scale(1)" }], { duration: 380, easing: "ease-out" });
          later(() => xmEnd(true), 1200);
        });
      } else if (!given) give(sx, sy);
      else later(() => { v.host.remove(); v.away = true; }, 1600);
    });
    // Shot down: the present bursts in mid-air and the Elo streams back into the figure as it counts up.
    function burst(sx, sy, n0, n1, done) {
      const c = { x: sx + hx, y: sy + hy + 14 };
      gift.classList.remove("full");
      const gs = gift.firstElementChild;
      gs.animate([{ scale: gs.style.scale || "1", opacity: 1 }, { scale: "1.45", opacity: 1, offset: 0.55 }, { scale: "1.8", opacity: 0 }],
        { duration: 180, easing: "ease-out", fill: "forwards" });
      const fl = bit("flash", c.x, c.y);
      fl.animate([{ opacity: 1, transform: `translate(${c.x}px, ${c.y}px) scale(.4)` }, { opacity: 0, transform: `translate(${c.x}px, ${c.y}px) scale(3)` }],
        { duration: 550, easing: "ease-out", fill: "forwards" }).finished.then(() => fl.remove(), () => {});
      // Wrapping paper, ribbon and confetti fly out and fall away.
      const cols = ["#dc2626", "#dc2626", "#facc15", "#16a34a", "#f8fafc", "#ef4444", "#22c55e", "#3b82f6", "#ec4899"];
      for (let i = 0; i < 40; i++) {
        const d = bit("snow", c.x, c.y, cols[i % cols.length]);
        if (i < 12) { d.style.width = `${7 + Math.random() * 6}px`; d.style.height = `${5 + Math.random() * 5}px`; } // bigger paper bits
        const ang = Math.random() * Math.PI * 2, sp = 60 + Math.random() * 110;
        const x1 = c.x + Math.cos(ang) * sp, y1 = c.y + Math.sin(ang) * sp * 0.8 - 20;
        d.animate([{ transform: `translate(${c.x}px, ${c.y}px) rotate(0deg)`, opacity: 1 },
          { transform: `translate(${x1}px, ${y1}px) rotate(${Math.random() * 540}deg)`, opacity: 1, offset: 0.35 },
          { transform: `translate(${x1 + Math.cos(ang) * 30}px, ${y1 + 110 + Math.random() * 60}px) rotate(${Math.random() * 900}deg)`, opacity: 0 }],
        { duration: 1500 + Math.random() * 700, easing: "cubic-bezier(.2,.8,.5,1)", fill: "forwards" }).finished.then(() => d.remove(), () => {});
      }
      // The Elo: dots in the figure's level colour pop out of the blast, then home in on the figure.
      const dur = 1800, t0 = 260, dots = 30;
      for (let i = 0; i < dots; i++) {
        later(() => {
          if (xm !== v) return;
          const a = target();
          const ang = Math.random() * Math.PI * 2, sp = 18 + Math.random() * 40;
          const p1 = { x: c.x + Math.cos(ang) * sp, y: c.y + Math.sin(ang) * sp };
          const p2 = { x: a.x + (Math.random() - 0.5) * 36, y: a.y + 14 };
          const d = bit("dot", c.x, c.y, a.color);
          d.style.boxShadow = `0 0 6px ${a.color}`;
          d.animate([{ transform: `translate(${c.x}px, ${c.y}px) scale(.4)`, opacity: 1 },
            { transform: `translate(${p1.x}px, ${p1.y}px) scale(1)`, opacity: 1, offset: 0.3, easing: "ease-in" },
            { transform: `translate(${p2.x}px, ${p2.y}px) scale(.5)`, opacity: 0.9 }], { duration: 640, fill: "forwards" })
            .finished.then(() => d.remove(), () => {});
        }, i * (dur - 300) / dots);
      }
      later(() => {
        const t1 = performance.now();
        const up = (now) => {
          if (xm !== v) return;
          const k = Math.min(1, (now - t1) / dur);
          show(Math.max(1, Math.round(n0 + (n1 - n0) * (1 - Math.pow(1 - k, 3)))));
          if (k < 1) { v.upRaf = requestAnimationFrame(up); return; }
          show(n1);
          done();
        };
        v.upRaf = requestAnimationFrame(up);
      }, t0 + 380);
    }
    function drop(sx, sy, n0, n1, done, onOpen) {
      const g0 = { x: sx + hx - 15, y: sy + hy };
      const a = anchor();
      const g1 = { x: a.x - 15, y: a.y - 26 };
      gift.firstElementChild.style.scale = "1";
      gift.classList.remove("full");
      gift.animate([
        { transform: `translate(${g0.x}px, ${g0.y}px)` },
        { transform: `translate(${(g0.x + g1.x) / 2}px, ${g0.y - 30}px)`, offset: 0.3, easing: "ease-in" },
        { transform: `translate(${g1.x}px, ${g1.y}px)`, offset: 0.8 },
        { transform: `translate(${g1.x}px, ${g1.y - 8}px)`, offset: 0.9 },
        { transform: `translate(${g1.x}px, ${g1.y}px)` }], { duration: 950, fill: "forwards" });
      later(() => {
        gift.classList.add("open");
        onOpen?.();
        const c = anchor();
        const cols = ["#ef4444", "#facc15", "#22c55e", "#f8fafc", "#3b82f6", "#ec4899"];
        for (let i = 0; i < 26; i++) {
          const d = bit("snow", c.x, c.y - 12, cols[i % cols.length]);
          const ang = -Math.PI / 2 + (Math.random() - 0.5) * 2.4, sp = 50 + Math.random() * 70;
          d.animate([{ transform: `translate(${c.x}px, ${c.y - 12}px) rotate(0deg)`, opacity: 1 },
            { transform: `translate(${c.x + Math.cos(ang) * sp}px, ${c.y - 12 + Math.sin(ang) * sp}px) rotate(${Math.random() * 540}deg)`, opacity: 1, offset: 0.5 },
            { transform: `translate(${c.x + Math.cos(ang) * sp * 1.3}px, ${c.y + 30}px) rotate(${Math.random() * 720}deg)`, opacity: 0 }],
          { duration: 1400 + Math.random() * 500, easing: "ease-out", fill: "forwards" }).finished.then(() => d.remove(), () => {});
        }
        gift.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 500, delay: 500, fill: "forwards" });
        const t1 = performance.now();
        const up = (now) => {
          if (xm !== v) return;
          const k = Math.min(1, (now - t1) / 1800);
          show(Math.max(1, Math.round(n0 + (n1 - n0) * (1 - Math.pow(1 - k, 3)))));
          if (k < 1) { v.upRaf = requestAnimationFrame(up); return; }
          show(n1);
          done();
        };
        v.upRaf = requestAnimationFrame(up);
      }, 950);
    }
    // The third visit: the present goes onto the figure and it counts up by 2,000, whether or not he
    // was shot first. Then the reindeer limps off (unless already on the way down) and the figure keeps
    // the extra until the queue ends.
    function give(sx, sy) {
      if (given || xm !== v) return;
      given = true;
      giftFollow = false;
      if (sx === undefined) [sx, sy] = (sl.style.transform.match(/-?[\d.]+/g) || [0, 0]).map(Number);
      drop(sx, sy, real, real + xmAmt, () => {
        v.fig.animate([{ transform: "scale(1)" }, { transform: "scale(1.12)" }, { transform: "scale(1)" }], { duration: 380, easing: "ease-out" });
        if (phase === "down") later(() => { v.host.remove(); v.away = true; }, 600);
        else { phase = "away"; tAway = performance.now(); from = { x: sx, y: sy }; say.classList.remove("on"); aim(false); hit.remove(); }
      }, () => {
        if (!crit) return;
        // Critical hit: a big gold CRITICAL! x2 over the figure, and a white flash.
        const c = anchor();
        const k = bit("crit", c.x, c.y - 30);
        k.append(h("b", "", "CRITICAL!"), h("i", "", "×2"));
        k.animate([{ transform: `translate(${c.x}px, ${c.y - 30}px) scale(.2) rotate(-8deg)`, opacity: 0 },
          { transform: `translate(${c.x}px, ${c.y - 44}px) scale(1.25) rotate(-4deg)`, opacity: 1, offset: 0.18 },
          { transform: `translate(${c.x}px, ${c.y - 48}px) scale(1) rotate(-4deg)`, opacity: 1, offset: 0.75 },
          { transform: `translate(${c.x}px, ${c.y - 70}px) scale(1) rotate(-4deg)`, opacity: 0 }], { duration: 2200, easing: "ease-out", fill: "forwards" })
          .finished.then(() => k.remove(), () => {});
        const fl = bit("flash", c.x, c.y + 10);
        fl.animate([{ opacity: 0.9, transform: `translate(${c.x}px, ${c.y + 10}px) scale(.3)` }, { opacity: 0, transform: `translate(${c.x}px, ${c.y + 10}px) scale(2.4)` }], { duration: 700, easing: "ease-out", fill: "forwards" })
          .finished.then(() => fl.remove(), () => {});
      });
    }
  }
  // restore: put Karasu's own text back (false when Karasu already replaced it).
  function xmEnd(restore) {
    const v = xm;
    if (!v) return;
    xm = null;
    cancelAnimationFrame(v.raf); cancelAnimationFrame(v.upRaf);
    v.timers.forEach((t) => { clearTimeout(t); clearInterval(t); });
    v.host.remove();
    v.aim?.(false);
    if (restore && v.node.isConnected && v.node.nodeValue === v.wrote && v.wrote !== v.raw) {
      v.node.nodeValue = v.raw;
      decorateMyElo(v.bar);
    }
    const c = v.card;
    if (c && c.node.isConnected && c.wrote !== undefined && c.node.nodeValue === c.wrote) c.node.nodeValue = c.raw;
    if (onQueuePage()) decorateQueue(); // the Level Bar back to your real Elo, with its tags
  }

  // ---------- Friend lists: level badge (v3.7.7, trimmed in v3.8.1, Level 10 / Ultimate glow v3.8.5) ----------
  // The queue page's "Invite friends" dialog (li.invite-friend, Elo in .invite-friend-meta): the level hexagon
  // for each friend's Elo goes in front of the Elo. Worked out from the Elo on the row alone, so no API calls.
  // (v3.7.7 also showed their Form pill and HLTV; Miroslav dropped those in v3.8.1 so the lists don't call the API.)
  // Karasu's redesigned Friends panel (.friend-row) shows no Elo any more: since v7.5.6 level and Elo are added at the
  // end of each row, from the friend list the page already holds (page-bridge.js), so still no API calls.
  const FBOX = "data-kee-friend";
  const FCSS = RCSS + `
    :host { margin: 0 -2px 0 0; font-family: inherit; line-height: 1; }
    .lvx { --lc: #8a8b96; display: inline-flex; }
    .lvx .hx { width: 14px; height: 15px; }
    /* Level 10 and Ultimate badges glow like the popup's level list (v3.8.5): a flickering warm
       flame for Level 10, an electric pulse with two quick flashes for Ultimate; glows sized for the 14px badge. */
    .lvx.l10 .hx { animation: keeFlameB 2.6s ease-in-out infinite; }
    .lvx.ult .hx { animation: keeZapB 3.4s infinite; }
    @keyframes keeFlameB {
      0%, 100% { filter: drop-shadow(0 0 4px rgba(250,204,21,.45)); }
      30% { filter: drop-shadow(0 0 7px rgba(234,179,8,.6)); }
      55% { filter: drop-shadow(0 0 5px rgba(250,204,21,.45)); }
      75% { filter: drop-shadow(0 0 8px rgba(253,224,71,.55)); } }
    @keyframes keeZapB {
      0%, 84%, 100% { filter: drop-shadow(0 0 5px rgba(14,165,201,.5)); }
      86%, 90% { filter: drop-shadow(0 0 10px #67e8f9) brightness(1.6); }
      88% { filter: drop-shadow(0 0 3px rgba(14,165,201,.3)); } }
    @media (prefers-reduced-motion: reduce) { .lvx .hx { animation: none; } }`;
  const eloOf = (el) => {
    const m = (el?.textContent || "").match(/\d{1,3}(?:[\s,.  ]\d{3})+|\d+/);
    const v = m ? parseInt(m[0].replace(/\D/g, ""), 10) : NaN;
    return Number.isFinite(v) && v < 10000 ? v : null;
  };
  // Friend-list level badge drawn on a canvas in device pixels (v3.9.1). The badge is only 14px wide, so its
  // digit is ~7px tall: as SVG text, Windows hints it onto whole pixels (a 6.2px digit becomes 7px, growing
  // upwards) while the hexagon stays anti-aliased, and the digit sat about a pixel high. Here the hexagon and
  // the digit share one pixel grid: the digit is drawn hinted at a whole-pixel baseline, its real ink is read
  // back from the pixels, and it is moved by whole pixels onto the hexagon's centre.
  function hexCanvas(lv, w, h) {
    const c = document.createElement("canvas");
    const rgb = (lv.color.match(/\d+/g) || [138, 139, 150]).map(Number);
    const fill = `rgb(${[0x11, 0x13, 0x19].map((b, i) => Math.round(rgb[i] * 0.18 + b * 0.82)).join(",")})`;
    const label = lv.next ? lv.label.replace("Level ", "") : "★";
    const draw = () => {
      const dpr = window.devicePixelRatio || 1;
      // Whole device pixels, plus a 1px margin all round so the hexagon can shift by up to half a pixel.
      const bw = Math.round(w * dpr), bh = Math.round(h * dpr), cw = bw + 2, ch = bh + 2;
      c.width = cw; c.height = ch;
      c.style.cssText = `display:block;width:${cw / dpr}px;height:${ch / dpr}px;margin:${-1 / dpr}px`;
      const x = c.getContext("2d");
      const s = Math.min(bw / 42, bh / 46);
      let hx = 1 + (bw - 42 * s) / 2 + 21 * s, hy = 1 + (bh - 46 * s) / 2 + 23 * s; // hexagon centre
      const t = document.createElement("canvas");
      t.width = cw * 2; t.height = ch * 2;
      const tx = t.getContext("2d", { willReadFrequently: true });
      tx.font = `800 ${22 * s}px ${getComputedStyle(document.body).fontFamily}`;
      tx.fillStyle = lv.color;
      tx.fillText(label, cw, Math.round(ch * 1.5));
      const a = tx.getImageData(0, 0, t.width, t.height).data;
      let l = 1e9, r = -1, tp = 1e9, b = -1;
      for (let yy = 0; yy < t.height; yy++) for (let xx = 0; xx < t.width; xx++) {
        if (a[(yy * t.width + xx) * 4 + 3] > 40) { if (xx < l) l = xx; if (xx > r) r = xx; if (yy < tp) tp = yy; if (yy > b) b = yy; }
      }
      let dx = 0, dy = 0;
      if (r >= 0) {
        // The digit moves by whole pixels (keeping its hinting); the hexagon takes up the last half pixel.
        dx = Math.round(hx - (l + r + 1) / 2); dy = Math.round(hy - (tp + b + 1) / 2);
        hx = dx + (l + r + 1) / 2; hy = dy + (tp + b + 1) / 2;
      }
      x.save(); x.translate(hx - 21 * s, hy - 23 * s); x.scale(s, s);
      const p = new Path2D(HEX);
      x.fillStyle = fill; x.fill(p);
      x.strokeStyle = lv.color; x.lineWidth = 3.5; x.stroke(p);
      x.restore();
      if (r >= 0) x.drawImage(t, dx, dy);
    };
    draw();
    // Built before the page font loaded, or the zoom / display scale changes: draw it again.
    if (document.fonts && document.fonts.status !== "loaded") document.fonts.ready.then(draw);
    const watch = () => matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`).addEventListener("change", () => { draw(); watch(); }, { once: true });
    watch();
    return c;
  }
  // Moves a canvas badge by its fractional device-pixel offset so its pixels land on the screen's (no resampling).
  function snapPx(el) {
    requestAnimationFrame(() => {
      if (!el.isConnected) return;
      el.style.transform = "";
      const dpr = window.devicePixelRatio || 1, rc = el.getBoundingClientRect();
      const fx = (Math.round(rc.left * dpr) - rc.left * dpr) / dpr, fy = (Math.round(rc.top * dpr) - rc.top * dpr) / dpr;
      if (fx || fy) el.style.transform = `translate(${fx.toFixed(3)}px, ${fy.toFixed(3)}px)`;
    });
  }

  let friendElo = [], friendEloAt = 0;
  window.addEventListener("message", (e) => {
    if (e.source !== window || e.data?.keeFriendElo !== true || !Array.isArray(e.data.list) || !alive()) return;
    friendElo = e.data.list;
    decorateFriendRows();
  });
  // The friend a row shows: undefined when not in the list, null when friends share the name and the picture
  // doesn't tell them apart (the row carries no Steam ID).
  function friendOf(main) {
    const name = main.querySelector(".friend-row__name")?.textContent.trim();
    const src = main.querySelector(".friend-row__avatar img")?.getAttribute("src") || "";
    const same = friendElo.filter((f) => f.name.trim() === name);
    return same.length > 1 ? same.find((x) => x.avatar && x.avatar === src) || null : same[0];
  }
  function decorateFriendRows() {
    const mains = document.querySelectorAll(".friend-row .friend-row__main");
    if (!mains.length) return;
    // Karasu keeps room for one or two hover buttons after the row: line the Elo up as if every row had the widest.
    const room = (m) => m.parentElement.querySelector(".friend-row__tools")?.offsetWidth || 0;
    const rooms = [...mains].map(room), widest = Math.max(...rooms);
    if (Date.now() - friendEloAt > 5000) { friendEloAt = Date.now(); window.postMessage({ keeAsk: "friendElo" }, location.origin); }
    for (const [i, main] of [...mains].entries()) {
      const pad = `${widest - rooms[i]}px`;
      const f = friendOf(main);
      let eh = main.querySelector(`:scope > [${FBOX}="elo"]`);
      if (!f?.elo) { eh?.remove(); continue; }
      const lv = M.level(f.elo), key = `${lv.label}|${f.elo}`;
      if (eh && eh.style.marginRight !== pad) eh.style.marginRight = pad;
      if (eh?.dataset.key === key) { snapPx(eh.shadowRoot.querySelector("canvas")); continue; }
      eh?.remove();
      eh = document.createElement("span");
      eh.setAttribute(FBOX, "elo");
      eh.dataset.key = key;
      eh.style.marginRight = pad;
      const root = eh.attachShadow({ mode: "open" }), style = document.createElement("style");
      style.textContent = FCSS + `
        :host { display: inline-flex; align-items: center; gap: 5px; flex: none; margin: 0 0 0 auto; font-size: 12px; }
        b { font-weight: 700; font-variant-numeric: tabular-nums; }`;
      const x = h("span", "lvx" + glowCls(lv)), hx = h("span", "hx"), cv = hexCanvas(lv, 14, 15), b = h("b", "", String(f.elo));
      x.style.setProperty("--lc", lv.color); hx.style.setProperty("--lc", lv.color); b.style.color = lv.color;
      hx.append(cv); x.append(hx); root.append(style, x, b);
      eh.title = `${lv.label} · ${f.elo.toLocaleString()} Elo · Karasu Elo Estimator`;
      main.append(eh);
      snapPx(cv);
    }
  }

  function decorateFriends() {
    const rows = [];
    for (const meta of document.querySelectorAll("li.invite-friend .invite-friend-meta")) {
      rows.push([meta, [...meta.children].find((c) => !c.hasAttribute(FBOX) && /^elo$/i.test(c.lastElementChild?.textContent.trim() || ""))]);
    }
    decorateFriendRows();
    for (const [meta, eloEl] of rows) {
      const elo = eloOf(eloEl);
      let lh = meta.querySelector(`:scope > [${FBOX}="lv"]`);
      if (!eloEl || elo == null) { lh?.remove(); continue; }
      const lv = M.level(elo);
      const had = lh?.shadowRoot?.querySelector("canvas");
      if (had && lh.dataset.key === lv.label && lh.nextElementSibling === eloEl) { snapPx(had); continue; }
      lh?.remove();
      lh = document.createElement("span");
      lh.setAttribute(FBOX, "lv");
      lh.dataset.key = lv.label;
      const root = lh.attachShadow({ mode: "open" });
      const style = document.createElement("style");
      style.textContent = FCSS;
      const x = h("span", "lvx" + glowCls(lv));
      const hx = h("span", "hx");
      x.style.setProperty("--lc", lv.color);
      hx.style.setProperty("--lc", lv.color);
      const cv = hexCanvas(lv, 14, 15);
      hx.append(cv);
      x.append(hx);
      root.append(style, x);
      lh.title = `${lv.label} · ${elo.toLocaleString()} Elo · Karasu Elo Estimator`;
      eloEl.before(lh);
      snapPx(cv);
    }
  }

  // ---------- Level ladder under the queue page's party cards (v3.6.5) ----------
  // Like the profile's Level outlook bar, but real Elo only: your level badge, Elo, a bar in your
  // level's colour to the next level's badge and, in the top 100, the player behind you (red, below)
  // and up to three in front (cyan, above), on a bar zoomed around that stretch. Tags open profiles.
  const LADDER_CSS = `
    :host { all: initial; display: block; font-family: inherit; }
    .lad { --c: #a1a1aa; position: relative; padding: 8px 14px 6px; border-radius: 10px; color: #e7e7ea;
      background: linear-gradient(180deg, rgba(22,24,31,.92), rgba(15,17,22,.92)); border: 1px solid rgba(255,255,255,.07);
      box-shadow: 0 8px 24px rgba(0,0,0,.35), inset 0 1px 0 rgba(255,255,255,.04); font-size: 12px; font-weight: 600; line-height: 1.3; }
    .top { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; }
    .top .lv { font-size: 10px; letter-spacing: .14em; text-transform: uppercase; color: #8a8b96; font-weight: 700; }
    .top .lv b { color: var(--lc); font-weight: 800; }
    .top .elo { font-size: 15px; font-weight: 800; color: #fff; margin-left: 8px; letter-spacing: 0; font-variant-numeric: tabular-nums; }
    .top .elo small { font-size: 10px; color: #8a8b96; font-weight: 700; margin-left: 3px; letter-spacing: .1em; }
    .top .rk { color: var(--lc); font-weight: 800; margin-left: 8px; letter-spacing: 0; font-size: 12px; }
    .top .to { font-size: 11px; color: #a1a1aa; font-variant-numeric: tabular-nums; }
    .top .to b { color: #fff; font-weight: 800; }
    .track { display: flex; align-items: center; gap: 10px; }
    .track.r1 { margin-top: 22px; }
    .hex { --lc: #8a8b96; position: relative; width: 26px; height: 28px; flex: none; }
    .hex svg { display: block; width: 100%; height: 100%; filter: drop-shadow(0 0 5px color-mix(in srgb, var(--lc) 45%, transparent)); }
    .hex path { fill: color-mix(in srgb, var(--lc) 18%, #111319); stroke: var(--lc); stroke-width: 3; }
    .hex.dim { opacity: .45; }
    .inf { --lc: #8a8b96; min-width: 26px; height: 28px; flex: none; display: grid; place-items: center; font-size: 15px; font-weight: 800; line-height: 1;
      color: var(--lc); text-shadow: 0 0 8px color-mix(in srgb, var(--lc) 60%, transparent); font-variant-numeric: tabular-nums; }
    .inf.oo { font-size: 24px; font-weight: 700; }
    .rail { position: relative; flex: 1; height: 7px; border-radius: 4px; background: rgba(255,255,255,.07); }
    .rail .now { position: absolute; left: 0; top: 0; bottom: 0; border-radius: 4px; opacity: .9;
      background: linear-gradient(90deg, var(--lc), var(--lc2, var(--lc)));
      box-shadow: 0 0 10px color-mix(in srgb, var(--lc) 40%, transparent); }
    .rail .dot { position: absolute; top: 50%; width: 13px; height: 13px; margin: -6.5px 0 0 -6.5px; border-radius: 50%; z-index: 3;
      background: #fff; box-shadow: 0 0 0 2px #0f1116, 0 0 8px rgba(255,255,255,.6); }
    .rail .lens { position: absolute; top: -6px; bottom: -6px; border-radius: 7px;
      background: linear-gradient(90deg, transparent, rgba(255,255,255,.07) 8%, rgba(255,255,255,.07) 92%, transparent); }
    .rail .mtk { position: absolute; top: -4px; width: 1px; height: 3px; background: rgba(255,255,255,.28); }
    .rail .mtk::after { content: ""; position: absolute; top: 10px; left: 0; width: 1px; height: 3px; background: rgba(255,255,255,.28); }
    .rail .mjt { position: absolute; top: -4px; bottom: -4px; width: 2px; margin-left: -1px; z-index: 1;
      background: linear-gradient(rgba(255,255,255,.5) 0 3px, rgba(15,17,22,.75) 3px calc(100% - 3px), rgba(255,255,255,.5) calc(100% - 3px)); }
    .rail .pin { position: absolute; top: 50%; width: 0; z-index: 2; }
    .rail .pin::before { content: ""; position: absolute; left: -1.5px; width: 3px; border-radius: 2px; }
    .rail .pin { --pc: 34,211,238; } .rail .pin.b { --pc: 248,113,113; }
    .rail .pin::before { height: 22px; background: rgb(var(--pc)); box-shadow: 0 0 0 1px #0f1116, 0 0 8px rgba(var(--pc),.55); }
    .rail .pin.up::before { bottom: -8px; } .rail .pin.dn::before { top: -8px; }
    /* A tag slid sideways gets an elbow from the stem's end across to under (or over) its middle. */
    .rail .pin::after { content: ""; position: absolute; left: var(--ex, 0); width: var(--ew, 0); height: 2px; border-radius: 1px;
      background: rgba(var(--pc),.75); box-shadow: 0 0 6px rgba(var(--pc),.4); }
    .rail .pin.up::after { bottom: 12px; } .rail .pin.dn::after { top: 12px; }
    .rail .pin.out::before { opacity: .6; }
    .chip { position: absolute; left: 0; transform: translateX(-50%); display: inline-flex; gap: 4px; align-items: center;
      white-space: nowrap; padding: 2px 6px; border-radius: 5px; font-size: 10.5px; font-weight: 600; line-height: 1.2; font-style: normal;
      text-decoration: none; transition: filter .15s; }
    a.chip { cursor: pointer; } a.chip:hover { filter: brightness(1.25); } a.chip:hover .nm { text-decoration: underline; text-underline-offset: 2px; }
    .pin.l .chip { transform: translateX(-3px); } .pin.r .chip { transform: translateX(calc(-100% + 3px)); }
    .chip b { color: #fff; font-weight: 800; }
    .chip .nm { max-width: 110px; overflow: hidden; text-overflow: ellipsis; }
    .rail.short .pin .chip .nm { display: none; }
    .rail .pin.tight .chip em small { display: none; }
    .chip em { font-style: normal; font-weight: 800; margin-left: 2px; padding: 0 4px; border-radius: 3px; background: rgba(var(--pc),.16); }
    .chip em small { font-size: 9.5px; font-weight: 700; margin-left: 3px; opacity: .85; letter-spacing: .02em; }
    .chip .oa { font-weight: 800; font-size: 12px; line-height: 1; opacity: .8; }
    .pin.up .chip { bottom: 14px; } .pin.dn .chip { top: 14px; }
    .pin.f .chip { color: #cffafe; background: color-mix(in srgb, #22d3ee 14%, #14161c);
      border: 1px solid rgba(34,211,238,.55); box-shadow: 0 0 10px rgba(34,211,238,.25); }
    .pin.b .chip { color: #fecaca; background: color-mix(in srgb, #f87171 12%, #14161c); border: 1px solid rgba(248,113,113,.5); }
    .pin.f .chip em { color: #22d3ee; } .pin.b .chip em { color: #f87171; }
    .rail .pin:not(.me) { transition: opacity .35s; }
    .lad.anim .rail .pin:not(.me) { opacity: 0; transition: none; }
    .lad.pop > .track > .hex:first-child { animation: ladPop .5s ease-out; }
    @keyframes ladPop { 0% { transform: scale(.6); filter: brightness(2); } 60% { transform: scale(1.18); } 100% { transform: none; } }
    .rail .now { transition: background-color .3s; }
    .rail .pin.me { --pc: 255,255,255; z-index: 2; } .rail .pin.me::before { display: none; }
    .pin.me .chip { top: 11px; padding: 1px 7px; gap: 3px; align-items: baseline; color: #111319; font-size: 11.5px; font-variant-numeric: tabular-nums;
      background: #fff; border-radius: 9px; box-shadow: 0 0 0 2px #0f1116, 0 0 8px rgba(255,255,255,.45); }
    .pin.me .chip b { color: #111319; }
    .pin.me .chip::before { content: ""; position: absolute; left: 50%; top: -3px; width: 6px; height: 6px; margin-left: -3px; background: #fff; transform: rotate(45deg); z-index: -1; }
    .pin.l.me .chip::before { left: 9px; } .pin.r.me .chip::before { left: calc(100% - 9px); }
    .pin.me .chip small { font-size: 8.5px; font-weight: 800; letter-spacing: .1em; color: #52525b; }
    .ends { display: flex; justify-content: space-between; margin-top: 2px; font-size: 10px; font-weight: 600; color: #8a8b96; font-variant-numeric: tabular-nums; }
    .ends.hasb { margin-top: 26px; margin-bottom: -16px; }
    .ends.hasb span { position: relative; top: -21px; }
    .ends span { width: 26px; display: flex; justify-content: center; white-space: nowrap; }
    :host-context(html[data-kee-fancy]) .lad { background: none; border-color: transparent; box-shadow: none; padding: 4px 0 2px; }
  `;
  function decorateLadder(own) {
    const party = document.querySelector(".queue-party");
    const old = document.querySelector(`[${QBOX}="ladder"]`);
    const steam = own?.steam || null;
    // While the December visitor has your Elo (xmMirror) the bar shows his number, without rivals,
    // and he moves it himself; it is drawn again from your real Elo when he is done.
    const fake = xmFaking();
    const elo = fake ? xm.shown : own?.card ? elosIn(own.card.querySelector(".bottom-0.text-center") || own.card)[0] : undefined;
    if (!party || !steam || !Number.isFinite(elo) || !feat("featLadder")) { old?.remove(); return; }
    const key = fake ? "xm" : `${steam}|${elo}`;
    const sl = [...party.querySelectorAll(".party-slots > div")].map((x) => x.getBoundingClientRect()).filter((r) => r.width);
    // As wide as the stat bar above (Your ELO … Your form), or the row of cards if that is wider (v3.6.5).
    const cardsW = sl.length ? Math.max(...sl.map((r) => r.right)) - Math.min(...sl.map((r) => r.left)) : 0;
    // With our Queue row (fancy page v7.1.2, both since v7.4.8): a little wider than the cards, in line with that row.
    const width = fancyHtml().hasAttribute(QBAR) ? Math.max(cardsW, parseFloat(fancyHtml().style.getPropertyValue("--kee-fw")) || 0) : Math.max(cardsW, document.querySelector("dl.queue-stats")?.getBoundingClientRect().width || 0);
    if (old && old.dataset.key === key) {
      const mw = `${Math.round(width)}px`;
      if (width && old.style.maxWidth !== mw) old.style.maxWidth = mw;
      return;
    }
    old?.remove();
    const host = document.createElement("div");
    host.setAttribute(QBOX, "ladder");
    host.dataset.key = key;
    // width:100% too: on Karasu the party sits in a centring flex column, where a block alone shrinks to its content (v3.7.0 fix, solo queue).
    host.style.cssText = `display:block;box-sizing:border-box;width:100%;margin:-28px auto 26px;max-width:${Math.round(width) || 880}px;position:relative;z-index:2;`;
    const root = host.attachShadow({ mode: "open" });
    const st = document.createElement("style");
    st.textContent = LADDER_CSS;
    root.append(st, ladderBox(elo));
    party.after(host);
    ladderRun(host, root, elo);
  }
  // A level bar's fill at pct% of its track (v4.4.8, Miroslav): the level-colour gradient is sized to the whole
  // track, not the filled part, so a bar a third of the way still shows mostly this level's colour.
  function fillTo(el, pct) {
    el.style.width = `${pct}%`;
    el.style.backgroundSize = pct > 0 ? `${(100 * 100) / pct}% 100%` : "";
  }
  function ladderBox(elo) {
    const lv = M.level(elo);
    const box = h("div", "lad");
    box.style.setProperty("--lc", lv.color);
    box.style.setProperty("--lc2", lv.color2);
    // No header row (v3.6.5, Miroslav: as thin as possible); your Elo is in the stat bar above.
    // Band: this level, or open-ended at Ultimate.
    const lo = lv.min, hi = lv.next ? lv.next.at : Math.max(lv.min + 400, elo + 300);
    const at = (e) => ((Math.max(lo, Math.min(hi, e)) - lo) / (hi - lo)) * 100;
    const hexOf = (l, dim) => {
      const x = h("span", `hex${dim ? " dim" : ""}`);
      x.style.setProperty("--lc", l.color);
      x.append(hexSvg(l, 18.5));
      return x;
    };
    const rail = h("div", "rail");
    // Tick every 50 Elo of the band (v3.6.5), drawn over the fill.
    for (let e = Math.ceil((lo + 1) / 50) * 50; e < hi; e += 50) {
      const mk = h("i", "mjt");
      mk.style.left = `${at(e)}%`;
      rail.append(mk);
    }
    const now = h("i", "now");
    fillTo(now, at(elo));
    rail.prepend(now);
    const dot = h("i", "dot");
    dot.style.left = `${at(elo)}%`;
    rail.append(dot);
    // Your Elo right under the dot (v3.6.6, Miroslav).
    const me = h("i", `pin me dn${at(elo) < 6 ? " l" : at(elo) > 94 ? " r" : ""}`);
    me.style.left = `${at(elo)}%`;
    const mc = h("span", "chip");
    mc.append(h("b", "", Math.round(elo).toLocaleString()), h("small", "", "ELO"));
    me.title = `You: ${Math.round(elo).toLocaleString()} Elo`;
    me.append(mc);
    rail.append(me);
    const track = h("div", "track");
    let endMark;
    if (lv.next) { endMark = hexOf(M.level(lv.next.at), true); endMark.title = `${lv.next.label} at ${Math.round(lv.next.at).toLocaleString()} Elo · ${lv.next.toGo} to go`; }
    else {
      endMark = h("span", "inf oo", "∞");
      endMark.style.setProperty("--lc", lv.color);
    }
    track.append(hexOf(lv, false), rail, endMark);
    const ends = h("div", "ends hasb");
    ends.append(h("span", "", lo.toLocaleString()), h("span", "", lv.next ? Math.round(hi).toLocaleString() : ""));
    box.append(track, ends);
    // For the after-game slide (v3.6.7): move the dot, fill and Elo bubble to any Elo in this band.
    box._move = (e) => {
      const x = at(e);
      fillTo(now, x); dot.style.left = `${x}%`; me.style.left = `${x}%`;
      me.classList.toggle("l", x < 6); me.classList.toggle("r", x > 94);
      mc.firstChild.textContent = Math.round(e).toLocaleString();
    };
    box._lv = lv;
    return box;
  }
  // After a game the queue page's Last match strip counts your Elo old → new; the ladder dot slides
  // along with it (v3.6.7, Miroslav), same clock and easing. Crossing a level swaps the bar to that
  // level's band and colour and carries on from its edge. Tags wait (faded out) until the dot lands.
  function ladderRun(host, root, elo, ranked) {
    const a = ladderAnim;
    if (!a || a.to !== elo || lastResult?.k !== a.k || a.from === a.to) return false;
    const dur = a.sched ? a.sched.total : QUEUE_COUNT_MS, start = a.t0 + 450;
    if (performance.now() > start + dur) return false;
    const ease = (x) => 1 - Math.pow(1 - x, 3);
    const val = (t) => (t <= 0 ? a.from : a.sched ? a.sched.val(t) : a.from + (a.to - a.from) * ease(Math.min(1, t / dur)));
    const fin = root.querySelector(".lad");
    fin.classList.add("anim");
    let cur = fin;
    const boxFor = (e) => {
      const lv = M.level(e);
      if (lv.min === fin._lv.min) return fin;
      const b = ladderBox(lv.min === M.level(a.from).min ? a.from : e);
      b.classList.add("anim", "pop");
      return b;
    };
    const step = () => {
      if (!host.isConnected) return;
      const t = performance.now() - start, e = val(t);
      const want = M.level(e).min === cur._lv.min ? cur : boxFor(e);
      if (want !== cur) {
        if (want === fin) fin.classList.add("pop");
        cur.replaceWith(want);
        cur = want;
      }
      cur._move(e);
      if (t < dur) { requestAnimationFrame(step); return; }
      if (cur !== fin) cur.replaceWith(fin);
      fin._move(a.to);
      fin.classList.remove("anim");
    };
    step();
    return true;
  }

  // ---------- Your map stats on the queue page's map preference cards (v3.6.2) ----------
  // Karasu's MapPreferences grid (button[aria-pressed] > span.map-poster-name) gets a small badge
  // top left, like the veto cards: your win % on that map and your average HLTV there.
  // Your last 100 rated 5v5 matches, from your own API answer (tookMe).
  // Under the Map estimates switch (featMaps).
  const MPBOX = "data-kee-mappref";
  // Maps you haven't played: "– No games" (Miroslav tried "?" in v3.6.2 and preferred this).
  const MP_CSS = `
    :host { all: initial; position: absolute; left: 4px; top: 4px; z-index: 2; pointer-events: auto; cursor: help; max-width: calc(100% - 30px);
      font: 700 11px/1.15 Oxanium, "Segoe UI", Inter, system-ui, sans-serif; color: #e7e7ea; font-variant-numeric: tabular-nums; }
    .top { box-sizing: border-box; padding: 2px 5px; border-radius: 4px; background: rgba(0,0,0,.74); box-shadow: 0 1px 6px rgba(0,0,0,.4); }
    .row { display: flex; align-items: baseline; gap: 5px; white-space: nowrap; }
    .pct { font-size: 13px; font-weight: 800; } .good { color: #4ade80; } .bad { color: #f87171; } .dim { color: #9ca3af; }
    .wl { font-size: 10px; color: #d4d4d8; }
    .row i { font-style: normal; font-size: 8px; color: rgba(255,255,255,.55); margin-left: 2px; } .row .hl { font-size: 11px; margin-left: -2px; }
    .sub { font-size: 9px; color: rgba(255,255,255,.6); text-transform: uppercase; letter-spacing: .02em; }
    .st { display: flex; align-items: baseline; gap: 3px; font-size: 9.5px; white-space: nowrap; }
    .st i { font-style: normal; font-size: 8px; color: rgba(255,255,255,.55); margin-left: 3px; } .st i:first-child { margin-left: 0; }
    ${HL_CSS}
    @media (prefers-reduced-motion: no-preference) { .top { animation: in .3s ease-out both; } }
    @keyframes in { from { opacity: 0; transform: translateY(-2px); } }`;
  function decorateMapPrefs() {
    const cards = [...document.querySelectorAll("button[aria-pressed]")].filter((b) => b.querySelector(":scope > .map-poster-name"));
    const steam = karasuMe() || (settings.mySteam ? String(settings.mySteam) : null);
    if (!cards.length || !steam || !feat("featMaps")) { document.querySelectorAll(`[${MPBOX}]`).forEach((x) => x.remove()); return; }
    if (meAns?.steam !== steam) return;
    const recs = new Map((meAns.d.maps || []).map((x) => [mapId(x.map), x]));
    for (const btn of cards) {
      const label = btn.querySelector(":scope > .map-poster-name").textContent.trim();
      const o = recs.get(mapId(label)), n = Number(o?.played) || 0, w = Number(o?.wins) || 0, pct = n ? Math.round((w / n) * 100) : null;
      const hl = o?.rating != null && Number.isFinite(Number(o.rating)) ? Number(o.rating) : null;
      const key = `${w}|${n}|${hl}`;
      const old = btn.querySelector(`:scope > [${MPBOX}]`);
      if (old?.dataset.k === key) continue;
      old?.remove();
      const host = document.createElement("span");
      host.setAttribute(MPBOX, "");
      host.dataset.k = key;
      const root = host.attachShadow({ mode: "open" });
      const top = h("div", "top"), row = h("div", "row");
      const name = label.charAt(0) + label.slice(1).toLowerCase();
      if (!n) {
        row.append(h("b", "pct dim", "–"), h("span", "sub", "no games"));
        host.title = `You haven't played ${name} in your last 100 matches.`;
      } else {
        const t = n >= MAP_MIN ? winTone(pct) : "";
        row.append(h("b", `pct ${t}`, `${pct}%`));
        if (hl !== null) row.append(h("i", "", "HLTV"), h("span", `hl ${hltvTone(hl)}`, hl.toFixed(2)));
        let tip = `Your record on ${name}: ${w} win${w === 1 ? "" : "s"} in ${n} game${n === 1 ? "" : "s"} of your last 100 matches.`;
        if (hl !== null) tip += ` Average HLTV ${hl.toFixed(2)}.`;
        if (n < MAP_MIN) tip += ` Fewer than ${MAP_MIN} games, so it isn't coloured.`;
        host.title = tip;
      }
      top.append(row);
      root.append(h("style", "", MP_CSS), top);
      btn.append(host);
    }
  }

  // ---------- Tilt warning under the queue stat bar (v3.1.6) ----------
  // The popup's session tracker warning, shown here too so you see it before the next game: 3+
  // losses in a row, while your session is still going.
  // Reads the session cache that rememberMySession keeps fresh (no extra requests).
  let sesCache = null;
  chrome.storage.local.get({ sessionCache: null }, (v) => { sesCache = v.sessionCache; if (alive()) { decorateQueue(); decorateMapPrefs(); } });
  chrome.storage.onChanged.addListener((c, area) => {
    if (area === "local" && c.sessionCache) { sesCache = c.sessionCache.newValue || null; if (alive()) { decorateQueue(); decorateMapPrefs(); } }
  });
  const TILT_CSS = `
    :host { all: initial; display: block; }
    .t { display: flex; align-items: center; gap: 12px; margin: 6px auto 14px; padding: 9px 16px; max-width: 760px; box-sizing: border-box;
      border-radius: 10px; font: 500 12.5px/1.35 Inter, "Segoe UI", system-ui, sans-serif; color: #d4d4d8;
      background: linear-gradient(90deg, rgba(248,113,113,.14), rgba(248,113,113,.04)); border: 1px solid rgba(248,113,113,.34);
      box-shadow: inset 3px 0 0 #f87171; }
    svg { width: 18px; height: 18px; flex: none; color: #f87171; }
    b { color: #fca5a5; font-weight: 700; letter-spacing: .02em; white-space: nowrap; }
    .x { flex: 1; min-width: 0; }
    .x span + span::before { content: "·"; margin: 0 7px; color: #71717a; }
    small { display: block; margin-top: 1px; font-size: 11px; color: #8a8b96; }
    .a { flex: none; margin-left: auto; display: flex; flex-direction: column; align-items: stretch; gap: 5px; }
    button { cursor: pointer; white-space: nowrap; font-family: Inter, "Segoe UI", system-ui, sans-serif; line-height: 1; transition: background .15s, color .15s, border-color .15s; }
    .c { padding: 6px 14px; border-radius: 7px; font-size: 11.5px; font-weight: 600; color: #fca5a5;
      background: rgba(248,113,113,.08); border: 1px solid rgba(248,113,113,.38); }
    .c:hover { background: rgba(248,113,113,.2); color: #fee2e2; }
    .n { padding: 4px 9px; border-radius: 6px; font-size: 10px; font-weight: 500; color: #a1a1aa;
      background: rgba(255,255,255,.04); border: 1px solid rgba(255,255,255,.14); }
    .n:hover { color: #e4e4e7; border-color: rgba(255,255,255,.3); }
    button:focus-visible { outline: 2px solid #fca5a5; outline-offset: 2px; }`;
  function decorateTilt(bar) {
    const S = globalThis.KarasuSession;
    const old = document.querySelector(`[${QBOX}="tilt"]`);
    const c = feat("featTilt") && S && sesCache && String(sesCache.steam) === String(settings.mySteam || "") ? sesCache : null;
    const s = c && S.session(c.games);
    const t = s?.live ? S.tilt(s) : null;
    if (!t) { old?.remove(); return; }
    const sg = (n) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "±0");
    const lines = [`${t.streak} losses in a row (${sg(t.lost)} Elo)`];
    const key = lines.join("|");
    let closed = null; try { closed = sessionStorage.getItem("kee-tilt-closed"); } catch {}
    if (closed === key) { old?.remove(); return; }
    // Under the Last match strip when that shows (v7.8.6: both wanted the place right under the bar, so the warning
    // was drawn again and the strip moved, its animations starting over, on every change of the page).
    const after = document.querySelector(`[${QBOX}="result"]`) || bar;
    if (old && old.dataset.key === key) { if (old.previousElementSibling !== after) after.after(old); return; }
    old?.remove();
    const host = document.createElement("div");
    host.setAttribute(QBOX, "tilt");
    host.dataset.key = key;
    host.setAttribute("role", "status");
    const root = host.attachShadow({ mode: "open" });
    const style = document.createElement("style");
    style.textContent = TILT_CSS;
    const box = h("div", "t");
    box.innerHTML = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M8 1.8 15 14H1Z"/><path d="M8 6.2v3.6M8 11.9v.1"/></svg>';
    const x = h("div", "x");
    const top = h("div", "");
    top.append(h("b", "", "Tilt warning"), " ");
    const what = h("span", "");
    lines.forEach((l) => what.append(h("span", "", l)));
    top.append(what);
    x.append(top, h("small", "", "A short break usually helps more than one more game."));
    // Close (v4.5.3) hides this warning in this tab until it changes (another loss). "Do not show this again" (v4.5.1; a smaller grey button under Close, same width, since v4.5.4) turns the Tilt warning switch
    // off (featTilt in sync), which also hides it in the session tracker; the popup turns it back on.
    const acts = h("div", "a");
    const close = h("button", "c", "Close");
    close.type = "button";
    close.addEventListener("click", () => { try { sessionStorage.setItem("kee-tilt-closed", key); } catch {} host.remove(); decorateQueue(); });
    const off = h("button", "n", "Do not show this again");
    off.type = "button";
    off.title = "Turns off the Tilt warning setting (you can turn it back on in the extension's Settings)";
    off.addEventListener("click", () => { settings.featTilt = false; host.remove(); try { chrome.storage.sync.set({ featTilt: false }); } catch {} decorateQueue(); });
    acts.append(close, off);
    box.append(x, acts);
    root.append(style, box);
    after.after(host);
  }

  // ---------- Match result count-up (v3.4.3, queue page + hidden sidebar v3.4.4) ----------
  // After a game, your Elo and form Elo count from the old value to the new one (green for a gain,
  // red for a loss) with the change beside them. Where it shows:
  //   - On the queue page: a strip under the stat bar, kept for 20 minutes after the game (× hides
  //     it). It counts the first time you see it there.
  //   - Anywhere else: a floating card at the bottom right, just above the session tracker (v3.9.4),
  //     ~9 s, hover keeps it, × closes.
  // How a finished game is noticed:
  //   - Your sidebar Elo moves while the page is open (instant).
  //   - Without the sidebar (narrow / zoomed window): a new game turns up in the session cache.
  //     A match room going from Live to Finished asks for it at once, otherwise within ~2 min.
  // Form needs the game's HLTV, so it is asked for until Karasu has recorded the game (~1 min).
  // The result is kept in chrome.storage.local ("lastResult"), so tabs share it and each game's
  // floating card shows once. Only games noticed while karasu.live is open count.
  // (State for this section is declared at the top: XBOX, RES_KEY, lastResult, ...)
  const RES_CSS = `
    :host { all: initial; position: fixed; z-index: 2147483000; font-family: Oxanium, "Segoe UI", Inter, system-ui, sans-serif; }
    .c { position: relative; width: 232px; box-sizing: border-box; padding: 11px 13px 12px; border-radius: 12px;
      background: linear-gradient(180deg, #1a1c24, #121319); border: 1px solid #2a2d38; color: #e7e7ea;
      box-shadow: 0 14px 38px rgba(0,0,0,.55), 0 0 0 1px rgba(0,0,0,.4); overflow: hidden;
      animation: rin .42s cubic-bezier(.2,.9,.25,1.15) both; }
    .c.out { animation: rout .32s ease-in both; }
    .c::before { content: ""; position: absolute; inset: 0 0 auto; height: 2px; background: var(--tone); }
    .c::after { content: ""; position: absolute; inset: -40% -10% auto; height: 120%; pointer-events: none;
      background: radial-gradient(60% 50% at 50% 0%, color-mix(in srgb, var(--tone) 16%, transparent), transparent 70%); }
    @keyframes rin { from { opacity: 0; transform: translateY(14px) scale(.96); } to { opacity: 1; transform: none; } }
    @keyframes rout { to { opacity: 0; transform: translateY(8px) scale(.98); } }
    .hd { display: flex; align-items: center; justify-content: space-between; margin-bottom: 7px;
      font: 700 10px/1 Oxanium, "Segoe UI", system-ui, sans-serif; letter-spacing: .12em; text-transform: uppercase; color: #8a8b96; }
    .hd b { color: var(--tone); font-weight: 800; }
    .x { all: unset; cursor: pointer; color: #6b6d78; font-size: 14px; line-height: 1; padding: 0 2px; }
    .x:hover { color: #e7e7ea; }
    .r { position: relative; display: grid; grid-template-columns: 44px 1fr auto; align-items: center; gap: 6px; height: 30px; }
    .r + .r { border-top: 1px solid #23252f; }
    .l { font: 700 10px/1 Oxanium, "Segoe UI", system-ui, sans-serif; letter-spacing: .1em; color: #8a8b96; }
    .v { display: flex; align-items: center; gap: 6px; font: 800 20px/1 Oxanium, "Segoe UI", system-ui, sans-serif;
      font-variant-numeric: tabular-nums; color: var(--nc, var(--lc, #f0f0f3)); transition: color .7s ease-out; }
    .v.tick { animation: tick .12s ease-out; }
    @keyframes tick { from { transform: translateY(-1px); } to { transform: none; } }
    .v.done { animation: land .5s ease-out; }
    @keyframes land { 0% { text-shadow: 0 0 0 transparent; transform: scale(1); } 35% { text-shadow: 0 0 14px var(--tone); transform: scale(1.06); }
      100% { text-shadow: 0 0 0 transparent; transform: scale(1); } }
    .hx { --lc: #8a8b96; position: relative; width: 17px; height: 19px; flex: none; }
    .hx svg { display: block; width: 100%; height: 100%; }
    .hx path { fill: color-mix(in srgb, var(--lc) 18%, #111319); stroke: var(--lc); stroke-width: 3.5; }
    .hx.up { animation: lvl .7s ease-out; }
    @keyframes lvl { 0% { transform: scale(1); } 40% { transform: scale(1.35); filter: drop-shadow(0 0 6px var(--lc)); } 100% { transform: scale(1); } }
    .d { justify-self: end; min-width: 46px; text-align: center; box-sizing: border-box; padding: 4px 7px; border-radius: 6px;
      font: 800 12px/1 Oxanium, "Segoe UI", system-ui, sans-serif; font-variant-numeric: tabular-nums;
      color: var(--dc); background: color-mix(in srgb, var(--dc) 14%, transparent); animation: pop .4s .15s cubic-bezier(.2,.9,.3,1.4) both; }
    .d.wait { --dc: #8a8b96; animation: wait 1.1s ease-in-out infinite alternate; }
    @keyframes pop { from { opacity: 0; transform: scale(.6); } to { opacity: 1; transform: none; } }
    @keyframes wait { from { opacity: .35; } to { opacity: .9; } }
    .r.gone { opacity: .45; }
    /* Queue page: one strip under the stat bar instead of a floating card. */
    :host(.wide) { position: relative; display: block; margin: 12px auto 0; max-width: 880px; }
    .wide .c, :host(.wide) .c { width: auto; display: flex; flex-wrap: wrap; align-items: center; gap: 0 18px; padding: 9px 14px; }
    :host(.wide) .hd { margin: 0; flex: none; gap: 10px; min-width: 236px; } /* room for a LEVEL N badge, so the rows don't jump */
    /* × at the far right of the strip (v3.4.7), top right once the Ultimate strip has grown. */
    :host(.wide) .c { padding-right: 78px; }
    :host(.wide) .c.shr { padding-right: 148px; }
    :host(.wide) .x.shb { right: 76px; }
    :host(.wide) .x { position: absolute; z-index: 5; right: 12px; top: 50%; transform: translateY(-50%); padding: 6px 9px 5px;
      font: 700 10px/1 Oxanium, "Segoe UI", system-ui, sans-serif; letter-spacing: .14em; color: #8a8b96;
      border: 1px solid #2a2d38; border-radius: 6px; background: rgba(255,255,255,.02); transition: color .15s, border-color .15s, background .15s; }
    :host(.wide) .x:hover { color: #e7e7ea; border-color: #3d4150; background: rgba(255,255,255,.05); }
    :host(.wide) .c.cel .x { top: 14px; transform: none; }
    :host(.wide) .r { flex: 1; height: 32px; grid-template-columns: auto auto auto; justify-content: start; gap: 12px; padding-left: 18px; border-left: 1px solid #23252f; }
    :host(.wide) .r + .r { border-top: 0; }

    /* Level-ups (v3.4.5): a ring off the new hex; at Ultimate the old hex shatters and the star lands. */
    .ring { position: absolute; left: 50%; top: 50%; width: 18px; height: 18px; margin: -9px 0 0 -9px; box-sizing: border-box;
      border: 2px solid var(--rc); border-radius: 50%; pointer-events: none; animation: ring .75s ease-out forwards; }
    .ring.big { border-width: 3px; animation-duration: 1.1s; --rs: 9; }
    @keyframes ring { from { opacity: 1; transform: scale(.3); } to { opacity: 0; transform: scale(var(--rs, 4)); } }
    .sh { position: absolute; left: 50%; top: 50%; width: 7px; height: 7px; margin: -3.5px; background: var(--sc);
      clip-path: polygon(50% 0, 100% 100%, 0 70%); pointer-events: none; animation: shard .8s cubic-bezier(.15,.7,.3,1) forwards; }
    @keyframes shard { to { opacity: 0; transform: translate(var(--dx), var(--dy)) rotate(var(--r)) scale(.4); } }
    .hx.land { animation: landult .75s cubic-bezier(.2,1.5,.3,1) both; filter: drop-shadow(0 0 8px var(--lc)); }
    @keyframes landult { from { opacity: 0; transform: scale(2.8) rotate(-30deg); } to { opacity: 1; transform: none; } }
    .lvb { display: inline-block; margin-left: 8px; padding: 3px 6px 2px; border-radius: 5px; vertical-align: 1px;
      font: 800 10px/1 Oxanium, "Segoe UI", system-ui, sans-serif; letter-spacing: .1em; color: var(--bc);
      background: color-mix(in srgb, var(--bc) 15%, transparent); border: 1px solid color-mix(in srgb, var(--bc) 45%, transparent);
      animation: slidein .5s cubic-bezier(.2,1.3,.3,1) both; }
    .still .lvb { animation: none; }
    @keyframes slidein { from { opacity: 0; transform: translateX(-12px); } to { opacity: 1; transform: none; } }
    /* The Ultimate moment (queue strip): charge line, white flash, ULTIMATE reveal, sparks, rotating rim. */
    .chg { position: absolute; z-index: 2; left: 0; top: 0; height: 2px; width: calc(var(--p, 0) * 100%); background: #22d3ee;
      box-shadow: 0 0 10px 1px #22d3ee, 0 0 3px #fff; }
    .fl { position: absolute; z-index: 3; inset: 0; background: #fff; opacity: 0; pointer-events: none; }
    .fl.go { animation: flash .6s ease-out; }
    @keyframes flash { 0% { opacity: .9; } 100% { opacity: 0; } }
    .swp { position: absolute; z-index: 3; inset: 0; pointer-events: none; opacity: 0;
      background: linear-gradient(100deg, transparent 30%, rgba(103,232,249,.35) 48%, rgba(255,255,255,.5) 50%, rgba(103,232,249,.35) 52%, transparent 70%) -100% 0 / 200% 100% no-repeat; }
    .swp.go { animation: swp 1.1s ease-in-out; }
    @keyframes swp { 0% { opacity: 1; background-position: 120% 0; } 100% { opacity: 1; background-position: -120% 0; } }
    .ult { flex-basis: 100%; order: -1; max-height: 0; overflow: hidden; text-align: center; transition: max-height .55s cubic-bezier(.2,.9,.3,1);
      filter: drop-shadow(0 0 16px rgba(34,211,238,.5)); }
    .c.cel .ult { max-height: 100px; }
    .c.cel.still .ult { transition: none; }
    .uw { display: inline-block; padding: 14px 0 5px .34em; font: 900 42px/1 Oxanium, "Segoe UI", system-ui, sans-serif; letter-spacing: .34em;
      background: linear-gradient(100deg, #0891b2 0%, #22d3ee 30%, #ecfeff 48%, #fde68a 52%, #22d3ee 70%, #0891b2 100%) 100% 0 / 250% 100%;
      -webkit-background-clip: text; background-clip: text; color: transparent; }
    .c.cel .uw { animation: stamp .6s .1s cubic-bezier(.2,1.4,.3,1) both, sweep 3s .8s ease-in-out infinite; }
    .c.cel.still .uw { animation: sweep 3s ease-in-out infinite; }
    @keyframes stamp { from { opacity: 0; transform: scale(1.9); filter: blur(10px); } to { opacity: 1; transform: none; filter: none; } }
    @keyframes sweep { 0% { background-position: 100% 0; } 60%, 100% { background-position: 0% 0; } }
    .us { padding: 0 0 8px; font: 700 11px/1 Oxanium, "Segoe UI", system-ui, sans-serif; letter-spacing: .2em; text-transform: uppercase; color: #a5f3fc; opacity: 0; }
    .c.cel .us { animation: fadeup .5s .5s both; }
    .c.cel.still .us { animation: none; opacity: 1; }
    @keyframes fadeup { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
    .c.rim { border: 1.5px solid transparent; animation: rin .42s cubic-bezier(.2,.9,.25,1.15) both, rimspin 5s linear infinite;
      background: linear-gradient(180deg, #161b24, #10141a) padding-box,
        conic-gradient(from var(--kee-a, 0deg), #0891b2, #67e8f9 10%, rgba(34,211,238,.15) 25%, #fbbf24 50%, rgba(34,211,238,.15) 75%, #0891b2) border-box; }
    @keyframes rimspin { to { --kee-a: 360deg; } }
    .sp { position: absolute; left: 0; right: 0; bottom: 40%; height: 150px; pointer-events: none; z-index: 4; }
    .sp i { position: absolute; bottom: 0; width: var(--s); height: var(--s); border-radius: 50%; background: var(--k); box-shadow: 0 0 6px var(--k);
      opacity: 0; animation: rise var(--d) var(--dl) linear infinite; }
    .sp.soft { opacity: .4; }
    .sp.soft i { box-shadow: none; transform-origin: center; scale: .75; }
    @keyframes rise { 0% { opacity: 0; transform: translate(0, 0); } 12% { opacity: 1; } 100% { opacity: 0; transform: translate(var(--sx), -130px); } }
    /* Leaderboard change (v4.6.6): podium, global and country place, counted place by place after Elo and form.
       Text in the Clashes cyan; the change in green / red. HIDE stays on the top row. */
    :host(.wide) .c.lbx:not(.cel) .x { top: 25px; }
    .lbr { flex-basis: 100%; display: flex; align-items: center; justify-content: center; gap: 10px; height: 20px; margin: 7px -64px 0 0; padding-top: 7px; border-top: 1px solid #23252f; }
    .lbr .pod { width: 15px; height: 12px; flex: none; overflow: visible; margin-right: -4px;
      fill: rgba(103,232,249,.16); stroke: #67e8f9; stroke-width: 1.4; stroke-linejoin: round; }
    .lbr .lh, .lbr .lk { font: 700 10px/1 Oxanium, "Segoe UI", system-ui, sans-serif; letter-spacing: .12em; text-transform: uppercase; color: #67e8f9; white-space: nowrap; }
    .lbr .lk { color: rgba(103,232,249,.7); }
    .lbr .flg { font-family: "Twemoji Country Flags", "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif; letter-spacing: 0; margin-right: 4px; }
    .lbr .rn { display: inline-block; font: 800 13px/1 Oxanium, "Segoe UI", system-ui, sans-serif; font-variant-numeric: tabular-nums; color: #67e8f9; }
    .lbr .rn.wait { color: #6b6d78; animation: wait 1.1s ease-in-out infinite alternate; }
    .lbr .rn.tick { animation: tick .12s ease-out; }
    .lbr .rn.done { animation: rland .5s ease-out; }
    @keyframes rland { 0% { text-shadow: none; transform: scale(1); } 35% { text-shadow: 0 0 12px #22d3ee; transform: scale(1.12); } 100% { text-shadow: none; transform: scale(1); } }
    .lbr .rd { display: inline-flex; align-items: center; gap: 3px; font: 800 12px/1 Oxanium, "Segoe UI", system-ui, sans-serif; font-variant-numeric: tabular-nums; color: var(--dc); }
    .lbr .rd.res { min-width: 24px; } /* room for the change, so nothing shifts when it pops in */
    .lbr .rd .ci { width: 15px; height: 15px; flex: none; border-radius: 50%; display: grid; place-items: center; background: var(--dc);
      box-shadow: 0 0 8px color-mix(in srgb, var(--dc) 70%, transparent); }
    .lbr .rd .ci svg { width: 9px; height: 9px; overflow: visible; fill: none; stroke: #10131a; stroke-width: 2.4; stroke-linecap: round; stroke-linejoin: round; }
    .lbr .rd .ci.dn svg { transform: rotate(180deg); }
    /* the arrow nudges in its direction when the change pops in */
    .lbr .rd.pop .ci svg { animation: nudge .5s .15s ease-out both; }
    .lbr .rd.pop .ci.dn svg { animation-name: nudgedn; }
    @keyframes nudge { from { opacity: 0; transform: translateY(5px); } }
    @keyframes nudgedn { from { opacity: 0; transform: rotate(180deg) translateY(5px); } to { transform: rotate(180deg); } }
    .lbr .rd.pop { animation: pop .4s cubic-bezier(.2,.9,.3,1.4) both; }
    .lbr .sep { color: #3d4150; font-size: 12px; }
    /* Top 10 (v5.3.0): a gold crown pill after the global place while you're in it; gold rim after the countdown. */
    .lbr .t10 { display: inline-flex; align-items: center; gap: 4px; height: 16px; padding: 0 7px; border-radius: 8px; font: 800 9.5px/1 Oxanium, "Segoe UI", system-ui, sans-serif;
      letter-spacing: .14em; color: #1a1305; background: linear-gradient(180deg, #fde68a, #f59e0b); box-shadow: 0 0 10px rgba(251,191,36,.6); white-space: nowrap; }
    .lbr .t10 svg { width: 10px; height: 10px; fill: #1a1305; }
    .lbr .t10.pop { animation: t10pop .6s cubic-bezier(.2,1.6,.3,1) both; }
    @keyframes t10pop { from { opacity: 0; transform: scale(.2); } }
    .lbr .rn.t10g { color: #fde68a; text-shadow: 0 0 10px rgba(251,191,36,.75); }
    .lbr .t10.t3 { color: #04212a; background: linear-gradient(180deg, #ecfeff, #67e8f9 45%, #22d3ee); box-shadow: 0 0 12px rgba(34,211,238,.75); }
    .lbr .t10.t3 svg { fill: #04212a; }
    .lbr .rn.t3g { color: #a5f3fc; text-shadow: 0 0 10px rgba(34,211,238,.9); }
    .c.t3rim { box-shadow: 0 0 0 1px rgba(34,211,238,.35), 0 0 28px rgba(34,211,238,.35); }
    .c.t10rim { box-shadow: 0 0 0 1px rgba(251,191,36,.75), 0 0 26px rgba(251,191,36,.3); }
    /* Your XP (v8.0.2): on the leaderboard's line, or on its own below when the strip is narrow. */
    .ln { flex: 1 1 100%; min-width: 0; display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 0 10px; margin: 7px -64px 0 0; padding-top: 7px; border-top: 1px solid #23252f; }
    .ln:empty { display: none; }
    :host(.wide) .c.shr .ln { margin-right: -134px; } /* SHARE and HIDE sit on the row above */
    .ln .lbr { flex: 0 0 auto; margin: 0; padding: 0; border: 0; }
    .xpr { --xc: #7d8590; flex: 0 0 auto; display: flex; align-items: center; gap: 8px; height: 20px; font: 800 12px/1 Oxanium, "Segoe UI", system-ui, sans-serif; font-variant-numeric: tabular-nums; white-space: nowrap; }
    /* the same divider as between global and country; not when the XP has wrapped to its own line */
    .ln:not(.two) .lbr + .xpr::before { content: "|"; margin-right: 2px; font-weight: 400; color: #3d4150; }
    .xpr .xk, .xpr .xl { font-size: 10px; font-weight: 700; letter-spacing: .12em; text-transform: uppercase; }
    .xpr .xk { color: #8a8b96; }
    .xpr .xl { color: var(--xc); }
    .xpr .xl.up { animation: xup .6s ease-out; }
    @keyframes xup { 30% { transform: scale(1.25); text-shadow: 0 0 10px var(--xc); } }
    .xpr .xb { position: relative; width: 84px; height: 6px; border-radius: 3px; overflow: hidden; background: #262934; }
    .xpr .xb i { position: absolute; inset: 0 auto 0 0; border-radius: 3px; background: var(--xc); }
    .xpr.max .xb i { background: linear-gradient(90deg, #22d3ee, #8847ff, #d32ce6, #eb4b4b, #e4ae39); }
    .xpr:not(.max) .xn { min-width: 58px; }
    .xpr .xn { color: #c9cad3; font-size: 11px; font-weight: 700; }
    .xpr .xn.wait { color: #6b6d78; animation: wait 1.1s ease-in-out infinite alternate; }
    .xpr .xd { min-width: 32px; color: #4ade80; }
    .xpr .xd.pop { animation: pop .4s cubic-bezier(.2,.9,.3,1.4) both; }
    /* The Karasu+ moment (v7.0.1): a free Karasu+ week from your XP level (every 50 levels). A band over the strip with
       Karasu's Karasu+ badge filling in your new XP colour, then KARASU+ stamps in, a turning rim in that colour and sparks. */
    /* v7.4.7 (Miroslav): it plays over the strip's own rows, in the strip's own height, so the Queue button isn't pushed off
       screen; then the rows come back with a small KARASU+ tag next to the result. */
    .kpm { position: absolute; inset: 0; z-index: 4; display: flex; align-items: center; justify-content: center; opacity: 0; pointer-events: none; transition: opacity .4s ease; }
    .c.kpc .kpm { opacity: 1; pointer-events: auto; }
    .c > .hd, .c > .r, .c > .lbr, .c > .ln, .c > .shb { transition: opacity .4s ease; }
    .c.kpc > :not(.kpm) { opacity: 0; pointer-events: none; }
    .kw { display: flex; align-items: center; justify-content: center; gap: 16px; }
    .kpt { display: inline-flex; align-items: center; gap: 5px; margin-left: auto; font-weight: 800; color: var(--xc); white-space: nowrap; }
    .kpt i { width: 17px; height: 17px; flex: none; position: relative; }
    .kpt i::before, .kpt i::after { content: ""; position: absolute; inset: 0; }
    .kpt i::before { background: color-mix(in srgb, var(--xc) 75%, transparent); -webkit-mask: url("${XP_HEPT}") center / contain no-repeat; mask: url("${XP_HEPT}") center / contain no-repeat; }
    .kpt i::after { background: #fff; -webkit-mask: url("${XP_PLUS}") center / contain no-repeat; mask: url("${XP_PLUS}") center / contain no-repeat; }
    .hd:has(.lvb) .kpt span { display: none; } /* a LEVEL N badge there too: only the emblem fits */
    .kb { position: relative; flex: none; width: 58px; height: 58px; }
    .kb > span { position: absolute; inset: 0; }
    .kb .ic { -webkit-mask: url("${XP_PLUS}") center / contain no-repeat; mask: url("${XP_PLUS}") center / contain no-repeat; }
    .kb .hf { -webkit-mask: url("${XP_HEPT}") center / contain no-repeat; mask: url("${XP_HEPT}") center / contain no-repeat;
      background: linear-gradient(0deg, color-mix(in srgb, var(--xc) 85%, transparent), color-mix(in srgb, var(--xc) 45%, transparent)); }
    .kb .bg { background: rgba(255,255,255,.22); }
    .kb .fg { background: #fff; filter: drop-shadow(0 0 5px var(--xc)); }
    .kb .hf, .kb .fg { clip-path: inset(calc(100% - var(--f, 0%)) 0 0 0); }
    .kb .kfl { background: #fff; opacity: 0; -webkit-mask: url("${XP_HEPT}") center / contain no-repeat; mask: url("${XP_HEPT}") center / contain no-repeat; }
    .kb .kfl.go { animation: flash .7s ease-out; }
    .kb.on { filter: drop-shadow(0 0 14px color-mix(in srgb, var(--xc) 70%, transparent)); }
    .kb.on.pop { animation: kbpop .6s cubic-bezier(.2,1.6,.3,1); }
    @keyframes kbpop { 0% { transform: scale(1); } 35% { transform: scale(1.22); } 100% { transform: scale(1); } }
    .kt { text-align: left; opacity: 0; }
    .kt.on { opacity: 1; }
    .kn { display: inline-block; font: 900 36px/1 Oxanium, "Segoe UI", system-ui, sans-serif; letter-spacing: .22em;
      background: linear-gradient(100deg, var(--xc) 0%, var(--xc) 30%, #fff 48%, #fde68a 52%, var(--xc) 70%, var(--xc) 100%) 100% 0 / 250% 100%;
      -webkit-background-clip: text; background-clip: text; color: transparent; filter: drop-shadow(0 0 12px color-mix(in srgb, var(--xc) 55%, transparent)); }
    .kt.on .kn { animation: stamp .6s cubic-bezier(.2,1.4,.3,1) both, sweep 3s .8s ease-in-out infinite; }
    .kt.on.still .kn { animation: sweep 3s ease-in-out infinite; }
    .ks { margin-top: 6px; font: 700 11px/1 Oxanium, "Segoe UI", system-ui, sans-serif; letter-spacing: .18em; text-transform: uppercase; color: #d4d4d8; }
    .ks b { color: var(--xc); font-weight: 800; }
    .kt.on .ks { animation: fadeup .5s .45s both; }
    .kt.on.still .ks { animation: none; }
    .kpm.max .kn, .kpm.max .ks b { background: linear-gradient(100deg, #22d3ee, #8847ff, #d32ce6, #eb4b4b, #e4ae39, #22d3ee) 100% 0 / 250% 100%;
      -webkit-background-clip: text; background-clip: text; color: transparent; }
    .kpm.max .hf { background: linear-gradient(180deg, #22d3eecc, #8847ffcc, #e4ae39cc); }
    .c.kprim { border: 1.5px solid transparent; animation: rin .42s cubic-bezier(.2,.9,.25,1.15) both, rimspin 5s linear infinite;
      background: linear-gradient(180deg, #17181f, #111218) padding-box,
        conic-gradient(from var(--kee-a, 0deg), var(--xc), #fff 8%, color-mix(in srgb, var(--xc) 18%, transparent) 25%, #fde68a 50%, color-mix(in srgb, var(--xc) 18%, transparent) 75%, var(--xc)) border-box;
      box-shadow: 0 0 26px -4px color-mix(in srgb, var(--xc) 45%, transparent); }
    .c.kprim.kpmax { background: linear-gradient(180deg, #17181f, #111218) padding-box,
        conic-gradient(from var(--kee-a, 0deg), #22d3ee, #8847ff, #d32ce6, #eb4b4b, #e4ae39, #22d3ee) border-box; }
    @media (prefers-reduced-motion: reduce) { .c, .c.out, .v.tick, .v.done, .hx.up, .d, .ring, .sh, .hx.land, .lvb, .fl.go, .swp.go, .c.cel .uw, .c.cel .us, .c.rim, .sp i, .lbr .rn, .lbr .rd, .lbr .rd .ci svg, .lbr .t10, .xpr .xl.up, .xpr .xn, .xpr .xd, .kt.on .kn, .kt.on .ks, .kb.on.pop, .kb .kfl.go, .c.kprim { animation: none; } .sh, .ring { display: none; } .c.cel .us { opacity: 1; } }`;
  const signed = (n) => `${n > 0 ? "+" : n < 0 ? "−" : "±"}${Math.abs(n).toLocaleString()}`;
  const TONE_UP = "#4ade80", TONE_DOWN = "#f87171";
  const onQueuePage = () => !!document.querySelector("dl.queue-stats");

  let ultEver = {}; // steam ID -> true once that account's real Elo has reached Ultimate (seen here)
  chrome.storage.local.get({ [RES_KEY]: null, ultEver: {}, [RANK_KEY]: null }, (v) => { lastResult = v[RES_KEY]; ultEver = v.ultEver || {}; rankSnap = rankSnap || v[RANK_KEY]; });
  try { CSS.registerProperty({ name: "--kee-a", syntax: "<angle>", inherits: false, initialValue: "0deg" }); } catch { /* already, or not supported: the rim just doesn't spin */ }
  chrome.storage.onChanged.addListener((c, area) => {
    if (area !== "local" || !alive()) return;
    if (c[RES_KEY]) {
      const r = c[RES_KEY].newValue || null;
      lastResult = r;
      // Another tab got the form: count it here too.
      if (r && r.fs !== "wait") for (const v of resultViews) if (v.k === r.k) { resultViews.delete(v); r.fs === "ok" ? v.form?.set(r.ft, 1300) : v.form?.gone(); v.done?.(); }
      // ... and the leaderboard places.
      if (r && r.lb && r.lb !== "wait") for (const v of rankViews) if (v.k === r.k) { rankViews.delete(v); v.set(r); }
      // ... and the XP.
      if (r && r.xs && r.xs !== "wait") for (const v of xpViews) if (v.k === r.k) { xpViews.delete(v); v.set(r); }
      // ... and the Karasu+ moment, if another tab found it and hasn't shown it.
      if (r?.kp && !r.kpDone && !c[RES_KEY].oldValue?.kp) kpShow();
    }
    if (c[RANK_KEY]) rankSnap = c[RANK_KEY].newValue || null;
    if (c.xpMine) xpMine = c.xpMine.newValue || null; // your XP level seen by another tab
    // A new game in the session cache (the way in when the sidebar is hidden).
    if (c.sessionCache) {
      const o = c.sessionCache.oldValue, n = c.sessionCache.newValue;
      const g = n?.games?.[0];
      if (!o || !g || String(o.steam) !== String(n.steam) || o.games?.[0]?.id === g.id || o.games?.some((x) => x.id === g.id)) return;
      if (String(n.steam) !== String(settings.mySteam || "")) return;
      const from = g.pre ?? g.post - g.d, to = g.post ?? g.pre + g.d;
      if (Number.isFinite(from) && Number.isFinite(to)) newResult(from, to, g.id);
    }
  });
  const saveResult = () => save("local", { [RES_KEY]: lastResult });

  function eloMoved(from, to) { newResult(from, to, null); }
  function newResult(from, to, id) {
    const d = to - from;
    if (!d || Math.abs(d) > RES_MAX) return;
    const now = Date.now();
    const r = lastResult;
    // The same game, seen again (the cache after the sidebar, or another tab).
    if (r && now - r.at < 30 * 60e3 && ((id && r.id === id) || (r.from === from && r.to === to))) {
      if (id && !r.id) { r.id = id; saveResult(); }
      return;
    }
    const steam = settings.mySteam && !noApi() ? String(settings.mySteam) : null; // null: no places, form or XP to wait for
    const prior = steam ? lbCache?.[steam] : null;
    const ff = prior && prior.r != null ? Math.max(0, Math.round(M.formElo(from, prior.r, prior.n))) : null;
    // A level-up: "ult" the first time your real Elo reaches Ultimate, "back" after that, "level" below it.
    const lf = M.level(from), lt = M.level(to);
    let cel = null;
    if (lt.min > lf.min) {
      if (lt.next) cel = "level";
      else { cel = steam && ultEver[steam] ? "back" : "ult"; if (steam) { ultEver[steam] = true; save("local", { ultEver }); } }
    }
    // Your places before the game: the last ones seen at the old Elo, if that was in the last 90 minutes.
    const snap = steam && rankSnap && String(rankSnap.steam) === steam ? rankSnap : null;
    const pre = snap && snap.elo === from && now - snap.at < 90 * 60e3 ? snap : null;
    // Your XP before the game (v7.0.1): the last level seen this year, for the Karasu+ moment, and the XP itself when it was seen
    // in the last 3 hours, for what this game brought.
    const xm0 = steam && xpMine && String(xpMine.steam) === steam && xpMine.y === new Date().getFullYear() ? xpMine : null;
    const xf = xm0 ? xm0.lv : null, x0 = xm0?.xp != null && now - xm0.at < 3 * 3600e3 ? xm0.xp : null;
    lastResult = { k: String(now), from, to, at: now, id, ff, ft: null, fs: ff === null ? "none" : "wait", cel, floatDone: false, queueDone: false, closed: false,
      gf: pre?.g ?? null, gt: null, lb: steam ? "wait" : "none", xf, kp: null, kpDone: false,
      xs: steam && feat("featXp") ? "wait" : "none", xp: null, x0 };
    saveResult();
    if (steam) resultAsk(steam, lastResult.k, [8000, 50000, 95000]);
    presentResult();
  }

  // Show it on the queue page's Last match strip. The floating card at the bottom of other pages
  // was removed in v5.1.0 (Miroslav's request).
  function presentResult() {
    const r = lastResult;
    if (!r || r.closed) return;
    if (onQueuePage()) decorateQueue();
  }

  // One row: "ELO  [hex] 1,482 → counts → 1,500  [+18]". onLevel(lv, prev) runs when the count
  // climbs into a new level (after the ring / shatter on the hex).
  const ULT_CYAN = "#22d3ee";
  function resultRow(label, start, onLevel) {
    const row = h("div", "r");
    const v = h("span", "v");
    const hx = h("span", "hx");
    const num = h("span", "", start.toLocaleString());
    v.append(hx, num);
    const d = h("span", "d wait", "···");
    row.append(h("span", "l", label), v, d);
    if (TIPS["result " + label]) row.title = TIPS["result " + label];
    let cur = null, quiet = false;
    const paint = (n) => {
      const lv = M.level(n);
      if (!cur || lv.label !== cur.label) {
        const prev = cur;
        cur = lv;
        hx.replaceChildren(hexSvg(lv, 22));
        hx.style.setProperty("--lc", lv.color);
        v.style.setProperty("--lc", lv.color); // the number lands in its level's colour (v3.4.6, Miroslav)
        hx.title = lv.label;
        if (prev && !quiet) {
          hx.classList.remove("up", "land"); void hx.offsetWidth;
          if (lv.min > prev.min && !lv.next) { hx.classList.add("land"); shatter(hx, prev.color); burst(hx, ULT_CYAN, true); }
          else { hx.classList.add("up"); if (lv.min > prev.min) burst(hx, lv.color, false); }
          if (lv.min > prev.min) onLevel?.(lv, prev);
        }
      }
      num.textContent = Math.round(n).toLocaleString();
    };
    paint(start);
    const pill = (diff) => {
      d.className = "d";
      d.style.setProperty("--dc", diff > 0 ? TONE_UP : diff < 0 ? TONE_DOWN : "#8a8b96");
      d.textContent = signed(diff);
    };
    return {
      el: row,
      // Jump straight to the end (already counted elsewhere).
      final(to) { pill(to - start); quiet = true; paint(to); quiet = false; d.style.animation = "none"; },
      // Count to `to` in `ms` (eased), or along sched ({ val(e), total, tick(e) }) for the Ultimate moment.
      set(to, ms, sched) {
        const diff = to - start;
        pill(diff);
        if (!diff) return;
        v.style.setProperty("--nc", diff > 0 ? TONE_UP : TONE_DOWN); // tinted while it counts, level colour once landed
        const t0 = performance.now() + 450; // once the card has slid in and the change has popped in
        let shown = start;
        const ease = (x) => 1 - Math.pow(1 - x, 3);
        const step = () => {
          if (!row.isConnected) return;
          const e = Math.max(0, performance.now() - t0);
          const x = Math.min(1, e / (sched ? sched.total : ms));
          const n = Math.round(sched ? sched.val(e) : start + diff * ease(x));
          sched?.tick?.(e);
          if (n !== shown) { shown = n; paint(n); v.classList.remove("tick"); void v.offsetWidth; v.classList.add("tick"); }
          if (x < 1) requestAnimationFrame(step);
          else { v.classList.remove("tick"); v.classList.add("done"); v.style.removeProperty("--nc"); }
        };
        requestAnimationFrame(step);
      },
      gone() { row.classList.add("gone"); d.className = "d"; d.style.setProperty("--dc", "#8a8b96"); d.textContent = "—"; d.title = "Karasu hasn't recorded this game's HLTV yet"; },
    };
  }
  function burst(hx, color, big) {
    const r = h("span", big ? "ring big" : "ring");
    r.style.setProperty("--rc", color);
    hx.append(r);
    setTimeout(() => r.remove(), 1200);
  }
  function shatter(hx, color) {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.random() * 0.5, dist = 26 + Math.random() * 18;
      const sh = h("span", "sh");
      sh.style.setProperty("--sc", color);
      sh.style.setProperty("--dx", `${Math.cos(a) * dist}px`);
      sh.style.setProperty("--dy", `${Math.sin(a) * dist}px`);
      sh.style.setProperty("--r", `${Math.round(Math.random() * 540 - 270)}deg`);
      hx.append(sh);
      setTimeout(() => sh.remove(), 900);
    }
  }
  // "LEVEL 6" / "★ ULTIMATE" badge in the card's title.
  function levelBadge(t, lv, text) {
    t.querySelector(".lvb")?.remove();
    const b = h("span", "lvb", text || lv.label.toUpperCase());
    b.style.setProperty("--bc", lv.next ? lv.color : ULT_CYAN);
    t.append(b);
  }

  // The Ultimate count: quick up to 30 below 4,500, then one point at a time, slowing, while the
  // charge line fills; a beat on 4,500 (the hit), then on to the final Elo.
  function ultSchedule(from, to) {
    const T = M.levels[0][0], pre = Math.max(from, T - 30);
    const dA = pre > from ? 1000 : 0;
    const ticks = [];
    let t = dA;
    const n = T - 1 - pre;
    for (let i = 1; i <= n; i++) { t += 55 + 115 * Math.pow(i / n, 1.6); ticks.push(t); }
    const hitAt = t + 200, holdEnd = hitAt + 700, dC = to > T ? 700 : 0;
    const io = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
    return {
      hitAt, total: holdEnd + dC, dA,
      val(e) {
        if (e < dA) return from + (pre - from) * io(e / dA);
        if (e < hitAt) { let k = 0; while (k < ticks.length && ticks[k] <= e) k++; return pre + k; }
        if (e < holdEnd || !dC) return T;
        return T + (to - T) * (1 - Math.pow(1 - Math.min(1, (e - holdEnd) / dC), 3));
      },
    };
  }

  // The card's content for a result; animate = count now, else show the end values.
  // wide = the queue page strip, which plays the full Ultimate moment.
  function resultBox(r, label, animate, onDone, wide) {
    const d = r.to - r.from;
    const c = h("div", "c");
    c.style.setProperty("--tone", d > 0 ? TONE_UP : TONE_DOWN);
    const hd = h("div", "hd");
    const t = h("span", "");
    t.append(`${label} · `, h("b", "", d > 0 ? "Win" : "Loss"));
    const x = h("button", "x", "×");
    x.title = "Close";
    hd.append(t, x);
    const ultMoment = wide && (r.cel === "ult" || r.cel === "back");
    const fx = { c, t, onUlt: null };
    const elo = resultRow("ELO", r.from, (lv) => {
      if (!lv.next) { if (fx.onUlt) fx.onUlt(); else levelBadge(t, lv, "★ ULTIMATE"); }
      else levelBadge(t, lv);
    });
    c.append(hd, elo.el);
    let form = null;
    if (r.ff !== null && r.ff !== undefined) {
      form = resultRow("FORM", r.ff, (lv) => {
        // Form reaching Ultimate (your real Elo didn't): the star and a cyan sweep, no takeover.
        if (!lv.next && !ultMoment) { const s = h("div", "swp"); c.append(s); void s.offsetWidth; s.classList.add("go"); setTimeout(() => s.remove(), 1300); }
      });
      c.append(form.el);
    }
    if (!animate) c.classList.add("still");
    if (r.cel && !animate) {
      const lt = M.level(r.to);
      levelBadge(t, lt, lt.next ? null : r.cel === "back" ? "★ BACK TO ULTIMATE" : "★ ULTIMATE");
    }
    let sched = null;
    if (ultMoment && animate) { sched = ultSchedule(r.from, r.to); fx.sched = sched; }
    if (animate) elo.set(r.to, wide ? QUEUE_COUNT_MS : 1300, sched); else elo.final(r.to);
    // Form waits until the Elo has had its moment.
    const formAfter = sched ? sched.total + 400 : 0;
    const formSet = (to) => (formAfter ? setTimeout(() => form.set(to, 1300), formAfter) : form.set(to, 1300));
    let formDone = !form || r.fs !== "wait";
    // Leaderboard change (queue strip only, v4.6.6): counts place by place once the Elo and the form have landed.
    const ranks = wide && r.lb && r.lb !== "none" ? rankRow(r) : null;
    const t0 = performance.now();
    const eloAt = animate ? t0 + 450 + (sched ? sched.total : QUEUE_COUNT_MS) : t0;
    let formAt = !form || r.fs !== "wait" ? (form && r.fs === "ok" && animate ? t0 + formAfter + 450 + 1300 : t0) : null;
    const kick = () => {
      if (!ranks || ranks.started) return;
      if (formAt === null && performance.now() < eloAt + 3000) return; // the form is late: don't hold the places for it
      ranks.start(Math.max(eloAt, formAt ?? 0) + 250, animate);
    };
    // Your XP (v8.0.2, Miroslav) shares the leaderboard's line, so the strip stays as low as it was.
    const xpr = wide ? xpRow(r, eloAt, animate) : null;
    if (xpr) { const ln = h("div", "ln"); if (ranks) ln.append(ranks.el); ln.append(xpr); c.append(ln); c.classList.add("lbx");
      if (ranks) new ResizeObserver(() => ln.classList.toggle("two", ranks.el.isConnected && xpr.isConnected && xpr.offsetTop > ranks.el.offsetTop + 8)).observe(ln); }
    if (ranks) { if (!xpr) c.append(ranks.el); c.classList.add("lbx"); if (formAt === null) setTimeout(kick, eloAt + 3000 - t0); }
    if (form) {
      if (r.fs === "ok") animate ? formSet(r.ft) : form.final(r.ft);
      else if (r.fs === "none") form.gone();
      else resultViews.add({ k: r.k, form: { set: (to) => { formAt = performance.now() + formAfter + 450 + 1300; formSet(to); kick(); },
        gone: () => { formAt = performance.now(); form.gone(); kick(); } }, done: () => onDone?.() });
    }
    kick();
    return { c, x, fx, formDone: () => formDone || !lastResult || lastResult.k !== r.k || lastResult.fs !== "wait" };
  }
  // "LEADERBOARD  GLOBAL #57 ▲3" (v4.6.6; the country place went in v8.0.9, the API doesn't have it). Shows the place before the
  // game until start(at) counts it to the new one, one place at a time (eased when it's a long way).
  function rankRow(r) {
    const row = h("div", "lbr");
    const ns = "http://www.w3.org/2000/svg";
    const pod = document.createElementNS(ns, "svg");
    pod.setAttribute("viewBox", "0 0 16 13"); pod.setAttribute("class", "pod"); pod.setAttribute("aria-hidden", "true");
    for (const d of ["M5.5 1.5h5v11h-5z", "M.7 5.5h4.8v7H.7z", "M10.5 8h4.8v4.5h-4.8z"]) { const p = document.createElementNS(ns, "path"); p.setAttribute("d", d); pod.append(p); }
    row.append(pod, h("span", "lh", "Leaderboard"));
    const part = (label) => {
      const k = h("span", "lk", label);
      const n = h("span", "rn"), d = h("span", "rd");
      return { k, n, d };
    };
    const g = part("Global");
    row.append(g.k, g.n, g.d);
    const fmt = (n) => `#${Math.round(n).toLocaleString()}`;
    const show = (pt, n) => { pt.n.className = "rn"; pt.n.textContent = fmt(n); };
    const wait = (pt) => { pt.n.className = "rn wait"; pt.n.textContent = "#···"; };
    const pill = (pt, from, to) => {
      pt.d.className = from == null ? "rd" : "rd res";
      if (from == null) { pt.d.textContent = ""; return; }
      const up = from - to; // a lower number is a better place
      pt.d.style.setProperty("--dc", up > 0 ? TONE_UP : up < 0 ? TONE_DOWN : "#6b6d78");
      // Up / down: a glowing round badge with an arrow in it (v4.6.9, Miroslav's pick), then the places.
      pt.d.replaceChildren();
      if (up) {
        const ns = "http://www.w3.org/2000/svg";
        const ci = h("span", up > 0 ? "ci" : "ci dn");
        const svg = document.createElementNS(ns, "svg");
        svg.setAttribute("viewBox", "0 0 12 12"); svg.setAttribute("aria-hidden", "true");
        const pth = document.createElementNS(ns, "path"); pth.setAttribute("d", "M6 10V2.5M2.5 6 6 2.5 9.5 6"); svg.append(pth);
        ci.append(svg);
        pt.d.append(ci);
      }
      pt.d.append(up ? Math.abs(up).toLocaleString() : "±0");
      pt.d.title = up > 0 ? `Up ${up} place${up === 1 ? "" : "s"}` : up < 0 ? `Down ${-up} place${up === -1 ? "" : "s"}` : "Same place as before the game";
      void pt.d.offsetWidth; pt.d.classList.add("pop");
    };
    // Before: the old places (or a waiting "#···").
    const before = (pt, from) => { if (from != null) pt.d.className = "rd res"; return from != null ? show(pt, from) : wait(pt); };
    before(g, r.gf);
    const count = (pt, from, to, done) => {
      if (from == null || from === to) { show(pt, to); pt.n.classList.add("done"); pill(pt, from, to); return done(); }
      const steps = Math.abs(to - from), ms = Math.min(1600, Math.max(500, steps * 140));
      const t0 = performance.now();
      let shown = from;
      const step = () => {
        if (!row.isConnected) return;
        const x = Math.min(1, (performance.now() - t0) / ms);
        const n = Math.round(from + (to - from) * (steps > 12 ? 1 - Math.pow(1 - x, 3) : x));
        if (n !== shown) { shown = n; show(pt, n); void pt.n.offsetWidth; pt.n.classList.add("tick"); }
        if (x < 1) requestAnimationFrame(step);
        else { show(pt, to); pt.n.classList.add("done"); pill(pt, from, to); setTimeout(done, 150); }
      };
      requestAnimationFrame(step);
    };
    // Top 10: the crown pill while you're in it; the gold rim + glow when this game took you in.
    const top10 = (x, pop) => {
      if (x.gt > 10) return;
      const three = x.gt <= 3;
      const t = h("span", `t10${three ? " t3" : ""}${pop ? " pop" : ""}`);
      t.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 18h18l-1.6-10-4.6 4.2L12 5l-2.8 7.2L4.6 8Z"/></svg>TOP ${three ? 3 : 10}`;
      t.title = `#${x.gt} on the global leaderboard`;
      g.d.after(t);
      // Top 3 (v5.3.1): the Ultimate treatment, cyan place + turning cyan rim + sparks, when this game took you in.
      if (three && x.gf != null && x.gf > 3) {
        row.closest(".c")?.classList.add("rim", "t3rim"); row.closest(".c")?.style.setProperty("--tone", ULT_CYAN); g.n.classList.add("t3g");
        const root = row.getRootNode();
        if (root instanceof ShadowRoot) stripSparks(root, true);
      } else if (x.gf != null && x.gf > 10) { row.closest(".c")?.classList.add("t10rim"); g.n.classList.add("t10g"); }
    };
    let at = null, anim = true, data = r.lb === "ok" ? r : null;
    const run = () => {
      if (!data || at === null) return;
      const x = data;
      data = null;
      if (x.gt == null) { row.remove(); return; }
      if (!anim) { show(g, x.gt); pill(g, x.gf, x.gt); g.d.classList.remove("pop"); top10(x, false); return; }
      const next = () => top10(x, true);
      // Into the top 10 with this game: the full-screen countdown plays the global place instead of the strip.
      const enter = x.gf != null && ((x.gf > 10 && x.gt <= 10) || (x.gf > 3 && x.gt <= 3)) && !calm();
      setTimeout(() => {
        if (!row.isConnected) return;
        if (enter) top10Moment(row, g.n, x.gf, x.gt, () => { show(g, x.gt); g.n.classList.add("done"); pill(g, x.gf, x.gt); setTimeout(next, 150); });
        else count(g, x.gf, x.gt, next);
      }, Math.max(0, at - performance.now()));
    };
    const view = { k: r.k, set(x) { data = x; run(); } };
    if (r.lb === "wait") rankViews.add(view);
    return {
      el: row,
      started: false,
      start(t, animate) { this.started = true; at = t; anim = animate; run(); },
    };
  }
  // "XP  LEVEL 149 [bar] 320 / 600  +450" (v8.0.2, Miroslav): your XP level's own progress, counted from before the
  // game to after it (the bar runs full and starts again at a new level). r.xs: "wait" | "ok" | "none";
  // r.xp = { to, gain }: your XP this year, and what this game brought (null: not known).
  function xpRow(r, eloAt, animate) {
    if (!feat("featXp") || noApi() || (r.xs !== "ok" && !(r.xs === "wait" && Date.now() - r.at < XP_WAIT))) return null;
    const row = h("div", "xpr"), lv = h("span", "xl"), bar = h("span", "xb"), fill = h("i"), n = h("span", "xn wait", "···"), d = h("span", "xd");
    bar.append(fill);
    row.append(h("span", "xk", "XP"), lv, bar, n, d);
    let shown = null;
    const paint = (xp) => {
      const l = Math.min(XP_MAX, Math.floor(xp / XP_STEP)), max = l >= XP_MAX, into = Math.floor(xp - l * XP_STEP);
      row.style.setProperty("--xc", xpColour(l));
      row.classList.toggle("max", max);
      lv.textContent = `Level ${l}`;
      n.textContent = max ? "Max" : `${into} / ${XP_STEP}`;
      fill.style.width = max ? "100%" : `${(into / XP_STEP) * 100}%`;
      if (shown !== null && l > shown) { lv.classList.remove("up"); void lv.offsetWidth; lv.classList.add("up"); }
      shown = l;
    };
    const set = (cur, anim) => {
      const x = cur.xp;
      if (cur.xs !== "ok" || !x) { row.remove(); return; }
      n.className = "xn";
      const from = x.gain ? x.to - x.gain : x.to;
      const l = Math.min(XP_MAX, Math.floor(x.to / XP_STEP));
      row.title = [x.gain ? `This game: +${x.gain.toLocaleString()} XP, missions and daily streak included` : "Your XP level",
        l < XP_MAX ? `${((l + 1) * XP_STEP - x.to).toLocaleString()} XP to level ${l + 1}` : "Level 1000: the top of this year"].join("\n");
      const pill = () => { if (x.gain) { d.textContent = `+${x.gain.toLocaleString()}`; if (anim) d.classList.add("pop"); } };
      if (!anim || !x.gain || calm()) { paint(x.to); pill(); return; }
      paint(from);
      const ms = Math.min(2600, 900 + 500 * (l - Math.floor(from / XP_STEP)));
      setTimeout(() => {
        pill();
        const t0 = performance.now();
        const step = () => {
          if (!row.isConnected) return;
          const t = Math.min(1, (performance.now() - t0) / ms);
          paint(from + x.gain * (1 - Math.pow(1 - t, 3)));
          if (t < 1) requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      }, Math.max(0, eloAt + 250 - performance.now()));
    };
    if (r.xs === "ok") set(r, animate);
    else xpViews.add({ k: r.k, set: (cur) => set(cur, true) });
    return row;
  }
  function resultHost(attr, val) {
    const host = document.createElement("div");
    host.setAttribute(attr, val);
    host.setAttribute("role", "status");
    const root = host.attachShadow({ mode: "open" });
    const style = document.createElement("style");
    style.textContent = RES_CSS;
    root.append(style);
    return { host, root };
  }

  // The queue page strip, under the stat bar (decorateQueue calls this).
  function resultShows() { return !!lastResult && !lastResult.closed && Date.now() - lastResult.at < RES_QUEUE_FOR; }
  function decorateResult(bar) {
    const r = lastResult;
    const want = resultShows() ? r.k : null;
    let host = document.querySelector(`[${QBOX}="result"]`);
    if (host && host.dataset.key !== want) { host.remove(); host = null; }
    if (!want) return;
    if (!host) {
      const animate = !r.queueDone;
      const made = resultHost(QBOX, "result");
      host = made.host;
      host.classList.add("wide");
      host.dataset.key = want;
      const box = resultBox(r, "Last match", animate, null, true);
      made.root.append(box.c);
      box.x.textContent = "HIDE"; // a word on the strip (v3.4.8, Miroslav); the floating card keeps its ×
      box.x.title = "Hide until your next game";
      // Share card (v7.4.2, share.js): copies a picture of the game, to paste into Discord.
      if (globalThis.KeeShare && !noApi()) {
        const sh = h("button", "x shb", "SHARE");
        sh.title = "Copies a picture of this match with your team's stats, to paste into Discord";
        sh.addEventListener("click", () => { const cur = lastResult?.k === r.k ? lastResult : r; globalThis.KeeShare.open(cur.id ? { id: cur.id } : { elo: cur.to }); });
        box.c.append(sh);
        box.c.classList.add("shr");
      }
      box.x.addEventListener("click", () => { if (lastResult?.k === r.k) { lastResult.closed = true; saveResult(); } host.remove(); decorateQueue(); });
      if (r.cel === "ult" || r.cel === "back") ultimateMoment(made.root, box, r, animate, host);
      resultResume(r);
      host._kee = { root: made.root, box, t0: performance.now(), r };
      if (r.kp) {
        // Drawn in a background tab: it plays when you come back to it.
        if (!r.kpDone && document.hidden) document.addEventListener("visibilitychange", kpShow, { once: true });
        else {
          const play = !r.kpDone;
          if (play) { r.kpDone = true; saveResult(); }
          karasuPlusMoment(host, play);
        }
      }
      if (animate) {
        r.queueDone = true; r.floatDone = true; saveResult();
        ladderAnim = { k: r.k, from: r.from, to: r.to, t0: performance.now(), sched: box.fx.sched || null };
      }
    }
    if (host.previousElementSibling !== bar) bar.after(host);
  }

  // ---------- Session card, in Karasu's left sidebar (v5.9.2; a strip across the page bottom v4.7.0–v5.9.1,
  // a floating card at the bottom right v3.9.3–v4.6.9) ----------
  // Your current session (games started less than 3 hours apart, from session.js's cache), or your
  // last one when you're not playing. A card sits in Karasu's left sidebar just above your profile
  // block (a gap element in the sidebar footer keeps its room, the card itself floats over it so it
  // never gets caught in the sidebar's stacking): a green / red / grey band with the net Elo and a
  // mini graph, then W–L, HLTV, the last results, DETAILS, and a bar to your next level along the bottom edge. Hovering the cyan
  // DETAILS button (or focusing / clicking it) opens the wide panel to the right of the sidebar with every stat,
  // the Elo graphs, the tilt warning, best / worst game and the games list; it stays open
  // only while you're over it (v5.9.3: no pinning). With the sidebar hidden or
  // collapsed the card floats at the bottom left instead, just right of the icon rail (v5.9.6). × closes the card in this tab until your
  // next game (sessionStorage), and leaves the Session tracker switch alone.
  // Switches: featSession (the whole card), featTilt (the warning).
  const SWBOX = "data-kee-session";
  const SW_PIN = "sessionBarPin";
  const SW_LIVE = "liveMatch"; // v4.8.0: { id, at, map, win, winLo, winHi, loss, lossLo, lossHi, chance, hot, rating } from the match room
  // The live match, if it's still going: written less than 2 h ago and not yet in your games.
  const swLive = (c) => {
    const m = swLiveM;
    if (!m || Date.now() - m.at > 2 * 3600e3) return null;
    if (c?.games?.some((g) => g.id === m.id)) return null;
    return m;
  };
  const SW_GAP = "data-kee-session-gap"; // the room kept for the card in the sidebar footer
  const SW_SHUT = "keeSessionClosed"; // sessionStorage: the last game id of the session you closed
  let swWatched = null;
  const swRO = new ResizeObserver(() => { if (swHost) requestAnimationFrame(placeSession); });
  let swCache = null, swPin = false, swOpen = false, swHost = null, swKey = "", swT = 0;
  // v5.9.3 (Miroslav): DETAILS no longer pins the panel open; an old saved pin is cleared, so swPin stays false.
  chrome.storage.local.get({ sessionCache: null, [SW_PIN]: false, [SW_LIVE]: null }, (v) => { swCache = v.sessionCache; swLiveM = v[SW_LIVE]; if (v[SW_PIN]) chrome.storage.local.remove(SW_PIN); if (alive()) decorateSession(); });
  chrome.storage.onChanged.addListener((c, area) => {
    if (area !== "local" || !alive()) return;
    if (c.sessionCache) swCache = c.sessionCache.newValue || null;
    if (c[SW_LIVE]) swLiveM = c[SW_LIVE].newValue || null;
    if (c.sessionCache || c[SW_LIVE]) decorateSession();
  });
  setInterval(() => { if (alive() && swHost) decorateSession(); }, 60e3); // "live" ends 3 h after your last game
  addEventListener("resize", () => { if (swHost) placeSession(); });

  const SW_CSS = `
    :host { all: initial; position: fixed; left: 16px; bottom: 16px; width: 220px; z-index: 39; display: block; /* over the page, under Karasu's chat dock (40), dialogs and drawers (50) */
      font-family: Oxanium, "Segoe UI", Inter, system-ui, sans-serif; color: #e7e7ea; font-variant-numeric: tabular-nums; }
    * { box-sizing: border-box; }
    button { all: unset; cursor: pointer; }
    .pos { color: #4ade80; } .neg { color: #f87171; } .mu { color: #62636e; }
    .hl-bad { color: #f87171; } .hl-low { color: #fb7a3c; } .hl-mid { color: #fff; } .hl-good { color: #4ade80; }
    .hl-gold { width: fit-content; color: #fbbf24; -webkit-text-fill-color: transparent;
      background: linear-gradient(90deg, #fbbf24, #fff7d6, #fbbf24) 0 0 / 200% 100%; -webkit-background-clip: text; background-clip: text; }
    .hl-ult { width: fit-content; color: #22d3ee; -webkit-text-fill-color: transparent; filter: drop-shadow(0 0 1.5px rgba(34, 211, 238, .55));
      background: linear-gradient(90deg, #06b6d4 0%, #22d3ee 30%, #a5f3fc 50%, #22d3ee 70%, #06b6d4 100%) 0 0 / 100% 100%; -webkit-background-clip: text; background-clip: text; }
    .rt.hl-gold, .rt.hl-ult { justify-self: end; }
    .live { width: 6px; height: 6px; border-radius: 50%; background: #38bdf8; box-shadow: 0 0 6px #38bdf8; flex: none; animation: pulse 1.8s ease-in-out infinite; }
    @keyframes pulse { 50% { opacity: .35; } }
    :host(.open), :host(.peek) { z-index: 2147482990; }
    /* Sidebar collapsed or hidden (v7.8.2): a small tile with the net Elo, so nothing of the page is
       covered; the card slides out next to it on hover, focus or tap. */
    .mn { display: none; }
    :host(.mini) .mn { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; width: 100%; height: 38px; border-radius: 8px;
      border: 1px solid #262833; background: linear-gradient(180deg, #2a2d38, #1a1b22); font: 800 12px/1 Oxanium, "Segoe UI", system-ui, sans-serif; letter-spacing: -.02em; }
    :host(.mini) .mn.up { background: linear-gradient(180deg, #14532d, #0f2a1c); } :host(.mini) .mn.dn { background: linear-gradient(180deg, #7f1d1d, #2a1212); }
    .mn small { font-size: 8px; font-weight: 700; letter-spacing: .1em; color: #a1a1aa; }
    .mn:focus-visible { outline: 2px solid #67e8f9; outline-offset: 1px; }
    :host(.mini) .cd { position: absolute; left: calc(100% + 8px); bottom: 0; width: 220px; opacity: 0; visibility: hidden; transform: translateX(-6px); transition: opacity .15s, transform .15s, visibility 0s .15s; }
    :host(.mini.peek) .cd, :host(.mini.open) .cd { opacity: 1; visibility: visible; transform: none; transition: opacity .15s, transform .15s; }
    :host(.mini) .dw { left: calc(100% + 240px); }
    /* The card (v5.9.2, Miroslav's pick "A"): a band coloured by the net Elo, then the numbers. */
    .cd { border-radius: 10px; background: #16171e; border: 1px solid #262833; overflow: hidden; box-shadow: 0 8px 24px rgba(0,0,0,.35);
      font: 600 12px/1.2 Oxanium, "Segoe UI", system-ui, sans-serif; }
    .band { --lc: #a1a1aa; display: flex; align-items: center; gap: 8px; padding: 5px 6px 5px 10px; background: linear-gradient(180deg, #2a2d38, #1a1b22); }
    .band.up { --lc: #86efac; background: linear-gradient(180deg, #14532d, #0f2a1c); }
    .band.dn { --lc: #fca5a5; background: linear-gradient(180deg, #7f1d1d, #2a1212); }
    .bn { display: flex; flex-direction: column; line-height: 1.05; min-width: 0; }
    .bk { display: flex; align-items: center; gap: 5px; font-size: 9px; font-weight: 700; letter-spacing: .14em; text-transform: uppercase; color: var(--lc); white-space: nowrap; }
    .bn .bv { display: flex; align-items: baseline; gap: 4px; } .bn b { font-size: 20px; font-weight: 800; }
    .bn .bu { font-size: 9px; font-weight: 700; letter-spacing: .14em; color: var(--lc); }
    .bs { margin-left: auto; display: flex; align-items: center; gap: 4px; flex: none; }
    .x { display: grid; place-items: center; width: 18px; height: 18px; border-radius: 5px; color: var(--lc); opacity: .8; }
    .x:hover, .x:focus-visible { opacity: 1; color: #fff; background: rgba(255,255,255,.14); }
    .x svg { width: 9px; height: 9px; }
    .spk { width: 58px; height: 20px; flex: none; overflow: visible; }
    .spk polyline { fill: none; stroke-width: 1.8; stroke-linejoin: round; stroke-linecap: round; vector-effect: non-scaling-stroke; }
    .bd { display: flex; flex-direction: column; gap: 5px; padding: 6px 10px 8px; }
    .r1 { display: flex; align-items: center; gap: 8px; white-space: nowrap; } .r1 .sq { margin-left: auto; }
    .u { font-size: 9.5px; color: #8a8b96; letter-spacing: .1em; margin-left: 3px; font-weight: 700; }
    .r2 { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
    .lk { font-size: 9px; letter-spacing: .14em; text-transform: uppercase; color: #8a8b96; font-weight: 700; }
    .sq { display: flex; gap: 3px; } .sq i { width: 7px; height: 7px; border-radius: 2px; background: #4ade80; } .sq i.l { background: #f87171; }
    .lv { height: 4px; background: #22242d; overflow: hidden; } .lv i { display: block; height: 100%; border-radius: 0 2px 2px 0; }
    .tw { display: flex; align-items: center; gap: 5px; padding: 2px 6px; border-radius: 5px; color: #fca5a5;
      background: rgba(248,113,113,.12); border: 1px solid rgba(248,113,113,.4); font-size: 9.5px; font-weight: 700; letter-spacing: .1em; }
    .tw svg { width: 11px; height: 11px; color: #f87171; flex: none; }
    /* v5.9.2 (Miroslav): the win-streak bonus sits in the seam between the band and the card, a soft
       fade from the band colour to the card's, in gold text with a slow shimmer. */
    .wsb { --bb: #1a1b22; display: flex; align-items: center; justify-content: center; gap: 5px; padding: 3px 8px 2px;
      background: linear-gradient(180deg, var(--bb), #16171e); font-size: 9.5px; font-weight: 800; letter-spacing: .12em; text-transform: uppercase; white-space: nowrap; }
    .wsb.up { --bb: #0f2a1c; } .wsb.dn { --bb: #2a1212; }
    .wsb span { color: #fbbf24; -webkit-text-fill-color: transparent; background: linear-gradient(90deg, #f59e0b, #fde68a, #fbbf24, #f59e0b) 0 0 / 250% 100%;
      -webkit-background-clip: text; background-clip: text; filter: drop-shadow(0 0 6px rgba(251,191,36,.45)); animation: wsShine 3.2s ease-in-out infinite; }
    .wsb.cut span { color: #f87171; -webkit-text-fill-color: currentColor; background: none; animation: none; }
    @keyframes wsShine { 0% { background-position: 100% 0; } 100% { background-position: -150% 0; } }
    /* In a live match the level bar makes way for the match: map, Elo for a win / a loss, win chance. */
    .im { display: flex; flex-direction: column; gap: 3px; padding: 6px 8px; border-radius: 7px; border: 1px solid rgba(248,113,113,.35); background: rgba(248,113,113,.07); font-size: 11px; }
    .im > div { display: flex; align-items: center; gap: 6px; white-space: nowrap; }
    .imd { width: 7px; height: 7px; border-radius: 50%; background: #f87171; box-shadow: 0 0 6px #f87171; animation: pulse 1.2s ease-in-out infinite; flex: none; }
    .imk { font-size: 9px; font-weight: 700; letter-spacing: .12em; text-transform: uppercase; color: #fca5a5; }
    .imm { color: #e7e7ea; margin-left: auto; } .im .u { margin: 0; } .imc { color: #8a8b96; font-size: 10px; } .imh { font-size: 10px; }
    .rng { font-size: 9.5px; opacity: .7; }
    /* DETAILS button, in Ultimate cyan (Miroslav, v5.9.2). Hovering it opens the panel, a click pins it. */
    .det { display: flex; align-items: center; justify-content: center; gap: 6px; height: 20px; border-radius: 5px; color: #cffafe;
      font-size: 10px; font-weight: 800; letter-spacing: .16em; text-transform: uppercase;
      background: rgba(34,211,238,.14); border: 1px solid rgba(34,211,238,.75); box-shadow: 0 0 8px rgba(34,211,238,.35), inset 0 0 6px rgba(34,211,238,.15);
      transition: background .15s, box-shadow .15s, color .15s; }
    .det:hover, .det:focus-visible, :host(.open) .det { color: #fff; background: rgba(34,211,238,.28); box-shadow: 0 0 14px rgba(34,211,238,.6), inset 0 0 6px rgba(34,211,238,.25); }
    .det.on { border-color: #67e8f9; }
    .det svg { width: 10px; height: 10px; transition: transform .2s; }
    :host(.open) .det svg { transform: rotate(180deg); }
    /* The panel: to the right of the card, bottom edges level; left / width / max-height set by placeSession. */
    .dw { position: absolute; left: calc(100% + 12px); bottom: 0; width: 900px; container-type: inline-size; overflow: hidden; opacity: 0;
      transform: translateX(-8px); pointer-events: none; visibility: hidden; transition: opacity .18s, transform .22s cubic-bezier(.2,.9,.25,1), visibility 0s .22s; }
    :host(.open) .dw { overflow-y: auto; opacity: 1; transform: none; pointer-events: auto; visibility: visible; transition: opacity .18s, transform .22s cubic-bezier(.2,.9,.25,1);
      scrollbar-width: thin; scrollbar-color: rgba(56,189,248,.35) transparent; }
    .pn { padding: 13px 16px 12px; border-radius: 12px; background: linear-gradient(180deg, #1a1c24, #121319); border: 1px solid rgba(34,211,238,.4);
      box-shadow: 0 18px 40px rgba(0,0,0,.6), 0 0 14px rgba(34,211,238,.14); }
    .hd { display: flex; align-items: center; gap: 8px; font: 700 10px/1 Oxanium, "Segoe UI", system-ui, sans-serif; letter-spacing: .1em; text-transform: uppercase; white-space: nowrap; }
    .hd .t { color: #38bdf8; text-shadow: 0 0 6px rgba(56,189,248,.45); }
    .hd .ago { margin-left: auto; letter-spacing: .04em; text-transform: none; font-weight: 600; color: #62636e; overflow: hidden; text-overflow: ellipsis; }
    .pin { display: inline-flex; align-items: center; gap: 5px; padding: 4px 8px; border-radius: 6px; color: #8a8b96; border: 1px solid rgba(255,255,255,.1);
      font: 700 9px/1 Oxanium, "Segoe UI", system-ui, sans-serif; letter-spacing: .1em; }
    .pin:hover, .pin:focus-visible { color: #fff; background: rgba(255,255,255,.06); }
    .pin.on { color: #38bdf8; border-color: rgba(56,189,248,.45); background: rgba(56,189,248,.08); }
    .pin svg { width: 10px; height: 10px; }
    .gd { display: grid; grid-template-columns: minmax(290px, 340px) minmax(0, 1fr) minmax(290px, 360px); gap: 12px; margin-top: 11px; align-items: stretch; }
    @container (max-width: 1050px) { .gd { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); } .gd .gc { grid-column: 1 / -1; order: 3; } }
    @container (max-width: 620px) { .gd { grid-template-columns: minmax(0, 1fr); } }
    .st { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; align-content: start; }
    .st > div, .bw > div { padding: 6px 9px; border-radius: 9px; background: rgba(255,255,255,.03); border: 1px solid rgba(255,255,255,.07); min-width: 0; }
    .st b { display: block; font-size: 16px; font-weight: 800; white-space: nowrap; }
    .st b em { font-style: normal; font-size: 10px; font-weight: 700; margin-left: 3px; }
    .st b i { font-style: normal; color: #62636e; margin: 0 2px; }
    .st small, .bw small { display: block; font-size: 9px; letter-spacing: .06em; text-transform: uppercase; color: #8a8b96; font-weight: 700; white-space: nowrap; }
    .gc { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
    .gw { position: relative; flex: 1 1 0; min-height: 104px; border-radius: 9px; background: rgba(255,255,255,.02); border: 1px solid rgba(255,255,255,.07); }
    .gw.gf { flex: .75 1 0; min-height: 80px; }
    .gr { position: absolute; inset: 38px 36px 14px; }
    .gh2 { position: absolute; left: 12px; right: 12px; top: 8px; display: flex; justify-content: space-between; gap: 8px; font-size: 10.5px; color: #7a7b86; white-space: nowrap; }
    .gh2 .k2 { font: 700 9px/1.4 Oxanium, "Segoe UI", system-ui, sans-serif; letter-spacing: .12em; text-transform: uppercase; color: #8a8b96; }
    .gh2 b { font-weight: 800; }
    .gh2 .nx { font-weight: 700; margin-right: 10px; }
    .gr .lvl { stroke-width: 1; stroke-dasharray: 4 4; opacity: .45; vector-effect: non-scaling-stroke; }
    .gr .lvt { position: absolute; left: 4px; transform: translateY(-115%); font: 700 8.5px/1 Oxanium, "Segoe UI", system-ui, sans-serif; letter-spacing: .08em; text-transform: uppercase; opacity: .8; }
    .gr .dt.f { width: 6px; height: 6px; margin: -3px 0 0 -3px; }
    .st > div.hot { border-color: rgba(251,191,36,.45); background: rgba(251,191,36,.06); box-shadow: inset 0 0 12px rgba(251,191,36,.08); }
    .st b em.wsb { display: inline; padding: 0; background: none; border: 0; color: #fbbf24; font-size: 11px; text-shadow: 0 0 8px rgba(251,191,36,.55); margin-left: 5px; }
    .st b em.wsb.cut { color: #f87171; text-shadow: none; }
    .st > div.hot small { color: #fbbf24; opacity: .85; }
    .gr svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
    .gr .ln { fill: none; stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; vector-effect: non-scaling-stroke; }
    .gr .base { stroke: rgba(255,255,255,.18); stroke-dasharray: 3 3; stroke-width: 1; vector-effect: non-scaling-stroke; }
    .gr .tz { fill: rgba(248,113,113,.10); }
    .gr .dvd { stroke: rgba(255,255,255,.10); stroke-width: 1; vector-effect: non-scaling-stroke; }
    .gr .fd { position: absolute; width: 6px; height: 6px; margin: -3px 0 0 -3px; border-radius: 50%; border: 1px solid #121319; }
    .gr .lane { position: absolute; left: 2px; font: 700 8.5px/1 Oxanium, "Segoe UI", system-ui, sans-serif; letter-spacing: .12em; text-transform: uppercase; color: #62636e; }
    .gr .lb { position: absolute; width: 17px; height: 19px; transform: translateY(-50%); }
    .gr .lb.l { left: -25px; } .gr .lb.r { right: -25px; }
    .gr .lb svg { display: block; width: 100%; height: 100%; overflow: visible; font-family: Oxanium, "Segoe UI", system-ui, sans-serif; }
    .gr .lb path { fill: color-mix(in srgb, var(--lc) 18%, #111319); stroke: var(--lc); stroke-width: 3.5; }
    .lg { display: inline-flex; align-items: center; gap: 10px; } .lg i { display: inline-block; width: 14px; height: 0; margin-right: 4px; vertical-align: middle; border-top: 2px solid #4ade80; }
    .lg i.f { border-top: 2px dashed #38bdf8; } .lg .fv { color: #38bdf8; }
    .ws { color: #fbbf24; font-size: 10px; letter-spacing: .1em; text-shadow: 0 0 8px rgba(251,191,36,.55); flex: none; }
    .gr .dt { position: absolute; width: 8px; height: 8px; margin: -4px 0 0 -4px; border-radius: 50%; border: 1.5px solid #121319; }
    .gr .dt.w { background: #4ade80; } .gr .dt.l { background: #f87171; } .gr .dt.s { width: 6px; height: 6px; margin: -3px 0 0 -3px; background: #62636e; }
    .gw .ft { position: absolute; left: 12px; right: 12px; bottom: 6px; display: flex; justify-content: space-between; gap: 8px; font-size: 10px; color: #7a7b86; white-space: nowrap; }
    .rc { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
    .tl { display: flex; gap: 9px; align-items: flex-start; padding: 7px 10px; border-radius: 9px;
      background: linear-gradient(90deg, rgba(248,113,113,.13), rgba(248,113,113,.04)); border: 1px solid rgba(248,113,113,.32); box-shadow: inset 3px 0 0 #f87171; }
    .tl svg { width: 15px; height: 15px; flex: none; margin-top: 1px; color: #f87171; }
    .tl b { display: block; font-size: 11px; color: #fca5a5; letter-spacing: .02em; }
    .tl span { display: block; font-size: 10.5px; color: #c4c4cc; }
    .tl small { display: block; margin-top: 2px; font-size: 10px; color: #8a8b96; }
    .bw { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
    .bw .bst { box-shadow: inset 2px 0 0 #4ade80; } .bw .wst { box-shadow: inset 2px 0 0 #f87171; }
    .bw b { display: block; margin-top: 2px; font-size: 14px; font-weight: 800; }
    .bw span { display: block; margin-top: 1px; font-size: 10px; color: #8a8b96; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .tb { font-size: 11px; }
    .tb .r { display: grid; grid-template-columns: 58px 10px 1fr 36px 34px; align-items: center; gap: 6px; padding: 3px 4px; border-radius: 5px; white-space: nowrap; }
    .tb .r > * { overflow: hidden; text-overflow: ellipsis; }
    .tb .r .rt { text-align: right; }
    .gl .r:nth-child(odd) { background: rgba(255,255,255,.025); }
    .gl { max-height: 128px; overflow-y: auto; scrollbar-width: thin; scrollbar-color: rgba(56,189,248,.35) transparent; margin-top: 3px; }
    .gh .r { padding: 0 4px 4px; border-bottom: 1px solid rgba(56,189,248,.25); border-radius: 0;
      font: 700 9px/1 Oxanium, "Segoe UI", system-ui, sans-serif; letter-spacing: .1em; text-transform: uppercase; color: #38bdf8; }
    .gh .r > :first-child { grid-column: span 2; }
    .gl .wd { width: 8px; height: 8px; border-radius: 2px; } .gl .wd.w { background: #4ade80; } .gl .wd.l { background: #f87171; }
    @media (prefers-reduced-motion: reduce) { .live, .imd, .dw, .wsb span { animation: none; transition: none; } }`;

  const swSvg = (tag, attrs) => {
    const e = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    return e;
  };
  const swTime = (t) => new Date(t).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  const swAgo = (t) => { const m = Math.round((Date.now() - t) / 60e3); return m < 1 ? "just now" : m < 60 ? `${m} min ago` : `${Math.round(m / 60)} h ago`; };
  const swWarn = () => {
    const s = swSvg("svg", { viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", "stroke-width": 1.6, "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" });
    s.append(swSvg("path", { d: "M8 1.8 15 14H1Z" }), swSvg("path", { d: "M8 6.2v3.6M8 11.9v.1" }));
    return s;
  };
  const swYs = (s) => [s.start, ...s.games.map((x) => x.post ?? x.pre + x.d)];

  // The Elo across the session, stretched to whatever room it gets: the lines are a 0–100 SVG drawn
  // with non-scaling strokes, the game dots are HTML placed by percent (so they stay round).
  // Each section is coloured by its direction (rising green, falling red, flat grey; v4.0.1).
  // Pieces of a line from value a to b, split where it crosses a level threshold, each with the level
  // colour of that piece (so the colour changes exactly at e.g. 2,400). [[f0, f1, colour], ...] in 0–1.
  function swPieces(a, b) {
    const cuts = [0, 1];
    for (const [min] of M.levels) if (min > Math.min(a, b) && min < Math.max(a, b)) cuts.push((min - a) / (b - a));
    cuts.sort((x, y) => x - y);
    const out = [];
    for (let k = 1; k < cuts.length; k++) { const m = a + (b - a) * (cuts[k - 1] + cuts[k]) / 2; out.push([cuts[k - 1], cuts[k], M.level(m).color]); }
    return out;
  }

  function swGraph(s, t, fs) {
    // v4.7.6 (Miroslav: "break the elo and form box into two"): the Elo and the form Elo are separate
    // graphs, each in its own box, on its own scale (v4.7.4), in level colours (v4.7.3), with a level
    // badge at each end of the line (v4.7.5). fs given = the form graph, else the Elo graph.
    const form = !!fs;
    const box = h("div", "gr");
    box.setAttribute("role", "img"); box.setAttribute("aria-label", form ? "Form Elo across the session" : "Elo across the session");
    const all = form ? fs : swYs(s);
    const idx = all.map((v, i) => (v === null ? -1 : i)).filter((i) => i >= 0);
    const vs = idx.map((i) => all[i]);
    let lo = Math.min(...vs), hi = Math.max(...vs);
    // Next level within 60: stretch the scale up to it so its line shows.
    const nx = M.level(vs[vs.length - 1]).next;
    if (nx && nx.toGo <= 60) hi = Math.max(hi, nx.at);
    if (hi - lo < 20) { const m = (hi + lo) / 2; lo = m - 10; hi = m + 10; }
    const X = (i) => (i / (all.length - 1)) * 100, Y = (v) => (1 - (v - lo) / (hi - lo)) * 100;
    const g = swSvg("svg", { viewBox: "0 0 100 100", preserveAspectRatio: "none", "aria-hidden": "true" });
    // Each section is in the level colour of the value it reaches, one fill gradient per colour used.
    const defs = swSvg("defs", {});
    const glow = (c) => c.replace("rgb(", "rgba(").replace(")", ",.5)");
    const gid = new Map(), pre = form ? "swF" : "swL";
    const cols = [];
    for (let k = 1; k < idx.length; k++) for (const p of swPieces(vs[k - 1], vs[k])) cols.push(p[2]);
    for (const c of cols) {
      if (gid.has(c)) continue;
      const id = `${pre}${gid.size}`; gid.set(c, id);
      const grad = swSvg("linearGradient", { id, x1: 0, y1: 0, x2: 0, y2: 1 });
      grad.append(swSvg("stop", { offset: 0, "stop-color": c, "stop-opacity": 0.28 }), swSvg("stop", { offset: 1, "stop-color": c, "stop-opacity": 0 }));
      defs.append(grad);
    }
    g.append(defs);
    if (!form) {
      const tn = t ? t.streak : 0;
      if (tn) { const x0 = X(Math.max(0, all.length - 1 - tn)); g.append(swSvg("rect", { class: "tz", x: x0, y: -6, width: 100 - x0 + 1, height: 112 })); }
    }
    g.append(swSvg("line", { class: "base", x1: 0, x2: 100, y1: Y(vs[0]), y2: Y(vs[0]) }));
    // Level lines: every threshold inside the graph (faint, dashed, in that level's colour, labelled).
    const lvLines = [];
    for (const [min, label, rgb] of M.levels) if (min > lo && min < hi) {
      const c = `rgb(${rgb.replace(/ /g, ",")})`;
      g.append(swSvg("line", { class: "lvl", x1: 0, x2: 100, y1: Y(min), y2: Y(min), stroke: c }));
      lvLines.push([min, label, c]);
    }
    // Each game's section split at level thresholds, so the colour changes exactly on the line.
    const seg = (k, draw) => {
      const x0 = X(idx[k - 1]), x1 = X(idx[k]), a = vs[k - 1], b = vs[k];
      for (const [f0, f1, c] of swPieces(a, b)) draw(x0 + (x1 - x0) * f0, x0 + (x1 - x0) * f1, Y(a + (b - a) * f0), Y(a + (b - a) * f1), c);
    };
    for (let k = 1; k < idx.length; k++) seg(k, (xa, xb, ya, yb, c) =>
      g.append(swSvg("path", { d: `M${xa},${ya} L${xb},${yb} L${xb},100 L${xa},100Z`, fill: `url(#${gid.get(c)})` })));
    for (let k = 1; k < idx.length; k++) seg(k, (xa, xb, ya, yb, c) =>
      g.append(swSvg("polyline", { class: "ln", points: `${xa},${ya} ${xb},${yb}`, stroke: c, style: `filter: drop-shadow(0 0 4px ${glow(c)})` })));
    box.append(g);
    for (const [min, label, c] of lvLines) { const l = h("span", "lvt", `${label} · ${min.toLocaleString()}`); l.style.color = c; l.style.top = `${Y(min)}%`; box.append(l); }
    // Level badges at both ends (hexSvg, so the digit is centred).
    const badge = (v, i, side) => {
      const lv = M.level(v), b = h("span", "lb " + side);
      b.style.setProperty("--lc", lv.color); b.style.top = `${Y(v)}%`; b.title = `${lv.label} · ${Math.round(v).toLocaleString()}`;
      b.append(hexSvg(lv, 22)); box.append(b);
    };
    badge(vs[0], idx[0], "l"); badge(vs[vs.length - 1], idx[idx.length - 1], "r");
    const dot = (i, cls, tip, col) => { const d = h("span", "dt " + cls); d.style.left = `${X(i)}%`; d.style.top = `${Y(all[i])}%`; if (col) d.style.background = col; if (tip) d.title = tip; box.append(d); };
    if (form) {
      idx.forEach((i) => dot(i, "f", i ? `Form Elo after game ${i}: ${all[i].toLocaleString()}` : `Form Elo at the start: ${all[i].toLocaleString()}`, M.level(all[i]).color));
    } else {
      dot(0, "s", `Session start · ${s.start.toLocaleString()} Elo`);
      s.games.forEach((x, i) => dot(i + 1, x.win ? "w" : "l",
        `${swTime(x.t)} · ${x.win ? "Win" : "Loss"} ${signed(x.d)} → ${all[i + 1].toLocaleString()} Elo`));
    }
    return box;
  }

  // A tiny line of the Elo for the strip.
  function swSpark(s) {
    const ys = swYs(s);
    let lo = Math.min(...ys), hi = Math.max(...ys);
    if (hi - lo < 20) { const m = (hi + lo) / 2; lo = m - 10; hi = m + 10; }
    const X = (i) => (i / Math.max(1, ys.length - 1)) * 90, Y = (v) => 1 + (1 - (v - lo) / (hi - lo)) * 14;
    const g = swSvg("svg", { class: "spk", viewBox: "0 0 90 16", preserveAspectRatio: "none", "aria-hidden": "true" });
    for (let i = 1; i < ys.length; i++) {
      const a = ys[i - 1], b = ys[i], x0 = X(i - 1), x1 = X(i);
      for (const [f0, f1, c] of swPieces(a, b))
        g.append(swSvg("polyline", { points: `${x0 + (x1 - x0) * f0},${Y(a + (b - a) * f0)} ${x0 + (x1 - x0) * f1},${Y(a + (b - a) * f1)}`, stroke: c }));
    }
    return g;
  }

  // Every stat tile of the drawer: net Elo, W–L, K/D; current streak, longest W / L runs, avg kills.
  function swTiles(s, all) {
    const st = h("div", "st");
    const cell = (b, lbl) => { const d = h("div"); d.append(b, h("small", "", lbl)); if (TIPS[lbl]) d.title = TIPS[lbl]; st.append(d); };
    const wl = h("b", ""); wl.append(h("span", "pos", String(s.w)), h("i", "", "–"), h("span", "neg", String(s.l)));
    cell(h("b", s.net > 0 ? "pos" : s.net < 0 ? "neg" : "", signed(s.net)), "Net Elo");
    cell(wl, "W–L");
    const sg = s.games.filter((g) => g.k !== null && g.k !== undefined);
    const kills = sg.reduce((t, g) => t + g.k, 0), deaths = sg.reduce((t, g) => t + g.x, 0);
    const kd = sg.length && deaths ? kills / deaths : null;
    const ak = sg.length ? kills / sg.length : null;
    cell(h("b", kd === null ? "" : kd >= 1.1 ? "pos" : kd < 0.9 ? "neg" : "", kd === null ? "–" : kd.toFixed(2)), "K/D");
    let bestW = 0, worstL = 0, run = 0, last = null;
    for (const g of s.games) { run = g.win === last ? run + 1 : 1; last = g.win; if (g.win) bestW = Math.max(bestW, run); else worstL = Math.max(worstL, run); }
    // v4.7.6: with Karasu's win-streak bonus on (2+ wins in a row above your team's average), the
    // streak tile says so in amber: "3W 🔥 ×1.2".
    const hot = globalThis.KarasuSession?.hotStreak ? KarasuSession.hotStreak([...all].sort((a, b) => b.t - a.t)) : 0;
    const sb = h("b", last ? "pos" : "neg", `${run}${last ? "W" : "L"}`);
    if (hot >= 2) {
      sb.append(h("em", "wsb", `🔥 ×${hot >= 3 ? "1.2" : "1.15"}`));
      sb.parentTitle = `Win-streak bonus: your next win above your team's average gets ×${hot >= 3 ? "1.20" : "1.15"} Elo`;
    }
    // v7.6.3: with Karasu's loss-streak penalty on (3+ losses in a row below your team's average): "5L ×0.55".
    const cold = globalThis.KarasuSession?.coldStreak ? KarasuSession.coldStreak([...all].sort((a, b) => b.t - a.t)) : 0;
    if (cold >= 3) sb.append(h("em", "wsb cut", `×${M.lossPenalty(cold)}`));
    cell(sb, "Streak");
    if (cold >= 3) st.lastChild.title = `${TIPS.Streak}\nLoss streak: your next win gives only ×${M.lossPenalty(cold)} Elo`;
    if (hot >= 2) { st.lastChild.classList.add("hot"); st.lastChild.title = `${TIPS.Streak}\n${sb.parentTitle}`; }
    const lb = h("b", ""); lb.append(h("span", "pos", `${bestW}W`), h("i", "", "/"), h("span", "neg", `${worstL}L`));
    cell(lb, "Longest");
    cell(h("b", "", ak === null ? "–" : ak.toFixed(1)), "Avg kills");
    return st;
  }

  // Right column: tilt warning, best and worst game by K/D, every game newest first.
  function swRight(s, t) {
    const rc = h("div", "rc");
    if (t) {
      const tl = h("div", "tl"); tl.setAttribute("role", "status");
      const tx = h("div");
      tx.append(h("b", "", "Tilt warning"));
      tx.append(h("span", "", `${t.streak} losses in a row (${signed(t.lost)} Elo)`));
      tx.append(h("small", "", "A short break usually helps more than one more game."));
      tl.append(swWarn(), tx);
      rc.append(tl);
    }
    const kd = (g) => g.k / Math.max(1, g.x), kdCol = (v) => (v >= 1.1 ? "pos" : v < 0.9 ? "neg" : "");
    const rated = s.games.filter((g) => g.k != null && g.x != null);
    if (rated.length >= 2) {
      const best = rated.reduce((a, b) => (kd(b) > kd(a) ? b : a)), worst = rated.reduce((a, b) => (kd(b) < kd(a) ? b : a));
      const bw = h("div", "bw");
      const box = (g, cls, lbl) => {
        const d = h("div", cls);
        d.append(h("small", "", lbl), h("b", kdCol(kd(g)), `${g.k}–${g.x}`), h("span", "", `${g.m || "Map ?"} · ${g.win ? "W" : "L"} ${signed(g.d)}`));
        d.title = `${g.k} kills, ${g.x} deaths: ${kd(g).toFixed(2)} K/D`;
        return d;
      };
      bw.append(box(best, "bst", "Best game"), box(worst, "wst", "Worst game"));
      rc.append(bw);
    }
    const gh = h("div", "tb gh"), hr = h("div", "r");
    hr.append(h("span", "", `Games (${s.games.length})`), h("span", "", "Map"), h("span", "rt", "Elo"), h("span", "rt", "K/D"));
    gh.append(hr);
    const gl = h("div", "tb gl");
    for (const g of [...s.games].reverse()) {
      const r = h("div", "r");
      r.title = `${g.win ? "Win" : g.tie ? "Tie" : "Loss"} ${signed(g.d)} Elo` + (g.k != null ? ` · ${g.k} kills, ${g.x} deaths` : "");
      r.append(h("span", "mu", swTime(g.t)), h("span", "wd " + (g.win ? "w" : "l")), h("span", "", g.m || "–"),
        h("span", "rt " + (g.d > 0 ? "pos" : g.d < 0 ? "neg" : "mu"), signed(g.d)), h("span", "rt " + (g.k == null ? "mu" : kdCol(kd(g))), g.k == null ? "–" : kd(g).toFixed(2)));
      gl.append(r);
    }
    const gb = h("div", ""); gb.append(gh, gl);
    rc.append(gb);
    return rc;
  }

  // Open = hovered, focused or pinned. Hover opens after a short pause (so a pointer passing on its
  // way to the taskbar doesn't flash it) and closes a moment after the pointer leaves.
  const swSync = () => swHost?.classList.toggle("open", swOpen || swPin);

  function decorateSession(force) {
    const S = globalThis.KarasuSession;
    const c = feat("featSession") && !launchActive() && S && swCache && settings.mySteam && String(swCache.steam) === String(settings.mySteam) ? swCache : null;
    const s = c && S.session(c.games);
    const lv = s && swLive(c);
    let shut = ""; try { shut = sessionStorage.getItem(SW_SHUT) || ""; } catch {}
    if (!s || shut === swLast(s, lv)) { swHost?.remove(); swHost = null; swKey = ""; swGapRemove(); return; }
    const t = feat("featTilt") && s.live ? S.tilt(s) : null;
    const key = `${c.t}|${swPin}|${s.live}|${!!t}|${s.today}|${lv ? JSON.stringify(lv) : ""}`;
    if (!force && key === swKey && swHost?.isConnected) { placeSession(); return; }
    swKey = key;
    const focused = swHost?.shadowRoot?.activeElement?.classList?.[0] || "";
    const keepDw = swHost?.shadowRoot?.querySelector(".dw")?.scrollTop || 0;
    const swPeek = !!swHost?.classList.contains("peek") && swHost.matches(":hover");
    swHost?.remove();
    const host = document.createElement("div");
    host.setAttribute(SWBOX, "");
    const root = host.attachShadow({ mode: "open" });
    const st = document.createElement("style"); st.textContent = SW_CSS; root.append(st);
    const day = new Date(s.games[0].t).toLocaleDateString([], { day: "numeric", month: "short" });
    const title = s.today ? (s.live ? "Today's session" : "Today's session") : `Last session · ${day}`;

    // The details panel (right of the card).
    const dw = h("div", "dw");
    dw.setAttribute("role", "region"); dw.setAttribute("aria-label", "Session details");
    const pn = h("div", "pn");
    const hd = h("div", "hd");
    if (s.live) { const lv0 = h("span", "live"); lv0.title = "Live: this session is still going"; hd.append(lv0); }
    hd.append(h("span", "t", title),
      h("span", "ago", `Updated ${swAgo(c.t)} · ${s.games.length} game${s.games.length === 1 ? "" : "s"} · ${swTime(s.games[0].t)}–${swTime(s.games[s.games.length - 1].t)}`));
    const gd = h("div", "gd");
    const gw = h("div", "gw");
    // Each box: its title on the left, start → now on the right, then the graph.
    const cap = (box, title, from, to) => {
      const hd2 = h("div", "gh2");
      const v = h("span", "", `${from.toLocaleString()} → `); v.append(h("b", "", to.toLocaleString())); v.querySelector("b").style.color = M.level(to).color;
      const n = M.level(to).next;
      if (n && n.toGo <= 100) { const nt = h("span", "nx", `${n.toGo} ELO needed to ${n.label}`); nt.style.color = M.level(n.at).color; v.prepend(nt); }
      hd2.append(h("span", "k2", title), v); box.prepend(hd2);
    };
    gw.classList.add("ge");
    gw.append(swGraph(s, t));
    cap(gw, "Elo", s.start, s.end);
    const gc = h("div", "gc"); gc.append(gw);
    gd.append(swTiles(s, c.games), gc, swRight(s, t));
    pn.append(hd, gd);
    dw.append(pn);

    // The card.
    const dir = s.net > 0 ? "up" : s.net < 0 ? "dn" : "even";
    const cd = h("div", "cd");
    const band = h("div", "band " + dir);
    const bn = h("div", "bn");
    const bk = h("span", "bk");
    if (s.live) { const lv0 = h("span", "live"); lv0.title = "Live: this session is still going"; bk.append(lv0); }
    bk.append(document.createTextNode(s.today ? "Session" : `Last session · ${day}`));
    const bv = h("span", "bv"); bv.append(h("b", dir === "up" ? "pos" : dir === "dn" ? "neg" : "", signed(s.net)), h("span", "bu", "ELO"));
    bn.append(bk, bv);
    const bs = h("div", "bs");
    // × (v5.9.2): closes the card in this tab until your next game; the Session tracker switch stays on.
    const x = h("button", "x");
    x.title = "Close (it comes back after your next game, or in a new tab)";
    x.setAttribute("aria-label", "Close the session card");
    const xi = swSvg("svg", { viewBox: "0 0 10 10", fill: "none", stroke: "currentColor", "stroke-width": 1.6, "stroke-linecap": "round", "aria-hidden": "true" });
    xi.append(swSvg("path", { d: "M2 2l6 6M8 2 2 8" }));
    x.append(xi);
    x.addEventListener("click", () => { try { sessionStorage.setItem(SW_SHUT, swLast(s, lv)); } catch {} swOpen = false; decorateSession(true); });
    bs.append(swSpark(s), x);
    band.append(bn, bs);
    cd.append(band);
    // v4.7.2: while Karasu's win-streak bonus is on (2+ wins in a row above your team's average), a gold
    // label sits in the seam under the band (v5.9.2).
    const hot = S.hotStreak ? S.hotStreak([...c.games].sort((a, b) => b.t - a.t)) : 0;
    if (hot >= 2) {
      const ws = h("div", "wsb " + dir);
      ws.append(h("span", "", `🔥 Winstreak Elo bonus ×${hot >= 3 ? "1.2" : "1.15"}`));
      ws.title = `${hot} wins in a row above your team's average: your next win like that gets Karasu's ×${hot >= 3 ? "1.20" : "1.15"} Elo bonus`;
      cd.append(ws);
    }
    // v7.6.3: the loss-streak penalty in the same place, in plain red.
    const cold = S.coldStreak ? S.coldStreak([...c.games].sort((a, b) => b.t - a.t)) : 0;
    if (cold >= 3) {
      const ws = h("div", "wsb cut " + dir);
      ws.append(h("span", "", `Loss streak: win ×${M.lossPenalty(cold)}`));
      ws.title = `You lost the last ${cold >= 6 ? "6 or more" : cold} games playing below your team's average, so Karasu cuts your next win to ×${M.lossPenalty(cold)}. One loss at or above the team's average, or a win, clears it.`;
      cd.append(ws);
    }
    const bd = h("div", "bd");
    const r1 = h("div", "r1");
    const wl = h("span", ""); wl.append(h("span", "pos", String(s.w)), h("span", "u", "W"), h("span", "mu", " – "), h("span", "neg", String(s.l)), h("span", "u", "L"));
    r1.append(wl);
    bd.append(r1);
    if (t) {
      const tw = h("div", "tw"); tw.append(swWarn(), document.createTextNode("TILT WARNING"));
      tw.title = `Tilt warning: maybe take a break · ${t.streak} losses in a row (${t.lost > 0 ? "+" : ""}${t.lost} Elo)`;
      bd.append(tw);
    }
    // v4.8.0: while you're in a live match (saved by the match room, see saveLiveMatch), the card shows
    // it in place of the results and level bar: map, your Elo for a win and a loss at your average
    // HLTV with your usual range (as the match room tiles), and the win chance.
    const lm = lv;
    if (lm) {
      const im = h("div", "im");
      const l1 = h("div", ""); l1.append(h("span", "imd"), h("span", "imk", "In match")); if (lm.map) l1.append(h("span", "imm", lm.map));
      const l2 = h("div", "");
      const wv = h("span", "pos", `+${lm.win}`);
      if (lm.hot >= 2) wv.append(h("span", "imh", " 🔥"));
      l2.append(h("span", "u", "WIN"), wv);
      if (lm.winLo != null) l2.append(h("span", "rng pos", `${lm.winLo}–${lm.winHi}`));
      l2.append(h("span", "u", "LOSS"), h("span", "neg", `−${lm.loss}`));
      if (lm.lossLo != null) l2.append(h("span", "rng neg", `${lm.lossLo}–${lm.lossHi}`));
      im.append(l1, l2);
      if (lm.chance != null) im.append(h("div", "imc", `${lm.chance}% win chance`));
      im.title = `Live match: +${lm.win} if you win, −${lm.loss} if you lose at your ${lm.rating?.toFixed(2) ?? ""} HLTV average`
        + (lm.winLo != null ? `; from +${lm.winLo} to +${lm.winHi} for a win and −${lm.lossLo} to −${lm.lossHi} for a loss across your usual HLTV range` : "")
        + (lm.hot >= 2 ? `. Win-streak bonus on: a win above your team's average gets ×${lm.hot >= 3 ? "1.20" : "1.15"}` : "")
        + (lm.cold >= 3 ? `. Loss-streak penalty on: this win is cut to ×${M.lossPenalty(lm.cold)}` : "") + ".";
      bd.append(im);
    } else {
      // v5.9.4 (Miroslav: smaller): the last results sit at the end of the W–L / HLTV row.
      const last = s.games.slice(-8);
      const sq = h("span", "sq");
      sq.title = `Last ${last.length} result${last.length === 1 ? "" : "s"}, oldest first`;
      for (const g of last) sq.append(h("i", g.win ? "" : "l"));
      r1.append(sq);
    }
    const det = h("button", "det" + (swPin ? " on" : ""));
    det.setAttribute("aria-expanded", String(swOpen || swPin));
    det.setAttribute("aria-label", `${title}: ${signed(s.net)} Elo, ${s.w} wins ${s.l} losses${t ? ", tilt warning" : ""}. Show the session details`);
    const ch = swSvg("svg", { viewBox: "0 0 10 10", fill: "none", stroke: "currentColor", "stroke-width": 1.8, "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" });
    ch.append(swSvg("path", { d: "M2 6.5 5 3.5 8 6.5" }));
    det.append(document.createTextNode("Details"), ch);
    // A click (or tap) opens it too, but nothing stays pinned: it closes once the pointer leaves.
    det.addEventListener("click", () => { clearTimeout(swT); swOpen = true; placeSession(); swSync(); det.setAttribute("aria-expanded", "true"); });
    bd.append(det);
    // Level bar (v5.9.5, Miroslav: minimal): the card's bottom edge, border to border, filled as far as
    // the Elo you're on is through its level, in that level's colours; the numbers are in its tooltip.
    const L = M.level(s.end);
    const lvb = h("div", "lv"), fill = h("i", "");
    const pct = L.next ? Math.max(3, Math.min(100, ((s.end - L.min) / (L.next.at - L.min)) * 100)) : 100;
    fill.style.width = `${pct}%`; fill.style.background = `linear-gradient(90deg, ${L.color}, ${L.color2})`; fill.style.boxShadow = `0 0 6px ${L.color}`;
    lvb.append(fill);
    lvb.title = `${s.start.toLocaleString()} → ${s.end.toLocaleString()} Elo · ${L.next ? `${L.next.toGo} to ${L.next.label}` : L.label}`;
    cd.append(bd, lvb);

    const mn = h("button", `mn ${dir}`);
    mn.setAttribute("aria-label", `${title}: ${signed(s.net)} Elo. Show the session card`);
    mn.append(h("b", dir === "up" ? "pos" : dir === "dn" ? "neg" : "", signed(s.net)), h("small", "", "ELO"));
    root.append(mn, cd, dw);
    let peekT = 0;
    const peek = (on) => { clearTimeout(peekT); if (on) host.classList.add("peek"); else peekT = setTimeout(() => host.classList.remove("peek"), 250); };
    host.addEventListener("mouseenter", () => peek(true));
    host.addEventListener("mouseleave", () => peek(false));
    mn.addEventListener("click", () => peek(true));
    host.addEventListener("focusin", () => peek(true));
    host.addEventListener("focusout", () => { if (!host.matches(":hover")) peek(false); });
    if (swPeek) host.classList.add("peek");
    // Only the DETAILS button opens the panel on hover; once open, the panel itself keeps it open, so
    // you can move across into it.
    const swIn = () => { clearTimeout(swT); swT = setTimeout(() => { swOpen = true; placeSession(); swSync(); det.setAttribute("aria-expanded", "true"); }, 120); };
    const swOut = () => { clearTimeout(swT); swT = setTimeout(() => { swOpen = false; swSync(); det.setAttribute("aria-expanded", String(swPin)); }, 250); };
    det.addEventListener("mouseenter", swIn);
    det.addEventListener("mouseleave", swOut);
    dw.addEventListener("mouseenter", () => { if (swOpen) clearTimeout(swT); });
    dw.addEventListener("mouseleave", swOut);
    host.addEventListener("focusin", (e) => { if (!e.composedPath()[0]?.matches?.(":focus-visible")) return; clearTimeout(swT); swOpen = true; placeSession(); swSync(); });
    host.addEventListener("focusout", (e) => { if (!host.contains(e.relatedTarget) && !root.contains(e.relatedTarget)) { swOpen = det.matches(":hover") || dw.matches(":hover"); swSync(); } });
    document.body.append(host);
    swHost = host;
    swOpen = swOpen && (det.matches(":hover") || dw.matches(":hover"));
    placeSession();
    swSync();
    if (keepDw) dw.scrollTop = keepDw;
    if (focused) (root.querySelector(`button.${focused}`) || det).focus();
  }
  // What × remembers: the session's last game (and the live match, if any), so the card returns after your next game.
  function swLast(s, lv) { return `${s.games[s.games.length - 1]?.id || ""}|${lv?.id || ""}`; }
  function swGapRemove() { document.querySelectorAll(`[${SW_GAP}]`).forEach((e) => e.remove()); }

  // Karasu's left sidebar footer (holds "Install App" and your profile block), while the sidebar is
  // open at full width.
  function swFoot() {
    const f = document.querySelector('[data-side="left"] [data-sidebar="footer"]') || document.querySelector('[data-sidebar="footer"]');
    if (!f) return null;
    const b = f.getBoundingClientRect();
    return b.width > 24 && b.left < 40 && b.right > 24 && b.bottom > 0 && getComputedStyle(f).visibility !== "hidden" ? f : null;
  }
  // Puts the card over its gap in the sidebar footer (the gap is made as tall as the card), or at the
  // bottom left when there's no open sidebar; then sizes the panel to the room right of the card.
  function placeSession() {
    const host = swHost;
    if (!host?.isConnected) return;
    const foot = swFoot();
    swWatch(foot);
    const mini = !foot || foot.getBoundingClientRect().width < 150;
    host.classList.toggle("mini", mini);
    if (foot) {
      let gap = foot.querySelector(`:scope > [${SW_GAP}]`);
      // v5.9.4: right above your profile block (the footer's last child), under Discord / Install App.
      const me = [...foot.children].filter((e) => !e.hasAttribute(SW_GAP)).pop();
      if (!gap || gap.nextElementSibling !== me) { swGapRemove(); gap = document.createElement("div"); gap.setAttribute(SW_GAP, ""); gap.style.cssText = "flex: none; pointer-events: none;"; me ? me.before(gap) : foot.append(gap); }
      const fb = foot.getBoundingClientRect(), cs = getComputedStyle(foot);
      const w = Math.round(fb.width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight));
      host.style.width = `${w}px`;
      const ht = `${host.getBoundingClientRect().height}px`;
      if (gap.style.height !== ht) gap.style.height = ht;
      const gb = gap.getBoundingClientRect();
      host.style.left = `${Math.round(gb.left)}px`;
      host.style.bottom = `${Math.round(innerHeight - gb.bottom)}px`;
    } else {
      swGapRemove();
      host.style.left = "8px";
      host.style.bottom = "16px";
      host.style.width = "46px";
    }
    const hb = host.getBoundingClientRect();
    const dw = host.shadowRoot?.querySelector(".dw");
    if (dw) {
      const room = innerWidth - hb.right - (mini ? 240 : 12) - 16;
      const above = mini && room < 320; // a narrow window: over the card instead of next to it
      const cdH = above ? host.shadowRoot.querySelector(".cd").offsetHeight + 8 : 0;
      dw.style.left = above ? "0" : "";
      dw.style.bottom = `${cdH}px`;
      dw.style.width = `${above ? innerWidth - hb.left - 16 : Math.max(320, Math.min(1180, room - 56))}px`;
      dw.style.maxHeight = `${Math.max(200, hb.bottom - 16 - cdH)}px`;
    }
  }
  // Follow the footer when the sidebar collapses / opens or its contents change size (no DOM nodes
  // added, so the page watcher wouldn't see it).
  function swWatch(f) {
    const el = f || document.querySelector('[data-side="left"] [data-sidebar="footer"]');
    if (el === swWatched) return;
    swRO.disconnect(); swWatched = el;
    if (el) swRO.observe(el);
  }

  // ---------- The Ultimate moment (v3.4.5) ----------
  // Reaching Ultimate (4,500 Elo) for real, on the queue strip: the count slows to single points as a
  // cyan charge line fills and the rest of the page dims around the strip; at 4,500 the hex shatters
  // into the star with a shockwave and a white flash; then the strip grows, ULTIMATE stamps in with
  // "Top level reached · #N on the leaderboard", your party card gets a crown burst, and cyan and gold
  // sparks keep rising off a slowly turning cyan rim for as long as the strip is up. "Back to
  // Ultimate" (reached before) plays the same with that title. Already played: shown in its end state.
  function ultimateMoment(root, box, r, animate, host) {
    const { c, fx } = box, t = fx.t;
    const back = r.cel === "back";
    const ult = h("div", "ult");
    const uw = h("div", "uw", "ULTIMATE");
    const us = h("div", "us", back ? "Back to the top level" : "Top level reached");
    ult.append(uw, us);
    c.append(ult);
    const rankLine = () => {
      const rk = { rank: lastResult?.k === r.k && lastResult.gt || (rankSnap?.elo === r.to ? rankSnap.g : null) };
      if (rk.rank) us.textContent = `${back ? "Back to the top level" : "Top level reached"} · #${rk.rank} on the leaderboard`;
    };
    rankLine();
    if (r.lb === "wait") rankViews.add({ k: r.k, set: rankLine });
    const sparks = () => stripSparks(root);
    const endState = () => { c.classList.add("cel", "rim"); c.style.setProperty("--tone", ULT_CYAN); levelBadge(t, M.level(r.to), back ? "★ BACK TO ULTIMATE" : "★ ULTIMATE"); sparks(); };
    if (!animate) { endState(); return; }
    const sched = fx.sched;
    const chg = h("div", "chg");
    const fl = h("div", "fl");
    c.append(chg, fl);
    let undim = null;
    sched.tick = (e) => {
      chg.style.setProperty("--p", Math.min(1, e / sched.hitAt).toFixed(3));
      if (!undim && e >= sched.dA) undim = spotlight(host); // the page dims as the single points start
    };
    fx.onUlt = () => {
      fl.classList.add("go");
      setTimeout(() => {
        chg.remove(); fl.remove();
        endState();
        setTimeout(() => undim?.(), 900);  // light comes back as ULTIMATE settles...
        setTimeout(crownBurst, 1100);      // ...so the crown over your card isn't in the dark
      }, 650);
    };
  }

  // ---------- The Karasu+ moment (v7.0.1, Miroslav) ----------
  // Karasu gives a free week of Karasu+ every 50 XP levels. When the game you just played took your XP level over
  // one of those steps, the queue page's Last match strip celebrates it once the Elo, form and places have landed:
  // the page dims, a band opens over the strip and Karasu's own Karasu+ badge fills from the bottom in your new XP
  // colour, flashes, and KARASU+ stamps in with "Level N · Free Karasu+ week unlocked"; the strip keeps a turning
  // rim in that colour and soft sparks while it's up. Level 1000: rainbow. XP lands a little after the Elo, so your
  // answer is asked for again in the first two minutes (resultAsk). Your level before the game is the last one seen
  // this year (hover card, party card, profile, or the last game's check), kept in chrome.storage.local "xpMine".
  const KP_STEP = 50;
  chrome.storage.local.get({ xpMine: null }, (v) => { if (!xpMine) xpMine = v.xpMine; });
  function xpSeen(steam, lv, xp) {
    if (String(settings.mySteam || "") !== String(steam)) return;
    const y = new Date().getFullYear();
    // XP only goes up within a year. Less of it is an old cached answer (v7.5.3: it made the moment play twice).
    const same = xpMine && String(xpMine.steam) === String(steam) && xpMine.y === y;
    if (same && (xpMine.lv > lv || (xpMine.xp ?? -1) > (xp ?? -1) || (xpMine.xp === xp && Date.now() - xpMine.at < 10 * MIN))) return;
    xpMine = { steam: String(steam), lv, y, xp: xp ?? null, at: Date.now() };
    save("local", { xpMine });
  }
  // Play it on the strip if this tab shows it (now, or when the tab comes back into view).
  function kpShow() {
    const r = lastResult;
    if (!r?.kp || r.kpDone) return;
    const host = document.querySelector(`[${QBOX}="result"]`);
    if (!host?._kee || host.dataset.key !== r.k) return; // not on the queue page here: the strip plays it when it's drawn
    if (document.hidden) { document.addEventListener("visibilitychange", kpShow, { once: true }); return; }
    r.kpDone = true;
    saveResult();
    karasuPlusMoment(host, true);
  }
  function karasuPlusMoment(host, animate) {
    const kee = host._kee, r = lastResult?.k === kee.r.k ? lastResult : kee.r;
    if (!r.kp || kee.kp) return;
    kee.kp = true;
    const { root } = kee, c = kee.box.c;
    const at = r.kp.at, max = at >= XP_MAX, col = max ? "#8847ff" : xpColour(at);
    const band = h("div", max ? "kpm max" : "kpm");
    const w = h("div", "kw");
    const kb = h("div", "kb");
    const hf = h("span", "hf"), bg = h("span", "ic bg"), fg = h("span", "ic fg"), kfl = h("span", "kfl");
    kb.append(hf, bg, fg, kfl);
    const kt = h("div", "kt");
    const ks = h("div", "ks");
    ks.append(h("b", "", `Level ${at}`), max ? " · Max level · Free Karasu+ week" : " · Free Karasu+ week unlocked");
    kt.append(h("div", "kn", "KARASU+"), ks);
    w.append(kb, kt);
    band.append(w);
    band.title = `Your XP level went from ${r.kp.from} to ${r.kp.to}: level ${at} gives a free week of Karasu+`;
    c.style.setProperty("--xc", col);
    c.append(band);
    // What stays on the strip: a small tag in its heading.
    const tag = h("span", "kpt");
    tag.append(h("i"), h("span", "", "Karasu+"));
    tag.title = band.title;
    const settle = () => { if (!tag.isConnected) c.querySelector(".hd").append(tag); c.classList.remove("kpc"); };
    // A strip without the leaderboard row is lower: the badge and the words shrink to fit.
    const fit = () => { const k = Math.min(1, (c.clientHeight - 8) / 66); w.style.zoom = k < 1 ? k.toFixed(2) : ""; };
    const endState = (pop) => {
      kb.style.setProperty("--f", "100%");
      kb.classList.add("on");
      kt.classList.add("on");
      c.classList.add("kprim");
      if (max) c.classList.add("kpmax");
      c.style.setProperty("--tone", col);
      kpSparks(root, col, !pop);
      if (pop) {
        kb.classList.add("pop");
        kfl.classList.add("go");
        burst(kb, col, false);
        for (let i = 0; i < 2; i++) setTimeout(() => burst(kb, i ? "#fde68a" : "#fff", false), 140 + i * 170);
      }
    };
    if (!animate || calm()) {
      kt.classList.add("still");
      endState(false);
      settle();
      return;
    }
    // After the Elo, form and leaderboard places have had their turn (longer after an Ultimate moment), and never
    // over another moment (v7.0.2): order is Ultimate → Top 10 / Top 3 countdown → Karasu+. While the places are
    // still loading (up to 20 s more) a countdown could still start, so it waits for them; then for any full-screen
    // countdown or page dim to finish, plus a beat.
    const wait = Math.max(0, kee.t0 + (r.cel === "ult" || r.cel === "back" ? 13000 : 6500) - performance.now());
    const until = performance.now() + wait + 20000;
    const busy = () => !!document.querySelector(`[${XBOX}="top10"], [${XBOX}="dim"]`) ||
      (lastResult?.k === r.k && lastResult.lb === "wait" && performance.now() < until);
    let quiet = 0;
    const go = () => {
      if (!host.isConnected) return;
      if (busy()) { quiet = 0; return setTimeout(go, 300); }
      if (++quiet < 3) return setTimeout(go, 300); // clear for ~0.9 s: the light is fully back
      play();
    };
    setTimeout(go, wait);
    const play = () => {
      const undim = spotlight(host);
      fit();
      c.classList.add("kpc");
      kb.style.setProperty("--f", "0%");
      const t0 = performance.now() + 550, ms = 1400;
      const step = () => {
        if (!host.isConnected) return undim();
        const x = Math.min(1, Math.max(0, (performance.now() - t0) / ms));
        kb.style.setProperty("--f", `${(100 * (1 - Math.pow(1 - x, 2.2))).toFixed(1)}%`);
        if (x < 1) return requestAnimationFrame(step);
        endState(true);
        setTimeout(() => undim(), 1200);       // the light comes back so your party card is lit...
        setTimeout(() => kpFly(kb, col, max), 1600); // ...and the badge flies into its Karasu+ icon
        setTimeout(settle, 4600);              // then the match's own rows come back
      };
      requestAnimationFrame(step);
    };
  }
  // The big badge shrinks and flies into the small Karasu+ icon at the top right of your party card's avatar
  // (Karasu's own, aria-label "Karasu+ member"; the avatar's top right corner when you don't have it), lands
  // with a ring and a pop, then the strip's badge comes back.
  const KPF_CSS = `
    :host { all: initial; position: fixed; left: 0; top: 0; z-index: 2147483001; pointer-events: none; }
    .kb { position: absolute; left: 0; top: 0; width: 58px; height: 58px; transform-origin: 50% 50%; filter: drop-shadow(0 0 14px var(--xc)); }
    .kb > span { position: absolute; inset: 0; }
    .hf { -webkit-mask: url("${XP_HEPT}") center / contain no-repeat; mask: url("${XP_HEPT}") center / contain no-repeat;
      background: linear-gradient(0deg, color-mix(in srgb, var(--xc) 85%, transparent), color-mix(in srgb, var(--xc) 45%, transparent)); }
    .hf.max { background: linear-gradient(180deg, #22d3eecc, #8847ffcc, #e4ae39cc); }
    .fg { background: #fff; -webkit-mask: url("${XP_PLUS}") center / contain no-repeat; mask: url("${XP_PLUS}") center / contain no-repeat; }
    .tr { position: absolute; left: 0; top: 0; width: 6px; height: 6px; margin: -3px; border-radius: 50%; background: var(--xc); box-shadow: 0 0 8px var(--xc); }
    .rg { position: absolute; left: 0; top: 0; width: 18px; height: 18px; margin: -9px; box-sizing: border-box; border: 2px solid var(--xc); border-radius: 50%; }`;
  function kpFly(kb, col, max) {
    if (!kb.isConnected) return;
    const own = document.querySelector(".party-slots > .party-card-own") || document.querySelector(".party-card-own");
    const icon = own?.querySelector('[aria-label="Karasu+ member"]');
    const av = own?.querySelector(".party-avatar") || own?.querySelector("button.rounded-full, .rounded-full");
    const tr = (icon || av)?.getBoundingClientRect();
    if (!tr || !tr.width) return;
    const a = kb.getBoundingClientRect();
    // Into the icon's middle, or onto the avatar's top right edge.
    const tx = icon ? tr.left + tr.width / 2 : tr.right - tr.width * 0.15, ty = icon ? tr.top + tr.height / 2 : tr.top + tr.height * 0.15;
    const ts = Math.max(0.2, (icon ? tr.width : 17) / a.width);
    const host = document.createElement("div");
    host.setAttribute(XBOX, "kpfly");
    const root = host.attachShadow({ mode: "open" });
    const st = document.createElement("style");
    st.textContent = KPF_CSS;
    const b = h("div", "kb");
    b.style.setProperty("--xc", col);
    b.append(h("span", max ? "hf max" : "hf"), h("span", "fg"));
    root.append(st, b);
    host.style.setProperty("--xc", col);
    document.body.append(host);
    kb.style.transition = "opacity .25s"; kb.style.opacity = "0";
    const x0 = a.left, y0 = a.top, x1 = tx - a.width / 2, y1 = ty - a.height / 2;
    // An arc: up and over, shrinking on the way, with a little trail.
    const lift = 50;
    const frames = [];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12, e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      const x = x0 + (x1 - x0) * e, y = y0 + (y1 - y0) * e - lift * Math.sin(Math.PI * t);
      frames.push({ transform: `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) scale(${(1 + (ts - 1) * e).toFixed(3)}) rotate(${(360 * e).toFixed(0)}deg)`, offset: t });
    }
    const ms = 1200;
    const fly = b.animate(frames, { duration: ms, easing: "linear", fill: "forwards" });
    const t0 = performance.now();
    const trail = () => {
      const t = (performance.now() - t0) / ms;
      if (t >= 0.92 || !host.isConnected) return;
      const r = b.getBoundingClientRect(), d = h("div", "tr");
      root.append(d);
      d.animate([{ transform: `translate(${r.left + r.width / 2}px, ${r.top + r.height / 2}px) scale(1)`, opacity: 0.9 },
        { transform: `translate(${r.left + r.width / 2}px, ${r.top + r.height / 2}px) scale(.2)`, opacity: 0 }], { duration: 450, fill: "forwards" });
      setTimeout(() => d.remove(), 460);
      setTimeout(trail, 40);
    };
    trail();
    fly.finished.then(() => {
      b.remove();
      for (let i = 0; i < 2; i++) {
        const g = h("div", "rg");
        root.append(g);
        g.animate([{ transform: `translate(${tx}px, ${ty}px) scale(.4)`, opacity: 1 }, { transform: `translate(${tx}px, ${ty}px) scale(${i ? 5 : 3})`, opacity: 0 }],
          { duration: 700 + i * 250, delay: i * 120, easing: "ease-out", fill: "forwards" });
      }
      (icon?.querySelector("img") || icon)?.animate([{ transform: "scale(1)", filter: "brightness(1)" }, { transform: "scale(1.9)", filter: "brightness(2.2)" }, { transform: "scale(1)", filter: "brightness(1)" }],
        { duration: 600, easing: "cubic-bezier(.2,1.4,.3,1)" });
      setTimeout(() => host.remove(), 1100);
      setTimeout(() => { if (kb.isConnected) kb.style.opacity = "1"; }, 500);
    }).catch(() => host.remove());
  }
  // Sparks rising off the strip in your XP colour, white and gold (soft once it has been seen).
  function kpSparks(root, col, soft) {
    if (root.querySelector(".sp")) return;
    const sp = h("div", soft ? "sp soft" : "sp");
    for (let i = 0; i < (soft ? 12 : 26); i++) {
      const k = h("i", "");
      k.style.left = `${3 + Math.random() * 94}%`;
      Object.entries({ "--s": `${(1.5 + Math.random() * 2.5).toFixed(1)}px`, "--k": i % 4 === 0 ? "#fde68a" : i % 4 === 1 ? "#fff" : col,
        "--d": `${(2.2 + Math.random() * 1.8).toFixed(2)}s`, "--dl": `${(Math.random() * 3).toFixed(2)}s`,
        "--sx": `${Math.round(Math.random() * 40 - 20)}px` }).forEach(([a, b]) => k.style.setProperty(a, b));
      sp.append(k);
    }
    root.append(sp);
  }

  // ---------- Top 10 countdown (v5.3.0, Miroslav's pick of three mockups) ----------
  // Entering the global leaderboard top 10: the page dims and your place counts down in huge digits in
  // the middle of the screen (fast to #12, then place by place). Crossing into #10 turns it gold with a
  // shockwave, "GLOBAL TOP 10" stamps in and confetti bursts; then the number flies into the strip's
  // global place while the dim pulls back to a spotlight on the strip. done() lands the place there.
  const T10_CSS = `
    :host { all: initial; position: fixed; inset: 0; z-index: 2147483000; pointer-events: none; }
    .dim { position: absolute; inset: 0; background: radial-gradient(ellipse at 50% 45%, rgba(10,12,20,.72), rgba(2,4,8,.92)); opacity: 0; transition: opacity .55s ease; }
    .dim.on { opacity: 1; }
    .w { position: absolute; left: 50%; top: 44%; transform: translate(-50%, -50%); text-align: center; white-space: nowrap; }
    .tag { font: 800 22px/1 Oxanium, "Segoe UI", system-ui, sans-serif; letter-spacing: .4em; color: #fbbf24; margin-bottom: 8px; opacity: 0; text-shadow: 0 0 14px rgba(251,191,36,.6); }
    .n { font: 900 168px/1 Oxanium, "Segoe UI", system-ui, sans-serif; font-variant-numeric: tabular-nums; color: #67e8f9; filter: drop-shadow(0 0 22px rgba(103,232,249,.5)); }
    .n.g { color: transparent; background: linear-gradient(180deg, #fff7d1, #fde68a 35%, #f59e0b 75%, #b45309); -webkit-background-clip: text; background-clip: text;
      filter: drop-shadow(0 0 30px rgba(251,191,36,.6)); }
    .n.c3 { color: transparent; background: linear-gradient(180deg, #ffffff, #a5f3fc 30%, #22d3ee 65%, #0e7490); -webkit-background-clip: text; background-clip: text;
      filter: drop-shadow(0 0 34px rgba(34,211,238,.75)); }
    .tag.c3 { color: #67e8f9; text-shadow: 0 0 14px rgba(34,211,238,.7); }
    .ring.c3 { border-color: #67e8f9; box-shadow: 0 0 30px #22d3ee, inset 0 0 30px #22d3ee; }
    .ring { position: absolute; left: 50%; top: 44%; width: 160px; height: 160px; margin: -80px 0 0 -80px; border-radius: 50%; border: 3px solid #fbbf24;
      box-shadow: 0 0 30px #fbbf24, inset 0 0 30px #fbbf24; opacity: 0; }
    .cf { position: absolute; left: 50%; top: 44%; width: 8px; height: 14px; border-radius: 2px; }`;
  function top10Moment(row, target, from, to, done) {
    const strip = row.getRootNode()?.host;
    const host = document.createElement("div");
    host.setAttribute(XBOX, "top10");
    const root = host.attachShadow({ mode: "open" });
    const st = document.createElement("style");
    st.textContent = T10_CSS;
    const dim = h("div", "dim"), w = h("div", "w"), tag = h("div", "tag", "GLOBAL TOP 10"), num = h("div", "n", `#${from}`);
    w.append(tag, num);
    root.append(st, dim, w);
    document.body.append(host);
    const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
    let finished = false;
    const finish = () => { if (finished) return; finished = true; host.remove(); done(); };
    (async () => {
      requestAnimationFrame(() => dim.classList.add("on"));
      num.animate([{ transform: "scale(.6)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 350, easing: "cubic-bezier(.2,1.4,.3,1)" });
      await wait(650);
      // A long way up: count fast to #12 first, then place by place.
      if (from > 12) {
        const t0 = performance.now(), ms = 900;
        await new Promise((ok) => {
          const step = () => {
            const x = Math.min(1, (performance.now() - t0) / ms);
            num.textContent = `#${Math.round(from + (12 - from) * (1 - Math.pow(1 - x, 3))).toLocaleString()}`;
            x < 1 ? requestAnimationFrame(step) : ok();
          };
          requestAnimationFrame(step);
        });
        await wait(200);
      }
      // Crossing #10 turns gold; crossing #3 (v5.3.1) turns the Ultimate cyan with a second burst.
      if (from <= 10) { num.classList.add("g"); tag.style.opacity = "1"; }
      for (let n = Math.min(from - 1, 11); n >= to; n--) {
        num.textContent = `#${n}`;
        num.animate([{ transform: "translateY(-18px)", opacity: .3 }, { transform: "none", opacity: 1 }], { duration: 160, easing: "ease-out" });
        if (n === 10 || n === 3) {
          const cy = n === 3;
          num.classList.toggle("g", !cy); num.classList.toggle("c3", cy);
          tag.textContent = `GLOBAL TOP ${n}`; tag.classList.toggle("c3", cy);
          const ring = h("div", cy ? "ring c3" : "ring");
          root.append(ring);
          ring.animate([{ transform: "scale(.4)", opacity: 1 }, { transform: "scale(4.5)", opacity: 0 }], { duration: 900, easing: "ease-out", fill: "forwards" });
          num.animate([{ transform: "scale(1.35)" }, { transform: "none" }], { duration: 450, easing: "cubic-bezier(.2,1.6,.3,1)" });
          tag.animate([{ opacity: 0, transform: "scale(2)", letterSpacing: "1em" }, { opacity: 1, transform: "none", letterSpacing: ".4em" }], { duration: 450, easing: "ease-out", fill: "forwards" });
          for (let i = 0; i < 70; i++) {
            const k = h("div", "cf");
            k.style.background = cy ? (i % 3 ? "#67e8f9" : i % 2 ? "#fbbf24" : "#fff") : i % 3 ? "#fbbf24" : i % 2 ? "#67e8f9" : "#fff";
            root.append(k);
            const a = Math.random() * Math.PI * 2, d = 180 + Math.random() * 420;
            k.animate([{ transform: "translate(-50%,-50%) rotate(0)", opacity: 1 },
              { transform: `translate(${Math.cos(a) * d}px, ${Math.sin(a) * d * 0.7 + 220}px) rotate(${Math.random() * 720}deg)`, opacity: 0 }],
              { duration: 1600 + Math.random() * 900, easing: "cubic-bezier(.1,.7,.3,1)", fill: "forwards" });
          }
        }
        await wait(n === 10 || n === 3 ? 650 : 280);
      }
      await wait(1100);
      if (!target.isConnected) return finish();
      // Into the strip: the dim becomes a spotlight on it and the number flies to the global place.
      const undim = strip ? spotlight(strip) : null;
      dim.classList.remove("on");
      tag.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, fill: "forwards" });
      const a = num.getBoundingClientRect(), b = target.getBoundingClientRect();
      const dx = b.left + b.width / 2 - (a.left + a.width / 2), dy = b.top + b.height / 2 - (a.top + a.height / 2);
      await num.animate([{ transform: "none", opacity: 1 }, { transform: `translate(${dx}px, ${dy}px) scale(${(b.height / a.height).toFixed(3)})`, opacity: 0.1 }],
        { duration: 800, easing: "cubic-bezier(.6,0,.3,1)", fill: "forwards" }).finished;
      finish();
      setTimeout(() => undim?.(), 2200);
    })().catch(finish);
  }

  // Cyan and gold sparks rising off the strip, for as long as it's up (Ultimate, Top 3).
  // soft (Top 3, Miroslav): half as many, fainter and smaller, so they don't pull the eye.
  function stripSparks(root, soft) {
    if (root.querySelector(".sp")) return;
    const sp = h("div", soft ? "sp soft" : "sp");
    for (let i = 0; i < (soft ? 12 : 26); i++) {
      const k = h("i", "");
      const gold = i % 3 === 0;
      k.style.left = `${3 + Math.random() * 94}%`;
      Object.entries({ "--s": `${(1.5 + Math.random() * 2.5).toFixed(1)}px`, "--k": gold ? "#fbbf24" : "#67e8f9",
        "--d": `${(2.2 + Math.random() * 1.8).toFixed(2)}s`, "--dl": `${(Math.random() * 3).toFixed(2)}s`,
        "--sx": `${Math.round(Math.random() * 40 - 20)}px` }).forEach(([a, b]) => k.style.setProperty(a, b));
      sp.append(k);
    }
    root.append(sp);
  }

  // Everything but the strip dims for a moment: a box over the strip with a huge shadow around it.
  function spotlight(target) {
    const d = document.createElement("div");
    d.setAttribute(XBOX, "dim");
    d.style.cssText = "position:fixed;z-index:2147482999;pointer-events:none;border-radius:16px;box-shadow:0 0 0 200vmax rgba(2,5,9,.74);opacity:0;transition:opacity .7s ease";
    document.body.append(d);
    let on = true;
    const place = () => {
      if (!on) return;
      if (!target.isConnected) { d.remove(); on = false; return; }
      const b = target.getBoundingClientRect();
      Object.assign(d.style, { left: `${b.left - 8}px`, top: `${b.top - 8}px`, width: `${b.width + 16}px`, height: `${b.height + 16}px` });
      requestAnimationFrame(place);
    };
    place();
    requestAnimationFrame(() => { d.style.opacity = "1"; });
    return () => { d.style.opacity = "0"; setTimeout(() => { on = false; d.remove(); }, 800); };
  }

  // A crown that pops above your own party card with rays and sparks, once.
  const CROWN_CSS = `
    :host { all: initial; position: absolute; left: 50%; top: -66px; width: 120px; height: 90px; margin-left: -60px; z-index: 30; pointer-events: none; }
    .w { position: absolute; inset: 0; animation: out .6s 2.6s ease-in forwards; }
    svg.cr { position: absolute; left: 50%; top: 24px; width: 46px; height: 46px; margin-left: -23px; filter: drop-shadow(0 0 10px #22d3ee);
      animation: pop .7s cubic-bezier(.2,1.6,.3,1) both; }
    .ry { position: absolute; left: 50%; top: 47px; width: 2px; height: 34px; margin: -34px 0 0 -1px; transform-origin: 50% 100%;
      background: linear-gradient(to top, transparent, #67e8f9); transform: rotate(var(--a)) scaleY(0); animation: ray .9s .15s ease-out forwards; }
    .ry.g { background: linear-gradient(to top, transparent, #fbbf24); }
    @keyframes pop { from { opacity: 0; transform: scale(0) rotate(-25deg); } to { opacity: 1; transform: none; } }
    @keyframes ray { 0% { opacity: 1; transform: rotate(var(--a)) translateY(-4px) scaleY(.2); } 100% { opacity: 0; transform: rotate(var(--a)) translateY(-26px) scaleY(1); } }
    @keyframes out { to { opacity: 0; transform: translateY(-10px); } }
    @media (prefers-reduced-motion: reduce) { .w, svg.cr, .ry { animation: none; } .ry { display: none; } }`;
  function crownBurst() {
    const w = document.querySelector(".party-slots > .party-card-own") || [...document.querySelectorAll(".party-slots > div")].find((x) => x.getAttribute(QSLOT) !== null && x.textContent.includes(myName() || "\u0000"));
    if (!w) return;
    if (getComputedStyle(w).position === "static") w.style.position = "relative";
    const host = document.createElement("div");
    host.setAttribute(QBOX, "crown");
    const root = host.attachShadow({ mode: "open" });
    const st = document.createElement("style");
    st.textContent = CROWN_CSS;
    const wrap = h("div", "w");
    for (let i = 0; i < 12; i++) { const r = h("i", i % 2 ? "ry g" : "ry"); r.style.setProperty("--a", `${i * 30}deg`); wrap.append(r); }
    wrap.insertAdjacentHTML("beforeend", '<svg class="cr" viewBox="0 0 24 24"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ecfeff"/><stop offset=".5" stop-color="#22d3ee"/><stop offset="1" stop-color="#0891b2"/></linearGradient></defs><path d="M3 18h18l-1.6-10-4.6 4.2L12 5l-2.8 7.2L4.6 8Z" fill="url(#g)" stroke="#fde68a" stroke-width=".8" stroke-linejoin="round"/><path d="M3.6 20h16.8" stroke="#fbbf24" stroke-width="1.6" stroke-linecap="round"/></svg>');
    root.append(st, wrap);
    w.append(host);
    setTimeout(() => host.remove(), 3400);
  }

  // ---------- After a game: form, leaderboard place and XP for the Last match strip ----------
  // Your own API answer is asked for again a few times in the first two minutes. Once it has the new Elo it brings the form and
  // your global place (v4.6.6); the XP (v8.0.2) lands a little later. Your place and XP before the game are the last ones seen
  // (rankSnap, xpMine).
  const asking = new Set(); // games this tab is asking about
  function resultAsk(steam, k, at) {
    if (asking.has(k)) return;
    asking.add(k);
    const waits = () => { const r = lastResult; return r?.k === k && [r.fs, r.lb, r.xs].includes("wait"); };
    at.forEach((ms, i) => setTimeout(async () => {
      if (!alive() || !waits()) return;
      try { await new Promise((ok) => globalThis.KarasuSession.load(steam, (c, d) => { tookMe(c, d); if (d || !c) ok(); }, true)); } catch { /* the next one */ }
      if (i === at.length - 1) setTimeout(() => { if (waits()) feedResult(steam, meAns?.d, true); }, 6000);
    }, ms));
  }
  // A strip drawn while something is still awaited, by a tab that isn't asking (the one that was may have been reloaded or
  // closed, v8.0.3): a little later, if it's still not there, this one asks.
  function resultResume(r) {
    const age = Date.now() - r.at;
    if (![r.fs, r.lb, r.xs].includes("wait") || asking.has(r.k) || !settings.mySteam) return;
    resultAsk(String(settings.mySteam), r.k, [8000, Math.max(30000, 95000 - age)]);
  }
  function feedResult(steam, d, end) {
    const r = lastResult;
    if (!r || String(settings.mySteam || "") !== steam || Date.now() - r.at > 5 * MIN) return;
    const there = Math.round(Number(d?.elo?.current)) === r.to, x = xpOf(d);
    let form = false, rank = false, xp = false, kp = false;
    if (r.fs === "wait" && (there || end)) {
      const f = there ? apiForm(d) : null;
      r.ft = f?.r != null ? Math.max(0, Math.round(M.formElo(r.to, f.r, f.n))) : null;
      r.fs = r.ft === null ? "none" : "ok";
      form = true;
    }
    if (r.lb === "wait" && (there || end)) {
      const pos = there ? Number(d.leaderboard?.position) : NaN;
      r.gt = pos > 0 ? pos : null;
      r.lb = r.gt === null ? "none" : "ok";
      rank = true;
    }
    if (r.xs === "wait") {
      const gain = x?.xp != null && r.x0 != null && x.xp > r.x0 ? x.xp - r.x0 : null;
      if ((gain && there) || end) { r.xp = x?.xp != null ? { to: x.xp, gain } : null; r.xs = r.xp ? "ok" : "none"; xp = true; }
    }
    if (x && r.xf != null && !r.kp && Math.floor(x.level / KP_STEP) > Math.floor(r.xf / KP_STEP)) {
      r.kp = { from: r.xf, to: x.level, at: Math.min(XP_MAX, Math.floor(x.level / KP_STEP) * KP_STEP) };
      r.kpDone = false;
      kp = true;
    }
    if (!form && !rank && !xp && !kp) return;
    saveResult();
    if (form) for (const v of resultViews) if (v.k === r.k) { resultViews.delete(v); r.ft === null ? v.form?.gone() : v.form?.set(r.ft, 1300); v.done?.(); }
    if (rank) for (const v of rankViews) if (v.k === r.k) { rankViews.delete(v); v.set(r); }
    if (xp) for (const v of xpViews) if (v.k === r.k) { xpViews.delete(v); v.set(r); }
    if (kp) kpShow();
  }

  // ---------- middle-click a player chip for their profile (v6.2.1) ----------
  // Our match room chips and badges are buttons (a click picks the player), not links, so a middle-click
  // did nothing. midProfile() marks one with the player's Steam ID; a middle-click on it opens their
  // Karasu profile in a new tab, as it would on a link. Works through our shadow roots (composedPath).
  function midProfile(el, steam) { if (steam) el.dataset.keeSteam = String(steam); }
  const midTarget = (e) => (e.button === 1 ? e.composedPath().find((n) => n.nodeType === 1 && n.dataset?.keeSteam) : null);
  // Stop the browser's autoscroll circle from starting on a chip.
  document.addEventListener("mousedown", (e) => { if (midTarget(e)) e.preventDefault(); }, true);
  document.addEventListener("auxclick", (e) => {
    const el = midTarget(e);
    if (!el || !/^\d+$/.test(el.dataset.keeSteam)) return;
    e.preventDefault();
    e.stopPropagation();
    window.open(`${location.origin}/players/${el.dataset.keeSteam}`, "_blank", "noopener");
  }, true);

  // ---------- hover tooltips (v4.8.5) ----------
  // Short labels (FORM, pills, badges, tiles) keep their explanation in a title. Over anything the
  // extension drew, that title shows in our own small dark tooltip after a short pause instead of the
  // browser's slow plain one: " · " parts and line breaks become separate lines, the first in bold.
  // Karasu's own titles are left alone. No setting and nothing visible until you hover.
  const TIP_DELAY = 180;
  const TIPCSS = `
    :host { all: initial; position: fixed; z-index: 2147483647; pointer-events: none; left: 0; top: 0; }
    .t { box-sizing: border-box; max-width: 300px; padding: 7px 10px; border-radius: 7px; background: rgba(16,18,23,.97);
      border: 1px solid rgba(255,255,255,.14); box-shadow: 0 8px 24px rgba(0,0,0,.45); color: #d4d4d8;
      font: 500 11.5px/1.45 "Segoe UI", system-ui, sans-serif; opacity: 0; transform: translateY(2px); transition: opacity .12s, transform .12s; }
    .t.on { opacity: 1; transform: none; }
    .t div + div { margin-top: 2px; }
    .t .h { color: #fafafa; font-weight: 700; }
  `;
  let tipHost = null, tipBox = null, tipEl = null, tipTimer = 0;
  // <html> carries page-wide switches (data-kee-rows-on...), so it doesn't make everything under it ours (v6.2.1 fix).
  const isOurs = (n) => n?.nodeType === 1 && n !== document.documentElement && n !== document.body && [...n.attributes].some((a) => a.name.startsWith("data-kee"));
  function tipShow(el, text) {
    if (!tipHost || !tipHost.isConnected) {
      tipHost = document.createElement("div");
      tipHost.setAttribute(RBOX, "tip");
      const root = tipHost.attachShadow({ mode: "open" });
      root.append(h("style", "", TIPCSS));
      tipBox = h("div", "t");
      root.append(tipBox);
      document.body.append(tipHost);
    }
    tipBox.textContent = "";
    const lines = text.split(/\n| · /).map((x) => x.trim()).filter(Boolean);
    lines.forEach((ln, i) => tipBox.append(h("div", i === 0 && lines.length > 1 ? "h" : "", ln)));
    tipBox.classList.remove("on");
    const r = el.getBoundingClientRect(), b = tipBox.getBoundingClientRect();
    const vw = document.documentElement.clientWidth, vh = document.documentElement.clientHeight;
    let x = Math.min(Math.max(6, r.left + r.width / 2 - b.width / 2), vw - b.width - 6);
    let y = r.top - b.height - 7;
    if (y < 6) y = Math.min(r.bottom + 7, vh - b.height - 6);
    tipHost.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    requestAnimationFrame(() => tipBox?.classList.add("on"));
  }
  function tipHide() {
    clearTimeout(tipTimer);
    if (tipEl && tipEl.dataset?.keeTip != null) { if (!tipEl.getAttribute("title")) tipEl.setAttribute("title", tipEl.dataset.keeTip); delete tipEl.dataset.keeTip; }
    tipEl = null;
    tipBox?.classList.remove("on");
  }
  document.addEventListener("mouseover", (e) => {
    if (!alive()) return;
    const path = e.composedPath();
    const el = path.find((n) => n.nodeType === 1 && (n.dataset?.keeTip != null || (n.getAttribute("title") || "").trim()));
    if (el === tipEl) return;
    tipHide();
    if (!el || !path.slice(path.indexOf(el)).some(isOurs)) return;
    // Take the title off while hovering, so the browser's own tooltip doesn't show as well.
    el.dataset.keeTip = el.getAttribute("title");
    el.removeAttribute("title");
    tipEl = el;
    tipTimer = setTimeout(() => { if (tipEl === el && el.isConnected) tipShow(el, el.dataset.keeTip); }, TIP_DELAY);
  }, true);
  document.addEventListener("mouseout", (e) => { if (tipEl && !e.relatedTarget) tipHide(); }, true);
  window.addEventListener("scroll", tipHide, true);
  document.addEventListener("mousedown", tipHide, true);

  // Karasu is a single-page app: re-check when the page changes, at most ~4 times a second.
  // Stop quietly once this copy has been orphaned (see alive() at the top); the fresh copy takes over when the tab is reloaded.
  let pending = false;
  const watcher = new MutationObserver((records) => {
    if (!alive()) { watcher.disconnect(); return; }
    keepPanel(); // before the next frame, so a dropped panel never shows as a gap
    // Ignore changes inside our own boxes and the row decorations being added or removed.
    const ours = (n) => n.nodeType === 1 && (n.hasAttribute(RBOX) || n.hasAttribute(VBOX) || n.hasAttribute(PFBOX) || n.hasAttribute(DBOX) || n.hasAttribute(QBOX) || n.hasAttribute(XBOX) || n.hasAttribute(FBOX) || n.hasAttribute(SWBOX) || n.hasAttribute(SW_GAP) || n.hasAttribute(KBOX) || n.hasAttribute("data-kee-hc"));
    if (records.every((r) => (r.target.closest && r.target.closest(`[${BOX}]`))
      || ((r.addedNodes.length || r.removedNodes.length) && [...r.addedNodes, ...r.removedNodes].every(ours)))) return;
    // Someone joined or left your party: Karasu keeps the places and swaps what is in them, so the cards are redrawn
    // before the next frame; a moment later the flags would first show the look of whoever was there before (v7.8.6).
    // Not while the December visitor counts a card's Elo down (xm), which changes it every frame.
    if (!booting && !xm && records.some((r) => { const e = r.target.nodeType === 1 ? r.target : r.target.parentElement; return e?.closest(".party-slots") && ![...r.addedNodes, ...r.removedNodes].some(ours); })) {
      decorateQueue();
      watcher.takeRecords(); // only what decorateQueue itself just changed
    }
    if (pending) return;
    pending = true;
    setTimeout(() => { pending = false; if (alive()) refresh(false); }, perfOn ? 1000 : 250); // Performance mode: once a second
  });
  watcher.observe(document.body, { childList: true, subtree: true, characterData: true });

  chrome.storage.local.get({ [LB_KEY]: {}, [SEEN_KEY]: {}, [LB_SORT]: false, [FOLD_KEY]: {} }, (v) => { lbCache = v[LB_KEY] || {}; seenForms = seenTrim(v[SEEN_KEY] || {}); lbSort = !!v[LB_SORT];
    const f = v[FOLD_KEY] || {}; bmOpen = f.bmOpen === true;
    booting--; refresh(true); });
  try { chrome.storage.local.remove?.("scoreboards"); } catch { /* reloaded */ } // saved scoreboard rows, not used since v7.8.2
  // featMatches (v4.0.5) is on until it is set (v4.3.8; before that it started as the last-5 switch was).
  chrome.storage.sync.get({ ...FEATURES, featMatches: null, featLegacy: false, queueRoles: true, noApi: false, featFancyQueue: null, fancyAsked: false, fancyKeep: false, fancyStay: false, panelMode: "elo", rating: 1.0, ratingAuto: false, myElo: null, ratingLow: null, ratingHigh: null, mySteam: null, perfMode: false, featMuteAnim: false, featLauncher: false, launcherApp: true }, (v) => {
    if (typeof v.featMatches !== "boolean") v.featMatches = true;
    // The Fancy Queue Page is on for everyone (v7.4.4, Miroslav) unless they went back to Karasu's design: a saved
    // off always counts, and so does "Keep current design" on the old page (fancyAsked: its v7.0.7 key), now saved as off.
    if (typeof v.featFancyQueue !== "boolean") {
      v.featFancyQueue = !(v.fancyKeep === true || v.fancyAsked === true);
      if (!v.featFancyQueue) try { chrome.storage.sync.set({ featFancyQueue: false }); } catch { /* reloaded */ }
    }
    settings = v; muteOn = v.featMuteAnim === true; setPerf(v.perfMode === true);
    const go = () => { booting--; refresh(true); };
    if (globalThis.KeeNoApi) globalThis.KeeNoApi.ready.then(go); else go();
  });
  globalThis.KeeNoApi?.onChange(() => { if (!alive()) return; hcClose(); if (cmpThem) cmpClose(); lastKey = profileKey = ""; refresh(true); });
  chrome.storage.onChanged.addListener((c, area) => {
    if (area === "local" && c[SEEN_KEY]?.newValue && seenForms) seenForms = seenMerge(seenForms, c[SEEN_KEY].newValue);
    if (area !== "sync") return;
    for (const k of Object.keys(c)) settings[k] = c[k].newValue;
    if (c.perfMode) setPerf(c.perfMode.newValue === true);
    if (c.featMuteAnim) setMute(c.featMuteAnim.newValue === true);
    if (c.featXp) hcData.clear(); // hover cards opened while it was off have no XP level
    refresh(true);
  });
})();
