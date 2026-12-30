// The missions scroll on the queue page (v8.2.8): what it says, opening and closing it, and the milestone levels.
// Usage: node test/missions.js   (saves test/missions-*.png)
const kit = require("./kit"), path = require("path");
let bad = 0;
const ok = (name, yes, got) => { console.log(yes ? "PASS" : "FAIL", name, yes ? "" : JSON.stringify(got)); if (!yes) { bad++; process.exitCode = 1; } };
const m = (title, progress, target, xp) => ({ id: title, title, progress, target, xp, completed: progress >= target });
const daily = [m("Win 2 matches", 1, 2, 300), m("Get 20 headshot kills", 20, 20, 300), m("Flash 10 enemies", 6, 10, 300)];
const weekly = [m("Get 100 kills with rifles", 64, 100, 1000), m("Win 3 matches on Mirage or Nuke", 1, 3, 1000), m("Win 8 pistol rounds", 8, 8, 1000)];
const run = async (over, sync, viewport = { width: 1536, height: 790 }, scale = 2) => {
  const t = await kit.open({ pages: (p) => (p === "/play" ? kit.html("queue.html") : null), w: kit.world({ xp: { level: 137, into: 320 }, daily, weekly, ...over }), sync, viewport, scale,
    init: [() => { window.PARTY = [["Kowal", 1650, false], ["vex", 2210, false], ["AREDONE", 1415, true], ["mls", 980, false], ["nova", 2790, false]]; }] });
  await t.go("/play", 3500);
  const look = () => t.page.evaluate(() => { const r = document.querySelector('[data-kee-queue="scroll"]')?.shadowRoot; if (!r) return null; const s = r.querySelector(".sc"), b = s.getBoundingClientRect(), q = document.querySelector(".queue-play-button").getBoundingClientRect(), hd = r.querySelector(".hd").getBoundingClientRect(), pg = document.querySelector(".page");
    return { on: r.querySelector(".box").classList.contains("on"), vis: getComputedStyle(s).visibility, w: Math.round(b.width), bottom: Math.round(b.bottom), left: Math.round(b.left), queue: Math.round(q.top), edge: Math.round(pg.getBoundingClientRect().left + pg.clientWidth - hd.right), sideways: (() => { const a = pg.scrollWidth, x = document.querySelector('[data-kee-queue="scroll"]'); x.style.display = "none"; const b2 = pg.scrollWidth; x.style.display = ""; return a > b2; })(), same: Math.round(hd.height) === Math.round(b.height) && Math.round(hd.top) === Math.round(b.top), count: r.querySelector(".hd b").textContent, text: r.querySelector(".in").textContent, fills: [...r.querySelectorAll(".cr")].map((c) => c.style.getPropertyValue("--f")) }; });
  const click = (sel) => t.page.evaluate((s) => document.querySelector('[data-kee-queue="scroll"]').shadowRoot.querySelector(s).click(), sel);
  return { ...t, look, click, shot: (n) => t.page.screenshot({ path: path.join(__dirname, `missions-${n}.png`) }) };
};
(async () => {
  const jobs = [
    (async () => {
      const t = await run({}, {});
      let l = await t.look();
      ok("rolled up at first, on the page's edge", l && !l.on && l.vis === "hidden" && l.edge === 0 && !l.sideways && l.same && l.count === "2/6", l);
      await t.shot("closed");
      await t.click(".hd"); await t.page.waitForTimeout(700); l = await t.look();
      ok("unrolls, Queue stays free", l.on && l.w > 900 && l.bottom <= l.queue && !l.sideways, l);
      ok("XP to go", /320 \/ 600 XP280 XP to level 138/.test(l.text) && /Free Karasu\+ week7,480 XP to go/.test(l.text) && /Season medal \+137,480 XP to go/.test(l.text), l.text);
      ok("logos fill", l.fills.join() === "87.5%,37.5%", l.fills);
      ok("missions", /Daily1 \/ 3Win 2 matches\+300 XP1 \/ 2/.test(l.text) && /Weekly1 \/ 3/.test(l.text) && /64 \/ 100/.test(l.text), l.text);
      ok("reroll link", await t.page.evaluate(() => document.querySelector('[data-kee-queue="scroll"]').shadowRoot.querySelector("a.go").href) === "https://karasu.live/progress");
      await t.shot("open");
      await t.page.keyboard.press("Escape"); await t.page.waitForTimeout(600); ok("Esc rolls it up", (await t.look()).vis === "hidden");
      await t.click(".hd"); await t.click(".x"); ok("Close rolls it up", !(await t.look()).on);
      await t.click(".hd"); await t.page.waitForTimeout(600); await t.page.mouse.click(900, 200); ok("a click on the scroll rolls it up", !(await t.look()).on); await t.page.waitForTimeout(600);
      await t.click(".hd"); await t.page.mouse.click(300, 750); ok("a click beside it rolls it up", !(await t.look()).on);
      await t.click(".hd"); await t.page.evaluate(() => { document.querySelector(".queue-play-button").classList.add("queue-play-button--found"); document.querySelector(".queue-play-button").textContent = "Match found"; }); await t.page.waitForTimeout(1200); ok("a found match rolls it up", !(await t.look()).on);
      ok("no other requests, no errors", !t.wrong.length && !t.errors.length && t.sent.filter((s) => s === "/me").length <= 2, [t.wrong, t.errors, t.sent]);
      await t.browser.close();
    })(),
    (async () => { // other field names, no title: still readable
      const t = await run({ xp: { level: 960, into: 0 }, daily: [{ key: "hs_kills", current: 3, goal: 10, xp_reward: 200 }, null], weekly: [] }, { featFancyQueue: false });
      const l = await t.look();
      ok("other field names", /Get headshot kills\+200 XP3 \/ 10/.test(l.text) && /No missions right now/.test(l.text), l.text);
      ok("no Karasu+ week left at 960", /All unlocked this year/.test(l.text) && /24,000 XP to go/.test(l.text), l.text);
      await t.click(".hd"); await t.page.waitForTimeout(700); await t.shot("normal"); await t.browser.close();
    })(),
    (async () => { const t = await run({}, {}, { width: 1060, height: 790 }); await t.click(".hd"); await t.page.waitForTimeout(700); const l = await t.look(); ok("narrow window", l.on && !l.sideways, l); await t.shot("narrow"); await t.browser.close(); })(),
    // v8.3.0: the scroll grew by a pixel with every redraw. At several display scalings, 40 redraws, rolled up and open, normal and narrow.
    ...[1, 1.1, 1.25, 1.5, 1.75].map(async (scale, i) => {
      const t = await run({}, {}, { width: i % 2 ? 1060 : 1536, height: 790 }, scale), hs = [];
      const high = () => t.page.evaluate(() => { const r = document.querySelector('[data-kee-queue="scroll"]').shadowRoot; return [r.querySelector(".hd").offsetHeight, r.querySelector(".sc").offsetHeight]; });
      for (const open of [false, true]) {
        if (open) await t.click(".hd");
        hs.push(...await high());
        for (let n = 0; n < 20; n++) { await t.page.evaluate((k) => window.__set("local", { sessionCache: { steam: "x", t: k, games: [] } }), n); await t.page.waitForTimeout(60); }
        hs.push(...await high());
      }
      ok(`same height after 40 redraws at ${Math.round(scale * 100)}%`, new Set(hs).size === 1, hs);
      await t.browser.close();
    }),
    (async () => { const t = await run({}, { featXp: false }); ok("XP rank visuals off: no scroll", (await t.look()) === null); await t.browser.close(); })(),
  ];
  await Promise.all(jobs);
  console.log(bad ? `${bad} failed` : "all passed");
})();
