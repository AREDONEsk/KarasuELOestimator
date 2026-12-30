// Saved answers that must not be trusted for too long (v8.3.4). Usage: node test/stale-answers.js
//  1. A match marked finished before its stats are in: the Share card button comes once they are.
//  2. An answer from before New Year: the new year's XP level still counts.
const assert = require("assert");
const kit = require("./kit"), { ME, MATCH } = kit, KEY = `ka:/matches/${MATCH}`;
(async () => {
  const w = kit.world(), year = new Date().getFullYear();
  let stats = false, prog = { year: year - 1, level: 149, xp: 149 * 600, xp_into_level: 0 };
  w.answer = (p) => {
    if (p === `/matches/${MATCH}`) {
      const d = kit.match(w, MATCH);
      d.match.ended_at = kit.iso(Date.now() - 60e3);
      if (!stats) for (const x of d.teams.flatMap((t) => t.players)) x.match = null;
      return d;
    }
    if (p === "/me") return { ...kit.player(w, ME), progress: { ...prog, xp_per_level: 600, max_level: 1000, daily_streak: 1, daily_missions: [], weekly_missions: [] } };
  };
  const t = await kit.open({ pages: () => kit.html("match-finished.html"), w }), { page, go } = t;
  const button = () => page.locator("[data-kee-share]").count(), local = () => page.evaluate(() => window.__all("local"));
  const age = (k, ms) => page.evaluate(([k, ms]) => { const e = window.__all("local")[k]; window.__set("local", { [k]: { ...e, t: e.t - ms } }); }, [k, ms]);
  await go(`/matches/${MATCH}`, 3000);
  assert.equal(await button(), 0, "no stats yet, no button");
  assert.equal((await local()).xpMine?.y, year - 1, "last year's level is kept as last year's");
  stats = true;
  prog = { year, level: 1, xp: 640, xp_into_level: 40 };
  await age(KEY, 2 * 60e3); await age("ka:/me", 10 * 60e3);
  await go(`/matches/${MATCH}`, 2500);
  await go(`/matches/${MATCH}`, 2500); // an old answer is shown first and replaced meanwhile
  assert.equal(await button(), 1, "the stats are in: the button is there");
  const x = (await local()).xpMine;
  assert.deepEqual([x.y, x.lv], [year, 1], "the new year's level counts");
  assert.deepEqual(t.errors, []); assert.deepEqual(t.wrong, []);
  console.log("PASS");
  await t.browser.close();
})().catch((e) => { console.error("FAIL", e.message); process.exit(1); });
