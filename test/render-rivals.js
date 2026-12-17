// Renders test/profile.html with the API mocked so the Rivals card shows: the profile lost the last 6
// to "Nemo" (Archenemy), the last 3 to the long-named player, then "Sixer", "Fifa" and "Quad" (top 5, v4.8.2; "Penta" is 6th); "Victo" (beaten 4–1) is never shown (no favourite victim, v3.1.8). Saves test/rivals.png.
// v6.0.9: only the top nemesis shows until the card is hovered (saves rivals.png collapsed, rivals-open.png hovered), and
// Behavior sits between Plays like and the nemeses, where the Level outlook was (BEH=clean|shaky, default shaky).
// Usage: node test/render-rivals.js
// v4.8.1: "Nemo" is in a live match against the profile (Mirage 9:12) and "Quad" is in a veto: both get an "In match" pill.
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
for (const w of [false, false, false, true]) add(P("5", "A very long player name here", 1720), w, i++);
for (const w of [true, false, false, false]) add(P("6", "Quad", 960), w, i++);
for (const w of [false, true, false]) add(P("7", "Fifa", 1300), w, i++); // 1–2, lost last 1: 4th
for (const w of [true, false, true, false, false]) add(P("8", "Penta", 1100), w, i++); // 2–3 but won the last: 6th, not shown
for (const w of [false, true, true, false, false]) add(P("9", "Sixer", 1050), w, i++); // 2–3, lost last 1: 3rd
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 520, height: 520 }, deviceScaleFactor: 2 });
  require("./gq-split").install(page);
  await page.addInitScript(() => {
    const area = (data) => ({ get: (d, cb) => cb({ ...d, ...Object.fromEntries(Object.keys(d).filter((k) => k in data).map((k) => [k, data[k]])) }), set: () => {} });
    window.chrome = { runtime: { id: "demo" }, storage: { sync: area({ mySteam: "1" }), local: area({}), onChanged: { addListener() {} } } };
  });
  await page.route("https://karasu.live/**", (r) => r.fulfill({ contentType: "text/html", body: fs.readFileSync(path.join(__dirname, "profile.html"), "utf8") }));
  await page.route("https://api.karasu.live/**", (r) => {
    const body = r.request().postData() || "";
    if (body.includes("player_sanctions")) {
      const ago = (d) => new Date(Date.now() - d * 86400000).toISOString();
      const rows = process.env.BEH === "clean" ? [] : [{ type: "queue_restriction", reason: "Left a match before it ended", created_at: ago(4), remove_sanction_date: ago(4) },
        { type: "queue_restriction", reason: "Did not accept a match", created_at: ago(9), remove_sanction_date: ago(9) }];
      return r.fulfill({ contentType: "application/json", body: JSON.stringify({ data: { player_sanctions: rows } }) });
    }
    if (body.includes("status: { _in: [Live")) return r.fulfill({ contentType: "application/json", body: JSON.stringify({ data: { m: [
      { id: "live-1", status: "Live", lineup_1: { lineup_players: [{ steam_id: STEAM }] }, lineup_2: { lineup_players: [{ steam_id: "2" }] },
        match_maps: [{ status: "Live", lineup_1_score: 12, lineup_2_score: 9, map: { name: "de_mirage", label: "Mirage" } }] },
      { id: "veto-1", status: "Veto", lineup_1: { lineup_players: [{ steam_id: "6" }] }, lineup_2: { lineup_players: [] }, match_maps: [] }] } }) });
    r.fulfill({ contentType: "application/json", body: JSON.stringify({ data: body.includes("winning_lineup_id: { _is_null: false } }] }, order_by") ? { m: matches }
      : { v_player_match_map_hltv: [], v_player_elo: [] } }) });
  });
  page.on("pageerror", (x) => console.error("page error:", x.message));
  await page.goto(`https://karasu.live/players/${STEAM}`);
  await page.addScriptTag({ path: path.join(__dirname, "..", "model.js") });
  await page.addScriptTag({ path: path.join(__dirname, "..", "content.js") });
  await page.waitForFunction(() => document.querySelector("[data-kee-rivals]"));
  await page.waitForFunction(() => document.querySelector("[data-kee-rivals]")?.shadowRoot.querySelector(".live"));
  await page.waitForTimeout(600);
  const txt = await page.evaluate(() => document.querySelector("[data-kee-rivals]").shadowRoot.querySelector(".rv").innerText.replace(/\n/g, " | "));
  console.log(txt);
  if (!/NEMESES.*1.*Nemo.*ARCHENEMY.*0–6.*lost last 6.*2.*A very long.*1–3.*lost last 3.*3.*Sixer.*2–3.*4.*Fifa.*1–2.*5.*Quad.*1–3.*3 of 4 lost.*HOVER FOR 2 MORE/s.test(txt) || /Penta/.test(txt) || /Victo|victim/i.test(txt)) console.error("FAIL: unexpected rivals");
  const pills = await page.evaluate(() => [...document.querySelector("[data-kee-rivals]").shadowRoot.querySelectorAll(".live")].map((x) => `${x.closest("a").querySelector("b").textContent}=${x.textContent}|${x.title}`));
  console.log(pills.join("\n"));
  if (pills.length !== 2 || !/^Nemo=In match9:12\|.*Mirage 9:12\), against/.test(pills[0]) || !/^Quad=In match\|.*picking maps/.test(pills[1])) console.error("FAIL: in-match pills");
  await page.waitForFunction(() => document.querySelector("[data-kee-behaviour]"), null, { timeout: 8000 }).catch(() => console.error("FAIL: behavior missing"));
  await page.waitForTimeout(500);
  const order = await page.evaluate(() => [...document.querySelector(".profile-identity-standing").children].map((x) => x.getAttributeNames().find((n) => n.startsWith("data-kee-")) || x.className).join(" > "));
  console.log("order:", order);
  if (!/data-kee-behaviour > data-kee-rivals/.test(order)) console.error("FAIL: Behavior should sit right above the nemeses");
  if (await page.evaluate(() => !!document.querySelector("[data-kee-profile]")?.shadowRoot.querySelector(".track, .pace"))) console.error("FAIL: Level outlook still shown");
  const shown = () => page.evaluate(() => [...document.querySelector("[data-kee-rivals]").shadowRoot.querySelectorAll("a.row")].filter((a) => a.getBoundingClientRect().height > 0 && getComputedStyle(a).opacity > 0.5 && a.getBoundingClientRect().bottom <= a.closest(".rv").getBoundingClientRect().bottom).length);
  const closed = await shown();
  // v6.2.1: the 2nd and 3rd peek through, fading (about .45 and .14 opacity), the 4th and 5th are folded away.
  const fades = await page.evaluate(() => [...document.querySelector("[data-kee-rivals]").shadowRoot.querySelectorAll(".list > a.row")].map((a) => Number(getComputedStyle(a).opacity).toFixed(2)).join(","));
  console.log("fades:", fades);
  if (fades !== "1.00,0.45,0.14") console.error("FAIL: expected rows at 1 / .45 / .14 opacity");
  await page.locator(".profile-identity-standing").screenshot({ path: path.join(__dirname, "rivals.png") });
  await page.locator("[data-kee-rivals] .top").hover();
  await page.waitForTimeout(600);
  const open = await shown();
  console.log(`rows visible: ${closed} closed, ${open} on hover`);
  if (closed !== 1 || open !== 5) console.error("FAIL: expected 1 nemesis closed, 5 on hover");
  await page.locator(".profile-identity-standing").screenshot({ path: path.join(__dirname, "rivals-open.png") });
  await browser.close();
})();
