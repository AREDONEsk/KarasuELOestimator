// Finished match (v7.8.2): the panel uses each player's Elo from before the match, from Karasu's Elo history,
// and falls back to the current Elo when that isn't there. Opening Match Stats (whose table shows the pre-match
// Elo next to the change) must not change the numbers. Usage: node test/pre-elo.js
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
const ID = "ae894e7f-0000-4000-8000-000000000000";
const A = ["rdo1337", "AREDONE", "Hrdina", "Killua", "Vlasticekk"], B = ["hidan", "Sannis Livisa enjoyer", "xBUGx", "Sevollta", "Torturak"];
const team = (names, k) => ({ lineup_players: names.map((name, i) => ({ party_id: null, player: { name, country: "SK", steam_id: String(k + i), faceit_elo: null, faceit_skill_level: null, faceit_nickname: null } })) });
const lineup = { lineup_1: team(A, 1), lineup_2: team(B, 6) };
const history = Array.from({ length: 10 }, (_, i) => ({ player_steam_id: i + 1, current_elo: i < 5 ? 1000 : 1300 }));
const run = async (rows) => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1140, height: 900 } });
  page.on("pageerror", (e) => console.log("PAGEERR", e.message));
  require("./gq-split").install(page);
  await page.addInitScript(() => {
    const area = (data) => ({ get: (d, cb) => cb({ ...d, ...Object.fromEntries(Object.keys(d || {}).filter((k) => k in data).map((k) => [k, data[k]])) }), set: () => {}, remove: () => {} });
    window.chrome = { runtime: { id: "demo" }, storage: { sync: area({ rating: 1.02, ratingAuto: true }), local: area({}), onChanged: { addListener() {} } } };
  });
  await page.route("https://karasu.live/**", (r) => r.fulfill({ contentType: "text/html", body: fs.readFileSync(path.join(__dirname, "match-finished.html")) }));
  await page.route("https://api.karasu.live/identity/**", (r) => r.fulfill({ contentType: "application/json", body: "[]" }));
  await page.route("https://api.karasu.live/v1/**", (r) => {
    const q = r.request().postData() || "";
    r.fulfill({ contentType: "application/json", body: JSON.stringify({ data: q.includes("matches_by_pk") ? { matches_by_pk: lineup }
      : q.includes("v_player_elo") && q.includes("current_elo") && q.includes("match_id") ? { v_player_elo: rows } : {} }) });
  });
  await page.goto("https://karasu.live/matches/" + ID);
  for (const f of ["model.js", "content.js"]) await page.addScriptTag({ path: path.join(__dirname, "..", f) });
  const text = () => page.evaluate(() => document.querySelector("[data-kee-box]")?.shadowRoot.textContent.replace(/[\s\S]*?\}\s*(?=[^{}]*$)/, "") || "");
  await page.waitForTimeout(2500);
  const first = await text();
  // Karasu's Match Stats table: Elo before the match and the change.
  await page.evaluate((names) => {
    const t = document.createElement("table"); t.className = "match-scoreboard";
    for (const n of names) t.insertAdjacentHTML("beforeend", `<tr><td>${n}</td><td><span>1,211 Elo</span> <span>+39</span></td></tr>`);
    document.body.append(t);
  }, [...A, ...B]);
  await page.waitForTimeout(900);
  const second = await text();
  await browser.close();
  return { first, second };
};
(async () => {
  let bad = 0;
  const check = (n, ok, v) => { console.log(n, ok ? "ok" : "FAIL " + v); if (!ok) bad++; };
  const [a, b, c] = await Promise.all([run(history), run([]), run(history.slice(1))]);
  check("exact: averages from the Elo history", /1,000/.test(a.first) && /1,300/.test(a.first) && /Elo from before the match/.test(a.first), a.first);
  check("the Match Stats table doesn't change it", a.first === a.second, a.second);
  check("no history yet: current Elo, said so", /approximate, using players' current Elo\./.test(b.first), b.first);
  check("one player missing: current Elo for all", /approximate/.test(c.first), c.first);
  process.exit(bad ? 1 : 0);
})();
