// Estimated queue wait: a row under "players in queue / matches live" on the play page with a rough range (v7.8.4; an "i"
// next to "players in queue" in v7.8.3). Pointing at it opens a bubble with what the range is based on.
// Karasu publishes no wait times and doesn't say who is queueing, only how many. So the estimate uses:
//   1. how often Competitive matches start (the public stats API, the newest matches),
//   2. how many players are queueing now: a match takes 10, so more than 10 means more than one match's worth ahead,
//   3. how many of the players who are online and not in a match are within 400 Elo of you (page-bridge.js counts them
//      in the page and passes back only the counts). In 4 weeks of matches Elo made little difference below 1600 and
//      about doubled the time at 1600+, which is where few players are near you,
//   4. your own last queue times against what was estimated then (kept on this computer, storage.local "queueWaits").
// The matches are asked for at most every 5 minutes, only while the play page is in view or when a search starts.
(() => {
  const API = "https://api.karasu.live/v1/graphql", KEY = "queueWaits", KEEP = 20, NEAR = 400, MIN = 60e3;
  const LP = "{ lineup_players { steam_id } }";
  const QUERY = `{ matches(limit: 60, order_by: { created_at: desc }, where: { options: { type: { _eq: Competitive } } }) {
    created_at ended_at lineup_1 ${LP} lineup_2 ${LP} } }`;
  const alive = () => { try { return !!chrome.runtime?.id; } catch { return false; } };

  // ---------- The estimate ----------
  // created: start times (ms), newest first. Minutes per match over the last 8, counting the time since the newest one.
  function pace(created, now) {
    const c = created.slice(0, 8);
    return c.length ? Math.max(0.5, (now - c[c.length - 1]) / c.length / MIN) : null;
  }
  // Few players near your Elo: up to 2.5 times longer. A quarter or more of the free players near you: no change.
  const eloFactor = (free, near) => (free >= 10 ? Math.min(2.5, Math.max(1, Math.sqrt(0.25 / Math.max(near / free, 0.001)))) : 1);
  // Your own waits against their estimates, pulled towards "no change" while there are only a few.
  function tuning(waits) {
    const r = (waits || []).filter((w) => w.s > 0 && w.e > 0).map((w) => Math.log(Math.min(6, Math.max(1 / 6, w.s / 60 / w.e))));
    return Math.min(3, Math.max(0.4, Math.exp(r.reduce((a, b) => a + b, 0) / (r.length + 3))));
  }
  const minutes = ({ gap, queued, free, near }) => gap * Math.max(queued, 10 - queued) / 10 * eloFactor(free, near);
  function range(m) {
    if (m > 25) return "30+ min";
    const lo = Math.max(1, Math.round(m * 0.6));
    return `~${lo}–${Math.max(lo + 1, Math.ceil(m * 1.7))} min`;
  }

  // ---------- Its data ----------
  // v7.8.7 (Miroslav): asked for every 5 minutes at most (it was every minute), also after a failed answer. The answer is
  // shared by all tabs and reloads: storage.local "queueMatches" = { t, created: start times (ms), busy: [[start, player IDs]] }.
  const ASK = 5 * MIN, SHARED = "queueMatches";
  let matches = null, failedAt = 0, wait = null;
  const fresh = (m) => (m?.t <= Date.now() && Date.now() - m.t < ASK && Array.isArray(m.created) && Array.isArray(m.busy) ? m : null);
  const shared = () => new Promise((done) => { try { chrome.storage.local.get({ [SHARED]: null }, (v) => done(fresh(v?.[SHARED]))); } catch { done(null); } });
  const load = () => {
    if (fresh(matches)) return Promise.resolve(matches);
    return (wait ||= (async () => {
      const got = await shared();
      if (got) return (matches = got);
      if (Date.now() - failedAt < ASK) throw new Error("asked lately");
      try {
        const res = await fetch(API, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query: QUERY }) });
        const rows = (await res.json())?.data?.matches;
        if (!Array.isArray(rows)) throw new Error("no data");
        matches = { t: Date.now(), created: rows.map((m) => Date.parse(m.created_at)),
          busy: rows.filter((m) => !m.ended_at).map((m) => [Date.parse(m.created_at), [m.lineup_1, m.lineup_2].flatMap((l) => (l?.lineup_players || []).map((p) => String(p.steam_id)))]) };
      } catch (e) { failedAt = Date.now(); throw e; }
      if (alive()) try { chrome.storage.local.set({ [SHARED]: matches }); } catch { /* extension reloaded */ }
      return matches;
    })().finally(() => { wait = null; }));
  };
  const mix = (busy, elo) => new Promise((done) => {
    const on = (e) => {
      if (e.source !== window || e.data?.keeQueueMix !== true) return;
      window.removeEventListener("message", on); clearTimeout(t); done(e.data);
    };
    const t = setTimeout(() => { window.removeEventListener("message", on); done(null); }, 1500);
    window.addEventListener("message", on);
    window.postMessage({ keeAsk: "queueMix", busy, elo, near: NEAR }, location.origin);
  });
  const saved = () => new Promise((done) => { try { chrome.storage.local.get({ [KEY]: [] }, (v) => done(Array.isArray(v?.[KEY]) ? v[KEY] : [])); } catch { done([]); } });
  async function estimate(elo) {
    const m = await load(), now = Date.now();
    const busy = m.busy.filter(([t]) => now - t < 180 * MIN).flatMap(([, ids]) => ids);
    const [x, waits] = await Promise.all([mix(busy, elo), saved()]);
    const gap = pace(m.created, m.t); // as of when they were asked for: matches started since then aren't in the list
    if (!x?.ok || gap == null) return null;
    const known = Number.isFinite(elo);
    const raw = minutes({ gap, queued: x.queued, free: known ? x.free : 0, near: x.near });
    return { raw, min: raw * tuning(waits), gap, queued: x.queued, near: known && x.free ? x.near : null, waits: waits.length };
  }

  // ---------- Your own queue times ----------
  let ctx = null, started = null; // started: the estimate made when this search began
  window.addEventListener("message", async (e) => {
    if (e.source !== window || !e.data || !alive()) return;
    if (e.data.keeQueueStart === true) started = e.data.type === "Competitive" ? estimate(ctx?.elo()).catch(() => null) : null;
    else if (e.data.keeQueueFound === true && started) {
      const { id, secs } = e.data, est = await started;
      started = null;
      if (!est || !id || !(secs > 0 && secs < 7200)) return;
      const list = await saved();
      if (list.some((w) => w.id === id) || !alive()) return; // another tab wrote it already
      chrome.storage.local.set({ [KEY]: [{ id, t: Date.now(), s: Math.round(secs), e: Math.round(est.raw * 100) / 100 }, ...list].slice(0, KEEP) });
    }
  });
  // The bridge starts watching your search once Karasu's store is there.
  let watching = false;
  window.addEventListener("message", (e) => { if (e.source === window && e.data?.keeQueueWatching === true) watching = true; });
  const timer = setInterval(() => {
    if (!alive() || watching) { clearInterval(timer); return; }
    window.postMessage({ keeAsk: "queueWatch" }, location.origin);
  }, 3000);

  // ---------- The row and its bubble ----------
  const CSS = `
    /* 63 px for the numbers, as without the row, and 21 for the wait (v7.8.5, Miroslav). */
    .p.haswait { flex-wrap: wrap; height: 86px; }
    .p.haswait .s { height: 63px; }
    .fi .p .w { all: unset; box-sizing: border-box; flex: 0 0 100%; height: 21px; display: flex; align-items: center; justify-content: center; gap: 7px; border-top: 1px solid rgba(255,255,255,.12);
      border-radius: 0 0 7px 7px; background: rgba(34,211,238,.09); color: #b4bdc9; font: 600 10.5px/1 Oxanium, "Segoe UI", Inter, system-ui, sans-serif; white-space: nowrap; cursor: help; }
    .fi .p .w[hidden] { display: none; }
    .fi .p .w:is(:hover, :focus-visible, [aria-expanded="true"]) { background: rgba(34,211,238,.18); }
    .fi .p .w strong { font: 700 12px/1 Quantico, Oxanium, sans-serif; color: #67e8f9; }
    .wb { position: fixed; inset: auto; margin: 0; box-sizing: border-box; width: 250px; padding: 12px 14px; border: 1px solid rgba(255,255,255,.18); border-radius: 8px;
      background: #0d1118; box-shadow: 0 10px 30px rgba(0,0,0,.6); color: #b4bdc9; font: 500 12px/1.45 Oxanium, "Segoe UI", Inter, system-ui, sans-serif; white-space: normal; text-align: left; }
    .wb p { margin: 0; }
    .wb .t { font-size: 11px; font-weight: 600; }
    .wb .v { margin: 3px 0 7px; font: 700 22px/1.1 Quantico, Oxanium, sans-serif; color: #fff; }
    .wb .n { margin-top: 7px; color: #8b95a3; font-size: 11px; }`;
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt !== undefined) e.textContent = txt; return e; };
  const every = (g) => (g < 1.5 ? "every minute or so" : g < 60 ? `about every ${Math.round(g)} min` : "less than once an hour");
  function fill(box, est) {
    const add = (cls, txt) => box.append(el("p", cls, txt));
    box.replaceChildren();
    add("t", "Estimated wait");
    if (est === undefined) { add("v", "…"); return; }
    if (!est) { add("v", "Unknown"); add("", "Karasu's queue numbers aren't available right now."); return; }
    add("v", range(est.min));
    add("", `${est.queued} in queue, a match starts ${every(est.gap)}.`);
    if (est.near != null) add("", `${est.near} free ${est.near === 1 ? "player" : "players"} online within ${NEAR} Elo of you.`);
    add("n", est.waits ? `Rough guide, adjusted with your last ${est.waits === 1 ? "queue" : `${est.waits} queues`}.` : "Rough guide. It adjusts to your own queue times.");
  }
  // p: the "players in queue / matches live" box inside the extension's own shadow root. c.elo(): your party's Elo, c.on(): 5v5 is selected.
  const EVERY = 15e3; // the queue moves; the matches behind it are asked for every 5 minutes at most
  function mount(p, c) {
    ctx = c;
    if (p.keeWait) { p.keeWait(); return; }
    const st = el("style"); st.textContent = CSS;
    const b = el("button", "w"), v = el("strong", "", "…"); b.type = "button";
    b.append("estimated wait", v);
    b.setAttribute("aria-expanded", "false");
    const box = el("div", "wb"); box.setAttribute("role", "tooltip"); box.setAttribute("popover", "manual"); // top layer: Karasu's scroll boxes can't cut it off
    p.append(b);
    p.getRootNode().append(st, box);
    let open = false, off = 0, est, busy = false, at = 0;
    const place = () => {
      const r = p.getBoundingClientRect(), w = box.offsetWidth, hh = box.offsetHeight;
      box.style.left = `${Math.round(Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)))}px`;
      box.style.top = `${Math.round(r.top - hh - 8 >= 8 ? r.top - hh - 8 : r.bottom + 8)}px`;
    };
    const update = async () => {
      if (busy) return;
      busy = true; at = Date.now();
      est = await estimate(ctx.elo()).catch(() => null);
      busy = false;
      const t = est ? range(est.min) : "unknown";
      if (v.textContent !== t) v.textContent = t;
      if (open) { fill(box, est); place(); }
    };
    // Called again by every redraw of the queue row (about twice a second) and by the timer below.
    const sync = () => {
      const on = ctx.on();
      if (b.hidden === on) b.hidden = !on;
      p.classList.toggle("haswait", on);
      if (!on) hide();
      else if (!document.hidden && Date.now() - at > EVERY) update();
    };
    const hide = () => {
      clearTimeout(off);
      if (!open) return;
      open = false;
      b.setAttribute("aria-expanded", "false");
      if (box.isConnected) box.hidePopover();
      window.removeEventListener("scroll", hide, true); window.removeEventListener("resize", hide);
    };
    const show = () => {
      clearTimeout(off);
      if (open || !alive()) return;
      open = true;
      b.setAttribute("aria-expanded", "true");
      fill(box, est); box.showPopover(); place();
      window.addEventListener("scroll", hide, true); window.addEventListener("resize", hide);
    };
    const later = () => { clearTimeout(off); off = setTimeout(hide, 150); };
    for (const x of [b, box]) { x.addEventListener("mouseenter", show); x.addEventListener("mouseleave", later); }
    b.addEventListener("focus", show); b.addEventListener("blur", later); b.addEventListener("click", show);
    b.addEventListener("keydown", (e) => { if (e.key === "Escape") hide(); });
    const beat = setInterval(() => { if (!alive() || !p.isConnected) { hide(); clearInterval(beat); } else sync(); }, 5000);
    p.keeWait = sync;
    sync();
  }
  globalThis.KeeQueueWait = { mount, pace, eloFactor, tuning, minutes, range };
})();
