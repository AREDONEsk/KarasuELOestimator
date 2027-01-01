// Shared by the tests that run the whole extension (v8.0.9): a mocked karasu.live, chrome.storage that survives page loads, and
// Karasu's public API with the shape its real answers have (checked 2026-12-30). Every other request to Karasu is an error.
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path");
const root = path.join(__dirname, ".."), ME = "76561198082306844", KEY = "test-key-test-key-test-key";
const SCRIPTS = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8")).content_scripts[0].js;
const NAMES = ["rdo1337", "AREDONE", "Hrdina", "Killua", "Vlasticekk", "hidan", "Sannis Livisa enjoyer", "xBUGx", "Sevollta", "Torturak"];
const steamOf = (name) => (name === "AREDONE" ? ME : NAMES.includes(name) ? `7656119800000010${NAMES.indexOf(name)}` : name === "Kowal" ? "76561198000000042" : null);
const nameOf = (id) => [...NAMES, "Kowal"].find((n) => steamOf(n) === id) || `P${id.slice(-3)}`;
const MATCH = "0b6d0f1e-1234-4abc-9def-0123456789ab";
const MAPS = ["de_mirage", "de_dust2", "de_nuke", "de_inferno", "de_ancient", "de_anubis", "de_overpass"];
const last20 = (r = 1.2) => ({ matches: 20, wins: 11, win_rate: 55, rating: r, kd: 1.21, kr: 0.78, adr: 84.2, avg_kills: 17, hs_pct: 44 });
const mapStats = () => MAPS.slice(0, 5).map((map, i) => ({ map, played: 20 - i * 3, wins: 12 - i * 2, win_rate: 60 - i * 3, rating: 1.3 - i * 0.06, kd: 1.2, adr: 85 }));
const ROLES = ["entry", "sniper", "support", "rifler", ""];

function world(over = {}) {
  return { elo: 1415, place: 57, xp: { level: 149, into: 320 }, games: null, status: 200, delay: 0, players: {}, live: false, ...over };
}
const iso = (t) => new Date(t).toISOString();
function player(w, id) {
  const mine = id === ME, elo = mine ? w.elo : 1200 + (Number(id.slice(-3)) % 9) * 60;
  const games = (mine && w.games) || [21, 18, -19, 22, -17].map((d, i) => ({ match_id: `old-${i}`, result: d > 0 ? "win" : "loss", elo_change: d, map: MAPS[i], kills: 20 - i, deaths: 14 + i, played_at: iso(Date.now() - (i + 1) * 50 * 60e3) }));
  return { player: { steam_id: id, name: nameOf(id), country: "SK", avatar_url: "", banner_url: null, karasu_plus: false, profile_url: `https://karasu.live/players/${id}` },
    elo: { current: elo, level: 5, level_name: "Level 5", level_color: "#6366f1", next_level_elo: 1500, to_next_level: 1500 - elo, change_24h: 25 },
    leaderboard: { position: mine ? w.place : 300, total: 9000 }, recent_matches: games, role: ROLES[Number(id.slice(-1)) % 5] || null, total_matches: 147,
    streak: { result: "win", matches: 3 }, streak_multiplier: 1.2, last_20: last20(mine ? 1.18 : 1.31), maps: mapStats(), updated_at: iso(Date.now()), ...(w.players[id] || {}) };
}
function match(w, id) {
  const p = (name, i) => { const s = steamOf(name), a = player(w, s); return { steam_id: s, name, avatar_url: "", banner_url: null, role: a.role, captain: i % 5 === 0, elo: a.elo.current, level: 5, total_matches: 100 + i, streak: a.streak, streak_multiplier: a.streak_multiplier, last_20: a.last_20, maps: a.maps,
    match: w.live ? null : { elo_change: i < 5 ? 21 : -20, kills: 25 - i, deaths: 12 + i, assists: 4, kd: +((25 - i) / (12 + i)).toFixed(2), adr: 100 - i * 4, hs_pct: 40 } }; };
  return { match: { match_id: id, status: w.live ? "Live" : "Finished", type: "Competitive", best_of: 1, region: "Europe", started_at: iso(Date.now() - 40 * 60e3), ended_at: w.live ? null : iso(Date.now() - 5 * 60e3), match_url: "" },
    maps: [{ map: "de_mirage", score: w.live ? [0, 0] : [13, 9] }], teams: [0, 1].map((t) => ({ average_elo: 1400, won: w.live ? null : t === 0, players: NAMES.slice(t * 5, t * 5 + 5).map((n, i) => p(n, t * 5 + i)) })), updated_at: iso(Date.now()) };
}
function answer(w, p) {
  if (w.answer) { const a = w.answer(p.replace("/public/v1", "")); if (a !== undefined) return a; }
  const m = p.match(/^\/public\/v1\/(me|players|matches)(?:\/([^/]+))?$/);
  if (!m) return null;
  if (m[1] === "me") { const d = player(w, ME); return { ...d, recent_matches: d.recent_matches.map((g) => ({ performance_multiplier: 1.05, ...g })), progress: { year: new Date().getFullYear(), level: w.xp.level, xp: w.xp.level * 600 + w.xp.into, xp_into_level: w.xp.into, xp_per_level: 600, max_level: 1000, daily_streak: 2, daily_missions: w.daily || [], weekly_missions: w.weekly || [] } }; }
  return m[1] === "players" ? player(w, m[2]) : match(w, m[2]);
}

