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
const avatar = (p) => `<div class="av match-overview__avatar" style="background:linear-gradient(135deg, ${p.av}, #111)">${p.name[0]}</div>`;
const PARTY = { a: "#60a5fa", b: "#facc15", c: "#c084fc" };
// Karasu's coloured bracket in front of a premade's rows (rounded on its first row).
const bracket = (p, i, all) => (p.party ? `<span aria-hidden="true" class="border-l-2${all[i - 1]?.party === p.party ? "" : " rounded-tl"}" style="position:absolute;left:0;top:0;bottom:0;opacity:0;border-color:${PARTY[p.party]}"></span>` : "");
const row = (p, i, all) => `
  <li class="match-overview__player">${bracket(p, i, all)}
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
  .match-overview__avatar { border: 2px solid transparent; box-sizing: border-box; }
  .match-overview__name { display: flex; align-items: center; gap: 6px; min-width: 0; font-weight: 700; font-size: 12.5px; color: #fff; }
  .match-overview__meta { display: flex; flex-wrap: wrap; column-gap: 10px; align-items: center; margin-top: 3px; color: #9ca3af; font-size: 11px; }
  .match-overview__rank > span > span { color: #6b7280; }
  .match-overview__form { display: inline-flex; gap: 3px; }
  .match-overview__form span { width: 15px; height: 15px; border-radius: 3px; display: grid; place-items: center; font-size: 8.5px; font-weight: 800; }
  .is-win { background: rgba(34,197,94,.15); color: #4ade80; } .is-loss { background: rgba(239,68,68,.15); color: #f87171; }
  .match-overview__history { grid-column: 1 / -1; display: grid; grid-template-columns: repeat(7, minmax(34px, max-content)); column-gap: 14px; margin: 7px 0 0; }
  .match-overview__history div { display: flex; align-items: baseline; gap: 6px; }
  .match-overview__history dt { display: flex; color: #6b7280; font-size: 10px; } .match-overview__history dd { margin: 0; font-weight: 700; color: #e5e7eb; }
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

// Karasu's queue page (/play) with a full party, own card in the middle: test/queue.html (the page's real markup) with
// the demo party, their avatar colours and no page margins.
exports.queue = () => {
  const all = D.teams.flatMap((t) => t.players);
  const party = D.queue.map((q) => (q.name ? q : all.find((x) => x.name === q)));
  const css = `.page { left: 0 !important; right: 0 !important; top: 0 !important; bottom: 0 !important; overflow: hidden !important; padding-top: 14px; }
    body { background: #07080b !important; } .sidebar { opacity: .01; } .maps-grid { display: none !important; }
    ${party.map((p, i) => `.party-slots > :nth-child(${i + 1}) .avatar { background: linear-gradient(135deg, ${p.av}, #111) border-box !important; font: 800 22px Inter, sans-serif; } .party-slots > :nth-child(${i + 1}) .banner { background: linear-gradient(160deg, color-mix(in srgb, ${p.av} 45%, #1b2230), #0c0d11 62%); }`).join("\n")}`;
  return require("fs").readFileSync(require("path").join(__dirname, "..", "..", "test", "queue.html"), "utf8")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace("<style>", '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Oxanium:wght@400;500;600;700;800&family=Quantico:wght@700&display=swap"><style>')
    .replace("</style>", `${css}</style>`)
    .replace("<span>AREDONE</span>", `<span>${D.viewer}</span>`).replace("Level 2 785", "Level 9 3346").replace("<span>785</span>", "<span>3,346</span>").replace(">785 <span", ">3,346 <span")
    .replace(/<span class="queue-elo-delta[\s\S]*?<\/span><\/span>/, "").replace(">10</dd>", ">38</dd>").replace("2 matches live", "14 matches live")
    .replace("const P = window.PARTY ||", `const P = ${JSON.stringify(party.map((p) => [p.name, p.elo, p.name === D.viewer]))} ||`)
    .replace('p[0] === "Kowal" ||', 'p[0] === "Saffron" ||').replace("p[0].slice(0, 2).toUpperCase()", "p[0][0]");
};

exports.steamOf = steamOf;
