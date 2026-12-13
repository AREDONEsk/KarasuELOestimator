// Renders test/match-finished.html with a mocked API and checks the Role tile on match room rows (v5.2.5):
//   steam 1 (rdo1337): Entry + Support -> tile, entry emblem + small support emblem, "ENTRY" / "+ SUPPORT" on hover
//   steam 2 (AREDONE): Sniper only     -> tile, one emblem
//   steam 3 (Hrdina):  Rifler          -> tile, rifler emblem
//   steam 4 (Killua):  too few rounds  -> grey "?" tile (v5.6.9)
//   others: Support
// Then "Display Roles" (sync queueRoles) off -> every tile goes.
// Usage: node test/render-row-roles.js   (writes test/row-roles.png and row-roles-hover.png)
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
const R = (role, n, rounds = 24) => Array.from({ length: n }, () => ({ role, rounds }));
const ROLES = { 1: [...R("Entry", 12), ...R("Support", 9), ...R("Rifler", 9)], 2: [...R("Sniper", 20), ...R("Rifler", 10)],
  3: R("Rifler", 30), 4: R("Entry", 1, 10) };
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1500, height: 700 }, deviceScaleFactor: 1 });
  require("./gq-split").install(page);
  await page.addInitScript(() => {
    const sync = { featFaceit: true, featHideWL: false, rating: 1.02, ratingAuto: true, myElo: null, ratingLow: 0.52, ratingHigh: 1.41 };
    const fns = [];
    window.__sync = (c) => { Object.assign(sync, c); fns.forEach((f) => f(Object.fromEntries(Object.entries(c).map(([k, v]) => [k, { newValue: v }])), "sync")); };
    const area = (data) => ({ get: (d, cb) => cb({ ...d, ...Object.fromEntries(Object.keys(d).filter((k) => k in data).map((k) => [k, data[k]])) }), set: () => {} });
    window.chrome = { runtime: { id: "demo" }, storage: { sync: area(sync), local: area({}), onChanged: { addListener(f) { fns.push(f); } } } };
  });
  await page.route("https://karasu.live/**", (r) => r.fulfill({ contentType: "text/html", body: fs.readFileSync(path.join(__dirname, "match-finished.html")) }));
  let roleReqs = 0;
  await page.route("https://api.karasu.live/**", (r) => {
    const req = JSON.parse(r.request().postData() || "{}"), q = req.query || "", v = req.variables || {};
    let data = {};
    if (q.includes("matches_by_pk")) data = lineup.data;
    else if (q.includes("v_player_match_map_roles")) { roleReqs++; Object.keys(v).filter((x) => /^s\d+$/.test(x)).forEach((x) => { data["r" + x.slice(1)] = ROLES[v[x]] || R("Support", 30); }); }
    else if (q.includes("total_matches")) data = { players: (v.s || []).map((id) => ({ steam_id: id, total_matches: 100 })) };
    r.fulfill({ contentType: "application/json", body: JSON.stringify({ data }) });
  });
  await page.route("**/*", (r) => (/karasu\.live/.test(r.request().url()) ? r.fallback() : r.abort()));
  page.on("pageerror", (e) => console.error("page error:", e.message));
  await page.goto(MATCH);
  await page.addStyleTag({ content: KARASU_CSS });
  await page.addScriptTag({ path: path.join(__dirname, "..", "model.js") });
  await page.addScriptTag({ path: path.join(__dirname, "..", "content.js") });
  await page.locator('[data-kee-row="role"]').first().waitFor();
  await page.waitForTimeout(1500);
  const read = () => page.evaluate(() => [...document.querySelectorAll(".match-overview__player")].map((li) => {
    const t = li.querySelector('[data-kee-row="role"]');
    const sib = li.querySelector(".match-overview__history > .match-overview__rating");
    return { name: li.querySelector(".match-overview__player-name").textContent.trim(), tile: !!t,
      ems: t ? t.querySelectorAll(".kee-em, .kee-em2").length : 0, names: t ? [...t.querySelectorAll(".kee-more > *")].map((x) => x.textContent).join(" ") : "",
      h: t ? Math.round(t.getBoundingClientRect().height) : 0, sibH: sib ? Math.round(sib.getBoundingClientRect().height) : 0,
      first: t ? t.getBoundingClientRect().left <= sib.getBoundingClientRect().left : null, moreW: t?.querySelector(".kee-more") ? Math.round(t.querySelector(".kee-more").getBoundingClientRect().width) : 0 };
  }));
  const res = await read();
  console.table(res);
  await page.screenshot({ path: path.join(__dirname, "row-roles.png") });
  await page.hover('li:first-child [data-kee-row="role"]');
  await page.waitForTimeout(500);
  const hov = (await read())[0];
  await page.screenshot({ path: path.join(__dirname, "row-roles-hover.png") });
  await page.mouse.move(0, 0);
  await page.evaluate(() => window.__sync({ queueRoles: false }));
  await page.waitForTimeout(500);
  const off = await page.evaluate(() => document.querySelectorAll('[data-kee-row="role"]').length);
  await browser.close();
  const want = { rdo1337: [2, "Entry + Support"], AREDONE: [1, "Sniper"], Hrdina: [1, "Rifler"], Killua: [1, ""] };
  const bad = res.filter((r) => { const w = want[r.name] || [1, "Support"];
    return r.ems !== w[0] || r.names !== w[1] || (r.tile && (!r.first || Math.abs(r.h - r.sibH) > 1 || r.moreW !== 0)); });
  if (bad.length) { console.error("FAIL", bad); process.exit(1); }
  if (!(hov.moreW > 30)) { console.error("FAIL hover did not open", hov); process.exit(1); }
  if (off) { console.error("FAIL tiles left with Display Roles off:", off); process.exit(1); }
  console.log(`OK (${roleReqs} roles request${roleReqs === 1 ? "" : "s"})`);
})();
