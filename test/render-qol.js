// QoL batch (v6.2.1) on test/profile.html with the API answering after 1.5 s:
// - skeletons: grey placeholder cards (data-kee-skel) stand where Best map will be, then give way to it;
// - Mute animations (sync featMuteAnim): our animations end at once (1 ms) and text glows go, colours stay;
// Usage: node test/render-qol.js
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
const STEAM = "76561198000000042";
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 520, height: 700 } });
  await require("./kit").shim(page, Object.assign(require("./kit").world(), { delay: 1500 }));
  await page.addInitScript(() => {
    window.__sync = { mySteam: "1", featMuteAnim: true };
    window.__local = { uiFold: { conGraph: true } };
    const area = (data) => ({ get: (d, cb) => cb({ ...d, ...Object.fromEntries(Object.keys(d).filter((k) => k in data).map((k) => [k, data[k]])) }), set: (o) => Object.assign(data, o) });
    window.chrome = { runtime: { id: "demo" }, storage: { sync: area(window.__sync), local: area(window.__local), onChanged: { addListener() {} } } };
  });
  await page.route("https://karasu.live/**", (r) => r.fulfill({ contentType: "text/html", body: fs.readFileSync(path.join(__dirname, "profile.html"), "utf8") }));
  page.on("pageerror", (x) => console.error("page error:", x.message));
  await page.goto(`https://karasu.live/players/${STEAM}`);
  // Karasu's two cards: Best map goes into the first, Total matches into the second.
  await page.evaluate(() => document.body.insertAdjacentHTML("beforeend", '<section class="profile-summary-panel" aria-label="Last 30 games"><div class="profile-rating-range"></div></section><section class="profile-summary-panel" aria-label="Recent matches"><ul class="profile-form-matches"></ul></section>'));
  await page.addScriptTag({ path: path.join(__dirname, "..", "model.js") });
  await page.addScriptTag({ path: path.join(__dirname, "..", "content.js") });
  const r = {};
  await page.waitForFunction(() => document.querySelector("[data-kee-bestmap][data-kee-skel]"), null, { timeout: 4000 }).catch(() => {});
  r.skeletons = await page.evaluate(() => [...document.querySelectorAll("[data-kee-skel]")].map((x) => x.getAttributeNames().find((n) => n.startsWith("data-kee-") && n !== "data-kee-skel")).sort().join(","));
  r.skelAnim = await page.evaluate(() => getComputedStyle(document.querySelector("[data-kee-skel]").shadowRoot.querySelector(".sk i")).animationDuration);
  await page.screenshot({ path: path.join(__dirname, "skeleton.png") });
  await page.waitForFunction(() => document.querySelector("[data-kee-bestmap]:not([data-kee-skel])"), null, { timeout: 8000 }).catch(() => {});
  r.bestmapLoaded = await page.evaluate(() => !!document.querySelector("[data-kee-bestmap]:not([data-kee-skel])"));
  console.log(r);
  const ok = /bestmap/.test(r.skeletons) && r.skelAnim === "0.001s" && r.bestmapLoaded;
  console.log(ok ? "PASS" : "FAIL");
  await browser.close();
  process.exit(ok ? 0 : 1);
})();
