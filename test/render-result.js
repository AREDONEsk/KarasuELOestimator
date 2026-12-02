// Renders test/match-result.html (Karasu's sidebar user block), changes the sidebar Elo as if a game
// just ended, and captures the post-match count-up card while it counts and once it has landed.
// The API is mocked: the first form request finds the game not recorded yet, the second has it.
// Saves test/result-win-*.png / result-loss-*.png. Usage: node test/render-result.js
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
const ME = "76561198082306844";
const run = async (from, to, prior, after, tag) => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 760, height: 520 }, deviceScaleFactor: 2 });
  await page.addInitScript(({ ME, prior }) => {
    const area = (data) => ({ get: (d, cb) => cb({ ...d, ...data }), set: () => {} });
    window.chrome = { runtime: { id: "demo" }, storage: { sync: area({ mySteam: ME }),
      local: area({ lbForm: { [ME]: { r: prior, n: 30, r10: prior, t: Date.now() } } }), onChanged: { addListener() {} } } };
  }, { ME, prior });
  let asked = 0;
  await page.route("https://karasu.live/**", (r) => r.fulfill({ contentType: "text/html", body: fs.readFileSync(path.join(__dirname, "match-result.html")) }));
  await page.route("https://api.karasu.live/**", (r) => {
    const q = JSON.parse(r.request().postData() || "{}").query || "";
    if (!/updated_elo }/.test(q) || !/limit: 1\)/.test(q)) return r.fulfill({ contentType: "application/json", body: '{"data":{}}' });
    asked++;
    const ready = asked >= 2;
    const h = Array.from({ length: 30 }, (_, i) => ({ match_id: i === 0 && ready ? "new" : "m" + i, hltv_rating: after }));
    r.fulfill({ contentType: "application/json", body: JSON.stringify({ data: { e: [{ match_id: ready ? "new" : "old", updated_elo: ready ? to : from }], h } }) });
  });
  for (const f of ["model.js", "session.js", "content.js"]) await page.route("**/__ext/" + f, (r) => r.fulfill({ contentType: "text/javascript", body: fs.readFileSync(path.join(__dirname, "..", f)) }));
  await page.goto("https://karasu.live/matches/demo");
  await page.evaluate((from) => { const b = document.getElementById("elo"); b.firstChild.textContent = String(from); }, from);
  for (const f of ["model.js", "session.js", "content.js"]) await page.addScriptTag({ url: "/__ext/" + f });
  await page.waitForTimeout(800);
  await page.evaluate((to) => { const b = document.getElementById("elo"); b.firstChild.textContent = String(to); b.setAttribute("aria-label", "ELO " + to); }, to);
  await page.waitForTimeout(1000);
  await page.screenshot({ path: path.join(__dirname, `result-${tag}-counting.png`) });
  await page.waitForTimeout(12500);
  await page.mouse.move(130, 300);
  const card = await page.$("[data-kee-result]");
  await card.hover();
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(__dirname, `result-${tag}-landed.png`) });
  const text = await page.evaluate(() => document.querySelector("[data-kee-result]")?.shadowRoot.querySelector(".c").textContent);
  await browser.close();
  return text;
};
(async () => {
  const win = await run(1482, 1503, 1.18, 1.24, "win");
  const loss = await run(1503, 1481, 1.24, 1.17, "loss");
  console.log("win:", win, "\nloss:", loss);
  if (!/1,503\+21/.test(win) || !/FORM/.test(win) || !/1,481−22/.test(loss)) { console.error("FAIL"); process.exit(1); }
  console.log("OK");
})();
