// No API mode (v7.8.9, Miroslav). Loaded before every other content script. While it is on, no request of the extension to
// Karasu's API leaves the browser: this wraps the extension's own fetch (its isolated copy; Karasu's page keeps its own),
// so nothing can slip past a forgotten check. content.js also hides what needs those answers. Two ways it gets on:
//  - by hand: sync noApi, the switch in the popup's Tools tab. Stays on until it is switched off; nothing is ever sent.
//  - by itself: storage.local noApiAuto { t: since, next: next try }, when Karasu's API stops answering. Then one tiny
//    test request a day (all tabs together) or "Try now", and it goes off with the first good answer.
// A red box on the page says that the mode is on.
(() => {
  "use strict";
  const API = "https://api.karasu.live/v1/graphql", AUTO = "noApiAuto", X_KEY = "noApiShut"; // storage.local: the box was closed (all tabs, until the mode goes on again)
  const DAY = 24 * 3600e3, FAILS = 5, FAIL_FOR = 2 * 60e3;
  let hand = false, auto = null, known = false, shut = false;
  const on = () => hand || !!auto;
  const subs = [];
  const alive = () => { try { return !!chrome.runtime?.id; } catch { return false; } };
  const put = (v, k = AUTO) => { try { chrome.storage.local.set({ [k]: v }); } catch { /* extension reloaded */ } };
  const real = globalThis.fetch.bind(globalThis);
  const kind = (url) => {
    try {
      const u = new URL(typeof url === "string" ? url : url?.url || String(url), location.href);
      return u.hostname === "api.karasu.live" ? "api" : u.hostname === "karasu.live" && u.pathname.startsWith("/api/") ? "site" : null;
    } catch { return null; }
  };
  // Does an answer mean "the API works"? A 429 only means too fast (content.js waits then), a GraphQL answer can be a refusal with status 200.
  const refused = async (res) => {
    if (res.status === 429) return null;
    if (!res.ok) return true;
    if (!/graphql/.test(res.url || API)) return false;
    try { return /^\s*\{\s*"errors"/.test(await res.clone().text()); } catch { return true; }
  };

  // ---------- switching itself on ----------
  // FAILS bad answers in a row over at least FAIL_FOR, with nothing good in between. When there was no answer at all it may
  // be this computer's connection, so Karasu's website has to answer first.
  let fails = 0, firstFail = 0, checking = false;
  async function note(bad, noAnswer) {
    if (bad === null || on()) return;
    if (!bad) { fails = 0; return; }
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
    if (!known) await ready;
    if (on()) throw new Error("No API mode is on");
    let res;
    try { res = await real(url, opts); } catch (e) { if (k === "api" && e?.name !== "AbortError") note(true, true); throw e; }
    if (k === "api") refused(res).then((bad) => note(bad, false));
    return res;
  };

  // ---------- one test a day ----------
  let testing = false, said = "";
  async function test() {
    if (testing || hand || !auto || !alive()) return;
    testing = true; said = ""; draw();
    setAuto({ ...auto, next: Date.now() + DAY }); put(auto); // first, so the other tabs don't ask too
    let bad = true;
    try { bad = await refused(await real(API, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query: "query { __typename }" }), signal: AbortSignal.timeout(10000) })); } catch { /* no answer */ }
    testing = false;
    if (bad === false && auto) { fails = 0; setAuto(null); put(null); } else { said = "Still no answer."; draw(); }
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
    .why { margin: 0 22px 6px 0; font-size: 16px; line-height: 1.3; font-weight: 800; color: #22d3ee; }
    p { margin: 4px 0 10px; } p:has(+ .x) { margin-bottom: 0; }
    button { all: unset; box-sizing: border-box; cursor: pointer; border-radius: 6px; font-weight: 700; }
    button:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
    .off { padding: 6px 12px; background: #dc2626; color: #fff; } .off:hover { background: #ef4444; } .off:disabled { opacity: .6; cursor: default; }
    .x { position: absolute; top: 8px; right: 8px; width: 24px; height: 24px; text-align: center; font-size: 16px; line-height: 24px; } .x:hover { background: rgba(255,255,255,.12); color: #fff; }`;
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt) e.textContent = txt; return e; };
  let host = null, drawn = "";
  function draw() {
    if (!on() || shut || !alive()) { host?.remove(); host = null; return; }
    const key = `${hand}|${testing}|${said}`;
    if (host?.isConnected && key === drawn) return;
    host?.remove(); drawn = key;
    host = el("div");
    host.setAttribute("data-kee-noapi", "");
    const root = host.attachShadow({ mode: "open" }), box = el("div", "b"), x = el("button", "x", "×");
    const go = hand ? null : el("button", "off", testing ? "Trying…" : "Try now"); // by hand: only the popup's switch turns it off
    box.setAttribute("role", "status");
    x.type = "button";
    if (go) { go.type = "button"; go.disabled = testing; go.addEventListener("click", () => test()); }
    x.setAttribute("aria-label", "Close");
    x.addEventListener("click", () => { shut = true; put(true, X_KEY); draw(); });
    box.append(el("div", "why", "KARASU closed its public API"), el("b", "", hand ? "No API mode is on" : "No API mode turned itself on"), el("p", "", (hand ? "Karasu ELO Estimator isn't asking Karasu for any data, so some features are hidden or might not work."
      : `${said ? `${said} ` : ""}Karasu's API isn't answering the extension, so some features are hidden or might not work. The extension tries once a day and switches back when it answers.`)
      + " Win chance, Elo estimates and FORM use what the page shows."), ...(go ? [go] : []), x);
    root.append(el("style", "", CSS), box);
    document.documentElement.append(host); // outside body, which Karasu redraws
  }

  // ---------- state ----------
  function change(f) {
    const was = on();
    f();
    if (on() !== was && shut) { shut = false; put(false, X_KEY); } // on again: say it again
    if (!on()) said = "";
    draw();
    if (on() !== was) for (const s of subs) s(on());
  }
  const okAuto = (v) => (v && Number.isFinite(v.next) ? v : null);
  function setAuto(v) { change(() => { auto = v; }); }
  // If the setting can't be read (the extension was just reloaded), nothing is sent either.
  const ready = new Promise((done) => {
    const fin = (h, a, x) => { hand = h; auto = a; shut = x === true; known = true; done(); draw(); if (auto && !hand && Date.now() >= auto.next) setTimeout(test, 3000); };
    try {
      chrome.storage.sync.get({ noApi: false }, (v) => {
        const h = chrome.runtime?.lastError ? true : v?.noApi === true;
        try { chrome.storage.local.get({ [AUTO]: null, [X_KEY]: false }, (w) => fin(h, okAuto(w?.[AUTO]), w?.[X_KEY])); } catch { fin(true, null); }
      });
    } catch { fin(true, null); }
  });
  try {
    chrome.storage.onChanged.addListener((c, area) => {
      if (area === "sync" && c.noApi) { fails = 0; change(() => { hand = c.noApi.newValue === true; }); }
      if (area === "local" && c[X_KEY]) { shut = c[X_KEY].newValue === true; draw(); }
      if (area === "local" && c[AUTO]) { fails = 0; setAuto(okAuto(c[AUTO].newValue)); }
    });
  } catch { /* extension reloaded meanwhile */ }
  globalThis.KeeNoApi = { get on() { return on(); }, ready, onChange: (f) => subs.push(f) };
})();
