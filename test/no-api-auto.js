// No API mode turning itself on (v7.8.9, noapi.js): only after 5 bad answers in a row over 2+ minutes, not for a rate limit, one
// odd failure or this computer's own connection; then one test request a day for all tabs, and off at the first
// good answer. Switched on by hand it never tests. Usage: node test/no-api-auto.js   Saves test/no-api-auto.png.
const { chromium } = require("playwright");
const path = require("path"), assert = require("assert");
const root = path.join(__dirname, ".."), MIN = 60e3, DAY = 24 * 60 * MIN;
(async () => {
  const browser = await chromium.launch();
  const KEY = { obsKey: "test-key-test-key-test-key" };
  const open = async (local = {}, sync = {}) => {
    const ctx = await browser.newContext({ viewport: { width: 900, height: 500 }, deviceScaleFactor: 2 });
    const w = { mode: "ok", site: true, n: 0 };
    await ctx.route("**/*", (r) => {
      const u = new URL(r.request().url()), cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
      if (u.hostname !== "api.karasu.live") return u.pathname === "/robots.txt" && !w.site ? r.abort() : r.fulfill({ contentType: "text/html", body: "<body style='background:#000'>" });
      if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
      w.n++;
      if (w.mode === "down") return r.abort();
      r.fulfill({ status: { ok: 200, 500: 500, 403: 403, 429: 429 }[w.mode], headers: cors, contentType: "application/json", body: "{}" });
    });
    const page = await ctx.newPage();
    page.on("pageerror", (e) => { throw e; });
    await page.clock.install({ time: new Date("2026-12-29T12:00:00Z") });
    await page.addInitScript(([local, sync]) => {
      Object.defineProperty(navigator, "onLine", { get: () => true }); // the test runs without a network
      const subs = [], mem = { sync, local }, area = (a) => ({ get: (d, cb) => setTimeout(() => cb({ ...d, ...Object.fromEntries(Object.keys(d).filter((k) => k in mem[a]).map((k) => [k, mem[a][k]])) }), 0),
        set: (o) => { const c = Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { oldValue: mem[a][k], newValue: v }])); Object.assign(mem[a], o); setTimeout(() => subs.forEach((f) => f(c, a)), 0); } });
      window.__mem = mem;
      window.chrome = { runtime: { id: "x" }, storage: { sync: area("sync"), local: area("local"), onChanged: { addListener: (f) => subs.push(f) } } };
    }, [{ ...KEY, ...local }, sync]);
    await page.goto("https://karasu.live/x");
    await page.addScriptTag({ path: path.join(root, "noapi.js") });
    await page.clock.runFor(100);
    const ask = async () => { const r = await page.evaluate(() => fetch("https://api.karasu.live/public/v1/me").then((x) => x.status, (e) => e.message)); await page.waitForTimeout(80); return r; };
    const box = () => page.evaluate(() => document.querySelector("[data-kee-noapi]")?.shadowRoot.querySelector(".b").innerText.replace(/\s+/g, " ") || null);
    const pass = async (ms) => { await page.clock.fastForward(ms); await page.clock.runFor(200); await page.waitForTimeout(150); await page.clock.runFor(200); };
    return { page, w, ask, box, pass, on: () => page.evaluate(() => KeeNoApi.on) };
  };
  const fail = async (p, mode, k = 6) => { p.w.mode = mode; for (let i = 0; i < k; i++) { await p.ask(); await p.pass(40e3); } };

  for (const mode of ["500", "down"]) { const p = await open(); await fail(p, mode); assert.equal(await p.on(), true, `${mode}: on`); }
  let p = await open(); await fail(p, "403", 12); assert.equal(await p.on(), false, "a refused key is not an outage (api.js notes it)");
  p = await open(); await fail(p, "429", 12); assert.equal(await p.on(), false, "rate limited: not on");
  p = await open(); p.w.mode = "500"; for (let i = 0; i < 12; i++) await p.ask(); assert.equal(await p.on(), false, "many failures within seconds: not yet");
  p = await open(); await fail(p, "500", 4); p.w.mode = "ok"; await p.ask(); await fail(p, "500", 4); assert.equal(await p.on(), false, "a good answer in between starts the count again");
  p = await open(); p.w.site = false; await fail(p, "down", 8); assert.equal(await p.on(), false, "Karasu's website doesn't answer either: it's the connection");

  p = await open(); await fail(p, "500");
  assert.match(await p.box(), /turned itself on.*tries once a day/);
  assert.equal(await p.page.evaluate(() => document.querySelector("[data-kee-noapi]").shadowRoot.querySelectorAll("button").length), 1, "only the ×");
  await p.page.screenshot({ path: path.join(__dirname, "no-api-auto.png") });
  let n = p.w.n;
  assert.equal(await p.ask(), "No API mode is on"); await p.pass(20 * 60 * MIN);
  assert.equal(p.w.n, n, "nothing sent for 20 hours");
  await p.pass(5 * 60 * MIN); assert.equal(p.w.n, n + 1, "one test after a day"); assert.equal(await p.on(), true, "still no answer: stays on");
  await p.pass(12 * 60 * MIN); assert.equal(p.w.n, n + 1, "the next test only a day later");
  p.w.mode = "ok"; await p.pass(13 * 60 * MIN); assert.equal(p.w.n, n + 2); assert.equal(await p.on(), false, "answered: off by itself"); assert.equal(await p.box(), null);
  assert.equal(await p.ask(), 200);

  p = await open({ noApiAuto: { t: 0, next: Date.parse("2026-12-30T12:00:00Z") } }); // on from an earlier visit
  assert.equal(await p.on(), true, "still on after a reload");

  p = await open({}, { noApi: true }); await p.pass(3 * DAY); assert.equal(p.w.n, 0, "by hand: never tests"); assert.equal(await p.on(), true); assert.doesNotMatch(await p.box(), /Turn it off|Try now/);
  // The addresses Karasu's own website uses never get through, whatever the mode; without a key nothing does.
  p = await open(); assert.match(await p.page.evaluate(() => fetch("https://api.karasu.live/v1/graphql", { method: "POST", body: "{}" }).then((x) => x.status, (e) => e.message)), /public API/); assert.equal(p.w.n, 0);
  p = await open({ obsKey: "" }); assert.equal(await p.ask(), "No API mode is on"); assert.match(await p.box(), /Add your free Karasu API key.*Set up my key/); assert.equal(p.w.n, 0);
  console.log("PASS");
  await browser.close();
})().catch((e) => { console.error("FAIL", e.message); process.exit(1); });
