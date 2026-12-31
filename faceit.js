// FACEIT Elo and level by Steam ID (v9.0.2), from FACEIT's own Data API. Part of the service worker (background.js), so one place
// asks for all tabs. Karasu's API has no FACEIT data.
//  - KEY is a FACEIT "client side" key, the kind made for apps on people's own computers: everyone can read it here, and its
//    request limit is shared by all users. So answers are kept, and one browser asks at most PER_HOUR times an hour.
//  - Only a player's public Steam ID is sent. Answers are kept in storage.local "faceitSeen", 24 hours at most.
(() => {
  "use strict";
  const KEY = "";
  const URL_ = "https://open.faceit.com/data/v4/players?game=cs2&game_player_id=", SEEN = "faceitSeen", LOG = "faceitLog", PAUSE = "faceitPause";
  const MIN = 60e3, HOUR = 60 * MIN, DAY = 24 * HOUR, FRESH = 6 * HOUR, PER_HOUR = 300, TOGETHER = 5;
  let seen = null, log = [], pause = 0, saveT = 0; // seen: Steam ID -> { e: Elo, l: level, n: nickname, t } or { none: true, t }
  const ready = chrome.storage.local.get({ [SEEN]: {}, [LOG]: [], [PAUSE]: 0 }).then((v) => {
    seen = v[SEEN] || {}; log = Array.isArray(v[LOG]) ? v[LOG] : []; pause = Number(v[PAUSE]) || 0;
  });
  const age = (e) => { const a = Date.now() - e?.t; return a >= 0 ? a : Infinity; };
  function save() {
    if (saveT) return;
    saveT = setTimeout(() => {
      saveT = 0;
      for (const [k, e] of Object.entries(seen)) if (!(age(e) < DAY)) delete seen[k];
      chrome.storage.local.set({ [SEEN]: seen, [LOG]: log, [PAUSE]: pause });
    }, 300);
  }
  const rest = (ms) => { pause = Math.max(pause, Date.now() + ms); save(); };

  // ---------- asking ----------
  const running = new Map(), queue = []; // Steam ID -> its request; the ones waiting for a free place
  let busy = 0;
  async function lookup(id) {
    if (Date.now() < pause) return;
    log = log.filter((t) => t <= Date.now() && Date.now() - t < HOUR);
    if (log.length >= PER_HOUR) return;
    log.push(Date.now());
    let res;
    try { res = await fetch(URL_ + id, { headers: { authorization: `Bearer ${KEY}` }, credentials: "omit", cache: "no-store", signal: AbortSignal.timeout(10000) }); }
    catch { return rest(MIN); }
    if (res.status === 404) { seen[id] = { none: true, t: Date.now() }; return save(); }
    if (res.status === 429) return rest(Math.min(HOUR, Number(res.headers.get("retry-after")) * 1000 || 10 * MIN));
    if (res.status === 401 || res.status === 403) return rest(6 * HOUR); // the key was refused
    if (!res.ok) return rest(5 * MIN);
    try {
      const d = await res.json(), g = d?.games?.cs2, e = Number(g?.faceit_elo);
      seen[id] = e > 0 ? { e, l: Number(g.skill_level) || 0, n: String(d.nickname || ""), t: Date.now() } : { none: true, t: Date.now() };
      save();
    } catch { rest(MIN); }
  }
  const next = () => { while (busy < TOGETHER && queue.length) { busy++; const job = queue.shift(); lookup(job.id).catch(() => {}).then(() => { busy--; job.ok(); next(); }); } };
  const ask = (id) => {
    if (!running.has(id)) running.set(id, new Promise((ok) => { queue.push({ id, ok }); next(); }).then(() => running.delete(id)));
    return running.get(id);
  };

  // { type: "kee-faceit", ids } → { got: { Steam ID: { elo, lvl, nick } | { none: true } } }; a player who couldn't be asked is left out.
  async function answer(ids) {
    await ready;
    await Promise.all(ids.filter((id) => KEY && !(age(seen[id]) < FRESH)).map(ask));
    const got = {};
    for (const id of ids) { const e = seen[id]; if (age(e) < DAY) got[id] = e.none ? { none: true } : { elo: e.e, lvl: e.l, nick: e.n }; }
    return { got };
  }
  chrome.runtime.onMessage.addListener((msg, sender, reply) => {
    if (msg?.type !== "kee-faceit" || !sender.tab || !Array.isArray(msg.ids)) return;
    answer([...new Set(msg.ids.map(String))].filter((s) => /^7656\d{13}$/.test(s)).slice(0, 20)).then(reply, () => reply({ got: {} }));
    return true;
  });
  // "Clear cache" in the popup.
  chrome.storage.onChanged.addListener((c, area) => { if (area === "local" && c[SEEN] && !c[SEEN].newValue) seen = {}; });
  // A new version may bring a new key; and nothing older than a day stays.
  chrome.runtime.onInstalled.addListener(() => ready.then(() => { pause = 0; save(); }));
  chrome.runtime.onStartup.addListener(() => ready.then(save));
})();