// Opens a browser with the mocked site. pages: path -> html (function of the path). Returns { page, go, sent, wrong, w, ... }.
async function open({ pages, w = world(), sync = {}, local = { obsKey: KEY }, viewport = { width: 1480, height: 1000 }, scale = 1, init, edit } = {}) {
  const browser = await chromium.launch(), context = await browser.newContext({ viewport, deviceScaleFactor: scale }), page = await context.newPage();
  const sent = [], wrong = [], errors = [];
  page.on("pageerror", (e) => { errors.push(e.message); console.error("page error:", e.message); process.exitCode = 1; });
  await page.route("**/*", async (r) => {
    const q = r.request(), u = new URL(q.url());
    if (u.hostname === "api.karasu.live" && u.pathname.startsWith("/public/v1/")) {
      const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "authorization" };
      if (q.method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
      sent.push(u.pathname.replace("/public/v1", ""));
      if (q.headers().authorization !== `Bearer ${KEY}`) return r.fulfill({ status: 401, headers: cors, body: "{}" });
      if (w.delay) await new Promise((ok) => setTimeout(ok, w.delay));
      const a = w.status === 200 ? answer(w, u.pathname) : null;
      return r.fulfill({ status: a ? 200 : w.status === 200 ? 404 : w.status, headers: cors, contentType: "application/json", body: JSON.stringify(a || {}) });
    }
    if (u.hostname === "api.karasu.live" || (u.hostname === "karasu.live" && u.pathname.startsWith("/api/"))) { wrong.push(`${q.method()} ${q.url()}`); return r.fulfill({ status: 500, body: "" }); }
    if (u.hostname !== "karasu.live") return r.fulfill({ status: 404, body: "" });
    if (u.pathname === "/badges/karasu-plus.svg" && fs.existsSync(process.env.PLUS_SVG || "")) return r.fulfill({ contentType: "image/svg+xml", body: fs.readFileSync(process.env.PLUS_SVG) });
    const html = pages(u.pathname);
    r.fulfill(html ? { contentType: "text/html", body: html } : { status: 404, body: "" });
  });
  await page.addInitScript(([boot]) => {
    const subs = [];
    const all = (a) => ({ ...boot[a], ...JSON.parse(localStorage.getItem(`t-${a}`) || "{}") });
    const write = (a, x, c) => { localStorage.setItem(`t-${a}`, JSON.stringify(x)); setTimeout(() => subs.forEach((f) => f(c, a)), 0); };
    const back = (v, cb) => (cb ? void setTimeout(() => cb(v), 0) : Promise.resolve(v));
    const area = (a) => ({
      get: (d, cb) => { const x = all(a), k = d == null ? Object.keys(x) : typeof d === "string" ? [d] : Array.isArray(d) ? d : Object.keys(d);
        return back({ ...(d && typeof d === "object" && !Array.isArray(d) ? d : {}), ...Object.fromEntries(k.filter((q) => x[q] !== undefined && x[q] !== "\0gone").map((q) => [q, x[q]])) }, cb); },
      set: (o, cb) => { const x = all(a); o = JSON.parse(JSON.stringify(o)); write(a, { ...x, ...o }, Object.fromEntries(Object.entries(o).filter(([k, v]) => JSON.stringify(x[k]) !== JSON.stringify(v)).map(([k, v]) => [k, { oldValue: x[k], newValue: v }]))); return back(undefined, cb); },
      remove: (k, cb) => { const x = all(a), ks = [].concat(k).filter((q) => q in x); write(a, { ...x, ...Object.fromEntries(ks.map((q) => [q, "\0gone"])) }, Object.fromEntries(ks.map((q) => [q, { oldValue: x[q] }]))); return back(undefined, cb); },
      getBytesInUse: (_, cb) => cb(1000), QUOTA_BYTES: 1e7,
    });
    window.__all = (a) => Object.fromEntries(Object.entries(all(a)).filter(([, v]) => v !== "\0gone"));
    window.__msgs = [];
    window.chrome = { runtime: { id: "demo", getURL: (p) => p, getManifest: () => ({ version: "0" }), sendMessage: async (m) => { window.__msgs.push(m); return {}; } }, permissions: { contains: async () => false },
      storage: { sync: area("sync"), local: area("local"), onChanged: { addListener: (f) => subs.push(f) } } };
    window.__set = (a, o) => window.chrome.storage[a].set(o);
  }, [{ sync: { mySteam: ME, rating: 1.1, ratingAuto: true, featFancyQueue: true, ...sync }, local }]);
  if (init) await page.addInitScript(...init);
  const go = async (p, ms = 3000) => {
    await page.goto("https://karasu.live" + p);
    for (const f of SCRIPTS) await page.addScriptTag(edit ? { content: edit(f, fs.readFileSync(path.join(root, f), "utf8")) } : { path: path.join(root, f) });
    await page.waitForTimeout(ms);
  };
  return { browser, page, go, sent, wrong, errors, w };
}
const html = (f) => fs.readFileSync(path.join(__dirname, f), "utf8");
// For the tests that load only some of the scripts themselves: a stand-in for noapi.js and api.js, answered from `w` in Node, and
// no request of any kind to Karasu's servers.
async function shim(page, w = world()) {
  const route = page.route.bind(page), asked = [];
  page.route = (url, h, o) => (/api\.karasu\.live/.test(String(url)) ? Promise.resolve() : route(url, h, o));
  await page.exposeFunction("__kit", async (p) => { asked.push(p); if (w.delay) await new Promise((r) => setTimeout(r, w.delay)); return w.status === 200 ? answer(w, "/public/v1" + p) : null; });
  await page.addInitScript(() => {
    const ask = async (p) => { const d = await window.__kit(p); if (!d) throw Object.assign(new Error("HTTP 404"), { code: 404 }); return { data: d, t: Date.now() }; };
    window.KeeNoApi = { on: false, why: "", ready: Promise.resolve(), onChange() {} };
    window.KeeApi = { DAY: 864e5, KEY: "obsKey", BAD: "apiKeyBad", okKey: () => true, player: (s) => ask(`/players/${s}`), me: () => ask("/me"), match: (id) => ask(`/matches/${id}`), expirePlayers() {}, onNote() {} };
  });
  return asked;
}
module.exports = { shim, open, world, player, match, html, ME, KEY, MATCH, NAMES, steamOf, iso, root, SCRIPTS };
