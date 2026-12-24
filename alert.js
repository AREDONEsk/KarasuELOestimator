// Match found alert (v6.4.5, Tools tab). Karasu's own sound is easy to miss: it is quiet, and Chrome blocks it
// when the tab was never clicked (a party member queued you, or the tab was reloaded). This plays our own sound
// when Karasu's accept button appears, also in a background or minimised tab, repeats it until the match is
// accepted, flashes the tab title, and (background.js) switches to the Karasu tab and flashes Chrome in the
// taskbar. Works alongside auto-accept (accept.js): once that accepts, the repeats stop.
(() => {
  const BUTTON = "button.match-ready-accept";
  const D = keeSound.DEFAULTS;
  let cfg = { ...D };
  let ctx = null;
  let ring = null; // the alert now playing: { btn, until, timer }
  let lastPop = 0;
  const seen = new WeakSet();

  const alive = () => { try { return !!chrome.runtime?.id; } catch { return false; } };

  // Chrome lets a page make sound only after the person has clicked or typed in it. Any click or key on
  // karasu.live unlocks our AudioContext for the rest of the tab's life, so a match found an hour later still
  // plays, which is the case where Karasu's own sound is often silent.
  function audio() {
    if (!ctx) { try { ctx = new AudioContext(); } catch { return null; } }
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
    return ctx;
  }
  const unlock = () => { if (cfg.featMatchAlert && cfg.alertSoundOn) audio(); };
  for (const ev of ["pointerdown", "keydown"]) addEventListener(ev, unlock, { capture: true, passive: true });

  // Looser than auto-accept's check on purpose: in a hidden tab Karasu's pop-in animation may not have run,
  // so the button can still be at opacity 0 or size 0 when we see it.
  const live = (b) => b.isConnected && !b.disabled && b.getAttribute("aria-disabled") !== "true"
    && getComputedStyle(b).display !== "none" && getComputedStyle(b).visibility !== "hidden";

  // Title flash, so the tab and the taskbar preview say it even with the sound off.
  let baseTitle = null, flashT = null;
  function flash(on) {
    clearInterval(flashT);
    flashT = null;
    if (!on) { if (baseTitle !== null && document.title.startsWith("⚡")) document.title = baseTitle; baseTitle = null; return; }
    baseTitle = document.title.startsWith("⚡") ? baseTitle ?? "Karasu" : document.title;
    let n = 0;
    const tick = () => {
      if (!document.title.startsWith("⚡")) baseTitle = document.title; // Karasu changed it meanwhile (another page)
      document.title = n++ % 2 ? baseTitle : "⚡ MATCH FOUND ⚡";
    };
    tick();
    flashT = setInterval(tick, 900);
  }

  function stop() {
    if (!ring) return;
    clearTimeout(ring.timer);
    ring = null;
    flash(false);
  }

  function round() {
    if (!ring || !alive()) return stop();
    if (!live(ring.btn) || Date.now() > ring.until) return stop();
    const a = cfg.alertSoundOn ? audio() : null;
    let len = 1.5;
    // v6.4.7: the sound has its own switch (off by default); without it the alert is the title and taskbar flash.
    if (cfg.alertSoundOn && a && a.state === "running") len = keeSound.play(a, cfg.alertSound, cfg.alertVolume);
    if (!cfg.alertRepeat) { ring.once = true; return; } // scan() ends the title flash once the match is accepted
    ring.timer = setTimeout(round, (len + 1.4) * 1000);
  }

  function start(btn) {
    seen.add(btn);
    const now = Date.now();
    if (now - lastPop < 8000) return; // same pop seen again after a re-render
    lastPop = now;
    const a = cfg.alertSoundOn ? audio() : null;
    // background.js picks one tab to ring when several karasu.live tabs are open, and brings it to the front.
    try {
      chrome.runtime.sendMessage({ type: "kee-match-found", canPlay: !!a && a.state === "running", front: cfg.alertFront }, (res) => {
        void chrome.runtime.lastError;
        if (res && res.play === false) return;
        stop();
        ring = { btn, until: Date.now() + 30000, timer: 0 };
        flash(true);
        round();
      });
    } catch { /* extension reloaded: this old copy stays quiet */ }
  }

  function scan() {
    if (!alive()) { observer.disconnect(); clearInterval(timer); stop(); return; }
    if (ring && (!live(ring.btn) || Date.now() > ring.until)) stop();
    if (!cfg.featMatchAlert) return;
    for (const b of document.querySelectorAll(BUTTON)) if (!seen.has(b) && live(b)) { start(b); return; }
  }

  let queued = false;
  const observer = new MutationObserver(() => {
    if (queued) return;
    queued = true;
    // A microtask, not a timer: timers in background tabs can be held for up to a minute.
    queueMicrotask(() => { queued = false; scan(); });
  });
  observer.observe(document.documentElement, {
    childList: true, subtree: true, attributes: true, attributeFilter: ["class", "style", "disabled", "aria-disabled"],
  });
  const timer = setInterval(scan, 1000);
  // Coming back to the tab is enough: stop repeating once you can see the accept button.
  document.addEventListener("visibilitychange", () => { if (!document.hidden && ring && !ring.once) ring.until = Math.min(ring.until, Date.now() + 4000); });
  addEventListener("pointerdown", () => { if (ring) stop(); }, { capture: true, passive: true });
  // Auto-accept clicked for you: one ring was enough, even if Karasu keeps the button on screen.
  document.addEventListener("kee-accepted", () => { if (ring) stop(); });

  chrome.storage.sync.get(D, (v) => { cfg = v; scan(); });
  chrome.storage.onChanged.addListener((c, area) => {
    if (area !== "sync") return;
    for (const k of Object.keys(c)) if (k in D) cfg[k] = c[k].newValue;
    if (!cfg.featMatchAlert) stop();
  });
})();
