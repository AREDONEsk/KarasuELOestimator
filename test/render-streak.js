// Renders the team cards with a stubbed 3-game hot streak (wins above the team average) for the
// first player and saves test/streak.png: the win bar shows the streak extra in gold past the usual range (v5.0.6).
// Usage: node test/render-streak.js   (COLD=5 node test/render-streak.js for a loss streak)
const { chromium } = require("playwright");
const path = require("path");
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: +(process.env.W || 1140), height: 900 }, deviceScaleFactor: 2 });
  // COLD=5 stubs that many losses below the team average instead (v7.6.3 loss-streak penalty), into test/loss-streak.png.
  const cold = +(process.env.COLD || 0);
  await page.addInitScript((cold) => {
    window.__games = Array.from({ length: cold ? 6 : 4 }, (_, i) => ({ match_id: "m" + (i + 1), type: "Competitive",
      match_result: cold ? (i < cold ? "loss" : "win") : i < 3 ? "win" : "loss", performance_multiplier: cold ? "0.8" : "1.2" }));
    window.__keeLegacyTest = true;
    const sync = { featLegacy: true, on: true, rating: 1.02, ratingAuto: true, myElo: null, ratingLow: 0.52, ratingHigh: 1.41, mySteam: "765" };
    window.fetch = async (u, o) => {  const q = JSON.parse(o.body).query; const names = () => [...document.querySelectorAll("article.match-overview__team")].map((c) => [...c.querySelectorAll(".match-overview__player-name")].map((b) => b.textContent.trim())); const lp = (ns, off) => ({ lineup_players: ns.map((n, i) => ({ party_id: null, player: { name: n, country: "SK", steam_id: String(off + i) } })) }); const al = [...q.matchAll(/\b(q\d+__\w+)\s*:\s*(\w+)/g)]; if (al.length) { const [a, b] = names(); const hot = window.__games; const grp = (i) => q.slice(q.indexOf(`q${i}__`)); return new Response(JSON.stringify({ data: Object.fromEntries(al.map(([, k, f]) => [k, f === "matches_by_pk" ? { lineup_1: lp(a, 100), lineup_2: lp(b, 200) } : f === "v_player_elo" && /performance_multiplier/.test(grp(k.match(/\d+/)[0]).split(/\bq\d+__/)[1]) ? hot : []])) })); } if (q.includes("lineup_1")) { const [a, b] = names(); return new Response(JSON.stringify({ data: { matches_by_pk: { lineup_1: lp(a, 100), lineup_2: lp(b, 200) } } })); } const d = q.includes("performance_multiplier") ? { v_player_match_map_hltv: [], v_player_elo: window.__games } : {}; return new Response(JSON.stringify({ data: d })); };
    const area = (data) => ({ get: (d, cb) => cb({ ...d, ...Object.fromEntries(Object.keys(d).filter((k) => k in data).map((k) => [k, data[k]])) }), set: () => {} });
    window.chrome = { runtime: { id: "demo" }, storage: { sync: area(sync), local: area({}), onChanged: { addListener() {} } } };
  }, cold);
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
  console.log("win tiles:", await page.evaluate(() => [...document.querySelector("[data-kee-box]").shadowRoot.querySelectorAll(".tile.w")].map((t) => t.innerText.replace(/\s+/g, " ")).join(" | ")));
  await box.screenshot({ path: path.join(__dirname, process.argv[2] === "noscoreboard" ? "chips-approx.png" : cold ? "loss-streak.png" : "streak.png") });
  await browser.close();
})();
