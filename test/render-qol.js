// QoL batch (v6.2.1) on test/profile.html with the API answering after 1.5 s:
// - skeletons: grey placeholder cards (data-kee-skel) stand where Behavior and Nemeses will be, then give way to them;
// - Mute animations (sync featMuteAnim): our animations end at once (1 ms) and text glows go, colours stay;
// Usage: node test/render-qol.js
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
const STEAM = "76561198000000042";
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 520, height: 700 } });
  require("./gq-split").install(page);
  await page.addInitScript(() => {
    window.__sync = { mySteam: "1", featMuteAnim: true };
    window.__local = { uiFold: { conGraph: true, bmOpen: false } };
    const area = (data) => ({ get: (d, cb) => cb({ ...d, ...Object.fromEntries(Object.keys(d).filter((k) => k in data).map((k) => [k, data[k]])) }), set: (o) => Object.assign(data, o) });
    window.chrome = { runtime: { id: "demo" }, storage: { sync: area(window.__sync), local: area(window.__local), onChanged: { addListener() {} } } };
  });
  await page.route("https://karasu.live/**", (r) => r.fulfill({ contentType: "text/html", body: fs.readFileSync(path.join(__dirname, "profile.html"), "utf8") }));
  await page.route("https://api.karasu.live/**", async (r) => {
    await new Promise((res) => setTimeout(res, 1500));
    const body = r.request().postData() || "";
    const ago = (d) => new Date(Date.now() - d * 86400000).toISOString();
    if (body.includes("player_sanctions")) return r.fulfill({ contentType: "application/json", body: JSON.stringify({ data: { player_sanctions: [{ type: "queue_restriction", reason: "Did not accept a match", created_at: ago(3), remove_sanction_date: ago(3) }] } }) });
    r.fulfill({ contentType: "application/json", body: JSON.stringify({ data: { m: [], v_player_match_map_hltv: [], v_player_elo: [] } }) });
  });
  page.on("pageerror", (x) => console.error("page error:", x.message));
  await page.goto(`https://karasu.live/players/${STEAM}`);
  await page.addScriptTag({ path: path.join(__dirname, "..", "model.js") });
  await page.addScriptTag({ path: path.join(__dirname, "..", "content.js") });
  const r = {};
  await page.waitForFunction(() => document.querySelector("[data-kee-behaviour][data-kee-skel]"), null, { timeout: 4000 }).catch(() => {});
  r.skeletons = await page.evaluate(() => [...document.querySelectorAll("[data-kee-skel]")].map((x) => x.getAttributeNames().find((n) => n.startsWith("data-kee-") && n !== "data-kee-skel")).sort().join(","));
  r.skelAnim = await page.evaluate(() => getComputedStyle(document.querySelector("[data-kee-skel]").shadowRoot.querySelector(".sk i")).animationDuration);
  await page.screenshot({ path: path.join(__dirname, "skeleton.png") });
  await page.waitForFunction(() => document.querySelector("[data-kee-behaviour]:not([data-kee-skel])"), null, { timeout: 8000 }).catch(() => {});
  r.behaviourLoaded = await page.evaluate(() => !!document.querySelector("[data-kee-behaviour]:not([data-kee-skel])"));
  console.log(r);
  const ok = /behaviour/.test(r.skeletons) && /rivals/.test(r.skeletons) && r.skelAnim === "0.001s" && r.behaviourLoaded;
  console.log(ok ? "PASS" : "FAIL");
  await browser.close();
  process.exit(ok ? 0 : 1);
})();
