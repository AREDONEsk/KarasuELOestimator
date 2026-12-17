const M = globalThis.KarasuEloModel;
const $ = (id) => document.getElementById(id);
const rating = document.getElementById("rating");
const val = document.getElementById("val");
const clean = (v) => Math.round(Math.min(2.5, Math.max(0.3, Number(v) || 1)) * 100) / 100;

// "+15" or "+15 to +22" (lo/hi in either order).
function amount(el, sign, a, b) {
  const [x, y] = [a, b].sort((p, q) => p - q);
  if (b === undefined || x === y) { el.textContent = `${sign}${a}`; return; }
  const to = document.createElement("span");
  to.className = "to";
  to.textContent = "to";
  el.replaceChildren(`${sign}${x}`, to, `${sign}${y}`);
}

// range = [low, high] of your usual HLTV rating (10th–90th percentile of your last 30 games),
// or null when it isn't known (then one number and the slider, as before).
const MIN_R = 0.3, MAX_R = 2.5;
// A small 🔥 (Karasu's flame icon at HLTV 1.69+; the win multiplier tops out at 1.5x near there).
function fire(el) {
  const f = document.createElement("span");
  f.className = "fire";
  f.textContent = "🔥";
  f.title = `Flame game (HLTV ${M.FLAME_RATING}+): Karasu's bonus tops out around here (1.5x)`;
  el.append(f);
}
const at = (x) => `${((x - MIN_R) / (MAX_R - MIN_R)) * 100}%`;
function show(r, range) {
  const e = M.estimate(1000, 1000, r); // an even match
  rating.hidden = !!range;
  $("hbar").hidden = !range;
  $("ratingLbl").textContent = range ? "Your HLTV rating" : "Your average HLTV rating";
  rating.closest(".card").classList.toggle("rng", !!range);
  if (!range) {
    val.textContent = r.toFixed(2);
    amount($("exw"), "+", e.win);
    amount($("exl"), "−", e.loss);
    if (r >= M.FLAME_RATING) { fire(val); fire($("exw")); }
    return;
  }
  const avg = document.createElement("small");
  avg.textContent = `avg ${r.toFixed(2)}`;
  val.replaceChildren(`${range[0].toFixed(2)}–${range[1].toFixed(2)}`, avg);
  $("hband").style.left = at(range[0]);
  $("hband").style.width = `calc(${at(range[1])} - ${at(range[0])})`;
  $("hdot").style.left = at(r);
  $("hdot").title = `Your average: ${r.toFixed(2)}`;
  const lo = M.estimate(1000, 1000, range[0]), hi = M.estimate(1000, 1000, range[1]);
  amount($("exw"), "+", lo.win, hi.win);
  amount($("exl"), "−", lo.loss, hi.loss);
  if (r >= M.FLAME_RATING) fire(val);
  if (range[1] >= M.FLAME_RATING) fire($("exw"));
}

const ACC = { autoAccept: true, acceptDelay: 2 };
const num = (v, lo, hi, d) => Math.min(hi, Math.max(lo, Number(v) === 0 ? 0 : Number(v) || d));

function syncAccept() {
  const a = $("autoAccept").checked;
  $("delayRow").classList.toggle("off", !a);
}

// Rank badge: Karasu's level color and number for your Elo, read automatically from karasu.live.
const eloOf = (v) => (v === "" || v == null || !Number.isFinite(Number(v)) ? null
  : Math.round(Math.min(9999, Math.max(0, Number(v)))));

function showRank(elo) {
  const card = $("rankCard");
  const top = elo === null ? null : M.level(elo).label;
  card.classList.toggle("ult", top === "Ultimate");
  card.classList.toggle("l10", top === "Level 10");
  if (elo === null) {
    card.style.removeProperty("--lc");
    card.style.removeProperty("--lc2");
    $("badgeNum").textContent = "?";
    $("rname").textContent = "Not detected yet";
    $("barFill").style.width = "0%";
    $("rnext").textContent = "Open karasu.live while logged in";
    return;
  }
  const lv = M.level(elo);
  card.style.setProperty("--lc", lv.color);
  card.style.setProperty("--lc2", lv.color2);
  $("badgeNum").textContent = lv.next ? lv.label.replace("Level ", "") : "★";
  $("rname").textContent = lv.label;
  const pct = lv.next ? ((elo - lv.min) / (lv.next.at - lv.min)) * 100 : 100;
  $("barFill").style.width = `${pct}%`;
  // The gradient spans the whole bar, not just the filled part (v4.4.8).
  $("barFill").style.backgroundSize = pct > 0 ? `${10000 / pct}% 100%` : "";
  $("rnext").textContent = lv.next ? `${lv.next.toGo} Elo to ${lv.next.label}` : "Top level reached";
}

const ago = (t) => {
  const m = Math.round((Date.now() - t) / 60000);
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
};

