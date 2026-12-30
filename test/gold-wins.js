// M.bonusWins (v8.1.8): which recent wins had the win-streak bonus. Usage: node test/gold-wins.js
const assert = require("assert");
globalThis.window = globalThis;
require("../model.js");
const M = globalThis.KarasuEloModel, g = (elo, x) => ({ win: elo > 0, elo, ...x });
const eq = (games, mult, want) => assert.deepEqual(M.bonusWins(games, mult), want);
const hl = (e, ...r) => e.map((x, i) => g(x, { hltv: r[i] }));
eq(hl([36, 43, 37, 30, 29], 1.22, 1.64, 2.2, 1.49, 1.55), 1.2, ["sure", "over", "likely", "", ""]); // someone else's five wins
eq(hl([36, 33, 37, 30, 29], 1.4, 1.6, 2.2, 1.49, 1.55), 1.15, ["", "likely", "likely", "", ""]); // ×1.15 next: the newest had none yet
eq(hl([30, 30, 30], 1.4, 1.1, 1.5), undefined, ["", "", ""]); // too close to average to say
eq(hl([43, -20, 30], 1.6, 1, 1.4), 1, ["", "", ""]); // right after a loss it can't be the streak
eq([[-20, 1], [33, 1.2], [37, 1], [30, 1.1], [29, 0.9]].map(([e, pm]) => g(e, { pm })), 1, ["", "sure", "", "", ""]); // your own: known
// ewqewqewq's page (2026-12-30): the ×1.2 after +36, then the same from an answer saved before +36, then without the streak.
const page = hl([36, 43, 37, 30, 29, -37, -19, -14, 12], 1.22, 1.64, 2.2, 1.49, 1.55, 0.87, 1.64, 1.41, 1.34);
eq(page, 1.2, ["sure", "over", "likely", "", "", "", "", "", ""]);
assert.deepEqual(M.bonusWins(page, 1.2, 1), ["likely", "sure", "likely", "", "", "", "", "", ""]);
assert.deepEqual(M.bonusWins(page, 1.2, -1), ["likely", "over", "likely", "", "", "", "", "", ""]);
eq([g(20, { hltv: 1.4 }), g(45), g(29), g(26), g(-5)], undefined, ["likely", "over", "", "", ""]); // only the dots' Elo: +45 tells about the two before it
eq([], 1.2, []);
console.log("PASS");
