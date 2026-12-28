// Saved parties on the queue page (parties.js + page-bridge.js), with Karasu's store faked: saves a party from the
// current one, edits, invites, checks who was invited and what the button says. Saves test/parties-{old,fancy,dialog}.png.
// Usage: node test/parties.js
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path");
const F = (n) => path.join(__dirname, "..", n);
let bad = 0;
const check = (name, ok, got) => { if (!ok) bad++; console.log(ok ? "PASS" : "FAIL", name, ok ? "" : JSON.stringify(got)); };
(async () => {
  const browser = await chromium.launch();
  for (const fancy of [false, true]) {
    const page = await browser.newPage({ viewport: { width: 1536, height: 791 }, deviceScaleFactor: 2 });
    page.on("pageerror", (e) => { bad++; console.error("page error:", e.message); });
    await page.addInitScript((fancy) => {
      const id = (i) => "7656119800000000" + i, data = { featFancyQueue: fancy, featSavedParties: true }, subs = [];
      window.PARTY = [null, null, ["AREDONE", 942, true], null, null];
      const names = ["Kowal", "vex", "mls", "a_very_long_player_name", "nova", "kite"];
      window.store = { onlinePlayerSteamIds: [id(1), id(2), id(4)], friendsLoaded: true, joinedMatchmakingQueues: {}, currentLobby: null, calls: [],
        friends: names.map((name, i) => ({ steam_id: id(i + 1), name, status: i === 5 ? "Pending" : "Accepted", avatar_url: null })),
        async inviteToLobby(s) {
          this.calls.push(s); await new Promise((r) => setTimeout(r, 50));
          if (s === window.refuse) throw new Error("no");
          this.currentLobby ||= { players: [{ status: "Accepted", player: { steam_id: id(9), name: "AREDONE" } }] };
          this.currentLobby.players.push({ status: "Invited", player: this.friends.find((f) => f.steam_id === s) });
        } };
      window.chrome = { runtime: { id: "demo" }, storage: {
        sync: { get: (d, cb) => cb({ ...d, ...data }), set: (o) => { Object.assign(data, o); window.saved = data; subs.forEach((f) => f(Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { newValue: v }])), "sync")); } },
        local: { get: (d, cb) => cb({ ...d }), set() {} }, onChanged: { addListener: (f) => subs.push(f) } } };
      window.wire = () => { const n = document.createElement("div"); n.id = "__nuxt"; document.body.append(n);
        n.__vue_app__ = { config: { globalProperties: { $pinia: { _s: new Map([["matchmaking", window.store]]), state: { value: { auth: { me: { steam_id: id(9), name: "AREDONE" } }, matchmaking: window.store } } } } } }; };
    }, fancy);
    await page.route("https://karasu.live/**", (r) => r.fulfill({ contentType: "text/html", body: fs.readFileSync(path.join(__dirname, "queue.html"), "utf8") }));
    await page.route("https://api.karasu.live/**", (r) => r.fulfill({ contentType: "application/json", body: '{"data":{}}' }));
    await page.goto("https://karasu.live/play");
    await page.evaluate(() => window.wire());
    for (const f of ["page-bridge.js", "model.js", "session.js", "content.js", "parties.js"]) await page.addScriptTag({ path: F(f) });
    const tag = fancy ? "fancy: " : "old: ";
    const host = page.locator("[data-kee-parties]");
    await host.locator(".add").click();
    check(tag + "friends listed, pending one left out", (await host.locator(".fr").count()) === 5, await host.locator(".fr").allInnerTexts());
    check(tag + "nothing picked: can't save", await host.locator(".ok").isDisabled());
    for (const n of ["Kowal", "vex", "mls"]) await host.locator(".fr", { hasText: n }).click();
    await host.locator("input[type=text]").first().fill("Friday stack");
    if (fancy) await page.screenshot({ path: path.join(__dirname, "parties-dialog.png") });
    await host.locator(".ok").click();
    const saved = await page.evaluate(() => window.saved.savedParties);
    check(tag + "saved", saved.length === 1 && saved[0].name === "Friday stack" && saved[0].p.length === 3, saved);
    check(tag + "shows who is online", /2\/3 online/.test(await host.locator(".go").innerText()), await host.locator(".go").innerText());
    await host.locator(".go").click();
    await page.waitForTimeout(500);
    check(tag + "invites only those online", String(await page.evaluate(() => store.calls.map((x) => x.at(-1)))) === "1,2", await page.evaluate(() => store.calls));
    check(tag + "result on the button", /2 invited, 1 offline/.test(await host.locator(".go").innerText()), await host.locator(".go").innerText());
    await host.locator(".go").click(); await page.waitForTimeout(200);
    check(tag + "no second invite", (await page.evaluate(() => store.calls.length)) === 2);
    // A new party starts with the people in yours; a refused invite is said so.
    await host.locator(".add").click();
    check(tag + "starts from your party", (await host.locator(".fr input:checked").count()) === 2);
    await host.locator(".fr", { hasText: "Kowal" }).click(); await host.locator(".fr", { hasText: "vex" }).click();
    await host.locator(".fr", { hasText: "a_very" }).click(); await host.locator(".ok").click();
    await page.evaluate(() => { window.refuse = "76561198000000004"; });
    await host.locator(".go").nth(1).click(); await page.waitForTimeout(500);
    check(tag + "refused invite", /1 failed/.test(await host.locator(".go").nth(1).innerText()), await host.locator(".go").nth(1).innerText());
    // Searching: no invites. Full: five saved, no more adding.
    await page.evaluate(() => { store.joinedMatchmakingQueues = { details: {} }; }); await page.waitForTimeout(3800);
    check(tag + "locked while searching", await host.locator(".go").first().isDisabled());
    await page.evaluate(() => { store.joinedMatchmakingQueues = {}; store.currentLobby = null;
      const p = window.saved.savedParties; chrome.storage.sync.set({ savedParties: [...p, { id: "c", name: "Wingman", p: [p[0].p[1]] }, { id: "d", name: "Full five", p: [...p[0].p, p[1].p[0]] }, { id: "e", name: "Sunday", p: [p[0].p[2]] }] }); });
    await page.waitForTimeout(6500);
    check(tag + "five is the limit", (await host.locator(".go").count()) === 5 && !(await host.locator(".add").count()));
    await page.evaluate(() => { document.querySelectorAll("[data-kee-parties]")[0].id = "pp"; });
    const box = await page.evaluate(() => { const r = (q) => document.querySelector(q).getBoundingClientRect(); return { row: r("#pp").height, end: r("#pp").bottom, cards: Math.min(...[...document.querySelectorAll(".party-slots > div")].map((x) => x.getBoundingClientRect().top)), queue: r(".queue-play-button").bottom }; });
    check(tag + "one line, above the cards" + (fancy ? ", Queue on screen" : ""), box.row < 50 && box.end <= box.cards && (!fancy || box.queue < 791), box);
    await page.screenshot({ path: path.join(__dirname, `parties-${fancy ? "fancy" : "old"}.png`) });
    await host.locator(".ed").first().click(); await host.locator(".del").click(); await host.locator(".del").click();
    check(tag + "deleted", (await page.evaluate(() => window.saved.savedParties.length)) === 4);
    await page.evaluate(() => chrome.storage.sync.set({ featSavedParties: false })); await page.waitForTimeout(500);
    check(tag + "switched off: row gone, parties kept", !(await host.count()) && (await page.evaluate(() => window.saved.savedParties.length)) === 4);
    await page.evaluate(() => chrome.storage.sync.set({ featSavedParties: true })); await host.locator(".go").first().waitFor({ timeout: 3000 });
    check(tag + "switched on again", (await host.locator(".go").count()) === 4);
    await page.close();
  }
  await browser.close();
  process.exit(bad ? 1 : 0);
})();
