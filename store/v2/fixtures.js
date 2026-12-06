// Karasu-like stand-in pages (match, leaderboard, profile) filled with the demo players, so the real
// content.js can decorate them for the store images. Styling imitates karasu.live; names are made up.
const D = require("./demo");
require("../../model.js");
const M = globalThis.KarasuEloModel; // level colours, as Karasu shows them
const steamOf = (name) => {
  const all = [...D.teams.flatMap((t) => t.players.map((p) => p.name)), ...D.board.map((b) => b[0]), ...D.queue.filter((p) => p.name).map((p) => p.name)];
  return String(76561198000000000n + BigInt(all.indexOf(name) + 1) * 7919n);
};
const fmt = (n) => n.toLocaleString("en-US");
const BASE = `
  * { box-sizing: border-box; }
  body { margin: 0; padding: 20px; background: #0b0c10; color: #e5e7eb; width: 1100px;
    font: 500 12px Oxanium, "Inter", "Segoe UI", sans-serif; }
  button { all: unset; cursor: pointer; }
  .side { position: fixed; left: 10px; bottom: 10px; width: 200px; }
  .side .min-w-0 { display: flex; gap: 6px; opacity: .01; }
`;
// Karasu's Dec 2026 7-stat row grid (Matches, Win rate, Rating, K/D/A, K/D, K/R, ADR); the extension's
// compact rows (featMatches) cut it back to Matches, Rating, ADR, Win rate on one line.
const matchesOf = (p) => 180 + ([...p.name].reduce((a, c) => a + c.charCodeAt(0), 0) * 7 + Math.round(p.elo / 3)) % 1400;
const adrOf = (p) => Math.max(52, 78 + (p.r - 1) * 95 + (p.name.length % 3) * 1.7);
const avatar = (p) => `<div class="av" style="background:linear-gradient(135deg, ${p.av}, #111)">${p.name[0]}</div>`;
const row = (p) => `
  <li class="match-overview__player">
    ${avatar(p)}
    <div class="match-overview__identity">
      <div class="match-overview__name"><button class="match-overview__player-name" type="button"><span><!---->${p.name}</span></button></div>
      <div class="match-overview__meta"><span class="match-overview__rank"><span>${fmt(p.elo)} <span>Elo</span></span></span>
        <span style="display:contents"><button class="match-overview__form">${[...p.form].map((c) => `<span class="${c === "W" ? "is-win" : "is-loss"}">${c}</span>`).join("")}</button></span></div>
    </div>
    <dl class="match-overview__history" aria-label="Based on ${p.games} completed matches">
      <div title="Matches"><dt>Matches</dt><dd>${fmt(matchesOf(p))}</dd></div>
      <div title="Win rate"><dt>Win rate</dt><dd>${p.wr}%</dd></div>
      <div class="match-overview__rating" title="Rating"><dt>Rating</dt><dd>${p.r.toFixed(2)}</dd></div>
      <div title="K/D/A"><dt>K/D/A</dt><dd>${Math.round(p.kills)}/${Math.round(p.kills / p.kd)}/4</dd></div>
      <div title="K/D"><dt>K/D</dt><dd>${p.kd.toFixed(2)}</dd></div>
      <div title="K/R"><dt>K/R</dt><dd>${(p.kills / 22).toFixed(2)}</dd></div>
      <div title="ADR"><dt>ADR</dt><dd>${adrOf(p).toFixed(1)}</dd></div>
    </dl>
  </li>`;
const meBlock = (elo) => `<div class="side"><div class="min-w-0"><div class="truncate"><span>${D.viewer}</span></div>
  <button aria-label="ELO, primary ${elo}"><span>${fmt(elo)}</span></button></div></div>`;

