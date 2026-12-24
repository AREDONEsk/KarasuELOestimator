// Your play session: your recent games from Karasu's public stats API, grouped into a session.
// Used by the popup (session tracker) and by content.js (which keeps the cached copy fresh while
// karasu.live is open). One request returns both the Elo changes and the HLTV ratings.
(() => {
  const API = "https://api.karasu.live/v1/graphql";
  const QUERY = `query ($s: bigint!) {
    e: v_player_elo(where: { player_steam_id: { _eq: $s } }, order_by: { match_created_at: desc }, limit: 60) {
      match_id match_created_at match_result elo_change current_elo updated_elo performance_multiplier type }
    h: v_player_match_map_hltv(where: { steam_id: { _eq: $s } }, order_by: { match: { started_at: desc_nulls_last } }, limit: 90) {
      match_id hltv_rating rounds_played adr kpr dpr match_map { map { name label } } } }`;
  const KEY = "sessionCache";  // chrome.storage.local: { steam, t: fetched at, games }
  const GAP = 3 * 3600e3;      // games started less than 3 hours apart belong to the same session
  const FRESH = 2 * 60e3;      // refetch at most every 2 minutes

  // Newest first: [{ id, t, win, d, pre, post, h (HLTV or null), n (rounds), k (kills), x (deaths),
  // a (ADR), m (map label; "A / B" for several maps) }]. k / x / a / m since v4.0.9 (detailed view).
  async function fetchGames(steam) {
    const res = await fetch(API, { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ query: QUERY, variables: { s: String(steam) } }) });
    const data = (await res.json())?.data;
    if (!data?.e) throw new Error("no data");
    const maps = new Map(); // match ID -> [rating × rounds, rounds, kills, deaths, ADR × rounds, map labels] (a match can have several maps)
    for (const m of data.h || []) {
      const r = Number(m.hltv_rating), n = Number(m.rounds_played) || 1;
      if (!Number.isFinite(r)) continue;
      const a = maps.get(m.match_id) || [0, 0, 0, 0, 0, []];
      a[0] += r * n; a[1] += n;
      a[2] += (Number(m.kpr) || 0) * n; a[3] += (Number(m.dpr) || 0) * n; a[4] += (Number(m.adr) || 0) * n;
      const lb = m.match_map?.map?.label || m.match_map?.map?.name;
      if (lb) a[5].unshift(String(lb).replace(/^de_/, "").replace(/^./, (c) => c.toUpperCase())); // oldest map first
      maps.set(m.match_id, a);
    }
    return data.e.filter((g) => Number.isFinite(g.elo_change) && g.match_created_at).map((g) => {
      const m = maps.get(g.match_id);
      return { id: g.match_id, t: Date.parse(g.match_created_at), win: g.match_result === "win",
        d: g.elo_change, pre: g.current_elo, post: g.updated_elo,
        pm: g.performance_multiplier == null ? null : Number(g.performance_multiplier), ty: g.type || null, // v4.7.2: for the win-streak bonus
        h: m ? Math.round((m[0] / m[1]) * 100) / 100 : null, n: m ? m[1] : 0,
        k: m ? Math.round(m[2]) : null, x: m ? Math.round(m[3]) : null, a: m ? Math.round(m[4] / m[1]) : null,
        m: m && m[5].length ? m[5].join(" / ") : null };
    });
  }

  // The latest session: the newest game plus every earlier one with less than GAP before the next.
  function session(games, now = Date.now()) {
    if (!games?.length) return null;
    const out = [games[0]];
    for (let i = 1; i < games.length && out[out.length - 1].t - games[i].t < GAP; i++) out.push(games[i]);
    out.reverse(); // oldest first
    const last = out[out.length - 1];
    const rated = out.filter((g) => g.h !== null);
    const rounds = rated.reduce((s, g) => s + (g.n || 1), 0);
    return {
      games: out,
      today: new Date(last.t).toDateString() === new Date(now).toDateString(),
      live: now - last.t < GAP, // still going: your last game started under 3 hours ago
      net: out.reduce((s, g) => s + g.d, 0),
      w: out.filter((g) => g.win).length,
      l: out.filter((g) => !g.win).length,
      hltv: rounds ? rated.reduce((s, g) => s + g.h * (g.n || 1), 0) / rounds : null,
      start: out[0].pre ?? out[0].post - out[0].d,
      end: last.post ?? last.pre + last.d,
    };
  }

  // Tilt warning for a session: { streak, lost, drop } or null. streak = losses in a row at the end of
  // the session (counted from 3), lost = the Elo they cost; drop = { from, to, n } when the HLTV of
  // your last 3 rated games is at least 0.15 below your earlier games this session (needs 2+ earlier
  // rated games) and the latest game is below 1.00.
  const TILT_STREAK = 3, TILT_DROP = 0.15;
  function tilt(s) {
    if (!s?.games?.length) return null;
    let streak = 0, lost = 0;
    for (let i = s.games.length - 1; i >= 0 && !s.games[i].win; i--) { streak++; lost += s.games[i].d; }
    const rated = s.games.filter((g) => g.h !== null);
    let drop = null;
    if (rated.length >= 5) {
      const avg = (a) => a.reduce((t, g) => t + g.h * (g.n || 1), 0) / a.reduce((t, g) => t + (g.n || 1), 0);
      const from = avg(rated.slice(0, -3)), to = avg(rated.slice(-3));
      if (from - to >= TILT_DROP && rated[rated.length - 1].h < 1) drop = { from, to, n: 3 };
    }
    if (streak < TILT_STREAK && !drop) return null;
    return { streak: streak >= TILT_STREAK ? streak : 0, lost, drop };
  }

  // Win-streak bonus (v4.7.2): Competitive wins in a row, newest first, each above your team's average
  // (performance multiplier 1.0+). 2+ means your next such win gets Karasu's x1.15 (x1.20 from 3) bonus,
  // see model.js streakBonus. 0 for games cached before v4.7.2 (no multiplier yet) until the cache refreshes.
  function hotStreak(games) {
    let k = 0;
    for (const g of games || []) {
      if (g.ty && g.ty !== "Competitive") continue;
      if (g.win && g.pm >= 1) k++; else break;
    }
    return k;
  }

  // Loss-streak penalty (v7.6.3): Competitive losses in a row, newest first, each below your team's average.
  // 3+ means Karasu cuts your next win, see model.js lossPenalty.
  function coldStreak(games) {
    let k = 0;
    for (const g of games || []) {
      if (g.ty && g.ty !== "Competitive") continue;
      if (!g.win && g.pm != null && g.pm < 1) k++; else break;
    }
    return k;
  }

  // Cached games, refreshed when older than FRESH (or when force is set). Calls back once with the
  // cache (if any) and again after a successful fetch. Failing fetches keep the cache.
  function load(steam, cb, force) {
    if (!steam) { cb(null); return; }
    // try: after the extension is reloaded the old copy in open tabs can't reach storage (v6.5.0).
    try { chrome.storage.local.get({ [KEY]: null }, async (v) => {
      const c = v?.[KEY]?.steam === String(steam) ? v[KEY] : null;
      if (c) cb(c);
      if (c && !force && Date.now() - c.t < FRESH) return;
      try {
        const fresh = { steam: String(steam), t: Date.now(), games: await fetchGames(steam) };
        try { chrome.storage.local.set({ [KEY]: fresh }); } catch { /* extension reloaded */ }
        cb(fresh);
      } catch { if (!c) cb(null); }
    }); } catch { cb(null); }
  }

  globalThis.KarasuSession = { fetchGames, session, tilt, hotStreak, coldStreak, load, KEY, GAP, FRESH };
})();
