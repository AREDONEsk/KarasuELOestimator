// Popup Tools tab (v6.1.8): opens popup.html with a storage shim holding two tabs' diag: counters and some
// lc: cache entries, opens Tools, checks the totals, the Performance mode switch (sync perfMode), that the
// Settings presets are hidden there, and that the popup stays under Chrome's 600 px cap. Saves test/tools.png.
// Usage: node test/render-tools.js
const { chromium } = require("playwright");
const path = require("path");
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 800, height: 600 }, deviceScaleFactor: 2 });
  await page.addInitScript(() => {
    const now = Date.now();
    const store = { sync: {}, local: {
      "lc:a": { t: now, x: now + 1e6, d: { x: 1 } }, "lc:b": { t: now, x: now + 1e6, d: [1, 2, 3] },
      "diag:t1": { req: 40, ok: 39, err: 1, r429: 1, ms: 8000, slowMs: 900, merged: 22, hit: 30, stale: 5, miss: 15, draws: 120, drawMs: 600, maxDrawMs: 41, skipped: 0, jsErr: 0, lastOk: now - 5000, lastErr: { t: now - 60000, where: "api", msg: "HTTP 429" }, since: now - 3600e3, t: now - 4000, page: "matches", v: "6.1.8" },
      "diag:t2": { req: 10, ok: 10, err: 0, r429: 0, ms: 1000, slowMs: 300, merged: 3, hit: 10, stale: 0, miss: 0, draws: 30, drawMs: 90, maxDrawMs: 12, skipped: 7, jsErr: 0, lastOk: now - 2000, lastErr: null, since: now - 600e3, t: now - 2000, page: "play", v: "6.1.8" },
      "diag:old": { t: now - 2 * 86400e3 },
    } };
    const area = (data) => ({
      get: (d, cb) => { let out; if (d === null) out = { ...data }; else if (typeof d === "string") out = d in data ? { [d]: data[d] } : {}; else { out = { ...d }; for (const k of Object.keys(out)) if (k in data) out[k] = data[k]; } setTimeout(() => cb(out), 0); },
      set: (o, cb) => { Object.assign(data, o); cb && setTimeout(cb, 0); },
      remove: (ks, cb) => { for (const k of [].concat(ks)) delete data[k]; cb && setTimeout(cb, 0); },
      getBytesInUse: (_, cb) => setTimeout(() => cb(JSON.stringify(data).length), 0), QUOTA_BYTES: 10485760 });
    window.chrome = { storage: { sync: area(store.sync), local: area(store.local), onChanged: { addListener() {} } },
      runtime: { getManifest: () => ({ version: "6.1.8" }), getURL: (p) => p } };
    window.__store = store;
  });
  await page.goto("file://" + path.join(__dirname, "..", "popup.html"));
  await page.waitForTimeout(200);
  await page.click("#tabBtnTools");
  await page.waitForTimeout(300);
  const txt = (id) => page.$eval("#" + id, (e) => e.textContent.trim());
  const r = {
    req: await txt("dReq"), err: await txt("dErr"), merged: await txt("dMerged"), draws: await txt("dDraws"), tabs: await txt("dTabs"),
    entries: await txt("cEntries"), rate: await txt("cRate"), health: await txt("hText"), last: await txt("dLast"),
    presets: await page.$eval("#presets", (e) => getComputedStyle(e).display),
    settingsHidden: await page.$eval("#tabSettings", (e) => e.hidden),
    oldGone: await page.evaluate(() => !("diag:old" in window.__store.local)),
    height: await page.evaluate(() => Math.ceil(document.body.getBoundingClientRect().height)),
  };
  r.closed = await page.evaluate(() => document.getElementById("dMore").hidden && !document.querySelector(".card.ch"));
  r.sum = await txt("cSum");
  await page.screenshot({ path: path.join(__dirname, "tools.png"), clip: { x: 0, y: 0, width: 780, height: r.height } });
  // v6.1.9: the numbers open with "Details"
  for (const b of await page.$$("#tabTools .more")) await b.click();
  r.openHeight = await page.evaluate(() => Math.ceil(document.body.getBoundingClientRect().height));
  await page.screenshot({ path: path.join(__dirname, "tools-details.png"), clip: { x: 0, y: 0, width: 780, height: r.openHeight } });
  await page.click("#perfMode + span");
  r.perf = await page.evaluate(() => window.__store.sync.perfMode);
  await page.click("#cClear");
  await page.waitForTimeout(100);
  r.cleared = await page.evaluate(() => !Object.keys(window.__store.local).some((k) => k.startsWith("lc:")));
  await page.click("#tabBtnSettings");
  r.presetsBack = await page.$eval("#presets", (e) => getComputedStyle(e).display);
  console.log(r);
  const ok = r.req === "50" && r.err === "1 · 1" && r.merged === "25" && r.draws.startsWith("150") && r.draws.includes("+7 held") && r.tabs === "2"
    && r.entries.startsWith("2") && r.rate === "75% of 60" && r.health === "Karasu API is up" && r.last.includes("HTTP 429")
    && r.presets === "none" && r.settingsHidden && r.oldGone && r.height < 640 /* v6.5.7: Display card moved under Performance, left column sets the height */ && r.closed && r.sum === "2 saved answers · 75% from cache" && r.openHeight < 800 /* v6.4.6: the Launcher card pushes open Details past 600, so the popup scrolls then */ && r.perf === true && r.cleared && r.presetsBack === "flex";
  console.log(ok ? "PASS" : "FAIL");
  await browser.close();
  process.exit(ok ? 0 : 1);
})();
