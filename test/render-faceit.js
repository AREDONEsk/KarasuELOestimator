// Renders test/match-finished.html at a karasu.live match address with the FACEIT Elo switch on and
// the line-up API mocked (one player without a linked FACEIT account), and saves test/faceit.png.
// Usage: node test/render-faceit.js
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
const MATCH = "https://karasu.live/matches/ae894e7f-0000-4000-8000-000000000000";
const FC = [[1916, 9], [730, 2], [null, null], [1386, 7], [2159, 10], [872, 3], [1141, 5], [1618, 8], [1748, 8], [1001, 4]];
let k = 0;
const team = (names) => ({ lineup_players: names.map((name, i) => { const [e, l] = FC[k++];
  return { party_id: null, player: { name, country: "SK", steam_id: String(k), faceit_elo: e, faceit_skill_level: l, faceit_nickname: e ? name + "_fc" : null } }; }) });
const lineup = { data: { matches_by_pk: {
  lineup_1: team(["rdo1337", "AREDONE", "Hrdina", "Killua", "Vlasticekk"]),
  lineup_2: team(["hidan", "Sannis Livisa enjoyer", "xBUGx", "Sevollta", "Torturak"]) } } };
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1140, height: 1500 }, deviceScaleFactor: 1 });
  require("./gq-split").install(page);
  await page.addInitScript(() => {
    const sync = { featFaceit: true, rating: 1.02, ratingAuto: true, myElo: null, ratingLow: 0.52, ratingHigh: 1.41 };
    const area = (data) => ({ get: (d, cb) => cb({ ...d, ...Object.fromEntries(Object.keys(d).filter((k) => k in data).map((k) => [k, data[k]])) }), set: () => {} });
    window.chrome = { runtime: { id: "demo" }, storage: { sync: area(sync), local: area({}), onChanged: { addListener() {} } } };
  });
  await page.route("https://karasu.live/**", (r) => r.fulfill({ contentType: "text/html", body: fs.readFileSync(path.join(__dirname, "match-finished.html")) }));
  await page.route("https://api.karasu.live/**", (r) => {
    const body = r.request().postData() || "";
    r.fulfill({ contentType: "application/json", body: JSON.stringify(body.includes("matches_by_pk") ? lineup : { data: { v_player_match_map_hltv: [] } }) });
  });
  page.on("pageerror", (e) => console.error("page error:", e.message));
  await page.goto(MATCH);
  await page.addScriptTag({ path: path.join(__dirname, "..", "model.js") });
  await page.addScriptTag({ path: path.join(__dirname, "..", "content.js") });
  await page.locator('[data-kee-row="fc"]').first().waitFor();
  await page.waitForTimeout(800);
  console.log(await page.evaluate(() => [...document.querySelectorAll('[data-kee-row="fc"]')].map((x) =>
    x.closest("li").querySelector(".match-overview__player-name").textContent.trim() + ": " + x.shadowRoot.querySelector(".fc").textContent
    + (x.nextElementSibling ? " (NOT LAST)" : "")).join("\n")));
  await page.locator("section.match-overview").screenshot({ path: path.join(__dirname, "faceit.png") });
  await browser.close();
})();
