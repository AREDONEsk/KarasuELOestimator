// Page bridge (v6.6.6): runs in karasu.live's own page world and answers a question from content.js,
// "who are my friends?", for the Friends leaderboard. Karasu's page already keeps your friend list (its
// matchmaking store, filled by the site's own friends subscription); this reads that list and passes back
// only the Steam IDs of accepted friends and your own Steam ID. Nothing is sent anywhere.
// It also answers ping.js: "what is my ping to each server city?", from the same store. When asked to measure, it calls
// the store's own warmQueuePings(), exactly what Karasu's Queue page does (Karasu skips it within a minute of the last one).
(() => {
  "use strict";
  if (window.__keeBridge) return;
  window.__keeBridge = true;
  window.addEventListener("message", (e) => {
    if (e.source !== window || !e.data || e.data.keeAsk !== "friends") return;
    const out = { keeFriends: true, ok: false, loaded: false, me: null, ids: [] };
    try {
      const st = document.querySelector("#__nuxt")?.__vue_app__?.config?.globalProperties?.$pinia?.state?.value;
      const me = st?.auth?.me;
      if (me?.steam_id) out.me = String(me.steam_id);
      const mm = st?.matchmaking;
      if (mm && Array.isArray(mm.friends)) {
        out.ok = true;
        out.loaded = !!mm.friendsLoaded || mm.friends.length > 0;
        out.ids = mm.friends.filter((f) => f && f.steam_id && f.status !== "Pending").map((f) => String(f.steam_id));
      }
    } catch { /* store not there (logged out, or Karasu changed it) */ }
    window.postMessage(out, location.origin);
  });

  window.addEventListener("message", async (e) => {
    if (e.source !== window || !e.data || e.data.keeAsk !== "pings") return;
    const out = { keePings: true, pings: {} };
    try {
      const mm = document.querySelector("#__nuxt")?.__vue_app__?.config?.globalProperties?.$pinia?._s?.get("matchmaking");
      const read = () => Object.fromEntries(Object.entries(mm?.cityPings || {}).filter(([, v]) => Number.isFinite(v)));
      const measure = e.data.measure === true || (e.data.measure === "missing" && !Object.keys(read()).length);
      if (measure) {
        out.measured = false;
        const run = mm?.warmQueuePings?.(); // undefined when Karasu measured less than a minute ago
        if (run) { await run; out.measured = true; }
      }
      out.pings = read();
    } catch { /* store not there, or Karasu changed it: no ping shown */ }
    window.postMessage(out, location.origin);
  });
})();
