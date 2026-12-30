// The API key page (setup.html, v8.0.9): saves the user's own Karasu API key in storage.local "obsKey" (this browser only, never
// synced) once Karasu's API has accepted it.
(() => {
  "use strict";
  const $ = (id) => document.getElementById(id), Api = globalThis.KeeApi;
  const say = (text, cls = "") => { $("msg").textContent = text; $("msg").className = cls; };
  const shown = (there) => { $("del").hidden = !there; $("key").placeholder = there ? "Saved. Paste a new key to change it" : "Your Karasu API key"; };
  const save = (key) => new Promise((ok) => chrome.storage.local.set({ [Api.KEY]: key, [Api.BAD]: 0, noApiAuto: null }, ok));

  chrome.storage.local.get({ [Api.KEY]: "", [Api.BAD]: 0 }, (v) => {
    shown(Api.okKey(v[Api.KEY]));
    if (Api.okKey(v[Api.KEY])) {
      if (v[Api.BAD]) say(v[Api.BAD] === 403 ? "Karasu has turned off API access for your key." : "Karasu didn't accept the saved key. Paste a new one.", "bad");
      else say("Your key is saved.", "ok");
    }
  });

  $("f").addEventListener("submit", async (e) => {
    e.preventDefault();
    const key = $("key").value.trim();
    if (!Api.okKey(key)) { say("That doesn't look like a Karasu API key. Copy the whole key.", "bad"); $("key").focus(); return; }
    $("save").disabled = true;
    say("Testing…");
    const r = await Api.test(key);
    $("save").disabled = false;
    // A key that couldn't be tested now (no connection, too many requests, Karasu down) is kept: it's checked with the next request.
    const wrong = r.code === 401 || r.code === 403 || r.code === 400;
    if (wrong) { say(r.code === 403 ? "Karasu has turned off API access for this key." : "Karasu didn't accept this key. Copy it again, or create a new one.", "bad"); return; }
    await save(key);
    $("key").value = "";
    shown(true);
    if (r.ok) say(`It works${r.name ? `, ${r.name}` : ""}. Open karasu.live, the features are on.`, "ok");
    else say(r.code === 429 ? "Saved. Karasu is limiting requests right now, so it couldn't be tested yet." : "Saved, but Karasu's API didn't answer, so it couldn't be tested yet.");
  });
  $("del").addEventListener("click", () => chrome.storage.local.remove([Api.KEY, Api.BAD], () => { shown(false); say("Key removed. Without one, the extension only uses what Karasu's page shows."); }));
})();