// v6.3.0 (Miroslav: the digit sat off-centre): legend level marks are SVGs whose digit is placed by its
// measured ink box (canvas measureText), not centred as HTML text, so it sits in the middle in any font.
function markSvg(kind, text, col) {
  const hex = kind === "hx", W = 18, H = hex ? 20 : 18, fs = hex ? 9.5 : 8;
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("class", "mk");
  svg.setAttribute("width", W); svg.setAttribute("height", H); svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  const shape = document.createElementNS(SVG_NS, hex ? "path" : "circle");
  if (hex) shape.setAttribute("d", "M9 .9 17.1 5.6v8.8L9 19.1.9 14.4V5.6Z");
  else { shape.setAttribute("cx", 9); shape.setAttribute("cy", 9); shape.setAttribute("r", 8.25); }
  shape.setAttribute("fill", hex ? `color-mix(in srgb, ${col} 18%, #111319)` : "none");
  shape.setAttribute("stroke", col); shape.setAttribute("stroke-width", 1.5);
  const t = document.createElementNS(SVG_NS, "text");
  t.textContent = text; t.setAttribute("fill", col);
  t.setAttribute("font-size", fs); t.setAttribute("font-weight", 800);
  svg.append(shape, t);
  const place = () => {
    const fam = getComputedStyle(document.body).fontFamily;
    const ctx = document.createElement("canvas").getContext("2d");
    ctx.font = `800 ${fs * 8}px ${fam}`;
    const m = ctx.measureText(text), k = 1 / 8;
    const L = m.actualBoundingBoxLeft * k, R = m.actualBoundingBoxRight * k;
    const A = m.actualBoundingBoxAscent * k, D = m.actualBoundingBoxDescent * k;
    t.setAttribute("font-family", fam);
    t.setAttribute("x", (W / 2 - (R - L) / 2).toFixed(3));
    t.setAttribute("y", (H / 2 + (A - D) / 2).toFixed(3));
  };
  place();
  if (document.fonts && document.fonts.status !== "loaded") document.fonts.ready.then(place);
  return svg;
}

// Levels preview: the whole ladder, Ultimate at the top, your level marked.
const SVG_NS = "http://www.w3.org/2000/svg";
function hexBadge(text) {
  const box = document.createElement("div");
  box.className = "hx";
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 42 46");
  const path = document.createElementNS(SVG_NS, "path");
  path.setAttribute("d", "M21 2 39 12.5v21L21 44 3 33.5v-21Z");
  svg.append(path);
  const span = document.createElement("span");
  span.textContent = text;
  box.append(svg, span);
  return box;
}

function buildLevels(elo) {
  const list = $("lvList");
  list.replaceChildren();
  const mine = elo === null ? null : M.level(elo).label;
  M.levels.forEach(([min, label, rgb], i) => {
    const row = document.createElement("div");
    row.className = "lv" + (label === "Ultimate" ? " ult" : label === "Level 10" ? " l10" : "") + (label === mine ? " me" : "");
    row.style.setProperty("--lc", `rgb(${rgb.replace(/ /g, ",")})`);
    const name = document.createElement("div");
    name.className = "nm";
    const text = document.createElement("span");
    text.textContent = label;
    name.append(text);
    if (label === mine) {
      const you = document.createElement("em");
      you.textContent = "YOU";
      name.append(you);
    }
    const range = document.createElement("small");
    range.textContent = i === 0 ? `${min.toLocaleString()}+`
      : `${min.toLocaleString()}–${(M.levels[i - 1][0] - 1).toLocaleString()}`;
    row.append(hexBadge(label === "Ultimate" ? "★" : label.replace("Level ", "")), name, range);
    list.append(row);
  });
}

$("lvBtn").addEventListener("click", () => {
  const open = $("lvList").classList.toggle("open");
  $("lvBtn").setAttribute("aria-expanded", String(open));
});

