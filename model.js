// Elo model for karasu.live, fitted to 89 players across 9 real matches
// (average error about 1 Elo). Karasu does not publish its formula; this is an estimate.
//
//   chance = your team's win chance, from the two teams' average Elo
//   win    = 44 x (1 - chance) x (0.08 + 0.79 x HLTV rating)
//   loss   = 44 x chance       x (1.94 - 0.81 x HLTV rating)
//   standout game (HLTV >= 1.69, the flame icon on Karasu): the win counts as a 2.00 rating,
//   whatever the real rating was. Fits every flame game seen: 1.81 and 2.51 both +33 (2.00 gives
//   33), 1.87 got +44 (2.00 gives 44), and two +48s where 2.00 gives 65 but wins are capped.
//   The flame starts at 1.69. MVP adds nothing extra.
//   losses are capped at 40, normal wins at 40 and flame wins at 48. Every change is at least 3 (lopsided matches show +3/-3 at any rating).
//   Refitted (v1.9.1) on 7,584 real Karasu results (Nov 2026). The old flat +3 on losses was right in
//   even matches but too much in lopsided ones (a 6% underdog lost -3, we said -6), so the loss now
//   scales with the win chance instead. Losses within ±1 Elo: 84% (was 63%); wins: 67% (was 53%).
//
// Averages must be PRE-match Elo. On a finished match use preMatchAvg() first.
globalThis.KarasuEloModel = (() => {
  const K = 44;
  const LOSS_CAP = 40;
  const WIN_CAP = 40;       // normal win
  const FLAME_WIN_CAP = 48; // flame win
  const FLAME_RATING = 1.69; // flame icon from 1.69
  const FLAME_AS = 2.0;     // a flame game's win is worked out as if the rating were this

  const winChance = (ownAvg, enemyAvg) => 1 / (1 + 10 ** ((enemyAvg - ownAvg) / 400));
  // The win chance we SHOW (v2.7.4). Karasu's expected score (winChance above) is what it uses for
  // the Elo change, so estimate() keeps it. But as a prediction a plain Elo gap is a bit too sure of
  // itself once HLTV form is in: on 4,714 finished Competitive matches (Nov 16-30, 2026) the best
  // fit counts the Elo gap at ~0.85 and the form gap at ~1.0. Elo x 0.85 beat the old formula on
  // both weeks (log-loss 0.6349 -> 0.6340 and 0.6287 -> 0.6283); a 76% favourite becomes 73%.
  // Scaling the whole chance (form too) by 0.8 was worse, so only the Elo part is scaled.
  // Pass form Elo averages when there are any; without them it is the scaled plain-Elo chance.
  const ELO_SCALE = 0.85;
  const shownChance = (ownElo, enemyElo, ownForm = ownElo, enemyForm = enemyElo) =>
    winChance(ownForm - (1 - ELO_SCALE) * ownElo, enemyForm - (1 - ELO_SCALE) * enemyElo);
  const MIN_CHANGE = 3;
  const atLeastMin = (x) => Math.max(MIN_CHANGE, Math.round(x));

  // elo (optional): the player's own pre-match Elo. Karasu never takes Elo below 0, so the loss is
  // capped at what the player has (a player on 0 Elo loses nothing). v4.0.0.
  function estimate(ownAvg, enemyAvg, rating, elo) {
    const chance = winChance(ownAvg, enemyAvg);
    const winAt = (r) => K * (1 - chance) * (0.08 + 0.79 * r);
    const flame = rating >= FLAME_RATING;
    const win = Math.min(flame ? FLAME_WIN_CAP : WIN_CAP, winAt(flame ? FLAME_AS : rating));
    let loss = atLeastMin(Math.min(LOSS_CAP, K * chance * (1.94 - 0.81 * rating)));
    if (Number.isFinite(elo)) loss = Math.min(loss, Math.max(0, Math.round(elo)));
    return { chance, win: atLeastMin(win), loss };
  }

  // Finished match: the Elo Karasu shows already includes the result (e.g. "1 001 Elo ▼ -24").
  // Undo it to get the team's pre-match average: pre = shown - change, per player.
  // Returns null if the changes don't line up one-to-one with the Elo values.
  function preMatchAvg(elos, deltas) {
    if (!elos.length || deltas.length !== elos.length) return null;
    const sum = elos.reduce((s, e, i) => s + (e - deltas[i]), 0);
    return sum / elos.length;
  }

  // Karasu's own level table (from its leaderboard code): a new level every 400 Elo up to
  // Level 10, then "Ultimate" from 4,500. Colors are Karasu's exact RGB values.
  const LEVELS = [
    [4500, "Ultimate", "14 165 201"],
    [3600, "Level 10", "245 158 11"],
    [3200, "Level 9", "239 68 68"],
    [2800, "Level 8", "249 115 22"],
    [2400, "Level 7", "249 115 22"],
    [2000, "Level 6", "168 85 247"],
    [1600, "Level 5", "168 85 247"],
    [1200, "Level 4", "34 197 94"],
    [800, "Level 3", "34 197 94"],
    [400, "Level 2", "177 195 217"],
    [0, "Level 1", "177 195 217"],
  ];

  // Level for a whole-number Elo, plus how far it is to the next one (null at Ultimate).
  function level(elo) {
    const e = Math.max(0, Math.round(elo));
    const i = LEVELS.findIndex(([min]) => e >= min);
    const [min, label, rgb] = LEVELS[i];
    const up = i > 0 ? LEVELS[i - 1] : null;
    return {
      label,
      min,
      color: `rgb(${rgb.replace(/ /g, ",")})`,
      next: up ? { label: up[1], at: up[0], toGo: up[0] - e } : null,
    };
  }

  // HLTV form: a player's Elo plus 70 for every 0.10 of last-30 HLTV rating above 1.10, Karasu's
  // typical rating (v2.1.8: the average last-30 rating is ~1.18, so 1.00 is below average and now
  // counts -70). A 1.30 player counts as +140, a 0.90 player as -140. Above 1.30 every 0.10 counts
  // 110 instead, so strong players get more. Players with fewer than 10 rated games are pulled
  // toward 1.10 in proportion, so a short hot streak can't swing a whole team. A missing rating
  // counts as 1.10. Moving the centre shifts every player equally, so win chances don't change.
  // Fitted (v2.1.5) on 4,394 finished Competitive matches (Nov 16-30, 2026), tuned on the first
  // week and checked on the second: log-loss 0.6365 -> 0.6352 against the old 500 weight with the
  // triple-above-1.69 bonus. K/D, ADR, MVPs (top rating in the match) and win rate added nothing
  // once HLTV was in; the boost above 1.30 was the only extra term that held up on both weeks.
  const FORM_CENTER = 1.1;
  const FORM_WEIGHT = 700;
  const FORM_FULL_GAMES = 10;
  const FORM_STRONG = 1.3;       // boost starts here
  const FORM_STRONG_WEIGHT = 400; // extra Elo per 1.00 above FORM_STRONG
  function formRating(rating, games) {
    if (!Number.isFinite(rating)) return FORM_CENTER;
    const w = Number.isFinite(games) ? Math.min(1, Math.max(0, games) / FORM_FULL_GAMES) : 1;
    return FORM_CENTER + (rating - FORM_CENTER) * w;
  }
  // Carry bonus (v2.1.7, Miroslav's call; moved from 1.69 to 1.50 in v3.0.1): above 1.50 every
  // 0.10 counts 200 instead of 110, with no cap, so the biggest carries keep gaining (1.60 is +560,
  // 1.80 is +960). Smooth, no jump at 1.50. Below 1.50 nothing changes. About 4% of players
  // average 1.50+; the backtest can't confirm or rule it out; it is kept on purpose to reward carrying.
  const FORM_CARRY = 1.5; // carry bonus starts here
  const FORM_CARRY_WEIGHT = 900; // extra Elo per 1.00 above FORM_CARRY
  // Weak-form penalty (v3.0.4, Miroslav's call): below 1.00 every 0.10 costs 110 instead of 70,
  // mirroring the extra weight above 1.30 (0.90 is -180, 0.80 is -290, 0.70 is -400).
  const FORM_WEAK = 1.0;
  const FORM_WEAK_WEIGHT = 400; // extra Elo lost per 1.00 below FORM_WEAK
  const formBonus = (r) =>
    FORM_WEIGHT * (r - FORM_CENTER) + FORM_STRONG_WEIGHT * Math.max(0, r - FORM_STRONG) + FORM_CARRY_WEIGHT * Math.max(0, r - FORM_CARRY)
    - FORM_WEAK_WEIGHT * Math.max(0, FORM_WEAK - r);
  const formElo = (elo, rating, games) => elo + formBonus(formRating(rating, games));

  // Form trend: the last-10 HLTV average against the last-30 one. One game swings a 10-game
  // average a lot, so it only counts as rising or falling past ±0.07, and needs 15+ games.
  const TREND_STEP = 0.07;
  // Under 15 games (but at least one) it returns dir "few", shown as a grey "?" (v2.2.1).
  const TREND_GAMES = 15;
  function formTrend(last10, last30, games) {
    if (!Number.isFinite(last10) || !Number.isFinite(last30) || !(games >= 1)) return null;
    if (games < TREND_GAMES) return { dir: "few", d: 0, last10, last30, games, need: TREND_GAMES - games };
    const d = last10 - last30;
    return { dir: d >= TREND_STEP ? "up" : d <= -TREND_STEP ? "down" : "flat", d, last10, last30 };
  }

  return { estimate, winChance, shownChance, ELO_SCALE, preMatchAvg, level, levels: LEVELS, FLAME_RATING, FORM_FULL_GAMES, FORM_CENTER, formRating, formElo, formTrend };
})();
