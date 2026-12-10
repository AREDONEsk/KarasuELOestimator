// Renders test/match-finished.html with a mocked API and checks the BROKE STREAK row (v5.2.7: wash + gold bottom line + tiny text under Elo / FORM) (v5.2.0 trigger:
// the end of Karasu's win-streak bonus):
//   steam 1 (rdo1337): 3 bonus wins going in, lost -> stamp + "×1.2 BONUS LOST"
//   steam 2 (AREDONE): 2 bonus wins going in, won below team average (×0.90) -> stamp + "×1.15 BONUS LOST"
//   steam 3 (Hrdina): 2 bonus wins going in, won above average (×1.10) -> nothing
//   steam 4 (Killua): 3 plain wins (below average, no bonus), lost -> nothing
//   steam 5 (Vlasticekk): 1 bonus win going in, lost -> nothing
//   steam 6..10: no bonus going in -> nothing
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
const before = { 1: [W(1.1), W(1.05), W(1.2), L], 2: [W(1.1), W(1.05), L], 3: [W(1.1), W(1.05), L], 4: [W(0.9), W(0.95), W(0.8), L], 5: [W(1.2), L] };
const RES = { 1: ["loss", 1.0], 2: ["win", 0.9], 3: ["win", 1.1], 4: ["loss", 0.9], 5: ["loss", 0.8], 6: ["win", 0.9], 7: ["win", 1.1], 8: ["loss", 1.0], 9: ["loss", 1.1], 10: ["win", 0.95] };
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
      Object.keys(v).filter((x) => /^p\d+$/.test(x)).forEach((x) => { data["g" + x.slice(1)] = before[v[x]] || [L]; });
    } else if (q.includes("v_player_elo(where: { match_id")) data = { v_player_elo: Array.from({ length: 10 }, (_, i) => ({ player_steam_id: String(i + 1), match_result: RES[i + 1][0], performance_multiplier: String(RES[i + 1][1]), match_created_at: T })) };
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
    const host = li.querySelector('[data-kee-row="bs"]'), s = host?.shadowRoot.querySelector(".t");
    const r = s?.getBoundingClientRect(), row = li.getBoundingClientRect(), meta = li.querySelector(".match-overview__meta")?.getBoundingClientRect();
    // The text line must sit under the Elo / FORM line, inside the row, and not cover any row content.
    const others = [...li.querySelectorAll(".match-overview__name > *, .match-overview__meta > *, .match-overview__history > *")].filter((e) => e !== host && e.getBoundingClientRect().width);
    const hit = r && others.some((e) => { const o = e.getBoundingClientRect(); return o.left < r.right && o.right > r.left && o.top < r.bottom && o.bottom > r.top; });
    const place = r && (r.bottom > row.bottom || r.top < meta.top || Math.abs(r.left - meta.left) > 1);
    return { name: li.querySelector(".match-overview__player-name").textContent.trim(), shown: !!s && r.width > 0,
      text: s ? [...s.children].map((c) => c.textContent).join(" ") : "", overlap: !!hit, place: !!place, title: s?.title || "" };
  }));
  console.table(res.map(({ title, ...x }) => x));
  console.log(res.filter((r) => r.title).map((r) => `${r.name}: ${r.title}`).join("\n"));
  await page.screenshot({ path: path.join(__dirname, "broke.png") });
  await browser.close();
  const want = { rdo1337: "BROKE STREAK ·  ×1.2 BONUS LOST", AREDONE: "BROKE STREAK ·  ×1.15 BONUS LOST" };
  const bad = res.filter((r) => (want[r.name] || "") !== r.text || (want[r.name] && !r.shown) || r.overlap || r.place);
  if (bad.length) { console.error("FAIL", bad); process.exit(1); }
  console.log("OK");
})();