// Badge legend (v6.2.1, Miroslav: on Overview, opening like Levels preview): a short entry for every pill,
// icon and colour the extension draws; "Open full page" shows legend.html with more detail in a tab.
// Each row: [look, text]. Look: ["pl", label, colour] pill · ["nb", text, colour or "gd"/"cy"] number · ["dots", colours].
const ROLES = [["● Sniper", "rgb(167,139,250)"], ["● Entry", "rgb(248,113,113)"], ["● Support", "#38bdf8"], ["● Rifler", "rgb(74,222,128)"], ["? Unknown", "rgb(113,113,122)"]];
const LEGEND = [
  ["HLTV rating (ADR same colours)", [
    [["nb", "0.92", "#f87171"], "Under 1.00 · ADR <65"],
    [["nb", "1.05", "#fb7a3c"], "1.00–1.09 · ADR 65–74"],
    [["nb", "1.18", "#ffffff"], "1.10–1.24 · ADR 75–84"],
    [["nb", "1.40", "#4ade80"], "1.25–1.59 · ADR 85–104"],
    [["nb", "1.70", "gd"], "1.60–1.84 · ADR 105+"],
    [["nb", "1.90", "cy"], "1.85+, Ultimate cyan"]]],
  ["Form", [
    [["pl", "Strong form", "#fdba74", "warm"], "Top ~15% at their Elo"],
    [["pl", "Overperforming", "#fde68a", "hot"], "Top ~3% at their Elo"],
    [["pl", "Unstoppable", "#67e8f9", "ultra"], "Top ~1%, with lightning"],
    [["hx", "1,809", "rgb(99,102,241)", "5"], "Form Elo, last 30"]]],
  ["Match rows", [
    [["pl", "💀 Archenemy", "#fca5a5"], "Beat you 5 in a row"],
    [["pl", "Broke streak", "#a1a1aa"], "Broke their win streak"],
    [["nb", "▲", "#ef4444"], "Misbehavior"],
    [["pl", "✓ Verified", "#86efac"], "Verified · PC checked"],
    [["fc", "2,140", "#fe1f00", "10"], "FACEIT Elo + level"],
    [["nb", "147", "#d4d4d8"], "Matches played"]]],
  ["Match room panel", [
    [["pl", "Duo", "#c4b5fd"], "Premade party"],
    [["pl", "Solo", "#a1a1aa"], "Queued alone"],
    [["pl", "ELO | FORM", "#e7e7ea"], "Show Elo or form Elo"],
    [["pl", "Ban", "#fca5a5"], "Suggested map ban"]]],
  ["Queue page & session", [
    [["pl", "With you 62%", "#86efac"], "Your win rate together"],
    [["pl", "#12 +3 to pass", "#e7e7ea"], "Ladder: ahead / behind"],
    [["pl", "⚠ Tilt", "#fca5a5"], "3+ losses or HLTV falling"],
    [["pl", "● Live", "#86efac"], "In a match right now"]]],
  ["Profiles", [
    [["nb", "Nemeses", "#f87171"], "Who they lose to most"],
    [["nb", "▬▬", "#3f3f46"], "Grey bars: still loading"]]],
];
const SCORES = [
  ["Consistency", "Steadiness, last 30 games", [["Locked in", "80+", "#22d3ee"], ["Reliable", "60–79", "#34d399"], ["Average", "40–59", "#e4e4e7"], ["Shaky", "20–39", "#fb7a3c"], ["Coinflip", "under 20", "#f05252"]]],
  ["Impact", "Clutch, entry, trade and carry", [["Playmaker", "80+", "#22d3ee"], ["Impactful", "60–79", "#fbbf24"], ["Solid", "40–59", "#86efac"], ["Low", "20–39", "#f3d4d4"], ["Bot", "under 20", "#f05252"]]],
  ["Behavior", "Sanctions, last 30 days", [["Trusted", "90+", "#34d399"], ["Good", "75–89", "#e4e4e7"], ["Warned", "50–74", "#fb7a3c"], ["Risky", "25–49", "#f05252"], ["Toxic", "under 25", "#dc2626"]]],
];
// v6.3.2 (Miroslav): each tier with its own little symbol, the same ones the profile and Compare panel use
// (content.js CMP_ICO / CMP_IICO / cmpShield): Consistency round badge, Impact rounded square, Behavior shield.
const TIER_ICO = {
  "Locked in": `<rect x="6" y="11" width="12" height="9" rx="2"/><path d="M8.5 11V8a3.5 3.5 0 0 1 7 0v3"/>`,
  "Reliable": `<path d="M7 10v10H4V10zM7 10l4-6c1.5 0 2.5 1 2 3l-.6 3H19a1.6 1.6 0 0 1 1.5 2l-1.6 6.3a2 2 0 0 1-2 1.7H7"/>`,
  "Average": `<path d="M6 9.5h12M6 14.5h12"/>`,
  "Shaky": `<path d="M4 14l3.5-6 3.5 10 3.5-10 3.5 6 2-2"/>`,
  "Coinflip": `<circle cx="12" cy="12" r="7.5"/><path d="M10 10a2 2 0 1 1 2.8 1.8c-.6.3-.8.7-.8 1.4"/><circle cx="12" cy="16" r=".5" fill="currentColor"/>`,
  "Playmaker": `<path d="M4 17l1.5-9 4.5 4 2-6 2 6 4.5-4 1.5 9z"/><path d="M5 20h14"/>`,
  "Impactful": `<path d="M13 3L5 13.5h6L10 21l8-10.5h-6z"/>`,
  "Solid": `<circle cx="12" cy="12" r="6.5"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/>`,
  "Low": `<path d="M12 5v13M6.5 12.5L12 18l5.5-5.5"/>`,
  "Bot": `<rect x="5" y="8" width="14" height="11" rx="2.5"/><path d="M12 8V5M9.5 13h.01M14.5 13h.01M9.5 16.5h5"/><circle cx="12" cy="4.5" r="1"/>`,
};
function tierIcon(score, word, cc) {
  if (score === "Behavior") {
    const ok = word === "Trusted" || word === "Good";
    return `<svg viewBox="0 0 38 44" aria-hidden="true"><path d="M19 2 L35 8 V21 C35 32 27 39 19 42 C11 39 3 32 3 21 V8 Z" fill="${cc}22" stroke="${cc}" stroke-width="2.6"/>`
      + (ok ? `<path d="M12 22 l5 5 l9 -11" fill="none" stroke="${cc}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`
        : `<path d="M19 13 V24" stroke="${cc}" stroke-width="3.4" stroke-linecap="round"/><circle cx="19" cy="30" r="2.2" fill="${cc}"/>`) + `</svg>`;
  }
  const frame = score === "Consistency" ? `<circle cx="22" cy="22" r="19" fill="${cc}22" stroke="${cc}" stroke-width="2.6"/>`
    : `<rect x="3" y="3" width="38" height="38" rx="11" fill="${cc}22" stroke="${cc}" stroke-width="2.6"/>`;
  return `<svg viewBox="0 0 44 44" aria-hidden="true">${frame}<g transform="translate(10 10)" fill="none" stroke="${cc}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" style="color:${cc}">${TIER_ICO[word] || ""}</g></svg>`;
}
// v6.3.4 (Miroslav): form tier pills carry the site's up chevrons (content.js CHEVRONS), not "›" marks.
const CHEV = {
  warm: ["0 1 9 7", ["M1 6.5 4.5 3 8 6.5"], "url(#bgWarm)"],
  hot: ["0 0 9 11", ["M1 9.5 4.5 6 8 9.5", "M1 5 4.5 1.5 8 5"], "#fbbf24"],
  ultra: ["0 0 9 14", ["M1 12.5 4.5 9 8 12.5", "M1 8.5 4.5 5 8 8.5", "M1 4.5 4.5 1 8 4.5"], "#22d3ee"],
};
function chevSvg(tier) {
  const [vb, paths, stroke] = CHEV[tier];
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("class", "ch"); svg.setAttribute("viewBox", vb);
  svg.innerHTML = (tier === "warm" ? '<defs><linearGradient id="bgWarm" gradientUnits="userSpaceOnUse" x1="0" y1="6.5" x2="0" y2="3">'
    + '<stop offset="0" stop-color="#ef4444"/><stop offset="1" stop-color="#fde047"/></linearGradient></defs>' : "")
    + paths.map((d) => `<path d="${d}" stroke="${stroke}"/>`).join("");
  return svg;
}
function buildLegend() {
  const box = $("bgList");
  if (box.childElementCount) return;
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  for (const [head, rows] of LEGEND) {
    // Each group stays in one column (v6.2.9).
    const grp = el("div", "bg-grp");
    box.append(grp);
    grp.append(el("div", "bg-h", head));
    for (const [[kind, a, b, list], text] of rows) {
      // A tier row (v6.2.3, Miroslav: show every rank): name, then each tier in its own colour, then a line under it.
      if (kind === "tiers") {
        const r = el("div", "bgt");
        const top = el("div", "tl");
        const nm = el("b", "", a); nm.style.color = b;
        top.append(nm);
        for (const [w, c] of list) { const t = el("span", "", w); t.style.color = c; t.style.borderColor = `color-mix(in srgb, ${c} 40%, transparent)`; top.append(t); }
        r.append(top, el("div", "tx", text));
        grp.append(r);
        continue;
      }
      const r = el("div", "bg");
      let look;
      // v6.2.9 (Miroslav): Form Elo with a level hexagon like the badges, FACEIT Elo with its level circle.
      if (kind === "hx" || kind === "fc") {
        look = el("span", "nb ic", a);
        look.prepend(markSvg(kind, list, b));
        if (kind === "hx") look.style.color = b;
      } else if (kind === "dots") { look = el("span", "dots"); for (const c of a) { const i = el("i"); i.style.background = c; look.append(i); } }
      else if (kind === "pl") {
        look = el("span", "pl", a);
        look.style.color = b;
        look.style.borderColor = `color-mix(in srgb, ${b} 45%, transparent)`;
        look.style.background = `color-mix(in srgb, ${b} 12%, transparent)`;
        if (list) look.prepend(chevSvg(list));
      } else {
        look = el("span", `nb${b === "gd" || b === "cy" ? ` ${b}` : ""}`, a);
        if (b !== "gd" && b !== "cy") look.style.color = b;
      }
      r.append(look, el("span", "", text));
      grp.append(r);
    }
  }
  // v6.3.1 (Miroslav): roles in their own full-width row across the legend.
  const roles = el("div", "bg-rl");
  roles.append(el("b", "", "Roles"));
  for (const [w, c] of ROLES) {
    const t = el("span", "", w);
    t.style.color = c; t.style.borderColor = `color-mix(in srgb, ${c} 40%, transparent)`;
    roles.append(t);
  }
  roles.append(el("small", "", "Corner emblem = second role · last 30 maps"));
  box.append(roles);
  // v6.2.6 (Miroslav): the three profile scores side by side in their own row across the legend, every tier listed.
  const band = el("div", "bg-sc");
  for (const [name, what, tiers] of SCORES) {
    const c = el("div", "sc");
    const hd = el("div", "hd");
    hd.append(el("b", "", name), el("small", "", what));
    c.append(hd);
    for (const [w, at, col] of tiers) {
      const t = el("div", "t");
      const nm = el("span", "", w); nm.style.color = col;
      const bar = el("i", "ti"); bar.innerHTML = tierIcon(name, w, col);
      t.append(bar, nm, el("em", "", at));
      c.append(t);
    }
    band.append(c);
  }
  box.append(band);
  const more = el("button", "bg-more", "Open full page with details");
  more.type = "button";
  more.addEventListener("click", () => {
    const url = chrome.runtime.getURL("legend.html");
    if (chrome.tabs?.create) chrome.tabs.create({ url }); else window.open(url, "_blank");
  });
  box.append(more);
}
// v6.2.2: open, it widens the popup (body.wide + body.leg) and lays the legend out in 3 columns; any tab click closes it.
function showLegend(open) {
  if (open) buildLegend();
  $("bgList").classList.toggle("open", open);
  $("bgBtn").setAttribute("aria-expanded", String(open));
  document.body.classList.toggle("leg", open);
  document.body.classList.toggle("wide", true);
}
$("bgBtn").addEventListener("click", () => showLegend(!$("bgList").classList.contains("open")));

