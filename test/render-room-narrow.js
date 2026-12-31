// v7.5.9: match room rows at the widths Windows display scaling gives (roster 320-900 CSS px), with everything
// on at once: FORM Elo, compact stats and the Role tile. FORM must stay on the Elo / FORM line in every row
// (it used to drop onto a line of its own, making the rows tall), and nothing may overlap.
// Usage: node test/render-room-narrow.js   (writes test/room-narrow-<width>.png)
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
const MATCH = "https://karasu.live/matches/ae894e7f-0000-4000-8000-000000000000";
// Karasu's own rules for these rows, read from karasu.live on 2026-12-24 (layout only).
const CSS = `
  body { background: #07070a; color: #e5e7eb; font-family: Oxanium, "Segoe UI", system-ui, sans-serif; margin: 0; padding: 0; width: auto; --foreground: 0 0% 98%; }
  .match-overview__team { container: roster / inline-size; margin: 0 0 16px; min-width: 0; overflow: hidden; border: 1px solid #222; border-radius: 10px; }
  .match-overview__roster { list-style: none; margin: 0; padding: 3px 6px; }
  .match-overview__player { align-items: center; display: flex; gap: 10px; min-height: 62px; min-width: 0; padding: 8px 6px 8px 8px; position: relative; border-top: 1px solid #222; }
  .match-overview__player > .av { background: #333; border-radius: 8px; flex-shrink: 0; height: 36px; width: 36px; }
  .match-overview__identity { flex: 1 1 0%; min-width: 0; }
  .match-overview__name { align-items: center; display: flex; gap: 6px; min-width: 0; }
  .match-overview__meta { align-items: center; display: flex; flex-wrap: wrap; gap: 10px; margin-top: 5px; }
  .match-overview__player-name { font-size: 12px; font-weight: 600; background: none; border: 0; padding: 0; color: inherit; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .match-overview__rank { flex-shrink: 0; font-size: 11px; }
  .match-overview__form { display: inline-flex; gap: 3px; background: none; border: 0; }
  .match-overview__form > span { display: grid; font-size: 9px; height: 15px; place-items: center; width: 14px; }
  .match-overview__history { margin: 0; display: grid; flex-shrink: 0; font-size: 12px; gap: 10px; grid-template-columns: repeat(7, minmax(34px, max-content)); line-height: 1.4; text-align: end; }
  .match-overview__history div { white-space: nowrap; }
  .match-overview__history dt { display: flex; font-size: 10px; justify-content: flex-end; margin-bottom: 2px; }
  .match-overview__history dd { margin: 0; font-weight: 600; }
  .match-overview__rating { padding-inline: 7px; }
  .match-overview__markers { align-items: center; display: flex; flex-shrink: 0; gap: 4px; order: 9; }
  .match-overview__ready { align-items: center; color: #4ade80; display: inline-flex; font-size: 11px; gap: 5px; }
  .match-overview__ready svg { height: 14px; width: 14px; }
  @container roster (max-width: 719px) {
    .match-overview__markers { grid-area: 1 / 3; }
    .match-overview__player { display: grid; gap: 4px 9px; grid-template-columns: 36px minmax(0, 1fr) auto; padding-block: 7px; }
    .match-overview__player > .av { grid-area: 1 / 1; }
    .match-overview__identity { grid-area: 1 / 2; }
    .match-overview__history { font-size: 11px; gap: 6px; grid-area: 2 / 1 / auto / -1; grid-template-columns: repeat(4, minmax(0, 1fr)); text-align: start; }
    .match-overview__history > div { align-items: baseline; display: flex; flex-wrap: wrap; gap: 3px; justify-content: space-between; min-width: 0; padding-inline: 4px; }
    .match-overview__history dt { justify-content: flex-start; margin: 0; }
    .match-overview__meta { gap: 8px; margin-top: 3px; }
  }`;
let k = 0;
const team = (names) => ({ lineup_players: names.map((name) => { k++;
  return { party_id: null, player: { name, country: "SK", steam_id: String(k), faceit_elo: k === 5 ? null : 2100 + k * 100, faceit_skill_level: 10, faceit_nickname: name } }; }) });
const lineup = { matches_by_pk: { lineup_1: team(["rdo1337", "AREDONE", "Hrdina", "Killua", "Vlasticekk"]),
  lineup_2: team(["hidan", "Sannis Livisa enjoyer", "xBUGx", "Sevollta", "Torturak"]) } };
