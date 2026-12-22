# Karasu ELO Estimator – Privacy Policy

Last updated: 22 December 2026

Karasu ELO Estimator is an unofficial browser extension for karasu.live. It is not affiliated with, endorsed by, or made by Karasu.

## Summary

The extension does not collect, sell, or share any personal data. It does not send any data to the developer or to any third party. Everything it does happens inside your own browser, apart from read-only requests to karasu.live's own public stats service and, when you click a saved party, party invites sent through karasu.live itself, both described below.

## What the extension reads

On karasu.live pages, the extension reads what karasu.live already shows you:

- on match pages, the team names, the map being played (or the maps still in the veto), each player's Elo, and (on finished matches) the scoreboard with each player's Elo change
- on player profiles, the player's Elo, level and recent form (wins and losses, Elo gained, HLTV rating), and on your own profile your current Elo and HLTV rating
- on the leaderboard, the players listed on the page you are viewing
- on the play (queue) page, the names and Elo shown on your party's cards
- in the Matches page's "Match overview" panel, the players listed for that match
- your signed-in player record that karasu.live itself keeps in this browser (the "karasu:me" entry), or the address of your own profile, to learn your own public Steam ID and, for the country leaderboard picker, your country
- when you open the Friends leaderboard, the public Steam IDs of your accepted Karasu friends from the friend list karasu.live's own page already holds (read by a small script inside the page)
- on the play (queue) page, for saved parties: your accepted Karasu friends and the players in your current party (name, public Steam ID, avatar address, whether they are online), and whether you are searching for a match, from the lists karasu.live's own page already holds

It uses this only to calculate win chances, estimated Elo gain or loss, level estimates and form, and shows the result on the same page or in the extension's popup. On match pages it compares the players' public Steam IDs with your saved Steam ID to tell which player is you, for example when karasu.live does not show your name in the sidebar. That comparison happens only in your browser.

## Network requests

Apart from the party invites described under Saved parties, the extension's only network requests are read-only queries to karasu.live's public stats API (api.karasu.live) and, for leaderboard places, karasu.live's own public leaderboard. This is the same public data karasu.live's own pages load, and it needs no login. The extension never sends your karasu.live login or any account details, and never contacts any server run by the developer. Answers about other players and matches are kept on your computer for a short time (see the lookup cache below), so opening the same page again, or in another tab, usually doesn't ask again. Questions asked at the same moment (for example everything a match page needs) are sent together as one request, at most four requests run at once, and if karasu.live answers that it is busy, the extension waits before asking again. It asks for:

