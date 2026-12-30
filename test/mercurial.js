// The Mercurial bar on a profile, API mocked: with a key above the left card's buttons, Best map in the middle and Total matches on
// the right (v8.2.1); without a key in the middle card. A click opens Karasu's tab.
// Usage: node test/mercurial.js. Saves test/mercurial.png.
const { chromium } = require("playwright");
const path = require("path");
let bad = 0;
const check = (ok, what) => { console.log(ok ? "ok" : "FAIL", what); if (!ok) { bad++; process.exitCode = 1; } };
const html = `<!doctype html><style>body{margin:0;padding:16px;background:#000;font:12px Inter,sans-serif;color:#8f8c84}section{width:440px;border:1px solid #1d1d21;border-radius:12px;padding:14px}</style>
<div class="profile-identity-content"><div class="profile-identity-credentials"><button type="button" class="mercurial-summary" onclick="window.opened=(window.opened||0)+1"><span class="mercurial-summary__name">Mercurial</span>
<span class="mercurial-summary__band" style="--band: hsl(142 70% 45%);">Clean</span></button></div><div class="profile-identity-actions"></div></div>
<section class="profile-summary-panel" aria-label="Last 30 games"><dl class="profile-form-tiles"></dl><div class="profile-rating-range">Current ELO</div><div class="profile-panel-footer"><button type="button" class="profile-panel-link" onclick="window.hist=(window.hist||0)+1">View history</button></div></section>
<section class="profile-summary-panel" aria-label="Recent matches"><div class="profile-panel-footer"><button type="button" class="profile-panel-link" id="other" onclick="window.otherHit=1">Matches</button></div></section>`;
async function run(browser, { featProfile = true, nokey = false } = {}) {
  const page = await browser.newPage({ viewport: { width: 520, height: 700 }, deviceScaleFactor: 2 });
  await require("./kit").shim(page);
  await page.addInitScript(({ nokey, ...sync }) => {
    if (nokey) window.KeeNoApi = { on: true, why: "key", ready: Promise.resolve(), onChange() {} };
    const area = (data) => ({ get: (d, cb) => cb(typeof d === "string" || !d ? {} : { ...d, ...data }), set: (o, cb) => cb?.(), remove: () => {} });
    window.chrome = { runtime: { id: "demo" }, storage: { sync: area(sync), local: area({}), onChanged: { addListener() {} } } };
  }, { mySteam: "1", featProfile, nokey });
  await page.route("https://karasu.live/**", (r) => r.fulfill({ contentType: "text/html", body: html }));
  page.on("pageerror", (x) => { console.error("page error:", x.message); process.exitCode = 1; });
  await page.goto("https://karasu.live/players/76561198000000042");
  for (const f of ["model.js", "content.js"]) await page.addScriptTag({ path: path.join(__dirname, "..", f) });
  await page.waitForTimeout(1800);
  const st = await page.evaluate(() => {
    const all = document.querySelectorAll("[data-kee-mercurial]"), r = all[0]?.shadowRoot;
    return { n: all.length, left: getComputedStyle(document.querySelector(".mercurial-summary")).display, next: all[0]?.nextElementSibling?.className,
      best: document.querySelector("[data-kee-bestmap]")?.nextElementSibling?.className, total: document.querySelector("[data-kee-totalmatches]")?.parentElement.getAttribute("aria-label"),
      head: r?.querySelector(".hd")?.textContent };
  });
  return { page, st };
}
(async () => {
  const browser = await chromium.launch();
  const [a, c, k] = await Promise.all([run(browser), run(browser, { featProfile: false }), run(browser, { nokey: true })]);
  check(a.st.n === 1 && a.st.left === "none", "one card, the left button is hidden");
  check(a.st.next === "profile-identity-actions", `left card, above the buttons (${a.st.next})`);
  check(a.st.best === "profile-panel-footer" && a.st.total === "Recent matches", `Best map in the middle, Total matches on the right (${a.st.best}, ${a.st.total})`);
  check(k.st.n === 1 && k.st.next === "profile-panel-footer" && !k.st.best, `no key: in the middle card (${k.st.next})`);
  check(a.st.head === "MercurialClean", a.st.head);
  await a.page.screenshot({ path: path.join(__dirname, "mercurial.png") });
  await a.page.evaluate(() => document.querySelector("[data-kee-mercurial]").shadowRoot.querySelector(".hd").click());
  check(await a.page.evaluate(() => window.opened) === 1, "a click opens Karasu's tab");
  const click = (p, s) => p.evaluate((q) => { document.querySelector(q).click(); return [window.opened || 0, window.hist || 0, window.otherHit || 0].join(); }, s);
  check(await click(a.page, ".profile-panel-link") === "1,1,0", "View history is Karasu's own");
  check(await click(k.page, ".profile-panel-link") === "1,0,0", "no key: View history opens the Mercurial tab instead");
  check(await click(a.page, "#other") === "1,1,1", "the Matches link is untouched");
  check(await click(c.page, ".profile-panel-link") === "0,1,0", "profile switch off: View history is Karasu's own");
  check(c.st.n === 0 && c.st.left !== "none", "profile switch off: Karasu's button stays");
  await browser.close();
  if (bad) console.log(`${bad} failed`);
})();
