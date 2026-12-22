// v6.8.7 XP level colours in the match room: avatar ring (not on Karasu+ avatars) + soft glow behind the name.
// v6.9.6: brush stroke behind each name (replaces the glow and the coloured Karasu+ names). KPLUS_MAX=1 puts Killua at 1000, KPLUS=60 at that level (1–99: cyan glow, v7.2.9).
// Serves test/match-finished.html with avatars added (two of them Karasu+ cosmetics), mocks the XP endpoint
// and saves test/xp-room.png. Usage: node test/render-xp-room.js
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
const ID = "ae894e7f-0000-4000-8000-000000000001";
const NAMES = ["rdo1337", "AREDONE", "Hrdina", "Killua", "Vlasticekk", "hidan", "Sannis Livisa enjoyer", "xBUGx", "Sevollta", "Torturak"];
const XP = [1000, 12, 620, process.env.KPLUS_MAX ? 1000 : +(process.env.KPLUS || 340), 130, 0, 455, 900, 51, 777];
const PLUS = new Set(["Killua", "xBUGx"]);
let i = 0;
const html = fs.readFileSync(path.join(__dirname, "match-finished.html"), "utf8")
  .replace(/<table class="match-scoreboard[\s\S]*?<\/table>/, "")
  // Karasu puts the country flag before the name (the brush must cover both, v6.9.8).
  .replace(/class="match-overview__name"><button/g, 'class="match-overview__name"><span class="flag" style="display:inline-block;width:18px;height:12px;background:linear-gradient(#fff 33%,#0052b4 33% 66%,#d80027 66%);border-radius:2px"></span><button')
  .replace(/<li class="match-overview__player"><div class="match-overview__identity">/g, () => {
    const n = NAMES[i++];
    return `<li class="match-overview__player"><button class="match-overview__avatar" type="button"><span class="match-overview__avatar-effects${PLUS.has(n) ? " kp-cosmetic kp-avatar-KARASU_PLUS_EMBER_TRAIL" : ""}">${n[0].toUpperCase()}</span></button><div class="match-overview__identity">`;
  })
  .replace("</style>", `.match-overview{display:grid;grid-template-columns:1fr 1fr;gap:12px}.match-overview__team{border:1px solid #26262b;border-radius:10px}
  .match-overview__player{display:flex;align-items:center;gap:10px;min-height:62px;padding:8px}.match-overview__player+.match-overview__player{border-top:1px solid #1d1d21}
  .match-overview__avatar{width:36px;height:36px;border-radius:8px;border:1px solid #2a2a31;background:#26262e;color:#fff;font-weight:700;display:grid;place-items:center;flex:none}
  .match-overview__avatar-effects{border-radius:inherit;display:grid;place-items:center;width:100%;height:100%}
  .kp-cosmetic{box-shadow:0 0 0 2px #f59e0b,0 0 12px #f97316aa}
  .match-overview__identity{flex:1;min-width:0}.match-overview__name{display:flex;gap:6px;align-items:center}
  .match-overview__player-name{all:unset;color:#fff;font-weight:600;font-size:12px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
  .match-overview__meta{display:flex;gap:10px;margin-top:5px;font-size:10px}.match-overview__history{display:flex;gap:10px;margin:0}dd{margin:0;color:#fff}dt{font-size:9px}
  .match-overview__heading h2{margin:0;font-size:14px;color:#fff}.match-overview__heading{padding:10px 12px}ul{list-style:none;margin:0;padding:3px 6px}</style>`);
const team = (names, off) => ({ lineup_players: names.map((name, k) => ({ party_id: null, player: { name, country: "SK", steam_id: String(7656119800000000 + off + k) } })) });
const lineup = { matches_by_pk: { lineup_1: team(NAMES.slice(0, 5), 0), lineup_2: team(NAMES.slice(5), 5) } };
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1140, height: 1100 }, deviceScaleFactor: 2 });
  require("./gq-split").install(page);
  await page.addInitScript(() => {
    const area = (data) => ({ get: (d, cb) => cb(typeof d === "string" ? {} : { ...d, ...Object.fromEntries(Object.keys(d || {}).filter((k) => k in data).map((k) => [k, data[k]])) }), set: (o) => Object.assign(data, o), remove() {} });
    window.chrome = { runtime: { id: "demo" }, storage: { sync: area({ on: true, myElo: 830 }), local: area({}), onChanged: { addListener(f) { (window.__kl ||= []).push(f); } } } };
  });
  let xpGets = 0;
  page.on("pageerror", (e) => console.error("page error:", e.message));
  await page.route("https://karasu.live/**", (r) => r.fulfill({ contentType: "text/html", body: html }));
  await page.route("https://api.karasu.live/**", (r) => {
    const u = r.request().url();
    if (u.includes("/identity/progress/players/")) { xpGets++; const k = Number(u.split("/").pop()) - 7656119800000000; return r.fulfill({ contentType: "application/json", body: JSON.stringify({ level: XP[k] ?? 0, equippedTitle: null, medals: [] }) }); }
    if (r.request().method() === "GET") return r.fulfill({ contentType: "application/json", body: "[]" });
    r.fulfill({ contentType: "application/json", body: JSON.stringify({ data: (r.request().postData() || "").includes("matches_by_pk") ? lineup : {} }) });
  });
  await page.goto(`https://karasu.live/matches/${ID}`);
  await page.addScriptTag({ path: path.join(__dirname, "..", "model.js") });
  await page.addScriptTag({ path: path.join(__dirname, "..", "content.js") });
  await page.waitForFunction(() => document.querySelectorAll("[data-kee-xp]").length >= 9, null, { timeout: 10000 }).catch(() => {});
  await page.waitForTimeout(500);
  const rows = await page.evaluate(() => [...document.querySelectorAll(".match-overview__player")].map((li) => ({
    n: li.querySelector(".match-overview__player-name").textContent.trim(), xp: li.getAttribute("data-kee-xp"),
    c: li.style.getPropertyValue("--kee-xc"), ring: li.querySelector(".match-overview__avatar")?.getAttribute("data-kee-xpring") || null,
    plus: li.hasAttribute("data-kee-xpplus"), name: li.querySelector(".match-overview__player-name").getAttribute("data-kee-xpname"), o: li.querySelector(".match-overview__player-name").style.getPropertyValue("--kee-xo"),
    // brush right edge minus the name's right edge (should be >= 0 when the brush shows)
    cover: !li.hasAttribute("data-kee-xp") ? 0 : (() => { const nb = li.querySelector(".match-overview__name"), b = nb.getBoundingClientRect(), w = parseFloat(nb.style.getPropertyValue("--kee-nw")) + 18 - 6;
      return Math.round(b.left + w - li.querySelector(".match-overview__player-name").getBoundingClientRect().right); })() })));
  console.table(rows);
  const min = (r) => (PLUS.has(r.n) ? 1 : 21);
  const bad = rows.filter((r, k) => (XP[k] >= min(r)) !== !!r.xp || (r.ring !== null) !== (XP[k] >= 21 && !["Killua", "xBUGx"].includes(r.n)) || (XP[k] >= 1000 && r.ring !== null) !== (r.ring === "max")
    // v6.9.6: the brush stroke behind every name carries the colour, so no name is coloured here (Karasu+ too).
    // v7.2.1: Karasu+ names (from level 21) are coloured instead of getting the brush; nobody else's are.
    || (r.name === "low") !== (PLUS.has(r.n) && XP[k] >= 1 && XP[k] < 100) || !!r.name !== (XP[k] >= 1 && PLUS.has(r.n))
    || r.cover < 0
    // v6.9.9: Karasu+ rows (from level 50) carry the gold-edge brush marker.
    || r.plus !== (XP[k] >= 1 && PLUS.has(r.n)));
  console.log(bad.length ? "FAIL " + JSON.stringify(bad) : "ok   rings, Karasu+ skipped, brush behind names, levels 0–20 plain, 1000 turning", "| XP requests:", xpGets);
  const sec = await page.locator(".match-overview").boundingBox();
  await page.screenshot({ path: path.join(__dirname, "xp-room.png"), clip: { x: sec.x - 10, y: sec.y - 10, width: sec.width + 20, height: sec.height + 20 } });
  // v7.2.6: the "XP rank visuals" switch clears every row at once and brings them back.
  const flip = (v) => page.evaluate((v) => window.__kl.forEach((f) => f({ featXp: { newValue: v } }, "sync")), v);
  const marks = () => page.evaluate(() => document.querySelectorAll("[data-kee-xp], [data-kee-xpring], [data-kee-xpname], [data-kee-xpplus]").length);
  const n0 = await marks(); await flip(false); await page.waitForTimeout(600);
  const n1 = await marks(); await page.screenshot({ path: path.join(__dirname, "xp-room-off.png"), clip: { x: sec.x - 10, y: sec.y - 10, width: sec.width + 20, height: sec.height + 20 } });
  await flip(true); await page.waitForTimeout(600);
  const n2 = await marks();
  console.log(n0 > 0 && n1 === 0 && n2 === n0 ? "ok  " : "FAIL", "XP switch on / off / on, marks:", n0, n1, n2);
  await browser.close();
})();