- **Your usual HLTV range.** When you open your own profile, the HLTV ratings of your last 30 games, using your public Steam ID from the page address. At most once every 5 minutes.
- **Your last game's result.** Right after your Elo changes (a game just ended), your latest Elo change and the HLTV ratings of your last 30 games, using your public Steam ID, to show how your Elo and form moved in the "Last match" card. Asked up to 5 times in the first minute, until karasu.live has recorded the game.
- **Your play session** (for the session tracker: net Elo, wins and losses, average HLTV rating, an Elo graph and, in its detailed view, K/D, ADR and the map of each game). Your recent games' Elo changes, HLTV ratings, kills, deaths, ADR, rounds and map names, using your public Steam ID. At most once every 2 minutes, and right after your Elo changes.
- **Match line-ups.** When you open a match page, the match's players with their public country, Steam ID, party (who queued together) and the FACEIT Elo, level and nickname karasu.live shows for linked FACEIT accounts, using the match ID from the page address. Once per match while the page is open. This is used for country flags, to mark premade parties and, if you turn on "FACEIT Elo" in Settings, to show each player's FACEIT Elo and level. The extension never contacts FACEIT itself.
- **Other players' form and HLTV range.** On match pages, player profiles, the leaderboard and the play (queue) page, the public HLTV ratings of the players shown (their last 30 and last 10 games), using their public Steam IDs. This is used for the form chips, form trend arrows, level estimates, the leaderboard form column and your party's form on the play page. Leaderboard and match form results are cached for 30 minutes, so each page usually costs at most one request.
- **Player profiles.** On a player's profile, for the Plays like card's form graph, their Elo after each of their last 30 games with the HLTV ratings behind it, using their public Steam ID. Once per profile while the page is open.
- **Consistency, Behavior and Best map.** On a player's profile (with the "Profile Level Extended" switch on), that player's last 40 games' public match stats (HLTV rating, ADR, kills and deaths per round, rounds played) with Karasu's own win chance for each of those matches, their public Karasu sanctions from the last 30 days (type, reason and dates), and their public wins, losses and HLTV per map over their last 100 maps, using their public Steam ID. Once per profile while the page is open. Only kept in the short-lived lookup cache.
- **Rivals.** On a player's profile, the results and line-ups (names, public Steam IDs and Elo) of their latest 300 finished matches, to find the opponents they lose to most. Once per profile while the page is open. Only kept in the short-lived lookup cache.
- **Nemeses in a match.** On a player's profile, whether any of the nemeses shown is in a match being played or set up right now (the match ID, its status, map and score), using their public Steam IDs. Once a minute while the page is open. Only kept in the short-lived lookup cache (1 minute).
- **Leaderboard place.** With the "Level Bar" switch on, the first two pages (top 100) of karasu.live's own public leaderboard (karasu.live/api/leaderboard), sent without cookies, are read on the play (queue) page to show your place and the players just ahead of you: at most once every 30 seconds, and only when your Elo changed or 5 minutes have passed. Only kept in the short-lived lookup cache.
- **Your leaderboard place.** Your own global and country place on karasu.live's public leaderboard (karasu.live/api/leaderboard with your public Steam ID and your country code, sent without cookies), and your country from the public stats API, to show how your place changed in the "Last match" card on the play page. Asked at most every 2 minutes, and only when your Elo changed or 10 minutes have passed; after a game, up to 5 times in the first minute until the leaderboard has the new Elo.
- **Verified badges.** On match pages, each player's public profile badges (only "Verified" and "Verified by Karasu Staff" are shown), using their public Steam IDs. Once per player while the page is open. Only kept in the short-lived lookup cache.
- **XP levels on hover cards, match pages, the queue page and profiles.** When a player's hover card opens, for each player on a match page or in your party on the queue page, and for the player whose profile you open, their public Karasu XP level (api.karasu.live/identity/progress/players/their-Steam-ID; the level only, no login), to colour the card's frame, their avatar ring, the brush stroke behind their name (or the name itself for Karasu+ players) and the profile's progression block. Kept 3 minutes in the lookup cache. With "XP rank visuals" switched off in Settings, only your own level is asked for, on the queue page. After a game, your own XP level is also checked a few times in the next two minutes, using your public Steam ID, to show the Karasu+ moment on the play page when the game took you past a free Karasu+ week (every 50 levels).
- **Match MVP rating.** On finished match pages where karasu.live marks an MVP, each player's public HLTV rating for that match, using the match ID. Once per match while the page is open. Only kept in the short-lived lookup cache.
- **Total matches.** On match pages, with "Matches played" on, each player's public total number of matches, using their public Steam IDs, but only where karasu.live's own row doesn't already show it. One request for the players shown. Only kept in the short-lived lookup cache.
- **FACEIT Elo on the leaderboard.** Only if you turn on "FACEIT Elo" in Settings: the FACEIT Elo, level and nickname karasu.live stores for the players on the leaderboard page you are viewing, using their public Steam IDs. One request per page, cached for 30 minutes. The extension never contacts FACEIT itself.
- **Map records.** On match pages, the match's map and veto, plus each player's public past wins, losses and HLTV ratings per map, using their public Steam IDs. Once per match while the page is open; while the map is still being vetoed, the map and veto alone are checked again at most every 20 seconds. Only kept in the short-lived lookup cache.
- **Clashes.** When you click the "Clashes" button on another player's profile, the matches you and that player both played (with or against each other): result, map and score, date, both players' HLTV ratings and your Elo change, using your and their public Steam IDs. At most once every 5 minutes per player. Only kept in the short-lived lookup cache.
- **Hover cards.** When you rest the pointer on a player's name for about a third of a second, that player's public latest Elo, name, last 30 HLTV ratings and match stats (rating, ADR, kills and deaths per round), Karasu's win chance for those matches, sanctions in the last 30 days and wins, losses and HLTV per map over their last 100 maps, using their public Steam ID. Where the page shows only a name (friend lists), the public Steam IDs of players with that name and, if several share it, their latest Elo. Once per player while the page is open. Only kept in the short-lived lookup cache.
- **Friends and country leaderboards.** When you open the Friends board, your and your friends' public name, avatar, country, Elo, wins and losses, using their public Steam IDs (one request). When you pick a country, that country's page of karasu.live's public leaderboard. The list of countries players have set, once every few hours. Only kept in the short-lived lookup cache.
- **Compare with me.** When you click "Compare with me" on another player's profile, the same public data as a hover card for you and for that player, using both public Steam IDs. Only kept in the short-lived lookup cache.
- **Broke streak markers.** On a finished match page, every player's result and performance multiplier in that match, then the results of the games before it for players who lost or won below their team's average, using their public Steam IDs (two requests per match). On a player's profile, that player's last 80 Competitive results with performance multipliers (one request per profile). Only kept in the lookup cache.
- **Impact.** On a player's profile (with the "Profile Level Extended" switch on) and on hover cards, that player's last 30 maps' public match stats (kills, deaths, rounds, opening kills and deaths, trade kills and traded deaths), their latest public Elo, their public clutch rounds on those maps, and every player's public kill count on those maps, using their public Steam ID. Once per profile or card while the page is open. Only kept in the short-lived lookup cache.
- **Misbehavior warnings.** On match pages, the public Karasu sanction history (reason, type, dates) of the 10 players, using their public Steam IDs (off with the "Show players' sanctions" switch). One request per match while the page is open. Only kept in the short-lived lookup cache.
- **Stream overlay file.** The extension itself sends nothing for this. "Save file" on the popup's Overview tab saves an overlay page to your computer with your public Steam ID written into it. When you load that file in OBS (or a browser), the file, not the extension, reads your public player card from Karasu's public player API (api.karasu.live/public/v1/players/your-Steam-ID: Elo, level, leaderboard place, last 5 matches and last-20 stats) about once a minute. It sends nothing else and keeps nothing.
- **Cheating flags on the leaderboard.** On the leaderboard, unless "Show players' sanctions" is off, the same public sanction history for the players on the page you are viewing, using their public Steam IDs, to mark players sanctioned for cheating, multiple accounts, account sharing or smurfing. One request per page, cached for 30 minutes and deleted after a day.
- **Elo changes in the Match overview panel.** When you open the quick "Match overview" panel on the Matches page, each player's public Elo change for that match, using the match ID. For each winner who played above their team's average, their 3 public games before it (Steam ID and the match time), to tell whether the win-streak bonus applied. Once per match while the page is open, or at most every 30 seconds while the match has no Elo changes yet. Only kept in the short-lived lookup cache.
- **Your party on the play page.** On the play (queue) page, the public Steam IDs that belong to your party members' names, and if a name is shared, those players' latest Elo to tell them apart. This is used to show your party's form. Steam IDs are only kept in the short-lived lookup cache (an hour).
- **Player roles.** On the play (queue) page and in match rooms, unless roles are switched off ("Display Roles" in Settings), each player's role (Sniper, Entry, Support or Rifler) and rounds played in their last 30 finished Karasu maps, using their public Steam IDs, to show their main and second role the same way their Karasu profile's Combat tab does. One request for your party, one for a match's 10 players. Only kept in the short-lived lookup cache.
- **Win-streak bonus on the Fancy Queue Page.** Only while you use the Fancy Queue Page, the results of each party member's last 5 Competitive matches and Karasu's own performance multiplier for them, using their public Steam IDs, to show who gets the win-streak Elo bonus next. One request for the whole party; the answers are kept in memory only.
- **Teammate synergy.** On the play (queue) page, unless you turn off "Teammate synergy" in Settings, the results of up to 200 recent finished matches where you and each party member were on the same team, using both public Steam IDs. One request for the whole party, used to show your win–loss record with each of them. Only kept in the short-lived lookup cache.

