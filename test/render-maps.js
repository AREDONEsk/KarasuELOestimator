// Renders the match panel's map-records strip on test/match-finished.html with the stats API stubbed,
// and saves test/maps.png (map picked: chips and win chance use map HLTV) or test/maps-veto.png
// (numbers on a copy of Karasu's veto cards). Map pictures are not loaded here. Usage: node test/render-maps.js [veto]
const { chromium } = require("playwright");
const path = require("path");
const veto = process.argv[2] === "veto";
const POOL = ["de_ancient", "de_anubis", "de_inferno", "de_mirage", "de_nuke", "de_dust2", "de_cache", "de_train", "de_cbble"];
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1140, height: 1300 }, deviceScaleFactor: 2 });
  await page.addInitScript(([veto, POOL]) => {
    window.__keeLegacyTest = true;
    const sync = { featLegacy: true, on: true, rating: 1.02, ratingAuto: true, myElo: null, ratingLow: 0.52, ratingHigh: 1.41 };
    const area = (data) => ({ get: (d, cb) => cb({ ...d, ...Object.fromEntries(Object.keys(d).filter((k) => k in data).map((k) => [k, data[k]])) }), set: () => {} });
    window.chrome = { runtime: { id: "demo" }, storage: { sync: area(sync), local: area({}), onChanged: { addListener() {} } } };
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const json = (data) => new Response(JSON.stringify({ data }), { headers: { "content-type": "application/json" } });
    const names = () => [...document.querySelectorAll("article.match-overview__team")].map((c) =>
      [...c.querySelectorAll(".match-overview__player-name")].map((b) => b.textContent.trim()));
    const lp = (ns, off) => ({ lineup_players: ns.map((n, i) => ({ party_id: null, player: { name: n, country: "SK", steam_id: String(off + i) } })) });
    const state = veto
      ? { match_maps: [], map_veto_picks: ["de_cbble", "de_train", "de_cache", "de_nuke"].map((n) => ({ type: "Ban", map: { name: n } })),
          options: { map_pool: { maps: POOL.map((n) => ({ name: n, label: n === "de_train" ? "OG Train" : null })) } } }
      : { match_maps: [{ map: { name: "de_mirage", label: null } }], map_veto_picks: [], options: { map_pool: { maps: [] } } };
    window.fetch = async (url, opt) => {
      const q = JSON.parse(opt.body).query;
      const [a, b] = names();
      if (q.includes("lineup_1")) return json({ matches_by_pk: { lineup_1: lp(a, 100), lineup_2: lp(b, 200) } });
      if (q.includes("v_player_map_wins")) {
        const w = [], l = [], h = [];
        for (const s of [100, 101, 102, 103, 104, 200, 201, 202, 203, 204]) for (const m of POOL) {
          const n = s === 104 && m === "de_mirage" ? 0 : Math.floor(rnd() * 14);
          const p = 0.3 + rnd() * 0.4;
          for (let i = 0; i < n; i++) {
            (rnd() < p ? w : l).push({ steam_id: s, map: { name: m } });
            h.push({ steam_id: s, hltv_rating: (0.7 + rnd() * 0.7).toFixed(2), match_map: { map: { name: m } } });
          }
        }
        return json({ w, l, h, s: state });
      }
      return json({ s: state, v_player_match_map_hltv: [] });
    };
  }, [veto, POOL]);
  page.on("pageerror", (e) => console.error("page error:", e.message));
  // Serve the fixture at a real match address, so the script finds the match ID.
  const url = "https://karasu.live/matches/0b516974-f452-4d2d-8a32-0bdae9993bf9";
  await page.route("https://karasu.live/**", (r) => (r.request().resourceType() === "document"
    ? r.fulfill({ path: path.join(__dirname, "match-finished.html"), contentType: "text/html" }) : r.abort()));
  await page.goto(url);
  if (veto) await page.evaluate((POOL) => {
    // A copy of Karasu's veto grid (MapSelector): 4 maps banned, 5 left.
    const banned = ["de_cbble", "de_train", "de_cache", "de_nuke"];
    const css = `.veto-map-grid{display:grid;gap:6px;grid-template-columns:repeat(8,minmax(0,1fr));width:760px;margin:12px 0}
      .veto-map{aspect-ratio:16/10;background:#1a1c22;border-radius:8px;overflow:hidden;position:relative;border:0;padding:0}
      .veto-map__shade{background:linear-gradient(0deg,#000000eb,#00000040 65%,#00000014);inset:0;position:absolute}
      .veto-map__label{display:flex;flex-direction:column;inset:auto 0 0;line-height:1.2;padding:0 8px 7px;position:absolute;text-align:left}
      .veto-map__name{color:#fff;font:650 11.5px system-ui} .veto-map.is-ban .veto-map__name{color:#777;text-decoration:line-through}
      .veto-map__tag{position:absolute;left:5px;top:5px;background:#000000b3;color:#999;font:700 9.5px system-ui;padding:1px 5px;border-radius:3px;text-transform:uppercase}`;
    const style = document.createElement("style"); style.textContent = css; document.head.append(style);
    const grid = document.createElement("div"); grid.className = "veto-map-grid";
    POOL.forEach((m, i) => {
      const b = document.createElement("button"); b.className = "veto-map" + (banned.includes(m) ? " is-used is-ban" : "");
      const label = m === "de_train" ? "OG Train" : m.replace(/^de_/, "").replace(/^./, (c) => c.toUpperCase());
      b.innerHTML = `<img class="veto-map__img" src="/_ipx/s_240x135/img/maps/screenshots/${m}.webp" alt="" style="display:none"><span class="veto-map__shade"></span>`
        + (banned.includes(m) ? `<span class="veto-map__tag"><b>${banned.indexOf(m) + 1}</b> Banned</span>` : "")
        + `<span class="veto-map__label"><span class="veto-map__name">${label}</span></span>`;
      grid.append(b);
    });
    document.querySelector("section.match-overview").before(grid);
  }, POOL);
  await page.addScriptTag({ path: path.join(__dirname, "..", "model.js") });
  await page.addScriptTag({ path: path.join(__dirname, "..", "content.js") });
  const box = page.locator("[data-kee-box]");
  await box.waitFor();
  // Veto: the map tiles appear under the cards. Map picked: the cards switch to map HLTV instead.
  await page.waitForFunction((veto) => { const r = document.querySelector("[data-kee-box]")?.shadowRoot;
    return veto ? document.querySelectorAll("[data-kee-veto]").length === 5 : /form/.test(r?.querySelector(".sub")?.textContent || "") && /Mirage/.test(r.querySelector(".sub").textContent); }, veto, { timeout: 5000 });
  await page.waitForTimeout(600);
  console.log(await page.evaluate((veto) => { const r = document.querySelector("[data-kee-box]").shadowRoot;
    return veto ? [...document.querySelectorAll("button.veto-map")].map((b) => b.querySelector(".veto-map__name").textContent + ": "
      + (b.querySelector("[data-kee-veto]")?.shadowRoot.textContent.replace(/\s+/g, " ").replace(/:host[\s\S]*?}\s*}/, "").trim().slice(-40) || "–")).join("\n")
      + "\nstrip: " + !!r.querySelector(".maps") : [...r.querySelectorAll(".card")].map((c) => c.querySelector(".pct").textContent + " " + c.querySelector(".sub").textContent
      + " | " + [...c.querySelectorAll(".chip .ht")].map((x) => x.textContent).join(", ")).join("\n") + "\nstrip: " + !!r.querySelector(".maps"); }, veto));
  await (veto ? page.locator(".veto-map-grid") : box).screenshot({ path: path.join(__dirname, veto ? "maps-veto.png" : "maps.png") });
  await browser.close();
})();
