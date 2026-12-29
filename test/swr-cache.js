// Instant first paint (v4.8.3): seeds expired ("stale") answers in storage.local, makes the API answer
// slowly with different data, and checks the page draws from the stale answers at once, then updates
// quietly (panel redraw with data-calm) when the fresh answers arrive.
// Usage: node test/swr-cache.js
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
const MATCH_ID = "ae894e7f-0000-4000-8000-000000000000";
const MATCH = "https://karasu.live/matches/" + MATCH_ID;
const hash = (str) => { let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) { const c = str.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36); };
let k = 0;
const team = (names) => ({ lineup_players: names.map((name) => ({ party_id: null, player: { name, country: "SK", steam_id: String(10000 + ++k), faceit_elo: null, faceit_skill_level: null, faceit_nickname: null } })) });
const lineup = { matches_by_pk: { lineup_1: team(["rdo1337", "AREDONE", "Hrdina", "Killua", "Vlasticekk"]), lineup_2: team(["hidan", "Sannis Livisa enjoyer", "xBUGx", "Sevollta", "Torturak"]) } };
const badge = (keys) => keys.map((k) => ({ name: k, description: k, system_key: k }));
const DELAY = 2500;
(async () => {
  const content = fs.readFileSync(path.join(__dirname, "..", "content.js"), "utf8");
  const LINEUP_QUERY = content.match(/const LINEUP_QUERY = `([\s\S]*?)`;/)[1];
  const MAP_STATE = content.match(/const MAP_STATE = `([\s\S]*?)`;/)[1];
  const STEAMS = Array.from({ length: 10 }, (_, i) => String(10001 + i));
  const MAP_REC_QUERY = new Function("MAP_STATE", "MAP_GAMES", `return ${content.match(/const mapRecQuery = ([\s\S]*?\n    s: \$\{MAP_STATE\} \}`);/)[1]}`)(MAP_STATE, 30)(STEAMS);
  const PRE_QUERY = content.match(/const PRE_QUERY = `([\s\S]*?)`;/)[1];
  const t = Date.now() - 20 * 60000; // fetched 20 minutes ago: past every short TTL
  const stale = (d) => ({ t, x: t + 60000, d });
  const local = {
    ["lc:" + hash(JSON.stringify([LINEUP_QUERY, { m: MATCH_ID }]))]: stale(lineup),
    ["lc:" + hash(JSON.stringify([MAP_REC_QUERY, { m: MATCH_ID }]))]: stale({ s: { match_maps: [], map_veto_picks: [], options: { map_pool: { maps: [] } } } }),
    ["lc:" + hash(JSON.stringify([PRE_QUERY, { m: MATCH_ID }]))]: stale({ v_player_elo: Array.from({ length: 10 }, (_, i) => ({ player_steam_id: 10001 + i, current_elo: 1000 + i })) }),
    ["lc:" + hash("GET https://api.karasu.live/identity/badges/players/10001")]: stale(badge(["verified"])),
  };
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1140, height: 1500 } });
  require("./gq-split").install(page);
  await page.addInitScript((local) => {
    const sync = { rating: 1.02, ratingAuto: true, myElo: null, ratingLow: 0.52, ratingHigh: 1.41 };
    const area = (data) => ({ get: (d, cb) => { const keys = d == null ? Object.keys(data) : typeof d === "string" ? [d] : Array.isArray(d) ? d : Object.keys(d);
      const out = d && typeof d === "object" && !Array.isArray(d) ? { ...d } : {}; for (const x of keys) if (x in data) out[x] = data[x]; setTimeout(() => cb(out), 5); },
      set: (o, cb) => { Object.assign(data, o); cb && cb(); }, remove: (ks) => [].concat(ks).forEach((x) => delete data[x]) });
    window.chrome = { runtime: { id: "demo" }, storage: { sync: area(sync), local: area(local), onChanged: { addListener() {} } } };
    window.__t0 = Date.now();
  }, local);
  await page.route("https://karasu.live/**", (r) => r.fulfill({ contentType: "text/html", body: fs.readFileSync(path.join(__dirname, "match-finished.html")) }));
  const later = (fn) => new Promise((res) => setTimeout(() => res(fn()), DELAY));
  let calls = 0;
  await page.route("https://api.karasu.live/identity/**", async (r) => { calls++; const id = r.request().url().split("/").pop();
    await later(() => r.fulfill({ contentType: "application/json", body: JSON.stringify(id === "10001" ? badge(["verified", "pc_checked"]) : []) })); });
  await page.route("https://api.karasu.live/v1/**", async (r) => { calls++; const body = r.request().postData() || "";
    await later(() => r.fulfill({ contentType: "application/json", body: JSON.stringify({ data: body.includes("matches_by_pk") ? lineup : { v_player_match_map_hltv: [], v_player_elo: [], players: [] } }) })); });
  page.on("pageerror", (e) => console.error("page error:", e.message));
  await page.goto(MATCH);
  await page.addScriptTag({ path: path.join(__dirname, "..", "model.js") });
  await page.addScriptTag({ content });
  const pills = () => page.evaluate(() => [...(document.querySelector('[data-kee-row="vb"]')?.shadowRoot.querySelectorAll(".kp") || [])].map((p) => p.textContent).join("+"));
  await page.locator('[data-kee-row="vb"]').first().waitFor({ timeout: DELAY - 500 });
  const first = await page.evaluate(() => Date.now() - window.__t0);
  const before = await pills();
  const panelEarly = await page.evaluate(() => !!document.querySelector("[data-kee-box]"));
  await page.waitForTimeout(DELAY + 1200);
  const after = await pills();
  const calm = await page.evaluate(() => document.querySelector("[data-kee-box]")?.hasAttribute("data-calm"));
  console.log({ firstPaintMs: first, panelBeforeApi: panelEarly, badgeStale: before, badgeFresh: after, panelCalm: calm, apiCalls: calls });
  const ok = before === "Verified" && after === "Verified+PC checked" && panelEarly && calm;
  console.log(ok ? "PASS" : "FAIL");
  await browser.close();
  process.exit(ok ? 0 : 1);
})();
