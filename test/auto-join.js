// Auto-Join (v6.6.9 card + slider): loads autojoin.js into a page with a fake Karasu match room connect row and a chrome.* shim.
// Checks: the card sits right above the Join Server row; Off by default (nothing clicked); the switch turns it on and is
// saved; with 0:05 it counts down and clicks Karasu's link once, never twice; Cancel stops it; in game (green dot) and
// spectators (no dot) never join; Join now; Karasu's own "Connect within" timer is used when present; the old
// v6.6.7 autoJoinDelay is carried over; slider past 4:30 shows the ban-risk note; joining by hand reads Joined (v6.7.3).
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
  const open = async (sync, dot, extra = "") => {
    const page = await browser.newPage({ viewport: { width: 700, height: 420 } });
    await page.route("https://karasu.live/**", (r) => r.fulfill({ contentType: "text/html", body: `<meta charset="utf-8"><body>${extra}${ROW(dot)}</body>` }));
    await page.goto("https://karasu.live/matches/0b516974-aaaa-bbbb-cccc-000000000001");
    await page.evaluate((sync) => {
      window.__joins = 0; window.__primes = 0;
      document.addEventListener("click", (e) => { const a = e.target.closest?.("a"); if (a && a.href.startsWith("steam://open/")) { e.preventDefault(); window.__primes++; } }, true);
      document.getElementById("join").addEventListener("click", (e) => { e.preventDefault(); window.__joins++; });
      const store = { ...sync }; window.__store = store;
      window.chrome = { runtime: { id: "x" }, storage: {
        sync: { get: (d, cb) => setTimeout(() => cb({ ...d, ...store }), 0), set: (o) => { Object.assign(store, o); } },
        onChanged: { addListener() {} } } };
    }, sync);
    await page.addScriptTag({ content: src });
    await page.waitForTimeout(300);
    return page;
  };
  const txt = (p) => p.evaluate(() => document.querySelector("kee-autojoin")?.shadowRoot.querySelector(".card")?.innerText.replace(/\s+/g, " ").trim());
  const joins = (p) => p.evaluate(() => window.__joins);

  let p = await open({}, DOT("bg-red-500"));
  out.placed = await p.evaluate(() => document.querySelector(".row").previousElementSibling?.tagName);
  out.offText = await txt(p);
  await p.waitForTimeout(1200);
  out.offJoins = await joins(p);
  await p.locator("kee-autojoin >> .sw").click();
  await p.waitForTimeout(200);
  out.savedOn = await p.evaluate(() => window.__store.autoJoinOn);
  out.onText = await txt(p);
  out.primes = await p.evaluate(() => window.__primes);
  out.primedSaved = await p.evaluate(() => window.__store.autoJoinPrimed);
  await p.locator("kee-autojoin >> .cancel").click();
  await p.locator("kee-autojoin >> .sw").click(); await p.locator("kee-autojoin >> .sw").click();
  await p.waitForTimeout(200);
  out.primes2 = await p.evaluate(() => window.__primes);
  await p.locator("kee-autojoin >> .lk").click();
  await p.waitForTimeout(200);
  out.primes3 = await p.evaluate(() => window.__primes);
  await p.close();

  p = await open({ autoJoinOn: true, autoJoinAt: 5 }, DOT("bg-red-500"));
  await p.waitForTimeout(1300);
  out.runText = await txt(p);
  await p.waitForTimeout(4500);
  out.joinsAfter = await joins(p);
  out.afterText = await txt(p);
  await p.waitForTimeout(2500);
  out.joinsLater = await joins(p);
  await p.close();

  p = await open({ autoJoinOn: true, autoJoinAt: 5 }, DOT("bg-red-500"));
  await p.locator("kee-autojoin >> .cancel").click();
  await p.waitForTimeout(6000);
  out.cancelJoins = await joins(p);
  out.cancelText = await txt(p);
  await p.close();

  p = await open({ autoJoinOn: true, autoJoinAt: 5 }, DOT("bg-green-500"));
  await p.waitForTimeout(6000);
  out.inGameJoins = await joins(p);
  await p.close();

  p = await open({ autoJoinOn: true, autoJoinAt: 5 }, "");
  await p.waitForTimeout(6000);
  out.specJoins = await joins(p);
  await p.close();

  p = await open({ autoJoinOn: true, autoJoinAt: 120 }, DOT("bg-red-500"));
  await p.locator("kee-autojoin >> .now").click();
  await p.waitForTimeout(300);
  out.nowJoins = await joins(p);
  await p.close();

  // Karasu's timer says 3:10 left = 1:50 gone; at 1:55 it joins within ~5 s, at 3:00 it waits.
  p = await open({ autoJoinOn: true, autoJoinAt: 115 }, DOT("bg-red-500"), `<span role="timer">3:10</span>`);
  await p.waitForTimeout(400);
  out.timerText = await txt(p);
  await p.evaluate(() => { document.querySelector('[role="timer"]').textContent = "3:04"; });
  await p.waitForTimeout(600);
  out.timerJoins = await joins(p);
  await p.close();

  // v6.7.3: joining by hand during the countdown reads "Joined"; the Steam link button isn't rebuilt every tick.
  p = await open({ autoJoinOn: true, autoJoinAt: 60, autoJoinPrimed: true }, DOT("bg-red-500"));
  out.lkSame = await p.evaluate(async () => { const r = document.querySelector("kee-autojoin").shadowRoot; const a = r.querySelector(".lk");
    await new Promise((res) => setTimeout(res, 800)); return a === r.querySelector(".lk"); });
  await p.evaluate(() => { document.querySelector(".connect-action .dot").outerHTML = '<div class="dot"><span class="bg-green-500"></span></div>'; });
  await p.waitForTimeout(500);
  out.manualText = await txt(p);
  out.manualJoins = await joins(p);
  await p.close();

  p = await open({ autoJoinDelay: 10 }, DOT("bg-red-500"));
  out.migrated = await txt(p);
  await p.close();

  p = await open({ autoJoinOn: true, autoJoinAt: 285 }, "");
  out.riskText = await txt(p);
  out.riskCls = await p.evaluate(() => document.querySelector("kee-autojoin").shadowRoot.querySelector(".card").className);
  await p.close();

  await browser.close();
  console.log(out);
  const ok = out.placed === "KEE-AUTOJOIN" && /NEW IN KARASU ELO ESTIMATOR/.test(out.offText) && /Auto-Join ?Off/.test(out.offText) && out.offJoins === 0
    && out.savedOn === true && out.primes === 1 && out.primedSaved === true && out.primes2 === 1 && out.primes3 === 2 && /Steam check/.test(out.onText) && /Joining in 0:30/.test(out.onText)
    && /Joining in 0:0[345]/.test(out.runText) && out.joinsAfter === 1 && out.joinsLater === 1 && /Opening Steam/.test(out.afterText)
    && out.cancelJoins === 0 && /Cancelled for this match/.test(out.cancelText)
    && out.inGameJoins === 0 && out.specJoins === 0 && out.nowJoins === 1
    && /Joining in 0:05/.test(out.timerText) && out.timerJoins === 1
    && /Joining in 0:10/.test(out.migrated) && /Ban risk/.test(out.riskText) && /smoking break/.test(out.riskText) && !/smoking/.test(out.onText) && /risk/.test(out.riskCls)
    && out.lkSame === true && /Joined/.test(out.manualText) && !/Cancelled/.test(out.manualText) && out.manualJoins === 0;
  console.log(ok ? "PASS" : "FAIL");
  process.exit(ok ? 0 : 1);
})();