Hover cards also have a link to the player's public Steam profile (steamcommunity.com). It is only a link: nothing is loaded from Steam unless you click it, and then it opens in a new tab like any other link.

The map tiles also show karasu.live's own map pictures, loaded from karasu.live the same way its pages load them. No data is sent with them.

## What the extension stores

The extension saves a small amount of data using Chrome's built-in extension storage:

- settings: which features are switched on in the Settings and Tools tabs, whether Performance mode is on and the Match found alert settings (on or off, sound on or off, which sound, volume, repeat, bring to front) (Tools tab), which popup tab you last opened, whether auto-accept is turned on and the delay before accepting, whether Auto-Join is turned on, its time and whether its one-time Steam check was done, whether you chose "Keep current" for the queue page design, whether the match room panel shows Elo or form, and whether the leaderboard is sorted by form or by FACEIT Elo
- your saved parties (up to 5): the name you gave each one and its players' public Steam IDs and names, until you delete them
- your own current Elo, your public Steam ID, your usual HLTV rating and HLTV range, used for the estimates, and when they were last updated
- a copy of your recent games (time, result, Elo before and after, Elo change, HLTV rating, kills and deaths per round, ADR and map), for the session tracker, and whether its bar is pinned open
- the match you are playing right now, once you have opened its match room (match ID, map, win chance and your estimated Elo for a win or a loss), so the session card in your other karasu.live tabs can show it; it is replaced by the next match and cleared when the game ends
- your last game's result for the "Last match" card (your Elo and form before and after it, when it was noticed, and whether the card was already shown or hidden), and whether your account has reached Ultimate before, and your last seen global and country leaderboard place (with your Elo and country at that time), and your last seen Karasu XP level (with your public Steam ID and the year), so the Karasu+ moment can tell when a game took you past a new 50-level mark
- for up to the 50 most recent finished matches you opened, the scoreboard rows shown there (player names and each player's Elo before that match), so the estimate stays correct when you return to the match overview
- a short-lived lookup cache of the answers to the requests above about other players and matches (not your own session or last-game result), so other karasu.live tabs and reloads can reuse them: kept 30 minutes for players' recent-game stats (3 minutes for live data and the leaderboard), 10 minutes for line-ups and map records, 30 minutes for sanctions and up to 6 hours for things that no longer change (badges, a finished match's Elo changes). When an entry has expired, the page shows it at once while it asks karasu.live again, and swaps in the new answer when it arrives; entries about recent games are marked expired as soon as you finish a game. Entries older than a day are deleted.
- which of the extension's collapsible panels you opened or closed (for example the Consistency graph or Best map's "All maps"), so they stay that way after a reload
- diagnostics counters for the Tools tab, one set per open karasu.live tab: how many requests the extension sent to karasu.live and how many failed or were rate limited, how long they took, how often the lookup cache had the answer, how many times and how long the page was redrawn, the extension version, the kind of page (for example "matches") and the last error message. No player names, Steam IDs or match data. Deleted after a day without updates, or with "Reset counters". "Test now" sends one empty query to karasu.live's public stats API to check that it answers; "Copy report" copies these counters, your feature switches, browser version (the browser's user-agent text) and number of CPU threads and memory to your clipboard, never your Steam ID or Elo, and nothing is sent anywhere
- a short-lived cache of other players' public form on the leaderboard (their Steam ID and average HLTV rating over their last 30 and 10 games), their cheating-type sanctions and, with "FACEIT Elo" on, their FACEIT Elo, level and nickname, deleted after a day

