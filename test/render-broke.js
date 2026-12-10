// Renders test/match-finished.html with a mocked API and checks the faint BROKE STREAK stamp (v5.1.4):
//   steam 1 (rdo1337): 3 wins above team average going in, lost with 0.62 vs 1.30 usual -> stamp + "×1.2 BONUS LOST"
//   steam 2 (AREDONE): 3 plain wins in a row (below team average, no bonus), lost with 0.70 vs 1.20 -> stamp, no bonus line
//   steam 3 (Hrdina): Strong form (1.45 usual), no streak, lost with 0.80 -> stamp, no bonus line
//   steam 4 (Killua): bonus streak but played 1.05 (not under 1.00) -> nothing
//   steam 5 (Vlasticekk): no run (1.10 usual, last game a loss), lost with 0.50 -> nothing
//   steam 6..10 won -> nothing
// Usage: node test/render-broke.js
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
const MATCH = "https://karasu.live/matches/ae894e7f-0000-4000-8000-000000000000";
const KARASU_CSS = `
  body { background: #07070a; color: #e5e7eb; font-family: system-ui, sans-serif; margin: 0; }
  .match-overview { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; padding: 16px; }
  .match-overview__roster { list-style: none; margin: 0; padding: 0; }
  .match-overview__player { align-items: center; display: flex; gap: 10px; min-height: 62px; padding: 8px 6px 8px 8px; position: relative; border-top: 1px solid #222; }
  .match-overview__identity { flex: 1 1 0%; min-width: 0; }
  .match-overview__name { align-items: center; display: flex; gap: 6px; min-width: 0; }
  .match-overview__meta { align-items: center; display: flex; flex-wrap: wrap; gap: 10px; margin-top: 5px; font-size: 12px; }
  .match-overview__player-name { font-size: 12px; font-weight: 600; background: none; border: 0; color: inherit; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .match-overview__history { display: flex; gap: 14px; margin: 0; font-size: 11px; }
  .match-overview__history dd { margin: 0; font-size: 14px; font-weight: 700; }`;
let k = 0;
const team = (names) => ({ lineup_players: names.map((name) => { k++;
  return { party_id: null, player: { name, country: "SK", steam_id: String(k), faceit_elo: 2000 + k * 50, faceit_skill_level: 10, faceit_nickname: name + "_fc" } }; }) });
const lineup = { data: { matches_by_pk: {
  lineup_1: team(["rdo1337", "AREDONE", "Hrdina", "Killua", "Vlasticekk"]),
  lineup_2: team(["hidan", "Sannis Livisa enjoyer", "xBUGx", "Sevollta", "Torturak"]) } } };
const T = "2026-12-09T20:00:00+00:00";
const W = (pm) => ({ match_result: "win", performance_multiplier: String(pm) }), L = { match_result: "loss", performance_multiplier: "0.9" };
const before = { 1: [[W(1.1), W(1.05), W(1.2), L], 1.30], 2: [[W(0.9), W(0.95), W(0.8), L], 1.20], 3: [[L, W(1.1)], 1.45],
  4: [[W(1.1), W(1.1), L], 1.30], 5: [[L, W(1.2), W(1.1)], 1.10] };
