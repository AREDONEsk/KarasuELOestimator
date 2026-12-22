// Renders a profile's "Last 30 games" and "Recent matches" cards with the API mocked, so the Consistency (v5.3.2),
// Behaviour and Best map (v5.3.3) sections show.
// Impact (v5.4.2): IMP=play|avg|bot picks the fixture; HOVER_IMP=1 hovers the Clutch row.
// FAV=1: the big-ADR games were stomps as a clear favourite (80%), so they should count less.
// Usage: FAV=1 DOG=1 BEH=clean|shaky|none|cheat|smurf|review BM_OPEN=1 IMP=avg node test/render-consistency.js [steady|average|streaky|few]
// TM_MODES=1: some Wingman games so the mode chips show under Total matches played (v5.8.9).
// Saves test/consistency.png (middle card) and test/bestmap.png (right card).
const { chromium } = require("playwright");
const path = require("path");
const kind = process.argv[2] || "steady";
const SPREAD = { steady: 0.62, average: 1, streaky: 1.45, few: 1 }[kind];
let seed = 11;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const gauss = () => { let s = 0; for (let i = 0; i < 6; i++) s += rnd(); return (s - 3) / 0.707; };
const rows = [];
for (let i = 0; i < (kind === "few" ? 9 : 64); i++) {
  const z = gauss() * SPREAD * (i > 34 ? 1.6 - (i - 34) * 0.02 : 1), r = Math.max(0.2, 1.22 + 0.35 * z);
  rows.push({ hltv_rating: r.toFixed(2), adr: Math.max(20, 80 + 20 * z + gauss() * 4).toFixed(1),
    kast_pct: Math.min(100, Math.max(30, 74 + 8 * z + gauss() * 3)).toFixed(1), kpr: Math.max(0.1, 0.71 + 0.22 * z).toFixed(3), dpr: Math.max(0.2, 0.68 - 0.08 * z + gauss() * 0.04).toFixed(3), rounds_played: i === 3 ? 3 : 22, match_id: `c${i}` });
}
// DOG=1: the worst games were heavy-underdog matches (10% win chance), so they should count less.
const elos = rows.map((x) => ({ match_id: x.match_id, expected_score: process.env.DOG && Number(x.hltv_rating) < 0.9 ? 0.1 : process.env.FAV && Number(x.adr) > 95 ? 0.8 : 0.5 }));
const html = `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0;padding:16px;background:#000;font:12px Inter,sans-serif;color:#8f8c84}
section{width:440px;background:#070708;border:1px solid #1d1d21;border-radius:12px;padding:14px;display:flex;flex-direction:column}
.profile-panel-title{color:#fff;font-size:13px;margin:0 0 10px} dl{display:grid;grid-template-columns:repeat(4,1fr);gap:14px;margin:0}
.profile-form-tile dt{font-size:11px} .profile-form-tile dd{margin:0;color:#fff;font-weight:700;font-size:17px}
.profile-form-tile-sub{display:block;color:#8f8c84;font-size:11px;font-weight:400}
.profile-rating-range{display:grid;grid-template-columns:1fr 1fr;border-top:1px solid #1f1f24;margin-top:14px;padding-top:14px}
.profile-rating-range b{display:block;color:#fff;font-size:17px;margin-top:4px}</style></head><body>
<div class="profile-identity-standing" style="display:none"><div class="profile-identity-elo">1,311</div></div>
<section class="profile-summary-panel" aria-label="Last 30 games"><div class="profile-form-head"><h2 class="profile-panel-title">Last 30 games</h2></div>
<dl class="profile-form-tiles"><div class="profile-form-tile"><dt>Wins / Losses</dt><dd>20/10 <span class="profile-form-tile-sub">67% win rate</span></dd></div>
<div class="profile-form-tile"><dt>ELO gained</dt><dd>+242 <span class="profile-form-tile-sub">Over 30 games</span></dd></div>
<div class="profile-form-tile"><dt>ADR</dt><dd>80.2 <span class="profile-form-tile-sub">Damage / round</span></dd></div>
<div class="profile-form-tile"><dt>Rating</dt><dd>1.22 <span class="profile-form-tile-sub">Average</span></dd></div></dl>
<div class="profile-rating-range"><div>Current ELO<b>1 311</b></div><div>Peak / lowest<b>1 311 / 1 029</b></div></div>
<div class="profile-panel-footer" style="margin-top:12px">View history</div></section>
<section class="profile-summary-panel" aria-label="Recent matches" style="margin-top:12px"><div class="profile-panel-heading"><h2 class="profile-panel-title">Recent matches</h2></div>
<ul class="profile-form-matches" style="margin:0;padding:0;list-style:none">${[1, 2, 3].map((i) => `<li style="padding:10px;margin-bottom:6px;border-radius:8px;background:#0e1110;color:#fff">Match ${i}</li>`).join("")}</ul>
<div class="profile-panel-footer" style="margin-top:12px">Matches</div></section></body></html>`;
const day = 86400000, ago = (d) => new Date(Date.now() - d * day).toISOString();
const SANC = { none: [], clean: [{ type: "queue_restriction", reason: "Did not accept a match", created_at: ago(13), remove_sanction_date: ago(13) }],
  shaky: [{ type: "queue_restriction", reason: "Toxicity", created_at: ago(1), remove_sanction_date: new Date(Date.now() + 5 * 3600000).toISOString() },
    { type: "queue_restriction", reason: "Left a match before it ended", created_at: ago(4), remove_sanction_date: ago(4) },
    { type: "queue_restriction", reason: "Left a match before it ended", created_at: ago(8), remove_sanction_date: ago(8) },
    { type: "queue_restriction", reason: "Team damage", created_at: ago(10), remove_sanction_date: ago(10) },
    { type: "queue_restriction", reason: "Did not accept a match", created_at: ago(18), remove_sanction_date: ago(18) },
    { type: "queue_restriction", reason: "Did not accept a match", created_at: ago(20), remove_sanction_date: ago(20) }],
  review: [{ type: "queue_restriction", reason: "Left a match before it ended", created_at: ago(3), remove_sanction_date: ago(2) }, { type: "queue_restriction", reason: "Did not join a match", created_at: ago(5), remove_sanction_date: ago(4) },
    { type: "ban", reason: "Account under review", created_at: ago(6), remove_sanction_date: ago(5) }],
  smurf: [{ type: "ban", reason: "Smurf", created_at: ago(2), remove_sanction_date: null }], cheat: [{ type: "ban", reason: "Cheating", created_at: ago(2), remove_sanction_date: null }] }[process.env.BEH || "clean"];
