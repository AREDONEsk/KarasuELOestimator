// v7.5.9: match room rows at the widths Windows display scaling gives (roster 500-640 CSS px), with everything
// on at once: FACEIT Elo, compact stats and the Role tile. FACEIT must stay on the Elo / FORM line in every row
// (it used to drop onto a line of its own, making the rows tall), and nothing may overlap.
// Usage: node test/render-room-narrow.js   (writes test/room-narrow-<width>.png)
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
const MATCH = "https://karasu.live/matches/ae894e7f-0000-4000-8000-000000000000";
const CSS = `
  body { background: #07070a; color: #e5e7eb; font-family: Oxanium, "Segoe UI", system-ui, sans-serif; margin: 0; padding: 0; width: auto; --foreground: 0 0% 98%; }
  .match-overview__team { container: roster / inline-size; margin: 0 0 16px; }
  .match-overview__roster { list-style: none; margin: 0; padding: 0; }
  .match-overview__player { display: grid; grid-template-columns: 34px minmax(0, 1fr) auto; align-items: center; column-gap: 8px; min-height: 62px; padding: 8px 6px 8px 8px; position: relative; border-top: 1px solid #222; }
  .match-overview__player::before { content: ""; width: 34px; height: 34px; border-radius: 8px; background: #333; grid-area: 1 / 1; }
  .match-overview__identity { grid-area: 1 / 2; min-width: 0; }
  .match-overview__name { align-items: center; display: flex; gap: 6px; min-width: 0; }
  .match-overview__meta { align-items: center; display: flex; flex-wrap: wrap; gap: 10px; margin-top: 5px; font-size: 12px; }
  .match-overview .match-overview__player-name { min-width: 0; }
  .match-overview__player-name { font-size: 12px; font-weight: 600; background: none; border: 0; padding: 0; color: inherit; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .match-overview__history { grid-column: 2 / -1; display: grid; grid-template-columns: repeat(4, 1fr); margin: 0; font-size: 11px; }
  .match-overview__history > div { display: flex; }
  .match-overview__history dd { margin: 0; font-size: 12px; font-weight: 700; }`;
let k = 0;
const team = (names) => ({ lineup_players: names.map((name) => { k++;
  return { party_id: null, player: { name, country: "SK", steam_id: String(k), faceit_elo: k === 5 ? null : 2100 + k * 100, faceit_skill_level: 10, faceit_nickname: name } }; }) });
const lineup = { matches_by_pk: { lineup_1: team(["rdo1337", "AREDONE", "Hrdina", "Killua", "Vlasticekk"]),
  lineup_2: team(["hidan", "Sannis Livisa enjoyer", "xBUGx", "Sevollta", "Torturak"]) } };
