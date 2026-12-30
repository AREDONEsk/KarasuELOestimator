// Renders overlay.html (the OBS stream overlay) over a game-like backdrop with Karasu's public player
// API mocked, and checks the level ring, Elo, today, rank, last 4 matches and the stats row
// (incl. the HLTV estimate). Saves test/overlay.png and test/overlay-ult.png. Usage: node test/render-overlay.js
const { chromium } = require("playwright");
const path = require("path");
const fs = require("fs");
const base = {
  player: { steam_id: "76561198026105265", name: "rdo1337" },
  elo: { current: 1827, level: 5, level_name: "Level 5", level_color: "#a855f7", change_24h: 68 },
  leaderboard: { position: 13, total: 13277 },
  recent_matches: [
    { result: "win", elo_change: 3, map: "de_dust2", kills: 12, deaths: 7 },
    { result: "loss", elo_change: -18, map: "de_inferno", kills: 16, deaths: 11 },
    { result: "tie", elo_change: 0, map: "OG Train", kills: 18, deaths: 4 },
    { result: "win", elo_change: 15, map: "de_anubis", kills: 13, deaths: 9 },
  ],
  last_20: { adr: 88.8, kd: 1.37, kr: 0.83, win_rate: 85 },
};
const KEY = "aaaaaaaaaa.bbbbbbbbbb.cccc-cc_cc"; // made up
const hot = { ...base, recent_matches: [
  { result: "win", elo_change: 21, map: "de_dust2", kills: 20, deaths: 12 },
  { result: "win", elo_change: 14, map: "de_inferno", kills: 15, deaths: 15 },
  { result: "win", elo_change: 12, map: "de_nuke", kills: 18, deaths: 9 },
  { result: "win", elo_change: 9, map: "de_anubis", kills: 14, deaths: 8 },
  { result: "loss", elo_change: -20, map: "de_mirage", kills: 10, deaths: 16 }] };
const ult = { ...base, elo: { current: 4620, level: null, level_name: "Ultimate", level_color: "#0ea5c9", change_24h: -12 },
  leaderboard: { position: 2 }, last_20: { adr: 110, kd: 1.9, kr: 1.05, win_rate: 70 } };
