// Ping to the match server: "~24 ms" right after the server city in the match room header ("Best of 1 · Europe · Dusseldorf").
// The number is Karasu's own: its page measures your ping to its servers in each city (matchmaking store, cityPings) and
// uses it for matchmaking. page-bridge.js reads it, and asks Karasu's page to measure when it hasn't yet. No request of
// our own and no guess: when there's no measurement for the match's city, nothing is shown. Not shown on finished matches.
// Karasu measures while its page is still loading, which reads high, so it's measured once more after a minute; clicking
// the number measures again (Karasu's page allows that once a minute).
(() => {
  const AGAIN = 65000; // Karasu ignores a new measurement within 60 s
  let pings = {}, asked = "", again = 0, note = "", busy = false;
  const alive = () => { try { return !!chrome.runtime?.id; } catch { return false; } };
  const norm = (s) => (s || "").split(",")[0].normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
  const matchId = () => location.pathname.match(/^\/matches\/([0-9a-f-]{36})/i)?.[1] || "";
  const finished = () => /finished/i.test(document.querySelector(".match-room__panel-context")?.textContent || "");
  // Under 30, under 50, under 75, above (Miroslav's steps; Karasu's own readout goes red at 100).
  const colour = (ms) => (ms < 30 ? "#4ade80" : ms < 50 ? "#a3e635" : ms < 75 ? "#fbbf24" : "#f87171");
  const ask = (measure) => window.postMessage({ keeAsk: "pings", measure }, location.origin);

  function draw() {
    const row = document.querySelector(".match-room__metadata"), id = matchId();
    let el = document.querySelector("kee-ping");
    if (!row || !id || finished()) { el?.remove(); return; }
    // The city is the last text of the row that Karasu has a ping for.
    const city = [...row.children].filter((c) => c.tagName === "SPAN").reverse().find((c) => Number.isFinite(pings[norm(c.textContent)]));
    if (!city) { el?.remove(); return; }
    const ms = Math.round(pings[norm(city.textContent)]);
    if (!el) {
      el = document.createElement("kee-ping");
      el.setAttribute("role", "button");
      el.tabIndex = 0;
      el.style.cssText = "cursor:pointer;font-weight:600;font-variant-numeric:tabular-nums;white-space:nowrap";
      const go = () => { if (!busy) { busy = true; note = ""; ask(true); draw(); } };
      el.addEventListener("click", go);
      el.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } });
    }
    if (el.previousElementSibling !== city) city.after(el);
    const text = `~${ms} ms`, title = `Your ping to Karasu's ${city.textContent.trim()} servers is about ${ms} ms. `
      + "Karasu's page measures it from your browser, so the ping in game can be a bit different. " + (note || "Click to measure again.");
    if (el.textContent !== text) el.textContent = text;
    if (el.title !== title) { el.title = title; el.setAttribute("aria-label", title); }
    el.style.color = colour(ms);
    el.style.opacity = busy ? ".5" : "1";
  }

  window.addEventListener("message", (e) => {
    if (e.source !== window || !e.data || e.data.keePings !== true || !alive()) return;
    const p = e.data.pings;
    pings = p && typeof p === "object" ? p : {};
    if (e.data.measured !== undefined) { busy = false; note = e.data.measured ? "" : "Karasu measures at most once a minute, try again shortly."; }
    draw();
  });

  function tick() {
    if (!alive()) { clearInterval(timer); return; }
    const id = matchId();
    if (!id) { asked = ""; return; }
    if (document.hidden || !document.querySelector(".match-room__metadata") || finished()) { draw(); return; }
    if (asked !== id) { asked = id; again = Date.now() + AGAIN; note = ""; ask("missing"); return; }
    if (again && Date.now() >= again) { again = 0; ask(true); return; }
    ask(false);
  }
  const timer = setInterval(tick, 2000);
  tick();
})();
