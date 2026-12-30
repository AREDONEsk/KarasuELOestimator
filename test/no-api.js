// No API mode (v7.8.9, noapi.js): with the switch on, no page may send anything to Karasu's API. Checks the match room (win
// chance and FORM from the page), a profile (Plays like), the queue page and the leaderboard (FORM of players seen before),
// the red box, the popup, and switching the mode off and on in an open tab. Every request that gets out is counted.
// Usage: node test/no-api.js   Saves test/no-api-*.png.
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path"), assert = require("assert");
const root = path.join(__dirname, ".."), ME = "76561198082306844", THEM = "76561198000000042";
const SCRIPTS = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8")).content_scripts[0].js;
const read = (f) => fs.readFileSync(path.join(__dirname, f), "utf8");
const tiles = (r) => `<section class="profile-summary-panel" aria-label="Last 30 games"><dl class="profile-form-tiles"><div class="profile-form-tile"><dt>Wins / Losses</dt><dd>20/10<span>67%</span></dd></div>
<div class="profile-form-tile"><dt>ELO gained</dt><dd>+242<span>x</span></dd></div><div class="profile-form-tile"><dt>Rating</dt><dd>${r}<span>Average</span></dd></div></dl>
<div class="profile-rating-range">Peak</div></section><section class="profile-summary-panel" aria-label="Recent matches"><ul class="profile-form-matches"></ul></section>`;
const profile = `<!doctype html><body style="background:#000;color:#ccc;font:13px sans-serif"><h1 class="profile-identity-name" title="Kowal">Kowal</h1>
<div class="profile-identity-standing" style="width:380px"><div class="profile-identity-rating-line"><span class="profile-identity-elo">1,415</span></div></div>${tiles("1.45")}</body>`;
const row = (i, name, steam, elo) => `<tr class="leaderboard-row"><td>${i}</td><td><a class="leaderboard-player" href="/players/${steam}">${name}</a></td><td>${elo}</td><td>5</td><td>1–1</td><td>50%</td><td>SK</td></tr>`;
const board = `<!doctype html><body style="background:#000;color:#ccc;font:13px sans-serif"><div class="leaderboard-boards"><button class="leaderboard-board">Global</button><button class="leaderboard-board">Weekly</button><button class="leaderboard-board">Country</button></div>
<div class="leaderboard-results"><table class="leaderboard-table"><thead><tr><th>#</th><th>Player</th><th>ELO</th><th>Lvl</th><th>W–L</th><th>W/L%</th><th>Country</th></tr></thead><tbody>
${row(1, "rdo1337", "76561198000000001", "1,530")}${row(2, "Kowal", THEM, "1,430")}${row(3, "hidan", "76561198000000003", "2,900")}${row(4, "Nobody", "76561198000000004", "900")}</tbody></table></div></body>`;
(async () => {
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: 1480, height: 1000 }, deviceScaleFactor: 2 })).newPage();
  const sent = [];
  page.on("pageerror", (e) => { console.error("page error:", e.message); process.exitCode = 1; });
  page.on("request", (q) => { if (/api\.karasu\.live|karasu\.live\/api\//.test(q.url())) sent.push(`${q.url()} ${(q.postData() || "").slice(0, 120)}`); });
  await page.route("**/*", (r) => {
    const u = new URL(r.request().url()), p = u.pathname;
    if (u.hostname !== "karasu.live" || p.startsWith("/api/")) return r.fulfill({ status: 500, body: "" });
    r.fulfill({ contentType: "text/html", body: p === "/play" ? read("queue.html") : p === "/leaderboard" ? board : p.startsWith("/players/") ? profile : read("match-finished.html") });
  });
  await page.addInitScript(([ME]) => {
    window.PARTY = [["AREDONE", 785, true], ["Kowal", 1415], ["Unknown", 1000], null, null];
    const subs = [], boot = { sync: { mySteam: ME, noApi: true, rating: 1.1, ratingAuto: true, featFancyQueue: true }, local: { obsKey: "test-key-test-key-test-key" } };
    const all = (a) => ({ ...boot[a], ...JSON.parse(localStorage.getItem(`t-${a}`) || "{}") });
    const set = (a) => (o, cb) => {
      const x = all(a), c = Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { oldValue: x[k], newValue: v }]));
      localStorage.setItem(`t-${a}`, JSON.stringify({ ...x, ...o })); setTimeout(() => { subs.forEach((f) => f(c, a)); cb?.(); }, 0);
    };
    const get = (a) => (d, cb) => { const x = all(a), k = d == null ? Object.keys(x) : typeof d === "string" ? [d] : Object.keys(d);
      cb({ ...(d && typeof d === "object" ? d : {}), ...Object.fromEntries(k.filter((q) => q in x).map((q) => [q, x[q]])) }); };
    window.__set = (a, o) => set(a)(o); window.__all = all;
    const area = (a) => ({ get: get(a), set: set(a), remove() {}, getBytesInUse: (_, cb) => cb(1000), QUOTA_BYTES: 1e7 });
    window.chrome = { runtime: { id: "demo", getURL: (p) => p, getManifest: () => ({ version: "0" }) }, permissions: { contains: async () => false }, storage: { sync: area("sync"), local: area("local"), onChanged: { addListener: (f) => subs.push(f) } } };
  }, [ME]);
  const go = async (p, ms = 3500) => {
    await page.goto("https://karasu.live" + p);
    for (const f of SCRIPTS) await page.addScriptTag({ path: path.join(root, f) });
    await page.waitForTimeout(ms);
  };
  const box = () => page.evaluate(() => document.querySelector("[data-kee-noapi]")?.shadowRoot.querySelector(".b").innerText.replace(/\s+/g, " ") || null);
  const shot = (n) => page.screenshot({ path: path.join(__dirname, `no-api-${n}.png`) });
  const none = (where) => assert.deepEqual(sent, [], `${where}: nothing sent to Karasu`);

  await go("/matches/0b6d0f1e-1234-4abc-9def-0123456789ab");
  none("match room");
  assert.match(await box(), /No API mode is on.*some features are hidden/, "red box");
  const panel = await page.evaluate(() => document.querySelector("[data-kee-box]")?.shadowRoot.querySelector(".grid, .wide, div")?.innerText.replace(/\s+/g, " "));
  console.log("match panel:", panel?.slice(0, 260));
  assert.match(panel || "", /\d+\s?%/, "win chance");
  const forms = await page.evaluate(() => [...document.querySelectorAll(".match-overview__player")].map((li) => [...li.querySelectorAll("[data-kee-row]")].map((x) => x.shadowRoot?.textContent.replace(/[\s\S]*}/, "").trim()).join(" ")));
  console.log("rows:", forms.slice(0, 3));
  assert.ok(forms.every((x) => /form/i.test(x)), "FORM on every match row");
  // Compact player stats only restyle Karasu's own cells, so they stay on (v7.9.5).
  assert.ok(await page.evaluate(() => !!document.getElementById("kee-compact")), "compact player stats");
  // Win streak from Karasu's own flame (v7.9.4): the first listed player's tile gets the bonus once the flame is there.
  const tile = () => page.evaluate(() => { const t = document.querySelector("[data-kee-box]").shadowRoot.querySelector(".tile.w"); return { text: t.innerText.replace(/\s+/g, " "), win: parseInt(t.querySelector("b").textContent.replace(/[^\d]/g, ""), 10), tip: [t, ...t.querySelectorAll("[title]")].map((x) => x.title).join(" ") }; });
  const flame = async (label, txt) => { await page.evaluate(([label, txt]) => { const li = document.querySelector(".match-overview__player"); li.querySelector(".is-streak")?.parentElement.remove();
    if (label != null) li.querySelector(".match-overview__name").insertAdjacentHTML("beforeend", `<span style="display:contents"><button class="match-overview__badge is-streak" aria-label="${label}">${txt}</button></span>`); }, [label, txt]); await page.waitForTimeout(900); return tile(); };
  const t0 = await tile(), t3 = await flame("Win streak", ""), t2 = await flame("2 wins in a row", "2"), tl = await flame("5 losses in a row", "5"), tx = await flame(null);
  console.log("flame:", { t0, t3, t2, tl, tx });
  assert.match(t3.tip, /win streak.*×1\.2 /, "flame: ×1.2"); assert.match(t2.tip, /×1\.15 /, "2 wins: ×1.15");
  assert.doesNotMatch(t0.tip + tl.tip + tx.tip, /win streak/, "no flame or a loss streak: no bonus");
  none("flame");
  await flame("Win streak", "");
  await shot("match");

  await go(`/players/${THEM}`);
  none("profile");
  const parts = await page.evaluate(() => Object.fromEntries(["profile", "consistency", "behaviour", "bestmap", "total", "cmpbtn"].map((k) => [k, document.querySelectorAll(`[data-kee-${k}]`).length])));
  console.log("profile:", parts);
  assert.equal(parts.profile, 1, "Plays like is there");
  assert.ok(!parts.consistency && !parts.behaviour && !parts.bestmap && !parts.cmpbtn, "nothing that needs Karasu's answers, no grey placeholders");
  await shot("profile");
  await page.waitForTimeout(300);
  await go("/players/" + THEM, 2000); // leaves the note saved
  assert.ok((await page.evaluate(() => window.__all("local").seenForms))?.[`s:${THEM}`]?.r === 1.45, "the form is noted by Steam ID");

  await go("/play", 5000);
  none("queue page");
  const q = await page.evaluate(() => [...document.querySelectorAll(".party-slots > div")].map((w) => w.querySelector(':scope > [data-kee-q="card"], :scope > [data-kee-queue="card"]')?.shadowRoot.textContent.replace(/[\s\S]*}/, "").trim() || [...w.children].filter((c) => c.shadowRoot && /form/i.test(c.shadowRoot.textContent.replace(/[\s\S]*}/, ""))).map((c) => c.shadowRoot.textContent.replace(/[\s\S]*}/, "")).join("") || null));
  console.log("queue forms:", q);
  assert.match(q[0] || "", /form/i, "you: from the match room");
  assert.match(q[1] || "", /form/i, "a mate seen on their profile");
  assert.equal(q[2], null, "nobody seen before: no form");
  assert.equal(await page.evaluate(() => [...document.querySelectorAll("*")].some((e) => { const w = e.shadowRoot?.querySelector(".p .w"); return w && !w.hidden; })), false, "no estimated wait");
  await shot("queue");

  await go("/leaderboard");
  none("leaderboard");
  const lb = await page.evaluate(() => [...document.querySelectorAll("tr.leaderboard-row")].map((tr) => { const td = tr.querySelector('[data-kee-row="lb"]'); return td?.firstChild.shadowRoot.textContent.replace(/[\s\S]*}/, "").trim(); }));
  console.log("leaderboard forms:", lb);
  assert.match(lb[0], /\d,\d{3}/, "seen by name in the match room");
  assert.match(lb[1], /\d,\d{3}/, "seen on their profile");
  assert.equal(lb[2], "–", "same name but a very different Elo: not them");
  assert.equal(lb[3], "–");
  assert.equal(await page.locator("[data-kee-lbt]").count(), 1, "the Friends board reads Karasu's page, so it stays");
  await shot("leaderboard");

  // Closing the box keeps it closed; turning the mode off and on works in an open tab.
  await page.evaluate(() => document.querySelector("[data-kee-noapi]").shadowRoot.querySelector(".x").click());
  assert.equal(await box(), null, "closed");
  await go("/leaderboard", 800);
  assert.equal(await box(), null, "stays closed after a reload");
  assert.equal(await page.evaluate(() => window.__all("local").noApiShut), "hand", "closed for every tab");
  none("so far");
  await page.evaluate(() => window.__set("sync", { noApi: false }));
  await page.waitForTimeout(1500);
  assert.ok(sent.length > 0, "off: requests go out again");
  await page.evaluate(() => window.__set("sync", { noApi: true }));
  await page.waitForTimeout(1500);
  sent.length = 0;
  assert.match(await box(), /No API mode/, "on again: the box is back");
  await page.waitForTimeout(4000);
  none("on again");
  assert.equal(await page.evaluate(() => document.querySelector("[data-kee-noapi]").shadowRoot.querySelector(".off")), null, "no turn-off button in the box");
  await page.evaluate(() => window.__set("sync", { noApi: false }));
  await page.waitForTimeout(300);
  assert.equal(await box(), null);

  // Popup.
  await page.evaluate(() => 0);
  const pop = await page.context().newPage();
  pop.on("pageerror", (e) => { console.error("popup error:", e.message); process.exitCode = 1; });
  await pop.setViewportSize({ width: 800, height: 600 });
  await pop.addInitScript(() => { window.chrome = { runtime: { id: "x", getURL: (p) => p, getManifest: () => ({ version: "7.8.9" }) }, permissions: { contains: async () => false },
    storage: { sync: { get: (d, cb) => cb({ ...(typeof d === "object" ? d : {}), noApi: true }), set: (o) => { window.__got = o; }, remove() {} }, local: { get: (d, cb) => cb({ ...(d && typeof d === "object" ? d : {}) }), set() {}, remove() {}, getBytesInUse: (_, cb) => cb(1) }, onChanged: { addListener() {} } } }; });
  await pop.goto("file://" + path.join(root, "popup.html"));
  await pop.waitForTimeout(300);
  await pop.click("#tabBtnMain");
  assert.equal(await pop.locator("#napiNote").isVisible(), true, "red note on the Overview tab");
  await pop.screenshot({ path: path.join(__dirname, "no-api-popup.png") });
  await pop.click("#tabBtnTools");
  assert.equal(await pop.locator("#hText").textContent(), "No API mode is on");
  assert.equal(await pop.locator("#hTest").isDisabled(), true);
  await pop.screenshot({ path: path.join(__dirname, "no-api-tools.png") });
  await pop.click("#noApi + span");
  assert.equal(await pop.evaluate(() => window.__got.noApi), false);
  console.log("PASS");
  await browser.close();
})().catch((e) => { console.error("FAIL", e.message); process.exit(1); });
