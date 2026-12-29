// Renders test/profile.html with the API mocked: Behavior sits in the Elo card right after Plays like, the old Level
// outlook is gone, and (v7.8.7, Miroslav) there is no Nemeses card and no request for a player's match history or for
// matches being played. Saves test/behaviour.png.
// Usage: node test/render-behaviour.js   (BEH=clean: no sanctions)
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
const STEAM = "76561198000000042";
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 520, height: 520 }, deviceScaleFactor: 2 });
  require("./gq-split").install(page);
  await page.addInitScript(() => {
    const area = (data) => ({ get: (d, cb) => cb({ ...d, ...Object.fromEntries(Object.keys(d).filter((k) => k in data).map((k) => [k, data[k]])) }), set: () => {} });
    // A saved "Show nemeses" switch from before v7.8.7 must do nothing.
    window.chrome = { runtime: { id: "demo" }, storage: { sync: area({ mySteam: "1", featClashes: false, featNemeses: true }), local: area({}), onChanged: { addListener() {} } } };
  });
  const asked = [];
  let fail = 0;
  const bad = (m) => { fail++; console.error("FAIL:", m); };
  await page.route("https://karasu.live/**", (r) => r.fulfill({ contentType: "text/html", body: fs.readFileSync(path.join(__dirname, "profile.html"), "utf8") }));
  await page.route("https://api.karasu.live/**", (r) => {
    const body = r.request().postData() || "";
    asked.push(body);
    const ago = (d) => new Date(Date.now() - d * 86400000).toISOString();
    const rows = process.env.BEH === "clean" ? [] : [{ type: "queue_restriction", reason: "Left a match before it ended", created_at: ago(4), remove_sanction_date: ago(4) },
      { type: "queue_restriction", reason: "Did not accept a match", created_at: ago(9), remove_sanction_date: ago(9) }];
    r.fulfill({ contentType: "application/json", body: JSON.stringify({ data: body.includes("player_sanctions") ? { player_sanctions: rows } : { m: [], v_player_match_map_hltv: [], v_player_elo: [] } }) });
  });
  page.on("pageerror", (x) => bad(`page error: ${x.message}`));
  await page.goto(`https://karasu.live/players/${STEAM}`);
  await page.addScriptTag({ path: path.join(__dirname, "..", "model.js") });
  await page.addScriptTag({ path: path.join(__dirname, "..", "content.js") });
  await page.waitForFunction(() => document.querySelector("[data-kee-behaviour]:not([data-kee-skel])"), null, { timeout: 8000 }).catch(() => bad("behavior missing"));
  await page.waitForTimeout(1500);
  const order = await page.evaluate(() => [...document.querySelector(".profile-identity-standing").children].map((x) => x.getAttributeNames().find((n) => n.startsWith("data-kee-")) || x.className).join(" > "));
  console.log("order:", order);
  if (!/data-kee-profile > data-kee-behaviour/.test(order)) bad("Behavior should sit right after Plays like");
  if (/rivals/.test(order)) bad("the Nemeses card is back");
  if (await page.evaluate(() => !!document.querySelector("[data-kee-profile]")?.shadowRoot.querySelector(".track, .pace"))) bad("Level outlook still shown");
  console.log("requests:", asked.length);
  if (!asked.length) bad("nothing was asked, so the request check proves nothing");
  if (asked.some((b) => /PickingPlayers|lineup_2 \{ lineup_players \{ steam_id player/.test(b))) bad("a nemeses request was sent");
  await page.locator(".profile-identity-standing").screenshot({ path: path.join(__dirname, "behaviour.png") });
  console.log(fail ? "FAILED" : "PASS");
  await browser.close();
  process.exit(fail ? 1 : 0);
})();
