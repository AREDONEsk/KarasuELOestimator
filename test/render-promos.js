// Loads content.js on a page with a Karasu-like left sidebar (and a landing-page Discord button),
// checks featHidePromos hides "Join our Discord" + "Install App" only, and shows them again when
// switched off. Saves test/promos-off.png and test/promos-on.png. Usage: node test/render-promos.js
const { chromium } = require("playwright");
const path = require("path");
const html = `<!doctype html><html><body style="margin:0;background:#0b0b0b;color:#ddd;font:15px sans-serif">
<aside style="position:fixed;left:0;top:0;bottom:0;width:290px;display:flex;flex-direction:column;padding:0 16px;box-sizing:border-box">
  <div style="flex:1;padding-top:20px"><a href="/">Karasu</a><p>Skins</p><p>Customization</p><p>Leaderboard</p></div>
  <div style="border-top:1px solid #222;padding-top:12px">
    <a id="dc" href="https://discord.gg/x" style="display:flex;gap:8px;padding:8px 0;color:#ddd"><svg width="18" height="18"></svg><span>Join our Discord</span></a>
    <div style="padding:8px 4px"><button id="ia" style="width:100%;height:48px;background:#13a6cf;border:0;border-radius:8px;color:#fff"><svg width="14" height="14"></svg> Install App</button></div>
    <div class="min-w-0" style="display:flex;gap:10px;padding:14px 0"><div class="truncate min-w-0"><span>AREDONE</span></div><button aria-label="ELO, primary Level 3 827"><span>827</span></button></div>
  </div>
</aside>
<main style="margin-left:320px;padding:20px"><div class="landing-actions"><a id="land" href="https://discord.gg/x">Join our Discord</a></div></main>
</body></html>`;
(async () => {
  const run = async (on, out) => {
    const browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 900, height: 700 } });
    await page.route("https://karasu.live/**", (r) => r.fulfill({ contentType: "text/html", body: html }));
    await page.addInitScript((on) => {
      const area = (data) => ({ get: (d, cb) => setTimeout(() => cb({ ...(typeof d === "object" ? d : {}), ...data })), set: () => {}, remove: () => {} });
      window.chrome = { runtime: { id: "demo" }, storage: { sync: area({ featHidePromos: on }), local: area({}), onChanged: { addListener() {} } } };
    }, on);
    await page.goto("https://karasu.live/play");
    for (const f of ["model.js", "session.js", "content.js"]) await page.addScriptTag({ path: path.join(__dirname, "..", f) });
    await page.waitForTimeout(800);
    const v = await page.evaluate(() => ({ dc: !!document.getElementById("dc").getClientRects().length, ia: !!document.getElementById("ia").getClientRects().length,
      land: !!document.getElementById("land").getClientRects().length, me: !!document.querySelector(".truncate").getClientRects().length }));
    await page.screenshot({ path: path.join(__dirname, out) });
    await browser.close();
    return v;
  };
  const off = await run(false, "promos-off.png");
  const on = await run(true, "promos-on.png");
  console.log("off:", off, "\non:", on);
  if (!off.dc || !off.ia || on.dc || on.ia || !on.land || !on.me) { console.error("FAIL"); process.exit(1); }
  console.log("OK");
})();
