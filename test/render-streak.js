// Renders the team cards with a stubbed 3-game hot streak (wins above the team average) for the
// first player and saves test/streak.png: the win bar shows the streak extra in gold past the usual range (v5.0.6).
// Usage: node test/render-streak.js
const { chromium } = require("playwright");
const path = require("path");
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: +(process.env.W || 1140), height: 900 }, deviceScaleFactor: 2 });
  await page.addInitScript(() => {
    window.__keeLegacyTest = true;
    const sync = { featLegacy: true, on: true, rating: 1.02, ratingAuto: true, myElo: null, ratingLow: 0.52, ratingHigh: 1.41, mySteam: "765" };
    window.fetch = async (u, o) => {  const q = JSON.parse(o.body).query; const names = () => [...document.querySelectorAll("article.match-overview__team")].map((c) => [...c.querySelectorAll(".match-overview__player-name")].map((b) => b.textContent.trim())); const lp = (ns, off) => ({ lineup_players: ns.map((n, i) => ({ party_id: null, player: { name: n, country: "SK", steam_id: String(off + i) } })) }); const al = [...q.matchAll(/\b(q\d+__\w+)\s*:\s*(\w+)/g)]; if (al.length) { const [a, b] = names(); const hot = [1,2,3,4].map((i) => ({ match_id: "m" + i, type: "Competitive", match_result: i < 4 ? "win" : "loss", performance_multiplier: "1.2" })); const grp = (i) => q.slice(q.indexOf(`q${i}__`)); return new Response(JSON.stringify({ data: Object.fromEntries(al.map(([, k, f]) => [k, f === "matches_by_pk" ? { lineup_1: lp(a, 100), lineup_2: lp(b, 200) } : f === "v_player_elo" && /performance_multiplier/.test(grp(k.match(/\d+/)[0]).split(/\bq\d+__/)[0]) ? hot : []])) })); } if (q.includes("lineup_1")) { const [a, b] = names(); return new Response(JSON.stringify({ data: { matches_by_pk: { lineup_1: lp(a, 100), lineup_2: lp(b, 200) } } })); } const d = q.includes("performance_multiplier") ? { v_player_match_map_hltv: [], v_player_elo: [1,2,3,4].map((i) => ({ match_id: "m" + i, type: "Competitive", match_result: i < 4 ? "win" : "loss", performance_multiplier: "1.2" })) } : {}; return new Response(JSON.stringify({ data: d })); };
    const area = (data) => ({ get: (d, cb) => cb({ ...d, ...Object.fromEntries(Object.keys(d).filter((k) => k in data).map((k) => [k, data[k]])) }), set: () => {} });
    window.chrome = { runtime: { id: "demo" }, storage: { sync: area(sync), local: area({}), onChanged: { addListener() {} } } };
  });
  page.on("pageerror", (e) => console.error("page error:", e.message));
  await page.route("https://karasu.live/**", (r) => (r.request().resourceType() === "document"
    ? r.fulfill({ path: path.join(__dirname, "match-finished.html"), contentType: "text/html" }) : r.abort()));
  await page.goto("https://karasu.live/matches/0b516974-f452-4d2d-8a32-0bdae9993bf9");
  if (process.argv[2] === "noscoreboard") await page.evaluate(() => document.querySelector("table.match-scoreboard").remove());
  await page.addScriptTag({ path: path.join(__dirname, "..", "model.js") });
  await page.addScriptTag({ path: path.join(__dirname, "..", "content.js") });
  const box = page.locator("[data-kee-box]");
  await box.waitFor();
  await page.waitForTimeout(2500);
  console.log(await page.evaluate(() => [...document.querySelector("[data-kee-box]").shadowRoot.querySelectorAll(".card")]
    .map((c) => c.querySelector(".pct").textContent + " " + (c.querySelector(".sub")?.textContent || "") + " | "
      + [...c.querySelectorAll(".chip")].map((x) => x.querySelector(".nm").textContent + " " + x.querySelector(".ce").textContent).join(", ")).join("\n")));
  await box.screenshot({ path: path.join(__dirname, process.argv[2] === "noscoreboard" ? "chips-approx.png" : "streak.png") });
  await browser.close();
})();
