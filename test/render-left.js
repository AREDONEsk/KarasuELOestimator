// v5.8.5-5.8.8: Karasu's "Left match" pill leaves the match room name line and shows as ABANDONED on the
// line under the row (with BROKE STREAK when both), Verified / PC checked keep their words; on the scoreboard
// it reads "ABANDONED". The name line stops short of the
// lifted FACEIT block and the stat tiles (match room) / the role pill (Match Stats scoreboard).
// Usage: node test/render-left.js   (writes test/left.png)
// Based on render-row-roles.js: renders test/match-finished.html with a mocked API and checks the Role tile on match room rows (v5.2.5):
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
    const sync = { featFaceit: true, featHideWL: true, rating: 1.02, ratingAuto: true, myElo: null, ratingLow: 0.52, ratingHigh: 1.41 };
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
  // rdo1337 (steam 1) is Verified + PC checked, so its real badges go icon-only next to the pill.
  await page.route("https://api.karasu.live/identity/**", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(/\/1$/.test(r.request().url())
    ? [{ name: "Verified", description: "x", system_key: "verified" }, { name: "Verified by Karasu Staff", description: "y", system_key: "pc_checked" }] : []) }));
  await page.route("**/*", (r) => (/karasu\.live/.test(r.request().url()) ? r.fallback() : r.abort()));
  page.on("pageerror", (e) => console.error("page error:", e.message));
  await page.goto(MATCH);
  await page.addStyleTag({ content: KARASU_CSS });
  await page.addScriptTag({ path: path.join(__dirname, "..", "model.js") });
  await page.addScriptTag({ path: path.join(__dirname, "..", "content.js") });
  await page.evaluate(() => {
    const li = document.querySelector(".match-overview__player");
    const nr = li.querySelector(".match-overview__name");
    const pill = (t, w) => { const s = document.createElement("span"); s.className = "shrink-0 whitespace-nowrap rounded border px-1 text-destructive"; s.style.cssText = `flex:none;font-size:10px;${w ? `display:inline-block;width:${w}px;` : ""}`; s.textContent = t; return s; };
    nr.append(pill("Left match"));

    // A Match Stats scoreboard row, copied from Karasu's markup (2026-12-14).
    const tb = document.createElement("table");
    tb.innerHTML = `<tr class="match-scoreboard-row"><td style="width:220px;max-width:220px;padding:8px"><div style="display:flex;align-items:center;gap:4px;min-width:0"><div style="min-width:0;flex:1"><div class="match-player-compact" style="display:grid;grid-template-columns:32px 1fr;gap:6px"><div style="width:32px;height:32px;background:#333"></div><div><div class="text-left"><div style="display:flex;align-items:center;gap:8px"><div style="display:flex;align-items:center;gap:8px"><span>🇷🇸</span><button style="max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;background:none;border:0;color:#fff;padding:0">averyveryverylongname</button><div></div></div><span class="shrink-0 whitespace-nowrap rounded border px-1 text-destructive" style="flex:none;font-size:10px">Left match</span></div><div>1,439 Elo</div></div></div></div></div><span class="role" style="flex:none;font-size:10px;background:#333;padding:2px 4px">RIFLER</span></div></td></tr>`;
    tb.className = "match-scoreboard"; document.body.append(tb);
  });
  await page.locator('[data-kee-row="fc"]').first().waitFor();
  await page.locator('[data-kee-row="vb"]').first().waitFor();
  await page.waitForTimeout(800);
  await page.waitForTimeout(1500);
  const res = await page.evaluate(() => {
    const li = document.querySelector(".match-overview__player");
    const nr = li.querySelector(".match-overview__name").getBoundingClientRect();
    const fc = li.querySelector('[data-kee-row="fc"]').getBoundingClientRect();
    const hist = li.querySelector(".match-overview__history").getBoundingClientRect();
    const lefts = [...document.querySelectorAll("[data-kee-left]")].map((x) => Math.round(x.getBoundingClientRect().width));
    const sb = document.querySelector(".match-scoreboard-row");
    const sl = [...sb.querySelectorAll("span")].find((x) => /left/i.test(x.textContent)).getBoundingClientRect(), role = sb.querySelector(".role").getBoundingClientRect();
    const bs = li.querySelector('[data-kee-row="bs"]');
    return { under: bs ? bs.shadowRoot.querySelector(".t").textContent : "", under0: bs ? Math.round(bs.shadowRoot.querySelector(".t").getBoundingClientRect().height) : 0, short: li.querySelector('[data-kee-row="vb"]').hasAttribute("data-short"), lefts, nameRight: Math.round(nr.right), fcLeft: Math.round(fc.left), fcTop: Math.round(fc.top), nameBottom: Math.round(nr.bottom), histLeft: Math.round(hist.left), sbLeftRight: Math.round(sl.right), roleLeft: Math.round(role.left) };
  });
  console.log(res);
  await page.screenshot({ path: path.join(__dirname, "left.png") });
  await browser.close();
  const bad = [];
  if (res.lefts.length !== 2 || res.lefts[0] !== 0 || !(res.lefts[1] > 0 && res.lefts[1] <= 75)) bad.push("match room pill not hidden / scoreboard pill not compact");
  if (res.under !== "ABANDONED" || !res.under0) bad.push("no ABANDONED line under the row");
  if (res.short) bad.push("Verified / PC checked should keep their words");
  if (res.fcTop < res.nameBottom && res.nameRight > res.fcLeft) bad.push("name line runs over FACEIT");
  if (res.nameRight > res.histLeft) bad.push("name line runs into the stat tiles");
  if (res.sbLeftRight > res.roleLeft) bad.push("scoreboard pill over the role pill");
  if (bad.length) { console.error("FAIL", bad); process.exit(1); }
  console.log("OK");
})();
