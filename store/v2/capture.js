// Draws the real content.js decorations on the demo pages in store/v2/fixtures.js and saves crops
// to store/v2/shots/ for the v2 showcase pages. The Karasu API is mocked with the demo data.
// Usage: node store/v2/capture.js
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
  const q = JSON.parse(body || "{}");
  const text = q.query || "";
  // v4.8.4+ merges simultaneous queries (q0__ aliases); the demo API refuses those, so content.js asks
  // each query on its own (its own fallback) and the per-query mocks below keep working.
  if (/\bq\d+__\w+:/.test(text)) return { errors: [{ message: "demo: merged requests not mocked" }] };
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

async function open(browser, url, html, sync, local, viewport, clock) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: 3 });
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
    if (r.request().resourceType() !== "document") return r.abort();
    return r.fulfill({ contentType: "text/html", body: html });
  });
  await page.route("https://api.karasu.live/**", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(api(r.request().postData())) }));
  // Karasu badges (REST): Kestrel Verified, Glacier PC checked.
  const BADGES = { Kestrel: [["Verified", "verified"]], Glacier: [["Verified by Karasu Staff", "pc_checked"]] };
  await page.route("https://api.karasu.live/identity/**", (r) => {
    const n = nameBySteam.get(r.request().url().split("/").pop());
    r.fulfill({ contentType: "application/json", body: JSON.stringify((BADGES[n] || []).map(([name, key]) => ({ name, description: name, system_key: key }))) });
  });
  await page.goto(url);
  await page.addStyleTag({ content: "*, *::before, *::after { animation-play-state: paused !important; }" });
  for (const f of ["model.js", "session.js", "content.js"]) await page.addScriptTag({ path: path.join(ROOT, f) });
  return page;
}

async function queueShots(browser) {
  const lastResult = { k: "1", from: 3324, to: 3346, at: Date.now() - 60e3, id: "m0", ff: 3383, ft: 3416, fs: "ok", cel: null, floatDone: true, queueDone: true, closed: false };
  // Queue page with the Queue Ladder Chase bar under the party (its own store image, v3.6.8).
  ladderFor = queueLadder;
  const ql = await open(browser, "https://karasu.live/play", F.queue(), { on: true, mySteam: ME }, { lastResult }, { width: 860, height: 760 });
  await ql.waitForFunction(() => document.querySelectorAll("[data-kee-qform]").length === 5, null, { timeout: 10000 });
  // The demo party's "First game together" pills sit lower than Karasu's own; give them the room the real page has.
  await ql.addStyleTag({ content: ".queue-party { padding-bottom: 30px; }" });
  await ql.locator('[data-kee-queue="ladder"]').waitFor({ timeout: 10000 });
  await ql.waitForFunction(() => !!document.querySelector('[data-kee-queue="ladder"]')?.shadowRoot.querySelector(".pin.f"), null, { timeout: 10000 });
  await ql.waitForTimeout(1500);
  await ql.evaluate(() => document.getAnimations().forEach((a) => { a.pause(); a.currentTime = 2000 + (a.effect?.getTiming().delay || 0); }));
  await ql.waitForTimeout(200);
  {
    const b = await ql.locator('[data-kee-queue="ladder"]').boundingBox();
    await ql.screenshot({ path: path.join(OUT, "queue-ladder.png"), clip: { x: 0, y: 0, width: 860, height: Math.ceil(b.y + b.height + 22) } });
  }
  // The same page down to the map preference cards with your win % and map HLTV (v4.2.9 store set).
  await ql.setViewportSize({ width: 860, height: 1000 });
  await ql.locator("[data-kee-mappref]").first().waitFor({ timeout: 10000 }).catch(() => console.error("no map prefs"));
  await ql.waitForTimeout(600);
  {
    const g = await ql.locator(".maps-grid").boundingBox();
    await ql.screenshot({ path: path.join(OUT, "queue-maps.png"), clip: { x: 0, y: 0, width: 860, height: Math.ceil(g.y + g.height + 22) } });
  }
  await ql.close();
  ladderFor = ladder;
}

