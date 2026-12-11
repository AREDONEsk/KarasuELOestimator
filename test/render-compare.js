// Compare with me (v5.5.6): a mock profile of someone else (/players/<them>) with your Steam ID saved,
// the API mocked with two different players. Clicks "Compare with me" and saves test/compare.png.
// Usage: node test/render-compare.js        ONESIDED=1: they beat you everywhere but have a bad Behaviour score (saves compare-onesided.png)
const { chromium } = require("playwright");
const path = require("path");
const ME = "1", THEM = "76561198000000042";
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const gauss = () => { let s = 0; for (let i = 0; i < 6; i++) s += rnd(); return (s - 3) / 0.707; };
const mk = (base, adr, kast, n = 34) => Array.from({ length: n }, (_, i) => {
  const z = gauss() * 0.7, r = Math.max(0.3, base + 0.3 * z);
  return { hltv_rating: r.toFixed(2), adr: (adr + 20 * z).toFixed(1), kast_pct: (kast + 8 * z).toFixed(1), kpr: Math.max(0.1, 0.62 + 0.25 * (base - 1) + 0.2 * z).toFixed(3), dpr: (0.66 - 0.06 * z).toFixed(3), rounds_played: 22, match_id: `c${i}` };
});
const ONE = !!process.env.ONESIDED;
const day = 86400000, ago = (d) => new Date(Date.now() - d * day).toISOString();
const P = ONE ? { [ME]: { elo: 1180, rows: mk(1.02, 72, 70), imp: 0.15, name: "rdo1337", maps: [["de_mirage", 6, 6, 1.05], ["de_nuke", 3, 4, 0.98]], sanc: [] },
  [THEM]: { elo: 2480, rows: mk(1.78, 112, 81), imp: 0.95, name: "ervin", maps: [["de_ancient", 15, 3, 1.8], ["de_inferno", 6, 2, 1.6]],
    sanc: [{ type: "queue_restriction", reason: "Toxicity", created_at: ago(2), remove_sanction_date: ago(1) }, { type: "warn", reason: "Team damage", created_at: ago(6), remove_sanction_date: ago(6) },
      { type: "queue_restriction", reason: "Left a match before it ended", created_at: ago(9), remove_sanction_date: ago(9) }, { type: "queue_restriction", reason: "Toxicity", created_at: ago(15), remove_sanction_date: ago(14) }] } } : { [ME]: { elo: 1348, rows: mk(1.2, 82, 78), imp: 0.6, name: "rdo1337", maps: [["de_mirage", 9, 5, 1.3], ["de_nuke", 3, 4, 1.1]], sanc: [] },
  [THEM]: { elo: 1612, rows: mk(1.55, 98, 73), imp: 0.3, name: "ervin", maps: [["de_ancient", 13, 6, 1.5], ["de_inferno", 4, 3, 1.21]],
    sanc: [{ type: "queue_restriction", reason: "Did not accept a match", created_at: new Date(Date.now() - 5 * 86400000).toISOString(), remove_sanction_date: new Date().toISOString() }] } };
