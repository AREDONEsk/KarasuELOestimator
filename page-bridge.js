// Page bridge (v6.6.6): runs in karasu.live's own page world and answers one question from content.js,
// "who are my friends?", for the Friends leaderboard. Karasu's page already keeps your friend list (its
// matchmaking store, filled by the site's own friends subscription); this reads that list and passes back
// only the Steam IDs of accepted friends and your own Steam ID. Nothing is sent anywhere.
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
})();
