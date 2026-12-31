import asyncio
import hashlib
import os
import time
import urllib.parse
import uuid
from typing import NamedTuple

import decky

from vestigo import client as net
from vestigo import features, finder, power, process
from vestigo.client import Client, Offline, Refused
from vestigo.elsewhere import Elsewhere
from vestigo.library import Library, Pages
from vestigo.plays import Plays
from vestigo.store import JsonFile
from vestigo.tracker import Tracker

LOOK_SECONDS = 10         # while a game runs; without one nothing looks
KEEP_SECONDS = 60         # how often a running game is written down
STEAM_SECONDS = 90        # after a Steam game closed
LIVE_SECONDS = 6 * 60
SEND_SECONDS = 60         # while something waits, longer each time the server stays away
SLOWEST_SECONDS = 5 * 60
LIBRARY_SECONDS = 30 * 60
SAVING = {"look": 30, "keep": 5 * 60, "send": 5 * 60, "library": 3 * 60 * 60}  # the same four, in Battery saver
STATUSES = ("unset", "backlog", "playing", "paused", "beaten", "completed", "dropped", "wishlist")

SIMPLE_PAGES = {"trophies": "/stats/trophy-case", "records": "/stats/records", "findings": "/stats/findings",
                "lifetime": "/stats/lifetime"}


def answered(fn):
    """The screen always gets { ok, ... }: a server that is away is a state to show, not an error to catch."""
    async def run(self, *args):
        try:
            out = await fn(self, *args)
            return {"ok": True, "data": out}
        except Offline as err:
            self.away(str(err))
            return {"ok": False, "offline": True, "error": "Vestigo can't be reached right now."}
        except Refused as err:
            return {"ok": False, "offline": False, "error": str(err), "code": err.code}
        except ValueError as err:
            return {"ok": False, "offline": False, "error": str(err)}
        except Exception as err:
            decky.logger.exception("%s failed", fn.__name__)
            return {"ok": False, "offline": False, "error": f"Something went wrong ({type(err).__name__})."}
    run.__name__ = fn.__name__
    return run


def profile(server):
    """Opaque, local storage key. A household can have many libraries at one URL."""
    if not server.get("url") or not server.get("token"):
        return ""
    # Only a solo server can issue its own device key after password sign-in.
    # A supplied API key identifies one connection, even on the same host.
    owner = "solo" if server.get("token_id") else "key:" + server["token"]
    return hashlib.sha256((server["url"] + "\0" + owner).encode()).hexdigest()


class Connection(NamedTuple):
    client: Client
    rules: JsonFile
    library: Library
    plays: Plays
    pages: Pages


