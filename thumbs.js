// Player thumbs (v9.0.2, Miroslav): an anonymous thumbs up or down for the players of a match you just played, shared with everyone who
// uses it. The votes live in the extension's own Supabase database (supabase/thumbs.sql holds its rules): this file is the only one
// that talks to it, and only after you turned it on (sync featThumbs; a box in the match room asks once, the switch is in Tools).
//  - Sent: the public Steam IDs of the players on the page, the match ID with a vote, and a random ID of yours (sync thumbsId, made
//    with your first vote). Never your Steam ID, name or Karasu API key.
//  - Thumbs up always show. Thumbs down only when they are the majority of at least 5 votes; the server doesn't tell them before that.
//  - No sign-in, so the server can't check who was in a match: the page decides who may vote, the server limits how many.
// content.js calls draw() on every redraw. HOST and KEY empty = the whole feature is off and invisible.
(() => {
  "use strict";
  const HOST = ""; // https://<project>.supabase.co
  const KEY = "";  // the project's publishable key (made to be public)
  const SW = "featThumbs", ID = "thumbsId", TBOX = "data-kee-thumbs";
  const MIN = 60e3, TTL = 10 * MIN, RETRY = 5 * MIN, VOTE_FOR = 24 * 60 * MIN;
  const alive = () => { try { return !!chrome.runtime?.id; } catch { return false; } };
  const isId = (s) => /^7656119\d{10}$/.test(String(s || ""));
  let set = null, voter = null, known = false; // set: true, false, or null while not asked

  async function rpc(fn, body) {
    const res = await fetch(`${HOST}/rest/v1/rpc/${fn}`, { method: "POST", headers: { apikey: KEY, "content-type": "application/json" }, body: JSON.stringify(body), credentials: "omit", cache: "no-store", referrerPolicy: "no-referrer", signal: AbortSignal.timeout(10000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  }

  // ---------- scores ----------
  const scores = new Map(); // Steam ID -> { t, up, down (null = not told), mine } for this page load only
  const asking = new Set(), busy = new Set(), notes = new Map(); // notes: Steam ID -> why the last vote wasn't taken
  let waitUntil = 0, last = null;
  const again = () => { if (last && alive() && last.path === location.pathname) draw(last); };
  async function ask(ids, force) {
    const now = Date.now();
    ids = ids.filter((s) => isId(s) && !asking.has(s) && (force || !(now - scores.get(s)?.t < TTL))).slice(0, 20);
    if (!ids.length || (!force && now < waitUntil)) return;
    ids.forEach((s) => asking.add(s));
    try {
      const rows = await rpc("thumbs_get", { p_voter: voter, p_ids: ids });
      const got = new Map(rows.map((r) => [String(r.id), r]));
      // A player who asked to be taken out has no answer: no thumbs on them at all.
      for (const s of ids) { const r = got.get(s); scores.set(s, r ? { t: Date.now(), up: Number(r.up) || 0, down: r.down == null ? null : Number(r.down), mine: Number(r.mine) || 0 } : { t: Date.now(), gone: true }); }
    } catch { waitUntil = Date.now() + RETRY; } finally { ids.forEach((s) => asking.delete(s)); }
    again();
  }
  async function vote(steam, match, v) {
    if (busy.has(steam) || !alive()) return;
    busy.add(steam); notes.delete(steam); again();
    let why = "";
    try {
      if (!voter) { voter = crypto.randomUUID(); await chrome.storage.sync.set({ [ID]: voter }); }
      const r = await rpc("thumbs_vote", { p_voter: voter, p_match: match, p_target: steam, p_vote: v });
      if (r === "limit") why = "Vote limit reached"; else if (r !== "ok" && r !== "removed") why = "Not saved";
      if (!why) await ask([steam], true);
    } catch { why = "Not saved, try again"; }
    busy.delete(steam);
    if (why) { notes.set(steam, why); setTimeout(() => { notes.delete(steam); again(); }, 5000); }
    again();
  }
  // "Delete my votes" in the popup: how many there were.
  async function forget() {
    const n = voter ? await rpc("thumbs_forget", { p_voter: voter }) : 0;
    voter = null;
    await chrome.storage.sync.remove(ID);
    return n;
  }

  // ---------- drawing ----------
  const CSS = `
    :host { display: inline-flex; flex: none; align-items: center; vertical-align: middle; font-family: inherit; }
    .w { display: inline-flex; align-items: center; gap: 4px; font-size: 11px; font-weight: 700; line-height: 1; font-variant-numeric: tabular-nums; }
    .w.busy { opacity: .5; }
    .p { display: inline-flex; align-items: center; gap: 4px; height: 20px; box-sizing: border-box; padding: 0 6px; border: 1px solid transparent; border-radius: 5px; color: #a1a1aa; background: none; font: inherit; }
    .p.up.has { color: #4ade80; } .p.dn.has { color: #f87171; }
    button.p { cursor: pointer; border-color: rgba(255,255,255,.14); }
    button.p:focus-visible { outline: 2px solid #fff; outline-offset: 1px; }
    button.p.up:hover { color: #4ade80; border-color: rgba(74,222,128,.55); } button.p.dn:hover { color: #f87171; border-color: rgba(248,113,113,.55); }
    button.p.up.on { color: #4ade80; background: rgba(74,222,128,.16); border-color: #4ade80; } button.p.dn.on { color: #f87171; background: rgba(248,113,113,.16); border-color: #f87171; }
    svg { display: block; width: 12px; height: 12px; fill: currentColor; } .dn svg { transform: rotate(180deg); }
    .n { color: #fca5a5; font-weight: 600; }
    :host([data-kee-thumbs="profile"]) { display: flex; margin-top: 8px; } :host([data-kee-thumbs="profile"]) .w { font-size: 13px; gap: 6px; } :host([data-kee-thumbs="profile"]) svg { width: 15px; height: 15px; } :host([data-kee-thumbs="profile"]) .p { padding: 0 4px 0 0; }`;
  const ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 10.5A1.5 1.5 0 0 1 3.5 9H6v12H3.5A1.5 1.5 0 0 1 2 19.5zM8 9.6l4.1-7.2c.3-.5.8-.8 1.4-.7 1.5.2 2.5 1.6 2.2 3.1L15 8.5h4.6a2.4 2.4 0 0 1 2.3 2.9l-1.6 7.7a2.4 2.4 0 0 1-2.3 1.9H8z"/></svg>';
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  // Puts (or keeps) the thumbs of one player at the end of `box`.
  function put(box, kind, steam, name, match) {
    const s = scores.get(steam), old = box.querySelector(`:scope > [${TBOX}]`);
    const score = s && !s.gone && (s.up > 0 || s.down != null);
    if (!s || s.gone || (!score && !match)) { old?.remove(); return; }
    const note = notes.get(steam) || "", key = [steam, s.up, s.down, s.mine, match || "", busy.has(steam), note].join("|");
    if (old && old.dataset.key === key) return;
    const host = el("span"), root = host.attachShadow({ mode: "open" }), w = el("span", busy.has(steam) ? "w busy" : "w");
    host.setAttribute(TBOX, kind);
    host.dataset.key = key;
    for (const [v, cls, n] of [[1, "up", s.up], [-1, "dn", s.down]]) {
      if (!match && !n) continue;
      const on = s.mine === v, b = el(match ? "button" : "span", `p ${cls}${n ? " has" : ""}${match && on ? " on" : ""}`);
      b.innerHTML = ICON;
      if (n) b.append(el("span", "", n));
      const what = v > 0 ? "Thumbs up" : "Thumbs down";
      if (match) {
        b.type = "button";
        b.title = on ? `${what} given · Click to take it back` : `${what} for ${name} · Anonymous, and you can change it later`;
        b.setAttribute("aria-label", `${what} for ${name}`);
        b.setAttribute("aria-pressed", String(on));
        b.addEventListener("click", (e) => { e.stopPropagation(); e.preventDefault(); vote(steam, match, on ? 0 : v); });
      } else b.title = `${n} thumbs ${v > 0 ? "up" : "down"} · From players who use Karasu ELO Estimator`;
      w.append(b);
    }
    if (note) w.append(el("span", "n", note));
    root.append(el("style", "", CSS), w);
    if (old) old.replaceWith(host); else box.append(host);
  }

  // The question, once, in the room of a match you just played. Nothing is sent before "Turn on".
  const ASK_CSS = `:host { all: initial; }
    .b { position: fixed; right: 16px; bottom: 16px; z-index: 2147482000; box-sizing: border-box; width: min(340px, calc(100vw - 32px)); padding: 14px 16px; border: 1px solid #2f3340; border-radius: 10px; background: #12141a; color: #c4c6cf; box-shadow: 0 10px 30px rgba(0,0,0,.55); font: 500 12.5px/1.45 Inter, "Segoe UI", system-ui, sans-serif; }
    b { color: #fff; font-size: 14px; } p { margin: 6px 0 0; } .r { display: flex; gap: 8px; margin-top: 12px; }
    button { all: unset; box-sizing: border-box; cursor: pointer; padding: 7px 14px; border-radius: 6px; font-weight: 700; color: #e4e4e7; background: #262a35; } button:hover { background: #323746; }
    button.y { background: #16b4dc; color: #041318; } button.y:hover { background: #3cc8ea; } button:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }`;
  let askHost = null;
  function offer(show) {
    if (!show) { askHost?.remove(); askHost = null; return; }
    if (askHost?.isConnected) return;
    askHost = el("div");
    askHost.setAttribute(TBOX, "ask");
    const root = askHost.attachShadow({ mode: "open" }), box = el("div", "b"), r = el("div", "r");
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-label", "Player thumbs");
    const btn = (txt, cls, v) => { const b = el("button", cls, txt); b.type = "button"; b.addEventListener("click", () => { set = v; offer(false); try { chrome.storage.sync.set({ [SW]: v }); } catch { /* reloaded */ } again(); }); return b; };
    r.append(btn("Turn on", "y", true), btn("No thanks", "", false));
    box.append(el("b", "", "Give your players a thumbs up or down?"),
      el("p", "", "Votes are anonymous, and you see the thumbs other players got."),
      el("p", "", "If you turn it on, your votes and the public Steam IDs of players whose match or profile you open are sent to this extension's own database (hosted by Supabase). You can switch it off in the popup's Tools tab."), r);
    root.append(el("style", "", ASK_CSS), box);
    document.documentElement.append(askHost); // outside body, which Karasu redraws
  }

  // ctx: { path, id: match ID, match: Karasu's API answer about it, me: your Steam ID }
  function draw(ctx) {
    if (!HOST || !known) { last = ctx; return; }
    last = ctx;
    const clear = () => document.querySelectorAll(`[${TBOX}]:not([${TBOX}="ask"])`).forEach((x) => x.remove());
    const players = (ctx.match?.teams || []).flatMap((t) => t.players || []).filter((p) => isId(p.steam_id));
    const end = Date.parse(ctx.match?.match?.ended_at), age = Date.now() - end;
    const mine = end > 0 && age < VOTE_FOR && /finished/i.test(ctx.match.match.status || "") && players.some((p) => String(p.steam_id) === String(ctx.me));
    offer(set === null && mine);
    if (set !== true) { clear(); return; }
    const profile = ctx.path.match(/^\/players\/(\d{17})/)?.[1], standing = profile && document.querySelector(".profile-identity-standing");
    if (standing) { ask([profile]); put(standing, "profile", profile, "", null); return; }
    if (!players.length) { clear(); return; }
    const byName = new Map(players.map((p) => [p.name, String(p.steam_id)]));
    ask([...byName.values()]);
    for (const li of new Set(document.querySelectorAll("article.match-overview__team .match-overview__player, article.match-overview__team .match-overview__roster > li"))) {
      const name = li.querySelector(".match-overview__player-name")?.textContent.trim(), steam = byName.get(name), box = li.querySelector(".match-overview__meta");
      if (box && steam) put(box, "row", steam, name, mine && steam !== String(ctx.me) ? ctx.id : null);
      else box?.querySelector(`:scope > [${TBOX}]`)?.remove();
    }
  }

  const take = (v) => { set = typeof v[SW] === "boolean" ? v[SW] : null; voter = typeof v[ID] === "string" ? v[ID] : null; };
  if (HOST) try {
    chrome.storage.sync.get({ [SW]: null, [ID]: null }, (v) => { take(v || {}); known = true; again(); });
    chrome.storage.onChanged.addListener((c, area) => {
      if (area !== "sync" || !(c[SW] || c[ID])) return;
      if (c[ID] && (c[ID].newValue || null) !== voter) scores.clear(); // votes deleted in the popup
      take({ [SW]: c[SW] ? c[SW].newValue : set, [ID]: c[ID] ? c[ID].newValue : voter });
      again();
    });
  } catch { /* extension reloaded */ }
  globalThis.KeeThumbs = { ready: !!HOST, BOX: TBOX, SW, draw, forget };
})();
