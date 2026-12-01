// Renders test/queue.html (a copy of Karasu's queue page markup) with the API mocked: party names
// resolve to Steam IDs and each player gets a last-30 HLTV average. Saves test/queue.png.
// Usage: node test/render-queue.js   (PREVIEW=warm|hot forces that tier on your own card)
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
// name -> [steam, last-30 HLTV, last-10 HLTV]
const P = { AREDONE: ["76561198082306844", 1.32, 1.3], Kowal: ["76561198000000001", 1.75, 1.8], vex: ["76561198000000002", 1.55, 1.5], mls: ["76561198000000003", 0.98, 1.0] };
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1480, height: 560 }, deviceScaleFactor: 2 });
  await page.addInitScript((previewTier) => {
    const area = (data) => ({ get: (d, cb) => cb({ ...d, ...data }), set: () => {} });
    window.chrome = { runtime: { id: "demo" }, storage: { sync: area({ on: true, mySteam: "76561198082306844", previewTier }), local: area({}), onChanged: { addListener() {} } } };
  }, process.env.PREVIEW || "");
  await page.route("https://karasu.live/**", (r) => r.fulfill({ contentType: "text/html", body: fs.readFileSync(path.join(__dirname, "queue.html")) }));
  await page.route("https://api.karasu.live/**", (r) => {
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
  await page.addScriptTag({ path: path.join(__dirname, "..", "content.js") });
  await page.waitForTimeout(5000);
  console.log(await page.evaluate(() => ({ stats: [...document.querySelectorAll("[data-kee-queue=me],[data-kee-queue=party]")].map((x) => x.innerText.replace(/\n/g, " / ")),
    cards: [...document.querySelectorAll("[data-kee-qform]")].map((w) => w.getAttribute("data-kee-qform")) })));
  await page.screenshot({ path: path.join(__dirname, process.env.PREVIEW ? `queue-preview-${process.env.PREVIEW}.png` : "queue.png") });
  await browser.close();
})();
