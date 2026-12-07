// Renders test/friends.html (Karasu's Invite friends dialog + Social panel rows) with the API mocked:
// since v3.8.1 only level badges are drawn, so this should make no friend requests. Saves test/friends.png.
// Usage: node test/render-friends.js
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
// name -> [steam, last-30 HLTV, last-10 HLTV]; "newbie" is never found by name.
const P = { stanly: [1.02, 1.0], ervin: [1.18, 1.2], rdo1337: [1.71, 1.8], Radex: [0.86, 0.9], YnoX: [1.33, 1.3], Jerry_7: [1.62, 1.6], Levii: [1.07, 1.1] };
Object.keys(P).forEach((n, i) => P[n].unshift(`7656119800000${String(i).padStart(4, "0")}`));
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1000, height: 720 }, deviceScaleFactor: 2 });
  require("./gq-split").install(page);
  await page.addInitScript(() => {
    const area = (data) => ({ get: (d, cb) => cb({ ...d, ...data }), set: () => {} });
    window.chrome = { runtime: { id: "demo" }, storage: { sync: area({}), local: area({}), onChanged: { addListener() {} } } };
  });
  let asks = 0;
  await page.route("https://karasu.live/**", (r) => r.fulfill({ contentType: "text/html", body: fs.readFileSync(path.join(__dirname, "friends.html")) }));
  await page.route("https://api.karasu.live/**", (r) => {
    asks++;
    const body = JSON.parse(r.request().postData() || "{}");
    const data = {};
    if (/players\(/.test(body.query)) for (const [k, n] of Object.entries(body.variables || {})) data[k.replace("n", "p")] = P[n] ? [{ steam_id: P[n][0] }] : [];
    else for (const m of body.query.matchAll(/([pq])(\d+): v_player_match_map_hltv_aggregate\(where: \{ steam_id: \{ _eq: "(\d+)"/g)) {
      const row = Object.values(P).find((x) => x[0] === m[3]);
      data[m[1] + m[2]] = { aggregate: { count: 30, avg: { hltv_rating: m[1] === "p" ? row[1] : row[2] } } };
    }
    r.fulfill({ contentType: "application/json", body: JSON.stringify({ data }) });
  });
  page.on("pageerror", (e) => console.error("page error:", e.message));
  await page.goto("https://karasu.live/play");
  await page.addScriptTag({ path: path.join(__dirname, "..", "model.js") });
  await page.addScriptTag({ path: path.join(__dirname, "..", "session.js") });
  await page.addScriptTag({ path: path.join(__dirname, "..", "content.js") });
  await page.waitForTimeout(5000);
  console.log("API requests:", asks);
  console.log("level badges:", await page.evaluate(() => [...document.querySelectorAll("[data-kee-friend=lv]")].map((x) => x.dataset.key).join(", ")));
  await page.screenshot({ path: path.join(__dirname, "friends.png") });
  await browser.close();
})();
