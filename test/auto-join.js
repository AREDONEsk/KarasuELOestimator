// Auto-Join (v6.6.7): loads autojoin.js into a page with a fake Karasu match room connect row and a chrome.* shim.
// Checks: the button sits after Join Server; Off by default (nothing clicked); picking 5s is saved and counts down,
// then clicks Karasu's link once; no second join on the same match; × cancels; already in game (green dot) never joins;
// spectators (no dot) never join. Also saves a screenshot of the idle, menu and counting states.
// Usage: node test/auto-join.js
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
const src = fs.readFileSync(path.join(__dirname, "..", "autojoin.js"), "utf8");
const ROW = (dot) => `<style>
  :root { --background: 240 10% 4%; --foreground: 0 0% 98%; --border: 240 4% 18%; --muted-foreground: 240 5% 65%; --accent: 240 4% 16%; }
  body { background: hsl(var(--background)); color: hsl(var(--foreground)); font-family: system-ui; padding: 24px; width: 640px; }
  .row { display: flex; gap: 8px; padding: 16px; border-radius: 8px; border: 1px solid hsl(var(--border)); background: rgba(255,255,255,.06); }
  .clip { width: 48px; height: 48px; border: 1px solid hsl(var(--border)); border-radius: 6px; flex: 0 0 auto; }
  a { min-width: 0; flex: 1; display: block; }
  .connect-action { width: 100%; height: 48px; background: transparent; color: inherit; border: 1px solid hsl(var(--border)); border-radius: 6px; font-weight: 600; display: flex; align-items: center; justify-content: center; gap: 8px; }
  .dot { position: relative; width: 8px; height: 8px; } .dot span { position: absolute; inset: 0; border-radius: 50%; }
  .bg-red-500 { background: #ef4444; } .bg-green-500 { background: #22c55e; }
</style><div class="row"><div class="clip"></div><a href="steam://connect/1.2.3.4:27015/pw" id="join"><button class="connect-action">${dot}<span>Join Server</span></button></a></div>`;
const DOT = (c) => `<div class="dot"><span class="animate-ping ${c}"></span><span class="${c}"></span></div>`;

(async () => {
  const browser = await chromium.launch();
  const out = {};
  const open = async (sync, dot, url = "https://karasu.live/matches/0b516974-aaaa-bbbb-cccc-000000000001") => {
    const page = await browser.newPage({ viewport: { width: 700, height: 420 } });
    await page.route("https://karasu.live/**", (r) => r.fulfill({ contentType: "text/html", body: `<body>${ROW(dot)}</body>` }));
    await page.goto(url);
    await page.evaluate((sync) => {
      window.__joins = 0;
      document.getElementById("join").addEventListener("click", (e) => { e.preventDefault(); window.__joins++; });
      const store = { ...sync }; window.__store = store; const ls = [];
      window.chrome = { runtime: { id: "x" }, storage: {
        sync: { get: (d, cb) => setTimeout(() => cb({ ...d, ...store }), 0), set: (o) => { Object.assign(store, o); } },
        onChanged: { addListener: (f) => ls.push(f) } } };
    }, sync);
    await page.addScriptTag({ content: src });
    await page.waitForTimeout(300);
    return page;
  };
  const sub = (p) => p.evaluate(() => document.querySelector("kee-autojoin")?.shadowRoot.querySelector(".w")?.innerText.replace(/\s+/g, " ").trim());
  const joins = (p) => p.evaluate(() => window.__joins);

  // 1. Off by default: shows, after the link, never joins.
  let p = await open({}, DOT("bg-red-500"));
  out.placed = await p.evaluate(() => document.getElementById("join").nextElementSibling?.tagName);
  out.offText = await sub(p);
  await p.screenshot({ path: "/tmp/aj-idle.png" });
  await p.waitForTimeout(1500);
  out.offJoins = await joins(p);
  // open the menu, pick 5s
  await p.locator("kee-autojoin >> .pick").click();
  await p.waitForTimeout(200);
  out.menu = await p.evaluate(() => [...document.querySelector("kee-autojoin").shadowRoot.querySelectorAll(".menu button")].map((b) => b.textContent));
  await p.screenshot({ path: "/tmp/aj-menu.png" });
  await p.locator("kee-autojoin >> .menu button[data-s='5']").click();
  await p.waitForTimeout(1300);
  out.saved = await p.evaluate(() => window.__store.autoJoinDelay);
  out.runText = await sub(p);
  await p.screenshot({ path: "/tmp/aj-run.png" });
  await p.waitForTimeout(4500);
  out.joinsAfter = await joins(p);
  out.afterText = await sub(p);
  await p.waitForTimeout(2500);
  out.joinsLater = await joins(p);
  await p.close();

  // 2. Remembered delay, same match in a new page load of this tab would be sessionStorage; new page = new tab here.
  p = await open({ autoJoinDelay: 5 }, DOT("bg-red-500"));
  out.armedOnLoad = await sub(p);
  await p.locator("kee-autojoin >> .x").click();
  await p.waitForTimeout(6000);
  out.cancelJoins = await joins(p);
  out.cancelText = await sub(p);
  await p.close();

  // 3. Already in the game: never joins.
  p = await open({ autoJoinDelay: 5 }, DOT("bg-green-500"));
  await p.waitForTimeout(6000);
  out.inGameJoins = await joins(p);
  await p.close();

  // 4. Spectator (no dot): never joins.
  p = await open({ autoJoinDelay: 5 }, "");
  await p.waitForTimeout(6000);
  out.specJoins = await joins(p);
  await p.close();

  // 5. Click to join now.
  p = await open({ autoJoinDelay: 60 }, DOT("bg-red-500"));
  await p.locator("kee-autojoin >> .main").click();
  await p.waitForTimeout(300);
  out.nowJoins = await joins(p);
  await p.close();

  await browser.close();
  console.log(out);
  const ok = out.placed === "KEE-AUTOJOIN" && /Auto-Join Off/.test(out.offText) && out.offJoins === 0
    && out.menu.join(",") === "Off,5s,10s,30s,60s,2 min" && out.saved === 5 && /Joining in [345]s/.test(out.runText)
    && out.joinsAfter === 1 && out.joinsLater === 1 && /Opening Steam/.test(out.afterText)
    && /Joining in/.test(out.armedOnLoad) && out.cancelJoins === 0 && /Cancelled for this match/.test(out.cancelText)
    && out.inGameJoins === 0 && out.specJoins === 0 && out.nowJoins === 1;
  console.log(ok ? "PASS" : "FAIL");
  process.exit(ok ? 0 : 1);
})();
