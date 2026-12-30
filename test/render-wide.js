// v4.9.2 compact match room panel (buildWide): serves test/match-finished.html as a LIVE match with
// your sidebar block (AREDONE) and checks the badges, the win chances, your tiles and live match,
// the ELO | FORM toggle, picking a badge and back, the narrow layout, and the "Legacy UI" switch.
// Saves test/wide-elo.png, wide-form.png, wide-narrow-760.png, wide-narrow-520.png. Usage: node test/render-wide.js
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
const ID = "ae894e7f-0000-4000-8000-000000000001";
const html = fs.readFileSync(path.join(__dirname, "match-finished.html"), "utf8")
  .replace('match-room__panel-context">Finished', 'match-room__panel-context">Live')
  .replace("</body>", `<div class="min-w-0" style="position:fixed;left:10px;bottom:10px"><div class="truncate min-w-0"><span>AREDONE</span></div>
    <button aria-label="ELO, primary Level 3 830"><span>830</span></button></div></body>`);
const team = (names, parties) => ({ lineup_players: names.map((name, i) => ({ party_id: parties[i], player: { name, country: "SK", steam_id: String(i) } })) });
const lineup = { matches_by_pk: {
  lineup_1: team(["rdo1337", "AREDONE", "Hrdina", "Killua", "Vlasticekk"], ["p1", "s1", "p1", "p2", "p2"]),
  lineup_2: team(["hidan", "Sannis Livisa enjoyer", "xBUGx", "Sevollta", "Torturak"], ["p3", "p3", "p3", "s2", "s3"]) } };