// v9.0.1: streak_multiplier (the next win) as a line at the bottom; it also settles the newest win's gold.
const cold = { ...base, streak_multiplier: 0.55, elo: { ...base.elo, change_24h: -91 }, recent_matches: base.recent_matches.map((m) => ({ ...m, result: "loss", elo_change: -18 })) };
const said = (streak_multiplier) => ({ ...hot, streak_multiplier });
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 420, height: 170 }, deviceScaleFactor: 2 });
  let fails = 0;
  const check = (ok, what) => { console.log((ok ? "ok   " : "FAIL ") + what); if (!ok) fails++; };
  for (const [data, out] of [[base, "overlay.png"], [hot, "overlay-hot.png"], [ult, "overlay-ult.png"],
    [said(1.2), "overlay-bonus.png"], [said(1.15), "overlay-bonus15.png"], [said(1), "overlay-none.png"], [cold, "overlay-penalty.png"]]) {
    let calls = 0;
    await page.route("https://api.karasu.live/public/v1/players/**", (r) => { calls++; if (new URL(r.request().url()).searchParams.get("key") !== KEY) return r.fulfill({ status: 401, headers: { "access-control-allow-origin": "*" }, body: "{}" }); r.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(data) }); });
    await page.goto("file://" + path.join(__dirname, "..", "overlay.html") + "?steam=76561198026105265&key=" + KEY);
    await page.addStyleTag({ content: "html{min-height:100%;background:linear-gradient(120deg,#6b6f75,#c9c2b0 60%,#3a3d42)!important}" });
    await page.waitForSelector("#ov:not([hidden])");
    const v = await page.evaluate(() => ({ lvl: lvl.querySelector("text")?.textContent, lc: getComputedStyle(elo).color, rkc: getComputedStyle(rk).color, elo: elo.textContent, day: day.textContent, rk: rk.textContent,
      last: [...document.querySelectorAll("#last .t")].map((t) => t.className + ":" + t.textContent),
      w: { ov: Math.round(ov.getBoundingClientRect().width), games: Math.round(last.getBoundingClientRect().width),
        r1: Math.round(document.querySelector(".r1").getBoundingClientRect().width), rkRight: Math.round(rk.getBoundingClientRect().right - ov.getBoundingClientRect().left) },
      gold: [...document.querySelectorAll("#last .t b")].map((b) => b.className === "gold"),
      nx: nx.hidden ? null : nx.className + ":" + nx.textContent, bottom: Math.ceil(ov.getBoundingClientRect().bottom),
      st: st.textContent, cls: [...st.querySelectorAll("b")].map((b) => b.className).join(",") }));
    console.log(JSON.stringify(v));
    await page.screenshot({ path: path.join(__dirname, out) });
    await page.unroute("https://api.karasu.live/public/v1/players/**");
    check(v.bottom + 10 <= 170, "fits the 420 x 170 OBS source");
    const x = data.streak_multiplier;
    check(v.nx === ({ 1.2: "nx hot:NEXT WIN +20% ELO", 1.15: "nx hot:NEXT WIN +15% ELO", 0.55: "nx cold:NEXT WIN −45% ELO" }[x] ?? null), `next win line at ${x}`);
    if (x) {
      const want = { 1.2: "[true,true,false,false]", 1.15: "[false,false,false,false]", 1: "[false,true,false,false]", 0.55: "[false,false,false,false]" }[x];
      check(JSON.stringify(v.gold) === want, `gold wins at ${x}`);
      check(v.w.ov === v.w.games, "still as wide as the games");
    } else if (data === base) {
      check(v.lc === "rgb(168, 85, 247)" && v.rkc === "rgb(251, 191, 36)", "Elo in level colour, gold rank");
      check(v.lvl === "5" && v.elo === "1 827" && v.day === "+68TODAY" && v.rk === "#13", "top row");
      check(v.last.length === 4 && v.last[0] === "t win:Dust2+3" && v.last[1] === "t loss:Inferno−18" && v.last[2] === "t tie:OG Train±0" && v.last[3] === "t win:Anubis+15", "last 4");
      check(v.w.ov === v.w.games && v.w.r1 === v.w.games && v.w.rkRight >= v.w.games - 1, "overlay as wide as the games, #rank at the right edge");
      check(/K\/D 1\.37/.test(v.st) && /ADR 89/.test(v.st) && /HLTV 1\.39/.test(v.st) && /WIN 85%/.test(v.st) && v.cls === "good,good,good,", "stats + HLTV estimate");
      check(calls === 1, "one request on load");
    } else if (data === hot) {
      check(JSON.stringify(v.gold) === "[true,true,false,false]", "gold win-streak Elo: 1st + 2nd (3 wins, K>=D), not 3rd (5th game a loss)");
    } else {
      check(JSON.stringify(v.gold) === "[false,false,false,false]", "no gold without a streak");
      check(v.cls === "ult,gold,gold,", "K/D, ADR, HLTV colour tiers at the top");
      check(v.lvl === "★" && v.day === "−12TODAY" && v.rk === "#2", "Ultimate");
    }
  }
  // No Steam ID: a hint, no request.
  let calls = 0;
  await page.route("https://api.karasu.live/**", (r) => { calls++; r.abort(); });
  await page.goto("file://" + path.join(__dirname, "..", "overlay.html"));
  await page.waitForTimeout(300);
  check(calls === 0 && /No Steam ID/.test(await page.textContent("#msg")), "no Steam ID message");
  await page.goto("file://" + path.join(__dirname, "..", "overlay.html") + "?steam=76561198026105265");
  await page.waitForTimeout(300);
  check(calls === 0 && /No Karasu API key/.test(await page.textContent("#msg")), "no key: a hint, no request");
  await page.unroute("https://api.karasu.live/**");
  for (const [status, re] of [[401, /didn't accept/], [403, /blocked/]]) {
    await page.route("https://api.karasu.live/**", (r) => r.fulfill({ status, headers: { "access-control-allow-origin": "*" }, body: "{}" }));
    await page.goto("file://" + path.join(__dirname, "..", "overlay.html") + "?steam=76561198026105265&key=" + KEY);
    await page.waitForTimeout(300);
    check(re.test(await page.textContent("#msg")), status + " message");
    await page.unroute("https://api.karasu.live/**");
  }
  // Popup "Save file": downloads overlay.html with the saved Steam ID filled in.
  const pop = await browser.newPage({ acceptDownloads: true });
  const tpl = fs.readFileSync(path.join(__dirname, "..", "overlay.html"), "utf8");
  await pop.addInitScript((tpl) => {
    const data = { mySteam: "76561198026105265" };
    const area = (d0) => ({ get: (d, cb) => { const out = d && typeof d === "object" && !Array.isArray(d) ? { ...d } : {}; for (const k of Object.keys(out)) if (k in d0) out[k] = d0[k]; setTimeout(() => cb(out), 0); }, set(v) { Object.assign(d0, v); }, remove(k) { delete d0[k]; } });
    window.chrome = { runtime: { getURL: (f) => "ext://" + f }, storage: { sync: area(data), local: area((window.__local = {})), onChanged: { addListener() {} } } };
    const real = window.fetch;
    window.fetch = (u, o) => (String(u) === "ext://overlay.html" ? Promise.resolve(new Response(tpl)) : real(u, o));
  }, tpl);
  await pop.goto("file://" + path.join(__dirname, "..", "popup.html"));
  await pop.click("#tabBtnMain");
  check(await pop.isDisabled("#obsSave"), "Save file waits for a key");
  await pop.fill("#obsKey", "nope");
  check(await pop.isDisabled("#obsSave") && (await pop.evaluate(() => !("obsKey" in __local))), "a wrong key isn't kept");
  await pop.fill("#obsKey", " " + KEY + " ");
  check((await pop.evaluate(() => __local.obsKey)) === KEY, "key kept in local storage only");
  const [dl] = await Promise.all([pop.waitForEvent("download"), pop.click("#obsSave")]);
  const saved = fs.readFileSync(await dl.path(), "utf8");
  check(dl.suggestedFilename() === "karasu-overlay.html" && saved.includes('const STEAM_ID = "76561198026105265"') && saved.includes(`const API_KEY = "${KEY}"`), "popup saves the file with the Steam ID");
  await browser.close();
  if (fails) { console.error(fails + " FAIL"); process.exit(1); }
  console.log("OK");
})();
