// The "Agree and allow Steam access" button of steam.html: the same switch and access as Steam friends in the popup's Settings tab.
document.getElementById("go").addEventListener("click", async () => {
  const msg = document.getElementById("msg");
  const ok = await chrome.permissions.request({ origins: ["https://steamcommunity.com/*"] }).catch(() => false);
  if (!ok) { msg.textContent = "Steam access wasn't allowed, so nothing changed."; return; }
  await chrome.storage.sync.set({ featSteamFriends: true });
  msg.textContent = "Done. Your Steam friends are in the STEAM tab of Karasu's Friends panel.";
  setTimeout(() => window.close(), 1200);
});