class Plugin:
    def _files(self, server):
        scope = profile(server)
        # Only the connection active at upgrade owns the pre-upgrade files.
        # An unconnected installation must never donate its history to the next key.
        folder = "" if scope and scope == self.legacy else os.path.join("libraries", scope or "disconnected")
        def private(root, name, default):
            return JsonFile(os.path.join(root, folder, name), default, private=True)
        client = Client(server.get("url"), server.get("token"))
        rules = private(decky.DECKY_PLUGIN_SETTINGS_DIR, "games.json", {})
        library = Library(client, private(decky.DECKY_PLUGIN_RUNTIME_DIR, "library.json", {}), rules)
        plays = Plays(private(decky.DECKY_PLUGIN_RUNTIME_DIR, "plays.json", []), rules, library)
        return Connection(client, rules, library, plays, Pages(client))

    def __init__(self):
        settings, runtime = decky.DECKY_PLUGIN_SETTINGS_DIR, decky.DECKY_PLUGIN_RUNTIME_DIR
        self.settings = JsonFile(os.path.join(settings, "settings.json"), {}, private=True)
        self.now = JsonFile(os.path.join(runtime, "running.json"), {})
        server = self.settings.data.get("server") or {}
        upgrading = "legacy_profile" not in self.settings.data and bool(server)
        self.legacy = self.settings.data.setdefault("legacy_profile", profile(server))
        self.client, self.rules, self.library, self.plays, self.pages = self._files(server)
        if upgrading:
            # Old files had no owner. Never replay old uploads or delete a prior
            # session automatically based on a game ID from an unknown library.
            for row in self.plays.rows:
                if row.get("state") == "queued":
                    row.update(state="stuck", error="Saved before the update. Choose Try again only if this play belongs in this library.")
                row.pop("watch", None)
            if self.plays.rows:
                self.plays.file.save()
            self.settings.save()
        self.connection = uuid.uuid4().hex
        self.switching = asyncio.Lock()
        self.elsewhere = Elsewhere(JsonFile(os.path.join(runtime, "elsewhere.json"), {}))
        self.tracker = Tracker(self.now.data)
        self.features = features.merged(self.settings.data.get("features"))
        self.online = None
        self.refused = False
        self.frozen = {int(k) for k, g in self.now.data.items() if g.get("paused")}
        self.reminded = {}
        self.limit_told = None
        self.today_minutes = None
        self.saving = False
        self.playing = asyncio.Event()
        self.nudge = asyncio.Event()
        self.written = 0
        self.sending = asyncio.Lock()
        self.tasks = set()

    # ---------- life ----------
    async def _main(self):
        self.finish(self.tracker.lost())
        self.frozen &= {int(k) for k in self.tracker.games}
        self.now.save()
        self.keep(self.looking())
        self.keep(self.delivering())
        decky.logger.info("Vestigo is ready")

    async def _unload(self):
        for appid in list(self.frozen):  # never leave a game frozen with nobody to wake it
            process.thaw(appid)
            self.finish(self.tracker.pause(appid, False))
        self.frozen.clear()
        self.finish(self.tracker.tick())
        self.now.save()
        for t in list(self.tasks):
            t.cancel()

    # (no _uninstall: Decky removes a plugin to update it and does not say which of the two it is.
    # Handing the key back there would disconnect the device at every update. "Disconnect" does it.)

    def keep(self, work):
        t = asyncio.get_running_loop().create_task(work)
        self.tasks.add(t)
        t.add_done_callback(self.tasks.discard)

    @staticmethod
    async def away_from_loop(fn, *args):
        return await asyncio.get_running_loop().run_in_executor(None, fn, *args)

    def away(self, why):
        if self.online is not False:
            decky.logger.info("The server can't be reached: %s", why)
            self.keep(decky.emit("online", False))
        self.online = False

    async def ask(self, fn, *args):
        client = self.client
        page = fn == self.pages.get
        try:
            result = await self.away_from_loop(self.pages.look if page else fn, *args)
        except (Offline, Refused) as err:
            if client is not self.client:
                raise Refused(0, "The library changed. Open this page again.", "changed") from None
            if isinstance(err, Refused) and err.status == 401 and not self.refused:
                self.refused = True
                self.keep(decky.emit("online", False))
            raise
        if client is not self.client:
            raise Refused(0, "The library changed. Open this page again.", "changed")
        out, reached = result if page else (result, True)
        if not reached:
            if reached is False:
                self.away("showing what was kept")
            return out
        if self.online is not True or self.refused:
            self.keep(decky.emit("online", True))
            if self.plays.waiting():
                self.nudge.set()  # (back in reach: what waited goes now)
        self.online, self.refused = True, False
        return out

    def check_power(self):
        """Battery saver works while the switch is on and the Deck is on its battery. Looked at only when something else happens anyway."""
        saving = bool(self.features["battery"]) and power.on_battery()
        if saving != self.saving:
            self.saving = saving
            self.keep(decky.emit("power"))
            if not saving:
                self.nudge.set()  # (back on the charger: what was put off happens now)
        return saving

    async def looking(self):
        while True:
            if not self.tracker.games:
                self.playing.clear()
                await self.playing.wait()
            # (a paused game is looked at often even then: it must be able to close)
            await asyncio.sleep(SAVING["look"] if self.saving and not self.frozen else LOOK_SECONDS)
            try:
                self.check_power()
                ended = self.tracker.tick()
                self.finish(ended)
                if ended or time.monotonic() - self.written >= (SAVING["keep"] if self.saving else KEEP_SECONDS):
                    self.write_down()
                for appid in list(self.frozen):
                    if await self.away_from_loop(process.asked_to_close, appid):
                        await self._freeze(appid, False)
                await self.remind()
            except Exception:
                decky.logger.exception("Looking at the running game failed")

    def write_down(self):
        self.now.save(hard=False)
        self.written = time.monotonic()

    async def read_library(self):
        if await self.ask(self.library.refresh):
            await decky.emit("library")

    async def delivering(self):
        wait = SEND_SECONDS
        while True:
            self.nudge.clear()
            away = False
            try:
                self.check_power()
                if self.client.ready:
                    await self.deliver()
                    # (never while you play: the whole list can wait, the game can't)
                    if self.library.age > (SAVING["library"] if self.saving else LIBRARY_SECONDS) and not self.tracker.games:
                        async with self.sending:
                            if self._writes() and self.plays.watched(self.tracker.clock.wall()) and await self.ask(self.plays.take_back, self.client, self.tracker.clock.wall()):
                                self.pages.clear()
                        await self.read_library()
                    if self.features["limit"] and self.tracker.games:
                        self.today_minutes = (await self.ask(self.pages.get, "/glance", 600))["today"]["minutes"]
            except Offline as err:
                away = True
                self.away(str(err))
            except Refused as err:
                away = True
                decky.logger.warning("The server said no: %s", err)
            except Exception:
                decky.logger.exception("Sending failed")
            wait = min(SLOWEST_SECONDS, wait * 2) if away else SAVING["send"] if self.saving else SEND_SECONDS
            try:
                await asyncio.wait_for(self.nudge.wait(), wait)
            except asyncio.TimeoutError:
                pass

    def _writes(self):
        return self.client.ready and (self.settings.data.get("server") or {}).get("writes", True)

    async def deliver(self):
        client = self.client
        if not self._writes() or not self.plays.waiting():
            return []
        async with self.sending:
            if client is not self.client:
                return []
            waiting = self.plays.waiting()
            if not waiting:
                return []
            before = [(p["id"], p.get("error")) for p in waiting]
            sent = []
            try:
                sent = await self.ask(self.plays.send, client)
            finally:
                # An outage can interrupt the batch after a successful upload.
                # Rejections and clock delays must reach the screen too.
                changed = any(p["state"] == "sent" for p in waiting)
                if changed:
                    self.pages.clear()
                if before != [(p["id"], p.get("error")) for p in self.plays.waiting()]:
                    await decky.emit("plays")
                if changed and not sent:
                    await decky.emit("library")
        if sent:
            for gid in {p["game_id"] for p in sent}:
                try:
                    if client is not self.client:
                        return []
                    await self.away_from_loop(self.library.learn, await self.ask(client.get, f"/games/{gid}?sessions=1"))
                except (Offline, Refused):
                    pass
            await decky.emit("library")
        return sent

    def finish(self, sittings):
        """Sittings that ended: which of them Vestigo should hear about."""
        if not self._writes():
            return []
        kept = []
        for s in sittings:
            if s["steam"]:
                on = self.features["log_steam"]
                p = self.plays.add(s, False) if on else None
            else:
                p = self.plays.add(s, self.features["ask_first"]) if self.features["log_other"] else None
            if p:
                kept.append(p)
        if kept:
            self.keep(self._soon(kept))
        return kept

    async def _soon(self, kept):
        await decky.emit("plays")
        if self.client.ready and any(p["state"] == "queued" for p in kept):
            try:
                await self.deliver()
            except Offline as err:
                self.away(str(err))
            except Refused:
                # ask() has already signalled a rejected key. Other rejections
                # (for instance a rate limit) do not mean the Deck is offline.
                pass

    async def remind(self):
        for key, g in list(self.tracker.games.items()):
            if g["paused"]:
                continue
            minutes = self.tracker.played(key) // 60_000
            if self.features["breaks"]:
                due = minutes // self.features["break_minutes"]
                if due > self.reminded.get(key, 0):
                    self.reminded[key] = due
                    await decky.emit("break", minutes)
            if self.features["limit"]:
                day = time.strftime("%Y-%m-%d")
                # (what an earlier sitting of this game added is in the server's count already)
                total = (self.today_minutes or 0) + max(0, self.tracker.played(key) - g["before"]) // 60_000
                if total >= self.features["limit_minutes"] and self.limit_told != day:
                    self.limit_told = day
                    await decky.emit("limit", total)

    # ---------- what the screen tells ----------
    async def game_started(self, appid, name, steam):
        self._start(appid, name, steam)
        self.write_down()

    def _start(self, appid, name, steam):
        new = str(appid) not in self.tracker.games
        self.finish(self.tracker.start(appid, name, steam))
        if new:
            self.reminded.pop(str(appid), None)
            found = self.library.match(appid, name, steam)
            # (your total as it was then: parts of a long evening are logged before it ends)
            self.tracker.games[str(appid)]["had"] = found and found["minutes"]
        self.playing.set()

    async def game_stopped(self, appid):
        self.frozen.discard(int(appid))
        g = self.tracker.games.get(str(appid))
        sittings, played = self.tracker.stop(appid)
        self.reminded.pop(str(appid), None)
        self.now.save()
        kept = self.finish(sittings)
        if not g:
            return None
        if g["steam"] and self.features["sync_after"] and self._writes() and played >= 60_000:
            self.keep(self._sync_steam(self.client))
        found = self.library.match(appid, g["name"], g["steam"])
        had = g.get("had")
        if had is None and found:
            had = max(0, found["minutes"] - (0 if g["steam"] else round(g["before"] / 60_000)))
        # A long sleep can end one sitting and start another. The notification
        # must describe exactly the row its buttons will change.
        question = next((p for p in reversed(kept) if p["state"] == "ask"), None)
        return {"minutes": round(played / 60_000), "name": g["name"], "ask": question is not None,
                "ask_id": question and question["id"], "ask_minutes": question and question["minutes"],
                "logged": any(p["state"] != "ask" for p in kept), "before": had, "game_id": found and found["id"]}

    async def games_running(self, games):
        """Said when Steam's screen (re)loads: what is running now."""
        self.finish(self.tracker.running([g["appid"] for g in games]))
        for g in games:
            self._start(g["appid"], g["name"], g["steam"])
        self.write_down()

    async def _sync_steam(self, client):
        # Steam counts a game's time when it closes, and takes a moment over it
        await asyncio.sleep(STEAM_SECONDS)
        if client is not self.client:
            return
        try:
            for a in await self.ask(self.client.get, "/accounts"):
                if a["platform"] != "steam" or not a["enabled"]:
                    continue
                if (a.get("presence") or {}).get("enabled"):
                    # with live presence the server sees the game end and reads Steam by itself, five minutes later.
                    # Asking sooner could read a total that is still catching up, and cut the session in two
                    await asyncio.sleep(LIVE_SECONDS)
                    if client is not self.client:
                        return
                else:
                    await self.ask(self.client.call, "POST", f"/accounts/{a['id']}/sync?wait=true", {}, 180)
            self.pages.clear()
            if not self.tracker.games:
                await self.read_library()
        except (Offline, Refused) as err:
            decky.logger.info("Steam was not read: %s", err)

    # ---------- state ----------
    async def state(self):
        self.check_power()
        server = self.settings.data.get("server") or {}
        rows = [{**p, "title": p.get("title") or p["name"]} for p in self.plays.rows]
        return {
            "version": decky.DECKY_PLUGIN_VERSION, "connection": self.connection,
            "server": server.get("url") and {"url": server["url"], "version": server.get("version"), "writes": server.get("writes", True)},
            "online": self.online, "refused": self.refused,
            "features": self.features, "saving": self.saving,
            "plays": list(reversed(rows)),
            "always": [int(a) for a, r in self.rules.data.items() if r.get("log") is True],
            "never": [{"appid": int(a), "name": r.get("name") or (r.get("game") or {}).get("title") or a} for a, r in self.rules.data.items() if r.get("log") is False],
            "running": [{"appid": g["appid"], "name": g["name"], "steam": g["steam"], "paused": int(k) in self.frozen, "seconds": self.tracker.played(k) // 1000} for k, g in self.tracker.games.items()],
        }

    @answered
    async def set_feature(self, key, value):
        value = features.clean(key, value)
        if key == "log_steam" and value and self.client.ready:
            if await self.ask(self.plays.steam_counts, self.client):
                raise ValueError("Vestigo already counts your Steam games through your Steam account. Logging them here too would count them twice.")
        self.features[key] = value
        self.settings.data["features"] = {**self.settings.data.get("features", {}), key: value}
        self.settings.save()
        self.check_power()
        return self.features

    @answered
    async def set_all(self, on):
        """Every switch at once. What could count play twice stays as it is."""
        for key in features.SWITCHES:
            if key not in ("light", "battery") and (key != "log_steam" or not on):
                self.features[key] = bool(on)
        self.settings.data["features"] = dict(self.features)
        self.settings.save()
        return self.features

    @answered
    async def reset_features(self):
        self.features = features.defaults()
        self.settings.data["features"] = {}
        self.settings.save()
        self.check_power()
        return self.features

    # ---------- the server ----------
    @answered
    async def find_servers(self):
        return await self.away_from_loop(finder.find)

    def _activate(self, server, files):
        old = self.settings.data.pop("server", None)
        if server:
            self.settings.data["server"] = server
        try:
            self.settings.save()
        except Exception:
            self.settings.data.pop("server", None)
            if old:
                self.settings.data["server"] = old
            raise
        self.client, self.rules, self.library, self.plays, self.pages = files
        self.connection = uuid.uuid4().hex
        self.today_minutes = self.limit_told = None
        self.online, self.refused = (True if server else None), False
        return old

    async def _retire(self, server):
        # Only keys made by this plugin belong to it. Never revoke a supplied key.
        if not server or not server.get("token_id"):
            return
        try:
            await self.away_from_loop(Client(server["url"], server["token"]).call, "DELETE", f"/tokens/{server['token_id']}")
        except (Offline, Refused):
            decky.logger.warning("Could not retire the old device key. Remove it in Vestigo settings.")

    def _can_switch(self):
        if self.tracker.games:
            raise ValueError("Close the running game first so its playtime stays in the right library.")

    @answered
    async def connect(self, url, password, key):
        async with self.switching:
            self._can_switch()
            try:
                made = await self.away_from_loop(net.connect, url, password or None, key or None)
            except Offline as err:
                raise Refused(0, "The server stopped answering. Try again.", "not_found") from err
            try:
                # A delivery that started on the previous library must finish on it.
                async with self.sending:
                    files = self._files(made)
                    try:
                        await self.away_from_loop(files.library.refresh)
                    except Offline as err:
                        raise Refused(0, "Couldn’t load this library. Check the connection and try again.", "not_found") from err
                    self._can_switch()
                    if profile(made) == profile(self.settings.data.get("server") or {}):
                        # A short game or a user decision could finish during refresh.
                        files.library.rules = self.rules
                        files = files._replace(rules=self.rules, plays=Plays(self.plays.file, self.rules, files.library))
                    old = self._activate(made, files)
            except BaseException:
                await self._retire(made)
                raise
            await decky.emit("library")
            self.keep(self._soon(self.plays.waiting()))
            if old and old.get("token") != made["token"]:
                await self._retire(old)
            return {"url": made["url"], "version": made["version"], "writes": made["writes"], "games": len(self.library.by_id)}

    @answered
    async def check_connection(self):
        if not self.client.ready:
            raise ValueError("Connect Vestigo first.")
        await self.ask(self.client.get, "/games?limit=1")

    @answered
    async def disconnect(self):
        async with self.switching:
            async with self.sending:
                self._can_switch()
                old = self._activate({}, self._files({}))
            await decky.emit("library")
            await self._retire(old)

    # ---------- games ----------
    async def statuses(self, tiles):
        """{ app id: [status, minutes] } for the covers on screen: from what is kept here, never the network."""
        out = {}
        for appid, name, steam in tiles:
            g = self.library.match(appid, name, steam)
            if g:
                out[str(appid)] = [g["status"], g["minutes"]]
        return out

    @answered
    async def game(self, appid, name, steam):
        if not self.client.ready:
            return {"matched": False, "connected": False}
        if not self.library.by_id and self.library.age > 60:
            await self.ask(self.library.refresh)
        # (a game opened from Vestigo's own lists comes as minus its number there: it may not be on this Steam at all)
        g = self.library.by_id.get(-int(appid)) if int(appid) < 0 else self.library.match(appid, name, steam)
        if not g:
            return {"matched": False, "connected": True}
        try:
            # (side by side: on a slow network one wait instead of two)
            full, ahead = await asyncio.gather(self.ask(self.pages.get, f"/games/{g['id']}?sessions=5", 45),
                                               self.ask(self.pages.get, f"/games/{g['id']}/forecast", 45))
        except Offline as err:
            # what the kept list says is better than nothing on a train
            self.away(str(err))
            return {"matched": True, "connected": True, "stale": True, "id": g["id"], "title": g["title"], "status": g["status"], "rating": g["rating"], "minutes": g["minutes"]}
        except Refused as err:
            if err.status == 404:
                return {"matched": False, "connected": True}
            raise
        meta = full.get("meta") or {}
        return {"matched": True, "connected": True, "stale": self.online is False, "id": full["id"], "title": full["title"], "status": full["status"], "rating": full["rating"],
                "minutes": full["minutes"], "last_played_at": full["last_played_at"], "platforms": full["platforms"], "favorite": full["favorite"],
                "achievements": full.get("achievements"), "time_to_beat": meta.get("time_to_beat"), "forecast": ahead,
                "cover_url": full.get("cover_url"), "recent_minutes": full.get("recent_minutes") or 0,
                "history": [{"key": m["key"], "minutes": m["minutes"]} for m in full.get("series") or []], "weekday": full.get("weekday"), "summary": full.get("summary"),
                "story": {k: (full.get("story") or {}).get(k) for k in ("standing", "span", "chapters")}, "reviews": full.get("steam_reviews"),
                "series": full.get("franchise"), "genres": (meta.get("genres") or [])[:3], "released": meta.get("release_date"),
                "copies": [{"platform": e.get("platform_label") or e.get("played_on") or e["platform"], "minutes": e["playtime_min"]} for e in full.get("entries", []) if not e.get("excluded")],
                "sessions": [{"minutes": s["minutes"], "at": s["started_at"] or s["window_start"], "platform": s["platform"]} for s in full.get("sessions", [])]}

    async def about(self, appid, proton, players):
        """ProtonDB and Steam's player count, each only when its switch is on."""
        async def none():
            return None
        a, b = await asyncio.gather(
            self.away_from_loop(self.elsewhere.proton, appid) if proton else none(),
            self.away_from_loop(self.elsewhere.players, appid) if players else none())
        return {"proton": a, "players": b}

    @answered
    async def unlocks(self, game_id):
        """The last achievements of a game, and the rarest one: for its own page only, the list can be long."""
        items = (await self.ask(self.pages.get, f"/games/{int(game_id)}/achievements", 120, 20)).get("items") or []
        done = [i for i in items if i.get("unlocked")]
        open_ = sorted((i for i in items if not i.get("unlocked") and i.get("rarity") and not i.get("hidden")), key=lambda i: -i["rarity"])
        row = lambda i: {"name": i["name"], "about": i.get("description"), "icon": i.get("icon_url"), "at": i.get("unlocked_at"), "rarity": i.get("rarity")}
        rare = min((i for i in done if i.get("rarity")), key=lambda i: i["rarity"], default=None)
        return {"last": [row(i) for i in sorted(done, key=lambda i: i.get("unlocked_at") or 0, reverse=True)[:5]], "easiest": [row(i) for i in open_[:5]], "rarest": rare and row(rare)}

    @answered
    async def change_game(self, game_id, change):
        """A status, a rating or a favourite."""
        body = {k: v for k, v in change.items() if k in ("status", "rating", "favorite")}
        if body.get("status", "unset") not in STATUSES:
            raise ValueError("Unknown status")
        out = await self.ask(self.client.call, "PATCH", f"/games/{int(game_id)}", body)
        self.pages.clear()
        await self.away_from_loop(self.library.learn, out)
        await decky.emit("library")
        return {"status": out["status"], "rating": out["rating"], "favorite": out["favorite"]}

    @answered
    async def add_game(self, appid, name):
        made = await self.ask(self.library.resolve, appid, name)
        await self.away_from_loop(self.library.learn, made)
        await decky.emit("library")
        return {"id": made["id"], "title": made["title"]}

    @answered
    async def search(self, text):
        found = await self.ask(self.client.get, "/games?limit=20&close=true&sort=match&q=" + urllib.parse.quote(str(text)[:200]))
        return [{k: g.get(k) for k in ("id", "title", "status", "minutes", "cover_url", "created_at", "platforms")} for g in found["items"]]

    @answered
    async def choose_game(self, appid, game):
        """This tile is that game of the library (None: work it out by itself again)."""
        self.library.choose(appid, game)
        await decky.emit("library")

    # ---------- quick menu and the full page ----------
    @answered
    async def read(self, what, arg=None):
        """The pages the screens draw. Named here one by one: the screen can't ask for any other address."""
        if what == "glance":
            all_ = await self.ask(self.pages.get, "/glance", 60)
            return {k: all_.get(k) for k in ("week", "today", "streak", "milestones", "playing")}
        if what == "timer":
            return await self.ask(self.client.get, "/timer")
        if what == "sessions":
            return await self.ask(self.pages.get, "/sessions?limit=30", 60)
        if what == "stats":
            if arg not in ("week", "month", "year"):
                raise ValueError("Unknown range")
            return await self.ask(self.pages.get, f"/stats?range={arg}&group={'month' if arg == 'year' else 'day'}", 120, 20)
        if what == "heatmap":
            return await self.ask(self.pages.get, "/stats/heatmap", 300, 20)
        if what == "library":
            q = arg or {}
            if not self.library.by_id and self.library.age > 60:
                await self.ask(self.library.refresh)
            return self.library.shelf(q.get("status"), max(0, int(q.get("first") or 0)), max(1, min(96, int(q.get("many") or 24))))
        if what == "tidy":
            all_ = await self.ask(self.pages.get, "/statuses/suggestions", 300, 20)
            return {"items": [{k: i.get(k) for k in ("game_id", "title", "cover_url", "status", "why")} for i in all_["items"][:12]]}
        if what == "series":
            all_ = await self.ask(self.pages.get, "/franchises", 300, 20)
            return {"items": [{**{k: i.get(k) for k in ("id", "name", "minutes", "games", "mainline", "next")}, "covers": (i.get("covers") or [])[:1]} for i in all_["items"][:30]]}
        if what == "milestones":
            all_ = await self.ask(self.pages.get, "/stats/milestones", 300, 20)
            return {"total": all_["total"], "coming": (all_.get("coming") or [])[:6], "reached": [r for r in all_["reached"] if r.get("notable")][:12]}
        if what in SIMPLE_PAGES:
            return await self.ask(self.pages.get, SIMPLE_PAGES[what], 300, 20)
        if what == "year":
            return await self.ask(self.pages.get, f"/stats/year/{int(arg)}", 300, 20)
        if what == "next":
            minutes = int(arg) if arg else None
            return await self.ask(self.pages.get, "/suggest?count=6" + (f"&minutes={max(5, min(1440, minutes))}" if minutes else ""), 120, 20)
        raise ValueError("Unknown page")

    @answered
    async def timer(self, action, body):
        if action not in ("start", "pause", "resume", "stop", "discard"):
            raise ValueError("Unknown action")
        if action == "discard":
            out = await self.ask(self.client.call, "DELETE", "/timer?id=" + urllib.parse.quote(str((body or {}).get("id") or "")))
        else:
            out = await self.ask(self.client.call, "POST", f"/timer/{action}", {k: v for k, v in (body or {}).items() if k in ("id", "game_id", "minutes", "anyway")})
        self.pages.clear()
        return out

    @answered
    async def sync_now(self):
        out = await self.ask(self.client.call, "POST", "/sync", {})
        self.pages.clear()
        return out

    # ---------- plays ----------
    @answered
    async def answer_play(self, appid, log, play_id=None, remember=True):
        if not self._writes() or not isinstance(log, bool) or not isinstance(remember, bool):
            raise ValueError("Check the current library before logging a play.")
        self.plays.answer(appid, log, play_id, remember)
        if log:
            self.keep(self._soon(self.plays.waiting()))
        await decky.emit("plays")

    @answered
    async def logging_rule(self, connection, appid, name, mode):
        if connection != self.connection or not self._writes():
            raise ValueError("Open this game again in the current library.")
        modes = {"default": None, "always": True, "never": False}
        if mode not in modes:
            raise ValueError("Choose how to log this game.")
        self.plays.set_rule(int(appid), name, modes[mode])
        await decky.emit("plays")

    @answered
    async def send_waiting(self, connection):
        if connection != self.connection or not self._writes() or self.refused:
            raise ValueError("Check the connection for this library first.")
        await self.deliver()

    @answered
    async def play_action(self, action, target):
        if not self._writes():
            raise ValueError("Connect with a key that can log plays first.")
        if action in ("drop", "retry"):
            self.plays.resolve_stuck(target, action == "retry")
            if action == "retry":
                self.keep(self._soon(self.plays.waiting()))
        elif action == "ask_again":
            self.plays.set_rule(int(target), None, None)
        else:
            raise ValueError("Unknown action")
        await decky.emit("plays")

    # ---------- pause ----------
    async def _freeze(self, appid, on):
        done = await self.away_from_loop(process.freeze if on else process.thaw, appid)
        if on and not done:
            raise ValueError("This game can't be paused from here.")
        self.finish(self.tracker.pause(appid, on))
        (self.frozen.add if on else self.frozen.discard)(int(appid))
        self.now.save()
        await decky.emit("paused", int(appid), bool(on))

    @answered
    async def pause_game(self, appid, on):
        await self._freeze(int(appid), bool(on))
