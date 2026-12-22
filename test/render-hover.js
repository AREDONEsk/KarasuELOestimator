// Hover cards on player names (v5.3.6): a mock page with match-room style player links and a friend row,
// the API mocked. Hovers a name, waits for the card and saves test/hover.png (and hover-friend.png).
// Usage: KIND=strong|ultra|new|clean [ROLE=entry|rifler|none] [XP=0..1000] node test/render-hover.js
//        ROOM=1 node test/render-hover.js   (v5.4.1: Karasu's match room, where names are buttons; saves test/hover-room.png)
const { chromium } = require("playwright");
const path = require("path");
const kind = process.env.KIND || "strong";
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const gauss = () => { let s = 0; for (let i = 0; i < 6; i++) s += rnd(); return (s - 3) / 0.707; };
const base = { strong: 1.42, ultra: 1.7, new: 1.1, clean: 1.12 }[kind];
const rows = [];
for (let i = 0; i < (kind === "new" ? 6 : 34); i++) {
  const z = gauss() * 0.7, r = Math.max(0.3, base + 0.3 * z);
  rows.push({ hltv_rating: r.toFixed(2), adr: (80 + 20 * z).toFixed(1), kpr: Math.max(0.1, 0.72 + 0.2 * z).toFixed(3), dpr: (0.66 - 0.06 * z).toFixed(3), rounds_played: 22, match_id: `c${i}` });
}
const day = 86400000, ago = (d) => new Date(Date.now() - d * day).toISOString();
const SANC = kind === "clean" ? [{ type: "queue_restriction", reason: "Toxicity", created_at: ago(1), remove_sanction_date: new Date(Date.now() + 5 * 3600000).toISOString() },
  { type: "queue_restriction", reason: "Left a match before it ended", created_at: ago(4), remove_sanction_date: ago(4) }]
  : [{ type: "queue_restriction", reason: "Did not accept a match", created_at: ago(13), remove_sanction_date: ago(13) }];