exports.match = () => `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Oxanium:wght@400;500;600;700;800&display=swap"><style>${BASE}
  .match-room__panel-context { display: none; }
  section.match-overview { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; margin-top: 14px; }
  .match-overview__team { background: #101218; border: 1px solid #1d2029; border-radius: 10px; padding: 12px 12px 4px; }
  .match-overview__heading h2 { margin: 0; font-size: 14px; font-weight: 700; }
  .match-overview__heading p { margin: 2px 0 8px; color: #6b7280; font-size: 11px; }
  .match-overview__roster { list-style: none; margin: 0; padding: 0; }
  .match-overview__player { position: relative; display: grid; grid-template-columns: 40px 1fr; column-gap: 10px; padding: 10px 12px; border-top: 1px solid #1a1d25; }
  .av { width: 40px; height: 40px; border-radius: 7px; display: grid; place-items: center; font: 800 17px Inter; color: #fff; grid-row: span 2; }
  .match-overview__name { display: flex; align-items: center; gap: 6px; min-width: 0; font-weight: 700; font-size: 12.5px; color: #fff; }
  .match-overview__meta { display: flex; flex-wrap: wrap; column-gap: 10px; align-items: center; margin-top: 3px; color: #9ca3af; font-size: 11px; }
  .match-overview__rank > span > span { color: #6b7280; }
  .match-overview__form { display: inline-flex; gap: 3px; }
  .match-overview__form span { width: 15px; height: 15px; border-radius: 3px; display: grid; place-items: center; font-size: 8.5px; font-weight: 800; }
  .is-win { background: rgba(34,197,94,.15); color: #4ade80; } .is-loss { background: rgba(239,68,68,.15); color: #f87171; }
  .match-overview__history { grid-column: 1 / -1; display: grid; grid-template-columns: repeat(7, minmax(34px, max-content)); column-gap: 14px; margin: 7px 0 0; }
  .match-overview__history div { display: flex; align-items: baseline; gap: 6px; }
  .match-overview__history dt { color: #6b7280; font-size: 10px; } .match-overview__history dd { margin: 0; font-weight: 700; color: #e5e7eb; }
  .veto-map-grid { display: grid; gap: 8px; grid-template-columns: repeat(7, minmax(0, 1fr)); margin: 0 0 14px; }
  .veto-map { aspect-ratio: 16/10; background: #1a1c22; border-radius: 8px; overflow: hidden; position: relative; border: 0; padding: 0; }
  .veto-map__img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
  .veto-map.is-ban .veto-map__img { filter: grayscale(1) brightness(.5); }
  .veto-map__shade { background: linear-gradient(0deg, #000000eb, #00000040 65%, #00000014); inset: 0; position: absolute; }
  .veto-map__label { display: flex; flex-direction: column; inset: auto 0 0; line-height: 1.2; padding: 0 9px 8px; position: absolute; text-align: left; }
  .veto-map__name { color: #fff; font: 700 13px Oxanium, sans-serif; } .veto-map.is-ban .veto-map__name { color: #777; text-decoration: line-through; }
  .veto-map__tag { position: absolute; left: 6px; top: 6px; background: #000000b3; color: #999; font: 700 10px Oxanium, sans-serif; padding: 1px 6px; border-radius: 3px; text-transform: uppercase; }
</style></head><body>
<div class="match-room__panel-context">Live</div>
<div class="veto-map-grid">${D.veto.pool.map((m) => { const ban = D.veto.banned.indexOf(m);
  return `<button class="veto-map${ban >= 0 ? " is-used is-ban" : ""}"><img class="veto-map__img" src="/_ipx/s_240x135/img/maps/screenshots/${m}.webp" alt="">
  <span class="veto-map__shade"></span>${ban >= 0 ? `<span class="veto-map__tag"><b>${ban + 1}</b> Banned</span>` : ""}
  <span class="veto-map__label"><span class="veto-map__name">${m.replace(/^de_/, "").replace(/^./, (c) => c.toUpperCase())}</span></span></button>`; }).join("")}</div>
<section class="match-overview">${D.teams.map((t) => `<article class="match-overview__team">
  <header class="match-overview__heading"><div><h2>${t.name}</h2><p>5 players · Last 30 matches</p></div></header>
  <ul class="match-overview__roster">${t.players.map(row).join("")}</ul></article>`).join("")}</section>
${meBlock(3346)}</body></html>`;

