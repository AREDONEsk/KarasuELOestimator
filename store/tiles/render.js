// Renders the Chrome Web Store promo tiles: small (440x280) and marquee (1400x560).
// The store wants JPEG or 24-bit PNG with no alpha, so the page is shot on its opaque background.
// logo-512.png is the 512px render of the extension icon (icons/src/render.js, variant "star").
// Usage: node store/tiles/render.js
const { chromium } = require("playwright");
const path = require("path");
const TILES = [["small", 440, 280], ["marquee", 1400, 560]];
(async () => {
  const browser = await chromium.launch();
  for (const [name, w, h] of TILES) {
    const page = await browser.newPage({ viewport: { width: w, height: h } });
    await page.goto("file://" + path.join(__dirname, name + ".html"));
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(__dirname, `${name}-${w}x${h}.png`), omitBackground: false });
    await page.close();
  }
  await browser.close();
})();
