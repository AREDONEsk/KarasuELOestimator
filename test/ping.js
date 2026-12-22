// Ping in the match room header: loads page-bridge.js + ping.js into a page with a fake Karasu header and store.
// Checks: shown after the server city; missing pings are measured through the store; a city without a ping shows nothing;
// click re-measures and is refused within a minute; hidden when finished.
// Usage: node test/ping.js
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path"), assert = require("assert");
const src = (f) => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
(async () => {
  const browser = await chromium.launch();
  const open = async (city, pings, next) => {
    const page = await browser.newPage({ viewport: { width: 760, height: 120 }, deviceScaleFactor: 2 });
    page.on("pageerror", (e) => { throw e; });
    await page.route("https://karasu.live/**", (r) => r.fulfill({ contentType: "text/html", body: `<meta charset="utf-8"><body style="background:#0a0d12;color:#a1a1aa;font:14px system-ui"><div id="__nuxt"></div>
      <div class="match-room__panel-context">Live</div><div class="match-room__metadata" style="display:flex;gap:12px;justify-content:center"><span>Best of 1</span><span class="opacity-40">·</span><span>Europe</span><span class="opacity-40">·</span><span>${city}</span></div>` }));
    await page.goto("https://karasu.live/matches/0b516974-aaaa-bbbb-cccc-000000000001");
    await page.evaluate(({ pings, next }) => {
      window.chrome = { runtime: { id: "x" } }; window.__runs = 0;
      const mm = { cityPings: pings, allow: true, warmQueuePings() { if (!mm.allow) return; mm.allow = false; window.__runs++; return new Promise((r) => setTimeout(() => { mm.cityPings = next; r(); }, 150)); } };
      window.__mm = mm;
      document.querySelector("#__nuxt").__vue_app__ = { config: { globalProperties: { $pinia: { _s: new Map([["matchmaking", mm]]) } } } };
    }, { pings, next });
    await page.addScriptTag({ content: src("page-bridge.js") });
    await page.addScriptTag({ content: src("ping.js") });
    await page.waitForTimeout(500);
    return page;
  };
  const text = (p) => p.evaluate(() => document.querySelector("kee-ping")?.textContent ?? null);

  let p = await open("Dusseldorf", { dusseldorf: 24 }, { dusseldorf: 61 });
  assert.equal(await text(p), "~24 ms");
  assert.equal(await p.evaluate(() => document.querySelector("kee-ping").previousElementSibling.textContent), "Dusseldorf");
  assert.equal(await p.evaluate(() => window.__runs), 0);
  if (process.argv[2]) await p.screenshot({ path: process.argv[2] });
  await p.locator("kee-ping").click(); await p.waitForTimeout(400);
  assert.equal(await text(p), "~61 ms");
  const colourAt = async (ms) => { await p.evaluate((ms) => { window.__mm.cityPings = { dusseldorf: ms }; window.postMessage({ keeAsk: "pings" }, location.origin); }, ms); await p.waitForTimeout(100); return p.evaluate(() => document.querySelector("kee-ping").style.color); };
  assert.equal(await colourAt(74), "rgb(251, 191, 36)"); // amber under 75
  assert.equal(await colourAt(75), "rgb(248, 113, 113)"); // red from 75
  await p.locator("kee-ping").click(); await p.waitForTimeout(200);
  assert.match(await p.getAttribute("kee-ping", "title"), /once a minute/);
  await p.evaluate(() => { document.querySelector(".match-room__panel-context").textContent = "Finished"; });
  await p.waitForTimeout(2300);
  assert.equal(await text(p), null);

  p = await open("Düsseldorf", {}, { dusseldorf: 33 }); // nothing measured yet
  assert.equal(await text(p), "~33 ms");
  assert.equal(await p.evaluate(() => window.__runs), 1);

  p = await open("Istanbul", { dusseldorf: 24 }, { dusseldorf: 24 }); // no ping for this city: no guess
  assert.equal(await text(p), null);
  await browser.close();
  console.log("ok");
})().catch((e) => { console.error(e); process.exit(1); });
