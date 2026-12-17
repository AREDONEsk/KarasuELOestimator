// Karasu's logged-in layout: a scroll area holding the partner strip above role="main". On /play the
// strip must render under the page (the Queue button); on other pages it stays on top. Saves
// test/sponsor-play.png. Usage: node test/render-sponsor.js
const { chromium } = require("playwright");
const path = require("path");
const html = `<!doctype html><html><head></head><body style="margin:0;background:#0b0b0b;color:#ddd;font:14px sans-serif">
<div class="flex-1 overflow-auto" id="scroll" style="height:100vh;overflow:auto">
  <div id="m"></div>
  <div class="partner-strip mx-auto w-full" style="padding-top:16px"><a href="#" aria-label="Sponsor: FREAKHOSTING"><div style="height:60px;background:#c2410c">SPONSOR</div></a></div>
  <div role="main" class="mx-auto w-full" style="padding:16px"><div style="height:200px;background:#1f2937">queue page</div><button id="q" style="width:300px;height:50px;background:#06b6d4">QUEUE</button></div>
</div></body></html>`;
(async () => {
  const browser = await chromium.launch();
  const run = async (url, shot) => {
    const page = await browser.newPage({ viewport: { width: 700, height: 500 } });
    await page.route("https://karasu.live/**", (r) => r.fulfill({ contentType: "text/html", body: html }));
    await page.addInitScript(() => {
      const area = (data) => ({ get: (d, cb) => setTimeout(() => cb({ ...(typeof d === "object" ? d : {}), ...data })), set: () => {}, remove: () => {} });
      window.chrome = { runtime: { id: "demo" }, storage: { sync: area({}), local: area({}), onChanged: { addListener() {} } } };
    });
    await page.goto(url);
    for (const f of ["model.js", "session.js", "content.js"]) await page.addScriptTag({ path: path.join(__dirname, "..", f) });
    await page.waitForTimeout(700);
    const r = await page.evaluate(() => ({ sp: document.querySelector(".partner-strip").getBoundingClientRect().top, q: document.getElementById("q").getBoundingClientRect().bottom }));
    if (shot) await page.screenshot({ path: path.join(__dirname, shot) });
    await page.close();
    return r;
  };
  const play = await run("https://karasu.live/play", "sponsor-play.png");
  const lb = await run("https://karasu.live/leaderboard", null);
  await browser.close();
  console.log({ play, lb });
  const ok = play.sp > play.q && lb.sp < lb.q;
  console.log(ok ? "OK" : "FAIL");
  process.exit(ok ? 0 : 1);
})();
