// Renders the floating session tracker (v3.9.3; post-match card right above it, v3.9.4) on a stand-in Karasu page: open with a tilt warning,
// minimised to the pill, lifted above a fixed toast of Karasu's in the corner, and with the post-match
// card floating above it. Saves test/session-*.png. Usage: node test/render-session.js
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
const ME = "76561198082306844";
const shot = async (tag, { min = false, det = false, toast = false, games, extra, shift = 0, height = 560 } = {}) => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 900, height }, deviceScaleFactor: 2 });
  await page.addInitScript(({ ME, min, det, games, shift }) => {
    const ls = [];
    const now = Date.now();
    const MAPS = ["Mirage", "Inferno", "Ancient", "Nuke", "Dust2"];
    const gs = games.map(([d, h], i) => ({ id: "g" + i, t: now - shift - (games.length - i) * 40 * 60e3, win: d > 0, d, h, n: 24,
      k: h === null ? null : Math.round(h * 17), x: h === null ? null : Math.round(18 / h), a: h === null ? null : Math.round(h * 70), m: MAPS[(i * 3) % 5] }));
    // older games before the session (5 h earlier), for the form Elo at the start
    const old = Array.from({ length: 20 }, (_, i) => ({ id: "o" + i, t: now - shift - games.length * 40 * 60e3 - 5 * 3600e3 - i * 40 * 60e3, win: i % 2 === 0, d: i % 2 ? -20 : 20, h: 1.1, n: 24, pre: 1420, post: 1420 }));
    let elo = 1420;
    for (const g of gs) { g.pre = elo; g.post = elo + g.d; elo = g.post; }
    gs.reverse(); gs.push(...old);
    const area = (name, data) => ({ get: (d, cb) => cb({ ...d, ...Object.fromEntries(Object.keys(d).filter((k) => k in data).map((k) => [k, data[k]])) }),
      set: (o) => { const c = {}; for (const [k, v] of Object.entries(o)) { c[k] = { oldValue: data[k], newValue: v }; data[k] = v; } ls.forEach((f) => f(c, name)); } });
    window.chrome = { runtime: { id: "demo" }, storage: { sync: area("sync", { mySteam: ME }),
      local: area("local", { sessionCache: { steam: ME, t: now - 60e3, games: gs }, sessionWidgetMin: min, sessionWidgetDetail: det }), onChanged: { addListener: (f) => ls.push(f) } } };
  }, { ME, min, det, games, shift });
  await page.route("https://karasu.live/**", (r) => r.fulfill({ contentType: "text/html", body: `<!doctype html><html><body style="margin:0;background:#0a0a0c;color:#ccc;font-family:sans-serif">
    <div style="padding:30px">Karasu page</div>${toast ? '<div id="toast" style="position:fixed;right:16px;bottom:16px;width:300px;height:64px;background:#1e3a8a;color:#fff;display:grid;place-items:center;border-radius:8px">Karasu toast</div>' : ""}</body></html>` }));
  await page.route("https://api.karasu.live/**", (r) => r.fulfill({ contentType: "application/json", body: '{"data":{}}' }));
  await page.goto("https://karasu.live/play-demo");
  for (const f of ["model.js", "session.js", "content.js"]) await page.addScriptTag({ path: path.join(__dirname, "..", f) });
  await page.waitForTimeout(900);
  if (extra) await extra(page);
  await page.screenshot({ path: path.join(__dirname, `session-${tag}.png`) });
  const out = await page.evaluate(() => {
    const h = document.querySelector("[data-kee-session]");
    if (!h) return null;
    const r = h.getBoundingClientRect();
    return { text: h.shadowRoot.textContent.replace(/\s+/g, " "), right: innerWidth - r.right, bottom: innerHeight - r.bottom, top: r.top,
      min: !!h.shadowRoot.querySelector(".pill"), result: document.querySelector("[data-kee-result]")?.getBoundingClientRect().bottom ?? null,
      resultRight: (() => { const x = document.querySelector("[data-kee-result]")?.getBoundingClientRect(); return x ? innerWidth - x.right : null; })() };
  });
  await browser.close();
  return out;
};
const tiltGames = [[21, 1.32], [18, 1.25], [-19, 1.21], [22, 1.18], [-20, 0.92], [-21, 0.84], [-18, 0.78]];
const goodGames = [[20, 1.3], [-18, 1.05], [22, 1.41], [19, 1.22]];
(async () => {
  let fail = false;
  const check = (n, ok, v) => { console.log(n, ok ? "ok" : "FAIL", JSON.stringify(v)); if (!ok) fail = true; };
  const a = await shot("open-tilt", { games: tiltGames });
  check("open+tilt", a && !a.min && /Tilt warning/.test(a.text) && a.right === 20 && a.bottom === 20, a);
  const b = await shot("open", { games: goodGames });
  check("open", b && !b.min && !/Tilt/.test(b.text), b);
  const c = await shot("pill", { min: true, games: tiltGames });
  check("pill", c && c.min && /Session/.test(c.text), c);
  const d = await shot("toast", { toast: true, games: goodGames });
  check("above toast", d && d.bottom >= 16 + 64 + 12, d);
  const e = await shot("minimise-click", { games: goodGames, extra: async (p) => {
    await p.evaluate(() => document.querySelector("[data-kee-session]").shadowRoot.querySelector(".mn").click()); await p.waitForTimeout(400); } });
  check("minimise click", e && e.min, e);
  const f = await shot("expand-click", { min: true, games: goodGames, extra: async (p) => {
    await p.evaluate(() => document.querySelector("[data-kee-session]").shadowRoot.querySelector(".pill").click()); await p.waitForTimeout(400); } });
  check("expand click", f && !f.min, f);
  const dg = await shot("detail", { det: true, games: tiltGames, height: 900 });
  check("detailed view", dg && /Detailed view/i.test(dg.text) && /K\/D/.test(dg.text) && /Best game/.test(dg.text) && /Games \(7\)/.test(dg.text) && /Form Elo/.test(dg.text) && dg.top > 0, dg);
  const k = await shot("detail-click", { games: goodGames, height: 900, extra: async (p) => {
    await p.evaluate(() => document.querySelector("[data-kee-session]").shadowRoot.querySelector(".dv").click()); await p.waitForTimeout(400); } });
  check("detail click", k && /ADR/.test(k.text) && !/>Maps</.test(k.text) && !/Maps<\/div>|Maps\s*Mirage/.test(k.text), k);
  const g = await shot("with-result", { min: true, games: goodGames, extra: async (p) => {
    await p.evaluate(() => { const s = JSON.parse(JSON.stringify(0)); });
    await p.evaluate(() => new Promise((res) => chrome.storage.local.get({ sessionCache: null }, (v) => {
      const c = v.sessionCache, g0 = c.games[0];
      const ng = { ...g0, id: "new", t: Date.now(), pre: g0.post, d: 23, post: g0.post + 23, win: true };
      chrome.storage.local.set({ sessionCache: { ...c, t: Date.now(), games: [ng, ...c.games] } }); res(); })));
    await p.waitForTimeout(1500); } });
  check("result above tracker", g && g.result !== null && g.result <= g.top && g.resultRight === g.right, g);
  for (const [tag, gs] of [["pill-up", goodGames], ["pill-down", [[-20, 0.9], [-18, 0.85]]], ["pill-even", [[20, 1.1], [-20, 0.95]]]]) {
    const r = await shot(tag, { min: true, games: gs });
    check(tag, r && /\dW–\dL/.test(r.text), r);
  }
  const old = await shot("last-session", { games: goodGames, shift: 2 * 86400e3 });
  check("last session (2 days ago)", old && /Last session/.test(old.text) && !/class="live"/.test(old.text), old);
  const off = await shot("old", { games: goodGames, extra: async (p) => { await p.evaluate(() => chrome.storage.sync.set({ featSession: false })); await p.waitForTimeout(400); } });
  check("switch off", off === null, off);
  process.exit(fail ? 1 : 0);
})();
