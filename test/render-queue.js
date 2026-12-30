// Renders test/queue.html (a copy of Karasu's queue page markup) with the API mocked: party names
// resolve to Steam IDs and each player gets a last-30 HLTV average. Saves test/queue.png.
// Usage: node test/render-queue.js [tilt|result|ultimate]   (tilt: your session ends on 3 losses, saves test/queue-tilt.png;
//   result: a game ended a minute ago, the Last match strip counts under the stat bar, saves test/queue-result*.png;
//   ultimate: that game took your Elo to Ultimate for the first time; saves frames of the Ultimate moment,
//   test/queue-ult-1-charge.png … -4-after.png)
//   FANCY=1: the Fancy Queue Page (v7.0.7), saves test/queue-fancy.png; ASKED=1: "Keep current" already chosen; CAPTAIN=1: crown + Kick;
//   PARTY='[["AREDONE",785,true],null,null,null,null]': who is in; W= H=: window size; WAITING=1: searching; STRIP=90: a sponsor strip of that height above the page, as Karasu has it; MUTE=1: Mute animations on; STAY=1: "Keep current" chosen on the fancy page; BANNERS=name=file.jpg,…: Karasu+ card pictures; SHOT=name: file name; KPDONE=1 (with KP=…): the moment was already played; PARTIES=1: the saved parties row with 3 parties (parties.js, Karasu's store faked); XP=off: XP rank visuals switched off; KPLUS=60: XP level of the Karasu+ player (Kowal).
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
// name -> [steam, last-30 HLTV, last-10 HLTV]
const P = { AREDONE: ["76561198082306844", +(process.env.ME_HLTV || 1.32), 1.3], Kowal: ["76561198000000001", 1.75, 1.8], vex: ["76561198000000002", 1.55, 1.5], mls: ["76561198000000003", 1.42, 1.4], nova: ["76561198000000005", 1.2, 1.2] };
// KPS=nova:60,kite:350,…: these players are Karasu+ at those XP levels (name them in PARTY too).
const KPS = Object.fromEntries((process.env.KPS || "").split(",").filter(Boolean).map((x) => { const [n, l] = x.split(":"); return [n, +l]; }));
Object.keys(KPS).forEach((n, i) => { P[n] ||= [`7656119800000010${i}`, 1.1, 1.1]; });
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: +process.env.W || 1480, height: +process.env.H || 720 }, deviceScaleFactor: 2 });
  require("./gq-split").install(page);
  const TILT = process.argv[2] === "tilt", ULT = process.argv[2] === "ultimate", RESULT = process.argv[2] === "result" || ULT;
  // Leaderboard change row (v4.6.6). RANKS=up (default) | down | same | none | noprev | nocountry
  //   | top10 (#13 → #9: the full-screen Top 10 countdown, v5.3.0) | top10far (#240 → #3) | intop10 (#9 → #5: strip count + TOP 10 pill only) | top3 (#6 → #2: cyan Top 3, v5.3.1)
  const RK = { up: { gf: 60, gt: 57, cf: 5, ct: 4 }, down: { gf: 57, gt: 60, cf: 4, ct: 5 }, same: { gf: 57, gt: 57, cf: 4, ct: 4 },
    noprev: { gf: null, gt: 3358, cf: null, ct: 167 }, nocountry: { gf: 3361, gt: 3358, cf: null, ct: null, cc: null }, none: { lb: "none" }, top10: { gf: 13, gt: 9, cf: 2, ct: 1 }, top10far: { gf: 240, gt: 3, cf: 30, ct: 1 }, intop10: { gf: 9, gt: 5, cf: 1, ct: 1 }, top3: { gf: 6, gt: 2, cf: 1, ct: 1 } }[process.env.RANKS || "up"];
  const ranks = { cc: "SK", lb: "ok", ...RK, both: !!process.env.RANKS }; // with "ultimate": RANKS=top10 KP=150 plays all three moments
  await page.addInitScript(([tilt, result, ult, ranks, roles, kp, fq]) => {
    if (fq.party) window.PARTY = JSON.parse(fq.party);
    window.CAPTAIN = fq.captain; window.BANNERS = fq.banners; window.KPS = fq.kps;
    const area = (data) => ({ get: (d, cb) => cb({ ...d, ...data }), set: () => {} });
    // A live session: 3 wins, then 3 losses with a falling HLTV (newest first).
    const now = Date.now();
    const games = [[false, -21, 0.72], [false, -22, 0.81], [false, -20, 0.94], [true, 22, 1.18], [true, 17, 1.21], [true, 19, 1.32]]
      .map(([win, d, h], i) => ({ id: "m" + i, t: now - (i + 1) * 28 * 60e3, win, d, pre: 800, post: 800 + d, h, n: 24 }));
    const local = tilt ? { sessionCache: { steam: "76561198082306844", t: now, games } } : {};
    if (result) local.lastResult = ult
      ? { k: "1", from: 4458, to: 4507, at: now - 60e3, id: "m0", ff: 4410, ft: 4515, fs: "ok", cel: "ult", floatDone: true, queueDone: false, closed: false, ...(ranks.both ? ranks : {}) }
      : { k: "1", from: 1394, to: 1415, at: now - 60e3, id: "m0", ff: 1588, ft: 1636, fs: "ok", floatDone: true, queueDone: false, closed: false, ...ranks };
    // KP=150 (v7.0.1): that game took your XP level over a free Karasu+ week step (KP=1000: max level).
    if (result && kp) Object.assign(local.lastResult, { xf: kp - 2, kp: { from: kp - 2, to: kp + 1 > 1000 ? 1000 : kp + 1, at: kp }, kpDone: fq.kpdone });
    // XPG=149:320:450 (v8.0.2): your XP on that strip, level : XP into it : this game's XP. XPG=wait: still being asked.
    if (result && fq.xpg) { const [l, i, g] = fq.xpg.split(":").map(Number); Object.assign(local.lastResult, fq.xpg === "wait" ? { xs: "wait" } : { xs: "ok", xp: { to: l * 600 + i, gain: g || null, parts: [["match", g]], g: now } }); }
    window.chrome = { runtime: { id: "demo" }, storage: { sync: area({ on: true, mySteam: "76561198082306844", queueRoles: roles, featFancyQueue: fq.on, featMuteAnim: fq.mute, featXp: fq.xp, fancyKeep: fq.asked, fancyStay: fq.stay }), local: area(local), onChanged: { addListener() {} } } };
  }, [TILT, RESULT, ULT, ranks, process.env.ROLES !== "off", +process.env.KP || 0,
    { xpg: process.env.XPG || "", on: !!process.env.FANCY, mute: !!process.env.MUTE, kpdone: !!process.env.KPDONE, kps: Object.keys(KPS), xp: process.env.XP !== "off", asked: !!process.env.ASKED, party: process.env.PARTY || "", captain: !!process.env.CAPTAIN, stay: !!process.env.STAY, banners: Object.fromEntries((process.env.BANNERS || "").split(",").filter(Boolean).map((x) => { const [n, f] = x.split("="); return [n, `data:image/jpeg;base64,${fs.readFileSync(f).toString("base64")}`]; })) }]);
  // Leaderboard (Queue Ladder Chase bar, v3.6.5): AREDONE (785) is #57 with #58 just behind and #54–56 ahead.
  // LADDER=off leaves AREDONE out of the top 100.
  const LB = [];
  for (let r = 1; r <= 100; r++) LB.push({ rank: r, steam_id: `7656119922${String(r).padStart(7, "0")}`, name: `p${r}`, elo: 2100 - r * 23 });
  if (process.env.LADDER !== "off") {
    const T = process.env.LADDER === "tight"; // LADDER=tight: all three within 4 Elo
    Object.assign(LB[53], { name: "Shroud_jr", elo: T ? 789 : 798 }); Object.assign(LB[54], { name: "ivanovic", elo: T ? 787 : 791 });
    Object.assign(LB[55], { name: "kebab_master", elo: T ? 786 : 788 }); LB[56] = { rank: 57, steam_id: P.AREDONE[0], name: "AREDONE", elo: 785 };
    Object.assign(LB[57], { name: "noob123", elo: 779 });
    // LONG=1: very long names on all four tags.
    if (process.env.LONG) [53, 54, 55, 57].forEach((i, k) => { LB[i].name = ["xX_TheVeryLongNickname_Xx", "SomeoneWithAReallyLongName", "ProbablyTheLongestNameHere", "AnotherExtremelyLongNick99"][k]; });
  }
  await page.route("https://karasu.live/**", (r) => {
    const u = new URL(r.request().url());
    if (u.pathname.startsWith("/badges/karasu-plus.svg")) return fs.existsSync(process.env.PLUS_SVG || "") ? r.fulfill({ contentType: "image/svg+xml", body: fs.readFileSync(process.env.PLUS_SVG) }) : r.fulfill({ status: 404, body: "" });
    if (u.pathname === "/api/leaderboard") { const pg = +u.searchParams.get("page") || 0; return r.fulfill({ contentType: "application/json", body: JSON.stringify({ rows: LB.slice(pg * 50, pg * 50 + 50) }) }); }
    // LOSS=1: the last match was a loss ("-22", which Karasu puts left of the figure; v4.0.2 moves it right).
    let html = fs.readFileSync(path.join(__dirname, "queue.html"), "utf8");
    if (process.env.LOSS) html = html.replace('queue-elo-delta is-win', 'queue-elo-delta is-loss').replace(/Last match: \+12/, "Last match: -22").replace('aria-hidden="true">+12', 'aria-hidden="true">-22');
    if (process.env.WAITING) html = html.replace("--:--", "01:24").replace("▶ Queue", "Leave queue");
    if (process.env.STRIP) html = html.replace('<div class="page">', `<div class="page" style="overflow:hidden"><div style="flex:1 1 0;min-height:0;overflow:auto"><div class="partner-strip" style="padding-top:16px"><div style="height:${+process.env.STRIP}px;max-width:900px;margin:auto;background:#7c2d12">SPONSOR</div></div><div role="main" style="display:flex;flex-direction:column;gap:12px;width:100%;min-width:0">`);
    r.fulfill({ contentType: "text/html", body: html });
  });
  await page.route("https://api.karasu.live/**", (r) => {
    // XP levels (v6.9.1 party card rings): Kowal is Karasu+ (keeps its own border), AREDONE is at 1000.
    const xp = r.request().url().match(/identity\/progress\/players\/(\d+)/);
    if (xp) return r.fulfill({ contentType: "application/json", body: JSON.stringify({ level: { ...Object.fromEntries(Object.entries(KPS).map(([n, l]) => [P[n][0], l])), ...(KPS.AREDONE != null ? {} : { [P.AREDONE[0]]: +(process.env.ME_XP || 1000) }), [P.Kowal[0]]: +(process.env.KPLUS ?? 340), "76561198000000002": 620, [P.mls[0]]: 130 }[xp[1]] ?? 0, equippedTitle: null, medals: [] }) });
    const body = JSON.parse(r.request().postData() || "{}");
    const data = {};
    // "mls" is a shared name: two players, told apart by their latest Elo (940 is on the card).
    // "vex" is never found by name: its card carries the Steam ID in an attribute instead.
    // Roles (v5.1.5): Kowal Entry + Sniper, vex Support, AREDONE Rifler, mls too few games.
    if (/v_player_match_map_roles/.test(body.query)) for (const [k, v] of Object.entries(body.variables || {})) {
      const mk = (spec) => spec.flatMap(([role, maps, rounds]) => Array(maps).fill({ role, rounds }));
      data[k.replace("s", "r")] = mk({ [P.Kowal[0]]: [["Entry", 12, 21], ["Sniper", 8, 22], ["Rifler", 10, 20]], "76561198000000002": [["Support", 11, 22], ["Rifler", 14, 21], ["Entry", 5, 20]],
        [P.AREDONE[0]]: [["Rifler", 24, 21], ["Entry", 4, 19], ["Support", 2, 20]], [P.mls[0]]: [["Entry", 1, 18]] }[v] || []);
    }
    // Win-streak bonus (v7.0.7 flags): AREDONE 4 wins in a row above average (×1.2), Kowal 2 (×1.15), the rest none.
    else if (/ h0: v_player_elo/.test(body.query)) for (const [k, v] of Object.entries(body.variables || {})) {
      const n = { [P.AREDONE[0]]: 4, [P.Kowal[0]]: 2 }[v] || 0;
      // Loss-streak penalty (v7.6.3): vex 5 losses in a row below average (×0.55).
      // nova (name them in PARTY): 3 such losses (×0.85).
      if (v === P.nova[0]) { data[k] = [...Array(3).fill({ match_result: "loss", performance_multiplier: 0.8 }), { match_result: "win", performance_multiplier: 1.1 }]; continue; }
      if (v === "76561198000000002") { data[k] = Array(5).fill({ match_result: "loss", performance_multiplier: 0.8 }); continue; }
      data[k] = [...Array(n).fill({ match_result: "win", performance_multiplier: 1.1 }), { match_result: "loss", performance_multiplier: 1 }];
    }
    else if (/ s0: matches\(/.test(body.query)) for (const [k, v] of Object.entries(body.variables || {})) {
      if (k === "a") continue;
      const wl = { [P.Kowal[0]]: [23, 9], "76561198000000002": [4, 2], [P.mls[0]]: [11, 16] }[v] || [0, 0];
      data[k.replace("b", "s")] = [...Array(wl[0]).fill({ winning_lineup_id: "L1", lineup_1_id: "L1", lineup_2_id: "L2", lineup_1: { lineup_players: [{}] } }),
        ...Array(wl[1]).fill({ winning_lineup_id: "L2", lineup_1_id: "L1", lineup_2_id: "L2", lineup_1: { lineup_players: [{}] } })];
    }
    // Your map records (decorateMapPrefs): AREDONE's real numbers on 2026-12-03; none on Cbble.
    else if (/v_player_map_wins/.test(body.query)) {
      const R = { de_ancient: [2, 1, 1.41], de_anubis: [4, 2, 0.85], de_cache: [3, 4, 1.07], de_dust2: [7, 6, 1.08], de_inferno: [1, 3, 0.54],
        de_mirage: [3, 7, 0.87], de_nuke: [3, 1, 1.13], de_train: [4, 4, 1.06] };
      const map = (n) => ({ name: n, label: n === "de_train" ? "OG Train" : null });
      data.w = []; data.l = []; data.h = [];
      for (const [n, [w, l, hl]] of Object.entries(R)) {
        for (let i = 0; i < w; i++) data.w.push({ map: map(n) });
        for (let i = 0; i < l; i++) data.l.push({ map: map(n) });
        for (let i = 0; i < w + l; i++) data.h.push({ hltv_rating: hl, adr: 70, kpr: 0.7, dpr: 0.7, rounds_played: 22, match_map: { map: map(n) } });
      }
    }
    else if (/players\(/.test(body.query)) for (const [k, n] of Object.entries(body.variables || {}))
      data[k.replace("n", "p")] = n === "vex" ? [] : n === "mls" ? [{ steam_id: "76561198000000009" }, { steam_id: P.mls[0] }] : P[n] ? [{ steam_id: P[n][0] }] : [];
    else if (/v_player_elo/.test(body.query)) for (const m of body.query.matchAll(/(e\d+): v_player_elo\(where: \{ player_steam_id: \{ _eq: "(\d+)"/g))
      data[m[1]] = [{ updated_elo: m[2] === P.mls[0] ? 940 : 1415 }];
    else for (const m of body.query.matchAll(/([pq])(\d+): v_player_match_map_hltv_aggregate\(where: \{ steam_id: \{ _eq: "(\d+)"/g)) {
      const row = Object.values(P).find((x) => x[0] === m[3]);
      data[m[1] + m[2]] = { aggregate: { count: 30, avg: { hltv_rating: m[1] === "p" ? row[1] : row[2] } } };
    }
    // Current form query (v4.6.3+): the last 30 games per player, newest first.
    for (const m of body.query.matchAll(/(p\d+): v_player_match_map_hltv\(where: \{ steam_id: \{ _eq: "(\d+)"/g)) {
      const row = Object.values(P).find((x) => x[0] === m[2]);
      if (row) data[m[1]] = Array.from({ length: 30 }, () => ({ hltv_rating: row[1] }));
    }
    r.fulfill({ contentType: "application/json", body: JSON.stringify({ data }) });
  });
  page.on("pageerror", (e) => console.error("page error:", e.message));
  await page.goto("https://karasu.live/play");
  await page.evaluate(() => { const c = [...document.querySelectorAll(".party-card")].find((x) => /vex/.test(x.textContent)); c?.querySelector("span.avatar")?.setAttribute("data-steam", "76561198000000002"); });
  if (process.env.KP && process.env.KPICON !== "off") await page.evaluate(() => {
    const av = document.querySelector(".party-card-own .party-avatar")?.closest(".relative");
    av?.insertAdjacentHTML("beforeend", '<div class="absolute right-0 top-0 z-10 flex" style="position:absolute;right:0;top:0;z-index:10"><span class="inline-flex shrink-0 items-center" aria-label="Karasu+ member"><img src="/badges/karasu-plus.svg" style="width:16px;height:16px;filter:brightness(1.5) drop-shadow(0 0 2px rgba(56,200,235,1))"></span></div>');
  });
  if (process.env.FONTS) await page.addStyleTag({ content: fs.readFileSync(process.env.FONTS, "utf8") });
  await page.addScriptTag({ path: path.join(__dirname, "..", "model.js") });
  await page.addScriptTag({ path: path.join(__dirname, "..", "session.js") });
  await page.addScriptTag({ path: path.join(__dirname, "..", "share.js") });
  await page.addScriptTag({ path: path.join(__dirname, "..", "content.js") });
  if (process.env.PARTIES) {
    await page.evaluate(() => {
      const fr = ["Kowal", "vex", "mls", "nova", "kite", "Dusk"].map((name, i) => ({ steam_id: `7656119800000020${i}`, name, status: "Accepted" }));
      const mm = { friends: fr, friendsLoaded: true, onlinePlayerSteamIds: fr.slice(0, 4).map((f) => f.steam_id), currentLobby: null, joinedMatchmakingQueues: {}, async inviteToLobby() {} };
      const n = document.createElement("div"); n.id = "__nuxt"; document.body.append(n);
      n.__vue_app__ = { config: { globalProperties: { $pinia: { _s: new Map([["matchmaking", mm]]), state: { value: { auth: { me: { steam_id: "76561198082306844", name: "AREDONE" } }, matchmaking: mm } } } } } };
      const get = chrome.storage.sync.get, ids = (...k) => k.map((i) => [fr[i].steam_id, fr[i].name]);
      chrome.storage.sync.get = (d, cb) => get(d, (v) => cb(d && "savedParties" in d ? { ...v, featSavedParties: true, savedParties: [{ id: "a", name: "Friday stack", p: ids(0, 1, 2, 3) }, { id: "b", name: "Trio", p: ids(1, 4) }, { id: "c", name: "Wingman", p: ids(5) }] } : v));
    });
    for (const f of ["page-bridge.js", "parties.js"]) await page.addScriptTag({ path: path.join(__dirname, "..", f) });
  }
  if (ULT) {
    for (const [ms, name] of [[2600, "1-charge"], [1650, "2-hit"], [1100, "3-reveal"], [4000, "4-after"]]) {
      await page.waitForTimeout(ms);
      await page.screenshot({ path: path.join(__dirname, `queue-ult-${name}.png`) });
    }
  } else if (RESULT && process.env.KP) {
    // KP=…: frames of the Karasu+ moment (it starts 6.5 s after the strip appears), test/queue-kp-1-fill.png … -5-after.png;
    // the badge flies into Karasu's own Karasu+ icon on your party card (added here; KPICON=off leaves it out: avatar corner)
    for (const [ms, name] of [[7500, "1-fill"], [1100, "2-hit"], [1750, "3-fly"], [350, "4-fly"], [3400, "5-after"]]) {
      await page.waitForTimeout(ms);
      console.log("KP", name, "strip", await page.evaluate(() => document.querySelector("[data-kee-queue=result]").offsetHeight), "queue ends", await page.evaluate(() => Math.round(document.querySelector(".queue-play-button").getBoundingClientRect().bottom)));
      await page.screenshot({ path: path.join(__dirname, `queue-kp${process.env.SHOT || ""}-${name}.png`) });
    }
  } else if (RESULT) { await page.waitForTimeout(1000); await page.screenshot({ path: path.join(__dirname, "queue-result-counting.png") }); }
  await page.waitForTimeout(ULT ? 500 : RESULT ? 8000 : 9000);
  console.log("XP rings:", await page.evaluate(() => [...document.querySelectorAll(".party-avatar")].map((a) => `${a.textContent}:${a.getAttribute("data-kee-xpring") || "-"}`).join(" ")));
  console.log(await page.evaluate(() => ({ stats: [...document.querySelectorAll("[data-kee-queue=me],[data-kee-queue=party]")].map((x) => x.innerText.replace(/\n/g, " / ")),
    cards: [...document.querySelectorAll("[data-kee-qform]")].map((w) => w.getAttribute("data-kee-qform")),
    mapPrefs: [...document.querySelectorAll("[data-kee-mappref]")].map((x) => x.shadowRoot.querySelector(".top").textContent),
    tilt: document.querySelector("[data-kee-queue=tilt]")?.shadowRoot.textContent.replace(/\s+/g, " ").trim() || null,
    result: document.querySelector("[data-kee-queue=result]")?.shadowRoot.querySelector(".c").textContent || null,
    ult: !!document.querySelector("[data-kee-queue=result]")?.shadowRoot.querySelector(".c.cel.rim") })));
  // What is on screen: bottoms of the rows against the page's visible box.
  console.log("FIT", JSON.stringify(await page.evaluate(() => { const b = (q) => { const r = document.querySelector(q)?.getBoundingClientRect(); return r?.height ? [Math.round(r.top), Math.round(r.bottom)] : null; };
    return { page: b(".page")[1], strip: b("[data-kee-queue=result]"), parties: b("[data-kee-parties]"), flags: b(".party-slots > .party-card-own"), ladder: b("[data-kee-queue=ladder]"), queue: b(".queue-play-button"), sponsor: b(".partner-strip"), u: document.documentElement.style.getPropertyValue("--kee-u") }; })));
  // TICK=1 (with or without FANCY=1): the search starts, ticks and stops; the button shows the time only meanwhile.
  if (process.env.TICK) {
    const tick = (t) => page.evaluate((t) => { document.querySelectorAll(".queue-stat-value")[2].firstChild.nodeValue = t; }, t);
    const got = [];
    for (const t of ["00:01", "00:02", "12:34", "--:--"]) { await tick(t); await page.waitForTimeout(600); got.push(await page.evaluate(() => document.querySelector(".queue-play-button").getAttribute("data-kee-time"))); }
    console.log("TICK", JSON.stringify(got) === '["00:01","00:02","12:34",null]' ? "PASS" : "FAIL", JSON.stringify(got));
    // Ready check (v8.0.4): Karasu's Elapsed goes on, the button must not; back in the queue after a dodge it shows again; then removed.
    const btn = (found, text) => page.evaluate(([f, x]) => { const b = document.querySelector(".queue-play-button"); b.classList.toggle("queue-play-button--found", f); b.textContent = x; }, [found, text]);
    const dodge = [];
    for (const [t, found, text] of [["01:35", false, "◼ Leave queue"], ["01:38", true, "Match found · Ready up"], ["01:39", true, "Locked in"], ["01:50", false, "◼ Leave queue"], ["--:--", false, "▶ Queue"]]) {
      await btn(found, text); await tick(t); await page.waitForTimeout(600); dodge.push(await page.evaluate(() => document.querySelector(".queue-play-button").getAttribute("data-kee-time")));
    }
    console.log("DODGE", JSON.stringify(dodge) === '["01:35",null,null,"01:50",null]' ? "PASS" : "FAIL", JSON.stringify(dodge));
  }
  // TOGGLE=1: clicks "Try out the new queue page", then "Revert back to Karasu design": the page must be back as it was.
  if (process.env.TOGGLE) {
    const look = () => page.evaluate(() => JSON.stringify({ fancy: document.documentElement.hasAttribute("data-kee-fancy"), left: document.querySelectorAll('[data-kee-queue="fan"], [data-kee-fslot]').length, row: document.querySelectorAll('[data-kee-queue="finfo"], [data-kee-queue="fback"]').length,
      ask: !!document.querySelector('[data-kee-queue="fback"]')?.shadowRoot.querySelector(".go"), stats: getComputedStyle(document.querySelector("dl.queue-stats")).display,
      cards: [...document.querySelectorAll(".party-slots > div, .queue-play-button, [data-kee-queue=ladder]")].map((x) => { const r = x.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round).join(","); }) }));
    const click = (kind, sel) => page.evaluate(([k, s]) => document.querySelector(`[data-kee-queue="${k}"]`).shadowRoot.querySelector(s).click(), [kind, sel]);
    const a = JSON.parse(await look()); await click("fback", ".go"); await page.waitForTimeout(700);
    const b = JSON.parse(await look()); await page.setViewportSize({ width: 860, height: 700 }); await page.waitForTimeout(900);
    const n = JSON.parse(await look()); await page.setViewportSize({ width: +process.env.W || 1480, height: +process.env.H || 720 }); await page.waitForTimeout(900);
    const row = () => page.evaluate(() => document.querySelector('[data-kee-queue="fback"]').shadowRoot.querySelector(".br").offsetHeight);
    const b2 = JSON.parse(await look()), r1 = await row(); await click("fback", ".stay"); await page.waitForTimeout(300);
    const r2 = await row(), s2 = JSON.parse(await look()); await click("fback", ".back"); await page.waitForTimeout(700);
    const c = JSON.parse(await look());
    const ok = r1 > 0 && r2 === 0 && s2.fancy && !a.fancy && a.ask && b.fancy && !b.ask && b.left > 5 && a.stats === "none" && b.stats === "none" && !n.fancy && !n.left && !n.row && n.stats !== "none" && a.row === 2 && c.row === 2 && b2.fancy && !c.fancy && !c.left && c.ask && String(a.cards) === String(c.cards);
    console.log("TOGGLE", ok ? "PASS" : "FAIL", JSON.stringify({ a, b, n, b2, c }));
  }
  // TIME=02:41: a search is running, for a still.
  if (process.env.TIME) { await page.evaluate((t) => { document.querySelectorAll(".queue-stat-value")[2].firstChild.nodeValue = t; }, process.env.TIME); await page.waitForTimeout(700); }
  // HEM=<ms>: the streak hems at that moment of their animation (about 3100: burn at its peak, 2500: shine in the middle).
  if (process.env.HEM) await page.evaluate((ms) => document.querySelectorAll('[data-kee-queue="fan"]').forEach((f) => f.shadowRoot.querySelectorAll(".shine, .burn").forEach((e) => e.getAnimations().forEach((a) => { a.pause(); a.currentTime = ms; }))), +process.env.HEM);
  // BOLTS=on: freeze Unstoppable's lightning mid-strike so a still shows it.
  if (process.env.BOLTS === "on") await page.addStyleTag({ content: '[data-kee-queue="bolts"] .kb { animation: none !important; opacity: 1 !important; }' });
  await page.screenshot({ path: path.join(__dirname, TILT ? "queue-tilt.png" : ULT ? "queue-ult.png" : process.env.SHOT ? `${process.env.SHOT}.png` : RESULT ? "queue-result.png" : process.env.FANCY ? "queue-fancy.png" : "queue.png") });
  await browser.close();
})();
