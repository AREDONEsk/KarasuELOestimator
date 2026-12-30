// Your play session: your recent games from Karasu's public API (api.js), grouped into a session.
// Used by the popup (session tracker) and by content.js (which keeps the cached copy fresh while karasu.live is open).
// The API lists your last 5 games; the ones noted earlier today are kept with them, for 24 hours at most (Karasu's rule).
(() => {
  const KEY = "sessionCache";  // chrome.storage.local: { steam, t: asked at, games, mult: your streak multiplier }
  const GAP = 3 * 3600e3;      // games started less than 3 hours apart belong to the same session
  const FRESH = 5 * 60e3;      // ask again at most every 5 minutes
  const DAY = 24 * 3600e3;
  const mapLabel = (m) => String(m || "").trim().replace(/^[a-z]{2}_/i, "").replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase()) || null;

  // Newest first: [{ id, t, win, tie, d, pre, post, pm, k (kills), x (deaths), m (map) }].
  // pm is Karasu's performance multiplier (1.0+ = above average, what the streak bonus looks at). An answer without it
  // gets a guess from kills and deaths, tested on 9,678 player states: a win with K/D 1+ was above average 9 times in
  // 10, a loss with K/D under 0.9 below it 8 times in 10.
  function gamesOf(d, old) {
    let post = Number(d?.elo?.current);
    const fresh = (d?.recent_matches || []).filter((g) => g?.match_id && Number.isFinite(g.elo_change) && g.played_at)
      .map((g) => ({ g, t: Date.parse(g.played_at) })).sort((a, b) => b.t - a.t).map(({ g, t }) => {
        const k = g.kills == null ? null : Number(g.kills), x = g.deaths == null ? null : Number(g.deaths), kd = k === null || x === null ? null : k / Math.max(1, x);
        const win = g.result === "win", tie = g.result === "tie", p = Number.isFinite(post) ? post : null;
        if (p !== null) post -= g.elo_change;
        return { id: g.match_id, t, win, tie, d: g.elo_change, pre: p === null ? null : p - g.elo_change, post: p,
          pm: Number.isFinite(g.performance_multiplier) ? g.performance_multiplier : kd === null || tie ? null : win ? (kd >= 1 ? 1.01 : 0.9) : kd < 0.9 ? 0.8 : 1, k, x, m: mapLabel(g.map) };
      });
    const have = new Set(fresh.map((g) => g.id)), from = Date.now() - DAY;
    return [...fresh, ...(old || []).filter((g) => !have.has(g.id) && g.t > from)].sort((a, b) => b.t - a.t);
  }

  // The latest session: the newest game plus every earlier one with less than GAP before the next.
  function session(games, now = Date.now()) {
    if (!games?.length) return null;
    const out = [games[0]];
    for (let i = 1; i < games.length && out[out.length - 1].t - games[i].t < GAP; i++) out.push(games[i]);
    out.reverse(); // oldest first
    const last = out[out.length - 1];
    return {
      games: out,
      today: new Date(last.t).toDateString() === new Date(now).toDateString(),
      live: now - last.t < GAP, // still going: your last game started under 3 hours ago
      net: out.reduce((s, g) => s + g.d, 0),
      w: out.filter((g) => g.win).length,
      l: out.filter((g) => !g.win && !g.tie).length,
      start: out[0].pre ?? out[0].post - out[0].d,
      end: last.post ?? last.pre + last.d,
    };
  }

  // Tilt warning for a session: { streak, lost } or null. streak = losses in a row at the end of the session
  // (counted from 3), lost = the Elo they cost.
  const TILT_STREAK = 3;
  function tilt(s) {
    if (!s?.games?.length) return null;
    let streak = 0, lost = 0;
    for (let i = s.games.length - 1; i >= 0 && !s.games[i].win && !s.games[i].tie; i--) { streak++; lost += s.games[i].d; }
    return streak >= TILT_STREAK ? { streak, lost } : null;
  }

  // Win-streak bonus (v4.7.2): wins in a row, newest first, each above average (pm, see gamesOf).
  // 2+ means your next such win gets Karasu's x1.15 (x1.20 from 3) bonus, see model.js streakBonus.
  function hotStreak(games) {
    let k = 0;
    for (const g of games || []) if (g.win && g.pm >= 1) k++; else break;
    return k;
  }

  // Loss-streak penalty (v7.6.3): losses in a row, newest first, each below average.
  // 3+ means Karasu cuts your next win, see model.js lossPenalty.
  function coldStreak(games) {
    let k = 0;
    for (const g of games || []) if (!g.win && !g.tie && g.pm != null && g.pm < 1) k++; else break;
    return k;
  }

  // The streak going into your next game: { hot, cold, sure }. Karasu's own multiplier when the answer had it (sure),
  // otherwise counted from your games.
  function streakNow(c) {
    const said = globalThis.KarasuEloModel?.streakFrom(c?.mult);
    if (said) return { ...said, sure: true };
    const g = [...(c?.games || [])].sort((a, b) => b.t - a.t);
    return { hot: hotStreak(g), cold: coldStreak(g), sure: false };
  }

  // Calls back with the cached games (if any), and again with the games and your whole API answer once it's there:
  // cb(cache, answer). Failing requests keep the cache; without one cb(null). force: a game just ended.
  function load(steam, cb, force) {
    const Api = globalThis.KeeApi;
    if (!steam || !Api) { cb(null); return; }
    const old = (v) => (v?.[KEY]?.steam === String(steam) && Array.isArray(v[KEY].games) ? v[KEY] : null);
    // try: after the extension is reloaded the old copy in open tabs can't reach storage (v6.5.0).
    try { chrome.storage.local.get({ [KEY]: null }, async (v) => {
      const c = old(v);
      if (c) cb(c);
      const take = (d, t) => { try { chrome.storage.local.get({ [KEY]: null }, (now) => {
        const was = old(now), fresh = { steam: String(steam), t, games: gamesOf(d, was?.games), mult: d.streak_multiplier };
        if (was?.games[0] && fresh.games[0] && was.games[0].id !== fresh.games[0].id) Api.expirePlayers(); // a new game: players' numbers moved
        if (!was || was.t < t) try { chrome.storage.local.set({ [KEY]: fresh }); } catch { /* extension reloaded */ }
        cb(fresh, d);
      }); } catch { /* extension reloaded */ } };
      try {
        const r = await Api.me(steam, { ttl: FRESH, force, prio: 8, fresh: (d) => take(d, Date.now()) });
        if (String(r.data?.player?.steam_id) === String(steam)) take(r.data, r.t);
      } catch { if (!c) cb(null); }
    }); } catch { cb(null); }
  }

  globalThis.KarasuSession = { gamesOf, session, tilt, streakNow, load, KEY, GAP, FRESH };
})();