(async () => {
  const browser = await chromium.launch();
  const fails = [];
  for (const strip of process.env.STRIP ? [process.env.STRIP === "1"] : [false, true]) {
    const page = await browser.newPage({ viewport: { width: 960, height: 900 }, deviceScaleFactor: 2 });
    await require("./kit").shim(page);
    await page.addInitScript((strip) => {
      const sync = { featFaceit: true, featHideWL: !strip, featMatches: true, rating: 1.02, ratingAuto: true, myElo: null, ratingLow: 0.52, ratingHigh: 1.41 };
      const area = (data) => ({ get: (d, cb) => cb({ ...d, ...Object.fromEntries(Object.keys(d).filter((k) => k in data).map((k) => [k, data[k]])) }), set: () => {} });
      const faceit = (m, cb) => cb?.(m.type === "kee-faceit" ? { got: Object.fromEntries(m.ids.map((s, i) => [s, i === 4 ? { none: true } : { elo: 2100 + i * 150, lvl: 10, nick: "" }])) } : {});
      window.chrome = { runtime: { id: "demo", sendMessage: faceit }, storage: { sync: area(sync), local: area({}), onChanged: { addListener() {} } } };
    }, strip);
    // Karasu's 7-stat rows, and 4-digit Elo everywhere.
    const cell = (t, v) => `<div title="${t}"><dt>${t}</dt><dd>${v}</dd></div>`;
    const html = fs.readFileSync(path.join(__dirname, "match-finished.html"), "utf8")
      .replace(/<div title="K\/D">.*?<\/div>/g, cell("Matches", 147) + cell("Win rate", "47%") + cell("K/D", "1.20") + cell("ADR", 102))
      .replace(/(<li class="match-overview__player">)/g, '$1<span class="av"></span><div class="match-overview__markers"><span class="match-overview__ready"><svg viewBox="0 0 24 24"><path d="M4 12l6 6L20 6" fill="none" stroke="currentColor" stroke-width="3"/></svg>Ready</span></div>')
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
    for (const w of [320, 360, 400, 440, 480, 500, 516, 530, 560, 600, 640, 680, 719, 740, 900]) {
      await page.evaluate((w) => { document.querySelector(".match-overview").style.width = `${w}px`; window.dispatchEvent(new Event("resize")); }, w);
      await page.waitForTimeout(700);
      const rows = await page.evaluate(() => [...document.querySelectorAll(".match-overview__player")].map((li) => {
        const R = (s) => li.querySelector(s)?.getBoundingClientRect();
        const rank = R(".match-overview__rank"), fc = li.querySelector('[data-kee-row="form"]'), f = fc.getBoundingClientRect(), form = R('[data-kee-row="form"]'), hist = R(".match-overview__history");
        // Name line: nothing past its end, no two parts on top of each other, nothing over FORM, the name still readable.
        const line = li.querySelector(".match-overview__name"), parts = [...line.children].map((c) => c.getBoundingClientRect()).filter((r) => r.width);
        const fb = f;
        const nameBad = parts.some((r, i) => r.right > line.getBoundingClientRect().right + 1 || (parts[i + 1] && r.right > parts[i + 1].left + 1)
          || (r.right > fb.left + 1 && r.left < fb.right && r.bottom > fb.top + 2.5 && r.top < fb.bottom)) || line.querySelector(".match-overview__player-name").clientWidth < 24;
        // Karasu's "Ready" mark (before the match starts) never lands on the stat tiles or FORM.
        const mk = R(".match-overview__markers"), hit = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
        const av = R(".av"), inAv = mk.left >= av.left - 1 && mk.right <= av.right + 1 && mk.top >= av.top - 1 && mk.bottom <= av.bottom + 1; // v7.6.8: inside the avatar
        // FACEIT (v9.0.2): on every row, inside it, clear of the name, FORM and the tiles.
        const fe = li.querySelector('[data-kee-row="fc"]'), fr = fe?.getBoundingClientRect(), last = parts[parts.length - 1];
        const fcBad = !fr || fr.right > li.getBoundingClientRect().right || hit(fr, f) || hit(fr, hist) || hit(fr, last), fcOwn = !!fe?.hasAttribute("data-wrap");
        return { fcBad, fcOwn, nameBad: nameBad || !inAv || hit(mk, hist) || hit(mk, f), h: Math.round(li.getBoundingClientRect().height), own: fc.hasAttribute("data-wrap"), stacked: hist.top > rank.bottom - 2,
          gapForm: Math.round(f.left - rank.right), gapTiles: Math.round(hist.left - f.right), spill: li.scrollWidth > li.clientWidth + 1 };
      }));
      const bad = rows.filter((r) => r.own || r.fcBad || r.spill || r.nameBad || r.gapForm < 0 || (!r.stacked && r.gapTiles < 0));
      console.log(`FACEIT bad ${rows.filter((r) => r.fcBad).length}, wrapped ${rows.filter((r) => r.fcOwn).length} ${bad.length ? "FAIL" : "ok  "} strip ${strip ? "on " : "off"} roster ${w}px: heights ${[...new Set(rows.map((r) => r.h))]}, FORM on its own line in ${rows.filter((r) => r.own).length} rows, gap to Elo ${Math.min(...rows.map((r) => r.gapForm))}, to tiles ${Math.min(...rows.map((r) => r.gapTiles))}, overlaps ${rows.filter((r) => r.nameBad).length}${rows[0].stacked ? " (tiles below)" : ""}`);
      if (bad.length) fails.push(w);
      if (!strip) await page.locator(".match-overview__team").first().screenshot({ path: path.join(__dirname, `room-narrow-${w}.png`) });
    }
    // The live room's team chat opens beside the teams after the rows are drawn: the columns get narrower (and
    // wider again when it closes) with no window resize and no change inside the rows.
    for (const w of [640, 500, 640, 516, 560]) {
      await page.evaluate((w) => { document.querySelector(".match-overview").style.width = `${w}px`; }, w);
      await page.waitForTimeout(400);
      const r = await page.evaluate(() => { const lis = [...document.querySelectorAll(".match-overview__player")];
        return { own: lis.filter((li) => { const f = li.querySelector('[data-kee-row="form"]').getBoundingClientRect(), k = li.querySelector('.match-overview__rank').getBoundingClientRect(); return f.left < k.right || f.top > k.bottom - 6; }).length,
          tight: document.querySelectorAll("[data-kee-tight]").length, h: [...new Set(lis.map((li) => Math.round(li.getBoundingClientRect().height)))] }; });
      const ok = !r.own && (w < 620 || !r.tight);
      console.log(`${ok ? "ok  " : "FAIL"} strip ${strip ? "on " : "off"} chat resizes the roster to ${w}px: heights ${r.h}, FORM on its own line in ${r.own} rows, teams without the word FORM ${r.tight}`);
      if (!ok) fails.push(`chat ${w}`);
    }
    await page.close();
  }
  await browser.close();
  process.exit(fails.length ? 1 : 0);
})();
