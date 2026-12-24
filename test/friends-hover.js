// Hover cards in Karasu's Friends panel (v7.7.8): on its own friend rows and in our STEAM tab, with Karasu's API and store faked.
// Saves test/friends-hover.png and test/steam-hover.png. Usage: node test/friends-hover.js
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path");
const F = (n) => path.join(__dirname, "..", n);
let bad = 0;
const check = (name, ok, got) => { if (!ok) bad++; console.log(ok ? "PASS" : "FAIL", name, ok ? "" : JSON.stringify(got)); };
const id = (i) => "765611980000000" + String(i).padStart(2, "0");
const ELO = { [id(1)]: 871, [id(2)]: 524, [id(3)]: 1258, [id(4)]: 3300, [id(20)]: 1740, [id(21)]: 2210 };
const MAPS = [["de_ancient", 12, 7], ["de_nuke", 4, 6], ["de_mirage", 6, 4]];
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 900, height: 760 }, deviceScaleFactor: 2 });
  page.on("pageerror", (e) => { bad++; console.error("page error:", e.message); });
  require("./gq-split").install(page);
  await page.route("https://karasu.live/**", (x) => x.fulfill({ contentType: "text/html", body: fs.readFileSync(path.join(__dirname, "friends-panel.html"), "utf8") }));
  let names = 0; const asked = new Set();
  await page.route("https://api.karasu.live/**", (x) => {
    const url = x.request().url();
    if (url.includes("/identity/progress/players/")) return x.fulfill({ contentType: "application/json", body: '{"level":120}' });
    const body = x.request().postData() || "", v = JSON.parse(body || "{}").variables || {}, s = String(v.s || "");
    if (/name: \{ ?_eq/.test(body)) names++;
    if (s && !Array.isArray(v.s)) asked.add(s);
    const at = (i) => new Date(Date.now() - i * 8e6).toISOString(), hl = Array.from({ length: 30 }, (_, i) => ({ match_id: `m${i}`, hltv_rating: (1.12 + (i % 5) * 0.06).toFixed(2), adr: 80 + (i % 4) * 5, kpr: 0.74, dpr: 0.66, kast_pct: 72, rounds_played: 22 }));
    const maps = MAPS.flatMap(([name, w, l]) => Array.from({ length: w + l }, (_, i) => ({ win: i < w, match_id: `${name}${i}`, started_at: at(i), map: { name, label: null } })));
    const data = Array.isArray(v.s) ? { players: [[20, "kite"], [21, "nova"]].map(([i, name]) => ({ steam_id: id(i), name, avatar_url: null, elo: { competitive: ELO[id(i)] } })) }
      : body.includes("{ role rounds }") ? { v_player_match_map_roles: Array.from({ length: 30 }, (_, i) => ({ role: i % 3 ? "Entry" : "Support", rounds: 22 })) }
      : /kpr dpr/.test(body) ? { v_player_match_map_hltv: hl, v_player_elo: hl.map((r) => ({ match_id: r.match_id, expected_score: 0.5 })) }
      : body.includes("player_sanctions") ? { player_sanctions: [] }
      : body.includes("v_player_map_wins") ? { w: maps.filter((m) => m.win), l: maps.filter((m) => !m.win), h: [] }
      : body.includes("updated_elo") ? { v_player_elo: [{ updated_elo: ELO[s] }] }
      : body.includes("hltv_rating") ? { v_player_match_map_hltv: hl, v_player_elo: [] } : {};
    x.fulfill({ contentType: "application/json", body: JSON.stringify({ data }) });
  });
  await page.addInitScript(({ F, ids, me }) => {
    const local = {}, sync = { featSteamFriends: true };
    const area = (d) => ({ get: (q, cb) => { const v = typeof q === "string" ? (q in d ? { [q]: d[q] } : {}) : { ...q, ...d }; if (cb) cb(v); return Promise.resolve(v); }, set: async (o) => { Object.assign(d, o); }, remove: async () => {} });
    window.chrome = { runtime: { id: "demo", sendMessage: async () => ({ state: "ok", ids }) }, storage: { sync: area(sync), local: area(local), onChanged: { addListener() {} } } };
    addEventListener("DOMContentLoaded", () => {
      document.querySelector(".friends-panel").style.cssText = "position:fixed;right:0;top:0";
      const n = document.createElement("div"); n.id = "__nuxt"; document.body.append(n);
      const mm = { friends: F.map(([steam_id, name, elo]) => ({ steam_id, name, elo, status: "Accepted" })), friendsLoaded: true, onlinePlayerSteamIds: [], joinedMatchmakingQueues: {}, inviteToLobby() {} };
      n.__vue_app__ = { config: { globalProperties: { $pinia: { _s: new Map([["matchmaking", mm]]), state: { value: { auth: { me: { steam_id: me } }, matchmaking: mm } } } } } };
    });
  }, { F: [[id(1), "Radex", 871], [id(2), "stanly", 524], [id(3), "ervin", 1258], [id(4), "YnoX", 3300], [id(5), "Levii", 1], [id(6), "Levii", 2]], ids: [20, 21].map(id), me: id(9) });
  await page.goto("https://karasu.live/play");
  for (const f of ["page-bridge.js", "model.js", "session.js", "content.js", "steam.js"]) await page.addScriptTag({ path: F(f) });
  await page.waitForTimeout(3500);

  const card = () => page.evaluate(() => { const c = document.querySelector("[data-kee-hc]")?.shadowRoot.querySelector(".c"); if (!c) return null; const r = c.getBoundingClientRect(); return { text: c.innerText.replace(/\s+/g, " "), full: !!c.querySelector(".tiles"), l: r.left, r: r.right, t: r.top, b: r.bottom }; });
  const full = async () => { await page.waitForFunction(() => document.querySelector("[data-kee-hc]")?.shadowRoot.querySelector(".tiles"), null, { timeout: 5000 }).catch(() => {}); await page.waitForTimeout(200); return card(); };
  const away = async () => { await page.mouse.move(20, 740); await page.waitForTimeout(500); };
  const row = (n) => page.locator(".friend-row__main", { hasText: n }).first();
  const beside = (c) => !!c && c.r <= 900 - 342 && c.l >= 0 && c.t >= 0 && c.b <= 760;

  await row("ervin").locator(".friend-row__name").hover();
  let c = await full();
  check("friend row opens a full card", !!c?.full && /1,258 Elo/.test(c.text), c);
  check("beside the panel, not over the rows", beside(c), c);
  check("Steam ID from the page's friend list, no name lookup", names === 0 && asked.has(id(3)), { names, asked: [...asked] });
  await page.screenshot({ path: path.join(__dirname, "friends-hover.png") });
  await page.mouse.move(c ? c.r - 30 : 0, c ? c.t + 60 : 0, { steps: 6 }); await page.waitForTimeout(400);
  check("stays open when the pointer moves into it", !!(await card()));
  await away(); check("closes when the pointer leaves", !(await card()));
  await row("YnoX").hover(); c = await full(); check("last rows keep the card on screen", !!c?.full && beside(c), c);
  await away(); await row("Levii").hover(); await page.waitForTimeout(900); check("no card when two friends share the name", !(await card()));
  await away(); await row("stanly").hover(); await page.mouse.down(); await page.mouse.up(); await page.waitForTimeout(700);
  await row("stanly").locator(".friend-row__avatar").hover(); await page.waitForTimeout(700); check("a click keeps it closed until you leave the row", !(await card()));
  await away(); await row("stanly").hover(); check("and it's back the next time", !!(await full())?.full);
  await away();

  await page.locator("[data-kee-steam-tab]").click();
  const sr = (n) => page.locator("[data-kee-steam] a.rw", { hasText: n });
  await sr("nova").hover();
  const early = await page.waitForFunction(() => document.querySelector("[data-kee-hc]")?.shadowRoot.querySelector(".nm")?.textContent, null, { timeout: 3000 }).then((x) => x.jsonValue(), () => null);
  check("STEAM tab: named from the start", early === "nova", early);
  c = await full();
  check("STEAM tab: full card beside the panel", !!c?.full && /nova 2,210 Elo/.test(c.text) && beside(c), c);
  await page.screenshot({ path: path.join(__dirname, "steam-hover.png") });
  await page.evaluate(() => { const b = document.querySelector("[data-kee-steam]").shadowRoot.querySelector(".bd"); b.style.maxHeight = "60px"; b.scrollTop = 20; });
  await page.waitForTimeout(150); check("STEAM tab: scrolling closes it", !(await card()));
  await browser.close();
  console.log(bad ? `${bad} FAILED` : "ALL PASS");
  process.exit(bad ? 1 : 0);
})();
