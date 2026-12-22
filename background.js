// Service worker (v6.4.5): only for the Match found alert (alert.js). Needs no extra permission:
// switching to a tab and flashing a window in the taskbar are open to every extension.
let last = { t: 0, tab: -1, ok: false };

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg?.type !== "kee-match-found" || !sender.tab) return;
  const now = Date.now(), tab = sender.tab;
  // Several karasu.live tabs see the same pop: only one rings. A tab that can't make sound yet (never clicked)
  // gives way to one that can.
  const busy = now - last.t < 8000 && last.tab !== tab.id && (last.ok || !msg.canPlay);
  if (busy) { reply({ play: false }); return; }
  last = { t: now, tab: tab.id, ok: !!msg.canPlay };
  reply({ play: true });
  if (msg.front) {
    // Show the Karasu tab in its window and flash that window in the taskbar, without stealing focus
    // from whatever you are doing.
    chrome.tabs.update(tab.id, { active: true }).catch(() => {});
    chrome.windows.update(tab.windowId, { drawAttention: true }).catch(() => {});
  }
});

// Steam friends (steam.js): reads your own friends list from steamcommunity.com, with the Steam sign-in this
// browser already has. Only while the Tools tab switch is on and you have allowed access to steamcommunity.com.
const STEAM = { origins: ["https://steamcommunity.com/*"] };
async function steamFriends() {
  const { featSteamFriends } = await chrome.storage.sync.get({ featSteamFriends: false });
  if (!featSteamFriends || !(await chrome.permissions.contains(STEAM))) return { state: "off" };
  try {
    const res = await fetch("https://steamcommunity.com/textfilter/ajaxgetfriendslist", { credentials: "include" });
    if (res.status === 401 || res.status === 403 || /\/login/.test(res.url)) return { state: "login" };
    if (!res.ok) return { state: "error" };
    const j = await res.json().catch(() => null);
    if (j?.success === 21) return { state: "ok", ids: [] }; // Steam's "no match": no friends
    if (j?.success !== 1 || !Array.isArray(j.friendslist?.friends)) return { state: "login" };
    return { state: "ok", ids: j.friendslist.friends.filter((f) => f?.efriendrelationship === 3).map((f) => String(f.ulfriendid)).filter((s) => /^\d{17}$/.test(s)) };
  } catch { return { state: "error" }; }
}
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg?.type === "kee-steam-open" && sender.tab) { chrome.tabs.create({ url: chrome.runtime.getURL("steam.html"), openerTabId: sender.tab.id }); return; }
  if (msg?.type !== "kee-steam-friends" || !sender.tab) return;
  steamFriends().then(reply);
  return true;
});
// Chrome's permission prompt can close the popup, so the answer is noted here and open Karasu tabs pick it up.
chrome.permissions.onAdded.addListener((p) => { if (p.origins?.some((o) => o.includes("steamcommunity.com"))) chrome.storage.local.set({ steamAccess: Date.now() }); });
chrome.permissions.onRemoved.addListener((p) => { if (p.origins?.some((o) => o.includes("steamcommunity.com"))) chrome.storage.local.remove(["steamAccess", "steamFriends"]); });
