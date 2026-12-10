// Renders a profile's "Last 30 games" card with the API mocked, so the Consistency section (v5.3.2) shows.
// Usage: node test/render-consistency.js [steady|average|streaky|few]   Saves test/consistency.png.
const { chromium } = require("playwright");
const path = require("path");
const kind = process.argv[2] || "steady";
const SPREAD = { steady: 0.62, average: 1, streaky: 1.45, few: 1 }[kind];
let seed = 11;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const gauss = () => { let s = 0; for (let i = 0; i < 6; i++) s += rnd(); return (s - 3) / 0.707; };
const rows = [];
for (let i = 0; i < (kind === "few" ? 9 : 34); i++) {
  const z = gauss() * SPREAD, r = Math.max(0.2, 1.22 + 0.35 * z);
  rows.push({ hltv_rating: r.toFixed(2), adr: Math.max(20, 80 + 20 * z + gauss() * 4).toFixed(1),
    kpr: Math.max(0.1, 0.71 + 0.22 * z).toFixed(3), dpr: Math.max(0.2, 0.68 - 0.08 * z + gauss() * 0.04).toFixed(3), rounds_played: i === 3 ? 3 : 22 });
}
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
<div class="profile-panel-footer" style="margin-top:12px">View history</div></section></body></html>`;
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 520, height: 600 }, deviceScaleFactor: 2 });
  require("./gq-split").install(page);
  await page.addInitScript(() => {
    const area = (data) => ({ get: (d, cb) => cb(typeof d === "string" ? {} : { ...d, ...Object.fromEntries(Object.keys(d || {}).filter((k) => k in data).map((k) => [k, data[k]])) }), set: () => {}, remove: () => {} });
    window.chrome = { runtime: { id: "demo" }, storage: { sync: area({ mySteam: "1" }), local: area({}), onChanged: { addListener() {} } } };
  });
  await page.route("https://karasu.live/**", (r) => r.fulfill({ contentType: "text/html", body: html }));
  await page.route("https://api.karasu.live/**", (r) => {
    const body = r.request().postData() || "";
    r.fulfill({ contentType: "application/json", body: JSON.stringify({ data: body.includes("kpr dpr rounds_played") ? { v_player_match_map_hltv: rows } : {} }) });
  });
  page.on("pageerror", (x) => console.error("page error:", x.message));
  await page.goto("https://karasu.live/players/76561198000000042");
  await page.addScriptTag({ path: path.join(__dirname, "..", "model.js") });
  await page.addScriptTag({ path: path.join(__dirname, "..", "content.js") });
  await page.waitForFunction(() => document.querySelector("[data-kee-consistency]")?.shadowRoot.querySelector(".cs"), null, { timeout: 8000 });
  await page.waitForTimeout(1000);
  const s = page.locator("[data-kee-consistency]");
  console.log(await s.evaluate((x) => [x.previousElementSibling.className, x.shadowRoot.textContent.replace(/\s+/g, " ").slice(-260)]));
  await page.locator("section").screenshot({ path: path.join(__dirname, "consistency.png") });
  await browser.close();
})();
