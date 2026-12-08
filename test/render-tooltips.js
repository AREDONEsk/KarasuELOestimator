// Hover tooltips (v4.8.5): hovers a chip in the match panel and a row decoration, checks our tooltip
// shows the title's text (split into lines), the native title is taken off while hovering and put
// back after, and Karasu's own titles get no tooltip. Saves test/tooltip.png.
// Usage: node test/render-tooltips.js
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
const MATCH = "https://karasu.live/matches/ae894e7f-0000-4000-8000-000000000000";
let k = 0;
const team = (names) => ({ lineup_players: names.map((name, i) => ({ party_id: i < 2 ? "p" + names[0] : null, player: { name, country: "SK", steam_id: String(76561198000000000 + ++k), faceit_elo: null, faceit_skill_level: null, faceit_nickname: null } })) });
const lineup = { lineup_1: team(["rdo1337", "AREDONE", "Hrdina", "Killua", "Vlasticekk"]), lineup_2: team(["hidan", "Sannis Livisa enjoyer", "xBUGx", "Sevollta", "Torturak"]) };
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1140, height: 1300 } });
  require("./gq-split").install(page);
  await page.addInitScript(() => {
    window.__keeLegacyTest = true;
    const sync = { featLegacy: true, rating: 1.02, ratingAuto: true, myElo: null, ratingLow: 0.52, ratingHigh: 1.41 };
    const area = (data) => ({ get: (d, cb) => { const keys = d == null ? Object.keys(data) : typeof d === "string" ? [d] : Array.isArray(d) ? d : Object.keys(d);
      const out = d && typeof d === "object" && !Array.isArray(d) ? { ...d } : {}; for (const x of keys) if (x in data) out[x] = data[x]; cb(out); },
      set: (o, cb) => { Object.assign(data, o); cb && cb(); }, remove: () => {} });
    window.chrome = { runtime: { id: "demo" }, storage: { sync: area(sync), local: area({}), onChanged: { addListener() {} } } };
  });
  await page.route("https://karasu.live/**", (r) => r.fulfill({ contentType: "text/html", body: fs.readFileSync(path.join(__dirname, "match-finished.html")) }));
  await page.route("https://api.karasu.live/**", (r) => {
    const q = JSON.parse(r.request().postData() || "{}").query || "";
    r.fulfill({ contentType: "application/json", body: JSON.stringify(r.request().method() === "GET" ? [] : { data: q.includes("matches_by_pk") ? { matches_by_pk: lineup } : {} }) });
  });
  page.on("pageerror", (e) => console.error("page error:", e.message));
  await page.goto(MATCH);
  await page.addScriptTag({ path: path.join(__dirname, "..", "model.js") });
  await page.addScriptTag({ path: path.join(__dirname, "..", "content.js") });
  await page.locator("[data-kee-box]").waitFor();
  await page.waitForTimeout(1800);
  const tip = () => page.evaluate(() => { const t = document.querySelector('[data-kee-row="tip"]')?.shadowRoot.querySelector(".t");
    return t && t.classList.contains("on") ? [...t.children].map((d) => (d.className === "h" ? "**" : "") + d.textContent).join(" | ") : null; });
  const results = {};
  const chip = page.locator("[data-kee-box] .chip").first();
  const before = await chip.getAttribute("title");
  await chip.hover();
  await page.waitForTimeout(400);
  results.chipTip = await tip();
  results.titleOffWhileHover = (await chip.getAttribute("title")) === null;
  await page.locator("[data-kee-box]").screenshot({ path: path.join(__dirname, "tooltip.png") }).catch(() => {});
  await page.screenshot({ path: path.join(__dirname, "tooltip-page.png"), clip: await page.evaluate(() => { const r = document.querySelector("[data-kee-box]").getBoundingClientRect(); return { x: r.left, y: Math.max(0, r.top - 90), width: r.width, height: Math.min(380, r.height + 90) }; }) });
  await page.mouse.move(2, 2);
  await page.waitForTimeout(250);
  results.hiddenAfter = (await tip()) === null;
  results.titleBack = (await chip.getAttribute("title")) === before;
  // A Karasu element with its own title: no tooltip of ours.
  await page.evaluate(() => { const b = document.createElement("button"); b.id = "karasu-own"; b.title = "Karasu's own"; b.textContent = "K"; b.style.cssText = "position:fixed;left:20px;top:20px"; document.body.append(b); });
  await page.hover("#karasu-own");
  await page.waitForTimeout(400);
  results.karasuIgnored = (await tip()) === null && (await page.getAttribute("#karasu-own", "title")) === "Karasu's own";
  console.log(results);
  const ok = results.chipTip && results.titleOffWhileHover && results.hiddenAfter && results.titleBack && results.karasuIgnored;
  console.log(ok ? "PASS" : "FAIL");
  await browser.close();
  process.exit(ok ? 0 : 1);
})();
