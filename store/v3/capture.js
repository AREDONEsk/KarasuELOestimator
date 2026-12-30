// Draws the real extension on stand-in Karasu pages with made-up players (demo.js, fixtures.js) and saves the crops the store
// pages use to store/v3/shots/. Every number comes from a mocked copy of Karasu's public API (test/kit.js), as in the tests.
// Usage: PLUS_SVG=path/to/karasu-plus.svg node store/v3/capture.js   (ONLY=live,rows,queue,scroll,profile,friends,session,share,join,popup,overlay)
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path");
const kit = require("../../test/kit"), D = require("./demo"), F = require("./fixtures");
const ROOT = kit.root, OUT = path.join(__dirname, "shots"), ME = F.steamOf(D.viewer), MIN = 60e3;
fs.mkdirSync(OUT, { recursive: true });
const out = (n) => path.join(OUT, n + ".png");
const QUILLON = { name: "Quillon", elo: 3560, r: 1.66, kd: 1.58, kills: 21.4, wr: 67 }, QID = "76561198099999999";
const all = [...D.teams.flatMap((t) => t.players), ...D.queue.filter((p) => p.name), ...D.board.map(([name, elo, r, , wl]) => ({ name, elo, r, kd: r, kills: 17, wr: 55, wl }))];
const byId = new Map([...all.map((p) => [F.steamOf(p.name), p]), [QID, QUILLON]]);
const ROLE = { Nightjar: "sniper", PixelFox: "entry", Quill: "support", Ember: "rifler", Halcyon: "sniper", Kestrel: "sniper", Vortex: "support", Glacier: "entry", Mantis: "rifler", Driftwood: "support",
  Brindle: "entry", Tern: "support", Saffron: "entry", Moth: "rifler", Quillon: "sniper" };
