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

// Overview / Settings tabs; the popup always opens on Settings (v4.3.9).
function openTab(name) {
  for (const [id, panel] of [["tabBtnMain", "tabMain"], ["tabBtnSettings", "tabSettings"]]) {
    const on = panel === name;
    $(id).setAttribute("aria-selected", String(on));
    $(id).tabIndex = on ? 0 : -1;
    $(panel).hidden = !on;
  }
  // Settings lays its groups out side by side, so the popup is wider there.
  document.body.classList.toggle("wide", name === "tabSettings");
}
$("tabBtnMain").addEventListener("click", () => openTab("tabMain"));
$("tabBtnSettings").addEventListener("click", () => openTab("tabSettings"));
document.querySelector(".tabs").addEventListener("keydown", (e) => {
  if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
  const next = $("tabBtnMain").getAttribute("aria-selected") === "true" ? "tabBtnSettings" : "tabBtnMain";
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
