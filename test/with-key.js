// The whole extension with an API key (v8.0.9): every page gets its data from Karasu's public API only, and only a few requests.
// Usage: node test/with-key.js   Saves test/key-*.png.
const path = require("path"), assert = require("assert");
const kit = require("./kit"), { ME, MATCH, steamOf } = kit, THEM = steamOf("Kowal");
const tiles = (r) => `<section class="profile-summary-panel" aria-label="Last 30 games"><dl class="profile-form-tiles"><div class="profile-form-tile"><dt>Wins / Losses</dt><dd>20/10<span>67%</span></dd></div>
<div class="profile-form-tile"><dt>ELO gained</dt><dd>+242<span>x</span></dd></div><div class="profile-form-tile"><dt>Rating</dt><dd>${r}<span>Average</span></dd></div></dl>
<div class="profile-rating-range">Peak</div></section><section class="profile-summary-panel" aria-label="Recent matches"><ul class="profile-form-matches"></ul></section>`;
const profile = (n, elo) => `<!doctype html><body style="background:#000;color:#ccc;font:13px sans-serif;width:900px"><h1 class="profile-identity-name" title="${n}">${n}</h1>
<div class="profile-identity-content" style="display:flex;flex-direction:column;justify-content:space-between;height:600px"><div>top</div><div class="profile-identity-standing" style="width:380px"><div class="profile-identity-rating-line"><span class="profile-identity-elo">${elo}</span></div></div></div>${tiles("1.45")}</body>`;
const row = (i, name, steam, elo) => `<tr class="leaderboard-row"><td>${i}</td><td><a class="leaderboard-player" href="/players/${steam}">${name}</a></td><td>${elo}</td><td>5</td><td>1–1</td><td>50%</td><td>SK</td></tr>`;
const board = `<!doctype html><body style="background:#000;color:#ccc;font:13px sans-serif"><div class="leaderboard-boards"><button class="leaderboard-board">Global</button><button class="leaderboard-board">Weekly</button><button class="leaderboard-board">Country</button></div>
<div class="leaderboard-results"><table class="leaderboard-table"><thead><tr><th>#</th><th>Player</th><th>ELO</th><th>Lvl</th><th>W–L</th><th>W/L%</th><th>Country</th></tr></thead><tbody>
${row(1, "rdo1337", steamOf("rdo1337"), "1,530")}${row(2, "Kowal", THEM, "1,430")}${row(3, "Nobody", "76561198000000004", "900")}</tbody></table></div></body>`;
const pages = (p) => (p === "/play" ? kit.html("queue.html") : p === "/leaderboard" ? board : p === `/players/${ME}` ? profile("AREDONE", "1,415") : p.startsWith("/players/") ? profile("Kowal", "1,320") : p.startsWith("/matches/") ? kit.html("match-finished.html") : null);
const text = (page, sel) => page.evaluate((s) => [...document.querySelectorAll(s)].map((e) => (e.shadowRoot ? [...e.shadowRoot.children].filter((x) => x.tagName !== "STYLE").map((x) => x.innerText).join(" ") : e.innerText).replace(/\s+/g, " ").trim()), sel);
const only = process.env.ONLY;
(async () => {
  const steamIds = Object.fromEntries(["Kowal"].map((n) => [n, steamOf(n)]));
  const t = await kit.open({ pages, scale: 2, init: [([ME, ids]) => {
    window.PARTY = [["AREDONE", 1415, true], ["Kowal", 1320], null, null, null];
    // Karasu's page answers "who is in my party" (page-bridge.js).
    addEventListener("message", (e) => { if (e.data?.keeAsk === "party") postMessage({ keeParty: true, ok: true, loaded: true, me: ME, friends: [], lobby: [{ id: ME, name: "AREDONE", status: "Accepted" }, { id: ids.Kowal, name: "Kowal", status: "Accepted" }] }, location.origin); });
  }, [ME, steamIds]] });
  const { page, go, sent, wrong, w } = t;
  const shot = (n) => page.screenshot({ path: path.join(__dirname, `key-${n}.png`) });
  const spent = (where, max, re) => { console.log(`${where}: ${sent.length} requests`, sent.join(" ")); assert.deepEqual(wrong, [], `${where}: only the public API`); assert.ok(sent.length <= max, `${where}: at most ${max} requests`); if (re) assert.match(sent.join(" "), re); sent.length = 0; };
  const part = async (name, f) => { if (!only || only === name) await f(); };

  await part("match", async () => {
    await go(`/matches/${MATCH}`, 4000);
    spent("match room", 2, new RegExp(`/matches/${MATCH}`));
    const roles = await page.evaluate(() => [...document.querySelectorAll('[data-kee-row="role"]')].map((x) => x.title));
    assert.equal(roles.length, 10, "a role on every row");
    assert.match(roles.join(), /Support · their main role/);
    assert.match(roles.join(), /Role unknown/);
    assert.equal(await page.locator('[data-kee-row="fc"], [data-kee-row="sanc"]').count(), 0, "no FACEIT, no sanctions");
    console.log("panel:", (await text(page, "[data-kee-box]")).join(" ").slice(0, 300));
    // XP colours: a brush behind your own name (a coloured name with Karasu+), nothing for the others.
    const xp = () => page.evaluate(() => [...document.querySelectorAll("[data-kee-xp]")].map((li) => ({ name: li.querySelector(".match-overview__player-name").textContent.trim(), lv: li.dataset.keeXp, plus: li.hasAttribute("data-kee-xpplus"),
      brush: getComputedStyle(li.querySelector(".match-overview__name"), "::before").display !== "none", coloured: !!li.querySelector("[data-kee-xpname]") })));
    const base = { name: "AREDONE", lv: "149" };
    assert.deepEqual(await xp(), [{ ...base, plus: false, brush: true, coloured: false }], "brush behind your name only");
    await shot("match");
    const mark = (cls) => page.evaluate((cls) => { const li = document.querySelector("[data-kee-xp]"); let av = li.querySelector(".match-overview__avatar"); if (!av) { av = document.createElement("i"); av.className = "match-overview__avatar"; li.append(av); } av.classList.toggle("kp-cosmetic", cls); }, cls);
    await mark(true); await page.waitForTimeout(1500);
    assert.deepEqual(await xp(), [{ ...base, plus: true, brush: false, coloured: true }], "Karasu+: a coloured name instead");
    await mark(false);
    await page.click("[data-kee-share] .b");
    await page.waitForFunction(() => document.querySelector('[data-kee-share="window"]')?.shadowRoot.querySelector("img, .bad"), null, { timeout: 9000 });
    const dl = await page.evaluate(async () => { const r = document.querySelector('[data-kee-share="window"]').shadowRoot, i = r.querySelector("img"); return { st: r.querySelector(".st").textContent, alt: i?.alt }; });
    console.log("share:", dl);
    assert.equal(dl.alt, "AREDONE, Mirage 13:9");
    await page.locator('[data-kee-share="window"] img').screenshot({ path: path.join(__dirname, "key-share.png") });
    spent("share card", 1);
    // The same page again within the day: nothing to ask.
    await go(`/matches/${MATCH}`, 2500);
    spent("match room again", 0);
  });
  await part("live", async () => {
    w.live = true;
    await go(`/matches/${MATCH.replace(/^0b/, "1b")}`, 4000);
    // The win and loss tiles lead with a range, for you and for a picked player (v8.1.3).
    const big = () => page.evaluate(() => { const r = [...document.querySelectorAll("[data-kee-box]")].map((x) => x.shadowRoot).find((x) => x?.querySelector(".tile .big")); return { big: [...r.querySelectorAll(".tile .big")].map((x) => x.textContent), foot: r.querySelector(".foot").textContent, tile: r.querySelector(".tile").innerText }; });
    const isRange = (g, re) => { console.log(g); g.big.forEach((x) => assert.match(x, /^[+−]\d+to[+−]\d+$/)); assert.match(g.foot, re); assert.doesNotMatch(g.tile, /Level|→/, "no resulting Elo or level"); };
    isRange(await big(), /^Your (usual|likely) HLTV/);
    await page.evaluate(() => { const r = [...document.querySelectorAll("[data-kee-box]")].map((x) => x.shadowRoot).find((x) => x?.querySelector(".pb")); r.querySelector(".pb[data-name=Hrdina]").click(); });
    await page.waitForTimeout(500);
    isRange(await big(), /^Hrdina's likely HLTV/);
    await shot("live");
    spent("live match", 2);
    w.live = false;
  });
  await part("profile", async () => {
    await go(`/players/${THEM}`, 4000);
    spent("profile", 2, new RegExp(`/players/${THEM}`));
    const got = Object.fromEntries(await Promise.all(["profile", "bestmap", "totalmatches", "consistency", "behaviour"].map(async (k) => [k, (await text(page, `[data-kee-${k}]`)).join(" ").slice(0, 160)])));
    console.log(got);
    assert.match(got.profile, /plays like/i);
    assert.match(got.bestmap, /Mirage/i);
    assert.ok(await page.evaluate(() => { const s = document.querySelector(".profile-identity-standing"); return s.getBoundingClientRect().top - s.previousElementSibling.getBoundingClientRect().bottom < 30; }), "no gaps in a stretched left card (v8.1.5)");
    assert.match(got.totalmatches, /147/);
    assert.match(got.totalmatches, /147 MATCHES Role Support Helps the team/, "the role and what it does (v8.2.6)");
    assert.ok(!got.consistency && !got.behaviour);
    await shot("profile");
    assert.equal(await page.locator("[data-kee-cmpbtn]").count(), 0, "Compare with me is gone (v8.1.7)");
    // The open map list lies over the card: nothing on the page moves (v8.1.7).
    const maps = () => page.evaluate(() => { const r = document.querySelector("[data-kee-bestmap]").shadowRoot; return { h: document.documentElement.scrollHeight, y: Math.round(r.host.closest("section").getBoundingClientRect().height), open: !r.querySelector(".pop").hidden, rows: r.querySelectorAll(".pop .lr").length }; });
    const shut = await maps(), tog = page.locator("[data-kee-bestmap] .tog");
    await tog.click();
    const open = await maps();
    console.log(shut, open);
    assert.ok(open.open && !shut.open && open.rows > 1 && open.h === shut.h && open.y === shut.y);
    await shot("maps");
    await page.keyboard.press("Escape");
    assert.ok(!(await maps()).open, "Esc closes it");
    await tog.click(); await page.mouse.click(5, 5);
    assert.ok(!(await maps()).open, "so does a click elsewhere");
  });
  await part("board", async () => {
    await go("/leaderboard", 3000);
    spent("leaderboard", 1);
    assert.equal(await page.locator('[data-kee-row="lb"]').count(), 0, "no Form column");
    await page.hover("a.leaderboard-player >> text=Kowal");
    await page.waitForTimeout(1200);
    assert.equal(await page.locator("[data-kee-hc]").count(), 0, "no hover cards (v8.2.1)");
    spent("resting on a name", 0);
  });
  await part("queue", async () => {
    // The streaks come from the API's streak_multiplier (v8.1.1), not from the games: yours counts 2 good wins, the API says x1.2.
    w.players[THEM] = { streak: { result: "loss", matches: 4 }, streak_multiplier: 0.7 };
    // Their profile was looked at just now. A quarter of an hour later that answer is too old for the party cards (v8.3.4).
    await page.evaluate((k) => { const e = window.__all("local")[k]; window.__set("local", { [k]: { ...e, t: e.t - 15 * 60e3 } }); }, `ka:/players/${THEM}`);
    await page.waitForTimeout(100);
    await go("/play", 5000);
    await shot("queue");
    spent("queue page", 3);
    const cards = await text(page, ".party-slots > div [data-kee-queue]");
    console.log("cards:", cards);
    assert.match(cards.join(" "), /form/i);
    const next = await text(page, '[data-kee-queue="fan"]');
    console.log("flags:", next);
    assert.match(next.join(" | "), /NEXT WIN \+20% ?ELO/i);
    assert.match(next.join(" | "), /NEXT WIN −30% ?ELO/i);
    assert.match(await page.evaluate(() => document.querySelector("[data-kee-session]").shadowRoot.querySelector(".wsb")?.textContent || ""), /Winstreak Elo bonus ×1\.2(?!\d)/i);
    // A game ends: your Elo changes on the page, then the API has it, then the XP.
    await page.evaluate(() => { const L = window.__all("local").sessionCache; window.__before = L.games.length; });
    w.elo = 1436; w.place = 52;
    w.games = [{ match_id: MATCH, result: "win", elo_change: 21, map: "de_mirage", kills: 24, deaths: 13, played_at: kit.iso(Date.now()) }, ...kit.player(kit.world(), ME).recent_matches.slice(0, 4)];
    w.xp = { level: 150, into: 170 };
    await page.evaluate(() => { const o = window.__all("local").sessionCache, g = { ...o.games[0], id: "x", pre: 1415, post: 1436, d: 21, win: true, tie: false, t: Date.now() }; window.__set("local", { sessionCache: { ...o, t: Date.now(), games: [g, ...o.games] } }); });
    await page.waitForTimeout(14000);
    const res = await page.evaluate(() => { const c = document.querySelector("[data-kee-queue=result]")?.shadowRoot.querySelector(".c"); return { text: c?.innerText.replace(/\s+/g, " "), r: window.__all("local").lastResult }; });
    console.log("result:", res);
    await shot("result");
    spent("after a game", 5);
    assert.equal(res.r.gt, 52); assert.equal(res.r.lb, "ok"); assert.equal(res.r.fs, "ok"); assert.equal(res.r.xs, "ok"); assert.equal(res.r.xp.gain, 450);
  });
  await part("bad", async () => {
    await go("/leaderboard", 300); sent.length = 0;
    // A key Karasu refuses: one try, then the page-only mode and its box.
    await page.evaluate(() => window.__set("local", { obsKey: "another-key-another-key" }));
    await go(`/players/${ME}`, 3000);
    const box = () => page.evaluate(() => { const h = document.querySelector("[data-kee-noapi]"); return h && { why: h.dataset.keeNoapi, text: h.shadowRoot.querySelector(".b").innerText }; });
    console.log(await box());
    assert.equal((await box()).why, "bad");
    spent("refused key", 2);
    await page.evaluate(() => { document.querySelector("[data-kee-noapi]").shadowRoot.querySelector(".go").click(); });
    assert.deepEqual(await page.evaluate(() => window.__msgs.at(-1)), { type: "kee-setup-open" });
    await page.evaluate(() => window.chrome.storage.local.remove("obsKey"));
    await page.waitForTimeout(300);
    assert.equal((await box()).why, "key");
    await shot("nokey");
    await go(`/matches/${MATCH}`, 2500);
    spent("no key", 0);
  });
  assert.deepEqual(t.errors, []);
  console.log("PASS");
  await t.browser.close();
})().catch((e) => { console.error("FAIL", e.message); process.exit(1); });
