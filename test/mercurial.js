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
const rep = (b, at) => ({ suspicionBand: b, analyzedAt: at, map: "de_nuke" });
async function run(browser, { noApi = false, featProfile = true, unavailable = false } = {}) {
  const page = await browser.newPage({ viewport: { width: 520, height: 700 }, deviceScaleFactor: 2 }), reqs = [];
  await page.addInitScript((sync) => {
    const area = (data) => ({ get: (d, cb) => cb(typeof d === "string" || !d ? {} : { ...d, ...data }), set: (o, cb) => cb?.(), remove: () => {} });
    window.chrome = { runtime: { id: "demo" }, storage: { sync: area(sync), local: area({}), onChanged: { addListener() {} } } };
  }, { mySteam: "1", noApi, featProfile });
  await page.route("https://karasu.live/**", (r) => r.fulfill({ contentType: "text/html", body: html }));
  await page.route("https://api.karasu.live/**", (r) => {
    const u = new URL(r.request().url());
    if (!u.pathname.startsWith("/mercurial/")) return r.fulfill({ contentType: "application/json", body: '{"data":{}}' });
    reqs.push(u.pathname.split("/").pop() + u.search);
    const y = new Date().getFullYear();
    const body = u.pathname.endsWith("/reports") ? { items: [rep("high", `${y - 1}-03-02T12:00:00Z`), rep("high", `${y - 1}-02-01T12:00:00Z`)] }
      : unavailable ? { available: false, reason: "private" }
      : { available: true, aggregate: { demosAnalyzed: 40, avgSuspicionBand: "clean", suspicionDistribution: { clean: 34, low: 4, moderate: 0, high: 2, extreme: 0 } },
        recentReports: [rep("clean", `${y}-01-05T12:00:00Z`), rep("low", `${y}-01-03T12:00:00Z`), rep("clean", `${y}-01-02T12:00:00Z`)] };
    r.fulfill({ contentType: "application/json", body: JSON.stringify(body) });
  });
  page.on("pageerror", (x) => { console.error("page error:", x.message); process.exitCode = 1; });
  await page.goto("https://karasu.live/players/76561198000000042");
  for (const f of ["model.js", "content.js"]) await page.addScriptTag({ path: path.join(__dirname, "..", f) });
  await page.waitForTimeout(1800);
  const st = await page.evaluate(() => {
    const all = document.querySelectorAll("[data-kee-mercurial]"), r = all[0]?.shadowRoot;
    return { n: all.length, left: getComputedStyle(document.querySelector(".mercurial-summary")).display, next: all[0]?.nextElementSibling?.className,
      head: r?.querySelector(".hd")?.textContent, rows: [...(r?.querySelectorAll(".bx:not(.gh) .r") || [])].map((x) => [...x.children].map((c) => c.textContent).filter(Boolean).join(" ")) };
  });
  return { page, reqs, st };
}
(async () => {
  const browser = await chromium.launch();
  const [a, b, c, d] = await Promise.all([run(browser), run(browser, { noApi: true }), run(browser, { featProfile: false }), run(browser, { unavailable: true })]);
  check(a.st.n === 1 && a.st.left === "none", "one card, the left button is hidden");
  check(a.st.next === "profile-panel-footer", `above the footer (${a.st.next})`);
  check(a.st.head === "MercurialClean40 demos· +2 empty", a.st.head);
  check(a.st.rows.join("|") === `Clean 34 Jan 5|Low 4 Jan 3|Moderate 0 –|High 2 Mar 2, ${new Date().getFullYear() - 1}|Extreme 0 –`, a.st.rows.join(" | "));
  check(await a.page.evaluate(() => [...document.querySelector("[data-kee-mercurial]").shadowRoot.querySelectorAll(".bx:not(.gh) .lm > *")].map((x) => x.textContent).join("|")) === "Last match|Clean|Nuke|Jan 5", "last match row");
  const seen = (p) => p.evaluate(() => [...document.querySelector("[data-kee-mercurial]").shadowRoot.querySelectorAll(".bx:not(.gh) .r, .bx:not(.gh) .cut")].filter((x) => { const f = x.closest(".zf"); return !f || f.offsetHeight > 0; }).map((x) => x.className === "cut" ? "--" : x.firstChild.textContent).join());
  check(await seen(a.page) === "Clean,Low,--,High", `closed: only scores with demos (${await seen(a.page)})`);
  await a.page.screenshot({ path: path.join(__dirname, "mercurial.png") });
  const place = (p) => p.evaluate(() => [document.documentElement.scrollHeight, document.querySelector(".profile-panel-footer").getBoundingClientRect().top].join());
  const before = await place(a.page);
  await a.page.locator("[data-kee-mercurial] .bx:not(.gh)").hover(); await a.page.waitForTimeout(500);
  check(await seen(a.page) === "Clean,Low,Moderate,--,High,Extreme", `hover opens them all, in order (${await seen(a.page)})`);
  check(await place(a.page) === before, "opening moves nothing below it");
  await a.page.screenshot({ path: path.join(__dirname, "mercurial-open.png") });
  await a.page.mouse.move(2, 690); await a.page.waitForTimeout(500);
  check(await seen(a.page) === "Clean,Low,--,High", "closes again");
  check(await d.page.evaluate(() => !document.querySelector("[data-kee-mercurial]").shadowRoot.querySelector(".lm")), "no last match row without data");
  check(a.reqs.join() === "76561198000000042,reports?offset=0&band=high", `requests: ${a.reqs}`);
  await a.page.evaluate(() => document.querySelector("[data-kee-mercurial]").shadowRoot.querySelector(".hd").click());
  check(await a.page.evaluate(() => window.opened) === 1, "a click opens Karasu's tab");
  const click = (p, s) => p.evaluate((q) => { document.querySelector(q).click(); return [window.opened || 0, window.hist || 0, window.otherHit || 0].join(); }, s);
  check(await click(a.page, ".profile-panel-link") === "2,0,0", "View history opens the Mercurial tab instead");
  check(await click(a.page, "#other") === "2,0,1", "the Matches link is untouched");
  check(await click(c.page, ".profile-panel-link") === "0,1,0", "profile switch off: View history is Karasu's own");
  check(b.st.n === 1 && b.st.head === "MercurialClean" && !b.st.rows.length && !b.reqs.length, "No API mode: header only, no request");
  check(c.st.n === 0 && c.st.left !== "none" && !c.reqs.length, "profile switch off: Karasu's button stays");
  check(d.st.n === 1 && !d.st.rows.length && d.reqs.length === 1, "no Mercurial data: header only");
  await browser.close();
  if (bad) console.log(`${bad} failed`);
})();
