// Store shots for the session tracker's details panel, the match share card, Auto-Join and the STEAM tab of the Friends panel (v7.9.5 store set).
// Saves store/v2/shots/session-detail.png, share-card.png, auto-join.png, steam-friends.png. Made-up players only.
// Usage: node store/v2/capture-extras.js
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
const ROOT = path.join(__dirname, "..", "..");
const OUT = path.join(__dirname, "shots");
fs.mkdirSync(OUT, { recursive: true });
const ME = "76561198000000001";
// Tonight, oldest first: Elo change, HLTV.
const NIGHT = [[24, 1.31], [-17, 0.92], [28, 1.46], [21, 1.18], [-14, 1.04], [31, 1.62]];

async function page(browser, viewport, init, html) {
  const p = await browser.newPage({ viewport, deviceScaleFactor: 3 });
  await p.clock.setFixedTime(new Date("2026-12-03T21:40:00Z"));
  await p.addInitScript(init.fn, init.arg);
  p.on("pageerror", (e) => console.error("page error:", e.message));
  await p.route("https://karasu.live/**", (r) => r.fulfill({ contentType: "text/html", body: html }));
  await p.route("https://api.karasu.live/**", (r) => r.fulfill({ contentType: "application/json", body: '{"data":{}}' }));
  return p;
}

