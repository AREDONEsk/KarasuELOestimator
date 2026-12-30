// Friends board on the leaderboard (v6.6.6). A copy of Karasu's leaderboard toolbar,
// podium and results, with Karasu's store faked (#__nuxt.__vue_app__ pinia: 3 friends, 1 pending) and the
// API mocked. Clicks Friends, searches, and goes back with Karasu's Global tab.
// Saves test/lbx-friends.png. Usage: node test/render-lbx.js
const { chromium } = require("playwright");
const path = require("path");
const ME = "76561198082306844";
const P = (id, name, cc, elo, w, l) => ({ steam_id: id, name, avatar_url: null, custom_avatar_url: null, country: cc, elo: { competitive: elo }, wins: w, losses: l });
const PLAYERS = [P("76561198000000011", "kowal", "PL", 2210, 120, 80), P("76561198000000012", "vex", "BG", 1395, 30, 34),
  P("76561198000000013", "mls", "SK", 980, 12, 20), P("76561198000000014", "pending_guy", "RO", 3000, 1, 1)];
const row = (r, id, n, cc, elo) => `<tr class="leaderboard-row relative cursor-pointer transition-colors hover:bg-muted/40" tabindex="0"><td class="relative px-4 py-3 text-center"><span>${r}</span></td><td class="px-4 py-2.5"><a href="/players/${id}" class="leaderboard-player">${n}</a></td><td class="px-4 py-3 text-right">${elo}</td><td class="px-4 py-3 text-center"><span class="leaderboard-level">Level 5</span></td><td class="px-4 py-3 text-center">10–5</td><td class="px-4 py-3 text-center"><span>67%</span></td><td class="px-4 py-3 text-center"><div data-v-90f0b839="" class="timezone-flag inline-block" role="img" title="x">${cc}</div></td></tr>`;
const html = `<!doctype html><html lang="en"><head><style>
  body{margin:0;background:#0b0b0d;color:#e7e5e4;font:14px sans-serif;--border:240 4% 16%;--muted-foreground:40 4% 54%;--foreground:40 20% 95%;--primary:191 87% 48%;--destructive:0 80% 60%}
  .leaderboard-boards{display:flex;gap:4px}.leaderboard-board{height:36px;padding:0 16px;font:700 12px sans-serif;border:0;color:rgb(143,140,132);background:rgba(244,243,239,.035)}
  .leaderboard-board.is-active{color:rgb(16,190,229);background:rgba(16,190,229,.12)} .leaderboard-toolbar{display:flex;justify-content:space-between;padding:12px}
  table{width:100%;border-collapse:collapse} td,th{padding:8px 12px} .leaderboard-results{border:1px solid #222;margin:12px} img{width:40px;height:40px}
  .grid{display:grid;grid-template-columns:52px 1fr;align-items:center;color:inherit;text-decoration:none} .bg-primary\\/10{background:rgba(16,190,229,.1)}
  </style></head><body><div id="__nuxt">
  <div class="leaderboard-toolbar mt-3"><div class="leaderboard-boards"><button type="button" class="leaderboard-board is-active" id="kg">Global</button><button type="button" class="leaderboard-board text-muted-foreground">Weekly</button><button type="button" class="leaderboard-board text-muted-foreground" id="kc">Country</button></div>
  <div class="leaderboard-search relative"><input placeholder="Search player…"></div></div>
  <div class="leaderboard-podium mt-6" id="pod">PODIUM</div>
  <div class="leaderboard-results mt-6" id="kres"><div class="overflow-x-auto"><table class="leaderboard-table w-full border-collapse"><thead><tr><th>#</th><th>Player</th><th>ELO</th><th>Lvl</th><th>W–L</th><th>W/L%</th><th>Country</th></tr></thead><tbody>
  ${row(1, "76561198000000099", "global1", "RO", "2,999")}${row(2, "76561198000000098", "global2", "BG", "2,900")}</tbody></table></div></div>
  </div></body></html>`;
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1100, height: 640 } });
  await require("./kit").shim(page, require("./kit").world({ elo: 1758 }));
  const asked = [];
  await page.addInitScript(([me]) => {
    const area = (data) => ({ get: (d, cb) => setTimeout(() => cb({ ...(typeof d === "object" && d ? d : {}), ...data })), set: () => {}, remove: () => {}, getBytesInUse: (k, cb) => cb(0) });
    window.chrome = { runtime: { id: "demo" }, storage: { sync: area({ mySteam: me, myElo: 1758 }), local: area({}), onChanged: { addListener() {} } } };
    localStorage.setItem("karasu:me", JSON.stringify({ steam_id: me, name: "AREDONE", country: "SK" }));
  }, [ME]);
  await page.route("https://karasu.live/**", (r) => {
    const u = new URL(r.request().url());
    if (u.pathname.startsWith("/api/")) asked.push(u.pathname);
    r.fulfill({ contentType: "text/html", body: html });
  });
  await page.goto("https://karasu.live/leaderboard");
  // Karasu's store: 3 accepted friends + 1 pending.
  await page.evaluate(([me, P]) => {
    document.getElementById("__nuxt").__vue_app__ = { config: { globalProperties: { $pinia: { state: { value: {
      auth: { me: { steam_id: me } },
      matchmaking: { friendsLoaded: true, friends: P.map((p, i) => ({ steam_id: p.steam_id, name: p.name, elo: p.elo, status: i === 3 ? "Pending" : "Offline" })) } } } } } } };
    // The real store is also reachable as pinia._s.
    const g = document.getElementById("__nuxt").__vue_app__.config.globalProperties.$pinia; g._s = new Map([["matchmaking", g.state.value.matchmaking]]);
  }, [ME, PLAYERS]);
  for (const f of ["model.js", "session.js", "content.js", "page-bridge.js"]) await page.addScriptTag({ path: path.join(__dirname, "..", f) });
  await page.waitForTimeout(1200);
  const fails = [];
  const check = (ok, what) => { if (!ok) fails.push(what); };
  check(await page.$('[data-kee-lbt="friends"]'), "toolbar buttons");
  await page.click('[data-kee-lbt="friends"]');
  await page.waitForTimeout(1200);
  const fr = await page.evaluate(() => ({
    names: [...document.querySelectorAll("[data-kee-lbx-panel] tr.leaderboard-row a.leaderboard-player .text-left")].map((a) => a.textContent.trim()),
    info: document.querySelector("[data-kee-lbx-panel] .kee-lbx-info")?.textContent,
    kHidden: getComputedStyle(document.getElementById("kres")).display === "none" && getComputedStyle(document.getElementById("pod")).display === "none",
    me: document.querySelector("[data-kee-lbx-panel] tr.bg-primary\\/10 a .text-left")?.textContent.trim(),
    form: !!document.querySelector('[data-kee-row="lb"]'),
  }));
  console.log("friends", fr);
  check(fr.names.join() === "kowal,AREDONE,vex,mls", "friends order (pending left out)");
  check(/You #2/.test(fr.info || ""), "friends info line");
  check(fr.kHidden && fr.me === "AREDONE" && !fr.form, "Karasu hidden / me row / no Form column");
  await page.screenshot({ path: path.join(__dirname, "lbx-friends.png") });
  // v8.1.0: badge + coloured Elo, on our board and Karasu's; a number Karasu rewrites gets a new badge, once.
  const elos = (sel) => page.$$eval(`${sel} tr.leaderboard-row`, (trs) => trs.map((tr) => { const b = tr.querySelectorAll('[data-kee-row="lbe"]'); return [b.length, b[0]?.dataset.key, b[0]?.parentElement.textContent.trim(), b[0] && getComputedStyle(b[0].parentElement).color].join("|"); }));
  const mine = await elos("[data-kee-lbx-panel]"), theirs = await elos("#kres");
  console.log(mine, theirs);
  check(mine.length === 4 && mine[0].startsWith("1|Level 6|2,210|") && mine[1].startsWith("1|Level 5|1,758|") && new Set(mine.map((x) => x.split("|")[3])).size === 4, "friends Elo badges");
  check(theirs.join().startsWith("1|Level 8|2,999|") && theirs.length === 2, "Karasu's Elo badges");
  await page.evaluate(() => { document.querySelector('#kres [data-kee-row="lbe"]').parentElement.textContent = "1 941"; });
  await page.waitForTimeout(700);
  const again = await elos("#kres"), other = (await page.$$eval('#kres [data-kee-row="lbe"]', (x) => x.length));
  console.log(again); check(again[0].startsWith("1|Level 5|1 941|") && other === 2, "badge after Karasu rewrites the number");
  await page.fill(".leaderboard-search input", "ve");
  await page.waitForTimeout(700);
  check((await page.$$eval("[data-kee-lbx-panel] tr.leaderboard-row", (r) => r.length)) === 1, "friends search");
  await page.fill(".leaderboard-search input", "");
  await page.click("#kg");
  await page.waitForTimeout(500);
  check(!(await page.$("[data-kee-lbx-panel]")) && (await page.$eval("#kres", (e) => getComputedStyle(e).display)) !== "none", "Karasu tab exits");
  check(!asked.length, "nothing asked from the website's own addresses");
  await browser.close();
  console.log(fails.length ? "FAIL: " + fails.join("; ") : "OK");
  process.exit(fails.length ? 1 : 0);
})();
