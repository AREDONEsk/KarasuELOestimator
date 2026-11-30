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

const everyone = [...D.teams.flatMap((t) => t.players), ...D.board.map(([name, elo, r, r10, , , n]) => ({ name, elo, r, r10, games: n || 30 }))];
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
const POOL = ["de_ancient", "de_anubis", "de_inferno", "de_mirage", "de_nuke", "de_dust2", "de_train"];
const VETO = { match_maps: [], map_veto_picks: ["de_train", "de_nuke", "de_inferno"].map((n) => ({ type: "Ban", map: { name: n } })),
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
function api(body) {
  const q = JSON.parse(body || "{}");
  const text = q.query || "";
  if (text.includes("v_player_map_wins")) return { data: { ...mapRecords(), s: VETO } };
  if (text.includes("map_veto_picks")) return { data: { s: VETO } };
  if (text.includes("lineup_1")) {
    const team = (t) => ({ lineup_players: t.players.map((p) => ({ party_id: p.party ? "party-" + p.party : "solo-" + p.name,
      player: { name: p.name, country: p.cc, steam_id: F.steamOf(p.name) } })) });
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
  if (text.includes("v_player_match_map_hltv")) {
    const s = String(q.variables?.s);
    const p = s === PROFILE.steam ? PROFILE : bySteam.get(s);
    const xs = p ? games(p.r, p.r10, p.lo, p.hi) : [];
    return { data: { v_player_match_map_hltv: xs.map((h) => ({ hltv_rating: h })) } };
  }
  return { data: {} };
}

async function open(browser, url, html, sync, local, viewport) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: 3 });
  await page.addInitScript(([sync, local]) => {
    const area = (data) => ({ get: (d, cb) => cb({ ...d, ...Object.fromEntries(Object.keys(d).filter((k) => k in data).map((k) => [k, data[k]])) }), set: () => {} });
    window.chrome = { runtime: { id: "demo" }, storage: { sync: area(sync), local: area(local), onChanged: { addListener() {} } } };
  }, [sync, local]);
  page.on("pageerror", (e) => console.error("page error:", e.message));
  await page.route("https://karasu.live/**", (r) => {
    const art = r.request().url().match(/maps\/screenshots\/([\w%]+)\.webp/);
    if (art) return r.fulfill({ contentType: "image/svg+xml", body: mapSvg(decodeURIComponent(art[1])) });
    if (r.request().resourceType() !== "document") return r.abort();
    return r.fulfill({ contentType: "text/html", body: html });
  });
  await page.route("https://api.karasu.live/**", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(api(r.request().postData())) }));
  await page.goto(url);
  await page.addStyleTag({ content: "*, *::before, *::after { animation-play-state: paused !important; }" });
  for (const f of ["model.js", "session.js", "content.js"]) await page.addScriptTag({ path: path.join(ROOT, f) });
  return page;
}

(async () => {
  const browser = await chromium.launch();
  const me = { on: true, rating: 1.14, ratingAuto: true, myElo: 1646, ratingLow: 0.86, ratingHigh: 1.74 };

  // Match room: the team cards and Karasu's own rows.
  const m = await open(browser, `https://karasu.live/matches/${D.matchId}`, F.match(), me, {}, { width: 1140, height: 1400 });
  await m.locator("[data-kee-box]").waitFor();
  await m.waitForTimeout(1500);
  await m.locator("[data-kee-box]").screenshot({ path: path.join(OUT, "cards.png") });
  // Same panel without the "You" strip on top, for the match image (it has the map veto under it).
  await m.evaluate(() => document.querySelector("[data-kee-box]").shadowRoot.querySelector(".me").style.display = "none");
  await m.locator("[data-kee-box]").screenshot({ path: path.join(OUT, "cards-veto.png") });
  await m.evaluate(() => document.querySelector("[data-kee-box]").shadowRoot.querySelector(".me").style.display = "");
  await m.locator("article.match-overview__team").first().screenshot({ path: path.join(OUT, "rows.png") });
  await m.locator("[data-kee-box] .card").last().screenshot({ path: path.join(OUT, "team-card.png") });
  // Click an enemy chip: their card switches to that player's win/lose range.
  await m.evaluate(() => {
    const chips = document.querySelector("[data-kee-box]").shadowRoot.querySelectorAll(".card")[1].querySelectorAll(".chip");
    chips[2].click();
  });
  await m.waitForTimeout(800);
  await m.locator("[data-kee-box]").screenshot({ path: path.join(OUT, "cards-picked.png") });
  await m.close();

  // Leaderboard, sorted by form.
  const lb = await open(browser, "https://karasu.live/leaderboard", F.leaderboard(), { on: true }, { lbSortForm: true }, { width: 680, height: 800 });
  await lb.waitForTimeout(1500);
  await lb.locator("body").screenshot({ path: path.join(OUT, "leaderboard.png") });
  await lb.close();

  // Profile: Plays like + Level outlook.
  const pr = await open(browser, `https://karasu.live/players/${PROFILE.steam}`, F.profile(), { on: true }, {}, { width: 520, height: 900 });
  await pr.locator("[data-kee-profile]").waitFor();
  await pr.waitForTimeout(1500);
  await pr.locator(".card").screenshot({ path: path.join(OUT, "profile.png") });
  await pr.locator("[data-kee-profile] .pl").screenshot({ path: path.join(OUT, "plays-like.png") });
  await pr.close();
  await browser.close();
})();
