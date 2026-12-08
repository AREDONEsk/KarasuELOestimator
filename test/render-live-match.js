// v4.8.0: the match room saves your live match for the session bar. Serves test/match-finished.html as
// a LIVE match (status text "Live", no scoreboard) with your sidebar block (AREDONE), then checks that
// chrome.storage.local "liveMatch" holds the same win / loss numbers as your own tiles, with your usual
// range. Usage: node test/render-live-match.js
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
const ID = "ae894e7f-0000-4000-8000-000000000001";
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1140, height: 900 } });
  require("./gq-split").install(page);
  await page.addInitScript(() => {
    window.__keeLegacyTest = true;
    const sync = { featLegacy: true, on: true, rating: 1.02, ratingAuto: true, myElo: 830, ratingLow: 0.52, ratingHigh: 1.41 };
    window.__local = {};
    const area = (data) => ({ get: (d, cb) => cb({ ...d, ...Object.fromEntries(Object.keys(d).filter((k) => k in data).map((k) => [k, data[k]])) }),
      set: (o) => Object.assign(data, o) });
    window.chrome = { runtime: { id: "demo" }, storage: { sync: area(sync), local: area(window.__local), onChanged: { addListener() {} } } };
  });
  page.on("pageerror", (e) => console.error("page error:", e.message));
  let html = fs.readFileSync(path.join(__dirname, "match-finished.html"), "utf8")
    .replace('match-room__panel-context">Finished', 'match-room__panel-context">Live')
    .replace(/<table class="match-scoreboard[\s\S]*?<\/table>/, "")
    .replace("</body>", `<div class="min-w-0" style="position:fixed;left:10px;bottom:10px"><div class="truncate min-w-0"><span>AREDONE</span></div>
      <button aria-label="ELO, primary Level 3 830"><span>830</span></button></div></body>`);
  await page.route("https://karasu.live/**", (r) => r.fulfill({ contentType: "text/html", body: html }));
  await page.route("https://api.karasu.live/**", (r) => r.fulfill({ contentType: "application/json", body: '{"data":{}}' }));
  await page.goto(`https://karasu.live/matches/${ID}`);
  await page.addScriptTag({ path: path.join(__dirname, "..", "model.js") });
  await page.addScriptTag({ path: path.join(__dirname, "..", "content.js") });
  await page.locator("[data-kee-box]").waitFor();
  await page.waitForTimeout(800);
  const out = await page.evaluate(() => {
    const card = [...document.querySelector("[data-kee-box]").shadowRoot.querySelectorAll(".card")]
      .find((c) => [...c.querySelectorAll(".chip .nm")].some((n) => n.textContent === "AREDONE"));
    const big = [...card.querySelectorAll(".tile .big")].map((b) => b.textContent.replace(/\s+/g, ""));
    return { live: window.__local.liveMatch || null, tiles: big, pct: card.querySelector(".pct").textContent };
  });
  console.log(JSON.stringify(out));
  const m = out.live;
  const ok = m && m.id === ID && out.tiles[0] === `+${m.winLo}to+${m.winHi}` && out.tiles[1] === `−${m.lossHi}to−${m.lossLo}` && `${m.chance}%` === out.pct && m.winLo !== null && m.winHi >= m.winLo && m.lossHi >= m.lossLo;
  console.log(ok ? "live match saved ok" : "FAIL");
  await browser.close();
  process.exit(ok ? 0 : 1);
})();
