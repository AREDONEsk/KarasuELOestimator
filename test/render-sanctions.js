// Renders test/match-finished.html viewed as AREDONE (Steam 2, #kee-as hook) with mocked sanction history for all 10 players:
// xBUGx (enemy) toxicity, Sannis only a cheating ban (no pill), Killua 3 (toxicity, "Toxicity & Griefing" counted once, a warning), Hrdina hate speech + griefing, Vlasticekk ghosting,
// Killua is in your party (AREDONE + Killua), so no pill; Hrdina + Vlasticekk are another stack and still show;
// rdo1337 a missed accept (ignored) + leaving early (counts). Then switches featSanctions off and checks the pills go. Saves test/sanctions.png (rest)
// and test/sanctions-hover.png (rdo1337's triangle hovered: Abandoned match).
// Usage: node test/render-sanctions.js
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
const MATCH = "https://karasu.live/matches/ae894e7f-0000-4000-8000-000000000000";
const FC = [[1916, 9], [730, 2], [null, null], [1386, 7], [2159, 10], [872, 3], [1141, 5], [1618, 8], [1748, 8], [1001, 4]];
let k = 0;
const team = (names) => ({ lineup_players: names.map((name, i) => { const [e, l] = FC[k++];
  return { party_id: ({ 2: "P1", 4: "P1", 3: "P2", 5: "P2" })[k] || null, player: { name, country: "SK", steam_id: String(k), faceit_elo: e, faceit_skill_level: l, faceit_nickname: e ? name + "_fc" : null } }; }) });
const lineup = { data: { matches_by_pk: {
  lineup_1: team(["rdo1337", "AREDONE", "Hrdina", "Killua", "Vlasticekk"]),
  lineup_2: team(["hidan", "Sannis Livisa enjoyer", "xBUGx", "Sevollta", "Torturak"]) } } };
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1140, height: 1500 }, deviceScaleFactor: 2 });
  require("./gq-split").install(page);
  await page.addInitScript(() => {
    const sync = { featFaceit: true, mySteam: "999", rating: 1.02, ratingAuto: true, myElo: null, ratingLow: 0.52, ratingHigh: 1.41 };
    const area = (data) => ({ get: (d, cb) => cb({ ...d, ...Object.fromEntries(Object.keys(d).filter((k) => k in data).map((k) => [k, data[k]])) }), set: () => {} });
    window.chrome = { runtime: { id: "demo" }, storage: { sync: area(sync), local: area({}), onChanged: { addListener(f) { (window.__kl = window.__kl || []).push(f); } } } };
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
    if (body.includes("player_sanctions")) {
      const { variables } = JSON.parse(body);
      if (variables.ids.length !== 10) console.error("FAIL: expected all 10 players, got " + variables.ids);
      const S = (id, type, reason, day, min) => ({ player_steam_id: id, type, reason, created_at: new Date(Date.UTC(2026, 10, day, 20)).toISOString(),
        remove_sanction_date: min == null ? null : new Date(Date.UTC(2026, 10, day, 20) + min * 60000).toISOString() });
      const list = [S(4, "queue_restriction", "Toxicity", 28, 1440), S(4, "queue_restriction", "Toxicity & Griefing", 12, 4320), S(4, "warn", "Toxicity", 2, null), S(4, "queue_restriction", "Left a match before it ended", 26, 15), S(4, "queue_restriction", "Ghosting", 24, 1440), S(4, "queue_restriction", "Griefing", 8, 4320), S(4, "queue_restriction", "Toxicity", 5, 720),
        S(3, "queue_restriction", "Hate speech", 20, 10080), S(3, "queue_restriction", "Griefing", 10, 1440), S(5, "queue_restriction", "Ghosting", 25, 2880),
        S(1, "queue_restriction", "Did not accept a match", 29, 5), S(1, "queue_restriction", "Left a match before it ended", 26, 15), S(7, "ban", "Cheating", 3, null), S(8, "queue_restriction", "Toxicity", 27, 720)];
      return r.fulfill({ contentType: "application/json", body: JSON.stringify({ data: { player_sanctions: list } }) });
    }
    if (body.includes("p0: matches")) {
      const { variables } = JSON.parse(body);
      const LOST = { 6: 5 }, data = {};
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
  await page.locator('[data-kee-row="sc"]').first().waitFor();
  await page.waitForTimeout(800);
  console.log(await page.evaluate(() => [...document.querySelectorAll('[data-kee-row="sc"]')].map((x) =>
    x.closest("li").querySelector(".match-overview__player-name").textContent.trim() + ": " + x.shadowRoot.querySelector(".sc").textContent
    + " · after " + (x.previousElementSibling?.getAttribute("data-kee-row") || x.previousElementSibling?.className)).join("\n")));
  const team = page.locator("article.match-overview__team").first();
  await team.screenshot({ path: path.join(__dirname, "sanctions.png") });
  if (await page.locator('li:has-text("Killua") [data-kee-row="sc"]').count()) console.error("FAIL: your party member Killua has a pill");
  await page.locator('li:has-text("rdo1337") [data-kee-row="sc"] .sc').hover();
  await page.waitForTimeout(500);
  console.log("card: " + await page.evaluate(() => { const d = document.querySelector('[data-kee-row="sc-card"]')?.shadowRoot.querySelector(".dd.on"); return d ? [...d.children].map((c) => c.textContent).join(" | ") : "MISSING"; }));
  await team.screenshot({ path: path.join(__dirname, "sanctions-hover.png") });
  await page.locator("section.match-overview").screenshot({ path: path.join(__dirname, "sanctions-all.png") });
  console.log("striped rows: " + await page.evaluate(() => [...document.querySelectorAll("[data-kee-sc-row]")].map((li) => li.querySelector(".match-overview__player-name").textContent.trim()).join(", ")));
  const off = await page.evaluate(async () => {
    window.__kl.forEach((f) => f({ featSanctions: { newValue: false } }, "sync"));
    await new Promise((r) => setTimeout(r, 600));
    return document.querySelectorAll('[data-kee-row="sc"], [data-kee-sc-row]').length;
  });
  console.log(off ? "FAIL: " + off + " pills left with the switch off" : "switch off: no pills");
  await browser.close();
})();
