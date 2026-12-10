// Renders test/profile.html as a profile with the API mocked: 59 HLTV games rising from ~1.05 to ~1.45 and 30
// Elo results, so the Plays like card gets its form-history sparkline. Saves test/form-history.png.
// Usage: node test/render-form-history.js [rating]   (rating changes the profile's last-30 tile, e.g. 1.62 for Overperforming)
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
const STEAM = "76561198000000042";
const rating = process.argv[2] || "1.38";
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const hl = [], elo = [];
for (let i = 0; i < 59; i++) hl.push({ match_id: `m${i}`, hltv_rating: (+(process.env.HL_BASE || 1.45) - i * 0.007 + (rnd() - 0.5) * 0.7).toFixed(2) }); // newest first
let e = 1486;
for (let i = 0; i < 30; i++) {
  const win = Number(hl[i].hltv_rating) > 1.15 ? rnd() < 0.7 : rnd() < 0.35;
  elo.push({ match_id: `m${i}`, match_result: win ? "win" : "loss", updated_elo: e });
  e -= win ? 22 : -19;
}
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 520, height: 420 }, deviceScaleFactor: 2 });
  require("./gq-split").install(page);
  await page.addInitScript(() => {
    const area = (data) => ({ get: (d, cb) => cb({ ...d, ...Object.fromEntries(Object.keys(d).filter((k) => k in data).map((k) => [k, data[k]])) }), set: () => {} });
    window.chrome = { runtime: { id: "demo" }, storage: { sync: area({ mySteam: "1" }), local: area({}), onChanged: { addListener() {} } } };
  });
  await page.route("https://karasu.live/**", (r) => r.fulfill({ contentType: "text/html",
    body: fs.readFileSync(path.join(__dirname, "profile.html"), "utf8").replace("<dd>1.38</dd>", `<dd>${rating}</dd>`) }));
  await page.route("https://api.karasu.live/**", (r) => {
    const body = r.request().postData() || "";
    const n = Number(body.match(/limit: (\d+)\) \{ hltv_rating/)?.[1] || 30);
    r.fulfill({ contentType: "application/json", body: JSON.stringify({ data: {
      v_player_match_map_hltv: hl.slice(0, n), v_player_elo: body.includes("updated_elo") ? elo : elo.slice(0, 15) } }) });
  });
  page.on("pageerror", (x) => console.error("page error:", x.message));
  await page.goto(`https://karasu.live/players/${STEAM}`);
  await page.addScriptTag({ path: path.join(__dirname, "..", "model.js") });
  await page.addScriptTag({ path: path.join(__dirname, "..", "content.js") });
  await page.waitForFunction(() => document.querySelector("[data-kee-profile]")?.shadowRoot.querySelector(".spark"));
  await page.waitForTimeout(600);
  console.log(await page.evaluate(() => document.querySelector("[data-kee-profile]").shadowRoot.querySelector(".spark .cap").textContent));
  if (process.env.BOLTS === "on") await page.evaluate(() => { const st = document.createElement("style"); st.textContent = ".bolts .kb { animation: none !important; opacity: 1 !important; }"; document.querySelector("[data-kee-profile]").shadowRoot.append(st); });
  await page.locator(".profile-identity-standing").screenshot({ path: path.join(__dirname, "form-history.png") });
  await browser.close();
})();
