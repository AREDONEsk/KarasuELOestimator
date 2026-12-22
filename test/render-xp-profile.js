// v6.8.8 profile progression block (decorateXpProfile): Karasu's identity card, the XP endpoint mocked.
// v6.9.0: the block sits in the Elo card (.profile-identity-standing), above our Plays like / Behavior / nemeses. Saves test/xp-profile-<level>.png for each level.
// Usage: node test/render-xp-profile.js [LEVELS=7,312,845,1000] [PLUS_SVG=/path/to/karasu-plus.svg]
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
const LEVELS = (process.env.LEVELS || "7,312,845,1000").split(",").map(Number);
// Karasu's Karasu+ badge isn't in the repo; a plain heptagon stands in unless PLUS_SVG points at a copy.
const PLUS = process.env.PLUS_SVG ? fs.readFileSync(process.env.PLUS_SVG, "utf8")
  : '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 500"><path d="M250 72 L386 137 L420 284 L326 402 L174 402 L80 284 L114 137 Z" fill="none" stroke="#000" stroke-width="10"/><path d="M150 260 L250 200 L360 240 L260 300 Z"/></svg>';
const page = (steam) => `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0;padding:16px;background:#070708;color:#fafafa;font:13px Inter,sans-serif;width:560px}
.profile-identity-card{background:#0e0e11;border:1px solid #27272a;border-radius:10px;padding:14px;display:flex;flex-direction:column;gap:12px}
.profile-identity-elo{font-size:40px;font-weight:600}.profile-identity-ranks{display:flex;gap:6px}.chip{border:1px solid #27272a;border-radius:4px;padding:5px 9px;font:600 11px monospace;color:#a1a1aa}
.profile-identity-credentials{display:flex;flex-direction:column;gap:12px}.merc{border:1px solid #27272a;border-radius:6px;padding:8px 10px}</style></head><body>
<header class="profile-identity profile-hero"><div class="profile-identity-card"><div class="profile-identity-content"><h1 class="profile-identity-name" title="AREDONE">AREDONE</h1>
<div class="profile-identity-standing"><div class="profile-identity-rating-line"><span class="profile-identity-elo">1,248</span> ELO</div></div>
<div class="profile-identity-credentials"><div class="profile-identity-ranks"><span class="chip">RANK #812</span><span class="chip">MEMBER SINCE Nov 2026</span></div>
<button class="merc">Mercurial Clean</button></div></div></div></header></body></html>`;
(async () => {
  const browser = await chromium.launch();
  const shots = [];
  for (const lv of LEVELS) {
    const p = await browser.newPage({ viewport: { width: 600, height: 500 }, deviceScaleFactor: 2 });
    await p.addInitScript(() => {
      const area = (data) => ({ get: (d, cb) => cb(typeof d === "string" ? {} : { ...d, ...Object.fromEntries(Object.keys(d || {}).filter((k) => k in data).map((k) => [k, data[k]])) }), set: (o) => Object.assign(data, o), remove() {} });
      window.chrome = { runtime: { id: "demo" }, storage: { sync: area({ on: true }), local: area({}), onChanged: { addListener(f) { (window.__kl ||= []).push(f); } } } };
    });
    p.on("pageerror", (e) => console.error("page error:", e.message));
    await p.route("https://karasu.live/badges/**", (r) => r.fulfill({ contentType: "image/svg+xml", body: PLUS }));
    await p.route("https://karasu.live/players/**", (r) => r.fulfill({ contentType: "text/html", body: page() }));
    await p.route("https://api.karasu.live/**", (r) => {
      const u = r.request().url();
      if (u.includes("/identity/progress/players/")) return r.fulfill({ contentType: "application/json", body: JSON.stringify({ level: lv, equippedTitle: null, medals: [] }) });
      r.fulfill({ contentType: "application/json", body: r.request().method() === "GET" ? "[]" : JSON.stringify({ data: {} }) });
    });
    await p.goto("https://karasu.live/players/76561198000000042");
    await p.addScriptTag({ path: path.join(__dirname, "..", "model.js") });
    await p.addScriptTag({ path: path.join(__dirname, "..", "content.js") });
    const ok = await p.waitForFunction(() => document.querySelector("[data-kee-xpprof]")?.shadowRoot.querySelector(".b"), null, { timeout: 8000 }).then(() => true, () => false);
    const txt = ok ? await p.evaluate(() => document.querySelector("[data-kee-xpprof]").shadowRoot.querySelector(".b").innerText.replace(/\s+/g, " ")) : "";
    await p.waitForTimeout(1500);
    const placed = ok && await p.evaluate(() => {
      const x = document.querySelector("[data-kee-xpprof]"), st = x.parentElement;
      if (!st.classList.contains("profile-identity-standing")) return false;
      const ours = [...st.querySelectorAll(":scope > [data-kee-profile], :scope > [data-kee-behaviour], :scope > [data-kee-rivals]")];
      return ours.every((o) => x.compareDocumentPosition(o) & Node.DOCUMENT_POSITION_FOLLOWING);
    });
    console.log(`${ok && placed ? "ok  " : "FAIL"} level ${lv}: ${txt}`);
    await p.waitForTimeout(300);
    const f = path.join(__dirname, `xp-profile-${lv}.png`);
    await p.locator(".profile-identity-card").screenshot({ path: f });
    shots.push(f);
    // v7.2.6: the "XP rank visuals" switch removes the bar and brings it back.
    const flip = (v) => p.evaluate((v) => window.__kl.forEach((f) => f({ featXp: { newValue: v } }, "sync")), v);
    const bars = () => p.locator("[data-kee-xpprof]").count();
    await flip(false); await p.waitForTimeout(500); const off = await bars();
    await flip(true); await p.waitForTimeout(500); const on = await bars();
    console.log(off === 0 && on === 1 ? "ok  " : "FAIL", "XP switch off / on, bars:", off, on);
    await p.close();
  }
  // v7.5.3: while the level is loading, or when Karasu doesn't answer, there is no block (it said "null / 1000").
  {
    const p = await browser.newPage();
    await p.addInitScript(() => { const a = { get: (d, cb) => cb({ ...d }), set() {}, remove() {} }; window.chrome = { runtime: { id: "demo" }, storage: { sync: a, local: a, onChanged: { addListener() {} } } }; });
    await p.route("https://karasu.live/**", (r) => r.fulfill({ contentType: "text/html", body: page() }));
    await p.route("https://api.karasu.live/**", (r) => (r.request().url().includes("/identity/progress/") ? r.fulfill({ status: 500, body: "" }) : r.fulfill({ contentType: "application/json", body: "{}" })));
    await p.goto("https://karasu.live/players/76561198000000042");
    for (const f of ["model.js", "content.js"]) await p.addScriptTag({ path: path.join(__dirname, "..", f) });
    let seen = 0;
    for (let i = 0; i < 20; i++) { await p.evaluate(() => document.body.append(document.createElement("i"))); await p.waitForTimeout(150); seen += await p.locator("[data-kee-xpprof]").count(); }
    console.log(seen ? "FAIL" : "ok  ", "no block without a level", seen);
    await p.close();
  }
  await browser.close();
})();