const ONLY = process.env.ONLY;
(async () => {
  const browser = await chromium.launch();
  const me = { on: true, featFaceit: true, featHideWL: true, featMatches: true, mySteam: ME, rating: 1.14, ratingAuto: true, myElo: 3346, ratingLow: 0.86, ratingHigh: 1.74 };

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
  await m.locator('[data-kee-row="ae"]').first().waitFor({ timeout: 8000 }).catch(() => console.error("no Archenemy pill"));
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
  if (ONLY === "queue") { await queueShots(browser); await browser.close(); return; }
  // Leaderboard with the FACEIT column, sorted by FACEIT Elo (Form and FACEIT sort pills in the header).
  const lb = await open(browser, "https://karasu.live/leaderboard", F.leaderboard(), { on: true, featFaceit: true }, { lbSortFaceit: true }, { width: 680, height: 800 });
  await lb.waitForTimeout(2500);
  await lb.locator("body").screenshot({ path: path.join(OUT, "leaderboard.png") });
  await lb.close();

  // Profile: Plays like + Level outlook.
  const pr = await open(browser, `https://karasu.live/players/${PROFILE.steam}`, F.profile(), { on: true, mySteam: ME }, {}, { width: 920, height: 900 }, NOW);
  await pr.locator("[data-kee-profile]").waitFor();
  await pr.waitForTimeout(1500);
  await pr.locator(".card").screenshot({ path: path.join(OUT, "profile.png") });
  await pr.locator("[data-kee-profile] .pl").screenshot({ path: path.join(OUT, "plays-like.png") });
  // Open the Clashes list beside the card.
  await pr.evaluate(() => document.querySelector('[data-kee-clash="btn"]').shadowRoot.querySelector("button").click());
  await pr.locator('[data-kee-clash="pop"]').waitFor();
  await pr.waitForTimeout(500);
  {
    const a = await pr.locator(".card").boundingBox(), b = await pr.locator('[data-kee-clash="pop"]').boundingBox();
    const pad = 24;
    await pr.screenshot({ path: path.join(OUT, "profile-clashes.png"), clip: { x: a.x - pad, y: a.y - pad, width: b.x + b.width - a.x + 2 * pad, height: Math.max(a.height, b.height) + 2 * pad } });
  }
  await pr.close();

  // Queue page: Your form in the stat bar, form colours and tier caps on the party cards.
  // v3.5.0: the Last match strip under the stat bar, after a +22 win (shown in its end state).
  const lastResult = { k: "1", from: 3324, to: 3346, at: Date.now() - 60e3, id: "m0", ff: 3383, ft: 3416, fs: "ok", cel: null, floatDone: true, queueDone: true, closed: false };
  const qu = await open(browser, "https://karasu.live/play", F.queue(), { on: true, mySteam: ME }, { lastResult }, { width: 860, height: 590 });
  await qu.waitForFunction(() => document.querySelectorAll("[data-kee-qform]").length === 5, null, { timeout: 10000 });
  await qu.waitForTimeout(1500);
  // Freeze the drift and embers mid-flight, so the caps and the sparks show.
  await qu.evaluate(() => document.getAnimations().forEach((a) => { a.pause(); a.currentTime = 2000 + (a.effect?.getTiming().delay || 0); }));
  await qu.waitForTimeout(200);
  await qu.locator("body").screenshot({ path: path.join(OUT, "queue.png") });
  await qu.close();

  await queueShots(browser);

  // Matches page: the Match overview drawer with each player's Elo change.
  const dr = await open(browser, "https://karasu.live/matches", F.drawer(DRAWER), { on: true }, {}, { width: 600, height: 500 });
  await dr.waitForFunction(() => document.querySelectorAll("[data-kee-delta]").length === 5, null, { timeout: 8000 });
  await dr.waitForTimeout(300);
  await dr.locator(".overview-drawer").screenshot({ path: path.join(OUT, "drawer.png") });
  await dr.close();
  await browser.close();
})();
