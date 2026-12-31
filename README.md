# Vestigo for Decky

Your Vestigo library on your Steam Deck, or on any device with SteamOS and [Decky Loader](https://decky.xyz). It needs your own Vestigo server, version 1.3 or later.

## What it does

Each of these has its own switch, and works the moment you flip it.

- **On Steam's Home:** a row under your recent games. Carry on, your last seven days, what to play next, the milestone you are closest to, and something Vestigo noticed.
- **On every game's page:** your time on every platform, how far you are in the story, your last twelve months, achievements, status and rating, Steam reviews, ProtonDB rating and how many people are playing now. A line below says what is close, such as a round number of hours or the easiest achievement left. It takes its colours from the game's picture. Full size or one slim line. Non-Steam games get the card too.
- **A page for each game:** press the card for everything Vestigo knows: how and when you play it, its story with you, last achievements and the easiest ones left, its series, last plays.
- **On covers:** a small sign for playing, paused, beaten, 100% and dropped, and your hours on every platform.
- **In the game menu:** "Vestigo" opens the details, where you set the status and rating.
- **While you play** the Deck tracks active time for non-Steam games. Time asleep or paused is left out. You decide what goes to Vestigo.
- **After a game:** how long you played and your total, or a cheer when you pass 10, 50, 100 hours and so on. Vestigo then reads your Steam account, so its numbers are up to date.
- **Reminders:** for a break, and for a daily limit. Off until you turn them on.
- **Quick menu:** the running game with a pause button, this week, what to play next, something about how you play, a status to confirm with one press, a timer and your last plays.
- **Full screen:** stats, year in review, trophies and milestones, insights, your games by status, your series, suggestions by the time you have, every switch.

## For a slow device or a slow network

- With no game running, nothing is written to disk and nobody is asked anything until you open something.
- While you play, the running game is written down once a minute, and your library is never read.
- What was read before is drawn at once and brought up to date behind it.
- **Potato mode**, at the top of All switches, leaves out the big pictures, achievement pictures, the colours taken from pictures, and all motion.
- **Battery saver**, below it, does the same and more, only while the device runs on its battery: no ProtonDB or player counts, a look at the running game every 30 seconds instead of 10, a save every 5 minutes instead of every minute, and your library read every 3 hours instead of every half hour. It stops by itself on the charger. If the device dies in the middle of a game, up to the last 5 minutes of a non-Steam play may be missing.

## Install

1. Decky settings, General: turn on Developer mode.
2. Decky settings, Developer, Install Plugin from URL: type `github.com/cmgfender/vestigo-decky/raw/main/vestigo.zip` and press Install.
3. Open Vestigo in the quick menu and connect your server. It looks for one on your network; you can also type the address.

To update, install from the same address again. Your switches and your connection stay.

## Connect a library

For a personal server, enter your password once. The plugin creates a device key and discards the password. In a household, open your own profile in Vestigo, go to **Settings → API keys** and create a key. In Decky, select the address, choose **Use API key** and paste it. Choose full access to log games or read-only to browse.

- **Switch players** by closing your game and choosing **Change connection**. Each player needs a separate key. Logging choices, game matches and queued plays stay with that connection. The plugin follows the selected Vestigo connection even if you switch Steam accounts.
- **Away from home** with a saved connection, pending plays stay on the Deck and retry when Vestigo is reachable. Disconnecting pauses new play logging. Use the same server address and personal key to resume an existing queue. A replacement personal key starts a separate queue. Let pending plays finish before revoking a key.
- **Upgrading with pending plays** from an older plugin, open **Plays**. Older records have no player identifier. Check each one before choosing **Try again**. If the previous installation had no active connection, old records stay on disk and are never sent to the next player.
- **Console sync** can report the same session later. Decky can remove the duplicate it created only while that session is unchanged. If you added a note or edited the play, you keep both records for review.

## After a game

- **Log once** saves just the play shown. **Skip once** leaves it out. Turn on **Remember for this game** to make the same choice for future plays. To change that later, open the game’s Vestigo page and choose **Future plays**.
- Open **Plays** to review earlier sessions individually. The quick menu shows one question at a time. Each answer applies to the duration on the card, even if the Deck slept between sessions.
- **Saved on this Deck** shows the time waiting to sync. The plugin retries automatically. Choose **Send now** to retry after reconnecting. **Needs review** means the play needs a decision. Removing a local copy requires confirmation and leaves your server history alone.

## What leaves the device

- Steam's own picture server gives the pictures and the colours taken from them.
- Your server gets the plays you log and the changes you make.
- protondb.com and Steam are asked about the game whose page you open, only while those two switches are on. They get its Steam number and nothing else.

## Good to know

- With your Steam account in Vestigo, the plugin never logs a Steam game, whatever the switch says and also when you link the account later: Steam's own numbers count. With live presence on it doesn't ask for a sync either, because your server does that by itself after a game.
- A non-Steam game that something else already told Vestigo about at the same time (a timer, a linked console account) is not logged again. If a console account tells of it later, within two days, the plugin takes its own entry back. It never changes or removes anything it did not add.
- Pausing freezes the whole game. Online games will disconnect.
- Removing the plugin keeps its settings and connection, because Decky also removes it to update it. To retire a device key, disconnect while the server is reachable. You can also revoke a key directly in Vestigo settings. Personal keys stay valid until revoked there.

## Work on it

`npm ci`, then `npm run package` makes `out/vestigo-decky.zip`. Copy it to `vestigo.zip`, the file people install, for a release.

- `python3 tests/test_unit.py`: the background part by itself.
- `python3 tests/test_background.py`: what it does while nobody looks, and when the server goes away.
- `VESTIGO_SERVER=/path/to/playtracker python3 tests/test_server.py`: against a real server.
- `VESTIGO_URL=http://… node tests/preview/check.mjs`: every screen and switch in a stand-in Steam. It changes that server, so use a throwaway one.
- `node tests/preview/rough.mjs`: a slow server, one that goes away, Potato mode, Battery saver, a big library.
- `node tests/preview/sweep.mjs`: opens many games in a row and says which ones trip.
- `python3 tests/bench.py` and `node tests/preview/bench.mjs`: what it costs. Add `SLOW=10`, `LIGHT=1` (Potato mode) or `OFF=1` to the second.