function loadRank() {
  chrome.storage.sync.get({ myElo: null }, (s) => chrome.storage.local.get({ myEloSeen: 0 }, (l) => {
    const elo = eloOf(s.myElo);
    showRank(elo);
    buildLevels(elo);
    $("eloSrc").textContent = elo === null ? "auto"
      : `${elo.toLocaleString()} Elo · ${l.myEloSeen ? ago(l.myEloSeen) : "auto"}`;
  }));
}
loadRank();
chrome.storage.onChanged.addListener((c) => { if (c.myElo || c.myEloSeen) loadRank(); });

// The rating comes from your profile ("Last 30 games" average) once you've opened it;
// until then you can set it yourself.
function loadRating() {
  chrome.storage.sync.get({ rating: 1.0, ratingAuto: false, ratingLow: null, ratingHigh: null }, (v) => chrome.storage.local.get({ ratingSeen: 0 }, (l) => {
    rating.value = v.rating;
    rating.disabled = v.ratingAuto;
    const r = clean(v.rating), lo = Number(v.ratingLow), hi = Number(v.ratingHigh);
    // Same rule as the match cards: only with an auto rating, and the average kept inside the band.
    show(r, v.ratingAuto && lo > 0 && hi >= lo ? [Math.min(clean(lo), r), Math.max(clean(hi), r)] : null);
    $("ratingSrc").textContent = v.ratingAuto
      ? `From your profile · last 30 games${l.ratingSeen ? " · " + ago(l.ratingSeen) : ""}`
      : "Open My Stats on karasu.live to fill this in";
  }));
}
loadRating();
chrome.storage.onChanged.addListener((c) => { if (c.rating || c.ratingAuto || c.ratingSeen || c.ratingLow || c.ratingHigh) loadRating(); });

