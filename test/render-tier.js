// Renders test/match-finished.html with Karasu's own "Strong form" icons added, then checks they are hidden,
// our Strong form / Overperforming pill sits last on the name line and no chevrons remain next to FORM.
// Also checks the gold MVP pill (rounds-weighted match HLTV) sits before the tier pill (v3.2.1), and the "Matches N" count inside the last-5 strip (v3.2.7).
// Usage: node test/render-tier.js
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
const MATCH = "https://karasu.live/matches/ae894e7f-0000-4000-8000-000000000000";
const KARASU_CSS = `
  body { background: #07070a; color: #e5e7eb; font-family: system-ui, sans-serif; margin: 0; }
  .match-overview { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; padding: 16px; }
  .match-overview__roster { list-style: none; margin: 0; padding: 0; }
  .match-overview__player { align-items: center; display: flex; gap: 10px; min-height: 62px; padding: 8px 6px 8px 8px; position: relative; border-top: 1px solid #222; }
  .match-overview__identity { flex: 1 1 0%; min-width: 0; }
  .match-overview__name { align-items: center; display: flex; gap: 6px; min-width: 0; }
  .match-overview__meta { align-items: center; display: flex; flex-wrap: wrap; gap: 10px; margin-top: 5px; font-size: 12px; }
  .match-overview__form { border-radius: 4px; display: inline-flex; gap: 3px; min-height: 44px; align-items: center; background: none; border: 0; padding: 0; }
  .match-overview__form > span { background: #222; border-radius: 3px; color: #999; display: grid; font-size: 8px; font-weight: 700; height: 15px; place-items: center; width: 14px; }
  .match-overview__form > .is-win { background: #0f2a18; color: #4ade80; }
  .match-overview__form > .is-loss { box-shadow: inset 0 -2px #ef4444; }
  .match-overview__player-name { font-size: 12px; font-weight: 600; background: none; border: 0; color: inherit; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .match-overview__history { display: flex; gap: 14px; margin: 0; font-size: 11px; }
  .match-overview__history dd { margin: 0; font-size: 14px; font-weight: 700; }
  .pill { font-size: 10px; padding: 2px 6px; border-radius: 5px; background: #2a1e0b; color: #f59e0b; }`;
const FC = [[1916, 9], [730, 2], [null, null], [1386, 7], [2159, 10], [872, 3], [1141, 5], [1618, 8], [1748, 8], [1001, 4]];
let k = 0;
const team = (names) => ({ lineup_players: names.map((name) => { const [e, l] = FC[k++];
  return { party_id: null, player: { name, country: "SK", steam_id: String(k), faceit_elo: e, faceit_skill_level: l, faceit_nickname: e ? name + "_fc" : null } }; }) });
