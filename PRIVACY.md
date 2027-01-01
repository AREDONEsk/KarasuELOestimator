# Karasu ELO Estimator – Privacy Policy

Last updated: 1 January 2027

Karasu ELO Estimator is an unofficial browser extension for karasu.live. It is not affiliated with, endorsed by, or made by Karasu.

## Summary

The extension does not sell your data or use it for advertising. It sends nothing to its developer, with one exception that is off until you turn it on: Player thumbs, which keeps anonymous votes in the extension's own database (see "Player thumbs" below). Everything else that leaves your browser goes only to karasu.live's own services and, for pictures, to Steam: read-only requests to Karasu's public API, made with the Karasu API key you add yourself, which name players and matches by their public IDs; loading profile pictures; and, when you click a saved party, party invites sent through karasu.live itself. All of it is described below.

Without an API key, the extension asks Karasu's API for nothing.

## What the extension reads

On karasu.live pages, the extension reads what karasu.live already shows you:

- on match pages, the team names, the map being played (or the maps still in the veto), and each player's Elo
- on player profiles, the player's Elo, level and recent form (wins and losses, Elo gained, HLTV rating), and on your own profile your current Elo and HLTV rating
- on the play (queue) page, the names and Elo shown on your party's cards
- in the Matches page's "Match overview" panel, the players listed for that match
- your signed-in player record that karasu.live itself keeps in this browser (the "karasu:me" entry), or the address of your own profile, to learn your own public Steam ID
- when you open the Friends leaderboard, the names, public Steam IDs, avatar addresses and Elo of your accepted Karasu friends from the friend list karasu.live's own page already holds (read by a small script inside the page)
- when karasu.live's Friends panel is open, your friends' names, public Steam IDs, avatar addresses and Elo from the friend list karasu.live's own page already holds, to show each friend's level and Elo in their row
- on the play (queue) page, for saved parties: your accepted Karasu friends and the players in your current party (name, public Steam ID, avatar address, whether they are online), and whether you are searching for a match, from the lists karasu.live's own page already holds

It uses this only to calculate win chances, estimated Elo gain or loss, level estimates and form, and shows the result on the same page or in the extension's popup. On match pages it compares the players' public Steam IDs with your saved Steam ID to tell which player is you, for example when karasu.live does not show your name in the sidebar. That comparison happens only in your browser.

## Network requests

Karasu gives add-ons one way to read its data: its public API (api.karasu.live/public/v1), used with each player's own API key. The extension's only requests to Karasu are read-only requests to that API, plus the profile pictures described below. It does not use the addresses karasu.live's own pages use, and blocks itself from doing so. The only other server it contacts is the Player thumbs database, and only if you turn that on.

**Your API key.** You create the key yourself on karasu.live (Settings, API Keys) and paste it into the page the extension opens after installing. It is kept in this browser only (never synced), is sent only to api.karasu.live, with each request, as Karasu requires, and is deleted when you press "Remove my key" or uninstall the extension. It is also written into the stream overlay file if you save one (see below). The developer never sees it. Through the key, Karasu can tell which requests are yours.

The extension asks for three things:

- **You** (`/me`): your public player card (name, Elo, level, leaderboard place, role, last 5 matches, averages over your last 20, results per map, number of matches, streak and what it does to your next win, how well you played in each of the last 5 matches) and your XP progress, daily streak, and daily and weekly missions. Used for the session tracker, the "Last match" card, your map cards, the Level Bar, your XP level, the missions scroll (opening it asks again, at most once a minute), and the share card. Usually at most every 5 minutes while a karasu.live tab is open, and up to a few times in the first two minutes after a game until Karasu has recorded it.
- **A player** (`/players/their-Steam-ID`): the same public card without XP, for a player whose profile you open or who is in your party on the play page.
- **A match** (`/matches/match-ID`): the match's map, score and teams with each player's public stats, for a match room you open, a match whose "Match overview" panel you open, and your own finished match when you make a share card.

Answers are kept on your computer and shared by all your karasu.live tabs, so opening the same page again usually doesn't ask again. They are kept for 24 hours at most, as Karasu's rules require. All tabs together send at most 8 requests a minute, and if Karasu answers that it is busy, the extension waits.

