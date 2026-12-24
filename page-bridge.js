// Page bridge (v6.6.6): runs in karasu.live's own page world and answers a question from content.js,
// "who are my friends?", for the Friends leaderboard. Karasu's page already keeps your friend list (its
// matchmaking store, filled by the site's own friends subscription); this reads that list and passes back
// only the Steam IDs of accepted friends and your own Steam ID. Nothing is sent anywhere.
// It also answers ping.js: "what is my ping to each server city?", from the same store. When asked to measure, it calls
// the store's own warmQueuePings(), exactly what Karasu's Queue page does (Karasu skips it within a minute of the last one).
// Since v7.3.8 it also serves the queue page's saved parties (parties.js): "party" returns your accepted friends
// and current party (Steam ID, name, avatar, online), and "invite" calls Karasu's own party invite for the
// players of the saved party you clicked, the same function its "Invite friends" window uses.
// "friendElo" gives content.js your friends' names, Steam IDs, avatars and Elo for the Friends panel's rows and hover cards, and
// "queueMix" gives queue-wait.js three counts for the wait estimate (players in queue, players online and not in a match, and
// how many of those are near your Elo), and "queueWatch" tells it when your own search starts and when a match is found.
// "online" tells steam.js which of the Steam friends it lists are online on Karasu, from the same store.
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

  // ---------- Saved parties (v7.3.8) ----------
  const pinia = () => document.querySelector("#__nuxt")?.__vue_app__?.config?.globalProperties?.$pinia;
  const isId = (x) => /^\d{5,20}$/.test(x);
  const person = (p) => ({ id: String(p.steam_id), name: String(p.name || p.steam_id), avatar: /^https:\/\//.test(p.avatar_url || "") ? p.avatar_url : "" });
  function party() {
    const out = { keeParty: true, ok: false, me: null, friends: [], lobby: [], searching: false };
    try {
      const mm = pinia()?._s?.get("matchmaking"), me = pinia()?.state?.value?.auth?.me;
      if (!mm || !me?.steam_id || typeof mm.inviteToLobby !== "function") return out;
      const online = new Set((mm.onlinePlayerSteamIds || []).map(String));
      out.me = String(me.steam_id);
      out.friends = (mm.friends || []).filter((f) => f?.steam_id && f.status !== "Pending").map((f) => ({ ...person(f), online: online.has(String(f.steam_id)) }));
      out.lobby = (mm.currentLobby?.players || []).filter((p) => p?.player?.steam_id && ["Accepted", "Invited"].includes(p.status))
        .map((p) => ({ ...person(p.player), online: online.has(String(p.player.steam_id)), status: p.status }));
      out.searching = !!(mm.joinedMatchmakingQueues?.details || mm.joinedMatchmakingQueues?.confirmation);
      out.loaded = !!mm.friendsLoaded;
      out.ok = true;
    } catch { /* Karasu changed its store: the saved parties row stays away */ }
    return out;
  }
  async function invite(ids) {
    const res = {};
    for (const id of ids) { // one after another: the first invite may have to create the party
      try { await pinia()._s.get("matchmaking").inviteToLobby(id); res[id] = "ok"; } catch (e) { res[id] = String(e?.message || "error").slice(0, 120); }
    }
    return res;
  }
  // ---------- Queue wait estimate (v7.8.3) ----------
  function queueMix(busy, elo, near) {
    const out = { keeQueueMix: true, ok: false, queued: 0, free: 0, near: 0 };
    try {
      const mm = pinia()?._s?.get("matchmaking"), me = String(pinia()?.state?.value?.auth?.me?.steam_id || "");
      const n = Number(mm?.queuedPlayers?.Competitive);
      if (!Number.isFinite(n)) return out;
      const skip = new Set((Array.isArray(busy) ? busy : []).map(String));
      const free = (mm.playersOnline || []).filter((p) => p?.steam_id && String(p.steam_id) !== me && !skip.has(String(p.steam_id)));
      out.queued = n;
      out.free = free.length;
      out.near = free.filter((p) => p.elo?.competitive != null && Math.abs(Number(p.elo.competitive) - elo) <= near).length;
      out.ok = true;
    } catch { /* Karasu changed its store: no estimate */ }
    return out;
  }
  // Your own searches: a message when one starts and when its match is found. Follows the store's changes, so it also
  // works in a background tab, where timers hardly run. A search already running when the page loads isn't timed.
  let watching = false, search = null, lastFound = null;
  function queueWatch() {
    if (watching) return true;
    const mm = pinia()?._s?.get("matchmaking");
    if (typeof mm?.$subscribe !== "function") return false;
    const look = () => {
      try {
        const j = mm.joinedMatchmakingQueues, d = j?.details, id = j?.confirmation?.confirmationId;
        if (id && id !== lastFound) {
          lastFound = id;
          if (search?.at) window.postMessage({ keeQueueFound: true, id: String(id), secs: (Date.now() - search.at) / 1000 }, location.origin);
          search = {}; // back in the queue after a missed accept: not timed
        } else if (d && !search) {
          const age = Math.abs(Date.now() - new Date(d.joinedAt).getTime());
          search = age < 60000 ? { at: Date.now() } : {};
          if (search.at) window.postMessage({ keeQueueStart: true, type: String(d.type || "") }, location.origin);
        } else if (!d && !id) search = null;
      } catch { /* Karasu changed its store */ }
    };
    mm.$subscribe(look, { detached: true });
    look();
    return (watching = true);
  }
  window.addEventListener("message", async (e) => {
    if (e.source !== window || !e.data) return;
    if (e.data.keeAsk === "queueMix") window.postMessage(queueMix(e.data.busy, Number(e.data.elo), Number(e.data.near)), location.origin);
    else if (e.data.keeAsk === "queueWatch") { if (queueWatch()) window.postMessage({ keeQueueWatching: true }, location.origin); }
    else if (e.data.keeAsk === "friendElo") { // content.js: the Elo Karasu's friend list already holds, for the Friends panel's rows
      let list = [];
      try {
        list = (pinia()?._s?.get("matchmaking")?.friends || []).filter((f) => f?.name).map((f) => ({ id: f.steam_id ? String(f.steam_id) : null, name: String(f.name), avatar: String(f.avatar_url || ""), elo: Number(f.elo?.competitive ?? f.elo) || null }));
      } catch { /* Karasu changed its store: no Elo shown */ }
      window.postMessage({ keeFriendElo: true, list }, location.origin);
    } else if (e.data.keeAsk === "online") { // steam.js: which of these players are online
      let ids = [];
      try {
        const now = new Set((pinia()?._s?.get("matchmaking")?.onlinePlayerSteamIds || []).map(String));
        ids = (Array.isArray(e.data.ids) ? e.data.ids : []).map(String).filter((s) => now.has(s));
      } catch { /* Karasu changed its store: everyone shows as offline */ }
      window.postMessage({ keeOnline: true, ids }, location.origin);
    } else if (e.data.keeAsk === "party") window.postMessage(party(), location.origin);
    else if (e.data.keeAsk === "invite") {
      const ids = (Array.isArray(e.data.ids) ? e.data.ids : []).map(String).filter(isId).slice(0, 4);
      window.postMessage({ keeInvited: true, n: e.data.n, res: await invite(ids) }, location.origin);
    }
  });
})();
