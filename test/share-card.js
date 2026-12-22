// Share card (share.js): clicks "Share card" in a finished match room with the API mocked, checks the window and that a
// picture really is on the clipboard, and saves each card as test/share-<case>.png. Also the SHARE button's way in with
// only an Elo, and that no button shows in other people's matches.
// Usage: node test/share-card.js   (FONT=path/to/oxanium.woff2: draw with Karasu's font; AV=file.jpg: your avatar)
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path");
const F = (n) => path.join(__dirname, "..", n);
const ME = "76561198082306844", ID = "ddfadb6a-1dc6-4667-b0d8-8d3825ad3289";
let bad = 0;
const check = (name, ok, got) => { if (!ok) bad++; console.log(ok ? "PASS" : "FAIL", name, ok ? "" : JSON.stringify(got)); };
const T = [["ddanieru_", 17, 9, 5, 87.0, 1.52], ["AREDONE", 17, 10, 5, 98.9, 1.49], ["TrevLLL", 19, 11, 3, 96.9, 1.46], ["Don Corleone", 14, 13, 5, 65.1, 1.17], ["guccilakatos", 8, 15, 7, 52.3, 0.9]];
const me = (row) => T.map((p) => (p[0] === "AREDONE" ? ["AREDONE", ...row] : p));
const CASES = {
  win: { team: T, score: [7, 13], elo: [910, 29] },
  streak: { team: me([26, 10, 5, 121.4, 1.72]), score: [5, 13], elo: [2790, 34], hot: true },
  ultimate: { team: me([31, 9, 4, 140.2, 1.93]), score: [4, 13], elo: [4480, 38], hot: true },
  loss: { team: [["a_really_very_long_player_name_here", 21, 17, 4, 91, 1.31], ...me([14, 18, 3, 71.3, 0.94]).slice(1, 4), ["ツsRn 艾", 5, 19, 1, 38.2, 0.41]], score: [16, 13], rounds: 29, elo: [3312, -18] },
  noelo: { team: T.slice(0, 2), score: [6, 9], elo: null, noAvatar: true },
  sweep: { team: T, score: [7, 13], maps: 3, elo: [910, 29] }, // 3:0 in a best of 5
  notmine: { team: T.map((p) => (p[0] === "AREDONE" ? ["someone", ...p.slice(1)] : p)), score: [7, 13], elo: null },
};
(async () => {
  const browser = await chromium.launch();
  for (const [name, k] of Object.entries(CASES)) {
    const n = k.rounds || 20, sid = (p, i) => (p[0] === "AREDONE" ? ME : "7656119900000000" + i);
    const ctx = await browser.newContext({ viewport: { width: 1180, height: 900 }, deviceScaleFactor: 1 });
    await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: "https://karasu.live" });
    const page = await ctx.newPage();
    page.on("pageerror", (e) => { bad++; console.error("page error:", e.message); });
    await page.addInitScript((ME) => { window.chrome = { runtime: { id: "demo" }, storage: { sync: { get: (d, cb) => cb({ ...d, mySteam: ME }) }, local: { get: (d, cb) => cb({ ...d }), set() {} }, onChanged: { addListener() {} } } }; }, ME);
    const html = fs.readFileSync(path.join(__dirname, "match-finished.html"), "utf8");
    await page.route("https://karasu.live/**", (r) => (/font$/.test(r.request().url()) ? r.fulfill({ body: fs.readFileSync(process.env.FONT) })
      : r.fulfill({ contentType: "text/html", body: process.env.FONT ? html.replace("<style>", "<style>@font-face{font-family:Oxanium;font-weight:100 800;src:url(/font)}") : html })));
    await page.route("https://avatars.example/**", (r) => (process.env.AV ? r.fulfill({ headers: { "access-control-allow-origin": "*" }, contentType: "image/jpeg", body: fs.readFileSync(process.env.AV) }) : r.abort()));
    await page.route("https://api.karasu.live/**", (r) => {
      const q = JSON.parse(r.request().postData()).query, won = k.score[1] > k.score[0];
      const h = k.team.map((p, i) => ({ steam_id: sid(p, i), hltv_rating: String(p[5]), adr: String(p[4]), kpr: (p[1] / n).toFixed(3), dpr: (p[2] / n).toFixed(3), apr: (p[3] / n).toFixed(3), rounds_played: n }));
      const line = (t) => ({ lineup_players: t.map((p, i) => ({ steam_id: sid(p, i), player: { name: p[0], avatar_url: k.noAvatar ? null : "https://avatars.example/a.jpg", custom_avatar_url: null } })) });
      const past = { match_result: "win", performance_multiplier: "1.2" };
      const data = /limit: 2\)/.test(q) ? { v_player_elo: [past, k.hot ? past : { ...past, match_result: "loss" }] }
        : /limit: 1\) \{ match_id/.test(q) ? { v_player_elo: [{ match_id: ID, updated_elo: k.elo && k.elo[0] + k.elo[1] }] }
        : /\{ status \}/.test(q) ? { matches_by_pk: { status: "Finished" }, v_player_match_map_hltv: h.map((x) => ({ steam_id: x.steam_id })) }
        : { h, m: { status: "Finished", winning_lineup_id: won ? "b" : "a", lineup_1_id: "a", lineup_2_id: "b", match_maps: Array(k.maps || 1).fill({ lineup_1_score: k.score[0], lineup_2_score: k.score[1], map: { name: "de_mirage", label: null } }),
            lineup_1: { lineup_players: [] }, lineup_2: line(k.team) },
            e: k.elo ? [{ type: "Competitive", match_result: won ? "win" : "loss", elo_change: k.elo[1], current_elo: k.elo[0], updated_elo: k.elo[0] + k.elo[1], performance_multiplier: "1.36", match_created_at: "2026-12-04T17:43:45+00:00" }] : [] };
      r.fulfill({ headers: { "access-control-allow-origin": "*" }, contentType: "application/json", body: JSON.stringify({ data }) });
    });
    await page.goto(`https://karasu.live/matches/${ID}`);
    for (const f of ["model.js", "share.js"]) await page.addScriptTag({ path: F(f) });
    await page.waitForTimeout(1600);
    const b = page.locator("[data-kee-share=button] .b");
    if (name === "notmine") { check(name + ": no button", (await b.count()) === 0); await ctx.close(); continue; }
    if (name === "streak") await page.evaluate((elo) => { document.body.addEventListener("click", () => KeeShare.open({ elo }), { once: true }); }, k.elo[0] + k.elo[1]).then(() => page.mouse.click(5, 895));
    else await b.click();
    const win = page.locator("[data-kee-share=window]");
    await win.locator("img").waitFor({ timeout: 8000 }).catch(() => {});
    await page.waitForTimeout(400);
    const st = await win.locator(".st").innerText();
    check(name + ": copied", /^Copied/.test(st), st);
    const png = await page.evaluate(async () => { const it = (await navigator.clipboard.read())[0], b = await it.getType("image/png"); return [...new Uint8Array(await b.arrayBuffer())]; }).catch((e) => String(e));
    const alt = await win.locator("img").getAttribute("alt");
    if (k.maps) check(name + ": best of 5", /Best of 5 3:0/.test(alt), alt);
    check(name + ": picture on the clipboard", Array.isArray(png) && png.length > 20000, png.length);
    if (Array.isArray(png)) fs.writeFileSync(path.join(__dirname, `share-${name}.png`), Buffer.from(png));
    if (name === "win") await page.screenshot({ path: path.join(__dirname, "share-window.png") });
    await page.keyboard.press("Escape");
    check(name + ": Escape closes it", (await win.count()) === 0);
    if (name === "win") await page.screenshot({ path: path.join(__dirname, "share-button.png") });
    await ctx.close();
  }
  await browser.close();
  process.exit(bad ? 1 : 0);
})();
