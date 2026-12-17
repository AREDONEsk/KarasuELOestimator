// "Extension context invalidated" (v6.5.0): after the extension is reloaded, the old content.js copy in an
// open tab must go quiet. Renders test/match-finished.html, then makes chrome.* behave like a dead context
// (no runtime.id, every call throws), stirs the page and waits past the 3 s Diagnostics timer. Passes when the
// page reports no errors and no storage call was made after the context died.
// Usage: node test/context-invalidated.js
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
const MATCH = "https://karasu.live/matches/ae894e7f-0000-4000-8000-000000000000";
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1500, height: 900 }, deviceScaleFactor: 1 });
  await page.addInitScript(() => {
    const gone = () => { window.__afterDeath++; throw new Error("Extension context invalidated."); };
    window.__afterDeath = 0;
    const area = (data) => ({
      get: (d, cb) => { if (window.__dead) gone(); cb(d === null ? { ...data } : typeof d === "string" ? {} : { ...d }); },
      set: (o) => { if (window.__dead) gone(); Object.assign(data, o); },
      remove: () => { if (window.__dead) gone(); } });
    const runtime = { getURL: (p) => { if (window.__dead) gone(); return "chrome-extension://demo/" + p; },
      getManifest: () => { if (window.__dead) gone(); return { version: "6.5.0" }; } };
    Object.defineProperty(runtime, "id", { get: () => (window.__dead ? undefined : "demo") });
    window.chrome = { runtime, storage: { sync: area({}), local: area({}), onChanged: { addListener() {} } } };
  });
  await page.route("https://karasu.live/**", (r) => r.fulfill({ contentType: "text/html", body: fs.readFileSync(path.join(__dirname, "match-finished.html")) }));
  await page.route("https://api.karasu.live/**", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ data: {} }) }));
  await page.route("**/*", (r) => (/karasu\.live/.test(r.request().url()) ? r.fallback() : r.abort()));
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(MATCH);
  for (const f of ["model.js", "session.js", "content.js"]) await page.addScriptTag({ path: path.join(__dirname, "..", f) });
  await page.waitForTimeout(1500);
  const boxes = await page.evaluate(() => [...document.querySelectorAll("*")].filter((e) => e.shadowRoot).length);
  // Kill the context right after something was counted, so the Diagnostics timer is pending.
  await page.evaluate(() => { window.__dead = true; document.body.append(document.createElement("div")); window.dispatchEvent(new Event("resize")); });
  for (let i = 0; i < 5; i++) { await page.evaluate(() => document.body.append(document.createElement("p"))); await page.waitForTimeout(300); }
  await page.waitForTimeout(3500);
  const after = await page.evaluate(() => window.__afterDeath);
  console.log({ boxesBefore: boxes, errors, chromeCallsAfterDeath: after });
  await browser.close();
  if (!boxes || errors.length || after) { console.error("FAIL"); process.exit(1); }
  console.log("PASS");
})();
