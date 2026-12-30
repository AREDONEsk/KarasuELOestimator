// Queue page flicker (v7.8.6): with the Last match strip and / or the Tilt warning showing, party members leave, join and
// move over a place while a search ticks. Every frame is checked: the strip and the warning are never drawn again or
// moved, no flag shows the look of the player who was there before, and the flags and the Queue button stay put.
// Karasu keys its party places by number, so the places stay and only what is in them is swapped, as done here.
// Usage: node test/queue-flicker.js [folder with content.js]   (H=: window height, 791 unless set)
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
const root = path.resolve(process.argv[2] || path.join(__dirname, ".."));
const ME = "76561198082306844";
const CASES = [["result", true, false, true], ["result + tilt", true, true, true], ["tilt", false, true, true], ["neither", false, false, true], ["result + tilt, Karasu design", true, true, false]];
(async () => {
  const browser = await chromium.launch({ ignoreDefaultArgs: ["--hide-scrollbars"] });
  const one = async ([name, result, tilt, fancy]) => {
    const page = await browser.newPage({ viewport: { width: 1536, height: +process.env.H || 791 } });
    await require("./kit").shim(page);
    page.on("pageerror", (e) => console.error("page error:", e.message));
    await page.addInitScript(([me, result, tilt, fancy]) => {
      const now = Date.now(), local = {};
      if (tilt) local.sessionCache = { steam: me, t: now, games: [[false, -21, 0.72], [false, -22, 0.81], [false, -20, 0.94], [true, 22, 1.18]].map(([win, d, h], i) => ({ id: "m" + i, t: now - (i + 1) * 28 * 60e3, win, d, pre: 800, post: 800 + d, h, n: 24 })) };
      if (result) local.lastResult = { k: "1", from: 1394, to: 1415, at: now - 60e3, id: "m0", ff: 1588, ft: 1636, fs: "ok", floatDone: true, queueDone: true, closed: false, cc: "SK", lb: "ok", gf: 60, gt: 57, cf: 5, ct: 4 };
      const area = (data) => ({ get: (d, cb) => cb({ ...d, ...data }), set() {}, remove() {} });
      window.chrome = { runtime: { id: "demo" }, storage: { sync: area({ mySteam: me, featFancyQueue: fancy }), local: area(local), onChanged: { addListener() {} } } };
      window.CAPTAIN = true; window.PARTY = [["Kowal", 1180], ["vex", 1320], ["AREDONE", 785, true], ["mls", 940], null];
    }, [ME, result, tilt, fancy]);
    const html = fs.readFileSync(path.join(__dirname, "queue.html"), "utf8")
      .replace('<div class="page">', '<div class="page" style="overflow:hidden"><div style="flex:1 1 0;min-height:0;overflow:auto"><div class="partner-strip" style="padding-top:16px"><div style="height:90px;max-width:900px;margin:auto;background:#7c2d12">SPONSOR</div></div><div role="main" style="display:flex;flex-direction:column;gap:12px;width:100%;min-width:0">');
    await page.route("https://karasu.live/**", (r) => (new URL(r.request().url()).pathname === "/play" ? r.fulfill({ contentType: "text/html", body: html }) : r.fulfill({ contentType: "application/json", body: "{}" })));
    await page.route("https://api.karasu.live/**", (r) => r.fulfill({ contentType: "application/json", body: '{"data":{}}' }));
    await page.goto("https://karasu.live/play");
    for (const f of ["model.js", "session.js", "content.js"]) await page.addScriptTag({ path: path.join(root, f) });
    await page.waitForTimeout(3000);
    const got = await page.evaluate(async ([fancy]) => {
      const q = (k) => document.querySelector(`[data-kee-queue="${k}"]`), slots = [...document.querySelectorAll(".party-slots > div")];
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      const out = { frames: 0, moved: 0, stale: 0, sizes: new Set(), flagTops: new Set(), queueTops: new Set(), shown: [!!q("result"), !!q("tilt")], order: "" };
      // The strip and the warning taken out or put in again.
      const mo = new MutationObserver((rs) => rs.forEach((r) => [...r.removedNodes].forEach((n) => { if (/^(result|tilt)$/.test(n.getAttribute?.("data-kee-queue") || "")) out.moved++; })));
      mo.observe(document.body, { childList: true, subtree: true });
      let on = true;
      const frame = () => {
        if (!on) return;
        requestAnimationFrame(frame);
        const c = new MessageChannel(); // after this frame's own work, right after it is drawn
        c.port1.onmessage = () => {
          out.frames++;
          if (fancy && slots.some((w) => w.getAttribute("data-kee-fslot") !== (w.classList.contains("party-card-own") ? "own" : w.querySelector(".free") ? "free" : "mate"))) out.stale++;
          out.sizes.add(Math.round(slots[2].offsetWidth)); out.flagTops.add(Math.round(document.querySelector(".party-card-own").getBoundingClientRect().top)); out.queueTops.add(Math.round(document.querySelector(".queue-play-button").getBoundingClientRect().top));
        };
        c.port2.postMessage(0);
      };
      frame();
      // A place's whole content (card, crown, Kick) as Karasu has it; mine moves between places with its class.
      const look = slots.map((w) => ({ cls: w.className, kids: [...w.children].filter((e) => !e.hasAttribute("data-kee-queue")).map((e) => { const c = e.cloneNode(true); c.querySelectorAll("[data-kee-queue]").forEach((x) => x.remove()); return c.outerHTML; }).join("") }));
      const [K, V, A, M, F] = look, solo = { ...A, kids: A.kids.replace(/<svg class="party-captain-crown[\s\S]*?<\/svg>/, "") };
      const show = (list) => list.forEach((l, i) => { const w = slots[i]; w.className = l.cls; [...w.children].filter((e) => !e.hasAttribute("data-kee-queue")).forEach((e) => e.remove()); w.insertAdjacentHTML("beforeend", l.kids); });
      const time = document.querySelectorAll(".queue-stat-value")[2].firstChild;
      let s = 0;
      for (const p of [[K, V, A, M, F], [K, A, M, F, F], [K, A, F, F, F], [F, F, solo, F, F], [K, A, F, F, F], [K, V, A, M, F]]) {
        show(p);
        for (let i = 0; i < 3; i++) { await wait(330); time.nodeValue = `00:0${s++ % 10}`; }
      }
      on = false;
      out.order = [...document.querySelector("dl.queue-stats").parentElement.children].map((e) => e.getAttribute("data-kee-queue")).filter((k) => /^(result|tilt)$/.test(k)).join(",");
      for (const k of ["sizes", "flagTops", "queueTops"]) out[k] = [...out[k]];
      const b = document.querySelector(".queue-play-button").getBoundingClientRect();
      out.queueShown = b.bottom <= innerHeight;
      return out;
    }, [fancy]);
    if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, `${name.replace(/\W+/g, "-")}.png`) });
    await page.close();
    const strips = result || tilt;
    const ok = got.shown[0] === result && got.shown[1] === tilt && got.moved === 0 && got.stale === 0 && (!strips || (got.sizes.length === 1 && got.queueShown)) && (!fancy || !strips || (got.queueTops.length === 1 && got.flagTops.length === 1));
    console.log(ok ? "ok  " : "FAIL", name, JSON.stringify(got));
    return ok;
  };
  const res = await Promise.all(CASES.map(one));
  await browser.close();
  console.log(res.every(Boolean) ? "PASS" : "FAIL");
  process.exit(res.every(Boolean) ? 0 : 1);
})();
