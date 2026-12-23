// Steam friends section (steam.js, background.js, popup switch) with Steam, Karasu's API and store faked.
// Saves test/steam.png. Usage: node test/steam.js
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path"), vm = require("vm");
const F = (n) => path.join(__dirname, "..", n);
let bad = 0;
const check = (name, ok, got) => { if (!ok) bad++; console.log(ok ? "PASS" : "FAIL", name, ok ? "" : JSON.stringify(got)); };
const id = (i) => "765611980000000" + String(i).padStart(2, "0");

async function background(sync, granted, answer) {
  let calls = 0; const listen = [], ev = { addListener() {} };
  vm.runInNewContext(fs.readFileSync(F("background.js"), "utf8"), { Date, fetch: async () => { calls++; return answer; },
    chrome: { runtime: { onMessage: { addListener: (f) => listen.push(f) } }, storage: { sync: { get: async (d) => ({ ...d, ...sync }) }, local: {} },
      permissions: { contains: async () => granted, onAdded: ev, onRemoved: ev } } });
  const r = await new Promise((res) => listen.forEach((f) => f({ type: "kee-steam-friends" }, { tab: { id: 1 } }, res)));
  return { ...r, calls };
}
const steam = (json, extra) => ({ ok: true, status: 200, url: "https://steamcommunity.com/textfilter/ajaxgetfriendslist", json: async () => json, ...extra });
(async () => {
  const list = { success: 1, friendslist: { friends: [{ ulfriendid: id(1), efriendrelationship: 3 }, { ulfriendid: id(2), efriendrelationship: 2 }] } };
  let r = await background({}, true, steam(list)); check("switch off: Steam not contacted", r.state === "off" && !r.calls, r);
  r = await background({ featSteamFriends: true }, false, steam(list)); check("no access: Steam not contacted", r.state === "off" && !r.calls, r);
  r = await background({ featSteamFriends: true }, true, steam(list)); check("accepted friends only", r.state === "ok" && String(r.ids) === id(1), r);
  r = await background({ featSteamFriends: true }, true, steam(null, { url: "https://steamcommunity.com/login/home/" })); check("signed out of Steam", r.state === "login", r);
  r = await background({ featSteamFriends: true }, true, steam({ success: 21 })); check("no Steam friends", r.state === "ok" && !r.ids.length, r);

  const browser = await chromium.launch();
  const open = async (state) => {
    const page = await browser.newPage({ viewport: { width: 1000, height: 900 }, deviceScaleFactor: 2 });
    page.on("pageerror", (e) => { bad++; console.error("page error:", e.message); });
    const asked = [];
    await page.route("https://karasu.live/**", (x) => x.fulfill({ contentType: "text/html", body: fs.readFileSync(path.join(__dirname, "friends-panel.html"), "utf8") }));
    await page.route("https://api.karasu.live/**", (x) => {
      const s = JSON.parse(x.request().postData()).variables.s; asked.push(...s);
      const P = [[id(1), "stanly", 524], [id(20), "kite", 1740], [id(21), "nova", 2210], [id(22), "a_very_long_player_name_here", 905], [id(23), "mls", 3150]];
      x.fulfill({ contentType: "application/json", body: JSON.stringify({ data: { players: P.filter((p) => s.includes(p[0])).map(([steam_id, name, e]) => ({ steam_id, name, avatar_url: null, elo: { competitive: e } })) } }) });
    });
    await page.addInitScript(({ state, ids, id1, id22, me }) => {
      const subs = [], sync = { featSteamFriends: state !== "off" }, local = {}; window.sent = 0;
      const area = (d, n) => ({ get: (q, cb) => { const v = typeof q === "string" ? (q in d ? { [q]: d[q] } : {}) : { ...q, ...d }; if (cb) cb(v); return Promise.resolve(v); },
        set: async (o) => { Object.assign(d, o); subs.forEach((f) => f(Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { newValue: v }])), n)); } });
      window.chrome = { runtime: { id: "demo", sendMessage: async () => { window.sent++; return state === "ok" ? { state, ids } : { state }; } },
        storage: { sync: area(sync, "sync"), local: area(local, "local"), onChanged: { addListener: (f) => subs.push(f) } } };
      addEventListener("DOMContentLoaded", () => { const n = document.createElement("div"); n.id = "__nuxt"; document.body.append(n);
        const mm = { friends: [{ steam_id: id1, name: "stanly", status: "Accepted" }], friendsLoaded: true, onlinePlayerSteamIds: [id22], joinedMatchmakingQueues: {}, inviteToLobby() {} };
        n.__vue_app__ = { config: { globalProperties: { $pinia: { _s: new Map([["matchmaking", mm]]), state: { value: { auth: { me: { steam_id: me } }, matchmaking: mm } } } } } }; });
    }, { state, ids: [1, 20, 21, 22, 23, 30].map(id), id1: id(1), id22: id(22), me: id(9) });
    await page.goto("https://karasu.live/play");
    for (const f of ["page-bridge.js", "model.js", "steam.js"]) await page.addScriptTag({ path: F(f) });
    await page.waitForTimeout(3600);
    return { page, asked, host: page.locator("[data-kee-steam]") };
  };
  const [ok, login, off] = await Promise.all(["ok", "login", "off"].map(open));
  const tab = (o) => o.page.locator("[data-kee-steam-tab]"), shown = (o, q) => o.page.locator(q).isVisible();
  check("tab with online count", (await tab(ok).innerText()).replace(/\s+/g, " ").trim() === "STEAM 1/4", await tab(ok).innerText());
  check("between Friends and Find players", (await ok.page.locator("[role=tablist] [role=tab]").allInnerTexts()).map((t) => t.split(/\s/)[0]).join() === "Friends,STEAM,Find");
  check("Karasu's list until it's clicked", await shown(ok, "#pf") && !(await ok.host.isVisible()));
  await tab(ok).click();
  check("click shows ours, hides Karasu's", !(await shown(ok, "#pf")) && await ok.host.isVisible());
  const names = () => ok.host.locator(".nm").allInnerTexts();
  check("online first, then by Elo, Karasu friends left out", String(await names()) === "a_very_long_player_name_here,mls,nova,kite", await names());
  check("one lookup, one Steam read", ok.asked.length === 6 && (await ok.page.evaluate(() => sent)) === 1, ok.asked);
  await ok.page.locator(".friends-panel").screenshot({ path: path.join(__dirname, "steam.png") });
  await ok.host.locator("input").pressSequentially("NOV"); check("its search box, focus kept", String(await names()) === "nova", await names());
  await ok.host.locator("input").fill(""); await ok.host.locator(".hd").last().click(); check("groups fold", (await names()).length === 1);
  await ok.page.locator(".tb", { hasText: "Find" }).first().click(); check("Find players works", await shown(ok, "#pp") && !(await ok.host.isVisible()));
  await tab(ok).click(); await ok.page.locator(".tb", { hasText: "Find" }).first().click(); check("back to the tab Karasu still has active", await shown(ok, "#pp") && !(await ok.host.isVisible()));
  await tab(ok).click(); await ok.page.evaluate(() => chrome.storage.sync.set({ featSteamFriends: false }));
  check("back to the button when switched off", (await ok.host.locator(".rw").count()) === 0 && (await ok.host.locator(".go").count()) === 1);
  await ok.page.locator(".friends-panel").screenshot({ path: path.join(__dirname, "steam-button.png") });
  await tab(login).click(); check("asks to sign in to Steam", /Sign in to Steam/.test(await login.host.locator(".em").innerText()));
  await tab(off).click(); check("off: only the button, no requests", (await off.host.locator(".go").count()) === 1 && !off.asked.length && (await off.page.evaluate(() => sent)) === 0);
  await off.host.locator(".lk").click(); await off.page.waitForTimeout(1700);
  check("tab can be hidden for good", (await tab(off).count()) === 0 && await shown(off, "#pf") && (await off.page.evaluate(() => chrome.storage.sync.get({}))).steamOfferHidden === true);

  // Level and Elo on Karasu's own friend rows (content.js), from the page's friend list, without asking the API.
  const p = await browser.newPage({ viewport: { width: 700, height: 720 }, deviceScaleFactor: 2 }); let api = 0;
  p.on("pageerror", (e) => { bad++; console.error("page error:", e.message); });
  await p.route("https://karasu.live/**", (x) => x.fulfill({ contentType: "text/html", body: fs.readFileSync(path.join(__dirname, "friends-panel.html"), "utf8") }));
  await p.route("https://api.karasu.live/**", (x) => { if (/friend|players\(/.test(x.request().postData() || "")) api++; x.fulfill({ contentType: "application/json", body: '{"data":{}}' }); });
  await p.addInitScript(() => {
    const area = { get: (d, cb) => cb({ ...d }), set() {} };
    window.chrome = { runtime: { id: "demo" }, storage: { sync: area, local: area, onChanged: { addListener() {} } } };
    addEventListener("DOMContentLoaded", () => { const n = document.createElement("div"); n.id = "__nuxt"; document.body.append(n);
      const mm = { friends: [["Radex", 871], ["stanly", { competitive: 524 }], ["ervin", 1258], ["YnoX", 3300], ["Levii", 1], ["Levii", 2]].map(([name, elo]) => ({ name, elo })) };
      n.__vue_app__ = { config: { globalProperties: { $pinia: { _s: new Map([["matchmaking", mm]]), state: { value: { matchmaking: mm } } } } } }; });
  });
  await p.goto("https://karasu.live/play");
  for (const f of ["page-bridge.js", "model.js", "session.js", "content.js"]) await p.addScriptTag({ path: F(f) });
  await p.waitForTimeout(3000);
  const elos = await p.evaluate(() => [...document.querySelectorAll(".friend-row")].map((r) => r.querySelector(".friend-row__name").textContent + " " + (r.querySelector("[data-kee-friend=elo]")?.shadowRoot.querySelector("b").textContent || "-")));
  check("Elo on every friend, none where the name is ambiguous", String(elos) === "Radex 871,stanly 524,ervin 1258,YnoX 3300,Levii -", elos);
  const rights = await p.evaluate(() => [...new Set([...document.querySelectorAll("[data-kee-friend=elo]")].map((e) => Math.round(e.getBoundingClientRect().right)))]);
  check("Elo lined up on every row", rights.length === 1, rights);
  check("no API request for it", api === 0, api);
  await p.locator(".friends-panel").screenshot({ path: path.join(__dirname, "friends-elo.png") });
  await browser.close();
  console.log(bad ? `${bad} FAILED` : "ALL PASS");
  process.exit(bad ? 1 : 0);
})();
