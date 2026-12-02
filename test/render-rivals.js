// Renders test/profile.html with the API mocked so the Rivals card shows: the profile lost the last 6
// to "Nemo" (Archenemy); "Victo" (beaten 4–1) is not shown, there is no favourite victim (v3.1.8). Saves test/rivals.png.
// Usage: node test/render-rivals.js
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
const STEAM = "76561198000000042";
const P = (id, name, elo) => ({ steam_id: id, player: { name, elo: { competitive: elo } } });
const me = P(STEAM, "Me", 1486);
const matches = [];
const add = (opp, win, i) => matches.push({ created_at: new Date(Date.UTC(2026, 10, 30, 0, -i * 60)).toISOString(), winning_lineup_id: win ? "A" : "B",
  lineup_1_id: "A", lineup_2_id: "B", lineup_1: { lineup_players: [me] }, lineup_2: { lineup_players: [opp] } });
let i = 0;
for (let k = 0; k < 6; k++) add(P("2", "Nemo", 2240), false, i++);
for (const w of [true, true, false, true, true]) add(P("3", "Victo", 1180), w, i++);
add(P("4", "Once", 1500), true, i++);
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 520, height: 520 }, deviceScaleFactor: 2 });
  await page.addInitScript(() => {
    const area = (data) => ({ get: (d, cb) => cb({ ...d, ...Object.fromEntries(Object.keys(d).filter((k) => k in data).map((k) => [k, data[k]])) }), set: () => {} });
    window.chrome = { runtime: { id: "demo" }, storage: { sync: area({ mySteam: "1" }), local: area({}), onChanged: { addListener() {} } } };
  });
  await page.route("https://karasu.live/**", (r) => r.fulfill({ contentType: "text/html", body: fs.readFileSync(path.join(__dirname, "profile.html"), "utf8") }));
  await page.route("https://api.karasu.live/**", (r) => {
    const body = r.request().postData() || "";
    r.fulfill({ contentType: "application/json", body: JSON.stringify({ data: body.includes("winning_lineup_id: { _is_null: false } }] }, order_by") ? { m: matches }
      : { v_player_match_map_hltv: [], v_player_elo: [] } }) });
  });
  page.on("pageerror", (x) => console.error("page error:", x.message));
  await page.goto(`https://karasu.live/players/${STEAM}`);
  await page.addScriptTag({ path: path.join(__dirname, "..", "model.js") });
  await page.addScriptTag({ path: path.join(__dirname, "..", "content.js") });
  await page.waitForFunction(() => document.querySelector("[data-kee-rivals]"));
  await page.waitForTimeout(600);
  const txt = await page.evaluate(() => document.querySelector("[data-kee-rivals]").shadowRoot.querySelector(".rv").innerText.replace(/\n/g, " | "));
  console.log(txt);
  if (!/ARCHENEMY.*Nemo.*0–6.*lost the last 6/s.test(txt) || /Victo|victim/i.test(txt)) console.error("FAIL: unexpected rivals");
  await page.locator(".profile-identity-standing").screenshot({ path: path.join(__dirname, "rivals.png") });
  await browser.close();
})();
