// Renders test/profile.html's Level outlook with /api/leaderboard mocked, for the one-bar zoom (v3.5.6):
// the player in front (cyan) and behind (red) on a bar widened around you. Saves test/outlook-<case>.png.
// Usage: node test/render-outlook-zoom.js [climb|derank|ult|ult1|unranked|page2|all]
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
const STEAM = "76561198000000042";
const CASES = {
  climb: { elo: 1486, rating: "1.38", wl: "17 / 13", place: 33, near: [1497, 1495, 1484, 1480] },
  derank: { elo: 1631, rating: "0.88", wl: "11 / 19", place: 21, near: [1640, 1638, 1627, 1622] },
  ult: { elo: 4721, rating: "1.52", wl: "18 / 12", place: 3, near: [4890, 4733, 4715, 4709] },
  ult1: { elo: 4950, rating: "1.52", wl: "18 / 12", place: 1, near: [4931, 4920] },
  unranked: { elo: 1013, rating: "1.31", wl: "17 / 13", place: 0 },
  low: { elo: 812, rating: "1.01", wl: "12 / 18", place: 0 },
  high: { elo: 1192, rating: "1.31", wl: "17 / 13", place: 0 },
  lowb: { elo: 1212, rating: "1.25", wl: "16 / 14", place: 40, near: [1230, 1225, 1205, 1201] },
  floor1: { elo: 2004, rating: "1.65", wl: "20 / 10", place: 1, near: [1933] },
  ceiling: { elo: 1590, rating: "1.40", wl: "18 / 12", place: 12, near: [1650, 1584] },
  page2: { elo: 1210, rating: "1.25", wl: "16 / 14", place: 50, near: [1214, 1211, 1207, 1203] },
};
const NAMES = process.env.LONG ? ["xX_TheVeryLongNickname_Xx", "SomeoneWithAReallyLongName", "frozen_tea", "sh1ro_fan", "ProbablyTheLongestNameHere", "NiKo_ultra", "zywOo_fan", "m0nesy_alt"] : ["input_lag", "Kovač", "frozen_tea", "sh1ro_fan", "dzeko", "NiKo_ultra", "zywOo_fan", "m0nesy_alt"];
function board(c) {
  // 120 rows from 5,000 down; the player at c.place with c.near as the Elo of the places around them.
  const rows = [];
  for (let r = 1; r <= 120; r++) rows.push({ rank: r, steam_id: `7656119911${String(r).padStart(7, "0")}`, name: `player_${r}`, elo: 5000 - r * 25 });
  if (c.place) {
    const i = c.place - 1;
    rows[i] = { rank: c.place, steam_id: STEAM, name: "me", elo: c.elo };
    const above = c.near.filter((e) => e > c.elo).sort((a, b) => a - b), below = c.near.filter((e) => e < c.elo).sort((a, b) => b - a);
    above.forEach((e, k) => { if (rows[i - 1 - k]) Object.assign(rows[i - 1 - k], { elo: e, name: NAMES[k] }); });
    below.forEach((e, k) => { if (rows[i + 1 + k]) Object.assign(rows[i + 1 + k], { elo: e, name: NAMES[4 + k] }); });
  }
  return rows;
}
async function run(browser, name) {
  const c = CASES[name];
  const rows = board(c);
  const page = await browser.newPage({ viewport: { width: 520, height: 420 }, deviceScaleFactor: 2 });
  require("./gq-split").install(page);
  await page.addInitScript(() => {
    const area = (data) => ({ get: (d, cb) => cb({ ...d, ...Object.fromEntries(Object.keys(d).filter((k) => k in data).map((k) => [k, data[k]])) }), set: () => {} });
    window.chrome = { runtime: { id: "demo" }, storage: { sync: area({ mySteam: "1" }), local: area({}), onChanged: { addListener() {} } } };
  });
  const pages = [];
  await page.route("https://karasu.live/**", (r) => {
    const u = new URL(r.request().url());
    if (u.pathname === "/api/leaderboard") {
      const pg = Number(u.searchParams.get("page") || 0);
      pages.push(pg);
      return r.fulfill({ contentType: "application/json", body: JSON.stringify({ total: rows.length, page: pg, pageSize: 50, rows: rows.slice(pg * 50, pg * 50 + 50) }) });
    }
    r.fulfill({ contentType: "text/html", body: fs.readFileSync(path.join(__dirname, "profile.html"), "utf8")
      .replace("1,486</div>", `${c.elo.toLocaleString("en-US")}</div>`).replace("<dd>1.38</dd>", `<dd>${c.rating}</dd>`).replace("<dd>17 / 13</dd>", `<dd>${c.wl}</dd>`) });
  });
  await page.route("https://api.karasu.live/**", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ data: {} }) }));
  page.on("pageerror", (x) => console.error("page error:", x.message));
  if (process.env.DEBUG) page.on("console", (m) => console.log("con", m.text()));
  if (process.env.DEBUG) page.on("request", (q) => console.log("req", q.url()));
  await page.goto(`https://karasu.live/players/${STEAM}`);
  await page.addScriptTag({ path: path.join(__dirname, "..", "model.js") });
  await page.addScriptTag({ path: path.join(__dirname, "..", "content.js") });
  await page.waitForFunction(() => document.querySelector("[data-kee-profile]")?.shadowRoot.querySelector(".est .track"));
  await page.waitForTimeout(800);
  const info = await page.evaluate(() => {
    const r = document.querySelector("[data-kee-profile]").shadowRoot;
    return { pins: [...r.querySelectorAll(".pin")].map((x) => x.textContent + " " + (x.querySelector("a.chip")?.getAttribute("href") || "-")), lens: !!r.querySelector(".lens"), end: r.querySelector(".track > :last-child").textContent };
  });
  console.log(name, "pages", [...new Set(pages)], JSON.stringify(info));
  if (process.env.CLICK) {
    await page.locator("[data-kee-profile] .pin.f a.chip").click();
    await page.waitForTimeout(300);
    console.log("after click:", page.url());
  }
  await page.locator(".profile-identity-standing").screenshot({ path: path.join(__dirname, `outlook-${name}.png`) });
  await page.close();
}
(async () => {
  const browser = await chromium.launch();
  const which = process.argv[2] || "all";
  for (const n of which === "all" ? Object.keys(CASES) : [which]) await run(browser, n);
  await browser.close();
})();
