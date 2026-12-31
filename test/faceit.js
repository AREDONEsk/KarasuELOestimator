// FACEIT Elo on match rows (v9.0.2): faceit.js alone in Node with a stand-in for FACEIT, then on the match page.
// Usage: node test/faceit.js   Saves test/faceit.png.
const vm = require("vm"), fs = require("fs"), path = require("path"), assert = require("assert");
const kit = require("./kit"), { MATCH, NAMES, steamOf } = kit;
const FC = "fc-test-key", source = (key = FC) => fs.readFileSync(path.join(kit.root, "faceit.js"), "utf8").replace(/const KEY = "[^"]*"/, `const KEY = "${key}"`);
// tabs: that many copies share one storage and one lock, like open karasu.live tabs.
function open(net, store = {}, key = FC) {
  const asked = [], copy = (x) => JSON.parse(JSON.stringify(x));
  let last = Promise.resolve();
  const locks = { request: (_, f) => (last = last.then(f)) };
  const chrome = { runtime: { id: "x" }, storage: { local: { get: (d, cb) => setTimeout(() => cb({ ...d, ...copy(store) })), set: (o, cb) => { Object.assign(store, copy(o)); setTimeout(cb); } } } };
  const fetch = async (url, o) => {
    assert.equal(o.headers.authorization, `Bearer ${key}`); assert.equal(o.credentials, "omit");
    const u = new URL(url); assert.equal(u.origin + u.pathname, "https://open.faceit.com/data/v4/players"); assert.equal(u.searchParams.get("game"), "cs2");
    const id = u.searchParams.get("game_player_id"), [status, body, headers = {}] = net(id); asked.push(id);
    return { ok: status === 200, status, headers: new Headers(headers), json: async () => body };
  };
  const tab = () => { const c = vm.createContext({ chrome, setTimeout, AbortSignal, Date, navigator: { locks }, fetch }); vm.runInContext(source(key), c); return c.KeeFaceit; };
  return { asked, store, tab };
}
const ELO = [2410, 1415, 3120, 980, null, 1890, 2050, 1200, 2750, 1601];
const net = (id) => { const i = NAMES.findIndex((n) => steamOf(n) === id), e = ELO[i]; return e ? [200, { nickname: `${NAMES[i]}_fc`, games: { cs2: { faceit_elo: e, skill_level: e > 2000 ? 10 : e > 1500 ? 8 : 4 } } }] : [404, {}]; };
(async () => {
  const id = (n) => `7656119800000${String(1000 + n)}`, some = (n, from = 0) => Array.from({ length: n }, (_, i) => id(from + i)), none = () => [404, {}];
  let a = open(() => [429, {}, { "retry-after": "120" }]), t = a.tab();
  assert.equal(Object.keys(await t.get(some(10))).length, 0);
  const n = a.asked.length; assert.ok(n <= 5, "stops asking once FACEIT says it is too much");
  await t.get(some(3)); assert.equal(a.asked.length, n, "and waits");
  const refused = open(() => [403, {}]); await refused.tab().get(some(1)); const other = open(none, refused.store, "another-key"); await other.tab().get(some(1)); assert.equal(other.asked.length, 1, "a new key isn't held back by the old one's refusal");
  a = open(none); const two = [a.tab(), a.tab()];
  await Promise.all(two.map((x) => x.get(some(10)))); assert.equal(a.asked.length, 10, "two tabs, one request a player");
  await two[0].get(["1", "javascript", id(1)]); assert.equal(a.asked.length, 10, "only Steam IDs, kept answers");
  for (let i = 1; i < 40; i++) await two[0].get(some(10, i * 10)); assert.equal(a.asked.length, 300, "at most 300 an hour");
  a = open(none, { faceitSeen: { [id(1)]: { none: true, t: Date.now() - 7 * 3600e3 }, [id(2)]: { none: true, t: Date.now() - 25 * 3600e3 } } });
  await a.tab().get([id(1)]); assert.equal(a.asked.length, 1, "asked again after 6 hours"); assert.ok(!(id(2) in a.store.faceitSeen), "gone after a day");
  a = open(none, {}, ""); await a.tab().get(some(3)); assert.equal(a.asked.length, 0, "no key, no request");

  // In the match room.
  const { page, go, wrong, errors, browser } = await kit.open({ pages: (p) => (p.startsWith("/matches/") ? kit.html("match-finished.html") : null), scale: 2 }), asked = [];
  await page.route("https://open.faceit.com/**", (r) => {
    const q = r.request(), cors = { "access-control-allow-origin": "https://karasu.live", "access-control-allow-headers": "Authorization" };
    if (q.method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
    const s = new URL(q.url()).searchParams.get("game_player_id"), [status, body] = net(s); asked.push(s);
    r.fulfill({ status, headers: cors, contentType: "application/json", body: JSON.stringify(body) });
  });
  const add = page.addScriptTag.bind(page); page.addScriptTag = (o) => add(o.path?.endsWith("faceit.js") ? { content: source() } : o);
  const look = () => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('[data-kee-row="fc"]')].map((x) => [(x.closest("li") || x.closest(".match-overview__player")).querySelector(".match-overview__player-name").textContent.trim(), x.shadowRoot.querySelector(".el, .none").textContent])));
  await go(`/matches/${MATCH}`, 3500);
  assert.deepEqual(await look(), Object.fromEntries(NAMES.map((x, i) => [x, ELO[i] ? ELO[i].toLocaleString("en-US") : "–"])));
  assert.equal(asked.length, 10, "ten players, ten requests"); assert.deepEqual(wrong, []);
  await page.screenshot({ path: path.join(__dirname, "faceit.png") });
  await go(`/matches/${MATCH}`, 2500);
  assert.equal(Object.keys(await look()).length, 10); assert.equal(asked.length, 10, "nothing asked again");
  await page.evaluate(() => window.__set("sync", { featFaceit: false })); await page.waitForTimeout(700);
  assert.deepEqual(await look(), {}, "switched off"); assert.deepEqual(errors, []);
  await browser.close();
  console.log("PASS");
})().catch((e) => { console.error(e); process.exit(1); });