const MAPS = [["de_mirage", 4, 1, 1.47], ["de_inferno", 4, 1, 1.21], ["de_anubis", 3, 0, 1.16], ["de_dust2", 3, 1, 1.19], ["de_nuke", 2, 1, 1.26],
  ["de_cache", 2, 2, 1.14], ["de_train", 2, 4, 1.29, "OG Train"], ["de_ancient", 1, 0, 0.88]];
const W = [], L = [], H = [];
let k = 0;
for (const [name, w, l, r, label] of MAPS) for (let i = 0; i < w + l; i++, k++) {
  const id = `mm${k}`, at = ago(k * 0.3);
  (i < w ? W : L).push({ match_id: id, started_at: at, map: { name, label: label || null } });
  H.push({ match_id: id, hltv_rating: (r + ((i % 3) - 1) * 0.05).toFixed(2), adr: (70 + r * 15).toFixed(1) });
}
// Impact fixture: 30 maps of 22 rounds, 20 won; strength picks openings, trades, clutches and frag rank.
const IMPK = process.env.IMP || "avg", IS = { play: 1, avg: 0.5, bot: 0 }[IMPK];
const IR = [], IC = [], IT = [];
for (let i = 0; i < 30; i++) {
  const mm = `im${i}`, me = "L1", won = i % 3 !== 2;
  const ok = Math.round(2 + IS * 4 + (i % 3)), od = Math.round(4 - IS * 2 + (i % 2));
  const kills = Math.round(12 + IS * 10 + (i % 4));
  IR.push({ match_map_id: mm, lineup_id: me, kills, deaths: 15, rounds: 22, open_kills: ok, open_deaths: od,
    trade_kill_successes: Math.round(1 + IS * 3 + (i % 2)), traded_death_successes: Math.round(2 + IS * 2), match: { winning_lineup_id: won ? me : "L2" } });
  const mates = [14, 16, 18, 13].map((k, j) => k + ((i + j) % 5));
  for (const k of [kills, ...mates]) IT.push({ match_map_id: mm, lineup_id: me, kills: k });
  if (i % 2 === 0) IC.push({ match_map_id: mm, against_count: 2 + (i % 3), outcome: IS && i % (IS === 1 ? 4 : 10) === 0 ? "won" : "lost" });
}
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 520, height: 900 }, deviceScaleFactor: 2 });
  require("./gq-split").install(page);
  await page.addInitScript(() => {
    const area = (data) => ({ get: (d, cb) => cb(typeof d === "string" ? {} : { ...d, ...Object.fromEntries(Object.keys(d || {}).filter((k) => k in data).map((k) => [k, data[k]])) }), set: () => {}, remove: () => {} });
    window.chrome = { runtime: { id: "demo" }, storage: { sync: area({ mySteam: "1" }), local: area({}), onChanged: { addListener() {} } } };
  });
  await page.route("https://karasu.live/**", (r) => r.fulfill({ contentType: "text/html", body: html }));
  await page.route("https://api.karasu.live/**", (r) => {
    const body = r.request().postData() || "";
    const data = /kpr dpr (kast_pct )?rounds_played/.test(body) ? { v_player_match_map_hltv: rows, v_player_elo: elos }
      : body.includes("player_sanctions") ? { player_sanctions: SANC }
      : body.includes("total_matches") ? { players: [{ total_matches: 1284, wins: 671, losses: 613, wins_competitive: 640, losses_competitive: 590,
        wins_wingman: process.env.TM_MODES ? 31 : 0, losses_wingman: process.env.TM_MODES ? 23 : 0, wins_duel: 0, losses_duel: 0, created_at: "2025-03-02T10:00:00Z" }] }
      : body.includes("v_player_map_wins") ? { w: W, l: L, h: H }
      : body.includes("v_match_clutches") ? { v_match_clutches: IC, v_player_match_map_roles: IT }
      : body.includes("open_kills") ? { v_player_match_map_roles: IR, v_player_elo: [{ updated_elo: 1311 }] } : {};
    r.fulfill({ contentType: "application/json", body: JSON.stringify({ data }) });
  });
  page.on("pageerror", (x) => console.error("page error:", x.message));
  await page.goto("https://karasu.live/players/76561198000000042");
  await page.addScriptTag({ path: path.join(__dirname, "..", "model.js") });
  await page.addScriptTag({ path: path.join(__dirname, "..", "content.js") });
  await page.waitForFunction(() => document.querySelector("[data-kee-consistency]")?.shadowRoot.querySelector(".cs"), null, { timeout: 8000 });
  await page.waitForTimeout(1000);
  const s = page.locator("[data-kee-consistency]");
  console.log(await s.evaluate((x) => [x.previousElementSibling.className, x.shadowRoot.textContent.replace(/\s+/g, " ").slice(-260)]));
  await page.waitForFunction(() => document.querySelector("[data-kee-behaviour]") && document.querySelector("[data-kee-bestmap]"), null, { timeout: 8000 }).catch(() => console.error("behaviour / best map missing"));
  if (process.env.BM_OPEN) { await page.evaluate(() => document.querySelector("[data-kee-bestmap]").shadowRoot.querySelector(".tog").click()); await page.waitForTimeout(500); }
  await page.waitForTimeout(400);
  console.log(await page.evaluate(() => ["behaviour", "bestmap"].map((x) => { const e = document.querySelector(`[data-kee-${x}]`); return e ? `${x} after ${e.previousElementSibling.getAttribute("data-kee-consistency") !== null ? "consistency" : e.previousElementSibling.className}: ${e.shadowRoot.lastElementChild.innerText.replace(/\s+/g, " ")}` : `${x}: none`; })));
  await page.waitForFunction(() => document.querySelector("[data-kee-impact]")?.shadowRoot.querySelector(".im"), null, { timeout: 8000 }).catch(() => console.error("impact missing"));
  console.log(await page.evaluate(() => { const e = document.querySelector("[data-kee-impact]"); return e ? `impact after ${e.previousElementSibling.getAttribute("data-kee-behaviour") !== null ? "behaviour" : e.previousElementSibling.className}: ${e.shadowRoot.lastElementChild.innerText.replace(/\s+/g, " ")}` : "impact: none"; }));
  if (process.env.FLASH) await page.evaluate(() => { const st = document.createElement("style"); st.textContent = ".flash::before{animation:none!important;opacity:1!important}"; document.querySelector("[data-kee-impact]").shadowRoot.append(st); });
  if (process.env.HOVER_IMP) { await page.locator("[data-kee-impact] .pr").first().hover(); await page.waitForTimeout(300); }
  // GRAPH=1 (v5.5.2): open the Consistency trend graph.
  if (process.env.GRAPH) { await page.evaluate(() => document.querySelector("[data-kee-consistency]").shadowRoot.querySelector(".gb").click()); await page.waitForTimeout(500);
    console.log("graph:", await page.evaluate(() => { const r = document.querySelector("[data-kee-consistency]").shadowRoot; return `${r.querySelectorAll(".gr circle").length} points · ${r.querySelector(".gr .cap")?.textContent}`; })); }
  await page.locator("section").first().screenshot({ path: path.join(__dirname, "consistency.png") });
  await page.locator("section").nth(1).screenshot({ path: path.join(__dirname, "bestmap.png") });
  await browser.close();
})();