// Karasu's streak multiplier for the next win, and the streak behind it.
const STREAK = { Nightjar: ["win", 3, 1.2], Saffron: ["win", 5, 1.2], Tern: ["loss", 4, 0.7], Quillon: ["win", 4, 1.2], Halcyon: ["win", 4, 1.15], Mantis: ["loss", 3, 0.85] };
// How each team does on each map (team 0 = yours): win share and rating shift.
const BIAS = { de_ancient: [0.62, 0.12, 0.45, -0.02], de_anubis: [0.38, -0.12, 0.6, 0.08], de_mirage: [0.55, 0.04, 0.5, 0], de_dust2: [0.5, 0.06, 0.42, -0.06], de_inferno: [0.5, 0, 0.5, 0], de_nuke: [0.5, 0, 0.5, 0], de_train: [0.5, 0, 0.5, 0] };
const rec = (map, wins, losses, rating) => ({ map, played: wins + losses, wins, win_rate: Math.round((100 * wins) / (wins + losses)), rating, kd: +(rating * 0.96).toFixed(2), adr: +(38 + rating * 38).toFixed(1) });
const QMAPS = [rec("de_ancient", 18, 5, 1.92), rec("de_mirage", 14, 7, 1.71), rec("de_anubis", 11, 7, 1.63), rec("de_dust2", 9, 6, 1.58), rec("de_inferno", 6, 5, 1.52), rec("de_nuke", 3, 3, 1.49), rec("de_train", 2, 4, 1.31)];
function maps(name) {
  if (name === "Quillon") return QMAPS;
  const t = D.teams.findIndex((x) => x.players.some((p) => p.name === name)), i = t < 0 ? 0 : D.teams[t].players.findIndex((p) => p.name === name), p = all.find((x) => x.name === name);
  return D.veto.pool.map((m, k) => { const [w, d] = BIAS[m].slice(t === 1 ? 2 : 0), n = 12 + ((i + k) % 4), wins = Math.round(n * w + ((i * 2) % 5) / 5 - 0.4); return rec(m, wins, n - wins, +(p.r + d).toFixed(2)); });
}
// Tonight, newest first: Elo change, kills, deaths, map, performance.
const NIGHT = [[31, 24, 11, "de_ancient", 1.36], [28, 22, 14, "de_mirage", 1.22], [21, 19, 13, "de_nuke", 1.12], [-14, 15, 16, "de_dust2", 0.94], [24, 21, 15, "de_anubis", 1.2], [-17, 12, 18, "de_inferno", 0.8]];
const gid = (i) => (i ? `0a11ce0${i}-0000-4000-8000-000000000001` : D.matchId);
function player(id) {
  const p = byId.get(id) || { name: "Player", elo: 3000, r: 1.1, kd: 1.05, kills: 16, wr: 50 }, s = STREAK[p.name] || ["win", 1, 1], mine = id === ME;
  const games = NIGHT.slice(0, 5).map(([d, k, x, map, pm], i) => ({ match_id: gid(i), result: d > 0 ? "win" : "loss", elo_change: d, map, kills: k, deaths: x, played_at: kit.iso(Date.now() - (i * 38 + 45) * MIN), ...(mine ? { performance_multiplier: pm } : {}) }));
  const lv = globalThis.KarasuEloModel.level(p.elo);
  return { player: { steam_id: id, name: p.name, country: "SK", avatar_url: "", banner_url: null, karasu_plus: false, profile_url: `https://karasu.live/players/${id}` },
    elo: { current: p.elo, level: p.elo >= 4500 ? null : 9, level_name: "Level", level_color: lv.color, next_level_elo: 3600, to_next_level: 3600 - p.elo, change_24h: mine ? 73 : 21 },
    leaderboard: { position: mine ? 57 : p.name === "Quillon" ? 38 : 140, total: 13277 }, recent_matches: games, role: ROLE[p.name] || null, total_matches: p.name === "Quillon" ? 1284 : 412,
    streak: { result: s[0], matches: s[1] }, streak_multiplier: s[2],
    last_20: { matches: 20, wins: Math.round(p.wr / 5), win_rate: p.wr, rating: p.r, kd: p.kd, kr: +(p.kills / 22).toFixed(2), adr: +(38 + p.r * 40).toFixed(1), avg_kills: p.kills, hs_pct: 46 }, maps: maps(p.name), updated_at: kit.iso(Date.now()) };
}
const mission = (title, progress, target, xp) => ({ id: title, title, progress, target, xp, completed: progress >= target });
const progress = { year: new Date().getFullYear(), level: 137, xp: 137 * 600 + 320, xp_into_level: 320, xp_per_level: 600, max_level: 1000, daily_streak: 4,
  daily_missions: [mission("Win 2 matches", 1, 2, 300), mission("Get 20 headshot kills", 20, 20, 300), mission("Flash 10 enemies", 6, 10, 300)],
  weekly_missions: [mission("Get 100 kills with rifles", 64, 100, 1000), mission("Win 3 matches on Mirage or Nuke", 1, 3, 1000), mission("Win 8 pistol rounds", 8, 8, 1000)] };
// The finished match of the share card: your team won 13:7.
const LINE = { Nightjar: [24, 11, 5, 112.6, 31], Halcyon: [21, 12, 4, 98.4, 14], PixelFox: [17, 13, 6, 84.1, 19], Ember: [14, 14, 5, 71.8, 27], Quill: [10, 15, 7, 58.9, 29] };
function match(live) {
  return { match: { match_id: D.matchId, status: live ? "Live" : "Finished", type: "Competitive", best_of: 1, region: "Europe", started_at: kit.iso(Date.now() - 45 * MIN), ended_at: live ? null : kit.iso(Date.now() - 6 * MIN), match_url: "" },
    maps: live ? [] : [{ map: "de_ancient", score: [13, 7] }],
    teams: D.teams.map((t, ti) => ({ average_elo: 3300, won: live ? null : ti === 0, players: t.players.map((p, i) => {
      const a = player(F.steamOf(p.name)), l = LINE[p.name] || [18 - i, 15 + i, 4, 80 - i * 6, -20];
      return { steam_id: F.steamOf(p.name), name: p.name, avatar_url: "", banner_url: null, role: a.role, captain: i === 0, elo: p.elo, level: 9, total_matches: 400, streak: a.streak, streak_multiplier: a.streak_multiplier, last_20: a.last_20, maps: a.maps,
        match: live ? null : { kills: l[0], deaths: l[1], assists: l[2], adr: l[3], elo_change: l[4], kd: +(l[0] / l[1]).toFixed(2), hs_pct: 45 } };
    }) })), updated_at: kit.iso(Date.now()) };
}
const world = (live = false) => kit.world({ answer: (p) => (p === "/me" ? { ...player(ME), progress } : p.startsWith("/matches/") ? match(live) : p.startsWith("/players/") ? player(p.split("/")[2]) : null) });

