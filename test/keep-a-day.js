// Karasu's rule (v9.0.0): what the API said is kept 24 hours at most, your own numbers too. Runs background.js with old and new
// entries, then the queue page with a day-old last result. Usage: node test/keep-a-day.js
const assert = require("assert"), fs = require("fs"), path = require("path"), vm = require("vm"), kit = require("./kit");
const now = Date.now(), H = 3600e3;
async function tidy(store) {
  const on = {}, ev = (n) => ({ addListener: (f) => (on[n] ||= []).push(f) });
  const area = { get: async () => ({ ...store }), set: async (o) => Object.assign(store, o), remove: async (k) => [].concat(k).forEach((x) => delete store[x]) };
  vm.runInNewContext(fs.readFileSync(path.join(kit.root, "background.js"), "utf8"), { Date, Object, console, chrome: { runtime: { onInstalled: ev("in"), onStartup: ev("start"), onMessage: ev("msg"), getURL: (x) => x }, tabs: {}, windows: {}, storage: { local: area, sync: area } } });
  on.start.forEach((f) => f());
  await new Promise((r) => setTimeout(r, 50));
  return Object.keys(store).sort().join();
}
(async () => {
  const at = (h) => ({ at: now - h * H }), all = (h) => ({ lastResult: at(h), myRank: at(h), xpMine: at(h), liveMatch: at(h), obsKey: "k", ultEver: { 1: true } });
  assert.equal(await tidy(all(25)), "obsKey,ultEver");
  assert.equal(await tidy(all(2)), "lastResult,liveMatch,myRank,obsKey,ultEver,xpMine");
  assert.equal(await tidy({ ...all(2), liveMatch: null, xpMine: { lv: 3 } }), "lastResult,liveMatch,myRank,obsKey,ultEver", "no time on it: old");
  // A place and an XP level from the day before yesterday don't come back in a new game's result.
  const old = { steam: kit.ME, elo: 1000, g: 900, at: now - 30 * H };
  const t = await kit.open({ pages: () => kit.html("queue.html"), w: kit.world({ status: 500 }), local: { obsKey: kit.KEY, myRank: old, xpMine: { steam: kit.ME, lv: 149, y: new Date().getFullYear(), xp: 1, at: now - 30 * H } } });
  await t.go("/play", 1500);
  await t.page.evaluate(() => { const g = (id, pre, d) => ({ id, t: Date.now() - (id === "b" ? 40 : 90) * 6e4, win: true, tie: false, d, pre, post: pre + d, pm: 1, k: 20, x: 10, m: "Mirage" }), s = (games) => ({ sessionCache: { steam: "76561198082306844", t: Date.now(), games, mult: 1 } });
    window.__set("local", s([g("a", 1000, 20)])); setTimeout(() => window.__set("local", s([g("b", 1020, 21), g("a", 1000, 20)])), 300); });
  await t.page.waitForTimeout(1200);
  const r = await t.page.evaluate(() => window.__all("local").lastResult);
  assert.ok(r, "a new result was noticed"); assert.equal(r.to, 1041);
  assert.ok(r.gf == null, `no place from two days ago (${r.gf})`); assert.ok(r.xf == null, `no XP level from two days ago (${r.xf})`);
  await t.browser.close();
  console.log("PASS");
})().catch((e) => { console.error("FAIL", e.message); process.exit(1); });
