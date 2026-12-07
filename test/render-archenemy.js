// Renders test/match-finished.html viewed as AREDONE (Steam 2, via the #kee-as test hook) with the API mocked: you lost your last 5
// against hidan and xBUGx (Archenemy), 4 of 5 against Sannis (no pill); teammates are never asked. Saves test/archenemy.png.
// Usage: node test/render-archenemy.js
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
    const sync = { featFaceit: true, mySteam: "999", rating: 1.02, ratingAuto: true, myElo: null, ratingLow: 0.52, ratingHigh: 1.41 };
    const area = (data) => ({ get: (d, cb) => cb({ ...d, ...Object.fromEntries(Object.keys(d).filter((k) => k in data).map((k) => [k, data[k]])) }), set: () => {} });
    window.chrome = { runtime: { id: "demo" }, storage: { sync: area(sync), local: area({}), onChanged: { addListener() {} } } };
  });
  await page.route("https://karasu.live/**", (r) => r.fulfill({ contentType: "text/html", body: fs.readFileSync(path.join(__dirname, "match-finished.html")) }));
  const BADGES = { 1: ["verified"], 8: ["pc_checked", "karasu_plus"], 3: ["verified", "pc_checked"] };
  const DESC = { verified: ["Verified", "A verified streamer or well-known member of the community."],
    pc_checked: ["Verified by Karasu Staff", "Karasu staff ran a full PC check on this player, including a check for DMA cheating hardware."],
    karasu_plus: ["Karasu+", "Supports Karasu."] };
  await page.route("https://api.karasu.live/identity/**", (r) => {
    const id = r.request().url().split("/").pop();
    r.fulfill({ contentType: "application/json", body: JSON.stringify((BADGES[id] || []).map((k) => ({ name: DESC[k][0], description: DESC[k][1], system_key: k }))) });
  });
  await page.route("https://api.karasu.live/v1/**", (r) => {
    const body = r.request().postData() || "";
    if (body.includes("p0: matches")) {
      const { variables } = JSON.parse(body);
      const LOST = { 6: 5, 7: 4, 8: 5 }, data = {};
      if (Object.values(variables).some((s) => Number(s) >= 1 && Number(s) <= 5 && s !== variables.me && /^\d+$/.test(s))) console.error("FAIL: a teammate was queried");
      for (const [k, s] of Object.entries(variables)) if (/^p\d+$/.test(k)) {
        const lost = LOST[s] ?? (Number(s) % 2 ? 1 : 0), n = LOST[s] ? 5 : 2;
        data[k] = Array.from({ length: n }, (_, i) => ({ created_at: new Date(Date.UTC(2026, 10, 30 - i * 3)).toISOString(),
          winning_lineup_id: i < lost ? "B" : "A", lineup_1_id: "A", lineup_2_id: "B", lineup_1: { lineup_players: [{ steam_id: "2" }] } }));
      }
      return r.fulfill({ contentType: "application/json", body: JSON.stringify({ data }) });
    }
    r.fulfill({ contentType: "application/json", body: JSON.stringify(body.includes("matches_by_pk") ? lineup : { data: { v_player_match_map_hltv: [] } }) });
  });
  page.on("pageerror", (e) => console.error("page error:", e.message));
  await page.goto(MATCH + "#kee-as=2"); // view as Steam 2 (saved mySteam is someone else)
  await page.addScriptTag({ path: path.join(__dirname, "..", "model.js") });
  await page.addScriptTag({ path: path.join(__dirname, "..", "content.js") });
  await page.locator('[data-kee-row="ae"]').first().waitFor();
  await page.waitForTimeout(800);
  console.log(await page.evaluate(() => [...document.querySelectorAll('[data-kee-row="ae"]')].map((x) =>
    x.closest("li").querySelector(".match-overview__player-name").textContent.trim() + ": " + x.shadowRoot.querySelector(".ae").title
    + " · after " + (x.previousElementSibling?.getAttribute("data-kee-row") || x.previousElementSibling?.className)).join("\n")));
  await page.locator("section.match-overview").screenshot({ path: path.join(__dirname, "archenemy.png") });
  await browser.close();
})();
