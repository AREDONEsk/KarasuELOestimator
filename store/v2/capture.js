// Draws the real content.js decorations on the demo pages in store/v2/fixtures.js and saves crops
// to store/v2/shots/ for the v2 showcase pages. The Karasu API is mocked with the demo data.
// Usage: node store/v2/capture.js   (ONLY=match | pages | queue | new: just those shots, so the four can run side by side; new:
//   rows-finished, hover-card, profile-consistency, profile-bestmap(-open), top10-*)
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
const D = require("./demo");
const F = require("./fixtures");
const ROOT = path.join(__dirname, "..", "..");
const OUT = path.join(__dirname, "shots");
fs.mkdirSync(OUT, { recursive: true });

const everyone = [...D.teams.flatMap((t) => t.players), ...D.queue.filter((p) => p.name), ...D.board.map(([name, elo, r, r10, , , n]) => ({ name, elo, r, r10, games: n || 30 }))];
const bySteam = new Map(everyone.map((p) => [F.steamOf(p.name), p]));
// Profile player (Quillon): 1.46 avg, rising.
const PROFILE = { steam: "76561198099999999", r: 1.66, r10: 1.78, lo: 1.28, hi: 2.02 };
// 30 ratings newest first, whose last-10 and last-30 means match r10 and r.
function games(r, r10, lo = r - 0.32, hi = r + 0.34) {
  const rest = (30 * r - 10 * r10) / 20;
  const spread = (m, n, k) => Array.from({ length: n }, (_, i) => +(m + ((i % 2 ? 1 : -1) * (lo < m ? Math.min(m - lo, hi - m) : 0.2) * ((i % 5) / 4 + 0.15) / 1.15) * (k || 1)).toFixed(3));
  const a = spread(r10, 10), b = spread(rest, 20);
  const fix = (xs, m) => { const d = m - xs.reduce((s, x) => s + x, 0) / xs.length; return xs.map((x) => +(x + d).toFixed(3)); };
  return [...fix(a, r10), ...fix(b, rest)];
}
// Consistency rows (v5.3.2+): steady games around the player's own average.
function conData(steam) {
  const p = steam === PROFILE.steam ? PROFILE : bySteam.get(steam) || { r: 1.2 };
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const gauss = () => { let t = 0; for (let i = 0; i < 6; i++) t += rnd(); return (t - 3) / 0.707; };
  const rows = Array.from({ length: 34 }, (_, i) => { const z = gauss() * 0.55, r = Math.max(0.3, p.r + 0.35 * z);
    return { hltv_rating: r.toFixed(2), adr: Math.max(20, 70 + 18 * p.r + 20 * z).toFixed(1), kpr: Math.max(0.1, 0.6 * p.r + 0.22 * z).toFixed(3),
      dpr: Math.max(0.2, 0.66 - 0.08 * z).toFixed(3), kast_pct: (76 + 4 * z).toFixed(1), rounds_played: 22, match_id: `cn${i}` }; });
  return { v_player_match_map_hltv: rows, v_player_elo: rows.map((x) => ({ match_id: x.match_id, expected_score: 0.5 })) };
}
// Best map (v5.3.3+): Quillon's last 100 maps; Ancient is the clear best, Train the worst.
function bestMapData() {
  const MAPS = [["de_ancient", 14, 4, 1.92], ["de_mirage", 11, 6, 1.71], ["de_anubis", 9, 6, 1.63], ["de_dust2", 8, 6, 1.58], ["de_inferno", 7, 6, 1.52], ["de_nuke", 6, 6, 1.49], ["de_train", 3, 6, 1.31]];
  const w = [], l = [], h = [];
  let k = 0;
  for (const [name, wn, ln, r] of MAPS) for (let i = 0; i < wn + ln; i++, k++) {
    const id = `bm${k}`, at = new Date(NOW - k * 0.3 * 864e5).toISOString();
    (i < wn ? w : l).push({ match_id: id, started_at: at, map: { name, label: null } });
    h.push({ match_id: id, hltv_rating: (r + ((i % 3) - 1) * 0.06).toFixed(2), adr: (70 + r * 15).toFixed(1) });
  }
  return { w, l, h };
}
// Map veto in progress: 3 of 7 maps banned. Each player gets a record per map (deterministic).
const POOL = D.veto.pool;
const VETO = { match_maps: [], map_veto_picks: D.veto.banned.map((n) => ({ type: "Ban", map: { name: n } })),
  options: { map_pool: { maps: POOL.map((n) => ({ name: n, label: null })) } } };
// How each team does on each map (team 0 = the viewer's): win share and HLTV shift.
const MAP_BIAS = { de_ancient: [0.62, 0.12, 0.45, -0.02], de_anubis: [0.38, -0.12, 0.6, 0.08], de_mirage: [0.55, 0.04, 0.5, 0.0],
  de_dust2: [0.5, 0.06, 0.42, -0.06], de_inferno: [0.5, 0, 0.5, 0], de_nuke: [0.5, 0, 0.5, 0], de_train: [0.5, 0, 0.5, 0] };
