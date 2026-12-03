// Renders the v2 Chrome Web Store graphics (1280x800) from the showcase pages in this folder.
// First run capture.js and capture-popup.js (they make shots/ with the real extension UI on demo data).
// Usage: node store/v2/capture.js && node store/v2/capture-popup.js && node store/v2/render.js
const { chromium } = require("playwright");
const path = require("path");
const PAGES = ["match", "pages", "queue", "profile", "popup", "promo"];
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  for (const p of PAGES) {
    await page.goto("file://" + path.join(__dirname, p + ".html"));
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(__dirname, `${p}-1280x800.png`) });
  }
  await browser.close();
})();
