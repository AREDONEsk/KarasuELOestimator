// Renders the v3 Chrome Web Store screenshots (1280x800, no alpha) from the pages in this folder.
// First make the shots: PLUS_SVG=path/to/karasu-plus.svg node store/v3/capture.js   (without PLUS_SVG a plain shape stands in for Karasu's Karasu+ mark)
// Usage: node store/v3/render.js
const { chromium } = require("playwright");
const path = require("path");
const PAGES = ["1-match", "2-rows", "3-queue", "4-profile", "5-session"];
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  for (const p of PAGES) {
    await page.goto("file://" + path.join(__dirname, p + ".html"));
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(__dirname, `${p}-1280x800.png`), omitBackground: false, type: "png" });
  }
  await browser.close();
})();
