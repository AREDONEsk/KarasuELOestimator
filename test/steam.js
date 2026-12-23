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
  const names = await ok.host.locator(".nm").allInnerTexts();
  check("online first, then by Elo, Karasu friends left out", String(names) === "a_very_long_player_name_here,mls,nova,kite", names);
  check("one lookup, one Steam read", ok.asked.length === 6 && (await ok.page.evaluate(() => sent)) === 1, ok.asked);
  check("under Karasu's groups", await ok.page.evaluate(() => document.querySelector(".box").lastElementChild.hasAttribute("data-kee-steam")));
  check("button on top while off", await off.page.evaluate(() => document.querySelector(".party").nextElementSibling.hasAttribute("data-kee-steam")));
  await ok.page.locator(".friends-panel").screenshot({ path: path.join(__dirname, "steam.png") });
  await ok.page.locator("input").fill("NOV"); await ok.page.waitForTimeout(1700);
  check("Karasu's search box filters it", String(await ok.host.locator(".nm").allInnerTexts()) === "nova");
  await ok.page.locator("input").fill(""); await ok.page.waitForTimeout(1700);
  await ok.host.locator(".hd").click(); check("folds", (await ok.host.locator(".rw").count()) === 0);
  await ok.page.evaluate(() => chrome.storage.sync.set({ featSteamFriends: false })); check("back to the button when switched off", (await ok.host.locator(".rw").count()) === 0 && (await ok.host.locator(".go").count()) === 1);
  await ok.page.locator(".friends-panel").screenshot({ path: path.join(__dirname, "steam-button.png") });
  check("asks to sign in to Steam", /Sign in to Steam/.test(await login.host.locator(".em").innerText()));
  check("off: only the button, no requests", (await off.host.locator(".of").innerText()).replace(/\s+/g, " ").trim() === "Show Steam friends ×" && !off.asked.length && (await off.page.evaluate(() => sent)) === 0);
  await off.host.locator(".x").click(); await off.page.waitForTimeout(1700);
  check("button can be hidden for good", (await off.host.count()) === 0 && (await off.page.evaluate(() => chrome.storage.sync.get({}))).steamOfferHidden === true);
  await browser.close();
  console.log(bad ? `${bad} FAILED` : "ALL PASS");
  process.exit(bad ? 1 : 0);
})();
