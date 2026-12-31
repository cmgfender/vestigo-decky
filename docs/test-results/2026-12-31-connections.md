# Connection and play history checks

Tested December 31 against Vestigo 1.3.2, with disposable libraries and synthetic sessions.

## Reproductions

| Scenario | Before | After |
| --- | --- | --- |
| June logged 20 minutes, played another 31 offline, then connected Sam at the same address | Sam received 31 minutes. Both plays were visible after disconnect. | Sam stayed at zero. June reached 51 minutes in exactly two sessions after a restart and reconnect. |
| A key or password was entered and another discovery result selected | The old secret went to the new address. | Selecting an address clears the form without sending a request. |
| A player had already entered the play by hand, changed its note, or edited it during cleanup | Late Xbox history caused an automatic deletion in all three cases. | All three records survive. Only an unchanged duplicate acknowledged by the server can be removed. |
| A game changed during upload | The write relied on the game number alone. | The server checks the chosen game and a rejected play stays on the Deck. |
| New library failed while loading | The working connection could be replaced or shown offline. | The working connection stays active. A failed candidate never becomes the current library. |
| A delayed notification referred to the same game as a new player's pending decision | The answer used just the Steam game number. | Only the matching pending play accepts the answer. |

## Results

- 18 unit, 17 background and 16 server integration tests passed. The local server tests used the actual Node 26 application and SQLite through an in-process HTTP adapter. The background tests use the awake clock on systems without the Linux boot clock. The separate suspend tests use independent simulated clocks.
- 10 local React checks passed using the preview controls and simulated responses. They covered server discovery, editing the address, switching sign-in methods, view-only access, blocked disconnect, reconnect, rejected keys, page and cover clearing, read-only timers and late responses.
- An isolated TypeScript check covered all 31 source files with stand-ins for unavailable dependencies. The source bundled with external dependencies. The [public Linux run](https://github.com/cmgfender/vestigo-decky/actions/runs/53044311874) then installed the locked dependencies and passed the full TypeScript check, Rollup build, ZIP integrity check and preview build. All 51 Python tests passed on Linux, including the 16 integration tests against a local 1.3.2 server over HTTP.
- The ZIP stayed on the temporary runner. The preview was compiled. Installing and testing the controls on SteamOS remains a separate device check.

## Repeat from the repository

Use a local 1.3.2 source checkout for `VESTIGO_SERVER`. The integration suite creates disposable databases.

```sh
python3 tests/test_unit.py
python3 tests/test_background.py
VESTIGO_SERVER=/path/to/playtracker python3 tests/test_server.py
npm ci --no-fund --no-audit
npm run package
unzip -tq out/vestigo-decky.zip
node tests/preview/build.mjs
```