const matchHltv = { 1: 0.62, 2: 0.70, 3: 0.80, 4: 1.05, 5: 0.50, 6: 1.3, 7: 1.1, 8: 1.0, 9: 0.9, 10: 1.2 };
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1500, height: 900 }, deviceScaleFactor: 1 });
  require("./gq-split").install(page);
  await page.addInitScript(() => {
    const sync = { featFaceit: true, featHideWL: false, rating: 1.02, ratingAuto: true, myElo: null, ratingLow: 0.52, ratingHigh: 1.41 };
    const area = (data) => ({ get: (d, cb) => cb({ ...d, ...Object.fromEntries(Object.keys(d).filter((k) => k in data).map((k) => [k, data[k]])) }), set: () => {} });
    window.chrome = { runtime: { id: "demo" }, storage: { sync: area(sync), local: area({}), onChanged: { addListener() {} } } };
  });
  await page.route("https://karasu.live/**", (r) => r.fulfill({ contentType: "text/html", body: fs.readFileSync(path.join(__dirname, "match-finished.html")) }));
  await page.route("https://api.karasu.live/**", (r) => {
    const req = JSON.parse(r.request().postData() || "{}"), q = req.query || "", v = req.variables || {};
    let data = {};
    if (q.includes("matches_by_pk")) data = lineup.data;
    else if (q.includes("match_created_at: { _lt: $t }") && /\bg0\s*:/.test(q)) {
      Object.keys(v).filter((x) => /^p\d+$/.test(x)).forEach((x) => { const i = x.slice(1), [g, avg] = before[v[x]] || [[], null];
        data["g" + i] = g; data["h" + i] = avg == null ? [] : Array.from({ length: 30 }, (_, j) => ({ hltv_rating: String(avg + (j % 2 ? 0.05 : -0.05)) })); });
    } else if (q.includes("v_player_elo(where: { match_id")) data = { v_player_elo: Array.from({ length: 10 }, (_, i) => ({ player_steam_id: String(i + 1), match_result: i < 5 ? "loss" : "win", match_created_at: T })) };
    else if (q.includes("v_player_match_map_hltv(where: { match_id")) data = { v_player_match_map_hltv: Object.entries(matchHltv).map(([s, h]) => ({ steam_id: s, hltv_rating: String(h), rounds_played: 24 })) };
    else if (q.includes("total_matches")) data = { players: (v.s || []).map((id) => ({ steam_id: id, total_matches: 100 })) };
    r.fulfill({ contentType: "application/json", body: JSON.stringify({ data }) });
  });
  await page.route("**/*", (r) => (/karasu\.live/.test(r.request().url()) ? r.fallback() : r.abort()));
  page.on("pageerror", (e) => console.error("page error:", e.message));
  await page.goto(MATCH);
  await page.addStyleTag({ content: KARASU_CSS });
  await page.addScriptTag({ path: path.join(__dirname, "..", "model.js") });
  await page.addScriptTag({ path: path.join(__dirname, "..", "content.js") });
  await page.locator('[data-kee-row="form"]').first().waitFor();
  await page.waitForTimeout(2000);
  const res = await page.evaluate(() => [...document.querySelectorAll(".match-overview__player")].map((li) => {
    const host = li.querySelector('[data-kee-row="bs"]'), s = host?.shadowRoot.querySelector(".s");
    const r = s?.getBoundingClientRect();
    // The stamp must not cover the name / FORM line or the FACEIT block.
    const others = [...li.querySelectorAll(".match-overview__name > *, .match-overview__meta > *")].filter((e) => e !== host && e.getBoundingClientRect().width);
    const hit = r && host.classList.contains("on") && others.some((e) => { const o = e.getBoundingClientRect(); return o.left < r.right && o.right > r.left && o.top < r.bottom && o.bottom > r.top; });
    return { name: li.querySelector(".match-overview__player-name").textContent.trim(), shown: !!host && host.classList.contains("on"),
      text: s ? [...s.children].map((c) => c.textContent).join(" / ") : "", overlap: !!hit, title: s?.title || "" };
  }));
  console.table(res.map(({ title, ...x }) => x));
  console.log(res.filter((r) => r.title).map((r) => `${r.name}: ${r.title}`).join("\n"));
  await page.screenshot({ path: path.join(__dirname, "broke.png") });
  await browser.close();
  const want = { rdo1337: "BROKE STREAK / ×1.2 BONUS LOST", AREDONE: "BROKE STREAK", Hrdina: "BROKE STREAK" };
  const bad = res.filter((r) => (want[r.name] || "") !== r.text || (want[r.name] && !r.shown) || r.overlap);
  if (bad.length) { console.error("FAIL", bad); process.exit(1); }
  console.log("OK");
})();
