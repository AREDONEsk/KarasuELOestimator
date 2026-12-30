## Screenshots

<p align="center">
  <img src="store/v3/1-match-1280x800.png" width="800" alt="Win chances and Elo gain/loss in the match room">
</p>

<p align="center">
  <img src="store/v3/2-rows-1280x800.png" width="800" alt="Player rows with form, roles and a hover card">
</p>

<p align="center">
  <img src="store/v3/3-queue-1280x800.png" width="800" alt="Queue page with party form, roles and the Level Bar">
</p>

<p align="center">
  <img src="store/v3/4-profile-1280x800.png" width="800" alt="Profile with Plays like and Best map">
</p>

<p align="center">
  <img src="store/v3/5-session-1280x800.png" width="800" alt="Session bar, Top 10 moment and Settings">
</p>


# Karasu ELO Estimator

**Unofficial** Chrome extension for [karasu.live](https://karasu.live). It shows each team's win chance and your estimated Elo gain or loss on the match page. It also accepts matches for you, which you can switch off in Settings.

> Not affiliated with, endorsed by, or made by Karasu.

## Features

- **Your own Karasu API key** (v8.0.9): since December 2026 Karasu asks add-ons to use its public API with each player's own key. The key is free (karasu.live → Settings → API Keys) and the page that opens after installing explains it in three steps. With a key you get everything below; without one, win chance, Elo estimates, FORM from what the page shows, auto-accept, Auto-Join and the match alert still work (see No API mode). Karasu allows 10 requests a minute per player, so some stats can take a moment to appear.
- **Win chance** for both teams, from the teams' average Elo.
- **Estimated Elo gain and loss** at your usual HLTV rating, plus the range from a bad game (0.6 rating) to a great game (1.69 rating).
- **Shown on the Overview tab** of every match, before, during and after the game.
- **Compact match room panel**: one card with each team's players as badges on its side (name up to 10 characters, full name on hover, level, Elo, "HLTV x.xx"; badges widen for long names and very long ones get a smaller font; premades framed together), and in the middle both win chances with a tug bar and your win/lose Elo. Click a badge to see that player's win/lose Elo, click again for yours. The ELO | FORM toggle switches the badges and team averages between Elo and form Elo (the level each player has been playing like) and is remembered.
- **Premade parties marked**: players who queued together are joined into one coloured block on the player chips, with a "Duo" / "Trio" / "4-stack" / "Full stack" badge; solo players get a grey "Solo" badge. Karasu's own player rows get the same coloured frame and badge around each party (Karasu's own rows already bracket them). The parties come from the brackets Karasu draws on the page. Across 2,000 recent 5v5 matches the team with more premade players won about 50% of the time, so premades don't change the win chance.
- **Plays like on player profiles**: under the Elo and level, the player's HLTV-form Elo shown as the level they are playing at, read from the page.
- **Form tiers**: players playing well above their Elo get a highlight wherever their form shows (profile Plays like card, queue cards, leaderboard, match rows, hover cards): by level since 5.6.6: **Strong form** is the top ~15% of form at the player's Elo, **Overperforming** the top ~3% and **Unstoppable** the top ~1% (for example about 1.16 / 1.30 / 1.40 HLTV near 150 Elo, 1.32 / 1.43 / 1.51 near 700, never above 1.40 / 1.55 / 1.65, which is what higher levels need; a fixed table measured on 2,587 active players in Dec 2026). Unstoppable is the top tier in Ultimate cyan with a triple chevron and small lightning strikes round the card (still with reduced motion).
- **Top 10 moment**: when a game takes your global leaderboard place into the top 10, the queue page dims, counts your place down and lands on it in gold with a ring and confetti, then flies it into the Last match card's leaderboard row, which keeps a gold TOP 10 pill. Reaching the top 3 does the same in Ultimate cyan with a TOP 3 pill. Skipped with reduced motion; no extra requests (your place comes with your own API answer).
- **XP progress after a match** (v8.0.2): in the queue page's Last match card, your XP level with a small bar in its colour, how far into the level you are and the XP the game brought, counted up from before the game. Off with "XP rank visuals".
- **Karasu+ moment**: when a game takes your Karasu XP level past a free Karasu+ week (every 50 levels), the Last match card on the queue page shows the Karasu+ badge filling in your new XP colour and KARASU+ stamping in, then the badge shrinks and flies into the Karasu+ icon on your party card, and the match's own rows come back with a small KARASU+ tag. The card keeps its height, so nothing below it moves (v7.4.7). Skipped with reduced motion.
- **Share card** (v7.4.2): a "Share card" button above your own finished matches, and SHARE on the queue page's Last match card, copies a picture to paste into Discord: your flag in your level colour with your Elo and the Elo you gained or lost, the score, the map and your team's kills, deaths, assists, ADR and K/D. It can be saved as a file too.
- **Total matches played on player profiles**: between Karasu's Recent matches and Best map, the player's all-time match count on Karasu.
- **Best map on player profiles**: under Karasu's Recent matches card, a banner with the player's best map over their last 100 maps (win rate, W–L, HLTV, ADR, on Karasu's map art) and a line for their worst; "All maps" opens every map with a win-rate bar, W–L and HLTV. Best = win rate and map HLTV together, with few-game maps pulled toward the player's usual numbers (3 games needed). Total matches and Best map share one request.
- **Mercurial in the middle of the profile** (v7.9.8): Karasu's small Mercurial button moves from the left card to the Last 30 games card, a bit bigger. Clicking it, or "View history" below it, opens the Mercurial tab. Shown with the Profile Level Extended switch.
- **Compare with me**: on another player's profile, a wide cyan "Compare with me" bar in the Last 30 games card opens a side-by-side panel, you on the left and them on the right: Elo and Form Elo bars in level colours, last-20 HLTV / ADR / K/D bars in five tiers (red, white, green, gold, cyan; the lower side darker), win rate and best maps.
- **Hover cards on player names**: rest the pointer on a player's name anywhere on Karasu (match room, leaderboard, queue party cards, friend lists, the Friends panel and its STEAM tab, any profile link) for a mini profile: Elo and level, role, Plays like with its form tier, last-20 HLTV, K/D, ADR, win rate, current streak and total matches, plus a button row (Karasu profile, Steam profile, copy Steam ID).
- **Profile Elo graph in level colours**: Karasu's Elo history chart on a profile (Elo tab) draws its line and fill in the level colours, changing colour exactly where the line crosses a level threshold. Win/loss dots stay green/red.
- **HLTV rating colours** everywhere the extension shows a rating (and on Karasu's own rating numbers): red below 1.00, orange-red 1.00–1.09, white 1.10–1.24, green 1.25–1.59, shiny gold 1.60–1.84 and Ultimate cyan shimmer with a thin cyan edge from 1.85.
- **Session card in Karasu's left sidebar**: a card just above your profile block with your current session (games started less than 3 hours apart, or your last session if you're not playing). Its band turns green or red with your net Elo and has a small Elo line; below are wins and losses, K/D, your last results and a bar to your next level. Hover the cyan DETAILS button and a wide panel opens beside the sidebar with every stat, a graph of your Elo in level colours, your best and worst game and every game with its map, Elo change and K/D. While you are in a match it shows your Elo for a win and a loss. Karasu's API lists your last 5 games, so games played before the extension first saw them can be missing. The gold win-streak bonus and the red loss-streak penalty are estimated from your kills and deaths. × hides the card until your next game.
- **Stream overlay for OBS**: on the popup's Overview tab, "Save file" saves karasu-overlay.html with your Steam ID and key filled in. The key stays on your computer and in that file, so don't share the file. Files saved before v7.9.7 have no key and must be saved again. In OBS add a Browser source, tick Local file, pick it and size it 420 × 170. It shows, with no background box: your level hexagon, your Elo in your level's colour, today's Elo change, your leaderboard place in gold, your last 4 matches (map and Elo change, green / red, in gold when Karasu's win-streak bonus boosted the win), with the top row and stats spread to the games' width and last-20 K/D, ADR, HLTV and win %, coloured like everywhere else in the extension. The streak bonus isn't in that API either, so a win counts as boosted when it is over +40, or when it and the two games before it were all wins with at least as many kills as deaths (right on 91% of recent wins tested; the API returns only 5 games, so the 4th game turns gold only when over +40). It reads Karasu's public player API by itself once a minute (OBS can't run the extension). That API has no HLTV ratings, so HLTV is estimated from kills and deaths per round and ADR (within 0.05 of the real last-20 average for 94% of 434 players tested).
- **Map estimates**: during the veto, each map still in play on Karasu's own veto cards shows your team's win chance on that map and the map win rates, labelled YOU and THEM (your team vs the enemy, from each player's last 100 matches); the best and worst map left get a green and red frame. Once the map is picked, the team cards switch to map form: each player's chip shows their HLTV on that map (blended with their last-30 form, as if the usual form were 10 extra games), and the win chance and win/lose tiles use it. On the queue page, each map preference card shows your own win % and average HLTV on that map ("No games" on maps you haven't played). In a test on 1,998 Karasu matches map records only weakly predicted results, so this is a rough guide.
- **Fancy Queue Page** (on by default): your party as five hanging flags in each player's level colour (a Karasu+ player's own card picture becomes the flag), with form (tier glow on the top edge), a big avatar with the XP ring, role, Elo, XP rank, a stitched black and gold "NEXT WIN" hem with the win-streak bonus (+15% / +20% Elo), estimated from kills and deaths for you and from the current streak for teammates, or a red one with a torn end for the loss-streak penalty (−15% to −60% Elo, a deeper tear the longer the streak), the Level Bar under them, and players in queue (green when more than 17% as many people queue as play, 10 per live match, red under 10%) / matches live next to the Queue button, which shows the queue time while you search. If you go back, the normal queue page keeps the same bottom row (game mode and maps, Queue with the timer in it, players in queue / matches live) instead of Karasu's stat bar (Elo, players queued, elapsed, form), and offers "Try out the new queue page" under it until you press "Keep current design"; "Revert back to Karasu design" goes back and stays that way through updates; "Keep current design" next to it hides both buttons. Karasu's own "Karasu Match Alerts" link is not shown on either. Also in the popup: Extra features → Fancy Queue Page. Narrow windows keep the normal page.
- **Saved parties** (v7.3.8): a row above the party cards on the queue page (normal and Fancy) with up to 5 of your usual parties. "+ Save a party" starts with whoever is in your party now, or pick up to 4 friends and give it a name. Each button shows how many are online; one click invites everyone online who isn't in your party yet, through Karasu's own invite. The pencil edits or deletes it. Switch: Settings → Misc → Saved parties, off by default (since v7.8.6); turning it off keeps your parties for later.
- **Sponsor banner on the queue page**: Karasu's own sponsor banner is shown right under the Queue button instead of at the top of the page. The banner and its link stay as they are.
- **Player roles in the match room**: a Role tile in front of each row's stats shows the main role's emblem, as Karasu's API gives it. The queue page's party cards show the main role too: the card's lower half tinted in its colour, the role name and an emblem on the avatar. The popup's "Display Roles" switch (Match room, on by default) turns roles on or off on both pages.
- **Auto-accept** with an adjustable delay (2 s by default). It is on when you install the extension; turn it off in Settings.
- **Auto-Join** (v6.6.7, card with a slider since v6.6.9): a full-width "NEW IN KARASU ELO ESTIMATOR" card right above Karasu's Join Server button in the match room. Turn it on with its switch and drag the slider (0:00 to 5:00, 5 s steps) to pick how long after the server is ready it should join; both are remembered for every match (Off by default, 0:30 when first turned on). Karasu gives you 5:00 from "server ready" to connect, otherwise the match is cancelled and no-shows get a queue cooldown, so the last 30 s of the slider are striped red as a ban-risk warning. It follows Karasu's own "Connect within" timer when the page shows it. When you're in the lineup but not in the game yet, it counts down ("Joining in 0:22", with Join now and Cancel) and then opens Karasu's own Join Server link for you, once per match. It never joins for spectators or when Karasu already shows you in the game. The first time you turn it on, it opens Steam once right away so Chrome's one-time "Open Steam?" prompt shows while you're at the PC: tick "Always allow karasu.live to open links of this type" and press Open, so it can join hands-free later (a "Test Steam link" button repeats the check). Not in the popup on purpose: the card is the setting.
- **Ping to the match server** (v7.3.9): your ping right after the server city in the match room header ("Europe · Dusseldorf ~24 ms"), green under 30, lime under 50, amber under 75, red above. It's Karasu's own measurement from your browser to its servers in that city, the one it uses for matchmaking, so the ping in game can be a bit different. Measured when you open the room and once more a minute later; click it to measure again. Hidden on finished matches and when Karasu has no measurement for that city.
- **Last-5 W/L strip hidden** on Karasu's player rows by default, since it mostly fuels blaming (switch it back on in Settings). "Compact player stats" (on by default) puts Karasu's match room stats back on one line: Matches, Rating, ADR (coloured like HLTV), Win rate; switched off, you get Karasu's full stat grid instead.
- **Tools tab in the popup** (v6.1.8): **Performance mode** for slow PCs (off by default): the extension's animations, glows and number count-ups jump straight to the end, page changes are checked once a second instead of 4 times, and tabs in the background don't redraw until you come back to them. It shows your PC's CPU threads and memory and marks the mode "Recommended" with 4 or fewer of either. **Diagnostics**: Karasu API health (from the requests your open karasu.live tabs made, or a "Test now" check), requests, errors and rate limits, average and slowest answer, requests saved by merging, redraws and how long they take, how many tabs are reporting, and the last error; "Reset counters" and "Copy report" (a short JSON report without your Steam ID, to paste when something looks wrong). The **lookup cache** is part of Diagnostics (v6.2.0): saved answers, hit rate, extension storage used and a "Clear cache" button. Diagnostics shows only a summary (API status, and the cache's saved answers and hit rate) until you click "Details" (v6.1.9). New switches go in this tab, not in Settings.
- **API key card** (Tools tab, v8.0.9): whose key is saved and whether Karasu accepts it, with a button to the setup page to change or remove it.
- **No API mode** (Tools tab): the extension asks Karasu for nothing at all. It is on by itself while you have no working API key, you can switch it on by hand, and it turns itself on when Karasu's API stops answering (5 failed requests in a row over at least 2 minutes; it then tries once a day and turns itself off at the first good answer). Win chance, Elo estimates and FORM in the match room, premade frames and Plays like on profiles keep working from what the page shows; the queue page and leaderboard show the FORM of players you came across in the last 24 hours. Everything that needs Karasu's answers is hidden (map estimates, roles, hover cards, Total matches, Best map, Compare, session tracker, XP, share card). A red box in the corner says so; close it with ×.
- **Match found alert** (v6.4.5, Tools tab, on by default): when Karasu's accept button pops, also in a background or minimised karasu.live tab, the tab title flashes and the Karasu tab comes to the front. "Play a sound" (off by default since v6.4.7) adds the extension's own sound (Chime, Alarm, Horn or Arcade, with a volume slider and a Test button that works with the switch off), and repeats it every few seconds for up to 30 s until the match is accepted (by you or by auto-accept). The tab title flashes "MATCH FOUND", and "Bring Karasu to front" switches to the Karasu tab and flashes Chrome in the taskbar without stealing focus. Chrome only lets a page make sound after you've clicked or typed in it once; any click on karasu.live unlocks the alert for the rest of that tab's life. With several Karasu tabs open, only one rings. A karasu.live tab must be open (Karasu's queue lives in that tab); Chrome's Memory Saver can put a background tab to sleep, so add karasu.live to "Always keep these sites active" in Chrome's Performance settings.
- **Launcher mode** (v6.4.6, Tools tab, off by default): for karasu.live in its own app window. Karasu's left menu keeps only My stats, Queue and Leaderboard, and everything else (Skins and the rest) moves into a ☰ More menu at the end of the list, so nothing is lost. With "Only in the app window" (on by default) normal tabs keep the full menu. "Open app window" opens Karasu in a window without tabs or an address bar; you can also use Chrome's ⋮ → Cast, save and share → Install page as app. The extension runs in that window like in any tab, except that the session tracker is hidden while Launcher mode is active (v6.4.9).
- **Friends leaderboard** (v6.6.6): a Friends tab next to Karasu's Global / Weekly / Country tabs on the leaderboard ranks you and your accepted Karasu friends by Elo, from the friend list Karasu's page already has, so it costs no request. Any of Karasu's tabs takes you back.
- **Extension legend** (v6.2.1, renamed from Badge legend in v6.4.0): the "Extension legend" button above Levels preview on the popup's Overview tab opens a page in a new tab explaining every pill, icon and colour tier the extension draws (levels, HLTV / ADR colours, form tiers, match row pills, roles, match room, queue page, leaderboard, profile scores, profiles, session and stream overlay); click an entry marked + for the details (v6.4.1).
- **Steam friends** (v7.5.4, a STEAM tab since v7.5.6, off by default): a STEAM tab between Friends and Find players in Karasu's Friends panel, with your Steam friends who are online on Karasu right now but aren't on your Karasu friend list, with picture, level and Elo, and its own search; click one for their profile. Turn it on with the "Show Steam friends" button in the tab ("Hide this tab" removes it) or in the Tools tab. That makes Chrome ask for access to steamcommunity.com, and it needs you to be signed in to Steam in the same browser.
- **Elo in the Friends panel** (v7.5.6): every friend's level and Elo at the end of their row, from the friend list Karasu's page already holds, so no extra requests.
- **Mute animations** (v6.2.1, Tools tab, off by default): our glows, pulses and shimmers stop and text glows go, but every colour, gradient and tier stays. Unlike Performance mode it keeps transitions, count-ups and the normal redraw speed.
- **Small comforts** (v6.2.1): profile cards (Total matches, Best map) show grey placeholder bars while their stats load instead of popping in; Best map "All maps" stays open or closed after a reload; middle-click a player's chip or badge in the match room to open their Karasu profile in a new tab; pills and icons explain themselves on hover, and Karasu's own titles no longer get our tooltip.
- **Settings tab in the popup**: switches for auto-accept, hide last-5 results, matches played, map estimates, roles, the profile cards, session tracker, tilt warning, XP rank visuals, the Level Bar (queue page), hiding the sidebar's "Join our Discord" / "Install App", saved parties on the queue page. Defaults: everything except saved parties is on, auto-accept included (with a 2 s wait); switch off anything you don't want. Everything else is always on. Three presets next to the tabs set all the feature switches at once: **Minimal** (everything except the session tracker, tilt warning, the Level Bar, XP rank visuals and the Fancy Queue Page), **Standard** (everything except the session tracker and tilt warning) and **Fancy** (every switch on); saved parties stays as you set it; the one matching your switches is lit. Auto-accept is never changed by a preset. Hover anything the extension adds to a page for a short explanation.

## How the estimate works

Karasu does not publish its Elo formula. This model was refitted (v4.2.6) on 9,846 real Competitive results and is within 1 Elo on about 86% of them.

```
chance = 1 / (1 + 10 ^ ((enemyAvg - teamAvg) / 400))      // standard Elo win chance
win    = 44 × (1 − chance) × clamp(0.87 × rating, 0.5, 1.5)
loss   = 44 × chance       × clamp(1.98 − 0.84 × rating, 0.5, 1.5)
```

`rating` is the player's HLTV rating in the match. Karasu keeps its performance multiplier between 0.5 and 1.5, so a huge game (the flame icon at 1.69+) can't earn more than 1.5×. Wins and losses are capped at 40, and every change is at least 3. Hot streak: when a player won their last 2 Competitive games above their team's average (performance 1.0+, about HLTV 1.15) and does it again, Karasu multiplies the win by ×1.15 (×1.2 after 3+) after the cap, which is where +46 and +48 come from. The win tile shows a "Streak" tag then. The API doesn't say how a game compared with the team's average, so the streaks are estimated: from kills and deaths for your own games, from Karasu's flame and streak length for others. Loss streak (v7.6.3): when a player's last 3 or more Competitive games were all losses below their team's average, Karasu cuts their next win, before the cap: ×0.85 after 3, ×0.7 after 4, ×0.55 after 5 and ×0.4 from 6, however well they play in it. The win tile counts it: a pale green number, the lost Elo striped red on the bar and "loss streak" with the cut. The Fancy Queue Page flags get a red striped tail and the session card a line for it.
Your own Elo does not change the result; only the two team averages and how you play do.

The model is in [`model.js`](model.js).

## Install

**From source (Chrome, Edge, Brave, Opera):**

1. Download this repository (**Code → Download ZIP**) and unzip it.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and choose the unzipped folder.
4. A page opens that explains how to get your free Karasu API key (karasu.live → Settings → API Keys). Paste it there and click **Save and test**.
5. Click the extension's icon to see your level and usual HLTV rating; both are read from karasu.live.

## Files

| File | What it does |
|---|---|
| `manifest.json` | Extension setup and permissions |
| `noapi.js` | No API mode: lets no request out except those to Karasu's public API, and none at all without a key or when the mode is on; switches itself on when the API stops answering, and shows the red box |
| `api.js` | The only place that asks Karasu for anything: its public API with your own key, at most 8 requests a minute, answers kept for 24 hours at most |
| `setup.html`, `setup.js` | The API key page: opens after installing and from the popup |
| `model.js` | The Elo estimate formula |
| `content.js` | Reads both teams' Elo on the match page and draws the estimate cards |
| `session.js` | Your recent games for the session tracker |
| `accept.js` | Optional auto-accept |
| `parties.js` | Saved parties row on the queue page (save up to 5, invite with one click) |
| `steam.js` | STEAM tab in Karasu's Friends panel (off until turned on in the Tools tab) |
| `steam.html`, `steam-access.js` | Page the "Show Steam friends" button opens to ask for access to steamcommunity.com |
| `share.js` | Share card: draws the picture of a finished match and copies it |
| `autojoin.js` | Auto-Join card in the match room (joins the server at the time you pick on its slider) |
| `ping.js` | Your ping next to the server city in the match room header |
| `sound.js`, `alert.js` | Match found alert: the sounds (drawn with Web Audio, no audio files) and the script that plays them when a match pops |
| `background.js` | Service worker: opens the API key page after installing, deletes saved answers older than a day, and for the Match found alert picks one tab to ring and brings it to the front. With Steam friends on, also reads your friends list from Steam |
| `overlay.html` | Stream overlay page that the popup saves as karasu-overlay.html for OBS (reads only your public player card from api.karasu.live) |
| `profile-chart.js` | Recolours Karasu's profile Elo chart in the level colours (runs inside the page, only changes colours) |
| `page-bridge.js` | Runs inside the page and reads what Karasu's page already holds: your friend list and party, which players are online, and the server pings it measured. Sends the party invites you click through Karasu's own invite function, and asks the page to measure your ping |
| `popup.html`, `popup.js` | Popup: Overview tab (level, rating), Settings tab (feature switches, auto-accept) and Tools tab (Match found alert, Launcher mode, No API mode, Performance mode, Diagnostics, lookup cache) |
| `legend.html`, `legend.js` | Full-page badge legend opened from the popup (static, loads nothing from the internet) |
| `icons/` | Icons |

## Privacy

The extension sends nothing to its developer and never sells data. It only runs on karasu.live pages. Its only requests are read-only ones to Karasu's public API (api.karasu.live/public/v1) with your own API key, players' public profile pictures (from Karasu or Steam's picture server) and, only if you turn on Steam friends, your own friends list from Steam. When you click a saved party, Karasu's own page sends the invites from your account. Your key stays in this browser and is only sent to Karasu's API. Data about players is kept for 24 hours at most. See [PRIVACY.md](PRIVACY.md).

## Permissions

- `storage`: saves your settings, your Karasu API key, your own Elo and Steam ID, recent games for the session tracker, the match you're playing (for the session card), which panels you left open, the Tools tab's diagnostics counters and the API's answers for up to 24 hours.
- Content scripts on `https://karasu.live/*`: read karasu.live pages and show the estimates there. Two small scripts run in the page itself: `profile-chart.js`, only to recolour the profile Elo chart (it makes no requests and reads no data), and `page-bridge.js`, which reads your friend list, party and server pings from what Karasu's page already holds, and asks that page to send party invites (only when you click a saved party) or to measure your ping. It makes no requests of its own.
- The stream overlay is saved as an ordinary download from the popup, so it needs no downloads permission. The saved file runs in OBS (or a browser), not in the extension.
- The Match found alert needs no permission: its service worker (`background.js`) only switches to the karasu.live tab that found the match and flashes its Chrome window, which any extension may do.
- Optional access to `https://steamcommunity.com/*`: only asked for when you turn on Steam friends, only used to read your own Steam friends list, and given back when you turn it off.
- No other permissions: no tabs, history, cookies, scripting or remote code.
- Host access to `https://api.karasu.live/*`: read-only requests to Karasu's public API with your own key.

## License

[MIT](LICENSE)