function mapRecords() {
  const w = [], l = [], h = [];
  D.teams.forEach((t, ti) => t.players.forEach((p, pi) => POOL.forEach((m, mi) => {
    const [wr, dh] = MAP_BIAS[m].slice(ti * 2, ti * 2 + 2);
    const n = 6 + ((pi * 3 + mi * 5) % 9), wins = Math.round(n * Math.min(0.9, Math.max(0.1, wr + ((pi % 3) - 1) * 0.06)));
    const steam_id = F.steamOf(p.name);
    for (let i = 0; i < n; i++) {
      (i < wins ? w : l).push({ steam_id, map: { name: m } });
      h.push({ steam_id, hltv_rating: (p.r + dh + ((i % 3) - 1) * 0.1).toFixed(2), match_map: { map: { name: m } } });
    }
  })));
  return { w, l, h };
}
// Stand-in map art (abstract, not the real map screenshots): a tinted dusk scene per map.
const HUES = { de_ancient: 150, de_anubis: 40, de_inferno: 15, de_mirage: 30, de_nuke: 200, de_dust2: 45, de_train: 220 };
function mapSvg(name) {
  const hue = HUES[name] ?? 260;
  let seed = [...name].reduce((s, c) => s + c.charCodeAt(0), 0);
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  let blocks = "";
  for (let x = -20; x < 480; x += 30 + rnd() * 50) {
    const w = 40 + rnd() * 80, hgt = 60 + rnd() * 120;
    blocks += `<rect x="${x.toFixed(0)}" y="${(270 - hgt).toFixed(0)}" width="${w.toFixed(0)}" height="${hgt.toFixed(0)}" fill="hsl(${hue} 25% ${(10 + rnd() * 10).toFixed(0)}%)"/>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="270" viewBox="0 0 480 270">
    <defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="hsl(${hue} 55% 55%)"/><stop offset="1" stop-color="hsl(${(hue + 30) % 360} 45% 22%)"/></linearGradient></defs>
    <rect width="480" height="270" fill="url(#g)"/><circle cx="${(80 + rnd() * 320).toFixed(0)}" cy="70" r="34" fill="hsl(${hue} 80% 80%)" opacity=".5"/>${blocks}</svg>`;
}
// Profile clashes: you (Nightjar) and the profile player, newest first.
const ME = F.steamOf(D.viewer);
const NOW = Date.parse("2026-12-01T20:30:00Z");
function clashData() {
  const m = [], h = [], e = [];
  D.clashes.forEach(([together, win, map, us, them, rMe, rThem, d, ago], i) => {
    const id = `c1a5h000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`;
    const lp = together ? [{ steam_id: ME }, { steam_id: PROFILE.steam }] : [{ steam_id: ME }];
    m.push({ id, created_at: new Date(NOW - ago * 86400000 - i * 3600000).toISOString(), status: "Finished", winning_lineup_id: win ? "L1" : "L2",
      lineup_1_id: "L1", lineup_2_id: "L2", lineup_1: { lineup_players: lp },
      match_maps: [{ map: { name: map, label: null }, lineup_1_score: us, lineup_2_score: them, winning_lineup_id: win ? "L1" : "L2" }] });
    h.push({ steam_id: ME, match_id: id, hltv_rating: rMe, rounds_played: us + them }, { steam_id: PROFILE.steam, match_id: id, hltv_rating: rThem, rounds_played: us + them });
    e.push({ match_id: id, elo_change: d });
  });
  return { m, h, e };
}
function rivalMatches() {
  const P = (steam, name, elo) => ({ steam_id: steam, player: { name, elo: { competitive: elo } } });
  const me = P(PROFILE.steam, "Quillon", 3560), out = [];
  const add = (opp, win) => out.push({ created_at: new Date(NOW - out.length * 7 * 3600e3).toISOString(), winning_lineup_id: win ? "A" : "B",
    lineup_1_id: "A", lineup_2_id: "B", lineup_1: { lineup_players: [me] }, lineup_2: { lineup_players: [opp] } });
  const opp = (n) => { const p = everyone.find((x) => x.name === n); return P(F.steamOf(n), n, p.elo); };
  [["Mantis", "LLLLLL"], ["Kestrel", "LLLWL"], ["Vortex", "LLWL"], ["Glacier", "WWLWW"], ["Ember", "WLW"]].forEach(([n, rs]) => [...rs].forEach((c) => add(opp(n), c === "W")));
  return out.sort((a, b) => 0);
}
// Elo change per player in the finished match shown in the Match overview drawer (team 0 won).
const DRAWER = [[24, 15, 4, 96.2, 21], [27, 14, 3, 104.8, 26], [12, 17, 6, 61.4, 9], [16, 16, 7, 78.3, 14], [22, 12, 5, 91.7, 19]];
// FACEIT level from Elo (FACEIT's CS2 bands).
const fcLevel = (e) => [500, 750, 900, 1050, 1200, 1350, 1530, 1750, 2000].filter((x) => e > x).length + 1;
const fcOf = (name) => { const e = D.faceit[name]; return e ? { faceit_elo: e, faceit_skill_level: fcLevel(e), faceit_nickname: name.toLowerCase() + "_fc" } : { faceit_elo: null, faceit_skill_level: null, faceit_nickname: null }; };
const nameBySteam = new Map(everyone.map((p) => [F.steamOf(p.name), p.name]));
function api(body) {
  const r = api0(body);
  if (process.env.LOGALL) { const q = JSON.parse(body || "{}"); console.error("Q", (q.query || "").slice(0, 160).replace(/\s+/g, " "), "=>", JSON.stringify(r).slice(0, 160)); }
  return r;
}
// Impact (v5.4.2+): the last 30 maps with opening / trade numbers, those maps' clutches and everyone's kills. k = 0..1 strength.
function impactData(k) {
  const r = [], c = [], t = [];
  for (let i = 0; i < 30; i++) {
    const mm = `im${i}`, kills = Math.round(12 + k * 10 + (i % 4));
    r.push({ match_map_id: mm, lineup_id: "L1", kills, deaths: 15, rounds: 22, open_kills: Math.round(2 + k * 4 + (i % 3)), open_deaths: Math.round(4 - k * 2 + (i % 2)),
      trade_kill_successes: Math.round(1 + k * 3 + (i % 2)), traded_death_successes: Math.round(2 + k * 2), match: { id: mm, winning_lineup_id: i % 3 !== 2 ? "L1" : "L2" } });
    for (const x of [kills, 14, 16, 18, 13].map((x, j) => (j ? x + ((i + j) % 5) : x))) t.push({ match_map_id: mm, lineup_id: "L1", kills: x });
    if (i % 2 === 0) c.push({ match_map_id: mm, against_count: 2 + (i % 3), outcome: i % (k > 0.8 ? 4 : 10) === 0 ? "won" : "lost" });
  }
  return { r, c, t };
}
const impactK = (s) => (s === PROFILE.steam ? 0.8 : 0.62);
// Karasu XP levels (v6.8.6+), made up: rings on match rows and queue cards, the hover card frame, the profile's progression bar.
const XP = { Nightjar: 412, PixelFox: 268, Quill: 57, Ember: 134, Halcyon: 655, Kestrel: 1000, Vortex: 318, Glacier: 512, Mantis: 86, Driftwood: 233,
  Brindle: 640, Tern: 230, Saffron: 905, Moth: 118, Wren: 760 };
function api0(body) {
  const q = JSON.parse(body || "{}");
  const text = q.query || "";
  const sv = String(q.variables?.s ?? "");
  if (text.includes("v_match_clutches")) { const d = impactData(impactK(sv)); return { data: { v_match_clutches: d.c, v_player_match_map_roles: d.t } }; }
  if (text.includes("open_kills")) return { data: { v_player_match_map_roles: impactData(impactK(sv)).r, v_player_elo: [{ updated_elo: (bySteam.get(sv) || { elo: 3560 }).elo }] } };
  // The hover card's role (v5.9.7).
  if (/v_player_match_map_roles\(where: \{ steam_id: \{ _eq: \$s \}/.test(text)) return { data: { v_player_match_map_roles: Array.from({ length: 30 }, (_, i) => ({ role: ["Sniper", "Sniper", "Entry", "Rifler"][i % 4], rounds: 22 })) } };
  // Win-streak bonus on the Fancy Queue Page's flags (v7.0.7+): Nightjar 3 wins in a row, Saffron 5.
  if (/ h0: v_player_elo/.test(text)) {
    const data = {};
    for (const [k, v] of Object.entries(q.variables || {})) data[k] = [...Array({ Nightjar: 3, Saffron: 5 }[nameBySteam.get(String(v))] || 0).fill({ match_result: "win", performance_multiplier: 1.1 }), { match_result: "loss", performance_multiplier: 1 }];
    return { data };
  }
  // --- v5.4.0 store set: Consistency, Behaviour, Best map, hover cards, BROKE STREAK ---
  // Consistency (v5.3.2+): 34 steady games for anyone asked (Locked in, the cyan top band).
  if (/kpr dpr (kast_pct )?rounds_played match_id/.test(text)) return { data: conData(sv) };
  // Behaviour (v5.3.3+): one sanction-free month, but a single missed accept for the profile player.
  if (/player_sanctions\(where: \{ player_steam_id: \{ _eq: \$s/.test(text))
    return { data: { player_sanctions: sv === PROFILE.steam ? [{ type: "queue_restriction", reason: "Did not accept a match", created_at: new Date(NOW - 13 * 864e5).toISOString(), remove_sanction_date: new Date(NOW - 13 * 864e5).toISOString() }] : [] } };
  // Best map (v5.3.3+): the last 100 maps with dates and match IDs.
  if (/v_player_map_wins\(where: \{ steam_id: \{ _eq: \$s \} \}, order_by: \{ started_at/.test(text)) return { data: bestMapData() };
  // Hover cards (v5.3.6+): the player's latest Elo and name.
  if (/limit: 1\) \{ updated_elo \}/.test(text)) return { data: { v_player_elo: [{ updated_elo: (bySteam.get(sv) || { elo: 3560 }).elo }] } };
  if (/players\(where: \{ steam_id: \{ _eq: \$s \} \}, limit: 1\) \{ name \}/.test(text)) return { data: { players: [{ name: nameBySteam.get(sv) || "Quillon" }] } };
  // BROKE STREAK (v5.2.7 rows): this finished match's results; Nightjar's team won.
  if (/v_player_elo\(where: \{ match_id: \{ _eq: \$m \} \}\) \{ player_steam_id match_result performance_multiplier match_created_at/.test(text))
    return { data: { v_player_elo: D.teams.flatMap((t, ti) => t.players.map((p, i) => ({ player_steam_id: F.steamOf(p.name), match_result: ti ? "loss" : "win",
      performance_multiplier: ti ? "0.9" : i === 2 ? "0.92" : "1.1", match_created_at: "2026-12-01T19:00:00Z" }))) } };
  // ... and the Competitive games before it: Kestrel came in on 3 bonus wins, Driftwood on 2.
  if (/\bg0: v_player_elo\(where: \{ player_steam_id: \{ _eq: \$p0 \}, match_created_at: \{ _lt: \$t \}/.test(text)) {
    const W = { match_result: "win", performance_multiplier: "1.12" }, L = { match_result: "loss", performance_multiplier: "0.9" };
    const before = { Kestrel: [W, W, W, L], Driftwood: [W, W, L] }, data = {};
    for (const [k, v] of Object.entries(q.variables || {})) if (/^p\d+$/.test(k)) data["g" + k.slice(1)] = before[nameBySteam.get(String(v))] || [L];
    return { data };
  }
  // v4.8.4+ merges simultaneous queries (q0__ aliases); open() splits them back into single queries.
  // (v5.4.0 store set: merged requests are now split back by test/gq-split.js, see open().)
  // Hot streak before this match (v4.2.7+): you (Nightjar) won your last 3, each above your team's average.
  if (text.includes("performance_multiplier")) return { data: { v_player_elo: String(q.variables?.s) === ME
    ? ["win", "win", "win", "loss", "win"].map((r, i) => ({ match_id: "h" + i, type: "Competitive", match_result: r, performance_multiplier: i < 3 ? "1.18" : "0.9" })) : [] } };
  // Made-up sanction history (never real players'): Mantis a few conduct sanctions, Vortex one ghosting.
  if (text.includes("player_sanctions")) {
    const S = (n, type, reason, day, min) => ({ player_steam_id: F.steamOf(n), type, reason, created_at: new Date(Date.UTC(2026, 10, day, 20)).toISOString(),
      remove_sanction_date: min == null ? null : new Date(Date.UTC(2026, 10, day, 20) + min * 60000).toISOString() });
    return { data: { player_sanctions: [S("Mantis", "queue_restriction", "Toxicity", 28, 1440), S("Mantis", "queue_restriction", "Left a match before it ended", 22, 15),
      S("Mantis", "warn", "Griefing", 9, null), S("Vortex", "queue_restriction", "Ghosting", 19, 720)] } };
  }
  // Teammate synergy under the queue cards ("With you N%"): Moth has never played with you.
  if (/ s0: matches\(/.test(text)) {
    const WL = { Brindle: [23, 9], Tern: [9, 13], Saffron: [14, 6], Moth: [0, 0] }, data = {};
    for (const [k, v] of Object.entries(q.variables || {})) if (k !== "a") {
      const [w, l] = WL[nameBySteam.get(String(v))] || [0, 0];
      const g = (win) => ({ winning_lineup_id: win ? "L1" : "L2", lineup_1_id: "L1", lineup_2_id: "L2", lineup_1: { lineup_players: [{ steam_id: ME }] } });
      data[k.replace("b", "s")] = [...Array.from({ length: w }, () => g(true)), ...Array.from({ length: l }, () => g(false))];
    }
    return { data };
  }
  // Archenemy: you lost your last 5 against Driftwood; a mixed record against the others.
  if (/p0: matches\(/.test(text)) {
    const data = {};
    for (const [k, s] of Object.entries(q.variables || {})) if (/^p\d+$/.test(k)) {
      const ae = s === F.steamOf("Driftwood"), n = ae ? 5 : 3;
      data[k] = Array.from({ length: n }, (_, i) => ({ created_at: new Date(Date.UTC(2026, 10, 30 - i * 3)).toISOString(),
        winning_lineup_id: ae || i === 1 ? "B" : "A", lineup_1_id: "A", lineup_2_id: "B", lineup_1: { lineup_players: [{ steam_id: ME }] } }));
    }
    return { data };
  }
  if (text.includes("winning_lineup_id") && text.includes("v_player_elo")) return { data: clashData() };
  // Profile nemeses (Rivals, v3.1.5+): Quillon lost the last 6 to Mantis (Archenemy), and keeps losing to Kestrel and Vortex.
  if (text.includes("lineup_2 { lineup_players { steam_id player")) return { data: { m: rivalMatches() } };
  // This match's ratings, for the MVP pill (v3.2.1+): the demo MVP is the first player.
  if (/v_player_match_map_hltv\(where: \{ match_id/.test(text)) return { data: { v_player_match_map_hltv: [{ steam_id: F.steamOf(D.teams[0].players[0].name), hltv_rating: "1.48", rounds_played: 24 }] } };
  if (/v_player_elo\(where: \{ match_id/.test(text)) return { data: { v_player_elo: D.teams[0].players.map((p, i) => ({ player_steam_id: F.steamOf(p.name), elo_change: DRAWER[i][4] })) } };
  if (/players\(where: \{ name/.test(text)) {
    const data = {};
    for (const [k, n] of Object.entries(q.variables || {})) data[k.replace("n", "p")] = bySteam.has(F.steamOf(n)) && F.steamOf(n) !== "76561198000000000" ? [{ steam_id: F.steamOf(n) }] : [];
    return { data };
  }
  if (/players\(where: \{ steam_id: \{ _in/.test(text)) return { data: { players: (q.variables?.s || []).map((s) => ({ steam_id: s, ...fcOf(nameBySteam.get(String(s))) })) } };
  // Your own map records on the queue page's map preference cards (v3.6.3+); none on Train.
  if (/v_player_map_wins\(where: \{ steam_id: \{ _eq/.test(text)) {
    const R = { de_ancient: [14, 8, 1.24], de_anubis: [9, 11, 0.98], de_inferno: [6, 9, 0.91], de_mirage: [12, 7, 1.19], de_nuke: [5, 3, 1.32], de_dust2: [10, 10, 1.06] };
    const data = { w: [], l: [], h: [] };
    for (const [n, [w, l, hl]] of Object.entries(R)) {
      const map = { name: n, label: null };
      for (let i = 0; i < w; i++) data.w.push({ map });
      for (let i = 0; i < l; i++) data.l.push({ map });
      for (let i = 0; i < w + l; i++) data.h.push({ hltv_rating: (hl + ((i % 3) - 1) * 0.05).toFixed(2), adr: 78, kpr: 0.72, dpr: 0.66, rounds_played: 22, match_map: { map } });
    }
    return { data };
  }
  // Roles (v5.1.3+, Combat tab Primary/Secondary) for queue cards and match room rows, all made up.
  if (text.includes("v_player_match_map_roles")) {
    const mk = (spec) => spec.flatMap(([role, maps, rounds]) => Array(maps).fill({ role, rounds }));
    const R = { Brindle: [["Entry", 13, 21], ["Rifler", 12, 20], ["Support", 5, 20]], Tern: [["Support", 12, 22], ["Rifler", 14, 21], ["Entry", 4, 20]],
      Nightjar: [["Sniper", 11, 22], ["Entry", 7, 21], ["Rifler", 12, 20]], Saffron: [["Entry", 14, 22], ["Sniper", 7, 21], ["Rifler", 9, 20]],
      Moth: [["Rifler", 24, 21], ["Support", 4, 19], ["Entry", 2, 20]],
      PixelFox: [["Entry", 12, 21], ["Rifler", 18, 20]], Quill: [["Support", 13, 21], ["Rifler", 17, 20]], Ember: [["Rifler", 26, 21], ["Entry", 4, 20]],
      Halcyon: [["Sniper", 15, 22], ["Rifler", 15, 20]], Kestrel: [["Sniper", 14, 22], ["Entry", 7, 21], ["Rifler", 9, 20]],
      Vortex: [["Support", 12, 21], ["Rifler", 18, 20]], Glacier: [["Entry", 13, 21], ["Support", 7, 20], ["Rifler", 10, 20]],
      Mantis: [["Rifler", 27, 21], ["Support", 3, 20]], Driftwood: [["Support", 11, 21], ["Entry", 8, 21], ["Rifler", 11, 20]] };
    const data = {};
    for (const [k, v] of Object.entries(q.variables || {})) if (/^s\d+$/.test(k)) data[k.replace("s", "r")] = mk(R[nameBySteam.get(String(v))] || []);
    return { data };
  }
  // Current form (v4.6.3+): the last 30 games per player, aliased p0, p1, ... with the Steam ID inline.
  {
    const ms = [...text.matchAll(/(p\d+): v_player_match_map_hltv\(where: \{ steam_id: \{ _eq: "(\d+)" \}/g)];
    if (ms.length) {
      const data = {};
      for (const m of ms) { const p = bySteam.get(m[2]); data[m[1]] = p ? games(p.r, p.r10, p.lo, p.hi).map((h) => ({ hltv_rating: h })) : []; }
      return { data };
    }
  }
  if (text.includes("v_player_map_wins")) return { data: { ...mapRecords(), s: VETO } };
  if (text.includes("map_veto_picks")) return { data: { s: VETO } };
  if (text.includes("lineup_1")) {
    const team = (t) => ({ lineup_players: t.players.map((p) => ({ party_id: p.party ? "party-" + p.party : "solo-" + p.name,
      player: { name: p.name, country: p.cc, steam_id: F.steamOf(p.name), ...fcOf(p.name) } })) });
    return { data: { matches_by_pk: { lineup_1: team(D.teams[0]), lineup_2: team(D.teams[1]) } } };
  }
  if (text.includes("_aggregate")) {
    const data = {};
    for (const m of text.matchAll(/([pq])(\d+): v_player_match_map_hltv_aggregate\(where: \{ steam_id: \{ _eq: "(\d+)" \} \}/g)) {
      const p = bySteam.get(m[3]);
      data[m[1] + m[2]] = { aggregate: m[1] === "p" ? { count: p?.games ?? 30, avg: { hltv_rating: p?.r ?? 1 } } : { avg: { hltv_rating: p?.r10 ?? 1 } } };
    }
    return { data };
  }
  // The profile's last 30 games with Elo after each (Plays like form graph, Level outlook win rate):
  // 59 HLTV rows rising toward the profile's form, and 30 results ending at the profile's Elo.
  if (/v_player_elo\(where: \{ player_steam_id: \{ _eq: \$s/.test(text) && sv !== PROFILE.steam && bySteam.has(sv)) {
    const p = bySteam.get(sv);
    return { data: { v_player_match_map_hltv: games(p.r, p.r10, p.lo, p.hi).map((h, i) => ({ match_id: `x${i}`, hltv_rating: h })),
      v_player_elo: Array.from({ length: 15 }, (_, i) => ({ match_id: `x${i}`, match_result: i % 3 ? "win" : "loss", updated_elo: p.elo })) } };
  }
  if (/v_player_elo\(where: \{ player_steam_id: \{ _eq: \$s/.test(text)) {
    const n = Number(text.match(/limit: (\d+)\) \{ hltv_rating/)?.[1] || 30);
    const hl = [...games(PROFILE.r, PROFILE.r10, PROFILE.lo, PROFILE.hi), ...games(1.38, 1.30, 1.0, 1.75).slice(0, 29)]
      .map((h, i) => ({ match_id: `pm${i}`, hltv_rating: h }));
    const res = "WWLWWWLWWWWLWLWWLWWLLWLWWLWLLW"; // newest first
    const elo = [];
    let e = 3560;
    for (let i = 0; i < 30; i++) { const win = res[i] === "W"; elo.push({ match_id: `pm${i}`, match_result: win ? "win" : "loss", updated_elo: e }); e -= win ? 23 : -18; }
    return { data: { v_player_match_map_hltv: hl.slice(0, n), v_player_elo: text.includes("updated_elo") ? elo : elo.slice(0, 15) } };
  }
  if (text.includes("v_player_match_map_hltv")) {
    const s = String(q.variables?.s);
    const p = s === PROFILE.steam ? PROFILE : bySteam.get(s);
    const xs = p ? games(p.r, p.r10, p.lo, p.hi) : [];
    return { data: { v_player_match_map_hltv: xs.map((h) => ({ hltv_rating: h })) } };
  }
  if (process.env.LOGQ) console.error("UNMOCKED", text.slice(0, 300).replace(/\s+/g, " "), JSON.stringify(q.variables || {}).slice(0, 200));
  return { data: {} };
}

function ladder() {
  const named = { 36: ["Ibis", 3612], 37: ["Petrel", 3604], 38: ["Quillon", 3560, PROFILE.steam], 39: ["Shrike", 3474], 40: ["Rook", 3422] };
  const rows = Array.from({ length: 50 }, (_, i) => {
    const rank = i + 1, n = named[rank];
    return n ? { rank, steam_id: n[2] || `7656119800000${1000 + rank}`, name: n[0], elo: n[1], wins: 60, losses: 50 }
      : { rank, steam_id: `7656119800000${1000 + rank}`, name: `Player${rank}`, elo: rank < 36 ? 4980 - (rank - 1) * 40 : 3422 - (rank - 40) * 8, wins: 60, losses: 50 };
  });
  return { total: 1200, page: 0, pageSize: 50, rows };
}

// Queue page ladder (Queue Ladder Chase bar, v3.6.5+): you (Nightjar, 3,346) at #31, a close race ahead, one behind.
function queueLadder() {
  const named = { 28: ["Corvid", 3389], 29: ["Larkspur", 3361], 30: ["Sable", 3351], 31: ["Nightjar", 3346, ME], 32: ["Pinion", 3331] };
  const rows = Array.from({ length: 50 }, (_, i) => {
    const rank = i + 1, n = named[rank];
    return n ? { rank, steam_id: n[2] || `7656119800000${2000 + rank}`, name: n[0], elo: n[1], wins: 60, losses: 50 }
      : { rank, steam_id: `7656119800000${2000 + rank}`, name: `Player${rank}`, elo: rank < 28 ? 3389 + (28 - rank) * 48 : 3331 - (rank - 32) * 9, wins: 60, losses: 50 };
  });
  return { total: 1200, page: 0, pageSize: 50, rows };
}
let ladderFor = ladder;
let PAUSE = true; // freeze CSS animations on the captured pages (off for the Top 10 moment frames)

async function open(browser, url, html, sync, local, viewport, clock) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: 3 });
  await page.addInitScript(() => { let s = 7; Math.random = () => (s = (s * 16807) % 2147483647) / 2147483647; }); // the same picture on every render
  if (clock) await page.clock.setFixedTime(new Date(clock));
  await page.addInitScript(([sync, local]) => {
    const area = (data) => ({ get: (d, cb) => cb({ ...d, ...Object.fromEntries(Object.keys(d).filter((k) => k in data).map((k) => [k, data[k]])) }), set: () => {}, remove: () => {} });
    window.chrome = { runtime: { id: "demo" }, storage: { sync: area(sync), local: area(local), onChanged: { addListener() {} } } };
  }, [sync, local]);
  page.on("pageerror", (e) => console.error("page error:", e.message));
  await page.route("https://karasu.live/**", (r) => {
    const art = r.request().url().match(/maps\/screenshots\/([\w%]+)\.webp/);
    if (art) return r.fulfill({ contentType: "image/svg+xml", body: mapSvg(decodeURIComponent(art[1])) });
    // Karasu's own leaderboard (first page): the demo profile player sits at #38, 44 Elo behind #37 Driftwood,
    // so the profile's ladder-chasing line and rank ticks show.
    if (/\/api\/leaderboard/.test(r.request().url())) return r.fulfill({ contentType: "application/json", body: JSON.stringify(ladderFor()) });
    // Karasu's own Karasu+ mark (their file, not kept in this repo): PLUS_SVG=path/to/karasu-plus.svg
    if (/karasu-plus\.svg/.test(r.request().url())) return process.env.PLUS_SVG ? r.fulfill({ contentType: "image/svg+xml", body: fs.readFileSync(process.env.PLUS_SVG) }) : r.abort();
    if (r.request().resourceType() !== "document") return r.abort();
    return r.fulfill({ contentType: "text/html", body: html });
  });
  require("../../test/gq-split").install(page);
  await page.route("https://api.karasu.live/**", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(api(r.request().postData())) }));
  // Karasu badges (REST): Kestrel Verified, Glacier PC checked.
  const BADGES = { Kestrel: [["Verified", "verified"]], Glacier: [["Verified by Karasu Staff", "pc_checked"]] };
  await page.route("https://api.karasu.live/identity/**", (r) => {
    const id = r.request().url().split("/").pop(), n = nameBySteam.get(id);
    if (r.request().url().includes("/identity/progress/")) return r.fulfill({ contentType: "application/json", body: JSON.stringify({ level: id === PROFILE.steam ? 731 : XP[n] ?? 0, equippedTitle: null, medals: [] }) });
    r.fulfill({ contentType: "application/json", body: JSON.stringify((BADGES[n] || []).map(([name, key]) => ({ name, description: name, system_key: key }))) });
  });
  await page.goto(url);
  if (PAUSE) await page.addStyleTag({ content: "*, *::before, *::after { animation-play-state: paused !important; }" });
  for (const f of ["model.js", "session.js", "share.js", "content.js"]) await page.addScriptTag({ path: path.join(ROOT, f) });
  return page;
}

// Saved parties (v7.3.8): parties.js + page-bridge.js with a stand-in for Karasu's own store (made-up friends).
async function addParties(page) {
  await page.evaluate((ids) => {
    const fr = ids.map(([steam_id, name]) => ({ steam_id, name, status: "Accepted" }));
    const mm = { friends: fr, friendsLoaded: true, onlinePlayerSteamIds: fr.filter((f) => f.name !== "Quill").map((f) => f.steam_id), currentLobby: null, joinedMatchmakingQueues: {}, async inviteToLobby() {} };
    const n = document.createElement("div"); n.id = "__nuxt"; document.body.append(n);
    n.__vue_app__ = { config: { globalProperties: { $pinia: { _s: new Map([["matchmaking", mm]]), state: { value: { auth: { me: { steam_id: "1", name: "Nightjar" } }, matchmaking: mm } } } } } };
    const get = chrome.storage.sync.get, pick = (...names) => names.map((x) => ids.find((i) => i[1] === x));
    chrome.storage.sync.get = (d, cb) => get(d, (v) => cb(d && "savedParties" in d ? { ...v, featSavedParties: true, savedParties: [{ id: "a", name: "Friday stack", p: pick("Brindle", "Tern", "Saffron", "Moth") }, { id: "b", name: "Trio", p: pick("PixelFox", "Quill") }] } : v));
  }, ["Brindle", "Tern", "Saffron", "Moth", "PixelFox", "Quill"].map((n) => [F.steamOf(n), n]));
  for (const f of ["page-bridge.js", "parties.js"]) await page.addScriptTag({ path: path.join(ROOT, f) });
}

// The Fancy Queue Page (v7.0.7, on by default since v7.4.4): flags, saved parties, Level Bar and the bottom row.
async function queueShots(browser) {
  ladderFor = queueLadder;
  const ql = await open(browser, "https://karasu.live/play", F.queue(), { on: true, mySteam: ME, fancyStay: true }, {}, { width: 1180, height: 780 });
  await addParties(ql);
  await ql.waitForFunction(() => !!document.querySelector('[data-kee-queue="ladder"]')?.shadowRoot.querySelector(".pin.f") && !!document.querySelector("[data-kee-parties]"), null, { timeout: 15000 });
  await ql.waitForTimeout(9000); // roles, streaks and XP arrive one after another
  // Unstoppable: freeze Saffron's lightning mid-strike so the still shows it.
  await ql.addStyleTag({ content: '[data-kee-queue="bolts"] .kb { animation: none !important; opacity: 1 !important; }' });
  await ql.evaluate(() => document.getAnimations().forEach((a) => { a.pause(); a.currentTime = 2000 + (a.effect?.getTiming().delay || 0); }));
  await ql.waitForTimeout(200);
  await ql.screenshot({ path: path.join(OUT, "queue-fancy.png"), clip: { x: 145, y: 0, width: 890, height: 628 } });
  await ql.close();
  ladderFor = ladder;
}

// Queue page ladder for the Top 10 moment (v5.3.0): Nightjar climbed from #13 to #9.
function top10Ladder() {
  const named = { 6: ["Kite", 3452], 7: ["Corvid", 3389], 8: ["Larkspur", 3361], 9: ["Nightjar", 3346, ME], 10: ["Sable", 3340], 11: ["Pinion", 3331] };
  const rows = Array.from({ length: 50 }, (_, i) => {
    const rank = i + 1, n = named[rank];
    return n ? { rank, steam_id: n[2] || `7656119800000${3000 + rank}`, name: n[0], elo: n[1], wins: 60, losses: 50 }
      : { rank, steam_id: `7656119800000${3000 + rank}`, name: `Player${rank}`, elo: rank < 7 ? 3389 + (7 - rank) * 60 : 3331 - (rank - 11) * 9, wins: 60, losses: 50 };
  });
  return { total: 1200, page: 0, pageSize: 50, rows };
}

// Profile middle and right cards (Karasu's "Last 30 games" and "Recent matches" panels) for Consistency,
// Behaviour (v5.3.3) and Best map (v5.3.3).
const SECTIONS = `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Oxanium:wght@400;500;600;700;800&display=swap"><style>
body{margin:0;padding:16px;background:#07080b;font:12px Oxanium,Inter,sans-serif;color:#8f8c84;display:flex;gap:16px;align-items:flex-start}
section{width:430px;background:#0b0c10;border:1px solid #1d1d21;border-radius:12px;padding:14px;display:flex;flex-direction:column;box-sizing:border-box}
.profile-panel-title{color:#fff;font-size:13px;margin:0 0 10px} dl{display:grid;grid-template-columns:repeat(4,1fr);gap:14px;margin:0}
.profile-form-tile dt{font-size:11px} .profile-form-tile dd{margin:0;color:#fff;font-weight:700;font-size:17px}
.profile-form-tile-sub{display:block;color:#8f8c84;font-size:11px;font-weight:400}
.profile-rating-range{display:grid;grid-template-columns:1fr 1fr;border-top:1px solid #1f1f24;margin-top:14px;padding-top:14px}
.profile-rating-range b{display:block;color:#fff;font-size:17px;margin-top:4px}
.profile-form-matches{margin:0;padding:0;list-style:none} .profile-form-matches li{display:grid;grid-template-columns:8px 1fr auto auto;gap:10px;align-items:center;padding:9px 10px;margin-bottom:6px;border-radius:8px;background:#101218;color:#fff}
.profile-form-matches i{width:4px;height:26px;border-radius:2px} .profile-form-matches small{display:block;color:#8f8c84;font-size:10.5px} .profile-form-matches .e{font-weight:700}
</style></head><body>
<div class="profile-identity-standing" style="display:none"><div class="profile-identity-elo">3,560</div></div>
<section class="profile-summary-panel" aria-label="Last 30 games"><div class="profile-form-head"><h2 class="profile-panel-title">Last 30 games</h2></div>
<dl class="profile-form-tiles"><div class="profile-form-tile"><dt>Wins / Losses</dt><dd>20/10 <span class="profile-form-tile-sub">67% win rate</span></dd></div>
<div class="profile-form-tile"><dt>ELO gained</dt><dd>+352 <span class="profile-form-tile-sub">Over 30 games</span></dd></div>
<div class="profile-form-tile"><dt>ADR</dt><dd>96.4 <span class="profile-form-tile-sub">Damage / round</span></dd></div>
<div class="profile-form-tile"><dt>Rating</dt><dd>1.66 <span class="profile-form-tile-sub">Average</span></dd></div></dl>
<div class="profile-rating-range"><div>Current ELO<b>3,560</b></div><div>Peak / lowest<b>3,574 / 3,208</b></div></div></section>
<section class="profile-summary-panel" aria-label="Recent matches"><div class="profile-panel-heading"><h2 class="profile-panel-title">Recent matches</h2></div>
<ul class="profile-form-matches">${[["Ancient", "13–6", "+26", "#4ade80"], ["Mirage", "13–10", "+23", "#4ade80"], ["Train", "9–13", "−18", "#f87171"]]
  .map(([m, sc, e, c]) => `<li><i style="background:${c}"></i><span>${m}<small>${sc} · Competitive</small></span><span class="e" style="color:${c}">${e}</span><span></span></li>`).join("")}</ul></section></body></html>`;

async function newShots(browser) {
  const me = { on: true, featFaceit: true, featHideWL: true, featMatches: true, mySteam: ME, rating: 1.14, ratingAuto: true, myElo: 3346, ratingLow: 0.86, ratingHigh: 1.74 };
  // (1) A finished match: enemy rows with the Role tile (v5.2.5) and the BROKE STREAK wash (v5.2.7).
  const fm = await open(browser, `https://karasu.live/matches/${D.matchId}`, F.match().replace(">Live<", ">Finished<"), me, {}, { width: 1140, height: 2400 });
  await fm.locator('[data-kee-row="bs"]').first().waitFor({ timeout: 10000 }).catch(() => console.error("no BROKE STREAK"));
  await fm.locator('[data-kee-row="sc"]').first().waitFor({ timeout: 8000 }).catch(() => console.error("no sanctions pill"));
  await fm.waitForTimeout(5000); // roles: one request per 3 s
  await fm.evaluate(() => document.getAnimations().forEach((a) => { try { a.finish(); } catch { a.pause(); a.currentTime = 1500; } }));
  await fm.locator("article.match-overview__team").nth(1).screenshot({ path: path.join(OUT, "rows-finished.png") });
  await fm.close();

  // (2) Hover card (v5.3.6) on a leaderboard name.
  const lb = await open(browser, "https://karasu.live/leaderboard", F.leaderboard(), { on: true, featFaceit: true, mySteam: ME }, { lbSortFaceit: true }, { width: 680, height: 900 });
  await lb.waitForTimeout(2500);
  await lb.locator('td.nm a:has-text("Wren")').first().hover();
  await lb.waitForFunction(() => document.querySelector("[data-kee-hc]")?.shadowRoot.querySelector(".tiles"), null, { timeout: 8000 }).catch(() => console.error("no hover card"));
  await lb.waitForTimeout(600);
  {
    const c = await lb.evaluate(() => { const r = document.querySelector("[data-kee-hc]").shadowRoot.querySelector(".c").getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
    const a = await lb.locator('td.nm a:has-text("Wren")').first().boundingBox();
    console.log("hover card", c, a);
    const x0 = Math.max(0, Math.min(a.x, c.x) - 16), y0 = Math.max(0, Math.min(a.y, c.y) - 12);
    await lb.screenshot({ path: path.join(OUT, "hover-card.png"), clip: { x: x0, y: y0, width: Math.max(a.x + a.width, c.x + c.w) + 16 - x0, height: Math.max(a.y + a.height, c.y + c.h) + 16 - y0 } });
    // The card alone, for the marquee tile.
    await lb.screenshot({ path: path.join(OUT, "hover-card-tile.png"), clip: { x: c.x, y: c.y, width: c.w, height: c.h } });
  }
  await lb.close();

  // (3) Profile sections: Consistency + Behaviour (middle card) and Best map, opened (right card).
  const ps = await open(browser, `https://karasu.live/players/${PROFILE.steam}`, SECTIONS, { on: true, mySteam: ME }, {}, { width: 920, height: 900 }, NOW);
  await ps.waitForFunction(() => document.querySelector("[data-kee-behaviour]") && document.querySelector("[data-kee-bestmap]"), null, { timeout: 10000 }).catch(() => console.error("no behaviour / best map"));
  await ps.waitForTimeout(800);
  await ps.locator("section").first().screenshot({ path: path.join(OUT, "profile-consistency.png") });
  await ps.locator("section").nth(1).screenshot({ path: path.join(OUT, "profile-bestmap.png") });
  await ps.evaluate(() => document.querySelector("[data-kee-bestmap]").shadowRoot.querySelector(".tog")?.click());
  await ps.waitForTimeout(600);
  await ps.locator("section").nth(1).screenshot({ path: path.join(OUT, "profile-bestmap-open.png") });
  await ps.close();

  // (4) Top 10 moment (v5.3.0): a win took Nightjar from #13 to #9 on the global leaderboard.
  ladderFor = top10Ladder; PAUSE = false;
  const lastResult = { k: "1", from: 3324, to: 3346, at: Date.now() - 60e3, id: "m0", ff: 3383, ft: 3416, fs: "ok", floatDone: true, queueDone: false, closed: false,
    cc: "SK", lb: "ok", gf: 13, gt: 9, cf: 2, ct: 1 };
  const tq = await open(browser, "https://karasu.live/play", F.queue(), { on: true, mySteam: ME, fancyStay: true }, { lastResult }, { width: 1180, height: 780 });
  // The countdown ticks #12, #11, #10 (gold, ring, confetti), then lands on #9 for ~1.4 s: shoot it just after it lands.
  await tq.waitForFunction(() => [...document.querySelectorAll("*")].some((e) => e.shadowRoot?.querySelector(".n")?.textContent === "#9"), null, { timeout: 15000, polling: 20 });
  await tq.waitForTimeout(220);
  await tq.screenshot({ path: path.join(OUT, "top10-moment.png") });
  await tq.waitForTimeout(6000);
  await tq.screenshot({ path: path.join(OUT, "top10-end.png") });
  await tq.close();
  ladderFor = ladder; PAUSE = true;
}

const ONLY = process.env.ONLY;
(async () => {
  const browser = await chromium.launch();
  const me = { on: true, featFaceit: true, featHideWL: true, featMatches: true, mySteam: ME, rating: 1.14, ratingAuto: true, myElo: 3346, ratingLow: 0.86, ratingHigh: 1.74 };

  if (ONLY === "queue") { await queueShots(browser); await browser.close(); return; }
  if (ONLY === "new") { await newShots(browser); await browser.close(); return; }
  if (ONLY !== "pages") {
  // Match room: the team cards and Karasu's own rows.
  const m = await open(browser, `https://karasu.live/matches/${D.matchId}`, F.match(), me, {}, { width: 1140, height: 1400 });
  await m.locator("[data-kee-box]").waitFor();
  await m.waitForFunction(() => document.querySelectorAll("[data-kee-veto]").length === 4, null, { timeout: 8000 });
  await m.waitForTimeout(2500); // count-up animations settle
  {
    const a = await m.locator(".veto-map-grid").boundingBox(), b = await m.locator("[data-kee-box]").boundingBox();
    await m.screenshot({ path: path.join(OUT, "veto-cards.png"), clip: { x: b.x, y: a.y, width: b.width, height: b.y + b.height - a.y } });
  }
  await m.locator("[data-kee-box]").screenshot({ path: path.join(OUT, "cards.png") });
  await m.locator("article.match-overview__team").first().screenshot({ path: path.join(OUT, "rows.png") });
  // The enemy team's rows (v4.2.9 store set): FACEIT Elo, form, last-5 strip, Verified / PC checked, Archenemy, Misbehaviour.
  await m.locator('[data-kee-row="sc"]').first().waitFor({ timeout: 8000 }).catch(() => console.error("no sanctions pill"));
  await m.locator('[data-kee-row="vb"]').first().waitFor({ timeout: 8000 }).catch(() => console.error("no badges"));
  await m.waitForTimeout(800);
  await m.locator("article.match-overview__team").nth(1).screenshot({ path: path.join(OUT, "rows-enemy.png") });
  // Mantis's triangle hovered: it opens into "Misbehaviour ×N" with the card of their latest sanctions.
  await m.setViewportSize({ width: 1140, height: 2400 });
  await m.locator('li:has-text("Mantis") [data-kee-row="sc"] .sc').hover();
  await m.waitForTimeout(600);
  {
    const t = await m.locator("article.match-overview__team").nth(1).boundingBox();
    const a = await m.locator('li.match-overview__player:has-text("Mantis")').boundingBox();
    const c = await m.evaluate(() => { const r = document.querySelector('[data-kee-row="sc-card"]').shadowRoot.querySelector(".dd.on").getBoundingClientRect(); return { y: r.y, h: r.height }; });
    await m.screenshot({ path: path.join(OUT, "rows-enemy-hover.png"), clip: { x: t.x, y: a.y - 4, width: t.width, height: c.y + c.h + 10 - a.y + 4 } });
  }
  await m.mouse.move(0, 0);
  // Karasu's rows with the FACEIT Elo switch on: the duo and a player with no linked FACEIT account.
  // The first player is the match MVP (Karasu marks the row li.is-mvp), so the cyan MVP pill and row light show.
  await m.evaluate(() => document.querySelector("article.match-overview__team li.match-overview__player").classList.add("is-mvp"));
  await m.locator('[data-kee-row="mvp"]').waitFor();
  await m.waitForTimeout(1200);
  {
    const a = await m.locator("article.match-overview__team").first().boundingBox(), b = await m.locator("article.match-overview__team").first().locator("li.match-overview__player").nth(2).boundingBox();
    await m.screenshot({ path: path.join(OUT, "rows-faceit.png"), clip: { x: a.x, y: a.y, width: a.width, height: b.y + b.height - 6 - a.y } });
  }
  // v4.9.2 compact panel: the middle column (ELO | FORM toggle, win chances, win/lose tiles) stands in for the
  // old single team card in the promo tiles.
  {
    const r = await m.evaluate(() => { const b = document.querySelector("[data-kee-box]").shadowRoot.querySelector(".ctr").getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height }; });
    const pad = 16;
    await m.screenshot({ path: path.join(OUT, "team-card.png"), clip: { x: r.x - pad, y: r.y - 6, width: r.w + 2 * pad, height: r.h + 12 } });
  }
  // Click an enemy chip: their card switches to that player's win/lose range.
  await m.evaluate(() => {
    const chips = document.querySelector("[data-kee-box]").shadowRoot.querySelectorAll(".side.right .pb");
    chips[2]?.click();
  });
  await m.waitForTimeout(800);
  await m.locator("[data-kee-box]").screenshot({ path: path.join(OUT, "cards-picked.png") });
  await m.close();

  if (ONLY === "match") { await browser.close(); return; }
  }
  // Leaderboard with the FACEIT column, sorted by FACEIT Elo (Form and FACEIT sort pills in the header).
  const lb = await open(browser, "https://karasu.live/leaderboard", F.leaderboard(), { on: true, featFaceit: true }, { lbSortFaceit: true }, { width: 680, height: 800 });
  await lb.waitForTimeout(2500);
  await lb.locator("body").screenshot({ path: path.join(OUT, "leaderboard.png") });
  await lb.close();

  // Profile: Progression, Plays like, Behavior and Nemeses.
  const pr = await open(browser, `https://karasu.live/players/${PROFILE.steam}`, F.profile(), { on: true, mySteam: ME }, {}, { width: 920, height: 900 }, NOW);
  await pr.locator("[data-kee-profile]").waitFor();
  await pr.waitForTimeout(1500);
  await pr.locator(".card").screenshot({ path: path.join(OUT, "profile.png") });
  await pr.locator("[data-kee-profile] .pl").screenshot({ path: path.join(OUT, "plays-like.png") });
  await pr.close();

  if (ONLY === "pages") { await browser.close(); return; }
  await queueShots(browser);
  await newShots(browser);
  await browser.close();
})();
