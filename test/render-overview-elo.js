// Renders test/overview-drawer.html (a copy of the Matches page "Match overview" drawer's markup) with
// the v_player_elo API answer mocked, and saves test/overview-elo.png with the per-player Elo badges.
// Usage: node test/render-overview-elo.js
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
const deltas = [["76561198000000001", 21], ["76561198000000002", 14], ["76561198000000003", 9], ["76561198000000004", 27], ["76561198000000005", 11], ["76561198000000006", -17], ["76561198000000007", -24], ["76561198000000008", -18], ["76561198000000009", -9], ["76561198000000010", -12]];
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1480, height: 720 }, deviceScaleFactor: 1 });
  require("./gq-split").install(page);
  await page.addInitScript(() => {
    const area = (data) => ({ get: (d, cb) => cb({ ...d, ...data }), set: () => {} });
    window.chrome = { runtime: { id: "demo" }, storage: { sync: area({ on: true }), local: area({}), onChanged: { addListener() {} } } };
  });
  await page.route("https://karasu.live/**", (r) => r.fulfill({ contentType: "text/html", body: fs.readFileSync(path.join(__dirname, "overview-drawer.html")) }));
  await page.route("https://api.karasu.live/**", (r) => {
    const body = r.request().postData() || "";
    const data = body.includes("v_player_elo") ? { v_player_elo: deltas.map(([s, d]) => ({ player_steam_id: s, elo_change: d })) } : {};
    r.fulfill({ contentType: "application/json", body: JSON.stringify({ data }) });
  });
  page.on("pageerror", (e) => console.error("page error:", e.message));
  await page.goto("https://karasu.live/matches");
  await page.addScriptTag({ path: path.join(__dirname, "..", "model.js") });
  await page.addScriptTag({ path: path.join(__dirname, "..", "content.js") });
  await page.waitForTimeout(1500);
  const n = await page.evaluate(() => document.querySelectorAll("[data-kee-delta]").length);
  console.log("badges:", n);
  await page.screenshot({ path: path.join(__dirname, "overview-elo.png") });
  await browser.close();
})();
