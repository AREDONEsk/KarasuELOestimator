// Loads content.js on a page with a shadcn-like Karasu left sidebar and checks Launcher mode (featLauncher):
// only My stats / Queue / Leaderboard stay, a ☰ More entry lists the rest and clicks the hidden original,
// "Only in the app window" (launcherApp) leaves normal tabs alone, and ?kee-app=1 marks an app window.
// Saves test/launcher-off.png, test/launcher-on.png. Usage: node test/render-launcher.js
const { chromium } = require("playwright");
const path = require("path");
const ic = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="8"/></svg>';
const item = (t, href) => `<li data-sidebar="menu-item"><a data-sidebar="menu-button" href="${href}" onclick="event.preventDefault();window.clicked=(window.clicked||[]).concat('${t}')" style="display:flex;gap:8px;align-items:center;height:32px;padding:0 8px;color:#ddd;text-decoration:none">${ic}<span>${t}</span></a></li>`;
const PG = process.env.PG || "far"; // far: Progress sits in another group (a copy goes below Leaderboard); next: right after it
const html = `<!doctype html><html><head></head><body style="margin:0;background:#0b0b0b;color:#ddd;font:14px sans-serif">
<div data-side="left" style="position:fixed;left:0;top:0;bottom:0;width:256px"><div data-sidebar="sidebar" style="display:flex;flex-direction:column;height:100%;background:#0f1013">
  <div data-sidebar="header" style="padding:16px"><a href="/">Karasu</a></div>
  <div data-sidebar="content" style="flex:1;padding:0 8px">
    <div data-sidebar="group"><div data-sidebar="group-label" style="font-size:11px;color:#777;padding:8px">PLAY</div>
      <ul data-sidebar="menu" style="list-style:none;margin:0;padding:0">${item("Play", "/play")}${item("Moje statistiky", "/me")}${item("Matches", "/matches")}${item("Leaderboard", "/leaderboard")}${PG === "next" ? item("Progress", "/progress") : ""}</ul></div>
    <div data-sidebar="group"><div data-sidebar="group-label" style="font-size:11px;color:#777;padding:8px">STORE</div>
      <ul data-sidebar="menu" style="list-style:none;margin:0;padding:0">${item("Skins", "/skins")}${item("Customization", "/customization")}${item("Karasu+", "/plus")}${PG === "far" ? item("Progress", "/progress") : ""}</ul></div>
  </div>
  <div data-sidebar="footer" style="padding:16px"><button>Install App</button><div class="truncate min-w-0"><span>AREDONE</span></div></div>
</div></div>
<main style="margin-left:280px;padding:20px">Queue</main></body></html>`;
(async () => {
  const browser = await chromium.launch();
  const run = async (sync, url, shot) => {
    const page = await browser.newPage({ viewport: { width: 760, height: 520 } });
    await page.route("https://karasu.live/**", (r) => r.fulfill({ contentType: "text/html", body: html }));
    await page.addInitScript((sync) => {
      const area = (data) => ({ get: (d, cb) => setTimeout(() => cb({ ...(typeof d === "object" ? d : {}), ...data })), set: () => {}, remove: () => {} });
      window.chrome = { runtime: { id: "demo" }, storage: { sync: area(sync), local: area({}), onChanged: { addListener() {} } } };
    }, sync);
    page.on("pageerror", (e) => console.log("ERR", e.message));
    await page.goto(url);
    for (const f of ["model.js", "session.js", "content.js"]) await page.addScriptTag({ path: path.join(__dirname, "..", f) });
    await page.waitForTimeout(700);
    const vis = () => page.evaluate(() => [...document.querySelectorAll('[data-sidebar="menu-button"]')].filter((e) => e.getClientRects().length).map((e) => e.textContent.trim()));
    const r = { shown: await vis(), more: await page.locator('[data-kee-launch="more"]').count(), url: page.url(),
      labels: await page.evaluate(() => [...document.querySelectorAll('[data-sidebar="group-label"]')].filter((e) => e.getClientRects().length).map((e) => e.textContent)) };
    if (r.more) {
      await page.locator('[data-kee-launch="more"] >> button').click();
      await page.waitForTimeout(100);
      r.menu = await page.evaluate(() => [...document.querySelectorAll('[data-kee-launch="pop"]')].map((h) => h.shadowRoot?.querySelector(".pop")).filter(Boolean)
        .flatMap((p) => [...p.children].map((c) => c.textContent.trim())));
      if (shot) await page.screenshot({ path: path.join(__dirname, shot) });
      await page.evaluate(() => { const p = [...document.querySelectorAll('[data-kee-launch="pop"]')].map((h) => h.shadowRoot?.querySelector(".pop")).find(Boolean); [...p.querySelectorAll(".it")].find((b) => b.textContent.includes("Skins")).click(); });
      r.clicked = await page.evaluate(() => window.clicked);
      if (PG === "far") {
        await page.locator('[data-kee-launch="prog"] a').click();
        r.progClicked = await page.evaluate(() => window.clicked);
        r.progAfterLb = await page.evaluate(() => document.querySelector('[data-kee-launch="prog"]').previousElementSibling.textContent.trim());
      }
      // v7.5.2: Karasu draws the Progress entry again (same look, new element): the copy clicks the new one.
      if (PG === "far") {
        await page.evaluate(() => { const o = document.querySelector('[data-kee-launch="hide"] a[href="/progress"]').closest("li"); o.replaceWith(o.cloneNode(true)); window.clicked = []; });
        await page.waitForTimeout(700);
        await page.locator('[data-kee-launch="prog"] a').click();
        r.progAgain = await page.evaluate(() => window.clicked.join());
      }
      r.closed = await page.evaluate(() => ![...document.querySelectorAll('[data-kee-launch="pop"]')].some((h) => h.shadowRoot?.querySelector(".pop")));
    } else if (shot) await page.screenshot({ path: path.join(__dirname, shot) });
    await page.close();
    return r;
  };
  const base = { mySteam: "76561198000000001" };
  const off = await run({ ...base }, "https://karasu.live/play", "launcher-off.png");
  const on = await run({ ...base, featLauncher: true, launcherApp: false }, "https://karasu.live/play", "launcher-on.png");
  const tab = await run({ ...base, featLauncher: true }, "https://karasu.live/play", null);
  const app = await run({ ...base, featLauncher: true }, "https://karasu.live/play?kee-app=1", null);
  await browser.close();
  console.log(JSON.stringify({ off, on, tab, app }, null, 1));
  const keep = ["Play", "Moje statistiky", "Leaderboard", "Progress"];
  const ok = off.shown.length === 8 && !off.more
    && JSON.stringify(on.shown) === JSON.stringify(keep) && on.more === 1
    && JSON.stringify(on.menu) === JSON.stringify(["PLAY", "Matches", "STORE", "Skins", "Customization", "Karasu+"])
    && JSON.stringify(on.clicked) === '["Skins"]' && (PG !== "far" || (on.progClicked.join() === "Skins,Progress" && on.progAfterLb === "Leaderboard" && on.progAgain === "Progress")) && on.closed && JSON.stringify(on.labels) === '["PLAY"]'
    && tab.shown.length === 8 && !tab.more
    && JSON.stringify(app.shown) === JSON.stringify(keep) && app.url === "https://karasu.live/play";
  console.log(ok ? "OK" : "FAIL");
  process.exit(ok ? 0 : 1);
})();