const lineup = { data: { matches_by_pk: {
  lineup_1: team(["rdo1337", "AREDONE", "Hrdina", "Killua", "Vlasticekk"]),
  lineup_2: team(["hidan", "Sannis Livisa enjoyer", "xBUGx", "Sevollta", "Torturak"]) } } };
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1500, height: 900 }, deviceScaleFactor: 1 });
  require("./gq-split").install(page);
  await page.addInitScript(() => {
    const sync = { featFaceit: true, featHideWL: false, rating: 1.02, ratingAuto: true, myElo: null, ratingLow: 0.52, ratingHigh: 1.41 };
    const area = (data) => ({ get: (d, cb) => cb({ ...d, ...Object.fromEntries(Object.keys(d).filter((k) => k in data).map((k) => [k, data[k]])) }), set: () => {} });
    window.chrome = { runtime: { id: "demo" }, storage: { sync: area(sync), local: area({}), onChanged: { addListener() {} } } };
  });
  await page.route("https://karasu.live/**", (r) => r.fulfill({ contentType: "text/html", body: fs.readFileSync(path.join(__dirname, "match-finished.html")) }));
  await page.route("https://api.karasu.live/**", (r) => {
    const body = r.request().postData() || "";
    r.fulfill({ contentType: "application/json", body: JSON.stringify(body.includes("matches_by_pk") ? lineup
      : body.includes("match_id: { _eq: $m }") ? { data: { v_player_match_map_hltv: [{ steam_id: "1", hltv_rating: "1.71", rounds_played: 20 }, { steam_id: "1", hltv_rating: "1.50", rounds_played: 10 }] } }
      : body.includes("total_matches") ? { data: { players: JSON.parse(r.request().postData()).variables.s.map((id) => ({ steam_id: id, total_matches: 100 + Number(id) * 17 })) } }
      : { data: {} }) });
  });
  await page.route("**/*", (r) => (/karasu\.live/.test(r.request().url()) ? r.fallback() : r.abort()));
  page.on("pageerror", (e) => console.error("page error:", e.message));
  await page.goto(MATCH);
  await page.addStyleTag({ content: KARASU_CSS });
  await page.evaluate(() => document.querySelectorAll(".match-overview__form").forEach((f, i) => {
    if (!f.parentElement.matches('span[style*="contents"]')) { const w = document.createElement("span"); w.style.display = "contents"; f.replaceWith(w); w.append(f); }
    f.innerHTML = [..."LWWWWWWLWLWWW"].slice(i % 4, i % 4 + (i === 2 ? 3 : 5)).map((c) => `<span class="${c === "W" ? "is-win" : "is-loss"}">${c}</span>`).join("");
    const nm = f.closest("li").querySelector(".match-overview__name");
    nm.insertAdjacentHTML("beforeend", '<span style="display:contents"><button class="match-overview__badge is-strong" style="width:22px;height:20px;background:#0b2a3a" aria-label="Strong form">↗</button></span>');
    if (i === 0) f.closest("li").classList.add("is-mvp");
    if (i === 0) nm.insertAdjacentHTML("beforeend", '<span style="display:contents"><button class="match-overview__badge is-mvp">MVP</button></span>');
    // Rating bumps so both tiers show up (v5.6.7: tiers are by level now; 1.47 at ~830 Elo is Overperforming).
    const dd = f.closest("li").querySelector(".match-overview__rating dd"); if (dd && i === 1) dd.textContent = "1.47"; if (dd && i === 6) dd.textContent = "1.40";
    if (i % 3 === 0) f.closest("li").querySelector(".match-overview__name").insertAdjacentHTML("beforeend", '<span class="pill">MVP</span>');
  }));
  await page.addScriptTag({ path: path.join(__dirname, "..", "model.js") });
  await page.addScriptTag({ path: path.join(__dirname, "..", "content.js") });
  await page.locator('[data-kee-row="form"]').first().waitFor();
  await page.waitForTimeout(1500);
  const res = await page.evaluate(() => [...document.querySelectorAll(".match-overview__player")].map((li) => {
    const t = li.querySelector('[data-kee-row="tier"]');
    return { name: li.querySelector(".match-overview__player-name").textContent.trim(),
      mvp: li.querySelector('[data-kee-row="mvp"]')?.shadowRoot.querySelector(".m").textContent || "",
      mvpBeforeTier: !li.querySelector('[data-kee-row="mvp"]') || li.querySelector('[data-kee-row="mvp"]').nextElementSibling === t,
      tier: t?.shadowRoot.querySelector(".lbl").textContent || "", last: !!t && !t.nextElementSibling,
      total: li.querySelector(".match-overview__form kee-total")?.shadowRoot.querySelector(".n").textContent || "",
      karasuHidden: getComputedStyle(li.querySelector(".is-strong")).display === "none",
      chevrons: !!li.querySelector('[data-kee-row="form"]')?.shadowRoot.querySelector(".hotv") };
  }));
  console.table(res);
  const bad = res.filter((r) => !r.karasuHidden || r.chevrons || !r.mvpBeforeTier || (r.tier && !r.last));
  await page.screenshot({ path: path.join(__dirname, "tier.png") });
  // HOVER=ultra: also save the Unstoppable pill opened by hover (tier-hover.png).
  if (process.env.HOVER === "ultra") {
    const host = page.locator('[data-kee-row="tier"]').filter({ has: page.locator(".ultra") }).first();
    await host.hover(); await page.waitForTimeout(400);
    await host.locator("xpath=ancestor::li[1]").screenshot({ path: path.join(__dirname, "tier-hover.png") });
  }
  await browser.close();
  if (bad.length || !res.some((r) => r.tier === "Overperforming") || !res.some((r) => r.tier === "Strong form") || res[0].mvp !== "MVP1.64" || res[0].total !== "Matches117") { console.error("FAIL"); process.exit(1); }
  console.log("OK");
})();
