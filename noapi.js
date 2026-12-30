// Page only mode ("No API mode", v7.8.9, Miroslav). Loaded before every other content script. While it is on, nothing is asked from
// Karasu and the extension works from what the page itself shows. This wraps the extension's own fetch (its isolated copy; Karasu's
// page keeps its own). Since v8.0.9 Karasu's public API (api.js) is the only address that ever gets through: the addresses Karasu's
// own website uses stay blocked in every mode, as Karasu's API rules ask. It is on:
//  - by hand: sync noApi, the switch in the popup's Tools tab;
//  - without an API key (storage.local obsKey), or with one Karasu refused (apiKeyBad): a box on the page links to the key page;
//  - by itself: storage.local noApiAuto { t: since, next: next try }, when Karasu's API stops answering. Then one test a day
//    (all tabs together), and it goes off with the first good answer.
(() => {
  "use strict";
  const AUTO = "noApiAuto", KEY = "obsKey", BAD = "apiKeyBad";
  const X_KEY = "noApiShut"; // storage.local: why() of the box that was closed (all tabs, until the reason changes)
  const DAY = 24 * 3600e3, FAILS = 5, FAIL_FOR = 2 * 60e3;
  let hand = false, auto = null, key = false, bad = 0, known = false, shut = "";
  const why = () => (hand ? "hand" : !key ? "key" : bad ? "bad" : auto ? "auto" : "");
  const on = () => !!why();
  const okKey = (k) => /^[\w.~+/=-]{20,}$/.test(k || "");
  const subs = [];
  const alive = () => { try { return !!chrome.runtime?.id; } catch { return false; } };
  const put = (v, k = AUTO) => { try { chrome.storage.local.set({ [k]: v }); } catch { /* extension reloaded */ } };
  const real = globalThis.fetch.bind(globalThis);
  const kind = (url) => {
    try {
      const u = new URL(typeof url === "string" ? url : url?.url || String(url), location.href);
      if (u.hostname === "api.karasu.live") return u.pathname.startsWith("/public/v1/") ? "api" : u.pathname.startsWith("/avatars/") || /\.(png|jpe?g|webp|gif|avif)$/i.test(u.pathname) ? null : "site";
      return u.hostname === "karasu.live" && u.pathname.startsWith("/api/") ? "site" : null;
    } catch { return null; }
  };
  // Does an answer mean "the API is broken"? Too fast (429), a wrong key (401, 403: api.js notes it) or an unknown player (400, 404) don't.
  const refused = (res) => (res.status === 429 ? null : res.status >= 500);

  // ---------- switching itself on ----------
  // FAILS bad answers in a row over at least FAIL_FOR, with nothing good in between. When there was no answer at all it may
  // be this computer's connection, so Karasu's website has to answer first.
  let fails = 0, firstFail = 0, checking = false;
  async function note(broken, noAnswer) {
    if (broken === null || on()) return;
    if (!broken) { fails = 0; return; }
    if (!fails++) firstFail = Date.now();
    if (fails < FAILS || Date.now() - firstFail < FAIL_FOR || checking) return;
    checking = true;
    try {
      if (noAnswer && !(navigator.onLine !== false && (await real(`${location.origin}/robots.txt`, { method: "HEAD", cache: "no-store" })).status < 500)) return;
      if (!on() && fails >= FAILS && alive()) { setAuto({ t: Date.now(), next: Date.now() + DAY }); put(auto); }
    } catch { /* the website doesn't answer either */ } finally { checking = false; }
  }
  globalThis.fetch = async (url, opts) => {
    const k = kind(url);
    if (!k) return real(url, opts);
    if (k === "site") throw new Error("Not part of Karasu's public API");
    if (!known) await ready;
    if (on()) throw new Error("No API mode is on");
    let res;
    try { res = await real(url, opts); } catch (e) { if (e?.name !== "AbortError") note(true, true); throw e; }
    note(refused(res), false);
    return res;
  };

  // ---------- one test a day ----------
  let testing = false;
  async function test() {
    if (testing || why() !== "auto" || !alive()) return;
    testing = true;
    setAuto({ ...auto, next: Date.now() + DAY }); put(auto); // first, so the other tabs don't ask too
    let broken = true;
    try {
      const k = await new Promise((ok) => chrome.storage.local.get({ [KEY]: "" }, (v) => ok(v?.[KEY])));
      broken = refused(await real("https://api.karasu.live/public/v1/me", { headers: { authorization: `Bearer ${k}` }, credentials: "omit", signal: AbortSignal.timeout(10000) }));
    } catch { /* no answer */ }
    testing = false;
    if (broken === false && auto) { fails = 0; setAuto(null); put(null); }
  }
  const timer = setInterval(() => {
    if (!alive()) { clearInterval(timer); host?.remove(); return; }
    if (auto && !hand && Date.now() >= auto.next) test();
  }, 60e3);

  // ---------- the red box ----------
  const CSS = `
    :host { all: initial; }
    .b { position: fixed; right: 16px; bottom: 16px; z-index: 2147483000; box-sizing: border-box; width: min(330px, calc(100vw - 32px)); padding: 12px 14px; border: 1px solid #ef4444; border-radius: 10px;
      background: #2a0d10; color: #fecaca; box-shadow: 0 10px 30px rgba(0,0,0,.55); font: 500 12.5px/1.45 Inter, "Segoe UI", system-ui, sans-serif; }
    b { display: block; padding-right: 24px; color: #fff; font-size: 13.5px; }
    p { margin: 4px 0 0; }
    button { all: unset; box-sizing: border-box; cursor: pointer; border-radius: 6px; font-weight: 700; }
    button:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
    .go { margin-top: 10px; padding: 7px 14px; background: #16b4dc; color: #041318; } .go:hover { background: #3cc8ea; }
    .b.info { border-color: rgba(22,180,220,.6); background: #0d1118; color: #c7cad1; }
    .x { position: absolute; top: 8px; right: 8px; width: 24px; height: 24px; text-align: center; font-size: 16px; line-height: 24px; } .x:hover { background: rgba(255,255,255,.12); color: #fff; }`;
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt) e.textContent = txt; return e; };
  let host = null, drawn = "";
  function draw() {
    const w = why();
    if (!w || shut === w || !alive()) { host?.remove(); host = null; return; }
    if (host?.isConnected && w === drawn) return;
    host?.remove(); drawn = w;
    host = el("div");
    host.setAttribute("data-kee-noapi", w);
    const root = host.attachShadow({ mode: "open" }), box = el("div", w === "key" ? "b info" : "b"), x = el("button", "x", "×");
    box.setAttribute("role", "status");
    x.type = "button";
    x.setAttribute("aria-label", "Close");
    x.addEventListener("click", () => { shut = w; put(w, X_KEY); draw(); });
    const PAGE = "Win chance, Elo estimates and FORM use what the page shows.";
    const [title, text] = {
      hand: ["No API mode is on", `Karasu ELO Estimator isn't asking Karasu for any data, so some features are hidden. ${PAGE}`],
      auto: ["No API mode turned itself on", `Karasu's API isn't answering, so some features are hidden. The extension tries once a day and switches back when it answers. ${PAGE}`],
      key: ["Add your free Karasu API key", `Karasu asks every player to use their own key. Without one, Karasu ELO Estimator only uses what the page shows: win chance, Elo estimates and FORM. With a key you also get map records, your session, hover cards and more.`],
      bad: ["Your Karasu API key doesn't work", bad === 403 ? "Karasu has turned off API access for this key. Until that changes, the extension only uses what the page shows." : "Karasu didn't accept it: it may be deleted or mistyped. Until you add a new one, the extension only uses what the page shows."],
    }[w];
    box.append(el("b", "", title), el("p", "", text));
    // No buttons on the No API mode box (Miroslav); without a working key there is something to do, so that one has a link to it.
    if (w === "key" || w === "bad") {
      const go = el("button", "go", w === "key" ? "Set up my key" : "Change my key");
      go.type = "button";
      go.addEventListener("click", () => { try { chrome.runtime.sendMessage({ type: "kee-setup-open" }); } catch { /* reloaded */ } });
      box.append(go);
    }
    box.append(x);
    root.append(el("style", "", CSS), box);
    document.documentElement.append(host); // outside body, which Karasu redraws
  }

  // ---------- state ----------
  function change(f) {
    const was = on();
    f();
    if (shut && shut !== why()) { shut = ""; put("", X_KEY); } // another reason, or on again: say it again
    draw();
    if (on() !== was) for (const s of subs) s(on());
  }
  const okAuto = (v) => (v && Number.isFinite(v.next) ? v : null);
  function setAuto(v) { change(() => { auto = v; }); }
  // If the setting can't be read (the extension was just reloaded), nothing is sent either.
  const ready = new Promise((done) => {
    const fin = (h, w) => {
      hand = h; auto = okAuto(w?.[AUTO]); key = okKey(w?.[KEY]); bad = Number(w?.[BAD]) || 0; shut = typeof w?.[X_KEY] === "string" ? w[X_KEY] : "";
      known = true; done(); draw();
      if (why() === "auto" && Date.now() >= auto.next) setTimeout(test, 3000);
    };
    try {
      chrome.storage.sync.get({ noApi: false }, (v) => {
        const h = chrome.runtime?.lastError ? true : v?.noApi === true;
        try { chrome.storage.local.get({ [AUTO]: null, [X_KEY]: "", [KEY]: "", [BAD]: 0 }, (w) => fin(h, w)); } catch { fin(true, null); }
      });
    } catch { fin(true, null); }
  });
  try {
    chrome.storage.onChanged.addListener((c, area) => {
      if (area === "sync" && c.noApi) { fails = 0; change(() => { hand = c.noApi.newValue === true; }); }
      if (area === "local" && c[X_KEY]) { shut = c[X_KEY].newValue || ""; draw(); }
      if (area === "local" && (c[KEY] || c[BAD])) { fails = 0; change(() => { if (c[KEY]) key = okKey(c[KEY].newValue); if (c[BAD]) bad = Number(c[BAD].newValue) || 0; }); }
      if (area === "local" && c[AUTO]) { fails = 0; setAuto(okAuto(c[AUTO].newValue)); }
    });
  } catch { /* extension reloaded meanwhile */ }
  globalThis.KeeNoApi = { get on() { return on(); }, get why() { return why(); }, ready, onChange: (f) => subs.push(f) };
})();
