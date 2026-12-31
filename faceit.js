// FACEIT Elo and level by Steam ID (v9.0.2), from FACEIT's own Data API. Karasu's API has no FACEIT data.
//  - KEY is a FACEIT "client side" key, the kind made for code that runs on people's own computers: everyone can read it here, and
//    its request limit is shared by all users. So answers are kept, and one browser asks at most PER_HOUR times an hour.
//  - Asked from the karasu.live page, not from the service worker: FACEIT answers web pages (CORS) but not extension pages, which
//    would need a new permission every user has to accept.
//  - Only a player's public Steam ID is sent. Answers are kept in storage.local "faceitSeen", 24 hours at most (also background.js).
(() => {
  "use strict";
  const KEY = "";
  const URL_ = "https://open.faceit.com/data/v4/players?game=cs2&game_player_id=", SEEN = "faceitSeen", LOG = "faceitLog", PAUSE = "faceitPause";
  const MIN = 60e3, HOUR = 60 * MIN, DAY = 24 * HOUR, FRESH = 6 * HOUR, PER_HOUR = 300, TOGETHER = 5;
  const alive = () => { try { return !!chrome.runtime?.id; } catch { return false; } };
  const read = () => new Promise((ok) => { const d = { [SEEN]: {}, [LOG]: [], [PAUSE]: null }; if (!alive()) return ok(d); try { chrome.storage.local.get(d, (v) => ok(chrome.runtime.lastError ? d : v || d)); } catch { ok(d); } });
  const write = (v) => new Promise((ok) => { if (!alive()) return ok(); try { chrome.storage.local.set(v, () => { void chrome.runtime.lastError; ok(); }); } catch { ok(); } });
  const age = (e) => { const a = Date.now() - e?.t; return a >= 0 ? a : Infinity; };
  const stale = (seen, ids) => ids.filter((id) => !(age(seen[id]) < FRESH));

  // One player: { e: Elo, l: level, n: nickname, t } or { none: true, t }; or a number: how long to leave FACEIT alone.
  async function lookup(id) {
    let res;
    try { res = await fetch(URL_ + id, { headers: { authorization: `Bearer ${KEY}` }, credentials: "omit", cache: "no-store", signal: AbortSignal.timeout(10000) }); }
    catch { return MIN; }
    if (res.status === 404) return { none: true, t: Date.now() };
    if (res.status === 429) return Math.min(HOUR, Number(res.headers.get("retry-after")) * 1000 || 10 * MIN);
    if (res.status === 401 || res.status === 403) return 6 * HOUR; // the key was refused
    if (!res.ok) return 5 * MIN;
    try {
      const d = await res.json(), g = d?.games?.cs2, e = Number(g?.faceit_elo);
      return e > 0 ? { e, l: Number(g.skill_level) || 0, n: String(d.nickname || ""), t: Date.now() } : { none: true, t: Date.now() };
    } catch { return MIN; }
  }
  // One tab at a time (Web Locks), so a second tab on the same match finds the answers instead of asking again.
  async function ask(ids) {
    const v = await read(), seen = v[SEEN], now = Date.now();
    // A pause belongs to the key it was given for: a new version may bring another one.
    if (v[PAUSE]?.key === KEY && v[PAUSE].until > now) return;
    const log = (Array.isArray(v[LOG]) ? v[LOG] : []).filter((t) => t <= now && now - t < HOUR), want = stale(seen, ids).slice(0, Math.max(0, PER_HOUR - log.length));
    if (!want.length) return;
    let rest = 0;
    await Promise.all(Array.from({ length: TOGETHER }, async () => {
      while (want.length && !rest) {
        const id = want.shift();
        log.push(Date.now());
        const e = await lookup(id);
        if (typeof e === "number") rest = Math.max(rest, e); else seen[id] = e;
      }
    }));
    for (const [k, e] of Object.entries(seen)) if (!(age(e) < DAY)) delete seen[k];
    await write({ [SEEN]: seen, [LOG]: log, ...(rest ? { [PAUSE]: { key: KEY, until: Date.now() + rest } } : {}) });
  }
  // Steam IDs → { Steam ID: { elo, lvl, nick } | { none: true } }; a player who couldn't be asked is left out.
  async function get(list) {
    const ids = [...new Set(list.map(String))].filter((s) => /^7656\d{13}$/.test(s)).slice(0, 20), got = {};
    if (KEY && stale((await read())[SEEN], ids).length) await (globalThis.navigator?.locks ? navigator.locks.request("kee-faceit", () => ask(ids)) : ask(ids));
    const seen = (await read())[SEEN];
    for (const id of ids) { const e = seen[id]; if (age(e) < DAY) got[id] = e.none ? { none: true } : { elo: e.e, lvl: e.l, nick: e.n }; }
    return got;
  }
  globalThis.KeeFaceit = { get };
})();
