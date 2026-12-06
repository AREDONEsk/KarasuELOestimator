// Screenshots the real popup.html with demo data, including tonight's session (session tracker).
// Usage: node store/v2/capture-popup.js
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
const ROOT = path.join(__dirname, "..", "..");
const OUT = path.join(__dirname, "shots");
fs.mkdirSync(OUT, { recursive: true });
// Tonight's games, oldest first: win?, Elo change, HLTV. Started 2.5 hours ago, one game every ~35 min.
const NIGHT = [[true, 24, 1.31], [false, -17, 0.92], [true, 28, 1.46], [true, 21, 1.18], [false, -14, 1.04], [true, 31, 1.62]];
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 300, height: 600 }, deviceScaleFactor: 3, timezoneId: "UTC" });
  // A fixed evening clock, so the session line reads the same on every render.
  await page.clock.setFixedTime(new Date("2026-11-28T21:40:00Z"));
  await page.addInitScript((night) => {
    const now = Date.now();
    let elo = 3346 - night.reduce((s, g) => s + g[1], 0);
    const games = night.map(([win, d, h], i) => {
      const g = { id: "g" + i, t: now - (night.length - i) * 35 * 60000, win, d, pre: elo, post: elo + d, h, n: 24 };
      elo += d;
      return g;
    }).reverse();
    const sync = { myElo: 3346, rating: 1.14, ratingAuto: true, ratingLow: 0.86, ratingHigh: 1.74, autoAccept: true, acceptDelay: 2, featFaceit: true, featHideWL: true, mySteam: "76561198000000001" };
    const local = { myEloSeen: now - 60000, ratingSeen: now - 60000, sessionCache: { steam: "76561198000000001", t: now, games } };
    const area = (data) => ({ get: (d, cb) => cb({ ...d, ...Object.fromEntries(Object.keys(d).filter((k) => k in data).map((k) => [k, data[k]])) }), set: () => {}, remove: () => {} });
    window.chrome = { runtime: { id: "demo" }, storage: { sync: area(sync), local: area(local), onChanged: { addListener() {} } } };
  }, NIGHT);
  await page.route("https://api.karasu.live/**", (r) => r.abort());
  await page.goto("file://" + path.join(ROOT, "popup.html"));
  await page.addStyleTag({ content: "*, *::before, *::after { animation: none !important; transition: none !important; }" });
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(OUT, "popup-session.png"), fullPage: true });
  await page.click("#tabBtnSettings");
  await page.waitForTimeout(300);
  // Settings is a wide two-column popup since v3.9.x: shoot the whole popup body.
  await page.setViewportSize({ width: 800, height: 1000 });
  await page.waitForTimeout(200);
  const bb = await page.locator("body").boundingBox();
  await page.screenshot({ path: path.join(OUT, "popup-settings.png"), clip: { x: 0, y: 0, width: Math.ceil(bb.width), height: Math.ceil(bb.height) } });
  // The right-hand column alone (Auto-accept + Extra features) for narrow store slots.
  const col = await page.locator("#tabSettings .col").last().boundingBox();
  await page.screenshot({ path: path.join(OUT, "popup-settings-col.png"), clip: { x: col.x - 4, y: col.y - 4, width: col.width + 8, height: col.height + 8 } });
  await browser.close();
})();