The extension also keeps a few small notes in karasu.live's own storage in your browser, so a page reload doesn't undo them: for example that you closed the session card or the tilt warning for now, which matches Auto-Join already joined or was cancelled for in that tab, or how far the play page's animations got during the current queue. Most are deleted by the browser when you close the tab; one, the time of a play-page animation, is kept for a couple of hours. They hold no data about other players and are never sent anywhere.

This data stays in your Chrome profile. If you are signed in to Chrome with sync turned on, Chrome may sync your settings (except the leaderboard sort and last popup tab), your saved parties, your Elo, Steam ID and HLTV range between your own devices, as it does for any extension setting. The saved scoreboards, games, current match, last-game result, form cache and lookup cache are not synced. The developer cannot see any of it.

## What the extension does not do

- It does not send any data to the developer or to any third party.
- It makes no network requests other than the karasu.live and api.karasu.live requests and the party invites described on this page. (Auto-Join opens steam:// links, which Chrome passes to the Steam app on your computer; the extension itself sends nothing.) The saved stream overlay file, once you open it yourself in OBS or a browser, only reads your own public player card from api.karasu.live, as described above.
- It does not read your karasu.live login, passwords, or account details.
- It does not track your browsing; it only runs on karasu.live. The badge legend page opens inside the extension itself and loads nothing from the internet.
- It does not use analytics, advertising, or cookies.

## Auto-accept

Auto-accept is on when you install the extension, and you can turn it off in the popup's Settings (it is the first switch there). While it is on, the extension clicks karasu.live's own accept button when a match is found, after the delay you set (2 seconds unless you change it), and shows a short "Auto-accepted" note. It clicks nothing else. It does not record this or send it anywhere.

## Auto-Join

Auto-Join is off until you turn it on with its switch or slider on the card above karasu.live's own "Join Server" button in a match room; it has no switch in the popup. While it is on and you are in the match's line-up but not yet in the game, the extension clicks karasu.live's own "Join Server" link once per match, at the time you picked after the server is ready (reading karasu.live's own "Connect within" timer on the page). That link is a steam:// link: Chrome hands it to the Steam app on your computer, which connects you to the server, the same as clicking the button yourself. The first time you turn Auto-Join on (or when you press "Test Steam link"), it also opens a plain steam:// link that only opens Steam's main window, so Chrome's one-time "Open Steam?" question appears while you are there. Auto-Join sends no network requests of its own, records nothing and sends nothing anywhere; it never joins for spectators or when karasu.live already shows you in the game, and "Cancel" stops it for that match.

