// The Mercurial card in the middle of a profile (v7.9.8), API mocked: it moves out of the left card, one row per score with the
// latest date, extra requests only for scores missing from the 5 newest demos, a click opens Karasu's tab, No API mode keeps the header.
// Usage: node test/mercurial.js. Saves test/mercurial.png.
const { chromium } = require("playwright");
const path = require("path");
let bad = 0;
const check = (ok, what) => { console.log(ok ? "ok" : "FAIL", what); if (!ok) { bad++; process.exitCode = 1; } };
const html = `<!doctype html><style>body{margin:0;padding:16px;background:#000;font:12px Inter,sans-serif;color:#8f8c84}section{width:440px;border:1px solid #1d1d21;border-radius:12px;padding:14px}</style>
<div class="profile-identity-credentials"><button type="button" class="mercurial-summary" onclick="window.opened=(window.opened||0)+1"><span class="mercurial-summary__name">Mercurial</span>
<span class="mercurial-summary__band" style="--band: hsl(142 70% 45%);">Clean</span></button></div>
<section class="profile-summary-panel" aria-label="Last 30 games"><dl class="profile-form-tiles"></dl><div class="profile-rating-range">Current ELO</div><div class="profile-panel-footer"><button type="button" class="profile-panel-link" onclick="window.hist=(window.hist||0)+1">View history</button></div></section>
<section class="profile-summary-panel" aria-label="Recent matches"><div class="profile-panel-footer"><button type="button" class="profile-panel-link" id="other" onclick="window.otherHit=1">Matches</button></div></section>`;
async function run(browser, { noApi = false, featProfile = true } = {}) {
  const page = await browser.newPage({ viewport: { width: 520, height: 700 }, deviceScaleFactor: 2 });
  await require("./kit").shim(page);
  await page.addInitScript((sync) => {
    const area = (data) => ({ get: (d, cb) => cb(typeof d === "string" || !d ? {} : { ...d, ...data }), set: (o, cb) => cb?.(), remove: () => {} });
    window.chrome = { runtime: { id: "demo" }, storage: { sync: area(sync), local: area({}), onChanged: { addListener() {} } } };
  }, { mySteam: "1", noApi, featProfile });
  await page.route("https://karasu.live/**", (r) => r.fulfill({ contentType: "text/html", body: html }));
  page.on("pageerror", (x) => { console.error("page error:", x.message); process.exitCode = 1; });
  await page.goto("https://karasu.live/players/76561198000000042");
  for (const f of ["model.js", "content.js"]) await page.addScriptTag({ path: path.join(__dirname, "..", f) });
  await page.waitForTimeout(1800);
  const st = await page.evaluate(() => {
    const all = document.querySelectorAll("[data-kee-mercurial]"), r = all[0]?.shadowRoot;
    return { n: all.length, left: getComputedStyle(document.querySelector(".mercurial-summary")).display, next: all[0]?.nextElementSibling?.className,
      head: r?.querySelector(".hd")?.textContent };
  });
  return { page, st };
}
(async () => {
  const browser = await chromium.launch();
  const [a, b, c] = await Promise.all([run(browser), run(browser, { noApi: true }), run(browser, { featProfile: false })]);
  check(a.st.n === 1 && a.st.left === "none", "one card, the left button is hidden");
  check(a.st.next === "profile-panel-footer", `above the footer (${a.st.next})`);
  check(a.st.head === "MercurialClean", a.st.head);
  await a.page.screenshot({ path: path.join(__dirname, "mercurial.png") });
  await a.page.evaluate(() => document.querySelector("[data-kee-mercurial]").shadowRoot.querySelector(".hd").click());
  check(await a.page.evaluate(() => window.opened) === 1, "a click opens Karasu's tab");
  const click = (p, s) => p.evaluate((q) => { document.querySelector(q).click(); return [window.opened || 0, window.hist || 0, window.otherHit || 0].join(); }, s);
  check(await click(a.page, ".profile-panel-link") === "2,0,0", "View history opens the Mercurial tab instead");
  check(await click(a.page, "#other") === "2,0,1", "the Matches link is untouched");
  check(await click(c.page, ".profile-panel-link") === "0,1,0", "profile switch off: View history is Karasu's own");
  check(b.st.n === 1 && b.st.head === "MercurialClean", "No API mode: the same button");
  check(c.st.n === 0 && c.st.left !== "none", "profile switch off: Karasu's button stays");
  await browser.close();
  if (bad) console.log(`${bad} failed`);
})();