const impF = (s) => {
  const F = { r: [], c: [], t: [] };
  for (let i = 0; i < 30; i++) {
    const mm = `im${i}`, kills = Math.round(12 + s * 10 + (i % 4));
    F.r.push({ match_map_id: mm, lineup_id: "L1", kills, deaths: 15, rounds: 22, open_kills: Math.round(2 + s * 4 + (i % 3)), open_deaths: Math.round(4 - s * 2 + (i % 2)),
      trade_kill_successes: Math.round(1 + s * 3 + (i % 2)), traded_death_successes: Math.round(2 + s * 2), match: { id: `m${i}`, winning_lineup_id: i % 3 !== 2 ? "L1" : "L2" } });
    for (const k of [kills, 14, 16, 18, 13].map((k, j) => (j ? k + ((i + j) % 5) : k))) F.t.push({ match_map_id: mm, lineup_id: "L1", kills: k });
    if (i % 2 === 0) F.c.push({ match_map_id: mm, against_count: 2 + (i % 3), outcome: i % (s > 0.5 ? 4 : 10) === 0 ? "won" : "lost" });
  }
  return F;
};
const html = `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0;padding:16px;background:#000;font:13px Inter,sans-serif;color:#a1a1aa;width:900px}
.profile-identity-card{background:#0a0a0b;border:1px solid #1d1d21;border-radius:12px;padding:14px;width:380px}
.profile-identity-top{display:flex;align-items:center;gap:10px}.profile-identity-name{color:#fff;font-weight:800;font-size:18px;flex:1}
.profile-identity-menu{width:30px;height:30px;border:1px solid #2a2a31;border-radius:8px;background:none;color:#888}</style></head><body>
<section class="profile-summary-panel" aria-label="Last 30 games" style="width:380px;margin-top:12px;background:#0a0a0b;border:1px solid #1d1d21;border-radius:12px;padding:14px"><div class="profile-form-head"><h2 class="profile-panel-title" style="margin:0;font-size:15px;color:#fff">Last 30 games</h2></div><div class="profile-rating-range" style="display:grid;grid-template-columns:1fr 1fr;border-top:1px solid #1f1f24;margin-top:14px;padding-top:14px;color:#8f8c84"><div>Current ELO<b style="display:block;color:#fff">1 612</b></div><div>Peak / lowest<b style="display:block;color:#fff">1 700 / 1 100</b></div></div></section>
<div><div class="profile-identity-card"><div class="profile-identity-top"><span class="profile-identity-name" title="ervin">ervin</span><button class="profile-identity-menu">⋮</button></div></div></div>
<div style="height:900px"></div></body></html>`;
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 900, height: 1500 }, deviceScaleFactor: 2 });
  require("./gq-split").install(page);
  await page.addInitScript((me) => {
    const area = (data) => ({ get: (d, cb) => cb(typeof d === "string" ? {} : { ...d, ...Object.fromEntries(Object.keys(d || {}).filter((k) => k in data).map((k) => [k, data[k]])) }), set: () => {}, remove: () => {} });
    window.chrome = { runtime: { id: "demo" }, storage: { sync: area({ mySteam: me }), local: area({}), onChanged: { addListener() {} } } };
  }, ME);
  await page.route("https://karasu.live/**", (r) => r.fulfill({ contentType: "text/html", body: html }));
  await page.route("https://api.karasu.live/**", (r) => {
    const req = JSON.parse(r.request().postData() || "{}"), body = req.query || "";
    const s = String(Object.values(req.variables || {})[0] ?? "");
    const p = P[s] || P[THEM], F = impF(p.imp);
    const W = [], L = [], H = []; let k = 0;
    for (const [name, w, l, rr] of p.maps) for (let i = 0; i < w + l; i++, k++) { const id = `mm${k}`; (i < w ? W : L).push({ match_id: id, started_at: new Date(Date.now() - k * 3e7).toISOString(), map: { name, label: null } }); H.push({ match_id: id, hltv_rating: rr.toFixed(2), adr: "80" }); }
    const data = /kpr dpr (kast_pct )?rounds_played/.test(body) ? { v_player_match_map_hltv: p.rows, v_player_elo: p.rows.map((x) => ({ match_id: x.match_id, expected_score: 0.5 })) }
      : body.includes("player_sanctions") ? { player_sanctions: p.sanc }
      : body.includes("v_player_map_wins") ? { w: W, l: L, h: H }
      : body.includes("v_match_clutches") ? { v_match_clutches: F.c, v_player_match_map_roles: F.t }
      : body.includes("open_kills") ? { v_player_match_map_roles: F.r, v_player_elo: F.r.map((x) => ({ match_id: x.match.id, expected_score: 0.5, updated_elo: p.elo })) }
      : body.includes("updated_elo") ? { v_player_elo: [{ updated_elo: p.elo }] }
      : body.includes("hltv_rating") ? { v_player_match_map_hltv: p.rows.slice(0, 30), v_player_elo: [] }
      : body.includes("{ name }") ? { players: [{ name: p.name }] } : {};
    r.fulfill({ contentType: "application/json", body: JSON.stringify({ data }) });
  });
  page.on("pageerror", (x) => console.error("page error:", x.message));
  await page.goto(`https://karasu.live/players/${THEM}`);
  await page.addScriptTag({ path: path.join(__dirname, "..", "model.js") });
  await page.addScriptTag({ path: path.join(__dirname, "..", "content.js") });
  await page.waitForTimeout(1500);
  const btn = page.locator('[data-kee-cmpbtn] >> css=button');
  console.log("button:", await btn.count());
  await page.screenshot({ path: path.join(__dirname, "compare-button.png"), clip: { x: 0, y: 0, width: 440, height: 330 } });
  console.log("box", JSON.stringify(await btn.boundingBox()));
  await btn.evaluate((b) => b.click());
  await page.waitForFunction(() => document.querySelector("[data-kee-cmp]")?.shadowRoot.querySelector(".top"), null, { timeout: 8000 });
  await page.waitForTimeout(300);
  console.log(await page.evaluate(() => document.querySelector("[data-kee-cmp]").shadowRoot.querySelector(".panel").innerText.replace(/\s+/g, " ")));
  await page.locator("[data-kee-cmp]").evaluate((h) => h.style.position = "absolute");
  const r = await page.evaluate(() => { const a = document.querySelector("[data-kee-cmp]").shadowRoot.querySelector(".panel").getBoundingClientRect(); return [a.x, a.y, a.width, a.height]; });
  await page.screenshot({ path: path.join(__dirname, ONE ? "compare-onesided.png" : "compare.png"), clip: { x: r[0], y: r[1], width: r[2], height: r[3] } });
  await page.keyboard.press("Escape");
  console.log("after Esc:", await page.locator("[data-kee-cmp]").count());
  await browser.close();
})();
