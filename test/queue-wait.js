// Estimated wait: the row under "players in queue" (queue-wait.js + page-bridge.js + content.js on test/queue.html, API and store faked).
// Checks the estimate's steps, the bubble on both queue designs (opens, inside the window, closes), no row outside 5v5,
// and that a search is timed and saved once. Saves test/queue-wait-*.png. Usage: node test/queue-wait.js
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path"), assert = require("assert");
const root = path.join(__dirname, "..");
const ME = "76561198082306844";
(async () => {
  const browser = await chromium.launch();
  const open = async ({ fancy = true, w = 1480, h = 720, elo = 785, queued = 10, api = true } = {}) => {
    const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 2 });
    page.on("pageerror", (e) => { throw e; });
    const calls = [];
    // A match every 3 minutes; the 5 newest are still running. Their players (7000…) are online too.
    const matches = Array.from({ length: 60 }, (_, i) => ({ created_at: new Date(Date.now() - (i + 1) * 180e3).toISOString(), ended_at: i < 5 ? null : new Date().toISOString(),
      lineup_1: { lineup_players: Array.from({ length: 5 }, (_, k) => ({ steam_id: String(7000 + i * 10 + k) })) }, lineup_2: { lineup_players: Array.from({ length: 5 }, (_, k) => ({ steam_id: String(7005 + i * 10 + k) })) } }));
    await page.route("https://karasu.live/**", (r) => r.fulfill({ contentType: "text/html", body: fs.readFileSync(path.join(__dirname, "queue.html"), "utf8").replace(/>785 </, `>${elo} <`) }));
    await page.route("https://api.karasu.live/**", (r) => {
      const q = JSON.parse(r.request().postData() || "{}").query || "";
      if (/matches\(limit: 60/.test(q)) { calls.push(q); return api ? r.fulfill({ contentType: "application/json", body: JSON.stringify({ data: { matches } }) }) : r.fulfill({ status: 500, body: "" }); }
      r.fulfill({ contentType: "application/json", body: JSON.stringify({ data: {} }) });
    });
    await page.addInitScript(({ fancy, ME }) => {
      window.PARTY = [["AREDONE", 785, true], null, null, null, null];
      window.__local = {};
      const area = (data) => ({ get: (d, cb) => cb({ ...(typeof d === "object" ? d : {}), ...data }), set: (o, cb) => { Object.assign(data, o); cb?.(); }, remove() {} });
      window.chrome = { runtime: { id: "demo" }, storage: { sync: area({ on: true, mySteam: ME, featFancyQueue: fancy }), local: area(window.__local), onChanged: { addListener() {} } } };
    }, { fancy, ME });
    await page.goto("https://karasu.live/play");
    await page.evaluate(({ ME, queued }) => {
      const on = (id, elo) => ({ steam_id: id, elo: { competitive: elo } });
      const subs = [];
      const mm = { friends: [], queuedPlayers: { Competitive: queued }, joinedMatchmakingQueues: {}, $subscribe: (f) => subs.push(f),
        // 40 free: 30 near 785, 10 at 2000. Plus me and 50 players who are in a running match.
        playersOnline: [on(ME, 785), ...Array.from({ length: 30 }, (_, i) => on("1" + i, 600 + i * 10)), ...Array.from({ length: 10 }, (_, i) => on("2" + i, 2000)), ...Array.from({ length: 50 }, (_, i) => on(String(7000 + i), 785))] };
      window.__q = (j) => { mm.joinedMatchmakingQueues = j; subs.forEach((f) => f()); };
      const n = document.querySelector("#__nuxt") || document.body.appendChild(Object.assign(document.createElement("div"), { id: "__nuxt" }));
      n.__vue_app__ = { config: { globalProperties: { $pinia: { _s: new Map([["matchmaking", mm]]), state: { value: { auth: { me: { steam_id: ME, name: "AREDONE" } }, matchmaking: mm } } } } } };
    }, { ME, queued });
    for (const f of ["page-bridge.js", "model.js", "session.js", "share.js", "queue-wait.js", "content.js"]) await page.addScriptTag({ path: path.join(root, f) });
    await page.waitForTimeout(4000);
    return { page, calls };
  };
  const inFo = (page, fn, a) => page.evaluate(([f, a]) => new Function("r", "a", `return (${f})(r, a)`)(document.querySelector('[data-kee-queue="finfo"]').shadowRoot, a), [fn.toString(), a]);
  const bubble = (page) => inFo(page, (r) => { const b = r.querySelector(".wb"), q = b.getBoundingClientRect(); return { open: b.matches(":popover-open"), text: b.innerText, box: [q.left, q.top, q.right, q.bottom], win: [innerWidth, innerHeight] }; });

  // ---------- The numbers ----------
  let { page, calls } = await open();
  const n = await page.evaluate(() => {
    const W = KeeQueueWait, now = 1e12, every = (m) => Array.from({ length: 20 }, (_, i) => now - (i + 1) * m * 60e3);
    return { pace: W.pace(every(3), now), none: W.pace([], now), quiet: W.pace(every(90), now), elo: [[200, 60], [200, 50], [200, 12], [200, 0], [5, 0]].map(([f, k]) => W.eloFactor(f, k)),
      tune: [W.tuning([]), W.tuning([{ s: 600, e: 5 }]), W.tuning(Array(20).fill({ s: 600, e: 5 })), W.tuning(Array(20).fill({ s: 9999, e: 1 }))],
      min: [[10, 3], [0, 3], [20, 3]].map(([queued, gap]) => W.minutes({ gap, queued, free: 200, near: 100 })), range: [0.3, 3, 12, 26].map(W.range) };
  });
  assert.equal(n.pace, 3); assert.equal(n.none, null); assert.equal(n.quiet, 90);
  assert.deepEqual(n.elo.map((x) => +x.toFixed(2)), [1, 1, 2.04, 2.5, 1]);
  assert.equal(n.tune[0], 1); assert(n.tune[1] > 1.1 && n.tune[1] < 1.3); assert(n.tune[2] > 1.7 && n.tune[2] < 2); assert.equal(n.tune[3], 3);
  assert.deepEqual(n.min, [3, 3, 6]); assert.deepEqual(n.range, ["~1–2 min", "~2–6 min", "~7–21 min", "30+ min"]);

  // ---------- The bubble, both designs ----------
  const look = async (page, name) => {
    await page.locator(".w").hover(); await page.waitForTimeout(700);
    const b = await bubble(page);
    assert(b.open, name); assert.equal(await page.locator(".w").innerText().then((t) => t.replace(/\s+/g, " ")), "estimated wait ~2–6 min");
    assert.equal(await inFo(page, (r) => r.querySelector(".p").offsetHeight), 86); assert.match(b.text, /~2–6 min/); assert.match(b.text, /10 in queue, a match starts about every 3 min/); assert.match(b.text, /30 free players online within 400 Elo/);
    assert(b.box[0] >= 0 && b.box[1] >= 0 && b.box[2] <= b.win[0] && b.box[3] <= b.win[1], `${name} inside the window: ${b.box}`);
    await page.screenshot({ path: path.join(__dirname, `queue-wait-${name}.png`) });
    await page.mouse.move(5, 5); await page.waitForTimeout(400);
    assert.equal((await bubble(page)).open, false, `${name} closes`);
  };
  await look(page, "fancy");
  await page.locator(".w").focus(); await page.waitForTimeout(300); assert((await bubble(page)).open, "opens with the keyboard");
  await page.keyboard.press("Escape"); assert.equal((await bubble(page)).open, false);
  assert.equal(calls.length, 1, "matches asked for once a minute at most");

  // ---------- Your own search ----------
  await page.evaluate(() => __q({ details: { type: "Competitive", joinedAt: new Date().toISOString() } }));
  await page.waitForTimeout(2300);
  await page.evaluate(() => __q({ details: { type: "Competitive", joinedAt: new Date().toISOString() }, confirmation: { confirmationId: "c1" } }));
  await page.waitForTimeout(300);
  let w = await page.evaluate(() => window.__local.queueWaits);
  assert.equal(w.length, 1); assert.equal(w[0].id, "c1"); assert(w[0].s >= 2 && w[0].s <= 4, `timed ${w[0].s}`); assert(Math.abs(w[0].e - 3) < 0.3, `estimate ${w[0].e}`);
  // Missed accept, back in the queue, next match: not timed. A 2v2 search and one that ran before the page loaded: not timed.
  await page.evaluate(() => { __q({ details: { type: "Competitive", joinedAt: new Date().toISOString() } }); __q({ details: {}, confirmation: { confirmationId: "c2" } }); __q({});
    __q({ details: { type: "Wingman", joinedAt: new Date().toISOString() } }); });
  await page.waitForTimeout(200);
  await page.evaluate(() => { __q({ confirmation: { confirmationId: "c3" } }); __q({}); __q({ details: { type: "Competitive", joinedAt: new Date(Date.now() - 300e3).toISOString() } }); __q({ confirmation: { confirmationId: "c4" } }); });
  await page.waitForTimeout(300);
  assert.equal(await page.evaluate(() => window.__local.queueWaits.length), 1);
  await page.waitForTimeout(16000); // the row looks again every 15 s
  await page.locator(".w").hover(); await page.waitForTimeout(500);
  assert.match((await bubble(page)).text, /adjusted with your last queue\./);
  // 2v2 picked: no row.
  await page.evaluate(() => { document.querySelectorAll(".queue-stat-detail").forEach((x) => { if (x.textContent === "5v5") x.textContent = "2v2"; }); });
  await page.waitForTimeout(700);
  assert.equal(await page.locator(".w").isVisible(), false);
  await page.close();

  await Promise.all([[{ fancy: false }, "normal"], [{ w: 1170, h: 660 }, "small"]].map(async ([o, name]) => { const { page } = await open(o); await look(page, name); await page.close(); }));
  ({ page } = await open({ api: false }));
  await page.locator(".w").hover(); await page.waitForTimeout(600);
  assert.match((await bubble(page)).text, /Unknown/);
  await browser.close();
  console.log("ok");
})().catch((e) => { console.error(e); process.exit(1); });