(async () => {
  const browser = await chromium.launch();

  // Session tracker, detailed view, floating on a Karasu page.
  const s = await page(browser, { width: 1240, height: 900 }, { arg: { ME, NIGHT }, fn: ({ ME, NIGHT }) => {
    const now = Date.now();
    const MAPS = ["Mirage", "Ancient", "Dust2", "Mirage", "Nuke", "Anubis"];
    const gs = NIGHT.map(([d, h], i) => ({ id: "g" + i, t: now - (NIGHT.length - i) * 38 * 60e3, win: d > 0, d, h, n: 24,
      k: Math.round(h * 17), x: Math.round(17 / h), a: Math.round(h * 72), m: MAPS[i] }));
    const old = Array.from({ length: 20 }, (_, i) => ({ id: "o" + i, t: now - NIGHT.length * 38 * 60e3 - 6 * 3600e3 - i * 40 * 60e3, win: i % 2 === 0, d: i % 2 ? -18 : 20, h: 1.08, n: 24, pre: 3273, post: 3273 }));
    let elo = 3346 - NIGHT.reduce((a, g) => a + g[0], 0);
    for (const g of gs) { g.pre = elo; g.post = elo + g.d; elo = g.post; }
    gs.reverse(); gs.push(...old);
    const area = (data) => ({ get: (d, cb) => cb({ ...d, ...Object.fromEntries(Object.keys(d).filter((k) => k in data).map((k) => [k, data[k]])) }), set: () => {}, remove: () => {} });
    window.chrome = { runtime: { id: "demo" }, storage: { sync: area({ mySteam: ME, myElo: 3346 }),
      local: area({ sessionCache: { steam: ME, t: now - 60e3, games: gs }, sessionWidgetMin: false, sessionWidgetDetail: true, sessionBarPin: true }), onChanged: { addListener() {} } } };
  } }, `<!doctype html><html><head><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Oxanium:wght@400;500;600;700;800&display=swap"></head><body style="margin:0;background:#07080b">
    <div data-side="left"><div style="position:fixed;left:0;top:0;bottom:0;width:230px;box-sizing:border-box;background:#07080b;display:flex;flex-direction:column"><div style="flex:1"></div>
    <div data-sidebar="footer" style="display:flex;flex-direction:column;gap:8px;padding:8px"><div style="height:1px"></div></div></div></div></body></html>`);
  await s.goto("https://karasu.live/play-demo");
  for (const f of ["model.js", "session.js", "content.js"]) await s.addScriptTag({ path: path.join(ROOT, f) });
  await s.locator("[data-kee-session]").waitFor();
  await s.waitForTimeout(1500);
  // v5.9.2+: a card in Karasu's left sidebar; pointing at DETAILS opens the panel to its right.
  { const [x, y] = await s.evaluate(() => { const r = document.querySelector("[data-kee-session]").shadowRoot.querySelector(".det").getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
    await s.mouse.move(x, y); await s.waitForTimeout(900); }
  await s.evaluate(() => document.getAnimations().forEach((a) => { try { a.finish(); } catch { a.pause(); } }));
  {
    const r = await s.evaluate(() => { const h = document.querySelector("[data-kee-session]"); const els = [h.shadowRoot.querySelector(".dw")]; // the panel alone
      let t = Infinity, l = Infinity, rr = 0, b = 0; for (const e of els) { const x = e.getBoundingClientRect(); if (!x.width || !x.height) continue; t = Math.min(t, x.top); l = Math.min(l, x.left); rr = Math.max(rr, x.right); b = Math.max(b, x.bottom); }
      return { x: l, y: t, w: rr - l, h: b - t }; });
    console.log("session box", r);
    await s.screenshot({ path: path.join(OUT, "session-detail.png"), clip: { x: Math.max(0, r.x), y: Math.max(0, r.y), width: Math.min(1240, r.w), height: Math.min(900, r.h) } });
  }
  await s.close();

  // Share card (v7.4.2): the picture itself, as it lands on the clipboard.
  const ID = "5a7e0d1c-0000-4000-8000-000000000001", SID = (i) => (i === 1 ? ME : "7656119800000009" + i);
  const T = [["Halcyon", 21, 12, 4, 98.4, 1.58], ["Nightjar", 24, 11, 5, 112.6, 1.66], ["PixelFox", 17, 13, 6, 84.1, 1.24], ["Ember", 14, 14, 5, 71.8, 1.06], ["Quill", 10, 15, 7, 58.9, 0.88]];
  const N = 20, won = { match_result: "win", performance_multiplier: "1.2" };
  const c = await page(browser, { width: 1180, height: 900 }, { arg: ME, fn: (ME) => {
    window.chrome = { runtime: { id: "demo" }, storage: { sync: { get: (d, cb) => cb({ ...d, mySteam: ME }) }, local: { get: (d, cb) => cb({ ...d }), set() {} }, onChanged: { addListener() {} } } };
  } }, `<!doctype html><html><head><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Oxanium:wght@400;500;600;700;800&display=swap"></head><body style="font-family:Oxanium">.</body></html>`);
  await c.route("https://api.karasu.live/**", (r) => {
    const q = JSON.parse(r.request().postData()).query;
    const data = /limit: 2\)/.test(q) ? { v_player_elo: [won, won] } : {
      h: T.map((p, i) => ({ steam_id: SID(i), hltv_rating: String(p[5]), adr: String(p[4]), kpr: (p[1] / N).toFixed(3), dpr: (p[2] / N).toFixed(3), apr: (p[3] / N).toFixed(3), rounds_played: N })),
      m: { status: "Finished", winning_lineup_id: "b", lineup_1_id: "a", lineup_2_id: "b", match_maps: [{ lineup_1_score: 7, lineup_2_score: 13, map: { name: "de_ancient", label: null } }], lineup_1: { lineup_players: [] },
        lineup_2: { lineup_players: T.map((p, i) => ({ steam_id: SID(i), player: { name: p[0], avatar_url: null, custom_avatar_url: null } })) } },
      e: [{ type: "Competitive", match_result: "win", elo_change: 31, current_elo: 3315, updated_elo: 3346, performance_multiplier: "1.36", match_created_at: "2026-12-03T20:00:00+00:00" }] };
    r.fulfill({ headers: { "access-control-allow-origin": "*" }, contentType: "application/json", body: JSON.stringify({ data }) });
  });
  await c.goto(`https://karasu.live/matches/${ID}`);
  for (const f of ["model.js", "share.js"]) await c.addScriptTag({ path: path.join(ROOT, f) });
  await c.evaluate((id) => { document.body.addEventListener("click", () => KeeShare.open({ id }), { once: true }); }, ID);
  await c.mouse.click(12, 14);
  const img = c.locator("[data-kee-share=window] img");
  await img.waitFor({ timeout: 6000 }).catch(async (e) => { console.error(await c.evaluate(() => document.querySelector("[data-kee-share=window]")?.shadowRoot?.textContent.slice(-300))); throw e; });
  const bytes = await img.evaluate(async (i) => [...new Uint8Array(await (await fetch(i.src)).arrayBuffer())]);
  fs.writeFileSync(path.join(OUT, "share-card.png"), Buffer.from(bytes));
  await c.close();

  // Auto-Join (v6.6.7+): the card above Join Server, counting down. Karasu's own "Connect within" timer reads 4:52.
  const j = await page(browser, { width: 720, height: 420 }, { arg: null, fn: () => {
    window.chrome = { runtime: { id: "demo" }, storage: { sync: { get: (d, cb) => setTimeout(() => cb({ ...d, autoJoinOn: true, autoJoinAt: 30, autoJoinPrimed: true }), 0), set() {} }, onChanged: { addListener() {} } } };
  } }, `<!doctype html><html><head><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Oxanium:wght@400;500;600;700;800&display=swap"><style>
    :root { --background: 240 10% 4%; --foreground: 0 0% 98%; --border: 240 4% 18%; --muted-foreground: 240 5% 65%; --accent: 240 4% 16%; }
    body { margin: 0; background: hsl(var(--background)); color: hsl(var(--foreground)); font-family: Oxanium; padding: 24px; width: 620px; } a { flex: 1; } button { width: 100%; height: 48px; }</style></head><body>
    <span role="timer" style="opacity:.01">4:52</span><div class="row" style="display:flex"><a href="#" id="join" onclick="return false"><button class="connect-action"><div class="dot"><span class="bg-red-500"></span></div><span>Join Server</span></button></a></div></body></html>`);
  await j.goto(`https://karasu.live/matches/${ID}`);
  await j.evaluate(() => { document.getElementById("join").href = "steam://connect/1.2.3.4:27015/pw"; });
  await j.addScriptTag({ path: path.join(ROOT, "autojoin.js") });
  await j.waitForTimeout(1500);
  await j.locator("kee-autojoin").screenshot({ path: path.join(OUT, "auto-join.png") });
  await j.close();
  // STEAM tab (v7.5.6+, opt-in): Steam friends who play on Karasu, with level and Elo. Steam and Karasu's store are faked.
  const SF = [["Lumen", 4190, 1], ["Juniper", 4366, 1], ["Halcyon", 3790, 1], ["Ospreys", 4255, 0], ["Tamarack", 2640, 0], ["Fennec", 3122, 0]].map(([name, elo, on], i) => ({ id: "7656119800000070" + i, name, elo, on }));
  const f = await page(browser, { width: 342, height: 700 }, { arg: { SF, ME }, fn: ({ SF, ME }) => {
    const area = (data) => ({ get: (q, cb) => { const v = typeof q === "string" ? (q in data ? { [q]: data[q] } : {}) : { ...q, ...data }; if (cb) cb(v); return Promise.resolve(v); }, set: async (o) => { Object.assign(data, o); } });
    window.chrome = { runtime: { id: "demo", sendMessage: async () => ({ state: "ok", ids: SF.map((p) => p.id) }) }, storage: { sync: area({ featSteamFriends: true }), local: area({}), onChanged: { addListener() {} } } };
    addEventListener("DOMContentLoaded", () => { const n = document.createElement("div"); n.id = "__nuxt"; document.body.append(n);
      const mm = { friends: [], friendsLoaded: true, onlinePlayerSteamIds: SF.filter((p) => p.on).map((p) => p.id), joinedMatchmakingQueues: {}, inviteToLobby() {} };
      n.__vue_app__ = { config: { globalProperties: { $pinia: { _s: new Map([["matchmaking", mm]]), state: { value: { auth: { me: { steam_id: ME } }, matchmaking: mm } } } } } }; });
  } }, fs.readFileSync(path.join(ROOT, "test", "friends-panel.html"), "utf8").replace(/\["Radex"\]/, "[]").replace(/\["stanly"[^\]]*\]/, "[]").replace("3/21", "2/14"));
  await f.route("https://api.karasu.live/**", (r) => { const ids = JSON.parse(r.request().postData()).variables.s;
    r.fulfill({ contentType: "application/json", body: JSON.stringify({ data: { players: SF.filter((p) => ids.includes(p.id)).map((p) => ({ steam_id: p.id, name: p.name, avatar_url: null, elo: { competitive: p.elo } })) } }) }); });
  await f.goto("https://karasu.live/play");
  for (const x of ["page-bridge.js", "model.js", "steam.js"]) await f.addScriptTag({ path: path.join(ROOT, x) });
  await f.locator("[data-kee-steam-tab]").click({ timeout: 8000 });
  await f.waitForFunction(() => /3\/6/.test(document.querySelector("[data-kee-steam-tab]").innerText), null, { timeout: 40000 }).catch(() => console.error("nobody online"));
  await f.waitForTimeout(300);
  await f.screenshot({ path: path.join(OUT, "steam-friends.png"), clip: { x: 0, y: 0, width: 342, height: 440 } });
  await f.close();
  await browser.close();
})();
