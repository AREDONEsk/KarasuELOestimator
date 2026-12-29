// Share card (v7.4.2, Miroslav's pick "2A"): a picture of a finished match, made in the browser and copied with one
// click, to paste into Discord. Your flag in your level colour on the left (avatar, name, level, Elo, Elo gained),
// the score and your team's table on the right. "Share card" buttons: above the match overview of your own finished
// matches, and SHARE on the queue page's Last match strip (content.js calls KeeShare.open).
// Colours are the extension's: HLTV in the shared tiers (gold 1.60+, cyan 1.85+), the Elo gain in gold when the win
// got Karasu's win-streak bonus. Drawn on a canvas; nothing is uploaded anywhere.
(() => {
  "use strict";
  const ATTR = "data-kee-share", API = "https://api.karasu.live/v1/graphql", M = globalThis.KarasuEloModel;
  const W = 1200, SCALE = 2, BG = "#0a0c10", MUT = "#a3a7b0", UP = "#4ade80", DOWN = "#f87171";
  const FONT = 'Oxanium, "Segoe UI", Inter, system-ui, sans-serif';
  const alive = () => { try { return !!chrome.runtime?.id; } catch { return false; } };
  const h = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt !== undefined) e.textContent = txt; return e; };
  let mySteam = null;
  const me = () => { try { const id = JSON.parse(localStorage.getItem("karasu:me") || "null")?.steam_id; if (id) return String(id); } catch { /* fall back to the saved one */ } return mySteam; };
  const pageMatch = () => location.pathname.match(/\/matches\/([0-9a-f]{8}-[0-9a-f-]{27})/i)?.[1] || null;

  async function gql(query, variables) {
    const r = await fetch(API, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query, variables }) });
    const j = await r.json();
    if (!j?.data) throw new Error("no data");
    return j.data;
  }

  // ---------- the match ----------
  const say = (msg) => Object.assign(new Error(msg), { say: msg });
  const NOT_READY = "Karasu hasn't finished this match's stats yet. Try again in a minute.";
  // The Last match strip may know only your new Elo: your latest game must have ended on it.
  async function latestId(steam, elo) {
    const d = await gql(`query ($s: bigint!) { v_player_elo(where: { player_steam_id: { _eq: $s } }, order_by: { match_created_at: desc }, limit: 1) { match_id updated_elo } }`, { s: steam });
    const g = d.v_player_elo?.[0];
    if (!g || Number(g.updated_elo) !== elo) throw say(NOT_READY);
    return g.match_id;
  }
  async function load(id, steam) {
    const d = await gql(`query ($m: uuid!, $s: bigint!) {
      m: matches_by_pk(id: $m) { status winning_lineup_id lineup_1_id lineup_2_id
        match_maps(order_by: { order: asc }) { lineup_1_score lineup_2_score map { name label } }
        lineup_1 { lineup_players { steam_id player { name avatar_url custom_avatar_url } } }
        lineup_2 { lineup_players { steam_id player { name avatar_url custom_avatar_url } } } }
      h: v_player_match_map_hltv(where: { match_id: { _eq: $m } }) { steam_id hltv_rating adr kpr dpr apr rounds_played }
      e: v_player_elo(where: { match_id: { _eq: $m }, player_steam_id: { _eq: $s } }) { type match_result elo_change current_elo updated_elo performance_multiplier match_created_at } }`, { m: id, s: steam });
    const m = d.m;
    if (!m || m.status !== "Finished") throw say("The card is ready once the match has finished.");
    const mine = [1, 2].find((n) => m[`lineup_${n}`]?.lineup_players?.some((p) => String(p.steam_id) === steam));
    if (!mine) throw say("You didn't play in this match.");
    const maps = (m.match_maps || []).filter((x) => x.lineup_1_score || x.lineup_2_score);
    if (!maps.length || !d.h?.some((x) => String(x.steam_id) === steam)) throw say(NOT_READY);
    const pts = (x, n) => Number(x[`lineup_${n}_score`]) || 0, his = 3 - mine;
    // One map: its rounds. A series: maps won.
    const score = maps.length === 1 ? [pts(maps[0], mine), pts(maps[0], his)]
      : [maps.filter((x) => pts(x, mine) > pts(x, his)).length, maps.filter((x) => pts(x, his) > pts(x, mine)).length];
    const mapName = (x) => x.map?.label || (x.map?.name || "").replace(/^[a-z]+_/, "").replace(/^./, (c) => c.toUpperCase());
    const win = m.winning_lineup_id ? (m.winning_lineup_id === m[`lineup_${mine}_id`] ? 1 : -1) : Math.sign(score[0] - score[1]);
    const team = m[`lineup_${mine}`].lineup_players.filter((p) => p.steam_id != null).map((p) => {
      const rows = d.h.filter((x) => String(x.steam_id) === String(p.steam_id));
      const n = rows.reduce((a, x) => a + Number(x.rounds_played), 0);
      const sum = (k) => rows.reduce((a, x) => a + Number(x[k]) * Number(x.rounds_played), 0);
      return { steam: String(p.steam_id), name: p.player?.name || "Player", me: String(p.steam_id) === steam, av: p.player?.custom_avatar_url || p.player?.avatar_url || null,
        stats: n ? { k: Math.round(sum("kpr")), d: Math.round(sum("dpr")), a: Math.round(sum("apr")), adr: sum("adr") / n, r: Math.round((sum("hltv_rating") / n) * 100) / 100 } : null };
    }).sort((a, b) => (b.stats?.r ?? -1) - (a.stats?.r ?? -1));
    const e = d.e?.[0];
    const elo = e && Number.isFinite(Number(e.updated_elo ?? NaN)) ? { d: Number(e.elo_change), to: Number(e.updated_elo), gold: await bonusWin(e, steam) } : null;
    return { id, score, win, map: maps.length === 1 ? mapName(maps[0]) : `Best of ${maps.length > 3 || Math.max(...score) > 2 ? 5 : 3}`, team, me: team.find((p) => p.me), elo };
  }
  // Karasu's win-streak bonus: two or more Competitive wins in a row above the team's average going in, and above it
  // again in this win (the same rule as the gold Elo on profiles).
  async function bonusWin(e, steam) {
    if (e.type !== "Competitive" || e.match_result !== "win" || !(Number(e.performance_multiplier) >= 1)) return false;
    try {
      const d = await gql(`query ($s: bigint!, $t: timestamptz!) { v_player_elo(where: { player_steam_id: { _eq: $s }, match_created_at: { _lt: $t }, type: { _eq: "Competitive" } },
        order_by: { match_created_at: desc }, limit: 2) { match_result performance_multiplier } }`, { s: steam, t: e.match_created_at });
      const g = d.v_player_elo || [];
      return g.length === 2 && g.every((x) => x.match_result === "win" && Number(x.performance_multiplier) >= 1);
    } catch { return false; }
  }

  // ---------- the picture ----------
  async function picture(url) {
    if (!url) return null;
    try {
      const full = /^https:\/\//.test(url) ? url : `https://api.karasu.live/${url.replace(/^\//, "")}`;
      const r = await fetch(full, { credentials: "omit" });
      return r.ok ? await createImageBitmap(await r.blob()) : null;
    } catch { return null; } // no avatar: the initials are drawn instead
  }
  const LOGO = "data:image/png;base64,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";
  const logo = () => new Promise((done) => { const i = new Image(); i.onload = () => done(i); i.onerror = () => done(null); i.src = LOGO; });
  const rgbOf = (c) => c.match(/\d+/g).slice(0, 3).map(Number);
  const shade = (c, f, base = [10, 12, 16]) => `rgb(${rgbOf(c).map((v, i) => Math.round(v * f + base[i] * (1 - f))).join(",")})`;

  async function draw(data) {
    try { await Promise.all([600, 700, 800].map((w) => document.fonts.load(`${w} 40px Oxanium`))); } catch { /* the fallback font */ }
    const [av, mark] = await Promise.all([picture(data.me.av), logo()]);
    const rows = data.team.slice(0, 5), H = Math.max(560, 310 + rows.length * 66);
    const cv = document.createElement("canvas");
    cv.width = W * SCALE; cv.height = H * SCALE;
    const c = cv.getContext("2d");
    c.scale(SCALE, SCALE);
    c.fillStyle = BG; c.fillRect(0, 0, W, H);
    const font = (w, s) => { c.font = `${w} ${s}px ${FONT}`; };
    const text = (t, x, y, col, align = "left") => { c.fillStyle = col; c.textAlign = align; c.textBaseline = "alphabetic"; c.fillText(t, x, y); };
    const fit = (t, max) => { if (c.measureText(t).width <= max) return t; let g = [...t]; while (g.length > 1 && c.measureText(g.join("") + "…").width > max) g.pop(); return g.join("").trimEnd() + "…"; };
    // Shiny gold and Ultimate cyan, as in the extension's HLTV tiers; a gradient over the text's own width.
    const sheen = (kind, x0, x1) => {
      const g = c.createLinearGradient(x0, 0, x1, 0);
      (kind === "gold" ? [[0, "#fbbf24"], [0.5, "#fff7d6"], [1, "#fbbf24"]] : [[0, "#06b6d4"], [0.3, "#22d3ee"], [0.5, "#a5f3fc"], [0.7, "#22d3ee"], [1, "#06b6d4"]]).forEach(([p, col]) => g.addColorStop(p, col));
      return g;
    };
    const hltvCol = (r, x0, x1) => (r < 1 ? DOWN : r < 1.1 ? "#fb7a3c" : r < 1.25 ? "#ffffff" : r < 1.6 ? UP : sheen(r < 1.85 ? "gold" : "ult", x0, x1));

    // The flag, in your level's colour (grey-blue without an Elo, e.g. a mode that has none).
    const lv = data.elo ? M.level(data.elo.to) : null, lc = lv ? lv.color : "rgb(148,163,184)";
    const fx = 44, fw = 300, fh = H - 44, mid = fx + fw / 2, notch = fh * 0.12;
    const flag = (i, b) => { c.beginPath(); c.moveTo(fx + i, 0); c.lineTo(fx + fw - i, 0); c.lineTo(fx + fw - i, fh - b); c.lineTo(mid, fh - notch - i); c.lineTo(fx + i, fh - b); c.closePath(); };
    c.fillStyle = lc; flag(0, 0); c.fill();
    const fab = c.createLinearGradient(0, 0, 0, fh);
    fab.addColorStop(0, shade(lc, 0.42)); fab.addColorStop(0.55, shade(lc, 0.13)); fab.addColorStop(1, shade(lc, 0.02));
    c.fillStyle = BG; flag(7, 10); c.fill();
    c.fillStyle = fab; flag(7, 10); c.fill();
    const ay = 127, ar = 79;
    c.save(); c.beginPath(); c.arc(mid, ay, ar - 3, 0, 7); c.closePath(); c.fillStyle = "#23262e"; c.fill(); c.clip();
    if (av) { const s = Math.min(av.width, av.height); c.drawImage(av, (av.width - s) / 2, (av.height - s) / 2, s, s, mid - ar, ay - ar, ar * 2, ar * 2); }
    else { font(700, 56); text([...data.me.name].slice(0, 2).join("").toUpperCase(), mid, ay + 20, "#f4f4f5", "center"); }
    c.restore();
    c.beginPath(); c.arc(mid, ay, ar - 2.5, 0, 7); c.lineWidth = 5; c.strokeStyle = lc; c.stroke();
    let ns = 42; font(700, ns);
    while (ns > 26 && c.measureText(data.me.name).width > fw - 44) font(700, --ns);
    text(fit(data.me.name, fw - 44), mid, 264, "#f4f4f5", "center");
    if (data.elo) {
      font(700, 50);
      const n = data.elo.to.toLocaleString("en-US"), nw = c.measureText(n).width, hw = 49, x0 = mid - (hw + 14 + nw) / 2;
      c.save(); c.translate(x0, 298); c.scale(hw / 42, hw / 42);
      c.beginPath(); [[21, 2], [39, 12.5], [39, 33.5], [21, 44], [3, 33.5], [3, 12.5]].forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath();
      c.fillStyle = shade(lc, 0.2); c.fill(); c.lineWidth = 3; c.strokeStyle = lc; c.stroke();
      // The digit is centred on its ink, like hexSvg in content.js.
      font(700, 20); c.textAlign = "left"; c.textBaseline = "alphabetic";
      const t = lv.next ? lv.label.replace("Level ", "") : "★", b = c.measureText(t);
      c.fillStyle = lc; c.fillText(t, 21 + (b.actualBoundingBoxLeft - b.actualBoundingBoxRight) / 2, 23 + (b.actualBoundingBoxAscent - b.actualBoundingBoxDescent) / 2);
      c.restore();
      font(700, 50); text(n, x0 + hw + 14, 343, lc);
      const d = data.elo.d, t2 = `${d > 0 ? "+" : d < 0 ? "−" : ""}${Math.abs(d)} Elo`;
      font(700, 36);
      const w2 = c.measureText(t2).width;
      c.fillStyle = "rgba(4,6,8,.78)"; c.beginPath(); c.roundRect(mid - w2 / 2 - 22, 374, w2 + 44, 58, 10); c.fill();
      if (data.elo.gold) { c.lineWidth = 2; c.strokeStyle = "rgba(251,191,36,.55)"; c.stroke(); }
      text(t2, mid, 416, data.elo.gold ? sheen("gold", mid - w2 / 2, mid + w2 / 2) : d > 0 ? UP : d < 0 ? DOWN : "#f4f4f5", "center");
    }

    // Score, result, map.
    const L = 396, R = W - 56, tone = data.win > 0 ? UP : data.win < 0 ? DOWN : "#f4f4f5";
    font(700, 112);
    let x = L;
    text(String(data.score[0]), x, 132, tone); x += c.measureText(String(data.score[0])).width + 20;
    font(600, 112); text(":", x, 126, MUT); x += c.measureText(":").width + 20;
    font(700, 112); text(String(data.score[1]), x, 132, "#f4f4f5");
    font(700, 36); text(data.win > 0 ? "Win" : data.win < 0 ? "Loss" : "Draw", R, 86, tone, "right");
    font(600, 36); text(data.map, R, 131, "#f4f4f5", "right");

    // The team, best HLTV first, your row lit in your level's colour.
    const cols = [R - 270, R - 126, R];
    font(600, 25);
    text("Team", L, 206, MUT); ["K/D/A", "ADR", "HLTV"].forEach((t, i) => text(t, cols[i], 206, MUT, "right"));
    rows.forEach((p, i) => {
      const y = 220 + i * 66, base = y + 44;
      if (p.me) { c.fillStyle = shade(lc, 0.17); c.beginPath(); c.roundRect(L - 20, y, R - L + 40, 66, 10); c.fill(); }
      const col = p.me ? "#ffffff" : "#c9ccd3";
      font(p.me ? 700 : 600, 31);
      const s = p.stats;
      const kda = s ? `${s.k}/${s.d}/${s.a}` : "–";
      text(fit(p.name, cols[0] - L - c.measureText(kda).width - 24), L, base, col);
      text(kda, cols[0], base, col, "right");
      text(s ? s.adr.toFixed(1) : "–", cols[1], base, col, "right");
      const r = s ? s.r.toFixed(2) : "–";
      text(r, R, base, s ? hltvCol(s.r, R - c.measureText(r).width, R) : col, "right");
    });
    font(600, 24);
    text("Karasu ELO Estimator", R, H - 34, MUT, "right");
    if (mark) { c.beginPath(); const mx = R - c.measureText("Karasu ELO Estimator").width - 46, my = H - 59; c.save(); c.roundRect(mx, my, 34, 34, 8); c.clip(); c.drawImage(mark, mx, my, 34, 34); c.restore(); }
    return new Promise((ok, no) => cv.toBlob((b) => (b ? ok(b) : no(new Error("no picture"))), "image/png"));
  }

  // ---------- the window ----------
  const CSS = `
    :host { font-family: Oxanium, "Segoe UI", Inter, system-ui, sans-serif; }
    * { box-sizing: border-box; }
    button { font: inherit; cursor: pointer; }
    button:focus-visible { outline: 2px solid #67e8f9; outline-offset: 2px; }
    .bar { display: flex; justify-content: flex-end; margin: 0 0 10px; }
    .b { min-height: 36px; padding: 0 16px; border: 1px solid rgba(255,255,255,.16); border-radius: 6px; background: #11151d; color: #e7e7ea; font-size: 14px; font-weight: 600; }
    .b:hover { border-color: rgba(22,180,220,.8); }
    .b.pri { background: #16b4dc; border-color: #16b4dc; color: #041318; font-weight: 700; }
    .b.pri:hover { background: #3cc6e8; }
    .veil { position: fixed; inset: 0; z-index: 2147483000; display: grid; place-items: center; padding: 20px; background: rgba(0,0,0,.72); }
    .win { width: min(680px, 100%); max-height: 100%; overflow: auto; padding: 18px; border: 1px solid rgba(255,255,255,.12); border-radius: 12px; background: #0d1118; color: #e7e7ea; }
    .st { margin: 0 0 14px; min-height: 22px; font-size: 16px; font-weight: 600; line-height: 1.35; }
    .st.ok { color: #4ade80; } .st.bad { color: #f87171; }
    img { display: block; width: 100%; height: auto; border-radius: 10px; }
    .ph { aspect-ratio: 1200 / 640; border-radius: 10px; background: #151a23; }
    .act { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; margin-top: 14px; }`;
  const shell = (kind) => { const host = document.createElement("div"); host.setAttribute(ATTR, kind); const root = host.attachShadow({ mode: "open" }); root.append(Object.assign(document.createElement("style"), { textContent: CSS })); return { host, root }; };

  let win = null;
  function close() { if (!win) return; const w = win; win = null; if (w.url) URL.revokeObjectURL(w.url); removeEventListener("keydown", w.key, true); w.host.remove(); w.back?.focus?.(); }
  const copy = (blob) => navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);

  // Must run straight from the click: the browser only lets a click copy, so the clipboard gets the picture as a
  // promise and waits for it. ref: { id } or, from the Last match strip, { elo } (your Elo after the game).
  function open(ref) {
    close();
    const steam = me(), { host, root } = shell("window");
    const veil = h("div", "veil"), box = h("div", "win"), st = h("p", "st", "Making your card…"), ph = h("div", "ph"), act = h("div", "act");
    box.setAttribute("role", "dialog"); box.setAttribute("aria-modal", "true"); box.setAttribute("aria-label", "Share card");
    st.setAttribute("role", "status");
    const shut = h("button", "b", "Close");
    act.append(shut); box.append(st, ph, act); veil.append(box); root.append(veil);
    const w = (win = { host, url: null, back: document.activeElement, key: (e) => { if (e.key === "Escape") { e.stopPropagation(); close(); } } });
    shut.addEventListener("click", close);
    veil.addEventListener("click", (e) => { if (e.target === veil) close(); });
    addEventListener("keydown", w.key, true);
    document.body.append(host);
    shut.focus();
    const status = (t, cls = "") => { st.textContent = t; st.className = `st ${cls}`; };
    let data = null;
    const made = (async () => {
      if (!steam) throw say("Sign in to Karasu first, so the card knows which player is you.");
      data = await load(ref.id || (await latestId(steam, ref.elo)), steam);
      return draw(data);
    })();
    let copied;
    try { copied = copy(made); } catch (e) { copied = Promise.reject(e); }
    copied.catch(() => {}); // reported below, once the picture itself is there
    made.then(async (blob) => {
      if (win !== w) return;
      w.url = URL.createObjectURL(blob);
      const img = h("img"); img.src = w.url;
      img.alt = `${data.me.name}, ${data.map} ${data.score[0]}:${data.score[1]}`;
      ph.replaceWith(img);
      const done = () => status("Copied. Press Ctrl+V in Discord to paste it.", "ok");
      const fail = () => status("The browser didn't let the card be copied. Try Copy again, or save the picture.", "bad");
      const again = h("button", "b pri", "Copy again"), file = h("button", "b", "Save picture");
      again.addEventListener("click", () => { status("Copying…"); copy(blob).then(done, fail); });
      file.addEventListener("click", () => { const a = h("a"); a.href = w.url; a.download = `karasu-${data.map.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${data.score.join("-")}.png`; a.click(); });
      act.prepend(file, again);
      try { await copied; done(); } catch { fail(); }
    }).catch((e) => { if (win !== w) return; ph.remove(); status(e?.say || "Couldn't load this match from Karasu. Try again in a moment.", "bad"); });
  }

  // ---------- the button in your finished match rooms ----------
  const mine = new Map(); // match id -> true | false | null while asking
  async function check(id, steam) {
    const k = `${id}|${steam}`;
    if (mine.has(k)) return mine.get(k);
    mine.set(k, null);
    try {
      const d = await gql(`query ($m: uuid!) { matches_by_pk(id: $m) { status } v_player_match_map_hltv(where: { match_id: { _eq: $m } }) { steam_id } }`, { m: id });
      const rows = d.v_player_match_map_hltv || [], over = d.matches_by_pk?.status === "Finished";
      const ok = over && rows.some((x) => String(x.steam_id) === steam);
      mine.set(k, ok);
      // Still being played, or its stats aren't in yet: look again in a minute.
      // Someone else's finished match never becomes yours, so it's asked once.
      if (!ok && !(over && rows.length)) setTimeout(() => mine.delete(k), 60e3);
    } catch { setTimeout(() => mine.delete(k), 60e3); }
    return mine.get(k);
  }
  const finishedPage = () => { const s = document.querySelector(".match-room__panel-context"); return !s || /finished/i.test(s.textContent); };
  let btn = null;
  function tick() {
    if (!alive()) { clearInterval(timer); btn?.remove(); close(); return; }
    if (document.hidden) return;
    const id = pageMatch(), steam = me(), sec = id && document.querySelector("section.match-overview");
    if (!sec || !steam || globalThis.KeeNoApi?.on || !finishedPage()) { btn?.remove(); btn = null; return; }
    if (mine.get(`${id}|${steam}`) !== true) { btn?.remove(); btn = null; check(id, steam); return; }
    if (btn?.dataset.id === id && btn.isConnected && btn.parentElement === sec.parentElement) return;
    btn?.remove();
    const { host, root } = shell("button");
    host.dataset.id = id;
    const bar = h("div", "bar"), b = h("button", "b", "Share card");
    b.title = "Copies a picture of this match with your team's stats, to paste into Discord";
    b.addEventListener("click", () => open({ id }));
    bar.append(b); root.append(bar);
    const panel = sec.previousElementSibling?.hasAttribute("data-kee-box") ? sec.previousElementSibling : sec;
    panel.before(host);
    btn = host;
  }
  const timer = setInterval(tick, 1000);
  chrome.storage.sync.get({ mySteam: null }, (v) => { mySteam = v.mySteam ? String(v.mySteam) : null; tick(); });
  chrome.storage.onChanged.addListener((c, area) => { if (area === "sync" && c.mySteam) mySteam = c.mySteam.newValue ? String(c.mySteam.newValue) : null; });
  globalThis.KeeShare = { open };
})();
