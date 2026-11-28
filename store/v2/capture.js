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

const everyone = [...D.teams.flatMap((t) => t.players), ...D.board.map(([name, elo, r, r10]) => ({ name, elo, r, r10, games: 30 }))];
const bySteam = new Map(everyone.map((p) => [F.steamOf(p.name), p]));
// Profile player (Quillon): 1.46 avg, rising.
const PROFILE = { steam: "76561198099999999", r: 1.46, r10: 1.58, lo: 1.12, hi: 1.81 };
// 30 ratings newest first, whose last-10 and last-30 means match r10 and r.
function games(r, r10, lo = r - 0.32, hi = r + 0.34) {
  const rest = (30 * r - 10 * r10) / 20;
  const spread = (m, n, k) => Array.from({ length: n }, (_, i) => +(m + ((i % 2 ? 1 : -1) * (lo < m ? Math.min(m - lo, hi - m) : 0.2) * ((i % 5) / 4 + 0.15) / 1.15) * (k || 1)).toFixed(3));
  const a = spread(r10, 10), b = spread(rest, 20);
  const fix = (xs, m) => { const d = m - xs.reduce((s, x) => s + x, 0) / xs.length; return xs.map((x) => +(x + d).toFixed(3)); };
  return [...fix(a, r10), ...fix(b, rest)];
}
function api(body) {
  const q = JSON.parse(body || "{}");
  const text = q.query || "";
  if (text.includes("matches_by_pk")) {
    const team = (t) => ({ lineup_players: t.players.map((p) => ({ party_id: p.party ? "party-" + p.party : "solo-" + p.name,
      player: { name: p.name, country: p.cc, steam_id: F.steamOf(p.name) } })) });
    return { data: { matches_by_pk: { lineup_1: team(D.teams[0]), lineup_2: team(D.teams[1]) } } };
  }
  if (text.includes("_aggregate")) {
    const data = {};
    for (const m of text.matchAll(/([pq])(\d+): v_player_match_map_hltv_aggregate\(where: \{ steam_id: \{ _eq: "(\d+)" \} \}/g)) {
      const p = bySteam.get(m[3]);
      data[m[1] + m[2]] = { aggregate: m[1] === "p" ? { count: 30, avg: { hltv_rating: p?.r ?? 1 } } : { avg: { hltv_rating: p?.r10 ?? 1 } } };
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
  await page.route("https://karasu.live/**", (r) => r.fulfill({ contentType: "text/html", body: html }));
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
  await lb.locator("table.leaderboard-table").screenshot({ path: path.join(OUT, "leaderboard.png") });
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