// Stand-in map art (abstract, not the real map pictures).
const HUES = { de_ancient: 150, de_anubis: 40, de_inferno: 15, de_mirage: 30, de_nuke: 200, de_dust2: 45, de_train: 220 };
function mapSvg(name) {
  const hue = HUES[name] ?? 260; let seed = [...name].reduce((s, c) => s + c.charCodeAt(0), 0), blocks = "";
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let x = -20; x < 480; x += 30 + rnd() * 50) { const w = 40 + rnd() * 80, t = 60 + rnd() * 120; blocks += `<rect x="${x | 0}" y="${(270 - t) | 0}" width="${w | 0}" height="${t | 0}" fill="hsl(${hue} 25% ${(10 + rnd() * 10) | 0}%)"/>`; }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="270" viewBox="0 0 480 270"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="hsl(${hue} 55% 55%)"/><stop offset="1" stop-color="hsl(${(hue + 30) % 360} 45% 22%)"/></linearGradient></defs><rect width="480" height="270" fill="url(#g)"/><circle cx="${(80 + rnd() * 320) | 0}" cy="70" r="34" fill="hsl(${hue} 80% 80%)" opacity=".5"/>${blocks}</svg>`;
}
// Karasu's own store (friends, party, saved parties), which page-bridge.js reads.
const PARTY = ["Brindle", "Tern", "Nightjar", "Saffron", "Moth"], PALS = ["Brindle", "Tern", "Saffron", "Moth", "PixelFox", "Quill", "Halcyon", "Wren"];
const store = [({ me, pals, party }) => addEventListener("DOMContentLoaded", () => {
  const friends = pals.map((p) => ({ ...p, status: "Accepted", elo: { competitive: p.elo } }));
  const mm = { friends, friendsLoaded: true, onlinePlayerSteamIds: pals.map((p) => p.steam_id), currentLobby: { players: party.map((player) => ({ player, status: "Accepted" })) }, joinedMatchmakingQueues: {}, async inviteToLobby() {} };
  let n = document.getElementById("__nuxt"); if (!n) { n = document.createElement("div"); n.id = "__nuxt"; document.body.append(n); }
  n.__vue_app__ = { config: { globalProperties: { $pinia: { _s: new Map([["matchmaking", mm]]), state: { value: { auth: { me: { steam_id: me, name: "Nightjar" } }, matchmaking: mm } } } } } };
}), { me: ME, pals: PALS.map((name) => ({ steam_id: F.steamOf(name), name, elo: byId.get(F.steamOf(name)).elo })), party: PARTY.map((name) => ({ steam_id: F.steamOf(name), name })) }];
const sync = { mySteam: ME, myElo: 3346, rating: 1.14, ratingAuto: true, ratingLow: 0.86, ratingHigh: 1.74, featMatches: true, featFancyQueue: true, fancyStay: true, fancyAsked: true };

async function open(html, { live, w = 1140, h = 1000, scale = 2, sync: more, local, bridge } = {}) {
  const t = await kit.open({ pages: () => html, w: world(live), sync: { ...sync, ...more }, local: { obsKey: kit.KEY, ...local }, viewport: { width: w, height: h }, scale, init: bridge ? store : undefined });
  await t.page.addInitScript((me) => { let s = 7; Math.random = () => (s = (s * 16807) % 2147483647) / 2147483647; localStorage.setItem("karasu:me", JSON.stringify({ steam_id: me, name: "Nightjar", country: "SK" })); }, ME);
  if (bridge) await t.page.addInitScript({ path: path.join(ROOT, "page-bridge.js") });
  await t.page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.continue());
  await t.page.route("**/maps/screenshots/*", (r) => r.fulfill({ contentType: "image/svg+xml", body: mapSvg(r.request().url().match(/screenshots\/(\w+)/)[1]) }));
  // The session card has its own shot: away with its tab on the others.
  t.noSession = () => t.page.addStyleTag({ content: "[data-kee-session] { display: none !important; }" });
  t.still = () => t.page.evaluate(() => document.getAnimations().forEach((a) => { try { a.finish(); } catch { a.pause(); a.currentTime = 1500; } }));
  t.close = () => { if (t.wrong.length) { console.error("asked outside the public API:", t.wrong); process.exitCode = 1; } return t.browser.close(); };
  return t;
}
const FONT = '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Oxanium:wght@400;500;600;700;800&display=swap">';

const SHOTS = {
  // The match room during the map veto.
  async live() {
    const t = await open(F.match(), { live: true });
    await t.go(`/matches/${D.matchId}`, 7000);
    const a = await t.page.locator(".veto-map-grid").boundingBox(), b = await t.page.locator("[data-kee-box]").first().boundingBox();
    await t.page.screenshot({ path: out("match"), clip: { x: b.x, y: a.y, width: b.width, height: b.y + b.height - a.y } });
    const c = await t.page.evaluate(() => { const r = document.querySelector("[data-kee-box]").shadowRoot.querySelector(".ctr").getBoundingClientRect(); return { x: r.x - 16, y: r.y - 6, width: r.width + 32, height: r.height + 12 }; });
    await t.page.screenshot({ path: out("win-chance"), clip: c });
    await t.close();
  },
  // Karasu's player rows of your team.
  async rows() {
    const t = await open(F.match(), { live: true });
    await t.go(`/matches/${D.matchId}`, 6000);
    await t.still(); await t.noSession();
    await t.page.locator("article.match-overview__team").first().screenshot({ path: out("rows") });
    await t.close();
  },
  async queue() {
    const t = await open(F.queue(), { w: 1180, h: 780, bridge: true });
    await t.go("/play", 9000);
    await t.page.evaluate(() => document.getAnimations().forEach((a) => { a.pause(); a.currentTime = 2000 + (a.effect?.getTiming().delay || 0); }));
    await t.page.waitForTimeout(200);
    await t.noSession();
    await t.page.screenshot({ path: out("queue"), clip: { x: 140, y: 0, width: 1040, height: 572 } });
    await t.close();
  },
  async scroll() {
    const t = await open(F.queue(), { w: 1180, h: 780, bridge: true });
    await t.go("/play", 5000);
    await t.page.evaluate(() => document.querySelector('[data-kee-queue="scroll"]').shadowRoot.querySelector(".hd").click());
    await t.page.waitForTimeout(1200);
    const c = await t.page.evaluate(() => { const r = document.querySelector('[data-kee-queue="scroll"]').shadowRoot.querySelector(".sc").getBoundingClientRect(); return { x: r.x - 8, y: Math.max(0, r.y - 12), width: r.width + 16, height: r.height + 24 }; });
    await t.page.screenshot({ path: out("missions"), clip: c });
    await t.close();
  },
  async profile() {
    const t = await open(profilePage(), { w: 1280, h: 900, scale: 2 });
    await t.go(`/players/${QID}`, 5000);
    await t.still();
    await t.page.locator("main").screenshot({ path: out("profile") });
    await t.close();
  },
  async friends() {
    const t = await open(boardPage(), { w: 640, h: 440, bridge: true });
    await t.go("/leaderboard", 1800);
    await t.page.click('[data-kee-lbt="friends"]');
    await t.page.waitForTimeout(1800); await t.noSession();
    await t.page.locator("body").screenshot({ path: out("friends") });
    await t.close();
  },
  async session() {
    let elo = 3346;
    const now = Date.now(), games = NIGHT.map(([d, k, x, m, pm], i) => { const post = elo; elo -= d; return { id: gid(i), t: now - (i * 38 + 45) * MIN, win: d > 0, tie: false, d, pre: elo, post, pm, k, x, m: m.slice(3).replace(/^./, (c) => c.toUpperCase()) }; });
    const t = await open(`<!doctype html><html><head>${FONT}</head><body style="margin:0;background:#07080b"><div data-side="left"><div style="position:fixed;left:0;top:0;bottom:0;width:230px;box-sizing:border-box;display:flex;flex-direction:column"><div style="flex:1"></div>
      <div data-sidebar="footer" style="display:flex;flex-direction:column;gap:8px;padding:8px"><div style="height:1px"></div></div></div></div></body></html>`, { w: 1240, h: 900, local: { sessionCache: { steam: ME, t: now - MIN, games, mult: 1.2 } } });
    await t.go("/news", 2500);
    const [x, y] = await t.page.evaluate(() => { const r = document.querySelector("[data-kee-session]").shadowRoot.querySelector(".det").getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
    await t.page.mouse.move(x, y); await t.page.waitForTimeout(1000); await t.still();
    const c = await t.page.evaluate(() => { const r = document.querySelector("[data-kee-session]").shadowRoot.querySelector(".dw").getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; });
    await t.page.screenshot({ path: out("session"), clip: c });
    await t.close();
  },
  // The picture itself, as it lands on the clipboard.
  async share() {
    const t = await open(F.match().replace(">Live<", ">Finished<"), { h: 1200, scale: 1 });
    await t.go(`/matches/${D.matchId}`, 3000);
    await t.page.click("[data-kee-share] .b");
    const img = t.page.locator('[data-kee-share="window"] img');
    await img.waitFor({ timeout: 9000 });
    fs.writeFileSync(out("share-card"), Buffer.from(await img.evaluate(async (i) => [...new Uint8Array(await (await fetch(i.src)).arrayBuffer())])));
    await t.close();
  },
  async join() {
    const t = await open(`<!doctype html><html><head>${FONT}<style>:root { --background: 240 10% 4%; --foreground: 0 0% 98%; --border: 240 4% 18%; --muted-foreground: 240 5% 65%; --accent: 240 4% 16%; }
      body { margin: 0; background: hsl(var(--background)); color: hsl(var(--foreground)); font-family: Oxanium; padding: 24px; width: 620px; } a { flex: 1; } button { width: 100%; height: 48px; }</style></head><body><span role="timer" style="opacity:.01">4:52</span>
      <div class="row" style="display:flex"><a href="steam://connect/1.2.3.4:27015/pw" id="join" onclick="return false"><button class="connect-action"><div class="dot"><span class="bg-red-500"></span></div><span>Join Server</span></button></a></div></body></html>`,
    { w: 720, h: 420, sync: { autoJoinOn: true, autoJoinAt: 30, autoJoinPrimed: true } });
    await t.go(`/matches/${D.matchId}`, 1500);
    await t.page.locator("kee-autojoin").screenshot({ path: out("auto-join") });
    await t.close();
  },
  async popup() {
    const browser = await chromium.launch(), page = await browser.newPage({ viewport: { width: 800, height: 1000 }, deviceScaleFactor: 2 });
    page.on("pageerror", (e) => console.error("popup:", e.message));
    await page.addInitScript(({ sync, key }) => {
      const now = Date.now(), area = (data) => ({ get: (d, cb) => { const v = { ...(typeof d === "object" ? d : {}), ...data }; if (cb) cb(v); return Promise.resolve(v); }, set: async () => {}, remove: async () => {}, getBytesInUse: (_, cb) => cb?.(0) });
      window.chrome = { runtime: { id: "demo", getURL: (p) => p, getManifest: () => ({ version: "9.0.0" }), sendMessage: async () => ({}) }, tabs: { create() {}, query: async () => [] }, permissions: { contains: async () => false },
        storage: { sync: area({ ...sync, autoAccept: true, acceptDelay: 2 }), local: area({ obsKey: key, myEloSeen: now - 6e4, ratingSeen: now - 6e4 }), onChanged: { addListener() {} } } };
    }, { sync, key: kit.KEY });
    await page.route("https://api.karasu.live/**", (r) => r.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "authorization" }, body: JSON.stringify({ ...player(ME), progress }) }));
    await page.goto("file://" + path.join(ROOT, "popup.html"));
    await page.addStyleTag({ content: "*, *::before, *::after { animation: none !important; transition: none !important; }" });
    await page.click("#tabBtnSettings");
    await page.waitForTimeout(500);
    await page.locator("body").screenshot({ path: out("popup-settings") });
    await browser.close();
  },
  // The OBS overlay on a plain backdrop.
  async overlay() {
    const browser = await chromium.launch(), page = await browser.newPage({ viewport: { width: 440, height: 134 }, deviceScaleFactor: 2 });
    await page.route("https://api.karasu.live/public/v1/players/**", (r) => r.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(player(ME)) }));
    await page.goto("file://" + path.join(ROOT, "overlay.html") + `?steam=${ME}&key=aaaaaaaaaa.bbbbbbbbbb.cccc-cc_cc`);
    await page.addStyleTag({ content: "html{min-height:100%;background:linear-gradient(120deg,#39424d,#7d7a6c 60%,#262a30)!important}" });
    await page.waitForSelector("#ov:not([hidden])");
    await page.waitForTimeout(500);
    await page.screenshot({ path: out("overlay") });
    await browser.close();
  },
};

// A profile's three cards, as on karasu.live.
function profilePage() {
  const M = globalThis.KarasuEloModel, lv = M.level(QUILLON.elo).color;
  const G = [["Ancient", "13–6", 36], ["Mirage", "13–10", 33], ["Train", "9–13", -18]];
  return `<!doctype html><html><head><meta charset="utf-8">${FONT}<style>
  * { box-sizing: border-box; } body { margin: 0; background: #07080b; font: 12px Oxanium, Inter, sans-serif; color: #8f8c84; }
  main { width: 1280px; padding: 14px; display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 14px; align-items: stretch; }
  .profile-identity-card, section { background: #0b0c10; border: 1px solid #1d1d21; border-radius: 12px; padding: 16px; display: flex; flex-direction: column; min-width: 0; }
  .top { display: flex; gap: 12px; align-items: center; margin-bottom: 14px; } .av { width: 56px; height: 56px; border-radius: 10px; display: grid; place-items: center; font: 800 24px Inter; color: #fff; background: linear-gradient(135deg, #0ea5e9, #111); }
  h1 { margin: 0; font-size: 20px; color: #fff; } .top p { margin: 2px 0 0; } .profile-identity-elo { font-size: 34px; font-weight: 700; color: #fff; }
  .lvl { display: flex; justify-content: space-between; margin-top: 4px; } .bar { height: 5px; border-radius: 3px; background: #1f222b; margin-top: 6px; } .bar i { display: block; height: 100%; width: 90%; border-radius: 3px; background: ${lv}; }
  .profile-panel-title { color: #fff; font-size: 13px; margin: 0 0 12px; } dl { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin: 0; }
  .profile-form-tile dt { font-size: 11px; } .profile-form-tile dd { margin: 0; color: #fff; font-weight: 700; font-size: 17px; } .sub { display: block; color: #8f8c84; font-size: 11px; font-weight: 400; }
  .profile-rating-range { display: grid; grid-template-columns: 1fr 1fr; border-top: 1px solid #1f1f24; margin-top: 14px; padding-top: 14px; } .profile-rating-range b { display: block; color: #fff; font-size: 17px; margin-top: 4px; }
  .profile-form-matches { margin: 0; padding: 0; list-style: none; }
  .profile-form-match { display: grid; grid-template-columns: 8px 1fr auto; gap: 10px; align-items: center; padding: 7px 10px; margin-bottom: 6px; border-radius: 8px; background: #101218; color: #fff; }
  .profile-form-match i { width: 4px; height: 26px; border-radius: 2px; } small { display: block; color: #8f8c84; font-size: 10.5px; } .e { font-weight: 700; }
  </style></head><body><main><div class="profile-identity-card"><div class="profile-identity-content"><div class="top"><div class="av">Q</div><div><h1 class="profile-identity-name" title="Quillon">Quillon</h1><p>Slovakia · Member since 2025</p></div></div>
  <div class="profile-identity-standing"><div class="profile-identity-rating-line"><span class="profile-identity-elo">3,560</span> ELO<div class="lvl"><span>Level 9</span><span>40 to next</span></div><div class="bar"><i></i></div></div></div></div></div>
  <section class="profile-summary-panel" aria-label="Last 30 games"><h2 class="profile-panel-title">Last 30 games</h2><dl class="profile-form-tiles">
  ${[["Wins / Losses", "20/10", "67% win rate"], ["ELO gained", "+352", "Over 30 games"], ["ADR", "96.4", "Damage / round"], ["Rating", "1.66", "Average"]].map(([a, b, c]) => `<div class="profile-form-tile"><dt>${a}</dt><dd>${b} <span class="sub">${c}</span></dd></div>`).join("")}</dl>
  <div class="profile-rating-range"><div>Current ELO<b>3,560</b></div><div>Peak / lowest<b>3,574 / 3,208</b></div></div></section>
  <section class="profile-summary-panel" aria-label="Recent matches"><h2 class="profile-panel-title">Recent matches</h2><ul class="profile-form-matches">
  ${G.map(([m, s, e]) => `<li class="profile-form-match"><i style="background:${e > 0 ? "#4ade80" : "#f87171"}"></i><span>${m}<small>${s} · Competitive</small></span><span class="e" style="color:${e > 0 ? "#4ade80" : "#f87171"}">${e > 0 ? "+" : "−"}${Math.abs(e)}</span></li>`).join("")}</ul></section></main></body></html>`;
}
// The leaderboard's toolbar and an empty table: the Friends board stands in for it.
function boardPage() {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">${FONT}<style>
  * { box-sizing: border-box; } body { margin: 0; padding: 12px; background: #07080b; color: #e7e5e4; font: 13px Oxanium, sans-serif; --border: 240 4% 16%; --muted-foreground: 40 4% 54%; --foreground: 40 20% 95%; --primary: 191 87% 48%; }
  .leaderboard-boards { display: flex; gap: 4px; } .leaderboard-board { height: 34px; padding: 0 16px; font: 700 12px Oxanium; border: 0; color: rgb(143,140,132); background: rgba(244,243,239,.035); }
  .leaderboard-board.is-active { color: rgb(16,190,229); background: rgba(16,190,229,.12); } table { width: 100%; border-collapse: collapse; } td, th { padding: 7px 10px; text-align: left; } th { font-size: 10.5px; color: #8f8c84; letter-spacing: .08em; text-transform: uppercase; }
  tr.leaderboard-row td { border-top: 1px solid #16181f; } .leaderboard-results { border: 1px solid #1d1d21; border-radius: 10px; margin-top: 12px; overflow: hidden; background: #0b0c10; } .grid { display: grid; grid-template-columns: 44px 1fr; align-items: center; color: inherit; text-decoration: none; }
  .bg-primary\\/10 { background: rgba(16,190,229,.1); }</style></head><body><div id="__nuxt">
  <div class="leaderboard-toolbar"><div class="leaderboard-boards"><button type="button" class="leaderboard-board is-active">Global</button><button type="button" class="leaderboard-board">Weekly</button><button type="button" class="leaderboard-board">Country</button></div></div>
  <div class="leaderboard-results"><table class="leaderboard-table"><thead><tr><th>#</th><th>Player</th><th>ELO</th><th>Lvl</th><th>W–L</th><th>W/L%</th><th>Country</th></tr></thead><tbody></tbody></table></div></div></body></html>`;
}

(async () => {
  const only = process.env.ONLY?.split(","), jobs = Object.keys(SHOTS).filter((k) => !only || only.includes(k));
  const run = async () => { for (let k; (k = jobs.shift());) { try { await SHOTS[k](); console.log("shot", k); } catch (e) { console.error("FAIL", k, e.message.slice(0, 400)); process.exitCode = 1; } } };
  await Promise.all([run(), run(), run(), run()]);
  process.exit();
})();
