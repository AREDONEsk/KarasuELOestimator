// Performance mode + Diagnostics in content.js (v6.1.8): renders test/match-finished.html with perfMode on,
// checks our shadow roots carry the performance sheet (animations end at once), the page-level perf style is
// there, a hidden tab holds its redraws and catches up when shown again, and the tab's diag: counters are
// saved (API requests, cache misses, redraws). Then turns perfMode off and checks the rules are gone.
// Usage: node test/perf-mode.js
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
const MATCH = "https://karasu.live/matches/ae894e7f-0000-4000-8000-000000000000";
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1500, height: 900 }, deviceScaleFactor: 1 });
  await page.addInitScript(() => {
    const sync = { perfMode: true, rating: 1.02, ratingAuto: true };
    const local = {};
    const subs = [];
    const area = (data, name) => ({
      get: (d, cb) => { const out = d === null ? { ...data } : typeof d === "string" ? (d in data ? { [d]: data[d] } : {})
        : { ...d, ...Object.fromEntries(Object.keys(d).filter((k) => k in data).map((k) => [k, data[k]])) }; cb(out); },
      set: (o, cb) => { const c = {}; for (const [k, v] of Object.entries(o)) { c[k] = { oldValue: data[k], newValue: v }; data[k] = v; } subs.forEach((f) => f(c, name)); cb && cb(); },
      remove: (ks, cb) => { for (const k of [].concat(ks)) delete data[k]; cb && cb(); } });
    window.chrome = { runtime: { id: "demo", getURL: (p) => "chrome-extension://demo/" + p, getManifest: () => ({ version: "6.1.8" }) },
      storage: { sync: area(sync, "sync"), local: area(local, "local"), onChanged: { addListener: (f) => subs.push(f) } } };
    window.__local = local;
  });
  await page.route("https://karasu.live/**", (r) => r.fulfill({ contentType: "text/html", body: fs.readFileSync(path.join(__dirname, "match-finished.html")) }));
  await page.route("https://api.karasu.live/**", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ data: {} }) }));
  await page.route("**/*", (r) => (/karasu\.live/.test(r.request().url()) ? r.fallback() : r.abort()));
  page.on("pageerror", (e) => console.error("page error:", e.message));
  await page.goto(MATCH);
  await page.addScriptTag({ path: path.join(__dirname, "..", "model.js") });
  await page.addScriptTag({ path: path.join(__dirname, "..", "content.js") });
  await page.waitForTimeout(1500);
  const probe = () => page.evaluate(() => {
    const roots = [...document.querySelectorAll("*")].map((e) => e.shadowRoot).filter(Boolean);
    const withSheet = roots.filter((r) => r.adoptedStyleSheets.some((s) => s.cssRules.length));
    let dur = null;
    for (const r of withSheet) { const el = r.querySelector("*"); if (el) { dur = getComputedStyle(el).animationDuration; break; } }
    return { roots: roots.length, withSheet: withSheet.length, dur, docCss: !!document.getElementById("kee-perf-css") };
  });
  const on = await probe();
  // Hidden tab: page changes are held, then caught up when the tab is shown.
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => window.__hid });
    window.__hid = true;
    document.body.append(document.createElement("div"));
  });
  await page.waitForTimeout(1300);
  await page.waitForTimeout(3200);
  const diag1 = await page.evaluate(() => Object.entries(window.__local).find(([k]) => k.startsWith("diag:"))?.[1]);
  await page.evaluate(() => { window.__hid = false; document.dispatchEvent(new Event("visibilitychange")); });
  await page.waitForTimeout(3300);
  const diag2 = await page.evaluate(() => Object.entries(window.__local).find(([k]) => k.startsWith("diag:"))?.[1]);
  await page.evaluate(() => chrome.storage.sync.set({ perfMode: false }));
  await page.waitForTimeout(300);
  const off = await probe();
  const r = { on, off, skipped: diag1?.skipped, draws: [diag1?.draws, diag2?.draws], req: diag2?.req, miss: diag2?.miss, perf: diag1?.perf, page: diag1?.page };
  console.log(JSON.stringify(r, null, 1));
  const ok = on.roots > 0 && on.withSheet === on.roots && on.dur === "0.001s" && on.docCss && off.withSheet === 0 && !off.docCss
    && r.skipped >= 1 && r.draws[1] > r.draws[0] && r.req > 0 && r.miss > 0 && r.perf === true && r.page === "matches";
  console.log(ok ? "PASS" : "FAIL");
  await browser.close();
  process.exit(ok ? 0 : 1);
})();
