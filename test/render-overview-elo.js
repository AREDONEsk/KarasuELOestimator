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
    // Players 1 and 4 won above their team's average after 2 / 3 such wins: gold (×1.15 / ×1.2). Player 2 is
    // above average but after a loss; player 3 is below average.
    const prev = (s) => (s.endsWith("01") ? [1.1, 1.2] : s.endsWith("04") ? [1.1, 1.3, 1.05] : s.endsWith("02") ? [] : [1.2, 1.2]).map((pm) => ({ match_result: "win", performance_multiplier: pm }));
    const data = /\$t\b/.test(body) ? { v_player_elo: prev(JSON.parse(body).variables.s) }
      : body.includes("v_player_elo") ? { v_player_elo: deltas.map(([s, d]) => ({ player_steam_id: s, elo_change: d, match_result: d > 0 ? "win" : "loss",
        performance_multiplier: s.endsWith("03") ? 0.8 : 1.1, match_created_at: "2026-12-10T20:00:00Z", type: "Competitive" })) } : {};
    r.fulfill({ contentType: "application/json", body: JSON.stringify({ data }) });
  });
  page.on("pageerror", (e) => console.error("page error:", e.message));
  await page.goto("https://karasu.live/matches");
  await page.addScriptTag({ path: path.join(__dirname, "..", "model.js") });
  await page.addScriptTag({ path: path.join(__dirname, "..", "content.js") });
  await page.waitForTimeout(1500);
  const n = await page.evaluate(() => document.querySelectorAll("[data-kee-delta]").length);
  const gold = await page.evaluate(() => [...document.querySelectorAll("[data-kee-delta]")].filter((x) => x.shadowRoot.querySelector(".g")).map((x) => x.shadowRoot.querySelector(".d").title));
  console.log("badges:", n, "gold:", gold);
  await page.screenshot({ path: path.join(__dirname, "overview-elo.png") });
  await browser.close();
})();