const avData = (n, i) => "data:image/svg+xml," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="hsl(${i * 37} 60% 40%)"/><text x="32" y="43" font-family="Inter" font-weight="800" font-size="30" fill="#fff" text-anchor="middle">${n[0]}</text></svg>`);
const pct = (wl) => { const [w, l] = wl.split("/").map((x) => parseInt(x, 10)); return Math.round((w / (w + l)) * 100) + "%"; };
exports.leaderboard = () => `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Oxanium:wght@400;500;600;700;800&display=swap"><style>${BASE}
  body { width: 640px; }
  h1 { margin: 0 0 12px; font-size: 18px; }
  table { width: 100%; border-collapse: collapse; background: #101218; border: 1px solid #1d2029; border-radius: 10px; overflow: hidden; }
  th { text-align: left; font-size: 10px; letter-spacing: .08em; text-transform: uppercase; color: #6b7280; padding: 10px 12px; border-bottom: 1px solid #1d2029; }
  td { padding: 8px 12px; border-top: 1px solid #16181f; font-variant-numeric: tabular-nums; }
  td.rk { color: #6b7280; width: 34px; } td.nm a { color: #fff; font-weight: 700; text-decoration: none; display: flex; align-items: center; gap: 8px; }
  td.nm .av { width: 22px; height: 22px; border-radius: 5px; }
  .leaderboard-podium { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; align-items: end; margin-bottom: 14px; }
  .podium-card { display: block; text-decoration: none; color: inherit; }
  .podium-player-surface { position: relative; text-align: center; padding: 16px 10px 12px; border-radius: 12px; background: linear-gradient(180deg, #171a22, #101218); border: 1px solid #23262f; }
  .p1 .podium-player-surface { padding-top: 26px; border-color: rgba(251,191,36,.45); box-shadow: 0 0 24px rgba(251,191,36,.12); }
  .p2 .podium-player-surface { border-color: rgba(203,213,225,.35); } .p3 .podium-player-surface { border-color: rgba(217,119,6,.4); }
  .podium-placement { position: absolute; top: 8px; left: 10px; font-weight: 800; color: #6b7280; }
  .podium-player-avatar img { width: 48px; height: 48px; border-radius: 50%; }
  .podium-name { margin-top: 6px; font-weight: 800; font-size: 14px; color: #fff; }
  .podium-player-elo, .podium-record { color: #6b7280; font-size: 11px; margin-top: 2px; }
  .podium-score { margin-top: 6px; } .podium-score strong { font-size: 20px; font-weight: 800; } .podium-score span { font-size: 10px; color: #9ca3af; letter-spacing: .08em; }
  td.lv span { display: inline-block; padding: 1px 6px; border-radius: 4px; font-weight: 800; font-size: 10.5px; color: var(--lc); background: color-mix(in srgb, var(--lc) 14%, transparent); }
  td.wl { color: #9ca3af; }
</style></head><body><h1>Leaderboard</h1>
<div class="leaderboard-podium">${[1, 0, 2].map((k) => { const [n, elo, , , wl] = D.board[k]; return `
  <a class="podium-card p${k + 1}" href="/players/${steamOf(n)}"><div class="podium-player-surface">
    <span class="podium-placement">${k + 1}</span>
    <div class="podium-player-avatar"><img src="${avData(n, k)}" alt="${n}"></div>
    <div class="podium-name"><span class="truncate">${n}</span></div>
    <div class="podium-player-elo">${fmt(elo)} ELO</div>
    <div class="podium-score"><strong>${fmt(elo)}</strong> <span>ELO</span></div>
    <div class="podium-record">${pct(wl)} W/L%</div></div></a>`; }).join("")}</div>
<table class="leaderboard-table"><thead><tr><th>#</th><th>Player</th><th>Elo</th><th>Lvl</th><th>W/L %</th></tr></thead><tbody>
${D.board.map(([n, elo, , , wl], i) => `<tr class="leaderboard-row"><td class="rk">${i + 1}</td>
  <td class="nm"><a href="/players/${steamOf(n)}"><img class="av" role="img" src="${avData(n, i)}" alt="${n}">${n}</a></td>
  <td>${fmt(elo)}</td><td class="lv"><span style="--lc:${M.level(elo).color}">${elo >= 4500 ? "U" : "10"}</span></td><td class="wl">${pct(wl)}</td></tr>`).join("")}
</tbody></table></body></html>`;

// A profile with a strong recent run: Level 9 by Elo, plays like Level 10. The ⋮ menu is where the
// Clashes button goes; the clashes list opens to the right of the card.
exports.profile = () => `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Oxanium:wght@400;500;600;700;800&display=swap"><style>${BASE}
  body { width: 880px; }
  .profile-identity { position: relative; width: 480px; }
  .card { background: #101218; border: 1px solid #1d2029; border-radius: 12px; padding: 16px; overflow: hidden; }
  .profile-identity-top { display: flex; gap: 12px; align-items: center; }
  .profile-identity-top .av { width: 56px; height: 56px; border-radius: 10px; display: grid; place-items: center; font: 800 24px Inter; color: #fff; background: linear-gradient(135deg, #0ea5e9, #111); flex: none; }
  .profile-identity-top .who { flex: 1; min-width: 0; }
  .profile-identity-top h1 { margin: 0; font-size: 20px; } .profile-identity-top p { margin: 2px 0 0; color: #6b7280; }
  .profile-identity-menu { width: 28px; height: 28px; border-radius: 6px; border: 1px solid #23262f; display: grid; place-items: center; color: #9ca3af; font-size: 16px; align-self: flex-start; }
  .profile-identity-standing { margin-top: 14px; }
  .profile-identity-elo { font-size: 22px; font-weight: 800; } .profile-identity-elo small { font-size: 12px; color: #6b7280; margin-left: 4px; }
  .lvl { display: flex; justify-content: space-between; color: #9ca3af; margin-top: 4px; }
  .bar { height: 5px; border-radius: 3px; background: #1f222b; margin-top: 6px; } .bar i { display: block; height: 100%; width: 90%; border-radius: 3px; background: #22c55e; }
  .form { margin-top: 14px; } .form h3 { margin: 0 0 8px; font-size: 11px; letter-spacing: .1em; text-transform: uppercase; color: #6b7280; }
  .tiles { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin: 0; }
  .profile-form-tile { background: #0c0e13; border: 1px solid #1a1d25; border-radius: 8px; padding: 8px 10px; }
  .profile-form-tile dt { color: #6b7280; font-size: 10px; } .profile-form-tile dd { margin: 2px 0 0; font-weight: 800; font-size: 15px; }
  .profile-form-tile dd span { font-size: 10px; color: #6b7280; font-weight: 600; margin-left: 3px; }
</style></head><body><div class="profile-identity"><div class="card profile-identity-card">
  <div class="profile-identity-top"><div class="av">Q</div><div class="who"><h1 class="profile-identity-name" title="Quillon">Quillon</h1><p>🇸🇰 Slovakia · Member since 2025</p></div>
    <button class="profile-identity-menu" aria-label="More actions">⋮</button></div>
  <div class="profile-identity-standing">
    <div class="profile-identity-elo">3,560<small>Elo</small></div>
    <div class="lvl"><span>Level 9</span><span>40 to next</span></div><div class="bar"><i></i></div>
  </div>
  <div class="form"><h3>Last 30 games</h3><dl class="tiles">
    <div class="profile-form-tile"><dt>Wins / Losses</dt><dd>20 / 10</dd></div>
    <div class="profile-form-tile"><dt>ELO gained</dt><dd>+352</dd></div>
    <div class="profile-form-tile"><dt>Rating</dt><dd>1.66 <span>Average</span></dd></div>
  </dl></div>
</div></div>${meBlock(3346)}</body></html>`;

// Karasu's queue page (/play): the stat bar and a full party, own card in the middle. Markup and
// scoped classes as on karasu.live (data-v-07141458); see test/queue.html.
const QV = "data-v-07141458";
exports.queue = () => {
  const all = D.teams.flatMap((t) => t.players);
  const cards = D.queue.map((q) => {
    const p = q.name ? q : all.find((x) => x.name === q), own = p.name === D.viewer;
    return `<div class="relative aspect-[3/4] min-w-0${own ? " party-card-own" : ""}" ${QV}><div class="party-card absolute inset-0 overflow-hidden" ${QV}><div class="party-card-surface" ${QV}>
      <div class="banner" style="background:linear-gradient(160deg, color-mix(in srgb, ${p.av} 45%, #1b2230), #0c0d11 62%)"></div><span class="shade"></span>
      <div class="absolute inset-x-0 top-1/2 flex -translate-y-1/2 justify-center"><div class="relative"><span class="avatar" style="background:linear-gradient(135deg, ${p.av}, #111)">${p.name[0]}</span></div></div>
      <div class="absolute inset-x-0 bottom-0 z-20 px-3 pb-3 text-center"><span class="block w-full truncate text-sm font-bold"><span>${p.name}</span></span><div class="mt-0.5 font-mono text-[10px] uppercase tracking-[0.14em] text-white/60">${p.elo} ELO </div></div>
    </div></div></div>`;
  }).join("");
  return `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Oxanium:wght@400;500;600;700;800&family=Quantico:wght@700&display=swap"><style>
  :root { --foreground: 0 0% 98%; --muted-foreground: 240 5% 65%; --tac-amber: 192 85% 52%; --background: 0 0% 0%; }
  body { margin: 0; background: #07080b; color: #fafafa; font-family: Oxanium, "Segoe UI", system-ui, sans-serif; width: 860px; }
  .relative { position: relative; } .absolute { position: absolute; } .inset-0 { inset: 0; } .overflow-hidden { overflow: hidden; }
  .aspect-\\[3\\/4\\] { aspect-ratio: 3/4; } .min-w-0 { min-width: 0; } .grid { display: grid; } .items-end { align-items: end; } .justify-center { justify-content: center; }
  .gap-6 { gap: 22px; } .inset-x-0 { left: 0; right: 0; } .top-1\\/2 { top: 50%; } .flex { display: flex; } .-translate-y-1\\/2 { transform: translateY(-50%); }
  .bottom-0 { bottom: 0; } .z-20 { z-index: 20; } .px-3 { padding-left: 12px; padding-right: 12px; } .pb-3 { padding-bottom: 12px; } .text-center { text-align: center; }
  .block { display: block; } .w-full { width: 100%; } .truncate { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .text-sm { font-size: 14px; } .font-bold { font-weight: 700; }
  .mt-0\\.5 { margin-top: 2px; } .font-mono { font-family: ui-monospace, monospace; } .text-\\[10px\\] { font-size: 10px; } .uppercase { text-transform: uppercase; } .tracking-\\[0\\.14em\\] { letter-spacing: .14em; } .text-white\\/60 { color: rgba(255,255,255,.6); }
  .avatar { width: 60px; height: 60px; border-radius: 50%; border: 2px solid rgba(255,255,255,.15); display: grid; place-items: center; font: 800 24px Inter, sans-serif; color: #fff; }
  .shade { position: absolute; inset: 0; background: linear-gradient(180deg,rgba(0,0,0,.05) 0%,rgba(0,0,0,.16) 38%,rgba(0,0,0,.78) 76%,rgba(0,0,0,.96) 100%); }
  .banner { position: absolute; inset: 0; }
  .queue-stats[${QV}]{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));margin:0 auto;max-width:880px;padding:4px 0 8px;width:100%}
  .queue-stat[${QV}]{min-width:0;padding:0 12px;position:relative;text-align:center}
  .queue-stat+.queue-stat[${QV}]:before{background:linear-gradient(transparent,hsl(var(--foreground)/.16),transparent);bottom:16px;content:"";left:0;position:absolute;top:16px;width:1px}
  .queue-stat-label[${QV}]{color:hsl(var(--muted-foreground));font-size:10px;font-weight:600;letter-spacing:.16em;text-transform:uppercase}
  .queue-stat-value[${QV}]{font-family:Quantico,sans-serif;font-size:32px;font-variant-numeric:tabular-nums;font-weight:700;line-height:1.15;margin:8px 0 4px}
  .queue-stat:first-child .queue-stat-value[${QV}]{color:hsl(var(--tac-amber))}
  .queue-stat-detail[${QV}]{color:hsl(var(--muted-foreground));font-size:12px;margin:0}
  .party-card[${QV}]{background:hsl(var(--foreground)/.12);clip-path:polygon(14px 0,calc(100% - 14px) 0,100% 14px,100% calc(100% - 14px),calc(100% - 14px) 100%,14px 100%,0 calc(100% - 14px),0 14px)}
  .party-card-surface[${QV}]{background:linear-gradient(hsl(var(--foreground)/.025),hsl(var(--foreground)/.025)),hsl(var(--background));clip-path:polygon(13.5px 0,calc(100% - 13.5px) 0,100% 13.5px,100% calc(100% - 13.5px),calc(100% - 13.5px) 100%,13.5px 100%,0 calc(100% - 13.5px),0 13.5px);inset:1px;overflow:hidden;position:absolute}
  .party-slots[${QV}]{padding-bottom:36px;padding-top:64px}
  .party-card-own[${QV}]{transform:scale(1.08);transform-origin:bottom center;z-index:1}
  .sidebar { position: fixed; left: 0; bottom: 0; opacity: .01; }
  .maps-grid { display: grid; grid-template-columns: repeat(7, 1fr); gap: 7px; margin: 18px 0 20px; }
  .maps-grid button { position: relative; aspect-ratio: 16/10; overflow: hidden; border-radius: 4px; border: 2px solid #0ea5e9; padding: 0; background: #333; }
  .maps-grid button[aria-pressed="false"] { border-color: rgba(255,255,255,.1); opacity: .55; }
  .maps-grid .art { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; } .maps-grid .sh { position: absolute; inset: 0; background: linear-gradient(to top,rgba(0,0,0,.72) 0%,transparent 55%); }
  .map-poster-name { position: absolute; bottom: 0; left: 0; right: 0; padding: 6px 8px; text-align: left; font-size: 10.5px; font-weight: 700; letter-spacing: .08em; color: #fff; }
</style></head><body>
<div class="sidebar"><div class="min-w-0"><div class="truncate min-w-0"><span>${D.viewer}</span></div><button aria-label="ELO, primary 3346"><span>3,346</span></button></div></div>
<div style="padding: 20px 30px 0">
<dl class="queue-stats" ${QV}>
  <div class="queue-stat" ${QV}><dt class="queue-stat-label" ${QV}>Your ELO</dt><dd class="queue-stat-value" ${QV}><span>3,346</span></dd><dd class="queue-stat-detail" ${QV}>5v5</dd></div>
  <div class="queue-stat" ${QV}><dt class="queue-stat-label" ${QV}>Players queued</dt><dd class="queue-stat-value" ${QV}>38</dd><dd class="queue-stat-detail" ${QV}>4 matches live</dd></div>
  <div class="queue-stat" ${QV}><dt class="queue-stat-label" ${QV}>Elapsed</dt><dd class="queue-stat-value" ${QV}>00:42</dd><dd class="queue-stat-detail" ${QV}>5v5</dd></div>
</dl>
<div class="queue-party" ${QV}><div class="party-strip" ${QV}>
<div class="party-slots grid items-end justify-center gap-6" ${QV} style="grid-template-columns: repeat(5, minmax(0, 138px)); --party-slot-count: 5">${cards}</div>
</div></div>
<div class="maps-grid" data-v-75098c2a>${D.veto.pool.map((m) => `<button type="button" aria-pressed="${m !== "de_train"}" data-v-75098c2a><img class="art" src="/_ipx/s_240x135/img/maps/screenshots/${m}.webp" alt=""><span aria-hidden="true" class="sh"></span><span class="map-poster-name" data-v-75098c2a>${m.replace(/^de_/, "").toUpperCase()}</span></button>`).join("")}</div>
</div></body></html>`;
};

// The Matches page "Match overview" drawer of a finished match (see test/overview-drawer.html).
exports.drawer = (stats) => `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Oxanium:wght@400;500;600;700;800&display=swap"><style>
body{margin:0;background:#07080b;color:#e5e7eb;font-family:"Oxanium",system-ui,sans-serif;width:600px}
.overview-drawer{margin:0;border:1px solid #1f2328;border-radius:12px;background:#0a0b0d}
.hdr{display:flex;justify-content:space-between;align-items:flex-start;padding:14px 18px;border-bottom:1px solid #1f2328} .hdr h2{font:600 13px ui-monospace,monospace;letter-spacing:.14em;margin:0}
.hdr .meta{font-size:11px;color:#9ca3af;margin-top:6px} .hdr .st{border:1px solid #333;border-radius:4px;padding:1px 6px;font:10px ui-monospace,monospace;margin-left:8px}
.hdr a{color:#9ca3af;font:10px ui-monospace,monospace;border:1px solid #1f2328;border-radius:6px;padding:8px 12px;text-decoration:none}
.body{padding:14px 18px}
.team{border:1px solid #1f2328;border-radius:8px;overflow:hidden;background:#0d0f12} .team header{display:flex;justify-content:space-between;padding:10px 14px;border-bottom:1px solid #1f2328}
.team h3{margin:0;font-size:15px} .sc{font:700 17px ui-monospace,monospace;color:#4ade80}
table{width:100%;font-size:12px;border-collapse:collapse} th{font:10px ui-monospace,monospace;color:#9ca3af;padding:8px 8px;text-align:right;font-weight:400} th.l{text-align:left;padding-left:14px}
td{padding:8px 8px;text-align:right;border-top:1px solid #15181c;font-family:ui-monospace,monospace} td.cell{text-align:left;position:relative;min-width:190px}
.flex{display:flex} .items-center{align-items:center} .gap-2{gap:8px} .pl-2{padding-left:8px} .min-w-0{min-width:0} .flex-1{flex:1}
.pd{font-family:Oxanium,system-ui,sans-serif;display:grid;grid-template-columns:44px 1fr;align-items:center;color:#e5e7eb;text-decoration:none} .av{width:36px;height:36px;border-radius:6px;display:grid;place-items:center;font:800 15px Inter,sans-serif;color:#fff}
.nm{display:block;font-size:14px} .elo{display:block;font-weight:700;color:#9ca3af;font-size:11px;margin-top:2px}
.b{font-weight:700} .m{color:#9ca3af}
</style></head><body><div class="overview-drawer"><div class="hdr"><div><h2>☰ MATCH OVERVIEW</h2><div class="meta">COMPETITIVE · MIRAGE · 2 hours ago <span class="st">FINISHED</span></div></div><div><a href="/matches/${D.matchId}">FULL PAGE</a></div></div>
<div class="body"><section class="team"><header><h3>${D.teams[0].name}</h3><span class="sc">13</span></header><table class="overview-table"><thead><tr><th class="l">Player</th><th>K</th><th>D</th><th>A</th><th>K/D</th><th>ADR</th></tr></thead><tbody>
${D.teams[0].players.map((p, i) => { const [k, d, a, adr] = stats[i]; const kd = k / d;
  return `<tr><td class="cell"><div class="flex items-center gap-2 pl-2"><a href="/players/${steamOf(p.name)}" class="pd min-w-0 flex-1"><span class="av" style="background:linear-gradient(135deg, ${p.av}, #111)">${p.name[0]}</span><span><span class="nm">${p.name}</span><span class="elo">${fmt(p.elo)}</span></span></a></div></td>
  <td class="b">${k}</td><td class="m">${d}</td><td>${a}</td><td class="b" style="color:${kd >= 1.2 ? "#22c55e" : kd >= 0.9 ? "#f97316" : "#ef4444"}">${kd.toFixed(2)}</td><td>${adr.toFixed(1)}</td></tr>`; }).join("")}
</tbody></table></section></div></div></body></html>`;
exports.steamOf = steamOf;
