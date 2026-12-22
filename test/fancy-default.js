// Who gets the Fancy Queue Page (v7.4.4): on when nothing was chosen (new installs and updates), off after
// going back to Karasu's design. Checks the queue page and the popup switch. Usage: node test/fancy-default.js
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
const root = path.join(__dirname, "..");
const CASES = [["new install", {}, true], ["update, other switches saved", { featFaceit: false, queueRoles: true }, true],
  ["reverted", { featFancyQueue: false, fancyKeep: false }, false], ["switched off in the popup", { featFancyQueue: false, fancyStay: false }, false],
  ["Keep current design on the old page", { fancyKeep: true }, false], ["same, v7.0.7 key", { fancyAsked: true }, false],
  ["already on", { featFancyQueue: true, fancyStay: true }, true], ["on, old v7.0.7 key", { featFancyQueue: true, fancyAsked: true }, true]];
(async () => {
  const browser = await chromium.launch();
  const one = async ([name, sync, want]) => {
    const ctx = await browser.newContext({ viewport: { width: 1480, height: 800 } });
    await ctx.addInitScript((data) => {
      const area = (o) => ({ get: (d, cb) => { const out = d && typeof d === "object" ? { ...d } : {}; for (const k of Object.keys(out)) if (k in o) out[k] = o[k]; setTimeout(() => cb(out)); }, set: (v) => { Object.assign(o, v); }, remove: () => {} });
      window.__sync = { mySteam: "76561198082306844", ...data };
      window.chrome = { runtime: { id: "demo" }, storage: { sync: area(window.__sync), local: area({}), onChanged: { addListener() {} } } };
    }, sync);
    await ctx.route("https://karasu.live/**", (r) => new URL(r.request().url()).pathname === "/play" ? r.fulfill({ contentType: "text/html", body: fs.readFileSync(path.join(__dirname, "queue.html"), "utf8") }) : r.fulfill({ contentType: "application/json", body: "{}" }));
    await ctx.route("https://api.karasu.live/**", (r) => r.fulfill({ contentType: "application/json", body: '{"data":{}}' }));
    const page = await ctx.newPage();
    await page.goto("https://karasu.live/play");
    for (const f of ["model.js", "session.js", "content.js"]) await page.addScriptTag({ path: path.join(root, f) });
    await page.waitForTimeout(1500);
    const q = await page.evaluate(() => ({ on: document.documentElement.hasAttribute("data-kee-fancy"), revert: !!document.querySelector('[data-kee-queue="finfo"]')?.shadowRoot.querySelector(".br")?.offsetHeight, saved: window.__sync.featFancyQueue }));
    const pop = await ctx.newPage();
    await pop.goto("file://" + path.join(root, "popup.html"));
    await pop.waitForTimeout(400);
    const box = await pop.evaluate(() => document.querySelector('[data-opt="featFancyQueue"]').checked);
    await ctx.close();
    const ok = q.on === want && box === want && (want ? q.revert === (sync.fancyStay !== true) : q.saved === false);
    console.log(ok ? "ok  " : "FAIL", name, JSON.stringify({ ...q, box }));
    return ok;
  };
  const res = [];
  for (let i = 0; i < CASES.length; i += 4) res.push(...await Promise.all(CASES.slice(i, i + 4).map(one)));
  await browser.close();
  console.log(res.every(Boolean) ? "PASS" : "FAIL");
  process.exit(res.every(Boolean) ? 0 : 1);
})();
