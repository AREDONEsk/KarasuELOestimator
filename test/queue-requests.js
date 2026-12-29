// How often the queue page asks Karasu for the two big answers (v7.8.7, Miroslav): the newest matches (estimated wait) every
// 5 minutes at most, shared between reloads and tabs; your map history (map preference cards) once, then only after a new
// game that has its rating, or when it's a day old. After a failed answer: not again for 5 minutes.
// Usage: node test/queue-requests.js
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path"), assert = require("assert");
const root = path.join(__dirname, ".."), ME = "76561198082306844", MIN = 60e3;
(async () => {
  const browser = await chromium.launch();
  const open = async (api, mate) => {
    const page = await (await browser.newContext({ viewport: { width: 1480, height: 900 } })).newPage();
    page.on("pageerror", (e) => { throw e; });
    require("./gq-split").install(page);
    let n = { wait: 0, maps: 0, syn: 0 };
    const matches = Array.from({ length: 60 }, (_, i) => ({ created_at: new Date(Date.now() - (i + 1) * 180e3).toISOString(), ended_at: null, lineup_1: { lineup_players: [] }, lineup_2: { lineup_players: [] } }));
    await page.route("https://karasu.live/**", (r) => r.fulfill({ contentType: "text/html", body: fs.readFileSync(path.join(__dirname, "queue.html"), "utf8") }));
    await page.route("https://api.karasu.live/**", (r) => {
      const q = JSON.parse(r.request().postData() || "{}").query || "";
      const kind = /matches\(limit: 60/.test(q) ? "wait" : /v_player_map_wins/.test(q) ? "maps" : / s0: matches\(/.test(q) ? "syn" : null;
      if (kind) n[kind]++;
      if (kind && !api) return r.fulfill({ status: 500, body: "" });
      const map = { name: "de_mirage", label: null };
      r.fulfill({ contentType: "application/json", body: JSON.stringify({ data: kind === "wait" ? { matches } : kind === "maps" ? { w: [{ map }, { map }], l: [{ map }], h: [] } : kind === "syn" ? { s0: [{ winning_lineup_id: "A", lineup_1_id: "A", lineup_2_id: "B", lineup_1: { lineup_players: [{}] } }] }
        : /players\(where: \{ name/.test(q) ? Object.fromEntries(Object.entries(JSON.parse(r.request().postData()).variables).map(([k, v]) => [k.replace("n", "p"), [{ steam_id: v === "AREDONE" ? ME : "76561198000000077" }]])) : {} }) });
    });
    // chrome.storage.local that outlives a reload, with change events.
    await page.addInitScript(([ME, mate]) => {
      window.PARTY = [["AREDONE", 785, true], mate ? ["Kowal", 1415] : null, null, null, null];
      const subs = [], KEY = "test-local", all = () => JSON.parse(localStorage.getItem(KEY) || "{}");
      const get = (data) => (d, cb) => { const x = data(), k = d == null ? Object.keys(x) : typeof d === "string" ? [d] : Object.keys(d); cb({ ...(d && typeof d === "object" ? d : {}), ...Object.fromEntries(k.filter((i) => i in x).map((i) => [i, x[i]])) }); };
      window.__set = (o) => { const x = all(), c = Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { oldValue: x[k], newValue: v }])); localStorage.setItem(KEY, JSON.stringify({ ...x, ...o })); subs.forEach((f) => f(c, "local")); };
      window.__all = all;
      window.chrome = { runtime: { id: "demo" }, storage: { sync: { get: get(() => ({ mySteam: ME, featFancyQueue: true })), set() {}, remove() {} },
        local: { get: get(all), set: (o, cb) => { window.__set(o); cb?.(); }, remove() {} }, onChanged: { addListener: (f) => subs.push(f) } } };
    }, [ME, !!mate]);
    const go = async () => {
      n = { wait: 0, maps: 0, syn: 0 };
      await page.goto("https://karasu.live/play");
      for (const f of ["model.js", "session.js", "share.js", "queue-wait.js", "content.js"]) await page.addScriptTag({ path: path.join(root, f) });
      await page.waitForTimeout(3500);
      return n;
    };
    return { page, go, n: () => n, age: (key, ms) => page.evaluate(([k, ms]) => { const v = window.__all()[k]; v.t -= ms; window.__set({ [k]: v }); }, [key, ms]) };
  };
  const p = await open(true);
  assert.deepEqual(await p.go(), { wait: 1, maps: 1, syn: 0 }, "first visit");
  const cards = () => p.page.evaluate(() => [...document.querySelectorAll("[data-kee-mappref]")].map((x) => x.shadowRoot.querySelector(".top").textContent).join("|"));
  assert.match(await cards(), /67%/);
  assert.deepEqual(await p.go(), { wait: 0, maps: 0, syn: 0 }, "a reload asks for nothing");
  assert.match(await cards(), /67%/, "the kept numbers are drawn");
  await p.age("queueMatches", 4 * MIN);
  assert.deepEqual(await p.go(), { wait: 0, maps: 0, syn: 0 }, "4 minutes later");
  await p.age("queueMatches", 2 * MIN); await p.age("mapPrefs", 6 * 60 * MIN);
  assert.deepEqual(await p.go(), { wait: 1, maps: 0, syn: 0 }, "6 minutes later: only the matches; 6 hours: the map numbers still stand");
  const ses = (...games) => p.page.evaluate(([steam, games]) => window.__set({ sessionCache: { steam, t: Date.now(), games: games.map(([id, h]) => ({ id, h, t: Date.now() - 36e5, win: true, d: 20 })) } }), [ME, games]);
  await ses(["a", 1.1]); await p.page.waitForTimeout(900);
  assert.equal(p.n().maps, 0, "the first session list isn't a new game");
  await ses(["b", null], ["a", 1.1]); await p.page.waitForTimeout(900);
  assert.equal(p.n().maps, 0, "a new game without its rating yet");
  await ses(["b", 1.3], ["a", 1.1]); await p.page.waitForTimeout(900);
  assert.equal(p.n().maps, 1, "a new game");
  await p.page.waitForTimeout(1500); assert.equal(p.n().maps, 1, "once");
  await p.age("mapPrefs", 25 * 60 * MIN);
  assert.equal((await p.go()).maps, 1, "a day old");

  // Teammate synergy: kept across reloads, asked again only after a new game.
  const syn = await open(true, true);
  assert.equal((await syn.go()).syn, 1, "synergy, first visit");
  assert.equal((await syn.go()).syn, 0, "synergy after a reload");
  const s2 = (id) => syn.page.evaluate(([steam, id]) => window.__set({ sessionCache: { steam, t: Date.now(), games: [{ id, h: 1, t: Date.now() - 36e5, win: true, d: 20 }] } }), [ME, id]);
  await s2("a"); await syn.page.waitForTimeout(4000); assert.equal(syn.n().syn, 0, "the first session list isn't a new game");
  await s2("b"); await syn.page.waitForTimeout(4000); assert.equal(syn.n().syn, 1, "synergy after a new game");

  const down = await open(false);
  await down.go(); await down.page.waitForTimeout(20000); // the wait row looks again every 15 s
  assert.deepEqual(down.n(), { wait: 1, maps: 1, syn: 0 }, "Karasu down: one try each");
  await browser.close();
  console.log("ok");
})().catch((e) => { console.error(e); process.exit(1); });
