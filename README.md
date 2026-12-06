## Screenshots

<p align="center">
  <img src="store/v2/match-1280x800.png" width="800" alt="Win chances and Elo gain/loss on the team cards">
</p>

<p align="center">
  <img src="store/v2/profile-1280x800.png" width="800" alt="Profile">
</p>

<p align="center">
  <img src="store/v2/pages-1280x800.png" width="800" alt="Pages">
</p>


# Karasu ELO Estimator

**Unofficial** Chrome extension for [karasu.live](https://karasu.live). It shows each team's win chance and your estimated Elo gain or loss on the match page. It can also accept matches for you if you turn that on.

> Not affiliated with, endorsed by, or made by Karasu.

## Features

- **Win chance** for both teams, from the teams' average Elo.
- **Estimated Elo gain and loss** at your usual HLTV rating, plus the range from a bad game (0.6 rating) to a great game (1.69 rating).
- **Shown on the Overview tab** of every match, before, during and after the game.
- **Premade parties marked**: players who queued together are joined into one coloured block on the player chips, with a "Duo" / "Trio" / "4-stack" / "Full stack" badge; solo players get a grey "Solo" badge. Karasu's own player rows get the same coloured frame and badge around each party (Karasu's own rows already bracket them). This comes from the same lineup request the flags use, so it adds no API calls. Across 2,000 recent 5v5 matches the team with more premade players won about 50% of the time, so premades don't change the win chance.
- **Level outlook on player profiles**: from the last-30 HLTV rating and win rate, the average Elo per game and roughly how many games until the next level (or a level drop), plus the player's HLTV-form Elo.
- **Session tracker at the bottom right of Karasu pages**: your current session (games started less than 3 hours apart, or your last session if you're not playing) with net Elo, wins and losses, average HLTV rating and an Elo graph. An optional tilt warning flags 3+ losses in a row, or an HLTV that's falling over your last 3 games, while the session is still going. The same warning shows under the stat bar on the queue page. A DETAILED VIEW button opens extended stats under the graph: K/D, ADR, average kills, form Elo change since the session started, current and longest streaks, your best and worst game, and every game with its map, Elo change and HLTV (remembered across tabs). The – button shrinks the card to a small pill (net Elo and W–L) and clicking the pill opens it again; this is remembered across tabs. It moves up out of the way of anything Karasu pins to the bottom right, and the post-match card floats right above it.
- **Map estimates**: during the veto, each map still in play on Karasu's own veto cards shows your team's win chance on that map and the map win rates, yours vs the enemy's; the best and worst map left get a green and red frame. Once the map is picked, the team cards switch to map form: each player's chip shows their HLTV on that map (blended with their last-30 form, as if the usual form were 10 extra games), and the win chance and win/lose tiles use it. On the queue page, each map preference card shows your own win % and average HLTV on that map ("No games" on maps you haven't played). In a test on 1,998 Karasu matches map records only weakly predicted results, so this is a rough guide.
- **Archenemy tag**: on Karasu's match rows, a red "Archenemy" pill with a devil skull after the name of an enemy-team player you lost your last 5 games against (5 of 5 only; never on teammates). Needs your Steam ID, which the extension learns once you're signed in to karasu.live.
- **Misbehaviour warning**: on Karasu's match rows, a red warning triangle after the name of any player in the match whom Karasu has sanctioned for toxicity, unsportsmanlike behaviour, griefing, ghosting, hate speech or leaving a match before it ended; hover it to see "Misbehaviour ×N" and each sanction with its date and length. Never shown on you or the friends you queued with. Sanctioned teammates outside your party also get faint red stripes on their row. Missed accepts and other sanctions are ignored. Switch: Extra features → Show players' sanctions (on by default).
- **Optional auto-accept** with an adjustable delay. It is off until you turn it on.
- **Last-5 W/L strip hidden** on Karasu's player rows by default, since it mostly fuels blaming (switch it back on in Settings). "Compact rows + matches played" (on by default) puts Karasu's match room stats back on one line (Rating, K/D, Avg kills, Win rate) and shows each player's total Karasu matches under their Elo; switched off, you get Karasu's full stat grid instead.
- **FACEIT Elo** (off by default, switch it on in Settings): each player's FACEIT Elo and level on Karasu's match rows, right-aligned between Form and Rating, taken from the FACEIT account Karasu has linked (a dash when there's none). The same switch adds a FACEIT column to the leaderboard, after Form; click its header to sort the page by FACEIT Elo.
- **Settings tab in the popup**: switches for auto-accept, hide last-5 results, matches played, map estimates, FACEIT Elo, profile level outlook, session tracker, tilt warning, teammate synergy and show nemeses on profiles, show players' sanctions in the match room, the Level Bar (queue page and match room), hiding the sidebar's "Join our Discord" / "Install App". Defaults: everything on (auto-accept with a 2 s wait too) except FACEIT Elo and the tilt warning. Everything else is always on.

## How the estimate works

Karasu does not publish its Elo formula. This model was refitted (v4.2.6) on 9,846 real Competitive results and is within 1 Elo on about 86% of them.

```
chance = 1 / (1 + 10 ^ ((enemyAvg - teamAvg) / 400))      // standard Elo win chance
win    = 44 × (1 − chance) × clamp(0.87 × rating, 0.5, 1.5)
loss   = 44 × chance       × clamp(1.98 − 0.84 × rating, 0.5, 1.5)
```

`rating` is the player's HLTV rating in the match. Karasu keeps its performance multiplier between 0.5 and 1.5, so a huge game (the flame icon at 1.69+) can't earn more than 1.5×. Wins and losses are capped at 40, and every change is at least 3. Hot streak: when a player won their last 2 Competitive games above their team's average (performance 1.0+, about HLTV 1.15) and does it again, Karasu multiplies the win by ×1.15 (×1.2 after 3+) after the cap, which is where +46 and +48 come from. The win tile shows a "Streak" tag then.
Your own Elo does not change the result; only the two team averages and how you play do.

The model is in [`model.js`](model.js).

## Install

**From source (Chrome, Edge, Brave, Opera):**

1. Download this repository (**Code → Download ZIP**) and unzip it.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and choose the unzipped folder.
4. Click the extension's icon and set your usual HLTV rating.

## Files

| File | What it does |
|---|---|
| `manifest.json` | Extension setup and permissions |
| `model.js` | The Elo estimate formula |
| `content.js` | Reads both teams' Elo on the match page and draws the estimate cards |
| `session.js` | Loads your recent games for the session tracker |
| `accept.js` | Optional auto-accept |
| `popup.html`, `popup.js` | Popup: Overview tab (level, rating) and Settings tab (feature switches, auto-accept) |
| `icons/`, `assets/icon.svg` | Icons |

## Privacy

The extension collects no data and makes no network requests. It only runs on karasu.live and saves your settings in Chrome's own extension storage. See [PRIVACY.md](PRIVACY.md).

## Permissions

- `storage`: saves your settings.
- Access to `https://karasu.live/*`: reads the match page and shows the estimates there.

## License

[MIT](LICENSE)
