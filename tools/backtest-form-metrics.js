globalThis.KarasuEloModel = (() => {
const K = 44;
const LOSS_CAP = 40;
const WIN_CAP = 40;
const FLAME_RATING = 1.69;
const PERF_MIN = 0.5, PERF_MAX = 1.5;
const perf = (x) => Math.min(PERF_MAX, Math.max(PERF_MIN, x));
const winChance = (ownAvg, enemyAvg) => 1 / (1 + 10 ** ((enemyAvg - ownAvg) / 400));
const ELO_SCALE = 0.85;
const shownChance = (ownElo, enemyElo, ownForm = ownElo, enemyForm = enemyElo) =>
winChance(ownForm - (1 - ELO_SCALE) * ownElo, enemyForm - (1 - ELO_SCALE) * enemyElo);
const MIN_CHANGE = 3;
const atLeastMin = (x) => Math.max(MIN_CHANGE, Math.round(x));
const STREAK_BONUS = [1, 1, 1, 1.15, 1.2];
const streakBonus = (hot, rating) =>
hot >= 2 && 0.87 * rating >= 1 ? STREAK_BONUS[hot >= 3 ? 4 : 3] : 1;
function estimate(ownAvg, enemyAvg, rating, elo, hot = 0) {
const chance = winChance(ownAvg, enemyAvg);
const win = Math.min(WIN_CAP, K * (1 - chance) * perf(0.87 * rating));
let loss = atLeastMin(Math.min(LOSS_CAP, K * chance * perf(1.98 - 0.84 * rating)));
if (Number.isFinite(elo)) loss = Math.min(loss, Math.max(0, Math.round(elo)));
const bonus = streakBonus(hot, rating);
return { chance, win: atLeastMin(win * bonus), loss, bonus };
}
function preMatchAvg(elos, deltas) {
if (!elos.length || deltas.length !== elos.length) return null;
const sum = elos.reduce((s, e, i) => s + (e - deltas[i]), 0);
return sum / elos.length;
}
const LEVELS = [
[4500, "Ultimate", "14 165 201"],
[3600, "Level 10", "250 204 21"],
[3200, "Level 9", "239 68 68"],
[2800, "Level 8", "249 115 22"],
[2400, "Level 7", "236 72 153"],
[2000, "Level 6", "168 85 247"],
[1600, "Level 5", "99 102 241"],
[1200, "Level 4", "59 130 246"],
[800, "Level 3", "34 197 94"],
[400, "Level 2", "132 204 22"],
[0, "Level 1", "148 163 184"],
];
function level(elo) {
const e = Math.max(0, Math.round(elo));
const i = LEVELS.findIndex(([min]) => e >= min);
const [min, label, rgb] = LEVELS[i];
const up = i > 0 ? LEVELS[i - 1] : null;
return {
label,
min,
color: `rgb(${rgb.replace(/ /g, ",")})`,
color2: up ? `rgb(${up[2].replace(/ /g, ",")})` : "rgb(103,232,249)",
next: up ? { label: up[1], at: up[0], toGo: up[0] - e } : null,
};
}
const FORM_CENTER = 1.1;
const FORM_WEIGHT = 700;
const FORM_FULL_GAMES = 10;
const FORM_STRONG = 1.3;      
const FORM_STRONG_WEIGHT = 400;
function formRating(rating, games) {
if (!Number.isFinite(rating)) return FORM_CENTER;
const w = Number.isFinite(games) ? Math.min(1, Math.max(0, games) / FORM_FULL_GAMES) : 1;
return FORM_CENTER + (rating - FORM_CENTER) * w;
}
const FORM_CARRY = 1.5;
const FORM_CARRY_WEIGHT = 900;
const FORM_WEAK = 1.0;
const FORM_WEAK_WEIGHT = 400;
const formBonus = (r) =>
FORM_WEIGHT * (r - FORM_CENTER) + FORM_STRONG_WEIGHT * Math.max(0, r - FORM_STRONG) + FORM_CARRY_WEIGHT * Math.max(0, r - FORM_CARRY)
- FORM_WEAK_WEIGHT * Math.max(0, FORM_WEAK - r);
const formElo = (elo, rating, games) => elo + formBonus(formRating(rating, games));
const FORM_FADE = 3;
const FORM_GAMES = 30;
function fadeAvg(xs) {
let sw = 0, sr = 0;
xs.slice(0, FORM_GAMES).forEach((x, i) => { const w = FORM_FADE ** (-i / (FORM_GAMES - 1)); sw += w; sr += w * x; });
return sw ? sr / sw : NaN;
}
const TREND_STEP = 0.07;
const TREND_GAMES = 15;
function formTrend(last10, last30, games) {
if (!Number.isFinite(last10) || !Number.isFinite(last30) || !(games >= 1)) return null;
if (games < TREND_GAMES) return { dir: "few", d: 0, last10, last30, games, need: TREND_GAMES - games };
const d = last10 - last30;
return { dir: d >= TREND_STEP ? "up" : d <= -TREND_STEP ? "down" : "flat", d, last10, last30 };
}
return { estimate, streakBonus, winChance, shownChance, ELO_SCALE, preMatchAvg, level, levels: LEVELS, FLAME_RATING, FORM_FULL_GAMES, FORM_CENTER, formRating, formElo, formTrend, fadeAvg, FORM_GAMES };
})();
(() => {
const CON_MIN = 15, IMP_MIN = 15;
const CON_DOG_FULL = 0.35, CON_DOG_ZERO = 0.05, CON_DOG_MIN = 0.15;
const conDogW = (e) => (Number.isFinite(e) ? Math.max(CON_DOG_MIN, Math.min(1, (e - CON_DOG_ZERO) / (CON_DOG_FULL - CON_DOG_ZERO))) : 1);
const CON_PS = [0, 5, 10, 20, 30, 40, 50, 60, 70, 80, 90, 95, 100];
const CON_Q = {
t: [0.57, 0.786, 0.815, 0.876, 0.914, 0.948, 0.988, 1.026, 1.077, 1.122, 1.193, 1.273, 1.543],
a: [0.607, 0.77, 0.811, 0.87, 0.918, 0.951, 0.99, 1.022, 1.067, 1.117, 1.202, 1.296, 1.534],
k: [0.482, 0.679, 0.725, 0.786, 0.848, 0.903, 0.958, 1.026, 1.101, 1.206, 1.331, 1.445, 2.418],
b: [0, 0.063, 0.075, 0.1, 0.111, 0.131, 0.136, 0.163, 0.167, 0.196, 0.222, 0.238, 0.333],
};
const CON_W = { t: 0.4, b: 0.25, a: 0.2, k: 0.15 };
const CON_BAD = [0.15, 0.17];
const conBadGap = (mr) => CON_BAD[0] + CON_BAD[1] * mr;
const CON_TIERS = [
[80, "Locked in", "#22d3ee"], [60, "Reliable", "#34d399"], [40, "Average", "#e4e4e7"], [20, "Erratic", "#fb7a3c"], [0, "Coinflip", "#f05252"]];
const conTier = (s) => CON_TIERS.find((t) => s >= t[0]);
function conPct(q, x) {
if (x <= q[0]) return 0;
if (x >= q[q.length - 1]) return 100;
let lo = -1, hi = -1;
for (let i = 0; i < q.length; i++) if (q[i] === x) { if (lo < 0) lo = i; hi = i; }
if (lo >= 0) return (CON_PS[lo] + CON_PS[hi]) / 2;
const i = q.findIndex((v) => v > x);
return CON_PS[i - 1] + ((x - q[i - 1]) / (q[i] - q[i - 1])) * (CON_PS[i] - CON_PS[i - 1]);
}
const conMean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const conSd = (a, w) => { const m = conMean(a); return Math.sqrt(conMean(a.map((x, i) => (w && x < m ? w[i] : 1) * (x - m) ** 2))); };
const CON_FIT = { t: [35.019, -0.3024], a: [8.69, 0.154], k: [0.0255, 0.5087] };
const CON_FAV_FULL = 0.58, CON_FAV_ZERO = 0.72, CON_FAV_MIN = 0.15;
const conFavW = (e) => (Number.isFinite(e) ? Math.max(CON_FAV_MIN, Math.min(1, 1 - ((e - CON_FAV_FULL) / (CON_FAV_ZERO - CON_FAV_FULL)) * (1 - CON_FAV_MIN))) : 1);
const conSd2 = (a, wDown, wUp) => { const m = conMean(a); return Math.sqrt(conMean(a.map((x, i) => (x < m ? wDown[i] : wUp[i]) * (x - m) ** 2))); };
function consistencyOf(rows, elos) {
const exp = new Map((elos || []).map((e) => [e.match_id, Number(e.expected_score)]));
const g = rows.map((x) => ({ r: Number(x.hltv_rating), t: x.kast_pct == null ? NaN : Number(x.kast_pct), a: Number(x.adr), kpr: Number(x.kpr), dpr: Number(x.dpr), n: Number(x.rounds_played), e: exp.get(x.match_id) }))
.filter((x) => x.n >= 10 && [x.r, x.a, x.kpr, x.dpr].every(Number.isFinite)).slice(0, 30);
if (g.length < CON_MIN) return { games: g.length };
const r = g.map((x) => x.r), a = g.map((x) => x.a), k = g.map((x) => Math.min(4, x.kpr / Math.max(0.05, x.dpr)));
const mr = conMean(r), ma = conMean(a);
const ti = g.map((x, i) => i).filter((i) => Number.isFinite(g[i].t)), t = ti.map((i) => g[i].t);
const mt = t.length ? conMean(t) : NaN;
const gk = g, kn = gk.length;
const mk = gk.reduce((s, x) => s + x.kpr * x.n, 0) / Math.max(1e-9, gk.reduce((s, x) => s + x.dpr * x.n, 0));
const w = g.map((x) => conDogW(x.e));
const wf = g.map((x) => conFavW(x.e));
const st = t.length ? conSd(t, ti.map((i) => w[i])) : NaN, sa = conSd2(a, w, wf);
const sk = Math.sqrt(conMean(k.slice(0, kn).map((x, i) => (x < mk ? w[i] : 1) * (x - mk) ** 2)));
const favUp = a.filter((x, i) => x > ma && wf[i] < 1).length;
const badIdx = r.map((x, i) => i).filter((i) => r[i] < mr - conBadGap(mr));
const badW = badIdx.reduce((s, i) => s + w[i], 0);
const bad = badIdx.length, dogBad = badIdx.filter((i) => w[i] < 1).length;
const usual = { t: Math.max(3, CON_FIT.t[0] + CON_FIT.t[1] * mt), a: CON_FIT.a[0] + CON_FIT.a[1] * ma, k: Math.max(0.1, CON_FIT.k[0] + CON_FIT.k[1] * mk) };
const part = {
t: t.length >= CON_MIN ? 100 - conPct(CON_Q.t, st / usual.t) : 50,
a: 100 - conPct(CON_Q.a, sa / usual.a),
k: 100 - conPct(CON_Q.k, sk / usual.k),
b: 100 - conPct(CON_Q.b, badW / g.length),
};
const score = Math.round(Object.keys(CON_W).reduce((s, x) => s + CON_W[x] * part[x], 0));
return { games: g.length, score, part, mr, ma, mk, kn, mt, st, sa, sk, favUp, bad, dogBad, badShown: Math.round(badW), usual };
}
const IMP_EDGES = [0, 300, 500, 700, 1000, 1300];
const IMP_PS = [2, 10, 20, 30, 40, 50, 60, 70, 80, 90, 98];
const IMP_Q = {
cl: [[0, 0, 0.1681, 0.3048, 0.4699, 0.5686, 0.6658, 0.8352, 1.1136, 1.2945, 2.1806], [0, 0.2505, 0.336, 0.5294, 0.6489, 0.7968, 0.9186, 1.0705, 1.3051, 1.5994, 2.3514],
[0.1729, 0.3515, 0.4975, 0.6941, 0.8495, 1.0084, 1.1101, 1.3076, 1.6527, 1.8536, 2.3391], [0, 0.3095, 0.4741, 0.5988, 0.8096, 0.9554, 1.1402, 1.3189, 1.5307, 1.7223, 2.5262],
[0.1942, 0.5957, 0.7229, 0.9001, 1.0169, 1.0982, 1.2821, 1.4309, 1.5873, 2.0175, 2.7677], [0.1942, 0.5926, 0.7891, 0.9569, 1.1692, 1.3504, 1.5429, 1.6807, 1.957, 2.3318, 2.8663]],
en: [[0.0132, 0.0203, 0.0234, 0.0271, 0.0311, 0.0348, 0.039, 0.0427, 0.0475, 0.055, 0.0639], [0.0206, 0.0268, 0.0361, 0.0405, 0.0449, 0.0488, 0.052, 0.0567, 0.0616, 0.0716, 0.0844],
[0.0213, 0.0347, 0.0412, 0.045, 0.0474, 0.0496, 0.0547, 0.0623, 0.0677, 0.0839, 0.0985], [0.028, 0.0364, 0.0425, 0.0463, 0.0511, 0.056, 0.0593, 0.066, 0.0698, 0.0756, 0.1051],
[0.0301, 0.0427, 0.0494, 0.0525, 0.0573, 0.0599, 0.0675, 0.0731, 0.0801, 0.0864, 0.1233], [0.0399, 0.0534, 0.062, 0.0665, 0.071, 0.0777, 0.0846, 0.0932, 0.1009, 0.1129, 0.1296]],
tr: [[0.0388, 0.0552, 0.0677, 0.081, 0.0886, 0.097, 0.1052, 0.1111, 0.1186, 0.1266, 0.1504], [0.0528, 0.071, 0.0833, 0.0965, 0.1008, 0.1174, 0.1232, 0.1345, 0.1454, 0.1569, 0.1842],
[0.074, 0.0813, 0.096, 0.1046, 0.1108, 0.12, 0.1274, 0.1338, 0.1487, 0.1629, 0.1952], [0.0795, 0.0954, 0.103, 0.1097, 0.1172, 0.1245, 0.1311, 0.1477, 0.1633, 0.1728, 0.2006],
[0.0786, 0.0987, 0.1072, 0.1179, 0.1279, 0.1369, 0.1441, 0.1531, 0.1681, 0.1823, 0.2217], [0.0906, 0.1142, 0.1284, 0.1361, 0.1521, 0.1645, 0.1713, 0.1796, 0.1869, 0.2033, 0.2333]],
ca: [[-0.6504, -0.4706, -0.3861, -0.3454, -0.2967, -0.2531, -0.1939, -0.1417, -0.0606, 0.0108, 0.1957], [-0.4779, -0.2831, -0.1858, -0.1158, -0.084, -0.0352, 0.0171, 0.0843, 0.117, 0.209, 0.3291],
[-0.3004, -0.2094, -0.1082, -0.0554, -0.0097, 0.0306, 0.1125, 0.1528, 0.2291, 0.3299, 0.5381], [-0.2749, -0.1431, -0.0896, -0.0326, 0.0265, 0.0676, 0.116, 0.1698, 0.2187, 0.288, 0.4869],
[-0.2425, -0.0497, 0.0034, 0.0621, 0.1022, 0.1419, 0.1776, 0.2426, 0.288, 0.3719, 0.6162], [-0.152, 0.0823, 0.1463, 0.1776, 0.2051, 0.2827, 0.2919, 0.3615, 0.4254, 0.5726, 0.6706]],
};
const IMP_CQ = [12.59, 25.59, 32.11, 37.38, 43.04, 49.21, 55.01, 59.88, 65.57, 73.53, 85.54];
const IMP_W = { cl: 0.17, en: 0.25, tr: 0.25, ca: 0.33 };
const IMP_PARTS = [["cl", "Clutch"], ["en", "Entry"], ["tr", "Trade"], ["ca", "Carry"]];
const IMP_TIERS = [[80, "Playmaker", "t5", "#22d3ee"], [60, "Impactful", "t4", "#fbbf24"], [40, "Average", "t3", "#86efac"], [20, "Low", "t2", "#f3d4d4"], [0, "Bot", "t1", "#f05252"]];
const impTier = (s) => IMP_TIERS.find((t) => s >= t[0]);
function impPct(q, x) {
if (!Number.isFinite(x)) return 50;
if (x <= q[0]) return 1;
if (x >= q[q.length - 1]) return 99;
const i = q.findIndex((v) => v > x);
return IMP_PS[i - 1] + ((x - q[i - 1]) / (q[i] - q[i - 1] || 1)) * (IMP_PS[i] - IMP_PS[i - 1]);
}
function impactOf(maps, elo, clutches, team, elos) {
const exp = new Map((elos || []).map((x) => [x.match_id, Number(x.expected_score)]));
const g = (maps || []).filter((x) => Number(x.rounds) >= 10);
if (g.length < IMP_MIN) return { games: g.length };
const ids = new Set(g.map((x) => x.match_map_id));
const sum = (k) => g.reduce((a, x) => a + (Number(x[k]) || 0), 0);
const R = sum("rounds"), D = sum("deaths"), ok = sum("open_kills"), od = sum("open_deaths");
const tk = sum("trade_kill_successes"), td = sum("traded_death_successes");
let cw = 0, cv = 0, cn = 0, cBest = 0;
for (const c of clutches || []) {
if (!ids.has(c.match_map_id)) continue;
cn++;
if (c.outcome !== "won") continue;
const x = Number(c.against_count) || 2;
cw++; cv += Math.min(3, x - 1); cBest = Math.max(cBest, x);
}
const kills = new Map();
for (const k of team || []) { const key = `${k.match_map_id}|${k.lineup_id}`; if (!kills.has(key)) kills.set(key, []); kills.get(key).push(Number(k.kills) || 0); }
let topW = 0, wins = 0, botL = 0, losses = 0, wW = 0, wTop = 0, lW = 0, lBot = 0, dogBot = 0;
for (const m of g) {
const t = kills.get(`${m.match_map_id}|${m.lineup_id}`) || [];
if (t.length < 3) continue;
const me = Number(m.kills) || 0, e = exp.get(m.match?.id);
if (m.match?.winning_lineup_id === m.lineup_id) {
const top = me >= Math.max(...t);
wins++; wW += 1; if (top) { topW++; wTop += 1; }
} else {
const w = conDogW(e), bot = me <= Math.min(...t);
losses++; lW += w; if (bot) { botL++; lBot += w; if (w < 1) dogBot++; }
}
}
const raw = {
cl: (cv / R) * 100,
en: (ok / R) * ((ok + 10) / (ok + od + 20)),
tr: tk / R + 0.5 * (td / Math.max(1, D) - 0.165),
ca: (wTop + 0.4) / (wW + 2) - (lBot + 0.4) / (lW + 2),
};
const e = Number.isFinite(elo) ? elo : 500;
let b = 0; while (b + 1 < IMP_EDGES.length && e >= IMP_EDGES[b + 1]) b++;
const part = {};
for (const [k] of IMP_PARTS) part[k] = Math.round(impPct(IMP_Q[k][b], raw[k]));
const mix = IMP_PARTS.reduce((a, [k]) => a + IMP_W[k] * part[k], 0);
const score = Math.max(1, Math.min(99, Math.round(impPct(IMP_CQ, mix))));
return { games: g.length, score, part, cw, cn, cBest, ok, od, tk, td, D, topW, wins, botL, losses, dogBot };
}
const KEE_BT = (() => {
const API = "https://api.karasu.live/v1/graphql";
async function gql(query, variables, tries = 4) {
for (let i = 0; ; i++) {
try {
const r = await fetch(API, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query, variables }) });
const j = await r.json();
if (j.errors) throw new Error(JSON.stringify(j.errors).slice(0, 400));
return j.data;
} catch (e) { if (i >= tries) throw e; await new Promise((s) => setTimeout(s, 800 * (i + 1))); }
}
}
async function pool(items, n, fn) {
const out = new Array(items.length); let k = 0;
await Promise.all(Array.from({ length: n }, async () => { while (k < items.length) { const i = k++; out[i] = await fn(items[i], i); } }));
return out;
}
const LIM = 40000;
const days = (a, b) => { const out = []; for (let d = new Date(a + "T00:00:00Z"); d < new Date(b + "T00:00:00Z"); d = new Date(+d + 864e5)) out.push(d.toISOString()); return out; };
const next = (iso) => new Date(+new Date(iso) + 864e5).toISOString();
const warn = [];
async function slice(name, fields, tsPath, d, extra = "") {
const where = tsPath === "match"
? `match: { started_at: { _gte: "${d}", _lt: "${next(d)}" } }${extra}`
: `${tsPath}: { _gte: "${d}", _lt: "${next(d)}" }${extra}`;
const data = await gql(`{ x: ${name}(where: { ${where} }, limit: ${LIM}) { ${fields} } }`);
if (data.x.length >= LIM) warn.push(`${name} ${d} hit limit`);
return data.x;
}
async function pull({ hist, t1 }) {
const ds = days(hist, t1);
const t = Date.now();
const elo = (await pool(ds, 6, (d) => slice("v_player_elo", "player_steam_id match_id current_elo match_result expected_score match_created_at type", "match_created_at", d))).flat();
const hltv = (await pool(ds, 6, (d) => slice("v_player_match_map_hltv", "steam_id match_id hltv_rating adr kpr dpr kast_pct rounds_played match { started_at }", "match", d))).flat();
const roles = (await pool(ds, 6, (d) => slice("v_player_match_map_roles", "steam_id match_map_id lineup_id kills deaths rounds open_kills open_deaths trade_kill_successes traded_death_successes match { id started_at winning_lineup_id status }", "match", d))).flat();
const aim = (await pool(ds, 6, (d) => slice("player_aim_stats_demo", "attacker_steam_id match_id counter_strafe_eligible_shots counter_strafed_shots crosshair_angle_count crosshair_angle_sum_deg time_to_damage_count time_to_damage_sum_s match { started_at }", "match", d))).flat();
const mapIds = [...new Set(roles.map((r) => r.match_map_id))];
const batches = []; for (let i = 0; i < mapIds.length; i += 400) batches.push(mapIds.slice(i, i + 400));
const clutches = (await pool(batches, 6, async (b) => (await gql(`query ($m: [uuid!]) { x: v_match_clutches(where: { match_map_id: { _in: $m } }) { clutcher_steam_id match_map_id against_count outcome } }`, { m: b })).x)).flat();
return { elo, hltv, roles, aim, clutches, ms: Date.now() - t };
}
const byDesc = (a, b) => b.ts - a.ts;
function group(rows, key, ts) {
const m = new Map();
for (const r of rows) { const k = String(r[key]); r.ts = ts(r); if (!m.has(k)) m.set(k, []); m.get(k).push(r); }
for (const v of m.values()) v.sort(byDesc);
return m;
}
function before(rows, t, n) {
if (!rows) return [];
let lo = 0, hi = rows.length;
while (lo < hi) { const mid = (lo + hi) >> 1; if (rows[mid].ts < t) hi = mid; else lo = mid + 1; }
return rows.slice(lo, lo + n);
}
const med = (a) => { const s = [...a].sort((x, y) => x - y); const n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : NaN; };
function analyze(D, { t0, t1, M }) {
const T0 = +new Date(t0 + "T00:00:00Z"), T1 = +new Date(t1 + "T00:00:00Z");
const start = new Map();
for (const r of D.roles) if (r.match?.started_at) start.set(r.match.id, +new Date(r.match.started_at));
for (const r of D.hltv) if (r.match?.started_at && !start.has(r.match_id)) start.set(r.match_id, +new Date(r.match.started_at));
const tsOf = (mid, fallback) => start.get(mid) ?? +new Date(fallback);
const H = group(D.hltv.filter((r) => r.hltv_rating != null), "steam_id", (r) => +new Date(r.match.started_at));
const RL = group(D.roles.filter((r) => r.match?.status == null || r.match.status === "Finished"), "steam_id", (r) => +new Date(r.match.started_at));
const byMap = new Map(); for (const r of D.roles) { if (!byMap.has(r.match_map_id)) byMap.set(r.match_map_id, []); byMap.get(r.match_map_id).push(r); }
const CL = new Map(); for (const c of D.clutches) { const k = String(c.clutcher_steam_id); if (!CL.has(k)) CL.set(k, []); CL.get(k).push(c); }
const AIM = group(D.aim, "attacker_steam_id", (r) => +new Date(r.match.started_at));
const EL = group(D.elo, "player_steam_id", (r) => tsOf(r.match_id, r.match_created_at));
const mm = new Map();
for (const r of D.elo) { if (r.type !== "Competitive") continue; if (!mm.has(r.match_id)) mm.set(r.match_id, []); mm.get(r.match_id).push(r); }
const out = [];
let nPlayers = 0;
for (const [mid, rows] of mm) {
const t = tsOf(mid, rows[0].match_created_at);
if (t < T0 || t >= T1) continue;
const W = rows.filter((r) => r.match_result === "win"), L = rows.filter((r) => r.match_result === "loss");
if (W.length !== 5 || L.length !== 5) continue;
const team = (rs) => rs.map((r) => {
const s = String(r.player_steam_id), elo = Number(r.current_elo);
const h = before(H.get(s), t, 70);
const rat = h.slice(0, 30).map((x) => Number(x.hltv_rating));
const fr = rat.length ? M.fadeAvg(rat) : NaN;
const fb = M.formElo(0, fr, rat.length);
const flat = rat.length ? rat.reduce((a, b) => a + b, 0) / rat.length : NaN;
const elos = before(EL.get(s), t, 70);
const con = consistencyOf(h, elos);
const maps = before(RL.get(s), t, 30);
let imp = { games: 0 };
if (maps.filter((x) => Number(x.rounds) >= 10).length >= IMP_MIN) {
const ids = new Set(maps.map((x) => x.match_map_id));
const tk = [...ids].flatMap((m) => byMap.get(m) || []);
imp = impactOf(maps, elo, (CL.get(s) || []).filter((c) => ids.has(c.match_map_id)), tk, elos);
}
const a = before(AIM.get(s), t, 30);
const cs = a.filter((x) => x.counter_strafe_eligible_shots > 0).map((x) => x.counter_strafed_shots / x.counter_strafe_eligible_shots);
const xh = a.filter((x) => x.crosshair_angle_count > 0).map((x) => x.crosshair_angle_sum_deg / x.crosshair_angle_count);
const tt = a.filter((x) => x.time_to_damage_count > 0).map((x) => 1000 * x.time_to_damage_sum_s / x.time_to_damage_count);
nPlayers++;
return {
sid: s, elo, fb, fr, games: rat.length, flat,
con: con.score, conT: con.part?.t, conA: con.part?.a, conK: con.part?.k, conB: con.part?.b,
imp: imp.score, impCl: imp.part?.cl, impEn: imp.part?.en, impTr: imp.part?.tr, impCa: imp.part?.ca,
aimN: a.length, cs: cs.length >= 5 ? med(cs) : undefined, xh: xh.length >= 5 ? med(xh) : undefined, tt: tt.length >= 5 ? med(tt) : undefined,
};
});
const flip = parseInt(mid.replace(/[^0-9a-f]/g, "").slice(-2), 16) % 2 === 1;
const A = team(flip ? L : W), B = team(flip ? W : L);
out.push({ mid, t, y: flip ? 0 : 1, A, B });
}
return { matches: out, nPlayers };
}
const LN = Math.log(10) / 400;
function fit(X, y, iters = 30) {
const k = X[0].length; let b = new Array(k).fill(0); b[0] = 1;
let cov = null;
for (let it = 0; it < iters; it++) {
const g = new Array(k).fill(0), Hm = Array.from({ length: k }, () => new Array(k).fill(0));
for (let i = 0; i < X.length; i++) {
const z = X[i].reduce((s, x, j) => s + x * b[j], 0), p = 1 / (1 + Math.exp(-z)), w = p * (1 - p);
for (let j = 0; j < k; j++) { g[j] += (y[i] - p) * X[i][j]; for (let l = 0; l < k; l++) Hm[j][l] += w * X[i][j] * X[i][l]; }
}
const inv = invert(Hm), step = inv.map((r) => r.reduce((s, x, j) => s + x * g[j], 0));
b = b.map((x, j) => x + step[j]); cov = inv;
if (Math.max(...step.map(Math.abs)) < 1e-9) break;
}
return { b, se: cov.map((r, i) => Math.sqrt(r[i])) };
}
function invert(A) {
const n = A.length, M2 = A.map((r, i) => [...r, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);
for (let i = 0; i < n; i++) {
let p = i; for (let r = i + 1; r < n; r++) if (Math.abs(M2[r][i]) > Math.abs(M2[p][i])) p = r;
[M2[i], M2[p]] = [M2[p], M2[i]];
const d = M2[i][i]; for (let j = 0; j < 2 * n; j++) M2[i][j] /= d;
for (let r = 0; r < n; r++) if (r !== i) { const f = M2[r][i]; for (let j = 0; j < 2 * n; j++) M2[r][j] -= f * M2[i][j]; }
}
return M2.map((r) => r.slice(n));
}
const ll = (X, y, b) => -X.reduce((s, x, i) => { const z = x.reduce((a, v, j) => a + v * b[j], 0), p = 1 / (1 + Math.exp(-z)); return s + (y[i] ? Math.log(p) : Math.log(1 - p)); }, 0) / X.length;
const avg = (ps, k) => { const v = ps.map((p) => p[k]).filter(Number.isFinite); return v.length >= 3 ? v.reduce((a, b) => a + b, 0) / v.length : NaN; };
function report(R, { M }) {
const ms = R.matches.sort((a, b) => a.t - b.t);
const base = (m) => LN * ((M.ELO_SCALE * avg(m.A, "elo") + avg(m.A, "fb")) - (M.ELO_SCALE * avg(m.B, "elo") + avg(m.B, "fb")));
const feats = {
impact: (m) => avg(m.A, "imp") - avg(m.B, "imp"),
impactAbove60: (m) => { const f = (ps) => avg(ps.map((p) => ({ v: Number.isFinite(p.imp) ? Math.max(0, p.imp - 60) : NaN })), "v"); return f(m.A) - f(m.B); },
impClutch: (m) => avg(m.A, "impCl") - avg(m.B, "impCl"),
impEntry: (m) => avg(m.A, "impEn") - avg(m.B, "impEn"),
impTrade: (m) => avg(m.A, "impTr") - avg(m.B, "impTr"),
impCarry: (m) => avg(m.A, "impCa") - avg(m.B, "impCa"),
consistency: (m) => avg(m.A, "con") - avg(m.B, "con"),
conKast: (m) => avg(m.A, "conT") - avg(m.B, "conT"),
conAdr: (m) => avg(m.A, "conA") - avg(m.B, "conA"),
conKd: (m) => avg(m.A, "conK") - avg(m.B, "conK"),
conBad: (m) => avg(m.A, "conB") - avg(m.B, "conB"),
consFill50: (m) => { const f = (ps) => ps.reduce((a, p) => a + (Number.isFinite(p.con) ? p.con : 50), 0) / ps.length; return f(m.A) - f(m.B); },
consXform: (m) => { const f = (ps) => avg(ps.map((p) => ({ v: Number.isFinite(p.con) ? p.fb * (p.con - 50) / 50 : NaN })), "v"); return f(m.A) - f(m.B); },
counterStrafe: (m) => avg(m.A, "cs") - avg(m.B, "cs"),
crosshair: (m) => avg(m.A, "xh") - avg(m.B, "xh"),
timeToDamage: (m) => avg(m.A, "tt") - avg(m.B, "tt"),
};
const half = ms[Math.floor(ms.length / 2)]?.t;
const res = { matches: ms.length, split: new Date(half).toISOString(), from: new Date(ms[0]?.t).toISOString(), to: new Date(ms[ms.length - 1]?.t).toISOString(), feats: {} };
const L0 = ms.map(base), y = ms.map((m) => m.y);
const okB = L0.map(Number.isFinite);
const bf = fit(ms.map((_, i) => [L0[i]]).filter((_, i) => okB[i]), y.filter((_, i) => okB[i]));
res.baseAlpha = { a: +bf.b[0].toFixed(3), se: +bf.se[0].toFixed(3) };
res.baseLL = +ll(ms.map((_, i) => [L0[i]]).filter((_, i) => okB[i]), y.filter((_, i) => okB[i]), [1]).toFixed(5);
res.eloOnlyLL = +ll(ms.map((m) => [LN * (avg(m.A, "elo") - avg(m.B, "elo"))]), y, [1]).toFixed(5);
res.favRight = +(ms.filter((m, i) => (L0[i] > 0) === (m.y === 1)).length / ms.length * 100).toFixed(1);
for (const [name, f] of Object.entries(feats)) {
const x = ms.map(f);
const ok = x.map((v, i) => Number.isFinite(v) && okB[i]);
const idx = ms.map((_, i) => i).filter((i) => ok[i]);
if (idx.length < 200) { res.feats[name] = { n: idx.length }; continue; }
const sd = Math.sqrt(idx.reduce((s, i) => s + x[i] ** 2, 0) / idx.length);
const Xa = idx.map((i) => [L0[i], x[i] / sd]), ya = idx.map((i) => y[i]);
const full = fit(Xa, ya);
const h1 = idx.filter((i) => ms[i].t < half), h2 = idx.filter((i) => ms[i].t >= half);
const X1 = h1.map((i) => [L0[i], x[i] / sd]), y1 = h1.map((i) => y[i]), X2 = h2.map((i) => [L0[i], x[i] / sd]), y2 = h2.map((i) => y[i]);
const f1 = fit(X1, y1), f2 = fit(X2, y2), b1 = fit(X1.map((r) => [r[0]]), y1), b2 = fit(X2.map((r) => [r[0]]), y2);
const oos = (ll(X2, y2, f1.b) - ll(X2.map((r) => [r[0]]), y2, b1.b)) + (ll(X1, y1, f2.b) - ll(X1.map((r) => [r[0]]), y1, b2.b));
const eloPerSd = full.b[1] / (LN * full.b[0]);
res.feats[name] = {
n: idx.length, coverage: +(idx.length / ms.length * 100).toFixed(1), sdDiff: +sd.toFixed(4),
z: +(full.b[1] / full.se[1]).toFixed(2), zHalf1: +(f1.b[1] / f1.se[1]).toFixed(2), zHalf2: +(f2.b[1] / f2.se[1]).toFixed(2),
eloPerSd: Math.round(eloPerSd), eloPerUnit: +(eloPerSd / sd).toFixed(2),
oosLLchange: +(oos / 2 * 1e4).toFixed(2),
};
}
const fixedLL = (k, pick) => { const v = ms.map((m, i) => ({ m, i })).filter(({ m }) => pick(m.t));
const z = (ps) => ps.reduce((a, p) => a + (Number.isFinite(p.con) ? k * (p.con - 50) : 0), 0) / ps.length;
return v.reduce((s, { m, i }) => { const L = L0[i] + LN * (z(m.A) - z(m.B)); const p = 1 / (1 + Math.exp(-L)); return Number.isFinite(L) ? s - (m.y ? Math.log(p) : Math.log(1 - p)) : s; }, 0) / v.length; };
res.fixedCons = {};
for (const k of [0, 0.5, 1, 1.5, 2, 3]) res.fixedCons[k] = [fixedLL(k, (t) => t < half), fixedLL(k, (t) => t >= half)].map((x) => +x.toFixed(5));
const fav = (k) => { let r = 0, n = 0; ms.forEach((m, i) => { const z = (ps) => ps.reduce((a, p) => a + (Number.isFinite(p.con) ? k * (p.con - 50) : 0), 0) / ps.length; const L = L0[i] + LN * (z(m.A) - z(m.B)); if (!Number.isFinite(L) || L === 0) return; n++; if ((L > 0) === (m.y === 1)) r++; }); return +(100 * r / n).toFixed(2); };
res.favRightCons = { 0: fav(0), 1: fav(1), 2: fav(2) };
const last = new Map(); for (const m of ms) for (const p of [...m.A, ...m.B]) if (p.games >= 10) last.set(p.sid, p);
const P = [...last.values()];
const share = (k) => { const g = P.map((p) => M.formElo(0, p.fr, 30) + (Number.isFinite(p.con) ? k * (p.con - 50) : 0)); const f = (x) => +(100 * g.filter((v) => v >= x).length / g.length).toFixed(1); return { strong: f(250), over: f(450), unstop: f(660) }; };
res.tiers = { players: P.length, k0: share(0), k1: share(1), k1_5: share(1.5), k2: share(2) };
const cs = P.map((p) => p.con).filter(Number.isFinite).sort((a, b) => a - b);
res.conDist = [10, 25, 50, 75, 90].map((q) => cs[Math.floor(q / 100 * (cs.length - 1))]);
const ps = ms.flatMap((m) => [...m.A, ...m.B]);
const corr = (a, b) => { const v = ps.filter((p) => Number.isFinite(p[a]) && Number.isFinite(p[b])); const n = v.length; if (n < 50) return null; const ma = v.reduce((s, p) => s + p[a], 0) / n, mb = v.reduce((s, p) => s + p[b], 0) / n; let c = 0, va = 0, vb = 0; for (const p of v) { c += (p[a] - ma) * (p[b] - mb); va += (p[a] - ma) ** 2; vb += (p[b] - mb) ** 2; } return +(c / Math.sqrt(va * vb)).toFixed(2); };
res.corrWithForm = { impact: corr("imp", "fr"), consistency: corr("con", "fr"), counterStrafe: corr("cs", "fr"), crosshair: corr("xh", "fr"), ttd: corr("tt", "fr"), impCarry: corr("impCa", "fr") };
res.playerCoverage = { impact: ps.filter((p) => Number.isFinite(p.imp)).length / ps.length, consistency: ps.filter((p) => Number.isFinite(p.con)).length / ps.length, aim: ps.filter((p) => Number.isFinite(p.cs)).length / ps.length };
return res;
}
async function run({ hist = "2026-10-25", t0 = "2026-11-23", t1 = "2026-12-11" } = {}) {
const M = globalThis.KarasuEloModel;
const D = await pull({ hist, t1 });
globalThis.KEE_BT_DATA = D;
const R = analyze(D, { t0, t1, M });
globalThis.KEE_BT_R = R;
return { pulled: { elo: D.elo.length, hltv: D.hltv.length, roles: D.roles.length, aim: D.aim.length, clutches: D.clutches.length, ms: D.ms }, warn, ...report(R, { M }) };
}
return { run, pull, analyze, report, gql };
})();
globalThis.KEE_BT = KEE_BT; })();
"loaded " + typeof KEE_BT.run