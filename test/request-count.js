// Counts the Karasu API requests a match room makes with an empty lookup cache, and how many GraphQL
// lookups ride in each POST (v4.8.4 batching). The mock answers merged queries alias by alias.
// Usage: node test/request-count.js   (REFUSE=1: merged requests get a broken 400; the lookups must still arrive one by one)
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
const MATCH = "https://karasu.live/matches/ae894e7f-0000-4000-8000-000000000000";
let k = 0;
const team = (names) => ({ lineup_players: names.map((name) => ({ party_id: null, player: { name, country: "SK", steam_id: String(76561198000000000 + ++k), faceit_elo: null, faceit_skill_level: null, faceit_nickname: null } })) });
const lineup = { lineup_1: team(["rdo1337", "AREDONE", "Hrdina", "Killua", "Vlasticekk"]), lineup_2: team(["hidan", "Sannis Livisa enjoyer", "xBUGx", "Sevollta", "Torturak"]) };
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1140, height: 1500 } });
  await page.addInitScript(() => {
    const sync = { rating: 1.02, ratingAuto: true, myElo: null, ratingLow: 0.52, ratingHigh: 1.41, mySteam: "76561198000000002" };
    const store = {};
    const area = (data) => ({ get: (d, cb) => { const keys = d == null ? Object.keys(data) : typeof d === "string" ? [d] : Array.isArray(d) ? d : Object.keys(d);
      const out = d && typeof d === "object" && !Array.isArray(d) ? { ...d } : {}; for (const x of keys) if (x in data) out[x] = data[x]; setTimeout(() => cb(out), 5); },
      set: (o, cb) => { Object.assign(data, o); cb && cb(); }, remove: (ks) => [].concat(ks).forEach((x) => delete data[x]) });
    window.chrome = { runtime: { id: "demo" }, storage: { sync: area(sync), local: area(store), onChanged: { addListener() {} } } };
  });
  await page.route("https://karasu.live/**", (r) => r.fulfill({ contentType: "text/html", body: fs.readFileSync(path.join(__dirname, "match-finished.html")) }));
  let rest = 0;
  const posts = [];
  await page.route("https://api.karasu.live/identity/**", (r) => { rest++; r.fulfill({ contentType: "application/json", body: "[]" }); });
  await page.route("https://api.karasu.live/v1/**", async (r) => {
    const q = JSON.parse(r.request().postData() || "{}").query || "";
    if (process.env.DUMP) fs.appendFileSync(process.env.DUMP, JSON.stringify(q) + "\n");
    const aliases = [...q.matchAll(/\b(q\d+__\w+)\s*:\s*(\w+)/g)];
    // REFUSE=1: Karasu refuses merged requests with a broken (non-JSON) answer; each query must then go alone.
    if (process.env.REFUSE && aliases.length) { posts.push(-1); return r.fulfill({ status: 400, contentType: "text/html", body: "<h1>Bad Request</h1>" }); }
    posts.push(Math.max(1, new Set(aliases.map((a) => a[1].split("__")[0])).size));
    const val = (field) => field === "matches_by_pk" ? lineup : [];
    let data;
    if (aliases.length) data = Object.fromEntries(aliases.map((a) => [a[1], val(a[2])]));
    else data = q.includes("matches_by_pk") ? { matches_by_pk: lineup } : { v_player_match_map_hltv: [], v_player_elo: [], players: [], player_sanctions: [] };
    await new Promise((res) => setTimeout(res, 150));
    r.fulfill({ contentType: "application/json", body: JSON.stringify({ data }) });
  });
  page.on("pageerror", (e) => console.error("page error:", e.message));
  await page.goto(MATCH);
  await page.addScriptTag({ path: path.join(__dirname, "..", "model.js") });
  await page.addScriptTag({ path: path.join(__dirname, "..", "content.js") });
  await page.waitForTimeout(4000);
  const panel = await page.evaluate(() => !!document.querySelector("[data-kee-box]"));
  const flags = await page.evaluate(() => (document.querySelector("[data-kee-box]")?.shadowRoot.textContent.match(/🇸🇰/g) || []).length);
  console.log({ graphqlPosts: posts.length, lookupsInThem: posts.reduce((a, b) => a + b, 0), perPost: posts.join(","), badgeGets: rest, panel, lineupFlags: flags });
  await browser.close();
})();