(async () => {
  const browser = await chromium.launch();
  const fails = [];
  for (const strip of [false, true]) {
    const page = await browser.newPage({ viewport: { width: 700, height: 900 }, deviceScaleFactor: 2 });
    require("./gq-split").install(page);
    await page.addInitScript((strip) => {
      const sync = { featFaceit: true, featHideWL: !strip, featMatches: true, rating: 1.02, ratingAuto: true, myElo: null, ratingLow: 0.52, ratingHigh: 1.41 };
      const area = (data) => ({ get: (d, cb) => cb({ ...d, ...Object.fromEntries(Object.keys(d).filter((k) => k in data).map((k) => [k, data[k]])) }), set: () => {} });
      window.chrome = { runtime: { id: "demo" }, storage: { sync: area(sync), local: area({}), onChanged: { addListener() {} } } };
    }, strip);
    // Karasu's 7-stat rows, and 4-digit Elo everywhere.
    const cell = (t, v) => `<div title="${t}"><dt>${t}</dt><dd>${v}</dd></div>`;
    const html = fs.readFileSync(path.join(__dirname, "match-finished.html"), "utf8")
      .replace(/<div title="K\/D">.*?<\/div>/g, cell("Matches", 147) + cell("Win rate", "47%") + cell("K/D", "1.20") + cell("ADR", 102))
      .replace('<li class="match-overview__player">', '<li class="match-overview__player is-mvp">')
      .replace(/<span>\d{3} <span>Elo/g, "<span>1,771 <span>Elo");
    await page.route("https://karasu.live/**", (r) => r.fulfill({ contentType: "text/html", body: html }));
    await page.route("https://api.karasu.live/**", (r) => {
      if (r.request().url().includes("/identity/progress/")) return r.fulfill({ contentType: "application/json", body: '{"level":120}' }); // XP brush on every name
      // Every badge at once on the name line (v7.6.1): Verified + PC checked for all.
      if (r.request().url().includes("/identity/badges/")) return r.fulfill({ contentType: "application/json", body: '[{"system_key":"verified","name":"Verified","description":""},{"system_key":"pc_checked","name":"PC","description":""}]' });
      const req = JSON.parse(r.request().postData() || "{}"), q = req.query || "", v = req.variables || {};
      let data = {};
      if (q.includes("matches_by_pk")) data = lineup;
      else if (q.includes("v_player_match_map_roles")) Object.keys(v).filter((x) => /^s\d+$/.test(x)).forEach((x) => {
        data["r" + x.slice(1)] = Array.from({ length: 30 }, (_, i) => ({ role: i < 16 ? "Entry" : "Support", rounds: 24 })); });
      r.fulfill({ contentType: "application/json", body: JSON.stringify({ data }) });
    });
    await page.route("**/*", (r) => (/karasu\.live/.test(r.request().url()) ? r.fallback() : r.abort()));
    page.on("pageerror", (e) => console.error("page error:", e.message));
    await page.goto(MATCH);
    await page.addStyleTag({ content: CSS });
    await page.addScriptTag({ path: path.join(__dirname, "..", "model.js") });
    await page.addScriptTag({ path: path.join(__dirname, "..", "content.js") });
    await page.locator('[data-kee-row="role"]').first().waitFor();
    for (const w of [480, 500, 516, 530, 560, 600, 640]) {
      await page.evaluate((w) => { document.querySelector(".match-overview").style.width = `${w}px`; window.dispatchEvent(new Event("resize")); }, w);
      await page.waitForTimeout(700);
      const rows = await page.evaluate(() => [...document.querySelectorAll(".match-overview__player")].map((li) => {
        const R = (s) => li.querySelector(s)?.getBoundingClientRect();
        const rank = R(".match-overview__rank"), fc = li.querySelector('[data-kee-row="fc"]'), f = fc.getBoundingClientRect(), form = R('[data-kee-row="form"]'), hist = R(".match-overview__history");
        // Name line: nothing past its end, no two parts on top of each other, nothing over FACEIT, the name still readable.
        const line = li.querySelector(".match-overview__name"), parts = [...line.children].map((c) => c.getBoundingClientRect()).filter((r) => r.width);
        const fb = fc.shadowRoot.querySelector(".fc").getBoundingClientRect();
        const nameBad = parts.some((r, i) => r.right > line.getBoundingClientRect().right + 1 || (parts[i + 1] && r.right > parts[i + 1].left + 1)
          || (r.right > fb.left + 1 && r.left < fb.right && r.bottom > fb.top + 2.5 && r.top < fb.bottom)) || line.querySelector(".match-overview__player-name").clientWidth < 24;
        return { nameBad, h: Math.round(li.getBoundingClientRect().height), own: fc.hasAttribute("data-wrap"), stacked: hist.top > rank.bottom - 2,
          gapForm: Math.round(f.left - form.right), gapTiles: Math.round(hist.left - f.right), spill: li.scrollWidth > li.clientWidth + 1 };
      }));
      const bad = rows.filter((r) => r.own || r.spill || r.nameBad || r.gapForm < 0 || (!r.stacked && r.gapTiles < 0));
      console.log(`${bad.length ? "FAIL" : "ok  "} strip ${strip ? "on " : "off"} roster ${w}px: heights ${[...new Set(rows.map((r) => r.h))]}, FACEIT on its own line in ${rows.filter((r) => r.own).length} rows, gap to FORM ${Math.min(...rows.map((r) => r.gapForm))}, to tiles ${Math.min(...rows.map((r) => r.gapTiles))}, bad name lines ${rows.filter((r) => r.nameBad).length}${rows[0].stacked ? " (tiles below)" : ""}`);
      if (bad.length) fails.push(w);
      if (!strip) await page.locator(".match-overview__team").first().screenshot({ path: path.join(__dirname, `room-narrow-${w}.png`) });
    }
    // The live room's team chat opens beside the teams after the rows are drawn: the columns get narrower (and
    // wider again when it closes) with no window resize and no change inside the rows.
    for (const w of [640, 500, 640, 516, 560]) {
      await page.evaluate((w) => { document.querySelector(".match-overview").style.width = `${w}px`; }, w);
      await page.waitForTimeout(400);
      const r = await page.evaluate(() => { const lis = [...document.querySelectorAll(".match-overview__player")];
        return { own: lis.filter((li) => { const f = li.querySelector('[data-kee-row="fc"]').getBoundingClientRect(), k = li.querySelector('[data-kee-row="form"]').getBoundingClientRect(); return f.left < k.right || f.top > k.bottom - 6; }).length,
          tight: document.querySelectorAll("[data-kee-tight]").length, h: [...new Set(lis.map((li) => Math.round(li.getBoundingClientRect().height)))] }; });
      const ok = !r.own && (w < 620 || !r.tight);
      console.log(`${ok ? "ok  " : "FAIL"} strip ${strip ? "on " : "off"} chat resizes the roster to ${w}px: heights ${r.h}, FACEIT on its own line in ${r.own} rows, teams without the word FORM ${r.tight}`);
      if (!ok) fails.push(`chat ${w}`);
    }
    await page.close();
  }
  await browser.close();
  process.exit(fails.length ? 1 : 0);
})();
