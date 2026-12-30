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
  streak: { team: me([26, 10, 5, 121.4, 1.72]), score: [5, 13], elo: [2790, 34], x: 1 },
  ultimate: { team: me([31, 9, 4, 140.2, 1.93]), score: [4, 13], elo: [4480, 38], x: 1 },
  loss: { team: [["a_really_very_long_player_name_here", 21, 17, 4, 91, 1.31], ...me([14, 18, 3, 71.3, 0.94]).slice(1, 4), ["ツsRn 艾", 5, 19, 1, 38.2, 0.41]], score: [16, 13], elo: [3312, -18] },
  noelo: { team: T.slice(0, 2), score: [6, 9], elo: null, noAvatar: true },
  sweep: { team: T, score: [7, 13], maps: 3, elo: [910, 29] }, // 3:0 in a best of 5
  notmine: { team: T.map((p) => (p[0] === "AREDONE" ? ["someone", ...p.slice(1)] : p)), score: [7, 13], elo: null },
};
(async () => {
  const browser = await chromium.launch();
  for (const [name, k] of Object.entries(CASES)) {
    const sid = (p, i) => (p[0] === "AREDONE" ? ME : "7656119900000000" + i);
    const ctx = await browser.newContext({ viewport: { width: 1180, height: 900 }, deviceScaleFactor: 1 });
    await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: "https://karasu.live" });
    const page = await ctx.newPage();
    page.on("pageerror", (e) => { bad++; console.error("page error:", e.message); });
    await page.addInitScript((ME) => { window.chrome = { runtime: { id: "demo" }, storage: { sync: { get: (d, cb) => cb({ ...d, mySteam: ME }) }, local: { get: (d, cb) => cb({ ...d }), set() {} }, onChanged: { addListener() {} } } }; }, ME);
    const html = fs.readFileSync(path.join(__dirname, "match-finished.html"), "utf8");
    await page.route("https://karasu.live/**", (r) => (/font$/.test(r.request().url()) ? r.fulfill({ body: fs.readFileSync(process.env.FONT) })
      : r.fulfill({ contentType: "text/html", body: process.env.FONT ? html.replace("<style>", "<style>@font-face{font-family:Oxanium;font-weight:100 800;src:url(/font)}") : html })));
    await page.route("https://avatars.example/**", (r) => (process.env.AV ? r.fulfill({ headers: { "access-control-allow-origin": "*" }, contentType: "image/jpeg", body: fs.readFileSync(process.env.AV) }) : r.abort()));
    const won = k.score[1] > k.score[0], kit = require("./kit"), w = kit.world({ elo: k.elo ? k.elo[0] + k.elo[1] : 1000 });
    w.games = k.elo ? [{ match_id: ID, result: won ? "win" : "loss", elo_change: k.elo[1], map: "de_mirage", kills: 1, deaths: 1, played_at: kit.iso(Date.now()) }] : [];
    w.answer = (p) => (!p.startsWith("/matches/") ? undefined : { match: { match_id: ID, status: "Finished", type: "Competitive", best_of: k.maps ? 5 : 1 }, maps: Array(k.maps || 1).fill({ map: "de_mirage", score: k.score }),
      teams: [{ won: !won, players: [] }, { won, players: k.team.map((p, i) => ({ steam_id: sid(p, i), name: p[0], avatar_url: k.noAvatar ? null : "https://avatars.example/a.jpg",
        match: { elo_change: p[0] === "AREDONE" && k.elo ? k.elo[1] : null, kills: p[1], deaths: p[2], assists: p[3], adr: p[4], kd: +(p[1] / p[2]).toFixed(2), hs_pct: 40 } })) }] });
    await kit.shim(page, w);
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