## Ping to the match server

In a match room that isn't finished, the extension shows your ping to the match's server city. The number comes from karasu.live's own page, which measures it from your browser to its servers for matchmaking. If the page has no measurement yet, about a minute after you open the room, and when you click the number, the extension asks karasu.live's page to run that same measurement; the page then reports the result to karasu.live, as it does when you use the Queue page. The extension sends no request of its own for this, and does not store the ping or send it anywhere else.

## Saved parties

The play (queue) page has a row of parties you saved yourself. When you click one, the extension asks karasu.live's own page to invite that party's online players, with the same function karasu.live's "Invite friends" window uses, so the invites go out from your karasu.live account just as if you had sent them there. It never invites anyone without that click. You can hide the row in the popup's Tools tab (Saved parties, on by default); your parties are kept until you delete them.

## Match found alert

The Match found alert (popup Tools tab, on by default) watches karasu.live pages for karasu.live's own accept button. When it appears, the extension flashes the tab title, plays a sound made in your browser if you turned on "Play a sound" (off by default; no audio files, nothing downloaded) and, if "Bring Karasu to front" is on, switches to that karasu.live tab and flashes its Chrome window in the taskbar. It reads nothing else, records nothing and sends nothing anywhere. It only runs while a karasu.live tab is open.

## Changes to karasu.live pages

The extension only adds its own panels, badges and colours to karasu.live pages and hides or replaces a few of the site's own elements, such as the last-5 results strip, the sidebar's "Join our Discord" and "Install App" buttons and the extra stat columns (each of these has a switch in Settings), or a Karasu icon that the extension shows its own version of. On a player profile's Elo tab, a small script that runs inside the page itself repaints karasu.live's own Elo chart in the level colours; it only changes the colours of what the chart draws, reads nothing else and sends nothing. On the play page, a short full-screen effect plays when your global leaderboard place enters the top 10 or top 3, and a short animation in the Last match card when a game took your XP level past a free Karasu+ week (neither with reduced motion).

Also on the play page, karasu.live's own sponsor banner is shown under the Queue button instead of at the top of the page. The banner itself, its picture and its link are not changed, hidden, blocked or replaced, and the extension adds no ads of its own and earns nothing from the banner.

The Fancy Queue Page (off until you turn it on with "Try out the new queue page" on the play page, the switch in Settings or the "Fancy" preset) restyles karasu.live's own party cards as flags, rearranges the controls around the Queue button and shows the players in queue, matches live and queue time next to or inside that button instead of in karasu.live's stat bar. The buttons on the page are still karasu.live's own. "Revert back to Karasu design" undoes it.

With Launcher mode (off until you turn it on in the Tools tab), most of karasu.live's left menu moves into a "More" menu.

The extension never gets around logins or paywalls.

## Removing your data

Uninstalling the extension deletes all of its saved data.

## Changes to this policy

If this policy changes, the updated version will be published at this same address with a new date. If the extension ever starts handling data in a new way, the change will also be described in the extension's release notes on its Chrome Web Store page before it takes effect.

## Contact

Open an issue on this GitHub repository, or use the contact email on the extension's Chrome Web Store page.