**When the API doesn't answer.** After several failed requests the extension stops asking. Before that, if there was no answer at all, it checks once whether karasu.live's website answers (its robots.txt file). It then tests the API once a day, or when you press "Test now" in Diagnostics, and goes back to normal when it answers. When you save a key or press "Test now", one request checks the key.

**Profile pictures.** The Friends leaderboard, the saved parties row and its window show the listed players' public profile pictures, and the share card shows your own. Your browser loads them from the same addresses karasu.live's own pages use (api.karasu.live, or Steam's picture server avatars.steamstatic.com), like any picture on a web page. The extension adds no information to these requests, does not send your key with them and does not store the pictures. The share card itself is drawn in your browser and put on your clipboard, or saved if you click "Save picture"; it is not uploaded or stored by the extension.

**Stream overlay file.** The extension itself sends nothing for this. "Save file" on the popup's Overview tab saves an overlay page to your computer with your public Steam ID and your own Karasu API key written into it. When you load that file in OBS (or a browser), the file, not the extension, reads your public player card from Karasu's public API about once a minute, sending the key to api.karasu.live with each request because Karasu requires it. It sends nothing else. Anyone who has the file can read your key, so don't share it; you can delete the key on karasu.live under Settings, API Keys.

The map tiles also show karasu.live's own map pictures, loaded from karasu.live the same way its pages load them. No data is sent with them.

## What the extension stores

The extension saves a small amount of data using Chrome's built-in extension storage:

- settings: which features are switched on in the Settings and Tools tabs, whether Performance mode is on, since when Karasu's API hasn't answered and when the extension tries it next, whether you closed the box about it or about the API key, the Match found alert settings, which popup tab you last opened, whether auto-accept is turned on and its delay, whether Auto-Join is turned on, its time and whether its one-time Steam check was done, whether you chose "Keep current" for the queue page design, whether the match room panel shows Elo or form, and which of the extension's collapsible panels you opened or closed
- your Karasu API key, only if you add one, and whether Karasu accepted it: kept on this computer only (not synced) until you remove it
- your saved parties (up to 5): the name you gave each one and its players' public Steam IDs and names, until you delete them
- your own current Elo, your public Steam ID, your usual HLTV rating and HLTV range, used for the estimates, and when they were last updated
- a copy of your recent games (time, result, Elo before and after, Elo change, kills, deaths and map) for the session tracker, and whether its panel is pinned open
- the match you are playing right now, once you have opened its match room (match ID, map, win chance and your estimated Elo for a win or a loss), so the session card in your other karasu.live tabs can show it; it is replaced by the next match, cleared when the game ends, or when the browser starts a day later
- your last game's result for the "Last match" card (your Elo, form, leaderboard place and XP before and after it, when it was noticed, and whether the card was already shown or hidden), your last seen leaderboard place, and your last seen Karasu XP level (with your public Steam ID and the year), so the Karasu+ moment can tell when a game took you past a level with a free Karasu+ week. Not used after 24 hours, and deleted the next time the browser starts
- whether your account has reached Ultimate before (yes, with your public Steam ID), kept until you uninstall the extension
- the API's answers about players and matches described above, and the form of players you came across in match rooms, and on profiles (name, public Steam ID when known, average HLTV rating, number of games, Elo and when you saw it), so other tabs, reloads, the play page can use them. Deleted after 24 hours, or with "Clear cache"
- the times of the requests of the last minute, to stay under Karasu's limit
- diagnostics counters for the Tools tab, one set per open karasu.live tab: how many requests the extension sent and how many failed or were rate limited, how long they took, how often a kept answer was used, how many times and how long the page was redrawn, the extension version, the kind of page (for example "matches") and the last error message. No player names, Steam IDs, match data or key. Deleted after a day without updates, or with "Reset counters". "Copy report" copies these counters, your feature switches, browser version (the browser's user-agent text) and number of CPU threads and memory to your clipboard, never your Steam ID, Elo or key, and nothing is sent anywhere

The extension also keeps a few small notes in karasu.live's own storage in your browser, so a page reload doesn't undo them: for example that you closed the session card or the tilt warning for now, which matches Auto-Join already joined or was cancelled for in that tab, or how far the play page's animations got during the current queue. Most are deleted by the browser when you close the tab; one, the time of a play-page animation, is kept for a couple of hours. They hold no data about other players and are never sent anywhere.

This data stays in your Chrome profile. If you are signed in to Chrome with sync turned on, Chrome may sync your settings (except the last popup tab), your saved parties, your Elo, Steam ID and HLTV range between your own devices, as it does for any extension setting. Your API key, the saved games, current match, last-game result and the API's answers are not synced. The same goes for the Player thumbs switch and your random voting ID. The developer cannot see any of it.

## What the extension does not do

- It does not send any data to advertisers, analytics services or data brokers, and none to the developer except your votes and the Steam IDs described under "Player thumbs", if you turn that on. The only services it contacts are karasu.live's and, as described on this page, Steam's and the Player thumbs database at Supabase.
- It makes no network requests other than the requests to Karasu's public API, the one robots.txt check, the party invites, the profile pictures and, if you turn it on, Player thumbs, all described on this page. (Auto-Join opens steam:// links, which Chrome passes to the Steam app on your computer; the extension itself sends nothing.)
- It does not read your karasu.live login, passwords, or account details.
- It does not track your browsing; it only runs on karasu.live pages. The badge legend page opens inside the extension itself and loads nothing from the internet.
- It does not use analytics, advertising, or cookies of its own.

## Player thumbs

Off until you turn it on, in the question shown once in the room of a match you just played or with the switch in the popup's Tools tab. Before that, nothing is sent. With it on, you can give the other players of a match you finished in the last 24 hours an anonymous thumbs up or down, and you see the thumbs players got.

The votes are kept in the extension's own database, run by its developer and hosted by Supabase (supabase.com). What is sent there:

- when you open a match room or a player's profile: the public Steam IDs of the players on it, to get their thumbs (in a match you played, that includes yours, not marked as you)
- when you vote: the public Steam ID of the player you vote on, up or down, and the match's ID
- with both, once you have voted: a random ID the extension made for you. It is not your Steam ID, name or Karasu account, none of which are sent with a vote, and neither is your Karasu API key

What is kept: for each vote, the random ID in scrambled (hashed) form, the Steam ID voted on, up or down, the match's ID and the time. Like any server, Supabase sees your IP address when your browser contacts it and may keep it in its own logs for a limited time. To stop one person from voting many times, the database also keeps your IP address in scrambled form next to your votes. It no longer counts after a day, and is deleted with the next vote anyone gives after that.

Other users never see who voted. They see a player's number of thumbs up, and the number of thumbs down only when there are at least 5 votes and most of them are down. The votes are not sold, shared or used for anything else.

Votes are kept until you take them back, or press "Delete my votes" in the Tools tab, which deletes all of them from the database along with your random ID. Do that before uninstalling: afterwards nobody, the developer included, can tell which votes were yours. If you don't want to have thumbs yourself, whether you use the extension or not, ask through the contact below: your thumbs are deleted and nobody can give you new ones. Your Steam ID then stays on a list kept only for that.

## Auto-accept

Auto-accept is on when you install the extension, and you can turn it off in the popup's Settings (it is the first switch there). While it is on, the extension clicks karasu.live's own accept button when a match is found, after the delay you set (2 seconds unless you change it), and shows a short "Auto-accepted" note. It clicks nothing else. It does not record this or send it anywhere.

## Auto-Join

Auto-Join is off until you turn it on with its switch or slider on the card above karasu.live's own "Join Server" button in a match room; it has no switch in the popup. While it is on and you are in the match's line-up but not yet in the game, the extension clicks karasu.live's own "Join Server" link once per match, at the time you picked after the server is ready (reading karasu.live's own "Connect within" timer on the page). That link is a steam:// link: Chrome hands it to the Steam app on your computer, which connects you to the server, the same as clicking the button yourself. The first time you turn Auto-Join on (or when you press "Test Steam link"), it also opens a plain steam:// link that only opens Steam's main window, so Chrome's one-time "Open Steam?" question appears while you are there. Auto-Join sends no network requests of its own, records nothing and sends nothing anywhere; it never joins for spectators or when karasu.live already shows you in the game, and "Cancel" stops it for that match.

## Ping to the match server

In a match room that isn't finished, the extension shows your ping to the match's server city. The number comes from karasu.live's own page, which measures it from your browser to its servers for matchmaking. If the page has no measurement yet, about a minute after you open the room, and when you click the number, the extension asks karasu.live's page to run that same measurement; the page then reports the result to karasu.live, as it does when you use the Queue page. The extension sends no request of its own for this, and does not store the ping or send it anywhere else.

## Saved parties

The play (queue) page has a row of parties you saved yourself. When you click one, the extension asks karasu.live's own page to invite that party's online players, with the same function karasu.live's "Invite friends" window uses, so the invites go out from your karasu.live account just as if you had sent them there. It never invites anyone without that click. The row shows only if you turn it on in the popup's Settings tab (Saved parties, off by default); your parties are kept until you delete them.

## Match found alert

The Match found alert (popup Tools tab, on by default) watches karasu.live pages for karasu.live's own accept button. When it appears, the extension flashes the tab title, plays a sound made in your browser if you turned on "Play a sound" (off by default; no audio files, nothing downloaded) and, if "Bring Karasu to front" is on, switches to that karasu.live tab and flashes its Chrome window in the taskbar. It reads nothing else, records nothing and sends nothing anywhere. It only runs while a karasu.live tab is open.

## Changes to karasu.live pages

The extension only adds its own panels, badges and colours to karasu.live pages and hides or replaces a few of the site's own elements, such as the last-5 results strip, the sidebar's "Join our Discord" and "Install App" buttons and the extra stat columns (each of these has a switch in Settings), or a Karasu icon that the extension shows its own version of. On a player profile's Elo tab, a small script that runs inside the page itself repaints karasu.live's own Elo chart in the level colours; it only changes the colours of what the chart draws, reads nothing else and sends nothing. On the play page, a short full-screen effect plays when your global leaderboard place enters the top 10 or top 3, and a short animation in the Last match card when a game took your XP level past a free Karasu+ week (neither with reduced motion).

Also on the play page, karasu.live's own sponsor banner is shown under the Queue button instead of at the top of the page. The banner itself, its picture and its link are not changed, hidden, blocked or replaced, and the extension adds no ads of its own and earns nothing from the banner.

The Fancy Queue Page (on by default; turn it off with "Revert back to Karasu design" on the play page or the switch in Settings) restyles karasu.live's own party cards as flags, rearranges the controls around the Queue button and shows the players in queue, matches live and queue time next to or inside that button instead of in karasu.live's stat bar. It does not show karasu.live's "Karasu Match Alerts" link. The buttons on the page are still karasu.live's own. "Revert back to Karasu design" brings back karasu.live's own party cards. The normal page keeps the rearranged controls and hides karasu.live's stat bar and "Karasu Match Alerts" link too; only narrow windows show karasu.live's own row and stat bar.

With Launcher mode (off until you turn it on in the Tools tab), most of karasu.live's left menu moves into a "More" menu.

The extension never gets around logins or paywalls.

## Limited Use

The extension's use of the information it receives complies with the [Chrome Web Store User Data Policy](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq), including the Limited Use requirements. It is used only for the features described on this page, is sent only to the services named here to make those features work, is never sold or used for advertising or credit decisions. The developer doesn't receive any of it except the anonymous votes described under "Player thumbs", which are only looked at to keep that feature working, to stop abuse or when a player asks for deletion.

## Removing your data

Uninstalling the extension deletes all the data it saved in your browser. Votes you gave with Player thumbs stay in its database unless you press "Delete my votes" in the popup's Tools tab first.

## Changes to this policy

If this policy changes, the updated version will be published at this same address with a new date. If the extension ever starts handling data in a new way, the change will also be described in the extension's release notes on its Chrome Web Store page before it takes effect.

## Contact

Open an issue on this GitHub repository, or use the contact email on the extension's Chrome Web Store page.
