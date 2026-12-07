// Popup presets (v4.8.6): opens popup.html with a storage shim, checks Fancy (the default) is lit with the
// defaults, clicks Minimal and Standard and checks the saved switches, the lit button and that the
// Settings popup stays under Chrome's 600 px cap. Saves test/presets.png.
// Usage: node test/render-presets.js
const { chromium } = require("playwright");
const path = require("path");
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 800, height: 600 }, deviceScaleFactor: 2 });
  await page.addInitScript(() => {
    const store = { sync: {}, local: {} };
    const area = (data) => ({ get: (d, cb) => { const out = d && typeof d === "object" && !Array.isArray(d) ? { ...d } : {}; for (const k of Object.keys(out)) if (k in data) out[k] = data[k]; setTimeout(() => cb(out), 0); },
      set: (o) => { Object.assign(data, o); }, remove: () => {} });
    window.chrome = { storage: { sync: area(store.sync), local: area(store.local), onChanged: { addListener() {} } } };
    window.__store = store;
  });
  await page.goto("file://" + path.join(__dirname, "..", "popup.html"));
  await page.waitForTimeout(200);
  const lit = () => page.evaluate(() => [...document.querySelectorAll("[data-preset].on")].map((b) => b.dataset.preset).join(","));
  const onFeats = () => page.evaluate(() => Object.entries(window.__store.sync).filter(([k, v]) => k.startsWith("feat") && v === true).map(([k]) => k).sort().join(","));
  const r = { start: await lit() };
  await page.click("[data-preset=minimal]");
  r.minimal = [await lit(), await onFeats()];
  await page.click("[data-preset=standard]");
  r.standard = [await lit(), await onFeats()];
  await page.click('[data-feat="featFaceit"] + span');
  r.custom = await lit();
  r.height = await page.evaluate(() => Math.ceil(document.body.getBoundingClientRect().height));
  await page.click("[data-preset=standard]");
  await page.screenshot({ path: path.join(__dirname, "presets.png"), clip: { x: 0, y: 0, width: 780, height: r.height } });
  console.log(r);
  const ok = r.start === "fancy" && r.minimal[0] === "minimal" && r.minimal[1] === "featHidePromos,featHideWL,featMaps,featMatches,featProfile,featSynergy" && r.standard[0] === "standard"
    && r.standard[1] === "featHidePromos,featHideWL,featLadder,featMaps,featMatches,featProfile,featSession,featSynergy,featTilt" && r.custom === "" && r.height < 600;
  console.log(ok ? "PASS" : "FAIL");
  await browser.close();
  process.exit(ok ? 0 : 1);
})();
