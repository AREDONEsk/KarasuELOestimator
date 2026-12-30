// Renders the session card (v5.9.2: in the left sidebar above the profile, DETAILS opens a wide panel to its right) on a stand-in
// Karasu page with a fixed left sidebar: collapsed, hovered, hovered with a tilt warning, a narrow
// window, pinned, and the × hide button. Saves test/session-*.png. Usage: node test/render-session.js
const { chromium } = require("playwright");
const path = require("path");
const ME = "76561198082306844";
const shot = async (tag, { pin = false, games, extra, width = 1440, height = 800, sidebar = true, live = null, start = 1420 } = {}) => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2 });
  await require("./kit").shim(page, require("./kit").world({ games: [], players: { [ME]: { streak_multiplier: undefined } } }));
  page.on("pageerror", (e) => console.log("PAGEERR", e.message));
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
    const area = (name, data) => ({ remove: (k) => { delete data[k]; }, get: (d, cb) => cb({ ...d, ...Object.fromEntries(Object.keys(d).filter((k) => k in data).map((k) => [k, data[k]])) }),
      set: (o) => { const c = {}; for (const [k, v] of Object.entries(o)) { c[k] = { oldValue: data[k], newValue: v }; data[k] = v; } window.__set = { ...(window.__set || {}), ...o }; ls.forEach((f) => f(c, name)); } });
    window.chrome = { runtime: { id: "demo" }, storage: { sync: area("sync", { mySteam: ME }),
      local: area("local", { sessionCache: { steam: ME, t: now - 60e3, games: gs }, sessionBarPin: pin, liveMatch: live ? { ...live, at: now - 5 * 60e3 } : null }), onChanged: { addListener: (f) => ls.push(f) } } };
  }, { ME, pin, games, live, start });
  // Karasu's left sidebar (v5.9.2 shape): data-side="left", a flex column whose data-sidebar="footer" holds the profile block.
  const side = sidebar ? `<div data-side="left"><div style="position:fixed;left:0;top:0;bottom:0;width:230px;box-sizing:border-box;background:#101116;border-right:1px solid #1d1f27;display:flex;flex-direction:column">
    <div style="padding:20px"><b style="letter-spacing:.14em">KARASU</b></div><div style="flex:1;overflow:auto;padding:0 20px">Play<br>Matches</div>
    <div data-sidebar="footer" style="display:flex;flex-direction:column;gap:8px;padding:8px"><a id="promo" style="padding:8px;background:#0ea5c9;border-radius:8px;color:#fff">Install App</a><div id="me" style="padding:10px;background:#16171e;border-radius:10px">AREDONE</div></div></div></div>` : "";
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
    if (!h) return { gone: true, set: window.__set || null, closed: sessionStorage.getItem("keeSessionClosed"), gap: !!document.querySelector("[data-kee-session-gap]") };
    const r = h.getBoundingClientRect(), me = document.getElementById("me")?.getBoundingClientRect(), gap = document.querySelector("[data-kee-session-gap]")?.getBoundingClientRect();
    const dw = h.shadowRoot.querySelector(".dw").getBoundingClientRect();
    return { text: h.shadowRoot.querySelector(".cd").textContent.replace(/\s+/g, " "), drawer: h.shadowRoot.querySelector(".dw").textContent.replace(/\s+/g, " "),
      left: Math.round(r.left), width: Math.round(r.width), bottom: Math.round(innerHeight - r.bottom), aboveMe: me ? Math.round(me.top - r.bottom) : null,
      gapH: gap ? Math.round(gap.height) : null, cardH: Math.round(r.height), open: h.classList.contains("open"), dwLeft: Math.round(dw.left), dwRight: Math.round(dw.right), dwTop: Math.round(dw.top),
      band: h.shadowRoot.querySelector(".band").className, sq: h.shadowRoot.querySelectorAll(".sq i").length, lvBottom: Math.round(r.bottom - h.shadowRoot.querySelector(".lv").getBoundingClientRect().bottom), lvW: Math.round(h.shadowRoot.querySelector(".lv").getBoundingClientRect().width), lvTip: h.shadowRoot.querySelector(".lv").title, belowPromo: Math.round(r.top - (document.getElementById("promo")?.getBoundingClientRect().bottom ?? 0)), ws: !!h.shadowRoot.querySelector(".wsb") };
  });
  await browser.close();
  return out;
};
const tiltGames = [[21, 1.32], [18, 1.25], [-19, 1.21], [22, 1.18], [-20, 0.92], [-21, 0.84], [-18, 0.78]];
const goodGames = [[21, 1.18], [-11, 1.04], [21, 1.05], [12, 1.41]];
// v5.1.1: only the highlighted expand button (.hint) opens the drawer on hover.
// v7.8.2: with the sidebar collapsed or hidden the card is a small tile that opens the card on hover.
const peek = async (p) => { const [x, y] = await p.evaluate(() => { const m = document.querySelector("[data-kee-session]").shadowRoot.querySelector(".mn"); const r = m.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }); await p.mouse.move(x, y); await p.waitForTimeout(400); };
const hintAt = (p) => p.evaluate(() => { const r = document.querySelector("[data-kee-session]").shadowRoot.querySelector(".det").getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
const hover = async (p) => { const [x, y] = await hintAt(p); await p.mouse.move(x, y); await p.waitForTimeout(600); };
(async () => {
  let fail = false;
  const check = (n, ok, v) => { console.log(n, ok ? "ok" : "FAIL", JSON.stringify(v)); if (!ok) fail = true; };
  const a = await shot("card", { games: goodGames });
  check("card in the sidebar footer, over its gap, right above the profile", a.left === 8 && a.width === 213 && a.gapH === a.cardH && a.aboveMe === 8 && !a.open && /DETAILS/i.test(a.text) && /band up/.test(a.band), a);
  check("compact (v5.9.4): under the promos, right above the profile, short", a.belowPromo >= 8 && a.aboveMe === 8 && a.cardH <= 130, a);
  check("card shows net, W-L, last results, level line", /Session\+43ELO/.test(a.text) && /3W – 1L/.test(a.text) && a.sq === 4 && !/1,420 → 1,463/.test(a.text) && a.lvBottom === 1 && a.lvW === a.width - 2, a.text);
  const b = await shot("hover", { games: goodGames, extra: hover });
  check("hovering DETAILS opens the panel right of the sidebar, inside the window", b.open && b.dwLeft === 8 + 213 + 12 && b.dwRight <= 1440 - 60 && b.dwTop >= 16, b);
  const bs = await shot("hover-band", { games: goodGames, extra: async (p) => { await p.mouse.move(60, 600); await p.waitForTimeout(600); } });
  check("hovering the card (not the button) stays closed", !bs.open, bs);
  const bd = await shot("hover-into-drawer", { games: goodGames, extra: async (p) => { await hover(p); await p.mouse.move(800, 650, { steps: 8 }); await p.waitForTimeout(600); } });
  check("moving from the button into the panel keeps it open", bd.open, bd);
  const c = await shot("hover-tilt", { games: tiltGames, extra: hover });
  check("tilt, red band", c.open && /TILT WARNING/.test(c.text) && /band dn/.test(c.band), c);
  const d = await shot("narrow", { games: tiltGames, width: 820, height: 760, sidebar: false, extra: async (p) => { await peek(p); await hover(p); } });
  check("no sidebar: small tile bottom left, panel still fits", d.left === 8 && d.width === 46 && d.bottom === 16 && d.open && d.dwRight <= 820, d);
  const rl = await shot("collapsed", { games: goodGames, extra: async (p) => {
    await p.evaluate(() => { const c = document.querySelector('[data-side="left"] > div'); c.style.width = "56px"; c.setAttribute("data-sidebar", "sidebar"); document.querySelector("main").style.marginLeft = "56px"; dispatchEvent(new Event("resize")); });
    await p.waitForTimeout(400); } });
  check("collapsed sidebar: small tile inside the icon rail, over its gap (v7.8.2)", rl.left === 8 && rl.left + rl.width <= 56 && rl.gapH === rl.cardH && rl.aboveMe === 8 && !rl.open, rl);
  const e = await shot("old-pin", { games: goodGames, pin: true });
  check("an old saved pin is ignored and cleared (v5.9.3)", !e.open, e);
  const ec = await shot("click-leave", { games: goodGames, extra: async (p) => { const [x, y] = await hintAt(p); await p.mouse.click(x, y); await p.waitForTimeout(300); await p.mouse.move(700, 100); await p.waitForTimeout(600); } });
  check("clicking DETAILS doesn't pin: closes once the pointer leaves", !ec.open, ec);
  const f = await shot("leave", { games: goodGames, extra: async (p) => { await hover(p); await p.mouse.move(700, 100); await p.waitForTimeout(600); } });
  check("closes on leave", !f.open, f);
  const g = await shot("close", { games: goodGames, extra: async (p) => {
    await p.evaluate(() => document.querySelector("[data-kee-session]").shadowRoot.querySelector(".x").click()); await p.waitForTimeout(300); } });
  check("× closes the card for this tab, settings untouched, gap gone", g.gone && !g.set?.featSession && g.closed === "g3|" && !g.gap, g);
  const w = await shot("winstreak", { games: [[-12, 1.0], [21, 1.18], [24, 1.3], [26, 1.45]] });
  check("win-streak bonus in the seam under the band", w.ws && /Winstreak Elo bonus ×1.2/i.test(w.text), w.text);
  check("no win-streak label without the streak", !a.ws, a.text);
  const LIVE = { id: "m-live", map: "Mirage", win: 23, winLo: 18, winHi: 28, loss: 19, lossLo: 14, lossHi: 24, chance: 54, hot: 0, rating: 1.2 };
  const l = await shot("in-match", { games: goodGames, live: LIVE });
  check("in match block with ranges replaces the level bar", /In matchMirageWIN\+2318–28LOSS−1914–2454% win chance/.test(l.text) && !l.sq && l.lvBottom === 1, l.text);
  const l2 = await shot("in-match-done", { games: goodGames, live: { ...LIVE, id: "g3" } });
  check("in match hidden once the game is in your results", !/In match/.test(l2.text), l2.text);
  const n = await shot("next-level", { games: [[22, 1.7], [-19, 1.45], [24, 1.8], [25, 1.75], [-17, 1.5]], start: 2360, extra: hover });
  check("ELO needed to next level + level line", /5 ELO needed to Level 7/.test(n.drawer) && /Level 7 · 2,400/.test(n.drawer) && n.lvTip === "2,360 → 2,395 Elo · 5 to Level 7", n.drawer.slice(0, 200));
  process.exit(fail ? 1 : 0);
})();
