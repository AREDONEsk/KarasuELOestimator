// Player thumbs (v9.0.2) on the whole extension, with a stand-in for the Supabase database. Usage: node test/thumbs.js  Saves test/thumbs-*.png.
// The database's own rules are tested in test/thumbs-sql.sh.
const path = require("path"), assert = require("assert"), fs = require("fs");
const kit = require("./kit"), { ME, MATCH, steamOf } = kit, HOST = "https://thumbs-test.supabase.co";
const MATCH_CSS = fs.readFileSync(path.join(__dirname, "render-row-roles.js"), "utf8").match(/KARASU_CSS = `([^`]+)`/)[1];
const withHost = (f, src) => (f === "thumbs.js" ? src.replace('HOST = ""', `HOST = "${HOST}"`).replace('KEY = ""', 'KEY = "sb_publishable_test"') : src);
const pages = (p) => (p.startsWith("/matches/") ? kit.html("match-finished.html").replace("</head>", `<style>${MATCH_CSS}</style></head>`) : p.startsWith("/players/") ? `<!doctype html><body style="background:#000;color:#ccc;font:13px sans-serif"><div class="profile-identity-standing"><span class="profile-identity-elo">1,320</span></div></body>` : null);
(async () => {
  // 1. Without an address the feature isn't there.
  let t = await kit.open({ pages });
  await t.go(`/matches/${MATCH}`, 2000);
  assert.equal(await t.page.locator("[data-kee-thumbs]").count(), 0, "no address: nothing on the page");
  await t.browser.close();

  // 2. With one.
  t = await kit.open({ pages, edit: withHost, scale: 2 });
  const { page, go, w } = t, calls = [], score = { [steamOf("rdo1337")]: { up: 12, down: null }, [steamOf("hidan")]: { up: 2, down: 7 } }, mine = {};
  let reply = "ok";
  await page.route(`${HOST}/**`, async (r) => {
    const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
    if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
    const fn = r.request().url().split("/").pop(), b = r.request().postDataJSON();
    calls.push([fn, b, r.request().headers()]);
    let out = reply;
    if (fn === "thumbs_get") out = b.p_ids.map((id) => ({ id, up: (score[id]?.up || 0) + (mine[id] === 1 ? 1 : 0), down: score[id]?.down ?? null, mine: mine[id] || 0 })).filter((x) => x.id !== steamOf("Torturak"));
    else if (reply === "ok") mine[b.p_target] = b.p_vote;
    r.fulfill({ status: 200, headers: cors, contentType: "application/json", body: JSON.stringify(out) });
  });
  const rows = () => page.evaluate(() => Object.fromEntries([...document.querySelectorAll(".match-overview__player")].map((li) => { const h = li.querySelector("[data-kee-thumbs]")?.shadowRoot; return [li.querySelector(".match-overview__player-name").textContent.trim(), h ? [...h.querySelectorAll(".p")].map((p) => `${p.tagName === "BUTTON" ? "b" : "s"}:${p.classList.contains("up") ? "up" : "dn"}${p.textContent}${p.classList.contains("on") ? "*" : ""}`).join(" ") + (h.querySelector(".n")?.textContent || "") : null]; })));
  await go(`/matches/${MATCH}`, 2000);
  assert.equal(calls.length, 0, "nothing sent before the answer");
  await page.screenshot({ path: path.join(__dirname, "thumbs-ask.png") });
  await page.locator('[data-kee-thumbs="ask"] button.y').click();
  await page.waitForTimeout(600);
  assert.equal(calls.length, 1, "one request for the whole match");
  assert.deepEqual([calls[0][1].p_ids.length, calls[0][1].p_voter], [10, null]);
  let r = await rows();
  assert.equal(r.rdo1337, "b:up12 b:dn"); assert.equal(r.hidan, "b:up2 b:dn7"); assert.equal(r.AREDONE, null, "no buttons on yourself"); assert.equal(r.Torturak, null, "a removed player has none");
  await page.locator(".match-overview__player", { hasText: "Hrdina" }).locator("[data-kee-thumbs] button.up").click();
  await page.waitForTimeout(600);
  r = await rows();
  assert.equal(r.Hrdina, "b:up1* b:dn");
  const v = calls.find((c) => c[0] === "thumbs_vote");
  assert.match(v[1].p_voter, /^[0-9a-f-]{36}$/); assert.equal(v[1].p_match, MATCH); assert.equal(v[1].p_target, steamOf("Hrdina")); assert.equal(v[1].p_vote, 1);
  assert.ok(calls.every((c) => c[0] === "thumbs_get" || !JSON.stringify(c[1]).includes(ME)), "a vote never says who you are");
  assert.ok(calls.every((c) => !JSON.stringify(c).includes(kit.KEY)), "the Karasu key never leaves for the database");
  reply = "limit";
  await page.locator(".match-overview__player", { hasText: "Killua" }).locator("[data-kee-thumbs] button.dn").click();
  await page.waitForTimeout(400);
  assert.equal((await rows()).Killua, "b:up b:dnVote limit reached");
  reply = "ok";
  await page.locator(".match-overview__player", { hasText: "Hrdina" }).locator("[data-kee-thumbs] button.up").click(); // again: taken back
  await page.waitForTimeout(600);
  assert.equal((await rows()).Hrdina, "b:up b:dn");
  await page.screenshot({ path: path.join(__dirname, "thumbs-match.png") });
  const n = calls.length; await page.waitForTimeout(1500); assert.equal(calls.length, n, "quiet afterwards");
  // Somebody's profile: the score only.
  await go(`/players/${steamOf("hidan")}`, 1500);
  assert.deepEqual(await page.evaluate(() => [...document.querySelector('[data-kee-thumbs="profile"]').shadowRoot.querySelectorAll(".p")].map((p) => p.tagName + p.textContent)), ["SPAN2", "SPAN7"]);
  // A live match: scores, no buttons. Switched off: nothing.
  w.live = true;
  await page.evaluate(() => { const x = JSON.parse(localStorage["t-local"] || "{}"); for (const k of Object.keys(x)) if (k.startsWith("ka:")) delete x[k]; localStorage["t-local"] = JSON.stringify(x); });
  await go(`/matches/${MATCH}`, 2000);
  r = await rows();
  assert.equal(r.rdo1337, "s:up12"); assert.equal(r.Hrdina, null, "no score, no buttons: nothing");
  await page.evaluate(() => window.__set("sync", { featThumbs: false }));
  await page.waitForTimeout(500);
  assert.equal(await page.locator("[data-kee-thumbs]").count(), 0, "off");
  assert.deepEqual(t.errors, []);
  await t.browser.close();

  // 3. The popup's switch and "Delete my votes".
  const { chromium } = require("playwright"), b = await chromium.launch(), p = await b.newPage({ viewport: { width: 800, height: 600 } });
  await p.route("**/thumbs.js", (r) => r.fulfill({ contentType: "text/javascript", body: withHost("thumbs.js", fs.readFileSync(path.join(kit.root, "thumbs.js"), "utf8")) }));
  await p.route(`${HOST}/**`, (r) => r.fulfill({ status: 200, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*" }, contentType: "application/json", body: "3" }));
  await p.addInitScript(() => { const d = { featThumbs: true, thumbsId: "00000000-0000-4000-8000-000000000001" }; window.__d = d;
    const area = (x) => ({ get: (q, cb) => cb({ ...(q && typeof q === "object" && !Array.isArray(q) ? q : {}), ...x }), set: (o, cb) => { Object.assign(x, o); cb?.(); }, remove: (k, cb) => { for (const i of [].concat(k)) delete x[i]; cb?.(); return Promise.resolve(); }, getBytesInUse: (_, cb) => cb(0), QUOTA_BYTES: 1e7 });
    window.chrome = { storage: { sync: area(d), local: area({}), onChanged: { addListener() {} } }, runtime: { id: "x", getManifest: () => ({ version: "0" }), getURL: (q) => q } }; });
  await p.goto("file://" + path.join(kit.root, "popup.html")); await p.click("#tabBtnTools"); await p.waitForTimeout(300);
  assert.ok(await p.isChecked("#featThumbs"));
  const heights = [await p.evaluate(() => Math.ceil(document.body.getBoundingClientRect().height))];
  await p.screenshot({ path: path.join(__dirname, "thumbs-popup.png") });
  await p.click("#thumbsForget"); await p.waitForTimeout(300);
  assert.equal(await p.textContent("#thumbsForget"), "3 votes deleted"); assert.ok(await p.isChecked("#featThumbs"), "the link doesn't flip the switch");
  assert.equal(await p.evaluate(() => window.__d.thumbsId), undefined);
  await p.click("#tabTools .dg .more"); heights.push(await p.evaluate(() => Math.ceil(document.body.getBoundingClientRect().height)));
  console.log("popup heights", heights); assert.ok(Math.max(...heights) < 600, "no scrollbar");
  await b.close();
  console.log("thumbs: all good");
})().catch((e) => { console.error(e); process.exit(1); });
