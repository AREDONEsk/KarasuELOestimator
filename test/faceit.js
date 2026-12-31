// FACEIT Elo on match rows (v9.0.2): the real faceit.js runs in Node with a stand-in for FACEIT, wired to the page's messages.
// Usage: node test/faceit.js   Saves test/faceit.png.
const vm = require("vm"), fs = require("fs"), path = require("path"), assert = require("assert");
const kit = require("./kit"), { MATCH, NAMES, steamOf } = kit;
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
function worker(net, store = {}) {
  const on = {}, ev = (n) => ({ addListener: (f) => { on[n] = f; } }), asked = [];
  const src = fs.readFileSync(path.join(kit.root, "faceit.js"), "utf8").replace(/const KEY = "[^"]*"/, 'const KEY = "fc-test-key"');
  const chrome = { storage: { local: { get: async (d) => ({ ...d, ...JSON.parse(JSON.stringify(store)) }), set: async (o) => { Object.assign(store, JSON.parse(JSON.stringify(o))); } }, onChanged: ev("changed") },
    runtime: { onMessage: ev("msg"), onInstalled: ev("inst"), onStartup: ev("start") } };
  vm.runInNewContext(src, { chrome, setTimeout, AbortSignal, Date, console, fetch: async (url, o) => {
    assert.equal(o.headers.authorization, "Bearer fc-test-key"); assert.equal(o.credentials, "omit");
    const u = new URL(url); assert.equal(u.origin + u.pathname, "https://open.faceit.com/data/v4/players"); assert.equal(u.searchParams.get("game"), "cs2");
    const id = u.searchParams.get("game_player_id"); asked.push(id);
    const [status, body, headers = {}] = net(id);
    return { ok: status === 200, status, headers: new Headers(headers), json: async () => body };
  } });
  return { asked, store, on, send: (ids) => new Promise((ok) => { if (on.msg({ type: "kee-faceit", ids }, { tab: { id: 1 } }, ok) !== true) ok(null); }) };
}
const ELO = [2410, 1415, 3120, 980, null, 1890, 2050, 1200, 2750, 1601];
const net = (id) => { const i = NAMES.findIndex((n) => steamOf(n) === id), e = ELO[i]; return e ? [200, { nickname: `${NAMES[i]}_fc`, games: { cs2: { faceit_elo: e, skill_level: e > 2000 ? 10 : e > 1500 ? 8 : 4 } } }] : [404, {}]; };
(async () => {
  const id = (n) => `7656119800000${String(1000 + n)}`, some = (n) => Array.from({ length: n }, (_, i) => id(i));
  // The worker alone.
  let a = worker(() => [429, {}, { "retry-after": "120" }]);
  assert.equal(Object.keys((await a.send(some(10))).got).length, 0);
  assert.ok(a.asked.length <= 5, "stops asking once FACEIT says it is too much");
  const n = a.asked.length; await a.send(some(3)); assert.equal(a.asked.length, n, "and waits");
  a = worker(() => [404, {}]);
  await Promise.all([a.send(some(10)), a.send(some(10))]);
  assert.equal(a.asked.length, 10, "two tabs, one request a player");
  await a.send(["1", "javascript", id(1)]); assert.equal(a.asked.length, 10, "only Steam IDs, kept answers");
  for (let i = 1; i < 40; i++) await a.send(Array.from({ length: 10 }, (_, k) => id(i * 10 + k)));
  assert.equal(a.asked.length, 300, "at most 300 an hour");
  await wait(400); const b = worker(() => [404, {}], { ...a.store, faceitLog: [] });
  assert.equal((await b.send([id(1)])).got[id(1)].none, true); assert.equal(b.asked.length, 0, "kept over a restart of the worker");

  // In the match room.
  const w = worker(net), t = await kit.open({ pages: (p) => (p.startsWith("/matches/") ? kit.html("match-finished.html") : null), scale: 2 });
  await t.page.exposeFunction("__fc", (ids) => w.send(ids));
  await t.page.addInitScript(() => { const c = window.chrome; c.runtime.sendMessage = (m, cb) => { if (m.type === "kee-faceit") window.__fc(m.ids).then(cb); else cb?.({}); }; });
  const look = () => t.page.evaluate(() => Object.fromEntries([...document.querySelectorAll('[data-kee-row="fc"]')].map((x) => [(x.closest("li") || x.closest(".match-overview__player")).querySelector(".match-overview__player-name").textContent.trim(), x.shadowRoot.querySelector(".el, .none").textContent])));
  await t.go(`/matches/${MATCH}`, 3500);
  assert.deepEqual(await look(), Object.fromEntries(NAMES.map((x, i) => [x, ELO[i] ? ELO[i].toLocaleString("en-US") : "–"])));
  assert.equal(w.asked.length, 10, "ten players, ten requests");
  assert.deepEqual(t.wrong, []);
  await t.page.screenshot({ path: path.join(__dirname, "faceit.png") });
  await t.go(`/matches/${MATCH}`, 2500);
  assert.equal(Object.keys(await look()).length, 10); assert.equal(w.asked.length, 10, "nothing asked again");
  await t.page.evaluate(() => window.__set("sync", { featFaceit: false })); await t.page.waitForTimeout(700);
  assert.deepEqual(await look(), {}, "switched off");
  assert.deepEqual(t.errors, []);
  await t.browser.close();
  console.log("PASS");
})().catch((e) => { console.error(e); process.exit(1); });