chrome.storage.sync.get({ ...ACC }, (v) => {
  $("autoAccept").checked = v.autoAccept;
  $("acceptDelay").value = v.acceptDelay;
  syncAccept();
});
for (const id of ["autoAccept"]) {
  $(id).addEventListener("change", () => { chrome.storage.sync.set({ [id]: $(id).checked }); syncAccept(); });
}
$("acceptDelay").addEventListener("change", (e) => {
  e.target.value = Math.round(num(e.target.value, 0, 10, 2) * 2) / 2;
  chrome.storage.sync.set({ acceptDelay: Number(e.target.value) });
});
// Settings tab: feature switches; the page scripts read the same keys.
// Defaults (v4.5.1): every switch starts on, FACEIT Elo and the tilt warning included; a saved choice is kept. Every other feature is always on.
const FEATS = { featLadder: true, featProfile: true, featSession: true, featMaps: true, featHideWL: true, featMatches: true, featFaceit: true, featTilt: true, featSynergy: true, featHidePromos: true, featNemeses: true, featSanctions: true, queueRoles: true };
const featBoxes = [...document.querySelectorAll("[data-feat]")];
// Presets (v4.8.6): one click sets every feature switch (auto-accept is left alone). The button
// whose set matches the switches lights up; after changing a switch by hand none does (custom).
const PRESETS = {
  minimal: { on: ["featHideWL", "featMatches", "featMaps", "featHidePromos", "featProfile", "featSynergy"],
    tip: "The match room (hide last-5, compact stats, map estimates), profile outlook, teammate synergy and no sidebar promos. No FACEIT Elo, session tracker, tilt warning, sanctions, nemeses or Level Bar." },
  standard: { on: ["featHideWL", "featMatches", "featMaps", "featHidePromos", "featSession", "featTilt", "featLadder", "featProfile", "featSynergy", "queueRoles"],
    tip: "Everything except FACEIT Elo, nemeses and sanctions." },
  fancy: { on: Object.keys(FEATS), tip: "Every feature switch on (the default)." },
};
const presetBtns = [...document.querySelectorAll("[data-preset]")];
function markPreset() {
  const on = new Set(featBoxes.filter((b) => b.checked).map((b) => b.dataset.feat));
  for (const btn of presetBtns) {
    const want = PRESETS[btn.dataset.preset].on;
    const match = want.length === on.size && want.every((f) => on.has(f));
    btn.classList.toggle("on", match);
    btn.setAttribute("aria-pressed", String(match));
  }
}
for (const btn of presetBtns) {
  btn.title = PRESETS[btn.dataset.preset].tip;
  btn.addEventListener("click", () => {
    const want = new Set(PRESETS[btn.dataset.preset].on);
    const set = {};
    for (const b of featBoxes) { b.checked = want.has(b.dataset.feat); set[b.dataset.feat] = b.checked; }
    chrome.storage.sync.set(set);
    countFeats();
  });
}
// Each Settings group's header shows how many of its switches are on ("4/4 on").
function countFeats() {
  markPreset();
  for (const c of document.querySelectorAll("#tabSettings .opts")) {
    const boxes = c.querySelectorAll("[data-feat], [data-opt]");
    c.querySelector(".cnt").textContent = `${[...boxes].filter((b) => b.checked).length}/${boxes.length} on`;
  }
}
function applyFeats(v) {
  for (const b of featBoxes) b.checked = v[b.dataset.feat] !== false;
  countFeats();
}
// "Matches played" (featMatches, v4.0.5) starts on until it is set (v4.3.8).
// "Show nemeses" (featNemeses, v4.0.8) replaced v4.0.6's "Hide nemeses" (featHideNemeses): carry that choice over, flipped.
chrome.storage.sync.get({ ...FEATS, featMatches: null, featNemeses: null, featHideNemeses: false }, (v) => {
  if (typeof v.featMatches !== "boolean") { v.featMatches = true; chrome.storage.sync.set({ featMatches: v.featMatches }); }
  if (typeof v.featNemeses !== "boolean") { v.featNemeses = v.featHideNemeses !== true; chrome.storage.sync.set({ featNemeses: v.featNemeses }); chrome.storage.sync.remove("featHideNemeses"); }
  applyFeats(v);
});
// "Legacy UI" (v4.9.2): the old two team cards in the match room. Off unless set, and not part of
// the presets (a layout choice, not a feature).
// The Legacy UI switch was removed (v5.0.4): clear it so nobody stays on the old two-card layout.
chrome.storage.sync.remove("featLegacy");
for (const b of featBoxes) {
  b.addEventListener("change", () => {
    chrome.storage.sync.set({ [b.dataset.feat]: b.checked });
    countFeats();
  });
}

