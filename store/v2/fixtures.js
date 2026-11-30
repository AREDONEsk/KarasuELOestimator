// Karasu-like stand-in pages (match, leaderboard, profile) filled with the demo players, so the real
// content.js can decorate them for the store images. Styling imitates karasu.live; names are made up.
const D = require("./demo");
require("../../model.js");
const M = globalThis.KarasuEloModel; // level colours, as Karasu shows them
const steamOf = (name) => {
  const all = [...D.teams.flatMap((t) => t.players.map((p) => p.name)), ...D.board.map((b) => b[0])];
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
const avatar = (p) => `<div class="av" style="background:linear-gradient(135deg, ${p.av}, #111)">${p.name[0]}</div>`;
const row = (p) => `
  <li class="match-overview__player">
    ${avatar(p)}
    <div class="match-overview__identity">
      <div class="match-overview__name"><button class="match-overview__player-name" type="button"><span><!---->${p.name}</span></button></div>
      <div class="match-overview__meta"><span class="match-overview__rank"><span>${fmt(p.elo)} <span>Elo</span></span></span>
        <button class="match-overview__form">${[...p.form].map((c) => `<span class="${c === "W" ? "is-win" : "is-loss"}">${c}</span>`).join("")}</button></div>
    </div>
    <dl class="match-overview__history" aria-label="Based on ${p.games} completed matches">
      <div class="match-overview__rating"><dt>Rating</dt><dd>${p.r.toFixed(2)}</dd></div>
      <div><dt>K/D</dt><dd>${p.kd.toFixed(2)}</dd></div>
      <div><dt>Avg kills</dt><dd>${p.kills.toFixed(1)}</dd></div>
      <div><dt>Win rate</dt><dd>${p.wr}%</dd></div>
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
  .match-overview__player { display: grid; grid-template-columns: 40px 1fr; column-gap: 10px; padding: 10px 12px; border-top: 1px solid #1a1d25; }
  .av { width: 40px; height: 40px; border-radius: 7px; display: grid; place-items: center; font: 800 17px Inter; color: #fff; grid-row: span 2; }
  .match-overview__name { display: flex; align-items: center; font-weight: 700; font-size: 12.5px; color: #fff; }
  .match-overview__meta { display: flex; align-items: center; margin-top: 3px; color: #9ca3af; font-size: 11px; }
  .match-overview__rank > span > span { color: #6b7280; }
  .match-overview__form { display: inline-flex; gap: 3px; }
  .match-overview__form span { width: 15px; height: 15px; border-radius: 3px; display: grid; place-items: center; font-size: 8.5px; font-weight: 800; }
  .is-win { background: rgba(34,197,94,.15); color: #4ade80; } .is-loss { background: rgba(239,68,68,.15); color: #f87171; }
  .match-overview__history { grid-column: 1 / -1; display: grid; grid-template-columns: repeat(4, 1fr); margin: 7px 0 0; }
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
${meBlock(1646)}</body></html>`;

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

// A profile with a strong recent run: Level 4 by Elo, plays like Level 5.
exports.profile = () => `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Oxanium:wght@400;500;600;700;800&display=swap"><style>${BASE}
  body { width: 480px; }
  .card { background: #101218; border: 1px solid #1d2029; border-radius: 12px; padding: 16px; }
  .top { display: flex; gap: 12px; align-items: center; }
  .top .av { width: 56px; height: 56px; border-radius: 10px; display: grid; place-items: center; font: 800 24px Inter; color: #fff; background: linear-gradient(135deg, #0ea5e9, #111); }
  .top h1 { margin: 0; font-size: 20px; } .top p { margin: 2px 0 0; color: #6b7280; }
  .profile-identity-standing { margin-top: 14px; }
  .profile-identity-elo { font-size: 22px; font-weight: 800; } .profile-identity-elo small { font-size: 12px; color: #6b7280; margin-left: 4px; }
  .lvl { display: flex; justify-content: space-between; color: #9ca3af; margin-top: 4px; }
  .bar { height: 5px; border-radius: 3px; background: #1f222b; margin-top: 6px; } .bar i { display: block; height: 100%; width: 87%; border-radius: 3px; background: #22c55e; }
  .form { margin-top: 14px; } .form h3 { margin: 0 0 8px; font-size: 11px; letter-spacing: .1em; text-transform: uppercase; color: #6b7280; }
  .tiles { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin: 0; }
  .profile-form-tile { background: #0c0e13; border: 1px solid #1a1d25; border-radius: 8px; padding: 8px 10px; }
  .profile-form-tile dt { color: #6b7280; font-size: 10px; } .profile-form-tile dd { margin: 2px 0 0; font-weight: 800; font-size: 15px; }
  .profile-form-tile dd span { font-size: 10px; color: #6b7280; font-weight: 600; margin-left: 3px; }
</style></head><body><div class="card">
  <div class="top"><div class="av">Q</div><div><h1>Quillon</h1><p>🇸🇰 Slovakia · Member since 2025</p></div></div>
  <div class="profile-identity-standing">
    <div class="profile-identity-elo">1,548<small>Elo</small></div>
    <div class="lvl"><span>Level 4</span><span>52 to next</span></div><div class="bar"><i></i></div>
  </div>
  <div class="form"><h3>Last 30 games</h3><dl class="tiles">
    <div class="profile-form-tile"><dt>Wins / Losses</dt><dd>20 / 10</dd></div>
    <div class="profile-form-tile"><dt>ELO gained</dt><dd>+352</dd></div>
    <div class="profile-form-tile"><dt>Rating</dt><dd>1.66 <span>Average</span></dd></div>
  </dl></div>
</div></body></html>`;
exports.steamOf = steamOf;
