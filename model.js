// Elo model for karasu.live. Karasu does not publish its formula; this is an estimate.
//
//   chance = your team's win chance, from the two teams' average Elo
//   win    = 44 x (1 - chance) x clamp(0.87 x HLTV rating, 0.5, 1.5)
//   loss   = 44 x chance       x clamp(1.98 - 0.84 x HLTV rating, 0.5, 1.5)
//   Karasu's own performance multiplier is kept between 0.5 and 1.5, so a huge game can't earn
//   more than 1.5x (that ends at about HLTV 1.72). Wins and losses are capped at 40, and every
//   change is at least 3.
//   Refitted (v4.2.6) on 9,846 Competitive results (Nov 30 - Dec 4, 2026), fitted on Nov 30 - Dec 2
//   and checked on Dec 3-4: wins within ±1 Elo 66% -> 79% (mean error 1.74 -> 1.31), losses
//   87% -> 93% (1.32 -> 1.00). Flame games (HLTV 1.69+) were the big miss: the old rule counted
//   them as a 2.00 rating with a 48 cap and ran +2.3 Elo high; now within ±1 on 76% (was 17%).
//   History: v1.9.1 fit was win (0.08 + 0.79r), loss (1.94 - 0.81r), flame win as 2.00 capped at 48.
//
// Averages must be PRE-match Elo. On a finished match use preMatchAvg() first.
globalThis.KarasuEloModel = (() => {
  const K = 44;
  const LOSS_CAP = 40;
  const WIN_CAP = 40;
  const FLAME_RATING = 1.69; // Karasu's flame icon from 1.69 (display only since v4.2.6)
  const PERF_MIN = 0.5, PERF_MAX = 1.5; // Karasu clamps its performance multiplier to this
  const perf = (x) => Math.min(PERF_MAX, Math.max(PERF_MIN, x));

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

  // Hot-streak bonus (v4.2.7), found on 9,846 results (Nov 30 - Dec 4, 2026): when a player's last
  // two Competitive games were wins in which they beat their team's average (Karasu performance
  // multiplier 1.0+), and they beat it again in this win, the win is multiplied AFTER the 40 cap:
  // x1.15 after two such wins (+46 max), x1.20 after three or more (+48 max). Every one of the 74
  // wins above +40 in the sample was one of these; no win without such a streak was boosted.
  // A multiplier of 1.0 is about HLTV 1.15 (perf ~ 0.87 x rating).
  const STREAK_BONUS = [1, 1, 1, 1.15, 1.2]; // by hot streak length (0, 1, 2 -> index 3, 3+ -> index 4)
  const streakBonus = (hot, rating) =>
    hot >= 2 && 0.87 * rating >= 1 ? STREAK_BONUS[hot >= 3 ? 4 : 3] : 1;

  // Loss-streak penalty (v7.6.3), found on 20,779 wins (Dec 13 - 24, 2026): when a player's last three or
  // more Competitive games were all losses below their team's average (performance multiplier under
  // 1.0), their next win is multiplied BEFORE the 40 cap: x0.85 after three, x0.70 after four, x0.55
  // after five, x0.40 from six. How they play in the win itself doesn't matter, and one loss at or
  // above the team's average resets the count. 783 of 792 such wins land within ±1 Elo with it,
  // 32 without. Losses are not changed.
  const LOSS_PENALTY = [1, 1, 1, 0.85, 0.7, 0.55, 0.4]; // by cold streak length, the last one for 6+
  const lossPenalty = (cold) => LOSS_PENALTY[Math.min(cold || 0, LOSS_PENALTY.length - 1)];

  // Karasu's API says it itself since v8.1.1 (streak_multiplier, 0.4 to 1.2, 1 = no effect): the streak it stands for,
  // as { hot, cold } for estimate(). null when the answer has no such number.
  function streakFrom(x) {
    if (typeof x !== "number" || !(x > 0)) return null;
    if (x > 1) return { hot: x >= 1.175 ? 3 : 2, cold: 0 };
    let cold = 0;
    LOSS_PENALTY.forEach((p, i) => { if (Math.abs(p - x) < Math.abs(LOSS_PENALTY[cold] - x)) cold = i; });
    return { hot: 0, cold };
  }

  // Which of these games (newest first, in a row) were wins with the win-streak bonus (v8.1.8). The API doesn't say it per
  // game, only what the streak does to the NEXT win: mult, right after game number at (0 = the newest). A win has the bonus
  // when it and the two before it were wins at or above the match's average. That is known from mult and, for your own
  // games, from pm; hltv (the page's own number) only makes it likely: pm is 0.85 to 0.92 x HLTV, so 1.18 and up counts
  // and 1.05 and less doesn't. Without a bonus no win gives over 40, so such a win tells about the two before it too.
  // games: { win, elo, pm?, hltv? } -> "sure", "over" (over 40), "likely" or "" each.
  function bonusWins(games, mult, at = 0) {
    const known = typeof mult === "number" && mult > 0 && at >= 0, n = !known || mult < 1.1 ? 0 : mult >= 1.175 ? 3 : 2;
    const hot = games.map((g, i) => {
      if (!g.win) return 0;
      if (i >= at && i < at + n) return 1;
      if (Number.isFinite(g.pm)) return g.pm >= 1 ? 1 : 0;
      return g.hltv >= 1.18 ? 0.5 : g.hltv <= 1.05 ? 0 : null;
    });
    const over = games.map((g, i) => g.elo > 40 && ![hot[i], hot[i + 1], hot[i + 2]].includes(0));
    over.forEach((o, i) => { if (o) for (let k = i; k < i + 3 && k < hot.length; k++) hot[k] = hot[k] || 0.5; });
    return games.map((g, i) => {
      if (!g.win || !(g.elo > 0)) return "";
      if (i === at && known) return n === 3 ? "sure" : "";
      const h = [hot[i], hot[i + 1], hot[i + 2]];
      if (h.every((x) => x === 1)) return "sure";
      return over[i] ? "over" : h.every((x) => x) ? "likely" : "";
    });
  }

  // The HLTV range someone with this average most likely plays in (v8.1.3): 10th to 90th percentile of their games. Karasu's
  // API has no per-game HLTV, so it is how much 731 players' last 30 games varied (Dec 10, 2026): a standard deviation of
  // about 0.204 + 0.128 x average, and 1.28 of those either way.
  function likelyRange(avg) {
    const d = 1.28 * (0.204 + 0.128 * avg), r2 = (x) => Math.round(Math.min(2.5, Math.max(0.3, x)) * 100) / 100;
    return [r2(avg - d), r2(avg + d)];
  }

  // elo (optional): the player's own pre-match Elo. Karasu never takes Elo below 0, so the loss is
  // capped at what the player has (a player on 0 Elo loses nothing). v4.0.0.
  // hot (optional): the player's hot streak going in (see streakBonus).
  // cold (optional): the player's cold streak going in (see lossPenalty).
  function estimate(ownAvg, enemyAvg, rating, elo, hot = 0, cold = 0) {
    const chance = winChance(ownAvg, enemyAvg);
    const win = Math.min(WIN_CAP, K * (1 - chance) * perf(0.87 * rating) * lossPenalty(cold));
    let loss = atLeastMin(Math.min(LOSS_CAP, K * chance * perf(1.98 - 0.84 * rating)));
    if (Number.isFinite(elo)) loss = Math.min(loss, Math.max(0, Math.round(elo)));
    // The bonus multiplies the capped win before the +3 floor (v4.2.8): a lopsided win stays +3.
    const bonus = streakBonus(hot, rating);
    return { chance, win: atLeastMin(win * bonus), loss, bonus };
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

  // Level for a whole-number Elo, plus how far it is to the next one (null at Ultimate).
  function level(elo) {
    // Number(...) || 0: a missing or unreadable Elo counts as 0 instead of throwing (findIndex -1) and
    // taking the whole redraw down with it.
    const e = Math.max(0, Math.round(Number(elo) || 0));
    const i = LEVELS.findIndex(([min]) => e >= min);
    const [min, label, rgb] = LEVELS[i];
    const up = i > 0 ? LEVELS[i - 1] : null;
    return {
      label,
      min,
      color: `rgb(${rgb.replace(/ /g, ",")})`,
      // Where a level bar's fill fades to (v4.4.7, Miroslav: like Karasu's profile bar, this level's colour into
      // the next one's). Ultimate has no next level, so its cyan fades to a light cyan.
      color2: up ? `rgb(${up[2].replace(/ /g, ",")})` : "rgb(103,232,249)",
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

  // Recent games count more (v4.6.3, Miroslav's pick "strong fade"): over the last 30 rated games
  // each one counts a little less than the one after it, the newest 3x as much as the 30th (game 10
  // about 70%, game 20 about 48%), so the last 10 carry ~46% of the average instead of 33%.
  // Backtest on 8,728 Competitive matches (Nov 10 - Dec 7, 2026): log-loss within noise of the flat
  // average (z -0.7), Strong form / Overperforming shares unchanged (14.8% / 2.7%).
  // xs: HLTV ratings, newest first. Returns NaN for none.
  const FORM_FADE = 3;
  const FORM_GAMES = 30;
  function fadeAvg(xs) {
    let sw = 0, sr = 0;
    xs.slice(0, FORM_GAMES).forEach((x, i) => { const w = FORM_FADE ** (-i / (FORM_GAMES - 1)); sw += w; sr += w * x; });
    return sw ? sr / sw : NaN;
  }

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

  return { estimate, streakBonus, lossPenalty, streakFrom, bonusWins, likelyRange, winChance, shownChance, ELO_SCALE, preMatchAvg, level, levels: LEVELS, FLAME_RATING, FORM_FULL_GAMES, FORM_CENTER, formRating, formElo, formTrend, fadeAvg, FORM_GAMES };
})();
