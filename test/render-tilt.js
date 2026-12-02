// Renders popup.html with a live session that ends on 3 losses and a falling HLTV, checks the tilt
// warning shows (and hides with featTilt off), then saves test/tilt.png and test/tilt-settings.png.
// Usage: node test/render-tilt.js
const { chromium } = require("playwright");
const path = require("path");
(async () => {
  const now = Date.now(), min = 60e3;
  // Newest first, like session.js keeps them: W W W L L L across ~2.5 hours.
  const res = [[true, 19, 1.32], [true, 17, 1.21], [true, 22, 1.18], [false, -20, 0.94], [false, -22, 0.81], [false, -21, 0.72]];
  let elo = 1484;
  const games = res.map(([win, d, h], i) => { const g = { id: "m" + i, t: now - (res.length - i) * 28 * min,
    win, d, pre: elo, post: elo + d, h, n: 24 }; elo += d; return g; }).reverse();
  const run = async (sync, out, tab) => {
    const browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 300, height: 900 }, deviceScaleFactor: 2 });
    await page.addInitScript(({ sync, games, tab }) => {
      const area = (data) => ({ get: (d, cb) => setTimeout(() => cb({ ...d, ...Object.fromEntries(Object.keys(d).filter((k) => k in data).map((k) => [k, data[k]])) })), set: () => {}, remove: () => {} });
      window.chrome = { runtime: { id: "demo" }, storage: { sync: area(sync),
        local: area({ popupTab: tab, sessionCache: { steam: "1", t: Date.now(), games } }), onChanged: { addListener() {} } } };
    }, { sync, games, tab });
    await page.goto("file://" + path.join(__dirname, "..", "popup.html"));
    await page.waitForTimeout(300);
    const shown = await page.$eval("#sTilt", (e) => !e.hidden);
    const text = await page.$eval("#sTilt", (e) => e.textContent.replace(/\s+/g, " ").trim());
    await page.screenshot({ path: path.join(__dirname, out), fullPage: true });
    await browser.close();
    return { shown, text };
  };
  const base = { mySteam: "1", myElo: 1484 + 75, rating: 1.02, ratingAuto: true, ratingLow: 0.7, ratingHigh: 1.35 };
  const on = await run(base, "tilt.png", "tabMain");
  const off = await run({ ...base, featTilt: false }, "tilt-off.png", "tabMain");
  await run(base, "tilt-settings.png", "tabSettings");
  console.log("on:", on, "\noff:", off);
  if (!on.shown || !/3 losses in a row/.test(on.text) || !/HLTV falling/.test(on.text) || off.shown) { console.error("FAIL"); process.exit(1); }
  console.log("OK");
})();
