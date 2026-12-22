// The Karasu+ moment's bookkeeping (v7.5.2): an old cached XP level never lowers the saved one (that made the moment
// play again after the next game), and a strip drawn in a background tab plays the
// moment when you come back to the tab.
// Usage: node test/karasu-plus.js
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path");
const ME = "76561198082306844";
let bad = 0;
const check = (name, ok, got) => { if (!ok) bad++; console.log(ok ? "PASS" : "FAIL", name, ok ? "" : JSON.stringify(got)); };
(async () => {
  const browser = await chromium.launch();
  const open = async (local, level, hidden) => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    page.on("pageerror", (e) => { bad++; console.error("page error:", e.message); });
    await page.addInitScript(([ME, local, hidden]) => {
      if (hidden) { window.hid = true; Object.defineProperty(document, "hidden", { get: () => window.hid }); }
      const area = (data) => ({ get: (d, cb) => cb({ ...d, ...data }), set: (o) => { Object.assign(data, o); }, remove() {} });
      window.L = local; window.subs = [];
      window.chrome = { runtime: { id: "demo" }, storage: { sync: area({ mySteam: ME, featFancyQueue: false }), local: area(local), onChanged: { addListener: (f) => window.subs.push(f) } } };
    }, [ME, local, !!hidden]);
    await page.route("https://karasu.live/**", (r) => (r.request().url().endsWith("/play") ? r.fulfill({ contentType: "text/html", body: fs.readFileSync(path.join(__dirname, "queue.html"), "utf8") }) : r.fulfill({ status: 404, body: "" })));
    await page.route("https://api.karasu.live/**", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(r.request().url().includes("/identity/progress/") ? { level } : { data: {} }) }));
    await page.goto("https://karasu.live/play");
    for (const f of ["model.js", "session.js", "content.js"]) await page.addScriptTag({ path: path.join(__dirname, "..", f) });
    await page.waitForTimeout(2500);
    return page;
  };
  const y = new Date().getFullYear(), saved = (p) => p.evaluate(() => window.L.xpMine?.lv);
  let p = await open({ xpMine: { steam: ME, lv: 100, y } }, 99);
  check("an old level does not lower the saved one", (await saved(p)) === 100, await saved(p));
  await p.close();
  p = await open({ xpMine: { steam: ME, lv: 100, y } }, 101);
  check("a higher level is saved", (await saved(p)) === 101, await saved(p));
  await p.close();
  p = await open({ xpMine: { steam: ME, lv: 900, y: y - 1 } }, 3);
  check("a new year starts over", (await saved(p)) === 3, await saved(p));
  await p.close();
  const res = { k: "1", from: 1394, to: 1415, at: Date.now() - 60e3, id: "m0", ff: 1588, ft: 1636, fs: "ok", floatDone: true, queueDone: true, closed: false, lb: "none", xf: 148, kp: { from: 148, to: 151, at: 150 }, kpDone: false };
  p = await open({ lastResult: res }, 151, true);
  const state = () => p.evaluate(() => { const c = document.querySelector("[data-kee-queue=result]")?.shadowRoot.querySelector(".c"); return { strip: !!c, band: !!c?.querySelector(".kpm"), playing: !!c?.classList.contains("kpc"), done: window.L.lastResult.kpDone }; });
  let s = await state();
  check("background tab: strip there, moment waits", s.strip && !s.band && !s.done, s);
  await p.evaluate(() => { window.hid = false; document.dispatchEvent(new Event("visibilitychange")); });
  await p.waitForFunction(() => document.querySelector("[data-kee-queue=result]")?.shadowRoot.querySelector(".c.kpc"), null, { timeout: 12000 }).catch(() => {});
  s = await state();
  check("back in the tab: it plays", s.playing && s.done, s);
  await browser.close();
  process.exit(bad ? 1 : 0);
})();
