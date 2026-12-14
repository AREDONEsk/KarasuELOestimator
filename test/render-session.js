// Renders the session bar (v4.7.0: a strip along the bottom, hover opens a wide panel) on a stand-in
// Karasu page with a fixed left sidebar: collapsed, hovered, hovered with a tilt warning, a narrow
// window, pinned, and the × hide button. Saves test/session-*.png. Usage: node test/render-session.js
const { chromium } = require("playwright");
const path = require("path");
const ME = "76561198082306844";
const shot = async (tag, { pin = false, games, extra, width = 1440, height = 800, sidebar = true, live = null, start = 1420 } = {}) => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2 });
  require("./gq-split").install(page);
  await page.addInitScript(({ ME, pin, games, live, start }) => {
    const ls = [];
    const now = Date.now();
    const MAPS = ["Mirage", "Inferno", "Ancient", "Nuke", "Dust2"];
    const gs = games.map(([d, h], i) => ({ id: "g" + i, t: now - (games.length - i) * 40 * 60e3, win: d > 0, d, h, n: 24,
      k: h === null ? null : Math.round(h * 17), x: h === null ? null : Math.round(18 / h), a: h === null ? null : Math.round(h * 70), m: MAPS[(i * 3) % 5], pm: h === null ? null : h * 0.87, ty: "Competitive" }));
    const old = Array.from({ length: 20 }, (_, i) => ({ id: "o" + i, t: now - games.length * 40 * 60e3 - 5 * 3600e3 - i * 40 * 60e3, win: i % 2 === 0, d: i % 2 ? -20 : 20, h: 1.1, n: 24, pre: start, post: start }));
    let elo = start;
    for (const g of gs) { g.pre = elo; g.post = elo + g.d; elo = g.post; }
    gs.reverse(); gs.push(...old);
    const area = (name, data) => ({ get: (d, cb) => cb({ ...d, ...Object.fromEntries(Object.keys(d).filter((k) => k in data).map((k) => [k, data[k]])) }),
      set: (o) => { const c = {}; for (const [k, v] of Object.entries(o)) { c[k] = { oldValue: data[k], newValue: v }; data[k] = v; } window.__set = { ...(window.__set || {}), ...o }; ls.forEach((f) => f(c, name)); } });
    window.chrome = { runtime: { id: "demo" }, storage: { sync: area("sync", { mySteam: ME }),
      local: area("local", { sessionCache: { steam: ME, t: now - 60e3, games: gs }, sessionBarPin: pin, liveMatch: live ? { ...live, at: now - 5 * 60e3 } : null }), onChanged: { addListener: (f) => ls.push(f) } } };
  }, { ME, pin, games, live, start });
  const side = sidebar ? `<aside style="position:fixed;left:0;top:0;bottom:0;width:230px;background:#101116;border-right:1px solid #1d1f27;padding:20px;box-sizing:border-box">
    <b style="letter-spacing:.14em">KARASU</b><div style="position:absolute;left:18px;right:18px;bottom:18px;padding:10px;background:#16171e;border-radius:10px">AREDONE</div></aside>` : "";
  const cards = Array.from({ length: 5 }, (_, i) => `<div style="width:160px;height:230px;border:1px solid #2a2d38;border-radius:14px;background:#12141a"></div>`).join("");
  await page.route("https://karasu.live/**", (r) => r.fulfill({ contentType: "text/html", body: `<!doctype html><html><body style="margin:0;background:#0a0a0c;color:#ccc;font-family:sans-serif">
    ${side}<main style="margin-left:${sidebar ? 230 : 0}px;min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:space-between;padding:40px 0 24px;box-sizing:border-box">
    <div style="font-size:40px;color:#4ade80;font-weight:800">1,463</div><div style="display:flex;gap:20px">${cards}</div>
    <div id="find" style="padding:16px 70px;border-radius:10px;background:#ea580c;color:#fff;font-weight:800;letter-spacing:.14em">FIND MATCH</div></main></body></html>` }));
  await page.route("https://api.karasu.live/**", (r) => r.fulfill({ contentType: "application/json", body: '{"data":{}}' }));
  await page.goto("https://karasu.live/play-demo");
  for (const f of ["model.js", "session.js", "content.js"]) await page.addScriptTag({ path: path.join(__dirname, "..", f) });
  await page.waitForTimeout(900);
  if (extra) await extra(page);
  await page.screenshot({ path: path.join(__dirname, `session-${tag}.png`) });
  const out = await page.evaluate(() => {
    const h = document.querySelector("[data-kee-session]");
    const find = document.getElementById("find")?.getBoundingClientRect();
    if (!h) return { gone: true, set: window.__set || null };
    const r = h.getBoundingClientRect(), bar = h.shadowRoot.querySelector(".bar").getBoundingClientRect();
    return { text: h.shadowRoot.querySelector(".op").textContent.replace(/\s+/g, " "), drawer: h.shadowRoot.querySelector(".dw").textContent.replace(/\s+/g, " "), left: r.left, right: innerWidth - r.right, bottom: innerHeight - r.bottom,
      barH: bar.height, top: Math.round(r.top), open: h.classList.contains("open"), findBottom: find ? Math.round(innerHeight - find.bottom) : null,
      scrolledFind: null };
  });
  await browser.close();
  return out;
};
const tiltGames = [[21, 1.32], [18, 1.25], [-19, 1.21], [22, 1.18], [-20, 0.92], [-21, 0.84], [-18, 0.78]];
const goodGames = [[21, 1.18], [-11, 1.04], [21, 1.05], [12, 1.41]];
// v5.1.1: only the highlighted expand button (.hint) opens the drawer on hover.
const hintAt = (p) => p.evaluate(() => { const r = document.querySelector("[data-kee-session]").shadowRoot.querySelector(".hint").getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
const hover = async (p) => { const [x, y] = await hintAt(p); await p.mouse.move(x, y); await p.waitForTimeout(600); };
(async () => {
  let fail = false;
  const check = (n, ok, v) => { console.log(n, ok ? "ok" : "FAIL", JSON.stringify(v)); if (!ok) fail = true; };
  const a = await shot("bar", { games: goodGames });
  check("collapsed: right of sidebar, at the bottom, 30px, page padded", a.left === 230 && a.right === 0 && a.bottom === 0 && a.barH === 30 && !a.open && /Hover for details/i.test(a.text), a);
  const b = await shot("hover", { games: goodGames, extra: async (p) => { await p.evaluate(() => scrollTo(0, 1e5)); await hover(p); } });
  check("hover opens", b.open && b.top < 700 && b.findBottom >= 30, b);
  const bs = await shot("hover-strip", { games: goodGames, extra: async (p) => { await p.mouse.move(500, 785); await p.waitForTimeout(600); } });
  check("hovering the strip (not the button) stays closed", !bs.open, bs);
  const bd = await shot("hover-into-drawer", { games: goodGames, extra: async (p) => { await hover(p); await p.mouse.move(800, 650, { steps: 8 }); await p.waitForTimeout(600); } });
  check("moving from the button into the drawer keeps it open", bd.open, bd);
  const c = await shot("hover-tilt", { games: tiltGames, extra: hover });
  check("tilt", c.open && /TILT WARNING/.test(c.text), c);
  const d = await shot("narrow", { games: tiltGames, width: 820, height: 760, sidebar: false, extra: hover });
  check("narrow, no sidebar", d.left === 0 && d.open, d);
  const e = await shot("pinned", { games: goodGames, pin: true });
  check("pinned stays open", e.open, e);
  const f = await shot("leave", { games: goodGames, extra: async (p) => { await hover(p); await p.mouse.move(700, 100); await p.waitForTimeout(600); } });
  check("closes on leave", !f.open, f);
  const g = await shot("hide", { games: goodGames, extra: async (p) => {
    await p.evaluate(() => document.querySelector("[data-kee-session]").shadowRoot.querySelector(".x").click()); await p.waitForTimeout(300); } });
  check("× hides and turns featSession off", g.gone && g.set?.featSession === false, g);
  const w = await shot("winstreak", { games: [[-12, 1.0], [21, 1.18], [24, 1.3], [26, 1.45]], extra: hover });
  check("win-streak bonus label replaces the Elo range", /WINSTREAK ELO BONUS ×1.2/.test(w.text) && !/Elo · 4 games/.test(w.text), w);
  check("no win-streak label without the streak", !/WINSTREAK/.test(a.text), a.text);
  const LIVE = { id: "m-live", map: "Mirage", win: 23, winLo: 18, winHi: 28, loss: 19, lossLo: 14, lossHi: 24, chance: 54, hot: 0, rating: 1.2 };
  const l = await shot("in-match", { games: goodGames, live: LIVE });
  check("in match strip with ranges", /In matchMirageWIN\+23\+18–28LOSS−19−14–2454% win chance/.test(l.text) && !/Elo · 4 games/.test(l.text), l.text);
  const l2 = await shot("in-match-done", { games: goodGames, live: { ...LIVE, id: "g3" } });
  check("in match hidden once the game is in your results", !/In match/.test(l2.text), l2.text);
  const n = await shot("next-level", { games: [[22, 1.7], [-19, 1.45], [24, 1.8], [25, 1.75], [-17, 1.5]], start: 2360, extra: hover });
  check("ELO needed to next level + level line", /5 ELO needed to Level 7/.test(n.drawer) && /Level 7 · 2,400/.test(n.drawer), n.drawer.slice(0, 200));
  // v5.9.0: Karasu's chat dock (bottom right, 340px wide, 4.75rem from the right): the strip ends 12px
  // short of it while a chat is open and stretches back once the last chat closes.
  const DOCK = `const d = document.createElement("div"); d.className = "pointer-events-none fixed bottom-4 md:w-[340px] md:right-[4.75rem]";
    d.style.cssText = "position:fixed;bottom:16px;right:76px;width:340px;display:flex;flex-direction:column"; d.innerHTML = '<div class="pointer-events-auto"></div>'; document.body.append(d);`;
  const dk = await shot("chat-dock", { games: goodGames, extra: async (p) => {
    await p.evaluate(DOCK); await p.waitForTimeout(300);
    await p.evaluate(() => { document.querySelector(".pointer-events-auto").innerHTML = '<div style="height:52px;background:#1a1b22;border-radius:10px;color:#fff;padding:8px">enjoyinglife · Available</div>'; });
    await p.waitForTimeout(300);
  } });
  check("chat open: strip ends 12px left of the dock", dk.right === 76 + 340 + 12, dk);
  const dk2 = await shot("chat-dock-closed", { games: goodGames, extra: async (p) => {
    await p.evaluate(DOCK); await p.evaluate(() => { document.querySelector(".pointer-events-auto").innerHTML = '<div style="height:52px">x</div>'; });
    await p.waitForTimeout(300);
    await p.evaluate(() => { document.querySelector(".pointer-events-auto").innerHTML = ""; }); await p.waitForTimeout(300);
  } });
  check("chat closed: strip full width again", dk2.right === 0, dk2);
  // v5.9.1: the live dock is div.chat-dock, fixed at bottom 0, 67px from the right, 250px wide.
  const dk3 = await shot("chat-dock-live", { games: goodGames, extra: async (p) => {
    await p.evaluate(() => { const d = document.createElement("div"); d.className = "chat-dock";
      d.style.cssText = "position:fixed;bottom:0;right:67px;width:250px;height:44px;background:#1a1b22;border-radius:10px 10px 0 0;color:#fff;padding:8px;box-sizing:border-box;z-index:40";
      d.textContent = "enjoyinglife · Available"; document.body.append(d); });
    await p.waitForTimeout(400);
  } });
  check("chat-dock tab: strip ends 12px left of it", dk3.right === 67 + 250 + 12, dk3);
  process.exit(fail ? 1 : 0);
})();
