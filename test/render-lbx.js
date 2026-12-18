// Friends board + any country's board on the leaderboard (v6.6.6). A copy of Karasu's leaderboard toolbar,
// podium and results, with Karasu's store faked (#__nuxt.__vue_app__ pinia: 3 friends, 1 pending) and the
// API mocked. Clicks Friends, searches, picks a country, pages, and goes back with Karasu's Global tab.
// Saves test/lbx-friends.png and test/lbx-country.png. Usage: node test/render-lbx.js
const { chromium } = require("playwright");
const path = require("path");
const ME = "76561198026105265";
const P = (id, name, cc, elo, w, l) => ({ steam_id: id, name, avatar_url: null, custom_avatar_url: null, country: cc, elo: { competitive: elo }, wins: w, losses: l });
const PLAYERS = [P(ME, "rdo1337", "SK", 1758, 76, 57), P("76561198000000011", "kowal", "PL", 2210, 120, 80), P("76561198000000012", "vex", "BG", 1395, 30, 34),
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
  require("./gq-split").install(page);
  const asked = [];
  await page.addInitScript(([me]) => {
    const area = (data) => ({ get: (d, cb) => setTimeout(() => cb({ ...(typeof d === "object" && d ? d : {}), ...data })), set: () => {}, remove: () => {}, getBytesInUse: (k, cb) => cb(0) });
    window.chrome = { runtime: { id: "demo" }, storage: { sync: area({ mySteam: me }), local: area({}), onChanged: { addListener() {} } } };
    localStorage.setItem("karasu:me", JSON.stringify({ steam_id: me, country: "SK" }));
  }, [ME]);
  await page.route("https://karasu.live/**", (r) => {
    const u = new URL(r.request().url());
    if (u.pathname === "/api/leaderboard") {
      asked.push(u.search);
      const cc = u.searchParams.get("country"), pg = +u.searchParams.get("page") || 0, q = u.searchParams.get("q") || "";
      let rows = Array.from({ length: 120 }, (_, i) => ({ rank: i + 1, steam_id: `7656119800${String(i).padStart(7, "0")}`, name: `${cc.toLowerCase()}_${i + 1}`, avatar_url: null, country: cc, elo: 2400 - i * 12, wins: 20, losses: 10 + (i % 9) }));
      if (q) rows = rows.filter((x) => x.name.includes(q));
      return r.fulfill({ contentType: "application/json", body: JSON.stringify({ total: rows.length, matches: rows.length, page: pg, pageSize: 50, rows: rows.slice(pg * 50, pg * 50 + 50), top: rows[0] || null, mine: null }) });
    }
    r.fulfill({ contentType: "text/html", body: html });
  });
  await page.route("https://api.karasu.live/**", (r) => {
    const body = JSON.parse(r.request().postData() || "{}");
    let data = {};
    if (/distinct_on: country/.test(body.query)) data = { players: ["SK", "BG", "RO", "PL", "CZ", "DE"].map((country) => ({ country })) };
    else if (/steam_id: \{ _in: \$s \} \}\) \{ steam_id name avatar_url/.test(body.query)) { asked.push("friends:" + body.variables.s.length); data = { players: PLAYERS.filter((p) => body.variables.s.includes(p.steam_id)) }; }
    else data = new Proxy({}, { get: () => [] });
    r.fulfill({ contentType: "application/json", body: JSON.stringify({ data: JSON.parse(JSON.stringify(data)) }) });
  });
  await page.goto("https://karasu.live/leaderboard");
  // Karasu's store: 3 accepted friends + 1 pending.
  await page.evaluate(([me]) => {
    document.getElementById("__nuxt").__vue_app__ = { config: { globalProperties: { $pinia: { state: { value: {
      auth: { me: { steam_id: me } },
      matchmaking: { friendsLoaded: true, friends: [{ steam_id: "76561198000000011", status: "Online" }, { steam_id: "76561198000000012", status: "Offline" },
        { steam_id: "76561198000000013", status: "Offline" }, { steam_id: "76561198000000014", status: "Pending" }] } } } } } } };
  }, [ME]);
  for (const f of ["model.js", "session.js", "content.js", "page-bridge.js"]) await page.addScriptTag({ path: path.join(__dirname, "..", f) });
  await page.waitForTimeout(1200);
  const fails = [];
  const check = (ok, what) => { if (!ok) fails.push(what); };
  check(await page.$('[data-kee-lbt="friends"]') && await page.$('[data-kee-lbt="cc"]'), "toolbar buttons");
  check((await page.$$eval('select[data-kee-lbt="cc"] option', (o) => o.length)) === 7, "country options");
  await page.click('[data-kee-lbt="friends"]');
  await page.waitForTimeout(1200);
  const fr = await page.evaluate(() => ({
    names: [...document.querySelectorAll("[data-kee-lbx-panel] tr.leaderboard-row a.leaderboard-player .text-left")].map((a) => a.textContent.trim()),
    info: document.querySelector("[data-kee-lbx-panel] .kee-lbx-info")?.textContent,
    kHidden: getComputedStyle(document.getElementById("kres")).display === "none" && getComputedStyle(document.getElementById("pod")).display === "none",
    me: document.querySelector("[data-kee-lbx-panel] tr.bg-primary\\/10 a .text-left")?.textContent.trim(),
    form: !!document.querySelector('[data-kee-lbx-panel] [data-kee-row="lbh"]'),
  }));
  console.log("friends", fr);
  check(fr.names.join() === "kowal,rdo1337,vex,mls", "friends order (pending left out)");
  check(/You #2/.test(fr.info || ""), "friends info line");
  check(fr.kHidden && fr.me === "rdo1337" && fr.form, "Karasu hidden / me row / Form column");
  await page.screenshot({ path: path.join(__dirname, "lbx-friends.png") });
  await page.fill(".leaderboard-search input", "ve");
  await page.waitForTimeout(700);
  check((await page.$$eval("[data-kee-lbx-panel] tr.leaderboard-row", (r) => r.length)) === 1, "friends search");
  await page.fill(".leaderboard-search input", "");
  await page.selectOption('select[data-kee-lbt="cc"]', "BG");
  await page.waitForTimeout(1000);
  const bg = await page.evaluate(() => ({ n: document.querySelectorAll("[data-kee-lbx-panel] tr.leaderboard-row").length, first: document.querySelector("[data-kee-lbx-panel] tr.leaderboard-row a .text-left")?.textContent.trim(),
    pages: [...document.querySelectorAll("[data-kee-lbx-panel] span")].map((s) => s.textContent).find((t) => /\d \/ \d/.test(t)), info: document.querySelector("[data-kee-lbx-panel] .kee-lbx-info")?.textContent }));
  console.log("BG", bg);
  check(bg.n === 50 && bg.first === "bg_1" && bg.pages === "1 / 3", "country board page 1");
  await page.screenshot({ path: path.join(__dirname, "lbx-country.png") });
  await page.click("[data-kee-lbx-panel] button:has-text('Next')");
  await page.waitForTimeout(800);
  check((await page.$eval("[data-kee-lbx-panel] tr.leaderboard-row a .text-left", (a) => a.textContent.trim())) === "bg_51", "country page 2");
  // Own country: hands over to Karasu's Country tab.
  await page.selectOption('select[data-kee-lbt="cc"]', "SK");
  await page.waitForTimeout(500);
  check(!(await page.$("[data-kee-lbx-panel]")) && !(await page.evaluate(() => document.documentElement.hasAttribute("data-kee-lbx"))), "own country -> Karasu tab");
  await page.click('[data-kee-lbt="friends"]');
  await page.waitForTimeout(800);
  await page.click("#kg");
  await page.waitForTimeout(500);
  check(!(await page.$("[data-kee-lbx-panel]")) && (await page.$eval("#kres", (e) => getComputedStyle(e).display)) !== "none", "Karasu tab exits");
  console.log(asked.join("\n"));
  await browser.close();
  console.log(fails.length ? "FAIL: " + fails.join("; ") : "OK");
  process.exit(fails.length ? 1 : 0);
})();
