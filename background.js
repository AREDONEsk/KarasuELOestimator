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
