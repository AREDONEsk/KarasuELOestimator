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

// Badge legend (v6.2.1; v6.3.9, Miroslav: only as the full page): the button opens legend.html in a new tab.
$("bgBtn").addEventListener("click", () => {
  const url = chrome.runtime.getURL("legend.html");
  if (chrome.tabs?.create) chrome.tabs.create({ url }); else window.open(url, "_blank");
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
// Defaults (v4.5.1): every switch starts on, the tilt warning included, except Saved parties (off since v7.8.6, Miroslav); a saved choice is kept. Every other feature is always on.
const FEATS = { featLadder: true, featProfile: true, featSession: true, featMaps: true, featHideWL: true, featMatches: true, featTilt: true, featHidePromos: true, featXp: true, featSavedParties: false, queueRoles: true };
const featBoxes = [...document.querySelectorAll("[data-feat]")];
// Fancy Queue Page (v7.0.7): on for everyone since v7.4.4, unless switched off here, on the queue page or with the Minimal preset.
const fancyBox = document.querySelector('[data-opt="featFancyQueue"]');
const presetBoxes = [...featBoxes.filter((b) => b.dataset.feat !== "featSavedParties"), fancyBox]; // Saved parties is off by default and your own choice: presets leave it alone
const boxKey = (b) => b.dataset.feat || b.dataset.opt;
// Presets (v4.8.6): one click sets every feature switch (auto-accept is left alone). The button
// whose set matches the switches lights up; after changing a switch by hand none does (custom).
const PRESETS = {
  minimal: { on: ["featHideWL", "featMatches", "featMaps", "featHidePromos", "featProfile"],
    tip: "The match room (hide last-5, compact stats, map estimates), profile outlook and no sidebar promos. No roles, session tracker, tilt warning, Level Bar, XP rank visuals or Fancy Queue Page." },
  standard: { on: ["featHideWL", "featMatches", "featMaps", "queueRoles", "featHidePromos", "featLadder", "featProfile", "featXp", "featFancyQueue"],
    tip: "Everything except the session tracker and tilt warning." },
  fancy: { on: [...Object.keys(FEATS).filter((k) => k !== "featSavedParties"), "featFancyQueue"], tip: "Every feature switch on, the Fancy Queue Page included. Saved parties stays as you set it." },
};
const presetBtns = [...document.querySelectorAll("[data-preset]")];
function markPreset() {
  const on = new Set(presetBoxes.filter((b) => b.checked).map(boxKey));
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
    for (const b of presetBoxes) { b.checked = want.has(boxKey(b)); set[boxKey(b)] = b.checked; }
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
chrome.storage.sync.get({ ...FEATS, featMatches: null, }, (v) => {
  if (typeof v.featMatches !== "boolean") { v.featMatches = true; chrome.storage.sync.set({ featMatches: v.featMatches }); }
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

// Unset = on, except after "Keep current design" on the old page (same rule as content.js).
chrome.storage.sync.get({ featFancyQueue: null, fancyKeep: false, fancyAsked: false }, (v) => {
  fancyBox.checked = typeof v.featFancyQueue === "boolean" ? v.featFancyQueue : !(v.fancyKeep === true || v.fancyAsked === true);
  countFeats();
});
fancyBox.addEventListener("change", () => { chrome.storage.sync.set({ featFancyQueue: fancyBox.checked, fancyStay: false }); countFeats(); });
chrome.storage.onChanged.addListener((c, area) => { if (area === "sync" && c.featFancyQueue) { fancyBox.checked = c.featFancyQueue.newValue === true; countFeats(); } });

// v3.7.4–3.8.3 had a "Preview as" box for the Queue Level Bar (local key ladderPreview); clear what it left behind.
chrome.storage.local.remove("ladderPreview");

// v2.6.7–2.6.8 had a "Preview form tier" setting (sync key previewTier); clear any value it left behind.
chrome.storage.sync.remove("previewTier");
// Before v2.7.5 these features had switches too (and v1.x had a master "on" switch); clear any
// "off" value left behind. content.js ignores these keys anyway, so this is only tidying up.
chrome.storage.sync.remove(["on", "featPanel", "featRows", "featParties", "featLeaderboard", "featClashes", "featOverviewElo", "featQueue", "featFaceit", "featSynergy", "featSanctions", "featHover", "featNemeses", "featHideNemeses"]);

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
// v7.9.7: that API needs a personal key: the one the whole extension uses since v8.0.9 (setup.html). It is kept in local
// storage only (obsKey, never synced), and goes to Karasu's API and into the saved file.
const obsKeyOk = KeeApi.okKey;
chrome.storage.sync.get({ mySteam: null }, ({ mySteam }) => chrome.storage.local.get({ obsKey: "" }, ({ obsKey }) => {
  const ok = /^\d{17}$/.test(String(mySteam || ""));
  const field = $("obsKey"), hint = $("obsHint"), usual = hint.textContent;
  const value = () => field.value.trim();
  const draw = () => {
    const k = value();
    $("obsSave").disabled = !ok || !obsKeyOk(k);
    $("obsSave").textContent = "Save file";
    hint.textContent = !ok ? "Open karasu.live signed in first" : !k ? "Needs your Karasu API key" : !obsKeyOk(k) ? "That doesn't look like a Karasu API key" : usual;
  };
  field.value = obsKey;
  draw();
  field.addEventListener("input", () => {
    draw();
    const k = value();
    if (!k) chrome.storage.local.remove(["obsKey", "apiKeyBad"]);
    else if (obsKeyOk(k)) chrome.storage.local.set({ obsKey: k, apiKeyBad: 0 });
  });
  $("obsSave").addEventListener("click", async () => {
    const html = (await (await fetch(chrome.runtime.getURL("overlay.html"))).text())
      .replace("__STEAM_ID__", String(mySteam)).replace("__API_KEY__", () => value());
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([html], { type: "text/html" }));
    a.download = "karasu-overlay.html";
    document.body.append(a);
    a.click();
    a.remove();
    $("obsSave").textContent = "Saved ✓";
  });
}));

// ---------- Tools tab (v6.1.8) ----------
// Performance mode (sync perfMode, off unless turned on): content.js ends our animations at once, checks
// page changes once a second and holds redraws in background tabs.
chrome.storage.sync.get({ perfMode: false }, (v) => { $("perfMode").checked = v.perfMode === true; });
$("perfMode").addEventListener("change", () => chrome.storage.sync.set({ perfMode: $("perfMode").checked }));
// No API mode (v7.8.9, noapi.js): the switch (sync noApi, off unless turned on) blocks every request to Karasu's API in open
// Karasu tabs. It also turns itself on while the API doesn't answer (local noApiAuto); a good "Test now" ends that.
// Since v8.0.9 it is also on without a working API key (local obsKey, apiKeyBad); setup.html is where the key goes.
let napiHand = false, napiAuto = null, keyThere = false, keyBad = 0, toolsOn = false;
const openSetup = () => { chrome.tabs.create({ url: chrome.runtime.getURL("setup.html") }); window.close(); };
$("keyBtn").addEventListener("click", openSetup);
$("napiGo").addEventListener("click", openSetup);
function napiShow() {
  const why = napiHand ? "hand" : !keyThere ? "key" : keyBad ? "bad" : napiAuto ? "auto" : "";
  $("noApi").checked = napiHand;
  $("napiNote").hidden = !why;
  $("napiNote").classList.toggle("info", why === "key");
  $("napiGo").hidden = why !== "key" && why !== "bad";
  $("napiGo").textContent = why === "bad" ? "Change my key" : "Set up my key";
  [$("napiT").textContent, $("napiS").textContent] = {
    hand: ["No API mode is on.", "Some features are hidden. Turn it off in the Tools tab."],
    key: ["Add your free Karasu API key.", "Without it, only win chance, Elo estimates and FORM work."],
    bad: ["Your Karasu API key doesn't work.", "Until you change it, only win chance, Elo estimates and FORM work."],
    auto: ["No API mode turned itself on.", "Karasu's API isn't answering, so some features are hidden. It switches back when Karasu answers; the extension tries once a day."],
  }[why] || ["", ""];
  $("napiCard").classList.toggle("on", napiHand || why === "auto");
  $("keyCard").className = `card ky ${keyThere && !keyBad ? "ok" : "no"}`;
  $("keyHint").textContent = !keyThere ? "Not set up: many features are hidden" : keyBad ? (keyBad === 403 ? "Karasu turned off API access for it" : "Karasu didn't accept it") : "Saved on this computer";
  $("keyBtn").textContent = keyThere ? "Change" : "Set up";
  $("hTest").disabled = napiHand || !keyThere;
  if (toolsOn) renderDiag();
}
chrome.storage.sync.get({ noApi: false }, (v) => { napiHand = v.noApi === true; chrome.storage.local.get({ noApiAuto: null, obsKey: "", apiKeyBad: 0 }, (w) => { napiAuto = w.noApiAuto || null; keyThere = KeeApi.okKey(w.obsKey); keyBad = Number(w.apiKeyBad) || 0; napiShow(); }); });
$("noApi").addEventListener("change", () => { napiHand = $("noApi").checked; chrome.storage.sync.set({ noApi: napiHand }); napiShow(); });
chrome.storage.onChanged.addListener((c, area) => {
  if (area === "sync" && c.noApi) napiHand = c.noApi.newValue === true;
  else if (area === "local" && (c.noApiAuto || c.obsKey || c.apiKeyBad)) {
    if (c.noApiAuto) napiAuto = c.noApiAuto.newValue || null;
    if (c.obsKey) keyThere = KeeApi.okKey(c.obsKey.newValue);
    if (c.apiKeyBad) keyBad = Number(c.apiKeyBad.newValue) || 0;
  } else return;
  napiShow();
});
// Display (v6.2.0): Mute animations (sync featMuteAnim, off unless turned on) stops our glows, pulses and
// shimmers but keeps colours.
chrome.storage.sync.get({ featMuteAnim: false }, (v) => { $("featMuteAnim").checked = v.featMuteAnim === true; });
$("featMuteAnim").addEventListener("change", () => chrome.storage.sync.set({ featMuteAnim: $("featMuteAnim").checked }));
// Steam friends (sync featSteamFriends, off unless turned on): needs Chrome's access to steamcommunity.com. Turning it on
// opens steam.html, which says what is read and where it goes before it asks (v7.6.5, Chrome Web Store disclosure
// rules); turning it off gives the access back.
{
  const STEAM = { origins: ["https://steamcommunity.com/*"] }, box = $("featSteamFriends");
  chrome.storage.sync.get({ featSteamFriends: false }, async (v) => {
    box.checked = v.featSteamFriends === true && await chrome.permissions.contains(STEAM);
  });
  box.addEventListener("change", () => {
    if (box.checked) {
      box.checked = false; // on once you agree on that page
      chrome.tabs.create({ url: chrome.runtime.getURL("steam.html") });
    } else {
      chrome.storage.sync.set({ featSteamFriends: false });
      chrome.storage.local.remove("steamFriends");
      chrome.permissions.remove(STEAM).catch(() => {});
    }
  });
}
{
  const cores = navigator.hardwareConcurrency || 0, mem = navigator.deviceMemory || 0; // deviceMemory is capped at 8
  const bits = [cores && `${cores} CPU threads`, mem && `${mem >= 8 ? "8+" : mem} GB memory`].filter(Boolean);
  $("devInfo").textContent = bits.length ? `This PC: ${bits.join(" · ")}` : "This PC: unknown";
  $("devRec").hidden = !((cores && cores <= 4) || (mem && mem <= 4));
}

// Match found alert (v6.4.5): alert.js plays it in karasu.live tabs; background.js brings the tab to front.
{
  const D = keeSound.DEFAULTS;
  const sel = $("alertSound");
  for (const [k, name] of Object.entries(keeSound.SOUNDS)) sel.append(new Option(name, k));
  const vol = $("alertVolume");
  const showVol = () => { $("alertVolVal").textContent = `${vol.value}%`; };
  const subs = () => {
    $("alertSubs").classList.toggle("off", !$("featMatchAlert").checked);
    $("alertSubs").classList.toggle("soff", !$("alertSoundOn").checked); // dimmed, but Test still previews
  };
  chrome.storage.sync.get(D, (v) => {
    $("featMatchAlert").checked = v.featMatchAlert !== false;
    sel.value = v.alertSound in keeSound.SOUNDS ? v.alertSound : D.alertSound;
    vol.value = Math.round((Number(v.alertVolume) >= 0 ? Number(v.alertVolume) : D.alertVolume) * 100);
    $("alertSoundOn").checked = v.alertSoundOn === true;
    $("alertRepeat").checked = v.alertRepeat !== false;
    $("alertFront").checked = v.alertFront !== false;
    showVol();
    subs();
  });
  for (const id of ["featMatchAlert", "alertSoundOn", "alertRepeat", "alertFront"])
    $(id).addEventListener("change", () => { chrome.storage.sync.set({ [id]: $(id).checked }); subs(); });
  let ctx = null;
  const test = () => {
    ctx = ctx || new AudioContext();
    ctx.resume().then(() => keeSound.play(ctx, sel.value, vol.value / 100));
  };
  sel.addEventListener("change", () => { chrome.storage.sync.set({ alertSound: sel.value }); test(); });
  vol.addEventListener("input", showVol);
  vol.addEventListener("change", () => { chrome.storage.sync.set({ alertVolume: vol.value / 100 }); test(); });
  $("alertTest").addEventListener("click", test);
}

// Launcher mode (v6.4.6): content.js trims Karasu's sidebar to My stats / Queue / Leaderboard (+ a ☰ More menu).
// "Open app window" opens karasu.live in a popup window: no tabs or address bar, and no new permission needed.
{
  const subs = () => $("launchSubs").classList.toggle("off", !$("featLauncher").checked);
  chrome.storage.sync.get({ featLauncher: false, launcherApp: true }, (v) => {
    $("featLauncher").checked = v.featLauncher === true;
    $("launcherApp").checked = v.launcherApp !== false;
    subs();
  });
  for (const id of ["featLauncher", "launcherApp"])
    $(id).addEventListener("change", () => { chrome.storage.sync.set({ [id]: $(id).checked }); subs(); });
  $("launchOpen").addEventListener("click", () => {
    const url = "https://karasu.live/play?kee-app=1";
    if (chrome.windows?.create) chrome.windows.create({ url, type: "popup", width: 1280, height: 820, focused: true });
    else window.open(url, "_blank", "popup,width=1280,height=820");
    window.close();
  });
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
      if (k.startsWith("ka:")) { lc++; lcChars += JSON.stringify(v).length; }
      else if (k.startsWith("diag:")) { if (v && now - v.t < DIAG_DAY) tabs.push(v); else old.push(k); }
    }
    if (old.length) chrome.storage.local.remove(old);
    const sum = { req: 0, ok: 0, err: 0, r429: 0, ms: 0, slowMs: 0, hit: 0, stale: 0, miss: 0, draws: 0, drawMs: 0,
      maxDrawMs: 0, skipped: 0, jsErr: 0, lastOk: 0, lastErr: null, since: 0 };
    for (const d of tabs) {
      for (const k of ["req", "ok", "err", "r429", "ms", "hit", "stale", "miss", "draws", "drawMs", "skipped", "jsErr"]) sum[k] += d[k] || 0;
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
  if (napiHand) return ["warn", "No API mode is on", "Nothing is asked from Karasu"];
  if (!keyThere) return ["warn", "No API key yet", "Nothing is asked from Karasu without one"];
  if (keyBad) return ["bad", "Your API key doesn't work", "Change it on the key page"];
  if (napiAuto) return ["bad", "Karasu API isn't answering", `No API mode is on; next try ${new Date(napiAuto.next).toLocaleString([], { weekday: "short", hour: "2-digit", minute: "2-digit" })}`];
  if (apiTest && (!s.lastOk || apiTest.at > s.lastOk)) {
    return apiTest.ok ? ["ok", "Karasu API is up", `Answered in ${fmtMs(apiTest.ms)} · ${ago(apiTest.at)}`]
      : ["bad", "Karasu API isn't answering", apiTest.msg];
  }
  if (!s.req) return ["", "Karasu API", "No requests yet: open karasu.live, or Test now"];
  const recentErr = s.lastErr && s.lastErr.where === "api" && s.lastErr.t > s.lastOk;
  if (recentErr && s.lastErr.msg === "HTTP 429") return ["warn", "Rate limited by Karasu", `Karasu allows 10 requests a minute; the extension waits`];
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
      device: { cores: navigator.hardwareConcurrency, memoryGB: navigator.deviceMemory }, perfMode: $("perfMode").checked, noApi: napiHand ? "on" : napiAuto ? "auto" : "off",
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
let diagTimer = 0;
function toolsOpen() {
  toolsOn = true;
  renderDiag();
}
chrome.storage.onChanged.addListener((c, area) => {
  if (!toolsOn || area !== "local" || !Object.keys(c).some((k) => k.startsWith("diag:") || k.startsWith("ka:"))) return;
  clearTimeout(diagTimer);
  diagTimer = setTimeout(renderDiag, 300);
});
setInterval(() => { if (toolsOn && !$("tabTools").hidden) renderDiag(); }, 15000); // keeps the "x min ago" fresh
$("hTest").addEventListener("click", async () => {
  const b = $("hTest");
  if (napiHand) return;
  b.disabled = true;
  b.textContent = "Testing…";
  const t0 = performance.now();
  const { obsKey } = await chrome.storage.local.get({ obsKey: "" }), r = await KeeApi.test(obsKey);
  const msg = { 0: "Couldn't reach Karasu (offline?)", 401: "Karasu didn't accept your key", 403: "Karasu turned off API access for your key", 429: "Too many requests this minute, try again soon" }[r.code] || `HTTP ${r.code}`;
  apiTest = { ok: r.ok, ms: performance.now() - t0, at: Date.now(), msg };
  if (r.ok) chrome.storage.local.set({ apiKeyBad: 0 });
  else if (r.code === 401 || r.code === 403) chrome.storage.local.set({ apiKeyBad: r.code });
  if (apiTest.ok && napiAuto) chrome.storage.local.set({ noApiAuto: null });
  b.disabled = napiHand || !keyThere;
  b.textContent = "Test now";
  renderDiag();
});
$("cClear").addEventListener("click", () => {
  chrome.storage.local.get(null, (all) => {
    const keys = Object.keys(all || {}).filter((k) => k.startsWith("ka:"));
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