// v3.7.4–3.8.3 had a "Preview as" box for the Queue Level Bar (local key ladderPreview); clear what it left behind.
chrome.storage.local.remove("ladderPreview");

// v2.6.7–2.6.8 had a "Preview form tier" setting (sync key previewTier); clear any value it left behind.
chrome.storage.sync.remove("previewTier");
// Before v2.7.5 these features had switches too (and v1.x had a master "on" switch); clear any
// "off" value left behind. content.js ignores these keys anyway, so this is only tidying up.
chrome.storage.sync.remove(["on", "featPanel", "featRows", "featParties", "featLeaderboard", "featClashes", "featOverviewElo", "featQueue", "featHover"]);

// Overview / Settings / Tools tabs; the popup always opens on Settings (v4.3.9). Tools (v6.1.8) holds
// Performance mode, Diagnostics and any later tool cards: new switches go there, never on Settings.
const TABS = [["tabBtnMain", "tabMain"], ["tabBtnSettings", "tabSettings"], ["tabBtnTools", "tabTools"]];
function openTab(name) {
  for (const [id, panel] of TABS) {
    const on = panel === name;
    $(id).setAttribute("aria-selected", String(on));
    $(id).tabIndex = on ? 0 : -1;
    $(panel).hidden = !on;
  }
  // Every tab is wide (Overview too since v6.3.4, Miroslav: same size as Settings / Tools); presets are Settings only.
  document.body.classList.toggle("wide", true);
  document.body.classList.toggle("main", name === "tabMain");
  document.body.classList.toggle("set", name === "tabSettings");
  if (name === "tabTools") toolsOpen();
  if ($("bgList")?.classList.contains("open")) showLegend(false);
}
for (const [id, panel] of TABS) $(id).addEventListener("click", () => openTab(panel));
document.querySelector(".tabs").addEventListener("keydown", (e) => {
  if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
  const i = TABS.findIndex(([id]) => $(id).getAttribute("aria-selected") === "true");
  const [next] = TABS[(i + (e.key === "ArrowRight" ? 1 : TABS.length - 1)) % TABS.length];
  $(next).click();
  $(next).focus();
});
openTab("tabSettings");
// Before v4.3.9 the last open tab was remembered (local key popupTab); clear what it left behind.
chrome.storage.local.remove("popupTab");

rating.addEventListener("input", () => show(clean(rating.value), null));
rating.addEventListener("change", () => chrome.storage.sync.set({ rating: clean(rating.value) }));

// Stream overlay (v5.9.8): saves overlay.html with your Steam ID filled in, for an OBS Browser source
// (Local file). OBS can't run the extension, so the file reads Karasu's public player API by itself.
chrome.storage.sync.get({ mySteam: null }, ({ mySteam }) => {
  const ok = /^\d{17}$/.test(String(mySteam || ""));
  $("obsSave").disabled = !ok;
  if (!ok) $("obsHint").textContent = "Open karasu.live signed in first";
  $("obsSave").addEventListener("click", async () => {
    const html = (await (await fetch(chrome.runtime.getURL("overlay.html"))).text()).replace("__STEAM_ID__", String(mySteam));
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([html], { type: "text/html" }));
    a.download = "karasu-overlay.html";
    document.body.append(a);
    a.click();
    a.remove();
    $("obsSave").textContent = "Saved ✓";
  });
});

// ---------- Tools tab (v6.1.8) ----------
// Performance mode (sync perfMode, off unless turned on): content.js ends our animations at once, checks
// page changes once a second and holds redraws in background tabs.
chrome.storage.sync.get({ perfMode: false }, (v) => { $("perfMode").checked = v.perfMode === true; });
$("perfMode").addEventListener("change", () => chrome.storage.sync.set({ perfMode: $("perfMode").checked }));
// Display (v6.2.0): Mute animations (sync featMuteAnim, off unless turned on) stops our glows, pulses and
// shimmers but keeps colours.
chrome.storage.sync.get({ featMuteAnim: false }, (v) => { $("featMuteAnim").checked = v.featMuteAnim === true; });
$("featMuteAnim").addEventListener("change", () => chrome.storage.sync.set({ featMuteAnim: $("featMuteAnim").checked }));
{
  const cores = navigator.hardwareConcurrency || 0, mem = navigator.deviceMemory || 0; // deviceMemory is capped at 8
  const bits = [cores && `${cores} CPU threads`, mem && `${mem >= 8 ? "8+" : mem} GB memory`].filter(Boolean);
  $("devInfo").textContent = bits.length ? `This PC: ${bits.join(" · ")}` : "This PC: unknown";
  $("devRec").hidden = !((cores && cores <= 4) || (mem && mem <= 4));
}

