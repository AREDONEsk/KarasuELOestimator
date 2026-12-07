// Store shots for the session tracker's detailed view and the friend lists (v4.2.9 store set).
// Saves store/v2/shots/session-detail.png and shots/friends.png. Made-up players only.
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
  } }, `<!doctype html><html><head><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Oxanium:wght@400;500;600;700;800&display=swap"></head><body style="margin:0;background:#07080b"></body></html>`);
  await s.goto("https://karasu.live/play-demo");
  for (const f of ["model.js", "session.js", "content.js"]) await s.addScriptTag({ path: path.join(ROOT, f) });
  await s.locator("[data-kee-session]").waitFor();
  await s.waitForTimeout(1500);
  await s.evaluate(() => document.getAnimations().forEach((a) => a.finish?.()));
  // v4.7.0+: a bar along the page bottom; pinned (sessionBarPin) it stays open upward. Shoot the bar with its panel.
  {
    const r = await s.evaluate(() => { const h = document.querySelector("[data-kee-session]"); const els = [h, ...(h.shadowRoot ? h.shadowRoot.querySelectorAll("*") : [])];
      let t = Infinity, l = Infinity, rr = 0, b = 0; for (const e of els) { const x = e.getBoundingClientRect(); if (!x.width || !x.height) continue; t = Math.min(t, x.top); l = Math.min(l, x.left); rr = Math.max(rr, x.right); b = Math.max(b, x.bottom); }
      return { x: l, y: t, w: rr - l, h: b - t }; });
    console.log("session box", r);
    await s.screenshot({ path: path.join(OUT, "session-detail.png"), clip: { x: Math.max(0, r.x), y: Math.max(0, r.y), width: Math.min(1240, r.w), height: Math.min(900, r.h) } });
  }
  await s.close();

  // Friend lists: Karasu's Social panel with level hexes (Level 10 and Ultimate glow).
  const FR = [["PixelFox", 3622, "Online"], ["Wren", 4691, "In match"], ["Saffron", 3780, "Online"], ["Juniper", 3712, "Online"], ["Brindle", 3420, "Offline"],
    ["Ospreys", 2855, "Offline"], ["Moth", 2850, "Offline"], ["Tern", 2960, "Offline"]];
  const html = fs.readFileSync(path.join(ROOT, "test", "friends.html"), "utf8")
    .replace(/const F = \[.*?\];/s, `const F = ${JSON.stringify(FR)};`)
    .replace("<h3>● Offline</h3>", "<h3>● Friends · 8</h3>")
    .replace(/<span class="truncate">Offline<\/span>/, '<span class="truncate">${n2}</span>')
    .replace("soc.innerHTML = F.map(([n, e]) =>", "soc.innerHTML = F.map(([n, e, n2]) =>")
    .replace(/title="Offline"><i><\/i>/, 'title="${n2}"><i style="background:${n2 === "Offline" ? "#666" : n2 === "In match" ? "#f59e0b" : "#22c55e"}"></i>')
    .replace('<link', '<link')
    .replace("<title>", '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Oxanium:wght@400;500;600;700;800&family=Quantico:wght@700&display=swap"><title>');
  const f = await page(browser, { width: 1000, height: 720 }, { arg: null, fn: () => {
    const area = (data) => ({ get: (d, cb) => cb({ ...d, ...data }), set: () => {} });
    window.chrome = { runtime: { id: "demo" }, storage: { sync: area({}), local: area({}), onChanged: { addListener() {} } } };
  } }, html);
  await f.goto("https://karasu.live/play");
  for (const x of ["model.js", "session.js", "content.js"]) await f.addScriptTag({ path: path.join(ROOT, x) });
  await f.locator("[data-kee-friend=lv]").first().waitFor();
  await f.waitForTimeout(1500);
  await f.evaluate(() => document.getAnimations().forEach((a) => { a.pause(); a.currentTime = 1200; }));
  await f.locator(".hub").screenshot({ path: path.join(OUT, "friends.png") });
  await f.close();
  await browser.close();
})();
