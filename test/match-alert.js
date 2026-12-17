// Match found alert (v6.4.5): loads sound.js + alert.js into a blank page with a chrome.* shim, pops a fake
// Karasu accept button and checks: the sound plays (with its switch on; v6.4.7 default is off: title flash only) (and repeats), the title flashes, background.js is asked
// once, the alert stops when the button is accepted (disabled) and the title comes back; with the switch off
// nothing plays. Also renders each sound to a buffer to check none is silent or clips.
// Usage: node test/match-alert.js
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
const src = (f) => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
(async () => {
  const browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
  const run = async (sync) => {
    const page = await browser.newPage();
    await page.setContent("<title>Karasu | Play</title><body></body>");
    await page.evaluate((sync) => {
      window.__msgs = [];
      const store = { ...sync };
      window.chrome = { runtime: { id: "x", lastError: null, sendMessage: (m, cb) => { window.__msgs.push(m); setTimeout(() => cb({ play: true }), 0); } },
        storage: { sync: { get: (d, cb) => setTimeout(() => cb({ ...d, ...store }), 0) }, onChanged: { addListener() {} } } };
    }, sync);
    await page.addScriptTag({ content: src("sound.js") });
    await page.evaluate(() => { window.__plays = 0; const p = keeSound.play; keeSound.play = (...a) => { window.__plays++; return p(...a); }; });
    await page.addScriptTag({ content: src("alert.js") });
    await page.waitForTimeout(100);
    await page.evaluate(() => { const b = document.createElement("button"); b.className = "match-ready-accept"; b.textContent = "Accept"; document.body.append(b); });
    await page.waitForTimeout(200);
    const r = { plays1: await page.evaluate(() => window.__plays), title: await page.title(), msgs: await page.evaluate(() => window.__msgs.length) };
    await page.waitForTimeout(3600);
    r.plays2 = await page.evaluate(() => window.__plays);
    await page.evaluate(() => { document.querySelector(".match-ready-accept").disabled = true; });
    await page.waitForTimeout(300);
    r.titleAfter = await page.title();
    await page.waitForTimeout(3500);
    r.plays3 = await page.evaluate(() => window.__plays);
    await page.close();
    return r;
  };
  const on = await run({ alertSoundOn: true });
  const off = await run({ featMatchAlert: false });
  const once = await run({ alertSoundOn: true, alertRepeat: false });
  const silent = await run({}); // v6.4.7 default: alert on, sound off

  // Offline render of each sound: peak level and length.
  const page = await browser.newPage();
  await page.addScriptTag({ content: src("sound.js") });
  const levels = await page.evaluate(async () => {
    const out = {};
    for (const k of Object.keys(keeSound.SOUNDS)) {
      const ctx = new OfflineAudioContext(1, 44100 * 2, 44100);
      keeSound.play(ctx, k, 1);
      const buf = await ctx.startRendering();
      const d = buf.getChannelData(0);
      let peak = 0; for (const v of d) peak = Math.max(peak, Math.abs(v));
      out[k] = +peak.toFixed(2);
    }
    return out;
  });
  console.log({ on, off, once, silent, levels });
  const ok = on.plays1 === 1 && on.title.includes("MATCH FOUND") && on.msgs === 1 && on.plays2 >= 2 && on.titleAfter === "Karasu | Play" && on.plays3 === on.plays2
    && off.plays1 === 0 && off.msgs === 0 && off.title === "Karasu | Play"
    && silent.plays2 === 0 && silent.title.includes("MATCH FOUND") && silent.msgs === 1 && silent.titleAfter === "Karasu | Play"
    && once.plays1 === 1 && once.plays2 === 1 && once.titleAfter === "Karasu | Play"
    && Object.values(levels).every((p) => p > 0.3 && p <= 1);
  console.log(ok ? "PASS" : "FAIL");
  await browser.close();
  process.exit(ok ? 0 : 1);
})();
