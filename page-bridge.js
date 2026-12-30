// Page bridge (v6.6.6): runs in karasu.live's own page world and answers questions from the extension's other scripts out of what
// Karasu's page has already loaded into its matchmaking store. It asks Karasu for nothing and sends nothing anywhere.
//  - "pings" (ping.js): your ping to each server city. When asked to measure, it calls the store's own warmQueuePings(), exactly
//    what Karasu's Queue page does (Karasu skips it within a minute of the last one).
//  - "party" (parties.js, steam.js, content.js): your accepted friends and current party (Steam ID, name, avatar, online).
//  - "invite" (parties.js): Karasu's own party invite for the players of the saved party you clicked, the same function its
//    "Invite friends" window uses.
//  - "friendElo" (content.js): your friends' names, Steam IDs, avatars and Elo.
//  - "online" (steam.js): which of the Steam friends it lists are online on Karasu.
(() => {
  "use strict";
  if (window.__keeBridge) return;
  window.__keeBridge = true;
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
  window.addEventListener("message", async (e) => {
    if (e.source !== window || !e.data) return;
    if (e.data.keeAsk === "friendElo") { // content.js: the Elo Karasu's friend list already holds, for the Friends panel's rows, hover cards and the Friends leaderboard
      let list = [];
      try {
        list = (pinia()?._s?.get("matchmaking")?.friends || []).filter((f) => f?.name).map((f) => ({ id: f.steam_id ? String(f.steam_id) : null, name: String(f.name), pending: f.status === "Pending", avatar: String(f.avatar_url || ""), elo: Number(f.elo?.competitive ?? f.elo) || null }));
      } catch { /* Karasu changed its store: no Elo shown */ }
      window.postMessage({ keeFriendElo: true, list }, location.origin);
    } else if (e.data.keeAsk === "online") { // steam.js: which of these players are online, with what the page knows about them
      let list = [];
      try {
        const mm = pinia()?._s?.get("matchmaking"), want = new Set((Array.isArray(e.data.ids) ? e.data.ids : []).map(String));
        const known = new Map((mm?.playersOnline || []).filter((p) => p?.steam_id).map((p) => [String(p.steam_id), p]));
        const now = new Set([...(mm?.onlinePlayerSteamIds || []).map(String), ...known.keys()]);
        list = [...now].filter((s) => want.has(s)).map((id) => {
          const p = known.get(id);
          return { id, name: p?.name ? String(p.name) : "", avatar: /^https:\/\//.test(p?.avatar_url || "") ? p.avatar_url : "", elo: Number(p?.elo?.competitive ?? p?.elo) || null };
        });
      } catch { /* Karasu changed its store: nobody is shown as online */ }
      window.postMessage({ keeOnline: true, list }, location.origin);
    } else if (e.data.keeAsk === "party") window.postMessage(party(), location.origin);
    else if (e.data.keeAsk === "invite") {
      const ids = (Array.isArray(e.data.ids) ? e.data.ids : []).map(String).filter(isId).slice(0, 4);
      window.postMessage({ keeInvited: true, n: e.data.n, res: await invite(ids) }, location.origin);
    }
  });
})();
