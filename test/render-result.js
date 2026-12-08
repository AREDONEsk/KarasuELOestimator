// Renders test/match-result.html (Karasu's sidebar user block), changes the sidebar Elo as if a game
// just ended, and captures the post-match count-up card while it counts and once it has landed.
// The API is mocked: the first form request finds the game not recorded yet, the second has it.
// Saves test/result-win-*.png / result-loss-*.png. Usage: node test/render-result.js
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
const ME = "76561198082306844";
const run = async (from, to, prior, after, tag) => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 760, height: 520 }, deviceScaleFactor: 2 });
  require("./gq-split").install(page);
  await page.addInitScript(({ ME, prior }) => {
    const area = (data) => ({ get: (d, cb) => cb({ ...d, ...data }), set: () => {} });
    window.chrome = { runtime: { id: "demo" }, storage: { sync: area({ mySteam: ME }),
      local: area({ lbForm: { [ME]: { r: prior, n: 30, r10: prior, t: Date.now() } } }), onChanged: { addListener() {} } } };
  }, { ME, prior });
  let asked = 0;
  await page.route("https://karasu.live/**", (r) => r.fulfill({ contentType: "text/html", body: fs.readFileSync(path.join(__dirname, "match-result.html")) }));
  await page.route("https://api.karasu.live/**", (r) => {
    const q = JSON.parse(r.request().postData() || "{}").query || "";
    if (!/updated_elo }/.test(q) || !/limit: 1\)/.test(q)) return r.fulfill({ contentType: "application/json", body: '{"data":{}}' });
    asked++;
    const ready = asked >= 2;
    const h = Array.from({ length: 30 }, (_, i) => ({ match_id: i === 0 && ready ? "new" : "m" + i, hltv_rating: after }));
    r.fulfill({ contentType: "application/json", body: JSON.stringify({ data: { e: [{ match_id: ready ? "new" : "old", updated_elo: ready ? to : from }], h } }) });
  });
  for (const f of ["model.js", "session.js", "content.js"]) await page.route("**/__ext/" + f, (r) => r.fulfill({ contentType: "text/javascript", body: fs.readFileSync(path.join(__dirname, "..", f)) }));
  await page.goto("https://karasu.live/matches/demo");
  await page.evaluate((from) => { const b = document.getElementById("elo"); b.firstChild.textContent = String(from); }, from);
  for (const f of ["model.js", "session.js", "content.js"]) await page.addScriptTag({ url: "/__ext/" + f });
  await page.waitForTimeout(800);
  await page.evaluate((to) => { const b = document.getElementById("elo"); b.firstChild.textContent = String(to); b.setAttribute("aria-label", "ELO " + to); }, to);
  await page.waitForTimeout(1000);
  await page.screenshot({ path: path.join(__dirname, `result-${tag}-counting.png`) });
  await page.waitForTimeout(12500);
  await page.mouse.move(130, 300);
  const card = await page.$("[data-kee-result]");
  await card.hover();
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(__dirname, `result-${tag}-landed.png`) });
  const text = await page.evaluate(() => document.querySelector("[data-kee-result]")?.shadowRoot.querySelector(".c").textContent);
  await browser.close();
  return text;
};
// No sidebar (narrow window): the game is noticed when it turns up in the session cache, and the card
// floats bottom right.
const noSidebar = async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 760, height: 520 }, deviceScaleFactor: 2 });
  require("./gq-split").install(page);
  await page.addInitScript(({ ME }) => {
    const ls = [];
    const area = (name, data) => ({ get: (d, cb) => cb({ ...d, ...Object.fromEntries(Object.keys(d).filter((k) => k in data).map((k) => [k, data[k]])) }),
      set: (o) => { const c = {}; for (const [k, v] of Object.entries(o)) { c[k] = { oldValue: data[k], newValue: v }; data[k] = v; } ls.forEach((f) => f(c, name)); } });
    const g = (id, pre, d) => ({ id, t: Date.now() - 3600e3, win: d > 0, d, pre, post: pre + d, h: 1.1, n: 24 });
    window.__game = g("new", 1482, 21);
    window.chrome = { runtime: { id: "demo" }, storage: { sync: area("sync", { mySteam: ME }),
      local: area("local", { lbForm: { [ME]: { r: 1.18, n: 30, r10: 1.18, t: Date.now() } }, sessionCache: { steam: ME, t: Date.now(), games: [g("old", 1460, 22)] } }),
      onChanged: { addListener: (f) => ls.push(f) } } };
  }, { ME });
  await page.route("https://karasu.live/**", (r) => r.fulfill({ contentType: "text/html",
    body: fs.readFileSync(path.join(__dirname, "match-result.html"), "utf8").replace(/<aside>[\s\S]*<\/aside>/, "") }));
  await page.route("https://api.karasu.live/**", (r) => {
    const h = Array.from({ length: 30 }, (_, i) => ({ match_id: i === 0 ? "new" : "m" + i, hltv_rating: 1.24 }));
    r.fulfill({ contentType: "application/json", body: JSON.stringify({ data: { e: [{ match_id: "new", updated_elo: 1503 }], h } }) });
  });
  await page.goto("https://karasu.live/matches/demo");
  for (const f of ["model.js", "session.js", "content.js"]) await page.addScriptTag({ path: path.join(__dirname, "..", f) });
  await page.waitForTimeout(800);
  await page.evaluate((ME) => chrome.storage.local.set({ sessionCache: { steam: ME, t: Date.now(), games: [window.__game] } }), ME);
  await page.waitForTimeout(6000);
  await page.screenshot({ path: path.join(__dirname, "result-nosidebar.png") });
  const out = await page.evaluate(() => { const h = document.querySelector("[data-kee-result]"); return h && { text: h.shadowRoot.querySelector(".c").textContent, right: h.style.right }; });
  await browser.close();
  return out;
};
// v5.0.9: another player's ELO button down the left edge (the minimal match room opened from a
// profile's match history, the sidebar gone or covered) is never taken as your Elo changing.
const otherPlayer = async (keepSidebar) => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 760, height: 520 } });
  require("./gq-split").install(page);
  await page.addInitScript(({ ME }) => {
    const area = (data) => ({ get: (d, cb) => cb({ ...d, ...data }), set: () => {} });
    window.chrome = { runtime: { id: "demo" }, storage: { sync: area({ mySteam: ME }),
      local: area({ lbForm: { [ME]: { r: 1.2, n: 30, r10: 1.2, t: Date.now() } } }), onChanged: { addListener() {} } } };
  }, { ME });
  await page.route("https://karasu.live/**", (r) => r.fulfill({ contentType: "text/html", body: fs.readFileSync(path.join(__dirname, "match-result.html")) }));
  await page.route("https://api.karasu.live/**", (r) => r.fulfill({ contentType: "application/json", body: '{"data":{}}' }));
  await page.goto("https://karasu.live/matches/demo");
  await page.evaluate(() => { document.getElementById("elo").firstChild.textContent = "1551"; });
  for (const f of ["model.js", "session.js", "content.js"]) await page.addScriptTag({ path: path.join(__dirname, "..", f) });
  await page.waitForTimeout(800);
  await page.evaluate((keep) => {
    if (!keep) document.querySelector("aside").remove();
    const row = document.createElement("div");
    row.style.cssText = "position:fixed;left:20px;bottom:40px;z-index:5;display:flex;gap:8px;background:#222";
    row.innerHTML = '<div class="min-w-0"><div class="truncate"><a href="/players/76561190000000001">someone</a></div>'
      + '<button aria-label="ELO, primary Level 4 1462"><span>1462</span></button></div>';
    document.body.append(row);
  }, keepSidebar);
  await page.waitForTimeout(3000);
  const out = await page.evaluate(() => !!document.querySelector("[data-kee-result]"));
  await browser.close();
  return out;
};
(async () => {
  for (const keep of [true, false]) {
    const shown = await otherPlayer(keep);
    console.log(`other player's Elo, sidebar ${keep ? "kept" : "gone"}: card ${shown ? "SHOWN" : "not shown"}`);
    if (shown) { console.error("FAIL"); process.exit(1); }
  }
  const ns = await noSidebar();
  console.log("no sidebar:", ns);
  if (!ns || ns.right !== "20px" || !/1,503\+21/.test(ns.text)) { console.error("FAIL"); process.exit(1); }
  const win = await run(1482, 1503, 1.18, 1.24, "win");
  const loss = await run(1503, 1481, 1.24, 1.17, "loss");
  console.log("win:", win, "\nloss:", loss);
  if (!/1,503\+21/.test(win) || !/FORM/.test(win) || !/1,481−22/.test(loss)) { console.error("FAIL"); process.exit(1); }
  console.log("OK");
})();