async function open(browser, width, extra = {}) {
  const page = await browser.newPage({ viewport: { width, height: 900 }, deviceScaleFactor: 2 });
  await require("./kit").shim(page);
  await page.addInitScript((extra) => {
    window.__sync = { on: true, rating: 1.02, ratingAuto: true, myElo: 830, ratingLow: 0.52, ratingHigh: 1.41, ...extra };
    window.__local = {};
    const area = (data) => ({ get: (d, cb) => cb({ ...d, ...Object.fromEntries(Object.keys(d).filter((k) => k in data).map((k) => [k, data[k]])) }),
      set: (o) => Object.assign(data, o) });
    window.chrome = { runtime: { id: "demo" }, storage: { sync: area(window.__sync), local: area(window.__local), onChanged: { addListener() {} } } };
  }, extra);
  page.on("pageerror", (e) => console.error("page error:", e.message));
  await page.route("https://karasu.live/**", (r) => r.fulfill({ contentType: "text/html", body: html }));
  await page.route("https://api.karasu.live/**", (r) => r.fulfill({ contentType: "application/json", body: r.request().method() === "GET" ? "[]"
    : JSON.stringify({ data: (r.request().postData() || "").includes("matches_by_pk") ? lineup : {} }) }));
  await page.goto(`https://karasu.live/matches/${ID}`);
  // Karasu's own coloured bracket in front of each premade's rows: a duo and two trios (v8.0.9: the panel reads it from there).
  await page.evaluate(() => { const li = [...document.querySelectorAll(".match-overview__player")];
    [[0, 1], [2, 3, 4], [5, 6, 7]].forEach((g, n) => g.forEach((i, k) => li[i].insertAdjacentHTML("afterbegin", `<span aria-hidden="true" class="border-l-2 ${k ? "" : "rounded-tl"}" style="border-color:rgb(${90 + n * 40},120,200)"></span>`))); });
  await page.addScriptTag({ path: path.join(__dirname, "..", "model.js") });
  await page.addScriptTag({ path: path.join(__dirname, "..", "content.js") });
  await page.locator("[data-kee-box]").waitFor();
  await page.waitForTimeout(900);
  return page;
}
const state = (page) => page.evaluate(() => {
  const r = document.querySelector("[data-kee-box]").shadowRoot;
  const sides = [...r.querySelectorAll(".side")];
  return {
    wide: !!r.querySelector(".wcard"), cards: r.querySelectorAll(".card").length,
    badges: sides.map((s) => [...s.querySelectorAll(".pb")].map((b) => `${b.querySelector(".pn").textContent} ${b.querySelector(".bv").textContent}`)),
    pcts: [...r.querySelectorAll(".chs .pct")].map((p) => parseInt(p.textContent, 10)),
    sel: [...r.querySelectorAll(".pb.sel .pn")].map((x) => x.textContent),
    label: r.querySelector(".tile.w .lbl")?.textContent || "",
    tileW: [...r.querySelectorAll(".tiles > .tile")].map((x) => Math.round(x.getBoundingClientRect().width)),
    tiles: [...r.querySelectorAll(".tile .big")].map((b) => b.textContent.replace(/\s+/g, "")),
    mode: r.querySelector(".tg button.on")?.textContent || null,
    avgs: [...r.querySelectorAll(".side .tn .lvl")].map((x) => x.textContent),
    groups: [...r.querySelectorAll(".duo")].map((g) => `${g.querySelector(".duo-l").textContent}: ${[...g.querySelectorAll(".pn")].map((x) => x.textContent).join(", ")}`),
    overflow: sides.some((s) => s.scrollWidth > s.clientWidth + 1) || [...r.querySelectorAll(".row2")].some((x) => x.scrollWidth > x.clientWidth + 1),
    live: window.__local.liveMatch || null, saved: window.__sync.panelMode || null,
  };
});
(async () => {
  const browser = await chromium.launch();
  const fails = [];
  const check = (ok, what) => { console.log(`${ok ? "ok  " : "FAIL"} ${what}`); if (!ok) fails.push(what); };
  const page = await open(browser, 1140);
  const box = page.locator("[data-kee-box]");
  let s = await state(page);
  console.log(JSON.stringify(s));
  check(s.wide && s.cards === 0, "compact panel by default, no legacy cards");
  check(s.badges.length === 2 && s.badges.every((b) => b.length === 5), "5 badges per side");
  check(s.pcts.length === 2 && s.pcts[0] + s.pcts[1] === 100, "win chances add up to 100");
  check(s.sel.length === 1 && s.sel[0] === "AREDONE" && /you win/i.test(s.label), "your badge picked, tiles are yours");
  const m = s.live;
  check(m && s.pcts.includes(m.chance) && s.tiles[0] === `+${m.winLo}to+${m.winHi}` && s.tiles[1] === `−${m.lossHi}to−${m.lossLo}`, "live match saved with the same numbers as your tiles");
  check(!s.overflow, "no overflow at 1140px");
  check(s.tileW.length === 2 && s.tileW[0] === s.tileW[1], `win and lose tiles equally wide (${s.tileW})`);
  check(s.groups.length === 3 && s.groups.includes("Trio: hidan, Sannis Liv…, xBUGx"), "premades framed together, long names capped at 10 characters");
  await box.screenshot({ path: path.join(__dirname, "wide-elo.png") });
  const eloBadges = s.badges;
  await page.locator("[data-kee-box] .tg button", { hasText: "FORM" }).click();
  await page.waitForTimeout(400);
  s = await state(page);
  check(s.mode === "FORM" && s.saved === "form", "FORM toggle on and remembered");
  check(JSON.stringify(s.badges) !== JSON.stringify(eloBadges), "badges show form Elo");
  check(s.sel[0] === "AREDONE", "pick kept across the toggle");
  await page.mouse.move(0, 0);
  await page.waitForTimeout(300);
  await box.screenshot({ path: path.join(__dirname, "wide-form.png") });
  const other = s.badges[1][2].split(" ")[0];
  await page.locator("[data-kee-box] .side.right .pb").nth(2).click();
  await page.waitForTimeout(300);
  s = await state(page);
  check(s.sel.length === 1 && s.sel[0] === other && s.label.includes(other), `picking ${other} switches the tiles`);
  await page.locator("[data-kee-box] .side.right .pb").nth(2).click();
  await page.waitForTimeout(300);
  s = await state(page);
  check(s.sel[0] === "AREDONE" && /you win/i.test(s.label), "clicking again goes back to you");
  // A long name (v5.0.5): the tiles say "If Sannis Liv… wins" and stay equal, nothing overflows.
  await page.locator("[data-kee-box] .side.right .pb").nth(1).click();
  await page.waitForTimeout(300);
  s = await state(page);
  check(/If Sannis Liv… wins/i.test(s.label) && s.tileW[0] === s.tileW[1] && !s.overflow, `long picked name capped in the tiles (${s.label}, ${s.tileW})`);
  await page.screenshot({ path: path.join(__dirname, "wide-long-pick.png"), clip: await page.locator("[data-kee-box]").boundingBox() });
  await page.locator("[data-kee-box] .side.right .pb").nth(1).click();
  await page.waitForTimeout(300);
  await page.close();

  const narrow = await open(browser, 860, { panelMode: "form" });
  s = await state(narrow);
  check(s.mode === "FORM", "saved FORM mode used on load");
  // Squeeze the panel like Karasu's chat panel does: teams on top, the middle below them.
  for (const w of [760, 520]) {
    await narrow.evaluate((w) => { const st = document.getElementById("sq") || document.head.appendChild(Object.assign(document.createElement("style"), { id: "sq" }));
      st.textContent = `[data-kee-box] { width: ${w}px !important; max-width: ${w}px !important; }`; }, w);
    await narrow.waitForTimeout(200);
    s = await state(narrow);
    check(!s.overflow, `no overflow at a ${w}px panel`);
    await narrow.locator("[data-kee-box]").screenshot({ path: path.join(__dirname, `wide-narrow-${w}.png`) });
  }
  await narrow.close();

  // The Legacy UI switch was removed (v5.0.4): an old stored featLegacy must not bring the cards back.
  const legacy = await open(browser, 1140, { featLegacy: true });
  s = await state(legacy);
  check(s.wide && !s.cards, "a stored featLegacy is ignored (compact panel)");
  await browser.close();
  console.log(fails.length ? `${fails.length} failed` : "all passed");
  process.exit(fails.length ? 1 : 0);
})();
