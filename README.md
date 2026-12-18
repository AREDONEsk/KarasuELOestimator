## Screenshots

<p align="center">
  <img src="store/v3/1-match-1280x800.png" width="800" alt="Win chances and Elo gain/loss in the match room">
</p>

<p align="center">
  <img src="store/v3/2-rows-1280x800.png" width="800" alt="Player rows with form, roles, broke streak and a hover card">
</p>

<p align="center">
  <img src="store/v3/3-queue-1280x800.png" width="800" alt="Queue page with party form, roles and the Level Bar">
</p>

<p align="center">
  <img src="store/v3/4-profile-1280x800.png" width="800" alt="Profile with Plays like, Consistency, Behavior and Best map">
</p>

<p align="center">
  <img src="store/v3/5-session-1280x800.png" width="800" alt="Session bar, Top 10 moment and Settings">
</p>


# Karasu ELO Estimator

**Unofficial** Chrome extension for [karasu.live](https://karasu.live). It shows each team's win chance and your estimated Elo gain or loss on the match page. It can also accept matches for you if you turn that on.

> Not affiliated with, endorsed by, or made by Karasu.

## Features

- **Win chance** for both teams, from the teams' average Elo.
- **Estimated Elo gain and loss** at your usual HLTV rating, plus the range from a bad game (0.6 rating) to a great game (1.69 rating).
- **Shown on the Overview tab** of every match, before, during and after the game.
- **Compact match room panel**: one card with each team's players as badges on its side (name up to 10 characters, full name on hover, level, Elo, "HLTV x.xx"; badges widen for long names and very long ones get a smaller font; premades framed together), and in the middle both win chances with a tug bar and your win/lose Elo. Click a badge to see that player's win/lose Elo, click again for yours. The ELO | FORM toggle switches the badges and team averages between Elo and form Elo (the level each player has been playing like) and is remembered.
- **Premade parties marked**: players who queued together are joined into one coloured block on the player chips, with a "Duo" / "Trio" / "4-stack" / "Full stack" badge; solo players get a grey "Solo" badge. Karasu's own player rows get the same coloured frame and badge around each party (Karasu's own rows already bracket them). This comes from the same lineup request the flags use, so it adds no API calls. Across 2,000 recent 5v5 matches the team with more premade players won about 50% of the time, so premades don't change the win chance.
- **Plays like on player profiles**: under the Elo and level, the player's HLTV-form Elo shown as the level they are playing at, with a trend arrow and a form graph.
- **Form tiers**: players playing well above their Elo get a highlight wherever their form shows (profile Plays like card, queue cards, leaderboard, match rows, hover cards): by level since 5.6.6: **Strong form** is the top ~15% of form at the player's Elo, **Overperforming** the top ~3% and **Unstoppable** the top ~1% (for example about 1.16 / 1.30 / 1.40 HLTV near 150 Elo, 1.32 / 1.43 / 1.51 near 700, never above 1.40 / 1.55 / 1.65, which is what higher levels need; a fixed table measured on 2,587 active players in Dec 2026). **Heating up**: when the last 10 games are 0.10+ above the last 30 and would be Strong form on their own, the tier goes up one step (Overperforming can become Unstoppable). Unstoppable is the top tier in Ultimate cyan with a triple chevron and small lightning strikes round the card (still with reduced motion).
- **Top 10 moment**: when a game takes your global leaderboard place into the top 10, the queue page dims, counts your place down and lands on it in gold with a ring and confetti, then flies it into the Last match card's leaderboard row, which keeps a gold TOP 10 pill. Reaching the top 3 does the same in Ultimate cyan with a TOP 3 pill. Skipped with reduced motion; no extra requests (it uses the leaderboard place the card already reads).
- **Consistency on player profiles**: under Karasu's "Last 30 games" card, a 0–100 consistency score in a ring (Locked in in Ultimate cyan, Reliable, Average, Shaky, Coinflip; 50 is a typical player) with a 5-step bar each for KAST swing (±), bad games, ADR swing and K/D swing (the K/D row: how far single games land from their total kills ÷ deaths, the same K/D the profile shows). Swings are compared with players who average about the same; a bad game is one well below the player's own average rating (0.35 below at a 1.15 average, growing to 0.43 at 1.65, since better players swing more). Drops in matches the team was expected to lose (under 35% win chance by Karasu's own numbers, the ones where a loss costs only a few Elo) count less, down to about a sixth at 10%; big ADR games in matches the team was clearly expected to win (over 58% win chance) count less too, down to about a sixth at 72%+; other great games always count. Needs 15 games. A Graph button shows how the score moved over the last 30 games (each point scored over the 30 games up to it), the line coloured by tier. Shown with the profile level outlook switch. One extra request per profile.
- **Behavior on player profiles**: in its own card under Plays like (left column), a 0–100 behavior score from the player's Karasu sanctions in the last 30 days (Trusted, Good, Warned, Risky, Toxic) with a shield, a score bar and a chip per kind of sanction (hover for dates), plus a chip while they are restricted right now. Missed accepts cost 2, not joining 4, leaving a match 8, team damage or a warning 10, toxicity / griefing / ghosting / hate speech 25; older sanctions count less (half at 30 days); cheating or smurf sanctions cap it at 10, and a cheating ban or anti-cheat flag reads "Cheating" instead of Toxic. One extra request per profile.
- **Nemeses on player profiles**: under Behavior, the opponents the player loses to most (longest current losing run, then worst record) over their latest 300 matches, with an Archenemy pill at 5 losses in a row and an In match pill when one is playing right now. The card is called Nemeses: the top nemesis shows in full, the 2nd fading and the 3rd almost see-through, with "Hover for more" under them; hover the card to bring them all up and slide open the 4th and 5th (v6.2.1).
- **Total matches played on player profiles**: between Karasu's Recent matches and Best map, the player's all-time match count on Karasu, with the all-time W–L split, win rate and the month they joined (plus a per-mode count when they also play Wingman or Duel). One small extra request per profile.
- **Best map on player profiles**: under Karasu's Recent matches card, a banner with the player's best map over their last 100 maps (win rate, W–L, HLTV, ADR, on Karasu's map art) and a line for their worst; "All maps" opens every map with a win-rate bar, W–L and HLTV. Best = win rate and map HLTV together, with few-game maps pulled toward the player's usual numbers (3 games needed). One extra request per profile.
- **Impact on player profiles**: under Consistency, a 0–100 Impact score (Playmaker in Ultimate cyan with an occasional lightning flash behind it, Impactful in gold, Solid, Low, Bot) on a slider from Weakest to Top, plus a small slider each for Clutch, Entry, Trade and Carry with a tick at typical; hover a row for its numbers. Over the last 30 games (clutches and the duel/trade volume compared with players of about the same Elo, the rest with all players): clutches won (1v2 or harder, harder ones count more), opening duels won (60%) and opening duels taken (40%), deaths traded (60%) and trade kills (40%), top frag in wins (50%) and staying off the bottom in losses (50%; a bottom frag as a heavy underdog counts less, by Karasu's win chance, and none at all always scores above the middle). All four parts count the same, 25% each. Needs 15 games. Also on the hover cards. Two extra requests per profile.
- **Compare with me**: on another player's profile, a wide cyan "Compare with me" bar in the Last 30 games card, just above Consistency, opens a side-by-side panel, you on the left and them on the right: Elo and Form Elo bars in level colours, last-30 HLTV / ADR / K/D / KAST bars in five tiers (red, white, green, gold, cyan; the lower side darker), Consistency and Impact as tier symbol badges, the four Impact parts as dot strips, Behavior shields and best maps. Uses the hover card lookups, so it shares their cache.
- **Hover cards on player names**: rest the pointer on a player's name anywhere on Karasu (match room, leaderboard, queue party cards, friend lists, any profile link) for a mini profile: Elo and level, Plays like (form Elo, in its level's colour, with the Strong form / Overperforming / Unstoppable tag), Consistency, Behavior, Best map and Impact, plus a button row (Karasu profile, Steam profile, copy Steam ID). Nothing loads until the pointer has rested on a name for about a third of a second; it uses the same requests as the profile, sent together as one, and the shared lookup cache. Always on.
- **Profile Elo graph in level colours**: Karasu's Elo history chart on a profile (Elo tab) draws its line and fill in the level colours, changing colour exactly where the line crosses a level threshold. Win/loss dots stay green/red.
- **HLTV rating colours** everywhere the extension shows a rating (and on Karasu's own rating numbers): red below 1.00, orange-red 1.00–1.09, white 1.10–1.24, green 1.25–1.59, shiny gold 1.60–1.84 and Ultimate cyan shimmer with a thin cyan edge from 1.85.
- **Session card in Karasu's left sidebar**: a card just above your profile block with your current session (games started less than 3 hours apart, or your last session if you're not playing). Its band turns green or red with your net Elo and has a small Elo line; below are wins and losses, average HLTV, your last results and a bar to your next level. While Karasu's win-streak bonus is on (2+ wins in a row above your team's average), a gold 🔥 WINSTREAK ELO BONUS ×1.15 / ×1.2 shows under the band. Hover the cyan DETAILS button and a wide panel opens beside the sidebar with every stat (K/D, ADR, average kills, form Elo change since the session started, current and longest streaks), graphs of your Elo and form Elo that change colour exactly where they cross a level line (with "X ELO needed to Level Y" when the next level is within 100), your best and worst game and every game with its map, Elo change and HLTV. While you're in a live match (once you've opened its match room), the card shows IN MATCH with the map, your Elo for a win and a loss at your HLTV average with your usual range beside each, a 🔥 when the win-streak bonus is on, and the win chance. The × closes the card in that tab until your next game, without changing the Session tracker switch. With the sidebar collapsed the card floats at the bottom left. An optional tilt warning flags 3+ losses in a row, or an HLTV that's falling over your last 3 games, while the session is still going; the same warning shows under the stat bar on the queue page.
- **Stream overlay for OBS**: "Save file" under Stream overlay on the popup's Overview tab saves karasu-overlay.html with your Steam ID filled in. In OBS add a Browser source, tick Local file, pick it and size it 420 × 170. It shows, with no background box: your level hexagon, your Elo in your level's colour, today's Elo change, your leaderboard place in gold, your last 4 matches (map and Elo change, green / red, in gold when Karasu's win-streak bonus boosted the win), with the top row and stats spread to the games' width and last-20 K/D, ADR, HLTV and win %, coloured like everywhere else in the extension. The streak bonus isn't in that API either, so a win counts as boosted when it is over +40, or when it and the two games before it were all wins with at least as many kills as deaths (right on 91% of recent wins tested; the API returns only 5 games, so the 4th game turns gold only when over +40). It reads Karasu's public player API by itself once a minute (OBS can't run the extension). That API has no HLTV ratings, so HLTV is estimated from kills and deaths per round and ADR (within 0.05 of the real last-20 average for 94% of 434 players tested).
- **Map estimates**: during the veto, each map still in play on Karasu's own veto cards shows your team's win chance on that map and the map win rates, labelled YOU and THEM (your team vs the enemy); the best and worst map left get a green and red frame. Once the map is picked, the team cards switch to map form: each player's chip shows their HLTV on that map (blended with their last-30 form, as if the usual form were 10 extra games), and the win chance and win/lose tiles use it. On the queue page, each map preference card shows your own win % and average HLTV on that map ("No games" on maps you haven't played). In a test on 1,998 Karasu matches map records only weakly predicted results, so this is a rough guide.
- **Archenemy tag**: on Karasu's match rows, a red "Archenemy" pill with a devil skull after the name of an enemy-team player you lost your last 5 games against (5 of 5 only; never on teammates). Needs your Steam ID, which the extension learns once you're signed in to karasu.live.
- **Broke streak**: when a match ended a player's Karasu win-streak bonus (they went in with 2+ wins in a row above their team's average and then lost, or won below their team's average). In finished match rooms the row gets a faint red / gold wash, a gold line along its bottom and a tiny "BROKE STREAK · ×1.15 BONUS LOST" line (×1.2 after 3+ wins) under Elo / FORM. On profiles it's a faint tilted "BROKE STREAK" stamp (smaller in the Recent matches card, and in the map column of the Matches tab). Hover it for details. On profiles, wins that got the streak bonus show their +Elo in gold. One extra request per profile, two per finished match.
- **Player roles on the queue page**: a "Roles" switch above the party cards (on by default) shows each player's Primary and Secondary role (Sniper, Entry, Support, else Rifler) inside their card: the card's lower half tinted in the main role's colour, the role names over a split bar along the bottom, and role emblems on the avatar, worked out the same way as the Combat tab on their Karasu profile, from their last 30 Karasu maps. One request for the whole party.
- **Player roles in the match room**: a Role tile in front of each row's stats shows the main role's emblem, with the second role as a small emblem on its corner; hover it for the role names. One request for all 10 players. The popup's "Display Roles" switch (Match room, on by default) turns roles on or off on both pages.
- **Misbehavior warning**: on Karasu's match rows, a red warning triangle after the name of any player in the match whom Karasu has sanctioned for toxicity, unsportsmanlike behavior, griefing, ghosting, hate speech or leaving a match before it ended; hover it to see "Misbehavior ×N" and each sanction with its date and length. Never shown on you or the friends you queued with. Sanctioned teammates outside your party also get faint red stripes on their row. Missed accepts and other sanctions are ignored. Switch: Extra features → Show players' sanctions (on by default).
- **Auto-accept** with an adjustable delay (2 s by default). It is on when you install the extension; turn it off in Settings.
- **Last-5 W/L strip hidden** on Karasu's player rows by default, since it mostly fuels blaming (switch it back on in Settings). "Compact player stats" (on by default) puts Karasu's match room stats back on one line: Matches, Rating, ADR (coloured like HLTV), Win rate; switched off, you get Karasu's full stat grid instead.
- **FACEIT Elo** (on by default, switch it off in Settings): each player's FACEIT Elo and level on Karasu's match rows, right-aligned between Form and Rating, taken from the FACEIT account Karasu has linked (a dash when there's none). The same switch adds a FACEIT column to the leaderboard, after Form; click its header to sort the page by FACEIT Elo.
- **Tools tab in the popup** (v6.1.8): **Performance mode** for slow PCs (off by default): the extension's animations, glows and number count-ups jump straight to the end, page changes are checked once a second instead of 4 times, and tabs in the background don't redraw until you come back to them. It shows your PC's CPU threads and memory and marks the mode "Recommended" with 4 or fewer of either. **Diagnostics**: Karasu API health (from the requests your open karasu.live tabs made, or a "Test now" check), requests, errors and rate limits, average and slowest answer, requests saved by merging, redraws and how long they take, how many tabs are reporting, and the last error; "Reset counters" and "Copy report" (a short JSON report without your Steam ID, to paste when something looks wrong). The **lookup cache** is part of Diagnostics (v6.2.0): saved answers, hit rate, extension storage used and a "Clear cache" button. Diagnostics shows only a summary (API status, and the cache's saved answers and hit rate) until you click "Details" (v6.1.9). New switches go in this tab, not in Settings.
- **Match found alert** (v6.4.5, Tools tab, on by default): when Karasu's accept button pops, also in a background or minimised karasu.live tab, the tab title flashes and the Karasu tab comes to the front. "Play a sound" (off by default since v6.4.7) adds the extension's own sound (Chime, Alarm, Horn or Arcade, with a volume slider and a Test button that works with the switch off), and repeats it every few seconds for up to 30 s until the match is accepted (by you or by auto-accept). The tab title flashes "MATCH FOUND", and "Bring Karasu to front" switches to the Karasu tab and flashes Chrome in the taskbar without stealing focus. Chrome only lets a page make sound after you've clicked or typed in it once; any click on karasu.live unlocks the alert for the rest of that tab's life. With several Karasu tabs open, only one rings. A karasu.live tab must be open (Karasu's queue lives in that tab); Chrome's Memory Saver can put a background tab to sleep, so add karasu.live to "Always keep these sites active" in Chrome's Performance settings.
- **Launcher mode** (v6.4.6, Tools tab, off by default): for karasu.live in its own app window. Karasu's left menu keeps only My stats, Queue and Leaderboard, and everything else (Skins and the rest) moves into a ☰ More menu at the end of the list, so nothing is lost. With "Only in the app window" (on by default) normal tabs keep the full menu. "Open app window" opens Karasu in a window without tabs or an address bar; you can also use Chrome's ⋮ → Cast, save and share → Install page as app. The extension runs in that window like in any tab, except that the session tracker is hidden while Launcher mode is active (v6.4.9).
- **Extension legend** (v6.2.1, renamed from Badge legend in v6.4.0): the "Extension legend" button above Levels preview on the popup's Overview tab opens a page in a new tab explaining every pill, icon and colour tier the extension draws (levels, HLTV / ADR colours, form tiers, match row pills, roles, match room, queue page, leaderboard, profile scores, profiles, session and stream overlay); click an entry marked + for the details (v6.4.1).
- **Mute animations** (v6.2.1, Tools tab, off by default): our glows, pulses and shimmers stop and text glows go, but every colour, gradient and tier stays. Unlike Performance mode it keeps transitions, count-ups and the normal redraw speed.
- **Small comforts** (v6.2.1): profile cards (Behavior, Nemeses, Consistency, Impact, Best map, Total matches) show grey placeholder bars while their stats load instead of popping in; the Consistency Graph and Best map "All maps" stay open or closed after a reload; middle-click a player's chip or badge in the match room to open their Karasu profile in a new tab; more pills and icons explain themselves on hover (role tiles, tilt warning, live dot, ladder chase tags), and Karasu's own titles no longer get our tooltip.
- **Settings tab in the popup**: switches for auto-accept, hide last-5 results, matches played, map estimates, FACEIT Elo, Plays like and Behavior on profiles, session tracker, tilt warning, teammate synergy and show nemeses on profiles, show players' sanctions in the match room, the Level Bar (queue page), hiding the sidebar's "Join our Discord" / "Install App". Defaults: everything is on, auto-accept included (with a 2 s wait); switch off anything you don't want. Everything else is always on. Three presets next to the tabs set all the feature switches at once: **Minimal** (everything except FACEIT Elo, session tracker, tilt warning, sanctions, nemeses and the Level Bar), **Standard** (everything except FACEIT Elo, nemeses and sanctions) and **Fancy** (every switch on, the default); the one matching your switches is lit. Auto-accept is never changed by a preset. Hover anything the extension adds to a page for a short explanation.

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
| `sound.js`, `alert.js` | Match found alert: the sounds (drawn with Web Audio, no audio files) and the script that plays them when a match pops |
| `background.js` | Service worker for the Match found alert: picks one tab to ring and brings it to the front |
| `overlay.html` | Stream overlay page that the popup saves as karasu-overlay.html for OBS (reads only your public player card from api.karasu.live) |
| `profile-chart.js` | Recolours Karasu's profile Elo chart in the level colours (runs inside the page, only changes colours) |
| `popup.html`, `popup.js` | Popup: Overview tab (level, rating), Settings tab (feature switches, auto-accept) and Tools tab (Match found alert, Launcher mode, Performance mode, Diagnostics, lookup cache) |
| `legend.html`, `legend.js` | Full-page badge legend opened from the popup (static, loads nothing from the internet) |
| `icons/` | Icons |

## Privacy

The extension collects no data and sends nothing to the developer or any third party. It only runs on karasu.live, and its only network requests are read-only queries to karasu.live's own public stats (api.karasu.live and the public leaderboard). Settings, your own Elo and Steam ID and a short-lived cache of lookups are kept in Chrome's own extension storage. See [PRIVACY.md](PRIVACY.md).

## Permissions

- `storage`: saves your settings, your own Elo and Steam ID, recent games for the session tracker, the match you're playing (for the session card), which panels you left open, the Tools tab's diagnostics counters and a short-lived cache of lookups.
- Content scripts on `https://karasu.live/*`: read karasu.live pages and show the estimates there. One small script (`profile-chart.js`) runs in the page itself, only to recolour the profile Elo chart; it makes no requests and reads no data.
- The stream overlay is saved as an ordinary download from the popup, so it needs no downloads permission. The saved file runs in OBS (or a browser), not in the extension.
- The Match found alert needs no permission: its service worker (`background.js`) only switches to the karasu.live tab that found the match and flashes its Chrome window, which any extension may do.
- No other permissions: no tabs, history, cookies, scripting or remote code.
- Host access to `https://api.karasu.live/*`: read-only queries to karasu.live's public stats API (players' public HLTV ratings, line-ups, match results).

## License

[MIT](LICENSE)
