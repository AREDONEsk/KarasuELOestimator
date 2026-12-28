// Saved parties (v7.3.8, Miroslav): up to five of your usual parties in a row above the party cards on the
// queue page. One click invites everyone of that party who is online, through Karasu's own invite function
// (page-bridge.js). Kept in chrome.storage.sync as savedParties: [{ id, name, p: [[steam, name], …] }].
(() => {
  "use strict";
  const MAX = 5, MATES = 4, KEY = "savedParties", ATTR = "data-kee-parties";
  const alive = () => { try { return !!chrome.runtime?.id; } catch { return false; } };
  const h = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt !== undefined) e.textContent = txt; return e; };
  let parties = [], on = false, ready = false, st = null, host = null, drawn = "", askedAt = 0, dlg = null, inviteN = 0;
  const notes = new Map(); // party id -> { text, bad, until } shown on its button after a click
  const busy = new Set();

  const clean = (v) => (Array.isArray(v) ? v : []).filter((x) => x && x.id && Array.isArray(x.p)).slice(0, MAX)
    .map((x) => ({ id: String(x.id), name: String(x.name || "Party").slice(0, 20), p: x.p.filter((m) => /^\d{5,20}$/.test(m?.[0])).slice(0, MATES).map((m) => [String(m[0]), String(m[1] || m[0])]) }))
    .filter((x) => x.p.length);
  const save = (next) => { parties = clean(next); try { chrome.storage.sync.set({ [KEY]: parties }); } catch { /* reloaded */ } draw(); };

  const CSS = `
    :host { display: block; width: 100%; box-sizing: border-box; font-family: Oxanium, "Segoe UI", Inter, system-ui, sans-serif; }
    * { box-sizing: border-box; }
    button { font: inherit; cursor: pointer; }
    button:focus-visible, input:focus-visible { outline: 2px solid #67e8f9; outline-offset: 2px; }
    .row { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; }
    .pt { display: flex; height: 32px; max-width: 260px; border: 1px solid rgba(255,255,255,.14); border-radius: 6px; background: #0d1118; overflow: hidden; }
    .pt:hover { border-color: rgba(22,180,220,.7); }
    .pt button { border: 0; background: none; color: #e4e4e7; }
    .go { display: flex; align-items: center; gap: 8px; min-width: 0; padding: 0 4px 0 8px; font-size: 12px !important; font-weight: 700 !important; }
    .go:hover { background: rgba(22,180,220,.14) !important; }
    .go:disabled { cursor: default; background: none !important; }
    .go .nm { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .go .ct { color: #a1a1aa; font-weight: 600; white-space: nowrap; font-variant-numeric: tabular-nums; }
    .go .ct.on { color: #4ade80; } .go .ct.bad { color: #ff8a8a; }
    .ed { display: grid; place-items: center; width: 26px; color: #8a8b96 !important; }
    .ed:hover { color: #fff !important; background: rgba(255,255,255,.08) !important; }
    .avs { display: flex; flex: none; }
    .av { position: relative; display: grid; place-items: center; width: 20px; height: 20px; border-radius: 50%; background: #2a2f3a; color: #d4d4d8; font-size: 8px; font-weight: 700; overflow: hidden; box-shadow: 0 0 0 2px #0d1118; }
    .avs .av + .av { margin-left: -6px; }
    .av img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
    .av.off { opacity: .45; filter: grayscale(1); }
    .add { height: 32px; padding: 0 12px; border: 1px dashed rgba(255,255,255,.28); border-radius: 6px; background: none; color: #a1a1aa; font-size: 12px !important; font-weight: 700 !important; }
    .add:hover { color: #fff; border-color: #16b4dc; }
    dialog { width: 380px; max-width: calc(100vw - 32px); padding: 0; border: 1px solid rgba(255,255,255,.14); border-radius: 10px; background: #0d1118; color: #e4e4e7; }
    dialog::backdrop { background: rgba(0,0,0,.65); }
    form { display: flex; flex-direction: column; gap: 12px; padding: 18px; margin: 0; }
    h2 { margin: 0; font-size: 17px; line-height: 1.2; color: #fff; }
    label { font-size: 12px; font-weight: 600; color: #a1a1aa; }
    input[type=text] { display: block; width: 100%; height: 36px; margin-top: 5px; padding: 0 10px; border: 1px solid rgba(255,255,255,.16); border-radius: 6px; background: #07090d; color: #fff; font: 600 14px Oxanium, "Segoe UI", sans-serif; }
    .cnt { display: flex; justify-content: space-between; font-size: 12px; font-weight: 600; color: #a1a1aa; margin-bottom: -6px; }
    .cnt b { color: #e4e4e7; font-variant-numeric: tabular-nums; }
    .ls { height: 252px; overflow-y: auto; border: 1px solid rgba(255,255,255,.1); border-radius: 6px; scrollbar-width: thin; scrollbar-color: #3f3f46 transparent; }
    .fr { display: flex; align-items: center; gap: 10px; padding: 7px 10px; cursor: pointer; color: #e4e4e7; font-size: 13px; }
    .fr:hover { background: rgba(255,255,255,.05); } .fr:has(input:checked) { background: rgba(22,180,220,.14); }
    .fr:has(input:disabled) { opacity: .45; cursor: default; }
    .fr[hidden] { display: none; }
    .fr .av { width: 26px; height: 26px; font-size: 9px; flex: none; box-shadow: none; }
    .fr .nm { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .fr .s { font-size: 11px; color: #8a8b96; } .fr .s.on { color: #4ade80; }
    .fr input { width: 16px; height: 16px; margin: 0; accent-color: #16b4dc; }
    .em { padding: 20px; text-align: center; font-size: 13px; color: #a1a1aa; }
    .ft { display: flex; gap: 8px; }
    .ft button { height: 36px; padding: 0 14px; border-radius: 6px; border: 1px solid rgba(255,255,255,.16); background: none; color: #d4d4d8; font-size: 13px; font-weight: 700; }
    .ft button:hover { border-color: rgba(255,255,255,.4); color: #fff; }
    .ft .ok { background: #16b4dc; border-color: #16b4dc; color: #041318; } .ft .ok:hover { background: #3cc8ea; color: #041318; }
    .ft .ok:disabled { opacity: .4; cursor: default; }
    .ft .del { margin-right: auto; color: #ff8a8a; border-color: rgba(239,68,68,.5); }`;
  const PEN = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round" aria-hidden="true"><path d="M4 20l1-5L16 4l4 4L9 19z"/></svg>';

  // Everyone the page knows: friends first, then people in your party who aren't friends.
  const known = () => new Map([...(st?.lobby || []), ...(st?.friends || [])].map((p) => [p.id, p]));
  const face = (p, off) => {
    const a = h("span", off ? "av off" : "av", (p.name || "?").slice(0, 2).toUpperCase());
    if (p.avatar) { const i = h("img"); i.alt = ""; i.src = p.avatar; i.addEventListener("error", () => i.remove()); a.append(i); }
    return a;
  };
  const capacity = () => document.querySelectorAll(".party-slots > div").length || 5;

  function ask() {
    askedAt = Date.now();
    window.postMessage({ keeAsk: "party" }, location.origin);
  }
  window.addEventListener("message", (e) => {
    if (e.source !== window || e.data?.keeParty !== true || !alive()) return;
    st = e.data.ok ? e.data : null;
    draw();
  });

  const say = (id, text, bad) => {
    notes.set(id, { text, bad, until: Date.now() + 6000 });
    draw();
    setTimeout(() => { if (alive() && notes.get(id)?.until <= Date.now()) { notes.delete(id); draw(); } }, 6100);
  };
  function inviteAll(pt) {
    if (busy.has(pt.id) || !st) return;
    const who = known(), inside = new Set(st.lobby.map((p) => p.id));
    const mates = pt.p.map(([id]) => id).filter((id) => id !== st.me);
    const missing = mates.filter((id) => !inside.has(id));
    const online = missing.filter((id) => who.get(id)?.online);
    const free = Math.max(0, capacity() - Math.max(1, st.lobby.length));
    const go = online.slice(0, free);
    if (!missing.length) return say(pt.id, "Already in your party");
    if (!online.length) return say(pt.id, "Nobody else online", true);
    if (!go.length) return say(pt.id, "Your party is full", true);
    const n = `${Date.now()}-${++inviteN}`;
    busy.add(pt.id); draw();
    const end = (text, bad) => { clearTimeout(t); window.removeEventListener("message", on); busy.delete(pt.id); say(pt.id, text, bad); ask(); };
    const on = (e) => {
      if (e.source !== window || e.data?.keeInvited !== true || e.data.n !== n) return;
      const ok = go.filter((id) => e.data.res?.[id] === "ok").length, failed = go.length - ok, off = missing.length - online.length, over = online.length - go.length;
      const parts = [ok ? `${ok} invited` : "", failed ? `${failed} failed` : "", over ? `${over} didn't fit` : "", off ? `${off} offline` : ""].filter(Boolean);
      end(parts.join(", "), !!failed);
    };
    const t = setTimeout(() => end("No answer from Karasu", true), 20000);
    window.addEventListener("message", on);
    window.postMessage({ keeAsk: "invite", ids: go, n }, location.origin);
  }

  function draw() {
    if (!host || !ready) return;
    const who = known(), inside = new Set((st?.lobby || []).map((p) => p.id));
    // The row stays hidden while Karasu's page has no signed-in player.
    const key = JSON.stringify([!!st, st?.searching, parties, parties.map((p) => [busy.has(p.id), notes.get(p.id)?.text, p.p.map(([id]) => [who.get(id)?.online, who.get(id)?.name, who.get(id)?.avatar, inside.has(id)])])]);
    if (key === drawn) return;
    drawn = key;
    const root = host.shadowRoot, row = root.querySelector(".row");
    row.style.display = st ? "" : "none";
    if (!st) return;
    // A redraw keeps the keyboard focus where it was.
    const f = root.activeElement?.closest(".row") ? root.activeElement.dataset.f : null;
    row.replaceChildren();
    for (const pt of parties) {
      const box = h("div", "pt"), go = h("button", "go"), ed = h("button", "ed"), avs = h("span", "avs");
      go.type = ed.type = "button"; go.dataset.f = `g${pt.id}`; ed.dataset.f = `e${pt.id}`;
      const on = pt.p.filter(([id]) => who.get(id)?.online || inside.has(id)).length;
      const all = pt.p.every(([id]) => inside.has(id));
      for (const [id, name] of pt.p) avs.append(face(who.get(id) || { name }, !(who.get(id)?.online || inside.has(id))));
      const note = notes.get(pt.id);
      go.append(avs, h("span", "nm", pt.name), h("span", `ct${note ? (note.bad ? " bad" : " on") : on ? " on" : ""}`,
        busy.has(pt.id) ? "Inviting…" : note ? note.text : all ? "In party" : `${on}/${pt.p.length} online`));
      go.disabled = busy.has(pt.id) || st.searching;
      const names = pt.p.map(([id, name]) => `${who.get(id)?.name || name}${inside.has(id) ? " (in party)" : who.get(id)?.online ? "" : " (offline)"}`).join(", ");
      go.title = st.searching ? `${names}\nStop searching first to invite them.` : `${names}\nClick to invite everyone who is online.`;
      ed.innerHTML = PEN; ed.title = `Edit ${pt.name}`; ed.setAttribute("aria-label", ed.title);
      go.addEventListener("click", () => inviteAll(pt));
      ed.addEventListener("click", () => edit(pt));
      box.append(go, ed); row.append(box);
    }
    if (parties.length < MAX) {
      const add = h("button", "add", "+ Save a party");
      add.type = "button"; add.dataset.f = "add"; add.title = `Save the players you usually queue with (up to ${MAX} parties) and invite them with one click.`;
      add.addEventListener("click", () => edit(null));
      row.append(add);
    }
    if (f) [...row.querySelectorAll("[data-f]")].find((b) => b.dataset.f === f)?.focus();
  }

  // The window for a new party (starts with whoever is in your party now) or a saved one.
  function edit(pt) {
    dlg?.remove();
    const who = known(), inside = st.lobby.map((p) => p.id).filter((id) => id !== st.me);
    const picked = new Set((pt ? pt.p.map(([id]) => id) : inside).slice(0, MATES));
    const names = new Map(pt ? pt.p : []);
    const people = [...new Set([...picked, ...inside, ...who.keys()])].filter((id) => id !== st.me).map((id) => who.get(id) || { id, name: names.get(id) || id, avatar: "", online: false })
      .sort((a, b) => picked.has(b.id) - picked.has(a.id) || !!b.online - !!a.online || a.name.localeCompare(b.name));
    const d = dlg = h("dialog"), form = h("form"), title = h("h2", "", pt ? "Edit party" : "Save a party");
    form.method = "dialog"; title.id = "kee-pt-title"; d.setAttribute("aria-labelledby", title.id);
    const text = (label, ph, max) => { const l = h("label", "", label), i = h("input"); i.type = "text"; i.placeholder = ph; i.maxLength = max; i.autocomplete = "off"; l.append(i); return [l, i]; };
    const used = new Set(parties.map((p) => p.name));
    let auto = 1; while (used.has(`Party ${auto}`)) auto++;
    const [nl, name] = text("Name", `Party ${auto}`, 20), [sl, find] = text("Find a friend", "Player name", 40);
    name.value = pt?.name || "";
    const cnt = h("div", "cnt"), num = h("b"), ls = h("div", "ls"), rows = [];
    cnt.append(h("span", "", "Players"), num);
    for (const p of people) {
      const r = h("label", "fr"), c = h("input");
      c.type = "checkbox"; c.checked = picked.has(p.id);
      c.addEventListener("change", () => { c.checked ? picked.add(p.id) : picked.delete(p.id); sync(); });
      r.append(c, face(p), h("span", "nm", p.name), h("span", p.online ? "s on" : "s", inside.includes(p.id) ? "In your party" : p.online ? "Online" : "Offline"));
      rows.push([r, c, p]); ls.append(r);
    }
    const none = h("div", "em", people.length ? "No friend with that name." : "Add friends on Karasu first, then save a party with them here.");
    ls.append(none);
    const ft = h("div", "ft"), ok = h("button", "ok", pt ? "Save changes" : "Save party"), no = h("button", "", "Cancel");
    ok.type = "submit"; no.type = "button";
    if (pt) {
      const del = h("button", "del", "Delete"); del.type = "button";
      del.addEventListener("click", () => { // the second click deletes
        if (del.dataset.sure) { d.close(); save(parties.filter((x) => x.id !== pt.id)); } else { del.dataset.sure = "1"; del.textContent = "Delete party?"; }
      });
      ft.append(del);
    } else no.style.marginLeft = "auto";
    ft.append(no, ok);
    const sync = () => {
      const q = find.value.trim().toLowerCase();
      let shown = 0;
      for (const [r, c, p] of rows) { r.hidden = !!q && !p.name.toLowerCase().includes(q); if (!r.hidden) shown++; c.disabled = !c.checked && picked.size >= MATES; }
      none.hidden = shown > 0; none.style.display = shown ? "none" : "";
      num.textContent = `${picked.size} of ${MATES}`;
      ok.disabled = !picked.size;
    };
    find.addEventListener("input", sync);
    find.addEventListener("keydown", (e) => { if (e.key === "Enter") e.preventDefault(); });
    no.addEventListener("click", () => d.close());
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      if (!picked.size) return;
      const item = { id: pt?.id || `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, name: name.value.trim() || pt?.name || `Party ${auto}`, p: people.filter((p) => picked.has(p.id)).map((p) => [p.id, p.name]) };
      d.close();
      save(pt ? parties.map((x) => (x.id === pt.id ? item : x)) : [...parties, item]);
    });
    d.addEventListener("click", (e) => { if (e.target === d) d.close(); }); // outside the window
    d.addEventListener("close", () => { d.remove(); if (dlg === d) dlg = null; });
    for (const ev of ["keydown", "keyup", "keypress"]) d.addEventListener(ev, (e) => e.stopPropagation()); // Karasu's shortcuts
    form.append(title, nl, cnt, sl, ls, ft); d.append(form);
    host.shadowRoot.append(d);
    sync();
    d.showModal();
    name.focus();
  }

  function place() {
    const strip = ready && on && location.pathname.startsWith("/play") && document.querySelector(".queue-party .party-strip");
    if (!strip) { if (host) { host.remove(); host = null; drawn = ""; st = null; } return; }
    if (!host) {
      host = h("div"); host.setAttribute(ATTR, "");
      const root = host.attachShadow({ mode: "open" }), css = h("style"); css.textContent = CSS;
      const row = h("div", "row"); row.style.display = "none";
      root.append(css, row); drawn = "";
      askedAt = 0;
    }
    if (host.nextElementSibling !== strip) strip.before(host);
    // Normal page: the row uses the empty band Karasu keeps above the cards (72 px, the captain's crown at its bottom),
    // so it doesn't push the Queue button down (v7.4.4).
    const old = !!st && !document.documentElement.hasAttribute("data-kee-fancy");
    // On a small window that band is lower than the row, so the row takes only what is free above the first card label (v7.8.2).
    const tops = old ? [...strip.querySelectorAll("[data-kee-queue]")].map((e) => e.getBoundingClientRect()).filter((r) => r.height).map((r) => r.top) : [];
    const free = tops.length ? Math.max(0, Math.min(32, Math.round(Math.min(...tops) - strip.getBoundingClientRect().top - 4))) : 32;
    const lift = !old ? 0 : document.querySelector(".party-captain-crown") ? 6 : 0;
    const css = `position:relative;z-index:3;${old ? `margin-bottom:${Math.max(lift - 32, -free)}px;` : ""}`;
    if (host.dataset.css !== css) { host.dataset.css = css; host.style.cssText = css; }
    if (!document.hidden && Date.now() - askedAt > (st?.loaded ? 3000 : 700)) ask();
  }
  // Switch: popup, Settings tab, Misc, Saved parties (off by default since v7.8.6). Off keeps the saved parties for later.
  chrome.storage.sync.get({ [KEY]: [], featSavedParties: false }, (v) => { parties = clean(v[KEY]); on = v.featSavedParties === true; ready = true; place(); draw(); });
  chrome.storage.onChanged.addListener((c, area) => { if (area !== "sync") return;
    if (c.featSavedParties) { on = c.featSavedParties.newValue === true; place(); }
    if (c[KEY]) { parties = clean(c[KEY].newValue); draw(); }
  });
  const timer = setInterval(() => { if (!alive()) { clearInterval(timer); return; } place(); }, 400);
  place();
})();
