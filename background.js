// Service worker. Needs no extra permission: opening or switching to a tab and flashing a window in the taskbar are open to
// every extension.

// ---------- the API key page, and tidying up (v8.0.9) ----------
// Karasu asks every user to have their own API key, so a new install opens the page that explains it (setup.html). People who
// already had the extension get a box on Karasu's pages instead (noapi.js).
const openSetup = () => chrome.tabs.create({ url: chrome.runtime.getURL("setup.html") });
chrome.runtime.onInstalled.addListener(({ reason }) => { if (reason === "install") openSetup(); tidy(true); });
chrome.runtime.onStartup.addListener(() => tidy(false));
// Karasu's rule: player data is kept 24 hours at most. Open Karasu tabs see to that themselves (api.js, content.js); this does it
// when the browser starts. After an update it also deletes what older versions kept from Karasu's website.
const OLD = ["lbSortForm", "lbFaceit", "lbSortFaceit", "lbSanc", "synergy", "queueMatches", "queueWaits", "mapPrefs", "conGraph", "lbForm", "noApiShut"];
async function tidy(updated) {
  const all = await chrome.storage.local.get(null), now = Date.now(), DAY = 24 * 3600e3;
  const old = (t) => !(t <= now && now - t <= DAY);
  const gone = Object.keys(all).filter((k) => (k.startsWith("ka:") && old(all[k]?.t)) || k.startsWith("lc:") || (updated && OLD.includes(k)));
  for (const k of ["seenForms", "lbForm"]) {
    const v = all[k];
    if (!v || typeof v !== "object" || gone.includes(k)) continue;
    const keep = Object.fromEntries(Object.entries(v).filter(([, e]) => !old(e?.t)));
    if (Object.keys(keep).length < Object.keys(v).length) await chrome.storage.local.set({ [k]: keep });
  }
  if (updated || old(all.sessionCache?.t)) gone.push("sessionCache");
  if (updated && all.steamFriends && !Array.isArray(all.steamFriends.ids)) gone.push("steamFriends");
  if (gone.length) await chrome.storage.local.remove(gone);
}
chrome.runtime.onMessage.addListener((msg, sender) => { if (msg?.type === "kee-setup-open" && sender.tab) openSetup(); });

// ---------- Match found alert (v6.4.5, alert.js) ----------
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