// Diagnostics: each open karasu.live tab keeps its counters in storage.local "diag:<id>" (content.js);
// here they are added up. Tabs that haven't reported for a day are dropped.
const DIAG_DAY = 24 * 3600e3;
const fmtMs = (ms) => (ms >= 1000 ? `${(ms / 1000).toFixed(1)} s` : `${Math.round(ms)} ms`);
const fmtKB = (b) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
const agoShort = (t) => (t ? ago(t) : "never");
let apiTest = null; // { ok, ms, at, msg } from "Test now"
function readDiag(cb) {
  chrome.storage.local.get(null, (all) => {
    const now = Date.now(), tabs = [], old = [];
    let lc = 0, lcChars = 0;
    for (const [k, v] of Object.entries(all || {})) {
      if (k.startsWith("lc:")) { lc++; lcChars += JSON.stringify(v).length; }
      else if (k.startsWith("diag:")) { if (v && now - v.t < DIAG_DAY) tabs.push(v); else old.push(k); }
    }
    if (old.length) chrome.storage.local.remove(old);
    const sum = { req: 0, ok: 0, err: 0, r429: 0, ms: 0, slowMs: 0, merged: 0, hit: 0, stale: 0, miss: 0, draws: 0, drawMs: 0,
      maxDrawMs: 0, skipped: 0, jsErr: 0, lastOk: 0, lastErr: null, since: 0 };
    for (const d of tabs) {
      for (const k of ["req", "ok", "err", "r429", "ms", "merged", "hit", "stale", "miss", "draws", "drawMs", "skipped", "jsErr"]) sum[k] += d[k] || 0;
      sum.slowMs = Math.max(sum.slowMs, d.slowMs || 0);
      sum.maxDrawMs = Math.max(sum.maxDrawMs, d.maxDrawMs || 0);
      sum.lastOk = Math.max(sum.lastOk, d.lastOk || 0);
      if (d.lastErr && (!sum.lastErr || d.lastErr.t > sum.lastErr.t)) sum.lastErr = d.lastErr;
      if (d.since && (!sum.since || d.since < sum.since)) sum.since = d.since;
    }
    chrome.storage.local.getBytesInUse(null, (bytes) => cb({ sum, tabs, lc, lcChars, bytes }));
  });
}
function healthOf(s) {
  if (apiTest && (!s.lastOk || apiTest.at > s.lastOk)) {
    return apiTest.ok ? ["ok", "Karasu API is up", `Answered in ${fmtMs(apiTest.ms)} · ${ago(apiTest.at)}`]
      : ["bad", "Karasu API isn't answering", apiTest.msg];
  }
  if (!s.req) return ["", "Karasu API", "No requests yet: open karasu.live, or Test now"];
  const recentErr = s.lastErr && s.lastErr.where === "api" && s.lastErr.t > s.lastOk;
  if (recentErr && s.lastErr.msg === "HTTP 429") return ["warn", "Rate limited by Karasu", `Last answer ${agoShort(s.lastOk)}; the extension waits and retries`];
  if (recentErr) return ["bad", "Karasu API is failing", `Last good answer ${agoShort(s.lastOk)}`];
  if (s.err / s.req > 0.1) return ["warn", "Karasu API is patchy", `${Math.round((s.err / s.req) * 100)}% of requests failed`];
  return ["ok", "Karasu API is up", `Last answer ${agoShort(s.lastOk)}`];
}
let lastReport = null;
function renderDiag() {
  readDiag(({ sum: s, tabs, lc, lcChars, bytes }) => {
    const [tone, text, sub] = healthOf(s);
    $("hDot").className = `dot ${tone}`;
    $("hText").textContent = text;
    $("hSub").textContent = sub;
    $("dSince").textContent = s.since ? ago(s.since) : "–";
    $("dReq").textContent = s.req.toLocaleString();
    $("dErr").textContent = `${s.err.toLocaleString()} · ${s.r429.toLocaleString()}`;
    $("dMs").textContent = s.req ? `${fmtMs(s.ms / s.req)} · ${fmtMs(s.slowMs)}` : "–";
    $("dMerged").textContent = s.merged.toLocaleString();
    $("dDraws").replaceChildren(s.draws.toLocaleString());
    if (s.skipped) {
      const held = document.createElement("small");
      held.textContent = ` (+${s.skipped.toLocaleString()} held)`;
      held.title = "Redraws Performance mode held back while the tab was in the background";
      $("dDraws").append(held);
    }
    $("dDrawMs").textContent = s.draws ? `${fmtMs(s.drawMs / s.draws)} · ${fmtMs(s.maxDrawMs)}` : "–";
    $("dTabs").textContent = String(tabs.length);
    const e = s.lastErr;
    $("dLast").className = e ? "lerr" : "lerr none";
    $("dLast").textContent = e ? `Last error (${e.where}, ${ago(e.t)}): ${e.msg}` : "No errors";
    const looks = s.hit + s.stale + s.miss;
    $("cEntries").replaceChildren(lc.toLocaleString());
    if (lc) { const sz = document.createElement("small"); sz.textContent = ` · ${fmtKB(lcChars)}`; $("cEntries").append(sz); }
    $("cRate").textContent = looks ? `${Math.round(((s.hit + s.stale) / looks) * 100)}% of ${looks.toLocaleString()}` : "–";
    $("cRate").title = looks ? `${s.hit} fresh, ${s.stale} shown while refreshing, ${s.miss} asked Karasu` : "";
    $("cSum").textContent = lc ? `${lc.toLocaleString()} saved answer${lc === 1 ? "" : "s"}${looks ? ` · ${Math.round(((s.hit + s.stale) / looks) * 100)}% from cache` : ""}` : "Empty";
    $("cStore").textContent = `${fmtKB(bytes)} of ${fmtKB(chrome.storage.local.QUOTA_BYTES || 10485760)}`;
    // The report leaves out your Steam ID and Elo; settings are the switches only.
    const sw = Object.fromEntries(featBoxes.map((b) => [b.dataset.feat, b.checked]));
    lastReport = {
      version: chrome.runtime.getManifest().version, at: new Date().toISOString(), browser: navigator.userAgent,
      device: { cores: navigator.hardwareConcurrency, memoryGB: navigator.deviceMemory }, perfMode: $("perfMode").checked,
      autoAccept: $("autoAccept").checked, switches: sw, totals: s, apiTest, cache: { entries: lc, chars: lcChars, storageBytes: bytes },
      tabs: tabs.map((d) => ({ page: d.page, v: d.v, perf: d.perf, req: d.req, err: d.err, draws: d.draws, lastErr: d.lastErr, seen: new Date(d.t).toISOString() })),
    };
  });
}
// "Details" buttons (v6.1.9): the cards show a summary; the numbers and buttons open on click.
for (const b of document.querySelectorAll("#tabTools .more")) {
  b.addEventListener("click", () => {
    const open = b.getAttribute("aria-expanded") !== "true";
    b.setAttribute("aria-expanded", String(open));
    b.textContent = open ? "Hide" : "Details";
    $(b.getAttribute("aria-controls")).hidden = !open;
  });
}
let diagTimer = 0, toolsOn = false;
function toolsOpen() {
  toolsOn = true;
  renderDiag();
}
chrome.storage.onChanged.addListener((c, area) => {
  if (!toolsOn || area !== "local" || !Object.keys(c).some((k) => k.startsWith("diag:") || k.startsWith("lc:"))) return;
  clearTimeout(diagTimer);
  diagTimer = setTimeout(renderDiag, 300);
});
setInterval(() => { if (toolsOn && !$("tabTools").hidden) renderDiag(); }, 15000); // keeps the "x min ago" fresh
$("hTest").addEventListener("click", async () => {
  const b = $("hTest");
  b.disabled = true;
  b.textContent = "Testing…";
  const t0 = performance.now();
  try {
    const r = await fetch("https://api.karasu.live/v1/graphql", { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ query: "query { __typename }" }), signal: AbortSignal.timeout(10000) });
    const j = r.ok ? await r.json() : null;
    apiTest = { ok: !!j?.data, ms: performance.now() - t0, at: Date.now(), msg: r.ok ? "Answered, but not as expected" : `HTTP ${r.status}${r.status === 429 ? " (rate limited)" : ""}` };
  } catch (e) {
    apiTest = { ok: false, ms: performance.now() - t0, at: Date.now(), msg: e?.name === "TimeoutError" ? "No answer within 10 s" : "Couldn't reach Karasu (offline?)" };
  }
  b.disabled = false;
  b.textContent = "Test now";
  renderDiag();
});
$("cClear").addEventListener("click", () => {
  chrome.storage.local.get(null, (all) => {
    const keys = Object.keys(all || {}).filter((k) => k.startsWith("lc:"));
    const done = () => { $("cClear").textContent = "Cleared ✓"; renderDiag(); setTimeout(() => { $("cClear").textContent = "Clear cache"; }, 1500); };
    keys.length ? chrome.storage.local.remove(keys, done) : done();
  });
});
$("dReset").addEventListener("click", () => {
  // Tell open tabs to start again from zero first, then forget what they had reported.
  chrome.storage.local.set({ diagReset: Date.now() }, () => chrome.storage.local.get(null, (all) => {
    chrome.storage.local.remove(Object.keys(all || {}).filter((k) => k.startsWith("diag:")), () => {
      apiTest = null;
      renderDiag();
    });
  }));
});
$("dCopy").addEventListener("click", async () => {
  if (!lastReport) return;
  try {
    await navigator.clipboard.writeText(JSON.stringify(lastReport, null, 2));
    $("dCopy").textContent = "Copied ✓";
  } catch { $("dCopy").textContent = "Couldn't copy"; }
  setTimeout(() => { $("dCopy").textContent = "Copy report"; }, 1500);
});