const MAPS = [["de_ancient", 13, 6, 1.5], ["de_inferno", 4, 3, 1.21], ["de_nuke", 3, 5, 1.05], ["de_mirage", 4, 3, 1.3]];
const W = [], L = [], H = [];
let k = 0;
for (const [name, w, l, r] of MAPS) for (let i = 0; i < w + l; i++, k++) {
  const id = `mm${k}`, at = ago(k * 0.3);
  (i < w ? W : L).push({ match_id: id, started_at: at, map: { name, label: null } });
  H.push({ match_id: id, hltv_rating: r.toFixed(2), adr: "80" });
}
const elo = kind === "ultra" ? 2650 : 1612;
const P = (id, n, e) => `<div class="row"><a href="/players/${id}" class="av"></a><a href="/players/${id}" class="nm">${n}</a><span class="e">${e} Elo</span></div>`;
const html = `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0;padding:16px;background:#000;font:13px Inter,sans-serif;color:#a1a1aa;width:560px}
.box{background:#0a0a0b;border:1px solid #1d1d21;border-radius:12px;padding:10px 12px}.row{display:flex;align-items:center;gap:10px;padding:8px 6px}
.av{width:26px;height:26px;border-radius:50%;background:#222}.nm{color:#fff;font-weight:600;text-decoration:none}.e{margin-left:auto}
li{list-style:none}</style></head><body><div class="box">
${P("76561198000000001", "Koubek", "1,402")}${P("76561198000000042", "ervin", elo.toLocaleString("en"))}${P("76561198000000003", "shaq_", "1,268")}${P("76561198000000004", "Mr. Pepa", "1,655")}${P("76561198000000005", "d1ggy", "1,130")}
</div><div style="height:420px"></div>
<ul style="padding:0"><li class="invite-friend"><div class="invite-friend-identity"><div class="invite-friend-name"><span>stanly</span></div>
<div class="invite-friend-meta"><span>1 258 <span>ELO</span></span></div></div></li></ul></body></html>`;
const NAMES = ["rdo1337", "AREDONE", "Hrdina", "Killua", "Vlasticekk", "hidan", "Sannis", "Livisa", "enjoyer", "xBUGx"];
const ROOM = !!process.env.ROOM;
const roomHtml = ROOM ? require("fs").readFileSync(path.join(__dirname, "match-finished.html"), "utf8") : "";
// Impact (v5.4.2) fixture: IMPS=0..1 strength (default 0.95 for strong, 0.5 otherwise).
const IMPS = Number(process.env.IMPS ?? (kind === "strong" ? 0.95 : 0.5));
const IMPF = { r: [], c: [], t: [] };
for (let i = 0; i < 30; i++) {
  const mm = `im${i}`, kills = Math.round(12 + IMPS * 10 + (i % 4));
  IMPF.r.push({ match_map_id: mm, lineup_id: "L1", kills, deaths: 15, rounds: 22, open_kills: Math.round(2 + IMPS * 4 + (i % 3)), open_deaths: Math.round(4 - IMPS * 2 + (i % 2)),
    trade_kill_successes: Math.round(1 + IMPS * 3 + (i % 2)), traded_death_successes: Math.round(2 + IMPS * 2), match: { winning_lineup_id: i % 3 !== 2 ? "L1" : "L2" } });
  for (const k of [kills, 14, 16, 18, 13].map((k, j) => (j ? k + ((i + j) % 5) : k))) IMPF.t.push({ match_map_id: mm, lineup_id: "L1", kills: k });
  if (i % 2 === 0) IMPF.c.push({ match_map_id: mm, against_count: 2 + (i % 3), outcome: i % (IMPS > 0.8 ? 4 : 10) === 0 ? "won" : "lost" });
}
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 600, height: 900 }, deviceScaleFactor: 2 });
  require("./gq-split").install(page);
  await page.addInitScript((xpOn) => {
    const area = (data) => ({ get: (d, cb) => cb(typeof d === "string" ? {} : { ...d, ...Object.fromEntries(Object.keys(d || {}).filter((k) => k in data).map((k) => [k, data[k]])) }), set: () => {}, remove: () => {} });
    window.chrome = { runtime: { id: "demo" }, storage: { sync: area({ mySteam: "1", featXp: xpOn }), local: area({}), onChanged: { addListener() {} } } };
  }, process.env.XPVIS !== "off"); // XPVIS=off: the "XP rank visuals" switch off
  let posts = 0;
  page.on("request", (q) => { if (q.url().startsWith("https://api.karasu.live")) posts++; });
  await page.route("https://karasu.live/**", (r) => r.fulfill({ contentType: "text/html", body: ROOM ? roomHtml : html }));
  await page.route("https://api.karasu.live/**", (r) => {
    // v6.8.6 XP level frame: XP=0..1000 (default 120)
    if (r.request().url().includes("/identity/progress/players/")) return r.fulfill({ contentType: "application/json", body: JSON.stringify({ level: Number(process.env.XP ?? 120), equippedTitle: null, medals: [] }) });
    const body = r.request().postData() || "";
    // v5.9.7 role fixture: ROLE=entry (Entry + Support, default) | rifler | none (too few rounds)
    const RK = process.env.ROLE || "entry";
    const RR = RK === "none" ? [{ role: "Rifler", rounds: 20 }] : Array.from({ length: 30 }, (_, i) => ({ role: RK === "rifler" ? "Rifler" : ["Entry", "Entry", "Support", "Rifler"][i % 4], rounds: 22 }));
    const data = body.includes("{ role rounds }") ? { v_player_match_map_roles: RR }
      : /kpr dpr (kast_pct )?rounds_played/.test(body) ? { v_player_match_map_hltv: rows, v_player_elo: rows.map((x) => ({ match_id: x.match_id, expected_score: 0.5 })) }
      : body.includes("player_sanctions") ? { player_sanctions: SANC }
      : body.includes("v_player_map_wins") ? { w: W, l: L, h: H }
      : body.includes("v_match_clutches") ? { v_match_clutches: IMPF.c, v_player_match_map_roles: IMPF.t }
      : body.includes("open_kills") ? { v_player_match_map_roles: kind === "new" ? [] : IMPF.r, v_player_elo: [{ updated_elo: elo }] }
      : body.includes("updated_elo") ? { v_player_elo: kind === "new" ? [] : [{ updated_elo: elo }] }
      : body.includes("hltv_rating") ? { v_player_match_map_hltv: rows.slice(0, 30), v_player_elo: [] }
      : body.includes("lineup_1") ? { matches_by_pk: { lineup_1: { lineup_players: NAMES.slice(0, 5).map((n, i) => ({ party_id: null, player: { name: n, country: "SK", steam_id: `7656119800000010${i}` } })) },
        lineup_2: { lineup_players: NAMES.slice(5, 10).map((n, i) => ({ party_id: null, player: { name: n, country: "SK", steam_id: `7656119800000020${i}` } })) } } }
      : body.includes("name: { _eq") ? { players: [{ steam_id: "76561198000000077" }] }
      : body.includes("{ name }") ? { players: [{ name: "ervin" }] } : {};
    r.fulfill({ contentType: "application/json", body: JSON.stringify({ data }) });
  });
  page.on("pageerror", (x) => console.error("page error:", x.message));
  await page.goto(ROOM ? "https://karasu.live/matches/0b6d0f1e-1234-4abc-9def-0123456789ab" : "https://karasu.live/match/x");
  await page.addScriptTag({ path: path.join(__dirname, "..", "model.js") });
  await page.addScriptTag({ path: path.join(__dirname, "..", "content.js") });
  await page.waitForTimeout(600);
  if (ROOM) {
    await page.waitForTimeout(1500);
    await page.hover(".match-overview__player-name >> text=Hrdina");
    const ok = await page.waitForFunction(() => document.querySelector("[data-kee-hc]")?.shadowRoot.querySelector(".tiles"), null, { timeout: 8000 }).then(() => true, () => false);
    console.log(ok ? "match room card: " + await page.evaluate(() => document.querySelector("[data-kee-hc]").shadowRoot.querySelector(".c").innerText.replace(/\s+/g, " ").slice(0, 120)) : "FAIL: no card in the match room");
    if (ok) {
      const r = await page.evaluate(() => { const a = document.querySelector("[data-kee-hc]").shadowRoot.querySelector(".c").getBoundingClientRect(); return [a.x, a.y, a.width, a.height]; });
      await page.screenshot({ path: path.join(__dirname, "hover-room.png"), clip: { x: Math.max(0, r[0] - 40), y: Math.max(0, r[1] - 80), width: r[2] + 80, height: r[3] + 100 } });
    }
    await browser.close();
    return;
  }
  // A quick pass over a name loads nothing.
  const before = posts;
  await page.hover("text=Koubek"); await page.waitForTimeout(120); await page.mouse.move(590, 700); await page.waitForTimeout(500);
  console.log("quick pass: requests", posts - before, "card", await page.locator("[data-kee-hc]").count());
  await page.hover("a.nm >> text=ervin");
  await page.waitForFunction(() => document.querySelector("[data-kee-hc]")?.shadowRoot.querySelector(".tiles"), null, { timeout: 8000 });
  await page.waitForTimeout(300);
  console.log("requests for one card:", posts - before);
  console.log(await page.evaluate(() => document.querySelector("[data-kee-hc]").shadowRoot.querySelector(".c").innerText.replace(/\s+/g, " ")));
  if (process.env.CARD) { // v6.8.6: just the card, for frame previews
    const r = await page.evaluate(() => { const a = document.querySelector("[data-kee-hc]").shadowRoot.querySelector(".c").getBoundingClientRect(); return [a.x, a.y, a.width, a.height]; });
    await page.screenshot({ path: path.join(__dirname, "hover-card.png"), clip: { x: r[0] - 24, y: r[1] - 24, width: r[2] + 48, height: r[3] + 48 } });
  }
  await page.screenshot({ path: path.join(__dirname, "hover.png"), clip: { x: 0, y: 0, width: 600, height: 470 } });
  // Moving into the card keeps it open; leaving closes it.
  const box = await page.evaluate(() => { const r = document.querySelector("[data-kee-hc]").shadowRoot.querySelector(".c").getBoundingClientRect(); return [r.x + 40, r.y + 40]; });
  await page.mouse.move(box[0], box[1], { steps: 5 }); await page.waitForTimeout(400);
  console.log("inside card, open:", await page.locator("[data-kee-hc]").count());
  await page.mouse.move(590, 740); await page.waitForTimeout(400);
  console.log("after leaving, open:", await page.locator("[data-kee-hc]").count());
  await page.hover(".invite-friend-name span");
  await page.waitForFunction(() => document.querySelector("[data-kee-hc]")?.shadowRoot.querySelector(".tiles"), null, { timeout: 8000 }).catch(() => console.error("no friend card"));
  await page.waitForTimeout(300);
  console.log("friend:", await page.evaluate(() => document.querySelector("[data-kee-hc]")?.shadowRoot.querySelector(".c").innerText.replace(/\s+/g, " ").slice(0, 80)));
  await page.screenshot({ path: path.join(__dirname, "hover-friend.png") });
  await browser.close();
})();
