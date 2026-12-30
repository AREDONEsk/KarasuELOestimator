// Your XP on the Last match strip (v8.0.2): what a game brought is read from Karasu's own Progress data, an older game's
// XP is never shown as this one's, signed out is asked once, and the strip is no higher than without it.
// Usage: node test/result-xp.js
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path");
const ME = "76561198082306844";
let bad = 0;
const check = (name, ok, got) => { if (!ok) bad++; console.log(ok ? "PASS" : "FAIL", name, ok ? "" : JSON.stringify(got)); };
(async () => {
  const browser = await chromium.launch();
  // me(n): the answer to the nth ask; a number = that HTTP status.
  const run = async ({ me, sync = {}, width = 1280, ms = 9500, prev = null, play = true }) => {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    const asks = [];
    page.on("pageerror", (e) => { bad++; console.error("page error:", e.message); });
    await page.addInitScript(([ME, sync, prev]) => {
      const st = window.setTimeout; window.setTimeout = (f, t, ...a) => st(f, t >= 14000 && t <= 45000 ? 1500 : t, ...a); // later asks come sooner
      const area = (data) => ({ get: (d, cb) => cb({ ...d, ...data }), set: (o) => { const c = {}; for (const k in o) c[k] = { oldValue: data[k], newValue: JSON.parse(JSON.stringify(o[k])) }; Object.assign(data, JSON.parse(JSON.stringify(o))); return c; }, remove() {} });
      window.L = { lastResult: prev, sessionCache: { steam: ME, games: [{ id: "old", pre: 1380, post: 1394, d: 14, win: true, h: 1.1, n: 24, t: Date.now() - 36e5 }] } }; window.subs = [];
      window.chrome = { runtime: { id: "demo" }, storage: { sync: area({ mySteam: ME, featFancyQueue: false, ...sync }), local: area(window.L), onChanged: { addListener: (f) => window.subs.push(f) } } };
    }, [ME, sync, prev]);
    await page.route("https://karasu.live/**", (r) => (r.request().url().endsWith("/play") ? r.fulfill({ contentType: "text/html", body: fs.readFileSync(path.join(__dirname, "queue.html"), "utf8") }) : r.fulfill({ status: 404, body: "" })));
    await page.route("https://api.karasu.live/**", (r) => {
      const cors = { "access-control-allow-origin": "https://karasu.live", "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type" };
      if (r.request().url().endsWith("/identity/progress/me")) {
        asks.push(r.request().method());
        const a = me(asks.length);
        return typeof a === "number" ? r.fulfill({ status: a, headers: cors, body: "{}" }) : r.fulfill({ headers: cors, contentType: "application/json", body: JSON.stringify(a) });
      }
      r.fulfill({ headers: cors, contentType: "application/json", body: JSON.stringify(r.request().url().includes("/identity/progress/") ? { level: 30 } : { data: {} }) });
    });
    await page.goto("https://karasu.live/play");
    for (const f of ["model.js", "session.js", "content.js"]) await page.addScriptTag({ path: path.join(__dirname, "..", f) });
    await page.waitForTimeout(800);
    if (play) await page.evaluate((ME) => { // a new game lands in the session cache
      const o = window.L.sessionCache, n = { steam: ME, games: [{ id: "new", pre: 1394, post: 1415, d: 21, win: true, h: 1.2, n: 24, t: Date.now() }, ...o.games] };
      window.subs.forEach((f) => f({ sessionCache: { oldValue: o, newValue: n } }, "local"));
    }, ME);
    await page.waitForTimeout(ms);
    const out = await page.evaluate(() => {
      const host = document.querySelector("[data-kee-queue=result]"), c = host?.shadowRoot.querySelector(".c"), x = c?.querySelector(".xpr");
      return { strip: !!c, text: x ? [...x.children].map((e) => e.textContent).filter(Boolean).join(" ") : null, title: x?.title, h: host?.offsetHeight, over: x ? Math.max(...[...c.querySelectorAll('.ln, .lbr, .xpr')].map((e) => e.getBoundingClientRect().right)) - c.getBoundingClientRect().right : null, r: window.L.lastResult };
    });
    await page.close();
    return { ...out, asks };
  };
  const now = Date.now(), iso = (t) => new Date(t).toISOString();
  const old = { source: "match", result: "loss", map: "de_nuke", xp: 300, at: iso(now - 50 * 60e3) };
  const game = { source: "match", result: "win", map: "de_mirage", xp: 450, at: iso(now + 1000) }, mission = { source: "mission", xp: 500, at: iso(now + 2000) };
  const [ok, late, gone, out, off, noapi, seen, small, reload, flaky] = await Promise.all([
    run({ me: () => ({ xp: 149 * 600 + 320, gainsSinceSeen: [old, game, mission] }) }),
    run({ me: (n) => (n < 3 ? { xp: 100 * 600, gainsSinceSeen: [old] } : { xp: 100 * 600 + 450, gainsSinceSeen: [old, game] }), ms: 13000 }),
    run({ me: () => ({ xp: 100 * 600 + 50, gainsSinceSeen: [old] }), ms: 14000 }),
    run({ me: () => 401 }),
    run({ me: () => 500, sync: { featXp: false } }),
    run({ me: () => ({ nothing: 1 }), ms: 14000 }),
    run({ me: () => ({ xp: 700, gainsSinceSeen: [{ ...game, at: iso(now - 60e3) }] }), prev: { k: "0", from: 1, to: 2, at: now - 5 * 60e3, id: "old", xs: "ok", xp: { to: 700, gain: 450, parts: [], g: now - 60e3 } }, ms: 14000 }),
    run({ me: () => ({ xp: 149 * 600 + 320, gainsSinceSeen: [game] }), width: 700 }),
    run({ me: () => ({ xp: 149 * 600 + 320, gainsSinceSeen: [game] }), play: false, prev: { k: "9", from: 1394, to: 1415, at: now - 5000, id: "old", fs: "none", lb: "none", queueDone: true, xs: "wait", xp: null, xg: 0 }, ms: 12000 }),
    run({ me: (n) => (n === 1 ? { xp: 100 * 600 + 50, gainsSinceSeen: [] } : 500), ms: 14000 }),
  ]);
  check("the game's XP with its mission, not the older match", ok.text === "XP Level 149 320 / 600 +950", ok);
  check("one read-only ask", ok.asks.join() === "GET", ok.asks);
  check("tooltip says what it was", /match 450, missions 500/.test(ok.title || "") && /280 XP to level 150/.test(ok.title), ok.title);
  check("late XP: asks again, then shows it", late.text === "XP Level 100 450 / 600 +450" && late.asks.length === 3, late);
  check("XP never lands: where you stand, no change", gone.text === "XP Level 100 50 / 600" && gone.asks.length === 4, gone);
  check("signed out: asked once, no row", out.strip && out.text === null && out.asks.length === 1, out);
  check("XP visuals switched off: not asked", off.strip && off.text === null && off.asks.length === 0, off);
  check("unknown answer: no row", noapi.strip && noapi.text === null, noapi);
  check("the game before isn't counted twice", seen.text === "XP Level 1 100 / 600", seen);
  check("narrow window: nothing sticks out", small.text !== null && small.over <= 0, small);
  check("page reloaded while waiting: the XP still comes", reload.text === "XP Level 149 320 / 600 +450", reload);
  check("later asks fail: the first answer still shows where you stand", flaky.text === "XP Level 100 50 / 600", flaky);
  await browser.close();
  process.exit(bad ? 1 : 0);
})();
