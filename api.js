// Karasu's public API (v8.0.9): https://karasu.live/developers. The only place the extension asks Karasu for anything, and only with
// the user's own key (karasu.live > Settings > API Keys), kept in storage.local "obsKey" (also used by the stream overlay file).
//  - Karasu allows 10 requests a minute per player, over all their keys. All tabs together send at most BUDGET, so the overlay has
//    room; the rest waits its turn, the most important first. After a 429 everything waits.
//  - Every answer is kept in storage.local ("ka:" + address) and shared by all tabs, never longer than 24 hours (Karasu's rule).
//    An answer past its time is shown at once while a fresh one is asked for; fresh() runs when that one is different.
//  - A key Karasu refuses is noted in "apiKeyBad": nothing is asked with it again until it is changed or tested.
(() => {
  "use strict";
  const BASE = "https://api.karasu.live/public/v1", KEY = "obsKey", BAD = "apiKeyBad", LOG = "apiLog", PAUSE = "apiPause", PRE = "ka:";
  const MIN = 60e3, DAY = 24 * 60 * MIN, WINDOW = 61e3, BUDGET = 8, WAIT_429 = 30e3;
  const alive = () => { try { return !!chrome.runtime?.id; } catch { return false; } };
  const get = (q) => new Promise((ok) => { if (!alive()) return ok({}); try { chrome.storage.local.get(q, (v) => ok(chrome.runtime.lastError ? {} : v || {})); } catch { ok({}); } });
  const put = (v) => new Promise((ok) => { if (!alive()) return ok(); try { chrome.storage.local.set(v, () => { if (chrome.runtime.lastError) sweep(true); ok(); }); } catch { ok(); } });
  const drop = (k) => { if (alive()) try { chrome.storage.local.remove(k); } catch { /* reloaded */ } };
  const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
  const fail = (code, msg) => Object.assign(new Error(msg || `HTTP ${code}`), { code });
  const okKey = (k) => /^[\w.~+/=-]{20,}$/.test(k || "");
  let note = () => {}; // content.js: the popup's Diagnostics

  // ---------- the 10 a minute ----------
  // true when one request may go now, else how long to wait. One tab at a time looks and writes (Web Locks).
  const turn = () => {
    const look = async () => {
      const v = await get({ [LOG]: [], [PAUSE]: 0 }), now = Date.now();
      if (v[PAUSE] > now) return Math.min(v[PAUSE] - now, 5 * MIN);
      const log = (Array.isArray(v[LOG]) ? v[LOG] : []).filter((t) => t <= now && now - t < WINDOW);
      if (log.length >= BUDGET) return log[log.length - BUDGET] + WINDOW - now;
      log.push(now);
      await put({ [LOG]: log });
      return true;
    };
    return globalThis.navigator?.locks ? navigator.locks.request("kee-api", look) : look();
  };
  const queue = []; // { path, prio, want, ok, no }, the highest prio first
  let pumping = false;
  async function pump() {
    if (pumping) return;
    pumping = true;
    try {
      while (queue.length) {
        for (let i = queue.length - 1; i >= 0; i--) if (queue[i].want && !queue[i].want()) queue.splice(i, 1)[0].no(fail(0, "not needed any more"));
        if (!queue.length) break;
        const t = await turn();
        if (t !== true) { await sleep(Math.min(Math.max(t, 50), 2000)); if (!alive()) return; continue; }
        const job = queue.shift();
        if (job) send(job.path).then(job.ok, job.no);
      }
    } finally { pumping = false; }
  }
  const ask = (path, prio = 0, want) => new Promise((ok, no) => {
    const i = queue.findIndex((j) => j.prio < prio), job = { path, prio, want, ok, no };
    if (i < 0) queue.push(job); else queue.splice(i, 0, job);
    pump();
  });
  async function send(path, key) {
    const k = key || (await get({ [KEY]: "" }))[KEY];
    if (!okKey(k)) throw fail(401, "no key");
    const t0 = performance.now();
    let res;
    try { res = await fetch(BASE + path, { headers: { authorization: `Bearer ${k}` }, credentials: "omit", cache: "no-store" }); }
    catch (e) { note("fail", e); throw e; }
    note("answer", { ok: res.ok || res.status === 404, status: res.status, ms: performance.now() - t0 });
    if (res.status === 429) await put({ [PAUSE]: Date.now() + (Number(res.headers.get("retry-after")) * 1000 || WAIT_429) });
    if ((res.status === 401 || res.status === 403) && !key) await put({ [BAD]: res.status });
    if (!res.ok) throw fail(res.status);
    return res.json();
  }

  // ---------- the answers kept ----------
  const mem = new Map();     // key -> entry stored by this tab
  const running = new Map(); // key -> the same request already on its way in this tab
  const waiting = new Map(); // key -> fresh() callbacks of a stale answer
  const read = async (k) => mem.get(k) || (await get({ [k]: null }))[k];
  function sweep(all) {
    if (!alive()) return;
    try {
      chrome.storage.local.get(null, (v) => {
        if (chrome.runtime.lastError || !v) return;
        const now = Date.now(), old = Object.keys(v).filter((k) => k.startsWith(PRE) && (all || !(v[k]?.t <= now) || now - v[k].t > DAY));
        for (const k of old) mem.delete(k);
        if (old.length) drop(old);
      });
    } catch { /* reloaded */ }
  }
  async function store(k, d) {
    const e = { t: Date.now(), d };
    mem.set(k, e);
    await put({ [k]: e });
  }
  // o: { ttl (ms, or a function of the answer), prio, want(), keep(answer), fresh(answer), force }
  // → { data, t, stale }; throws an error with .code (HTTP status) when there is no answer.
  async function load(path, o = {}) {
    const k = PRE + path, ttlOf = (d) => Math.min(DAY, typeof o.ttl === "function" ? o.ttl(d) : o.ttl ?? 10 * MIN);
    const run = () => {
      if (!running.has(k)) {
        const p = (async () => { const d = await ask(path, o.prio, o.want); if (d && (!o.keep || o.keep(d))) await store(k, d); return d; })();
        running.set(k, p);
        p.catch(() => {}).finally(() => running.delete(k));
      }
      return running.get(k);
    };
    const e = await read(k), age = e ? Date.now() - e.t : Infinity;
    if (e && !o.force && age >= 0 && age < ttlOf(e.d)) { note("hit"); return { data: e.d, t: e.t }; }
    if (e && !o.force && age >= 0 && age < DAY) {
      note("stale");
      if (!waiting.has(k)) {
        waiting.set(k, new Set());
        run().then((d) => { const cbs = waiting.get(k); waiting.delete(k); if (alive() && JSON.stringify(d) !== JSON.stringify(e.d)) for (const f of cbs) try { f(d); } catch { /* one caller's redraw failed */ } }, () => waiting.delete(k));
      }
      if (o.fresh) waiting.get(k).add(o.fresh);
      return { data: e.d, t: e.t, stale: true };
    }
    note("miss");
    return { data: await run(), t: Date.now() };
  }
  // After a new game of yours: what is known about players is out of date.
  function expirePlayers() {
    if (!alive()) return;
    try {
      chrome.storage.local.get(null, (v) => {
        const set = {}, now = Date.now();
        for (const [k, e] of Object.entries(v || {})) if (/^ka:\/(players\/|me$)/.test(k) && now - e?.t > 90e3 && now - e.t < DAY - 60 * MIN) { set[k] = { ...e, t: Math.min(e.t, now - 3 * 60 * MIN) }; mem.delete(k); }
        if (Object.keys(set).length) put(set);
      });
    } catch { /* reloaded */ }
  }

  let meOther = false; // the key belongs to another player than the one signed in
  const isId = (s) => /^\d{5,20}$/.test(String(s || ""));
  const player = (steam, o) => (isId(steam) ? load(`/players/${steam}`, o) : Promise.reject(fail(400)));
  // You: /me has everything the player answer has, and your XP. With someone else's key, the plain player answer.
  async function me(steam, o) {
    if (!meOther) {
      const r = await load("/me", o);
      if (!steam || String(r.data?.player?.steam_id) === String(steam)) return r;
      meOther = true;
    }
    return player(steam, o);
  }
  const match = (id, o) => load(`/matches/${encodeURIComponent(id)}`, o);
  // Try a key without saving anything: { ok, code, name, steam }.
  async function test(key) {
    try { const d = await send("/me", key); return { ok: !!d?.player, code: 200, name: d?.player?.name || "", steam: String(d?.player?.steam_id || "") }; }
    catch (e) { return { ok: false, code: e.code || 0 }; }
  }

  try {
    chrome.storage.onChanged.addListener((c, area) => {
      if (area !== "local") return;
      if (c[KEY]) { meOther = false; mem.delete(`${PRE}/me`); drop(`${PRE}/me`); }
      for (const k of Object.keys(c)) if (mem.has(k) && c[k].newValue?.t !== mem.get(k).t) mem.delete(k); // a newer one from another tab, or cleared in the popup
    });
  } catch { /* reloaded */ }
  setTimeout(() => sweep(), 8000);
  const hourly = setInterval(() => (alive() ? sweep() : clearInterval(hourly)), 60 * MIN);

  globalThis.KeeApi = { BASE, KEY, BAD, DAY, okKey, player, me, match, test, expirePlayers, onNote: (f) => { note = f; } };
})();
