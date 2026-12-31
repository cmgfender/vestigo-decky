"""Which Vestigo game a Steam tile is, and what Vestigo knows of it."""
import functools
import re
import threading
import time
import unicodedata
from collections import OrderedDict

from .client import Offline, Refused

STEAM_COVER = re.compile(r"/apps/(\d+)/")
MOST_PAGES = 40
KEEP = ("id", "title", "status", "minutes", "rating", "favorite", "cover_url", "created_at")


@functools.lru_cache(maxsize=20_000)
def plain(title):
    """A title without its marks, signs and spaces: "NieR:Automata™" and "nier automata" are one."""
    t = re.sub(r"\((?:tm|r|c)\)|[™®©]", "", str(title or ""), flags=re.I).replace("&", " and ")
    t = unicodedata.normalize("NFKD", t).casefold()
    return "".join(c for c in t if c.isalnum())


class Library:
    def __init__(self, client, kept, rules):
        self.client = client
        self.kept = kept        # JsonFile: { "at": ms, "games": [...] }
        self.rules = rules      # JsonFile: { app id: { log?, game?: { id, title, created_at } } }
        self.lock = threading.RLock()
        self.news = {}          # what was learnt while the whole list was being read: newer than the list
        self._index()

    def _index(self):
        by_id, by_app, by_title = {}, {}, {}
        for g in self.kept.data.get("games", []):
            by_id[g["id"]] = g
            m = STEAM_COVER.search(g.get("cover_url") or "")
            if m:
                by_app.setdefault(int(m.group(1)), g)
            # (two games of one name: the one played most)
            t = plain(g["title"])
            if t and (t not in by_title or g["minutes"] > by_title[t]["minutes"]):
                by_title[t] = g
        # (swapped in whole: a cover may be asking from the other thread)
        self.by_id, self.by_app, self.by_title = by_id, by_app, by_title

    @property
    def age(self):
        return time.time() - self.kept.data.get("at", 0)

    def refresh(self):
        """Reads the whole list. True when something in it changed."""
        url, self.news = self.client.url, {}
        games, offset = [], 0
        while True:
            page = self.client.get(f"/games?limit=2000&offset={offset}&sort=title", timeout=30)
            games += [{k: g.get(k) for k in KEEP} for g in page["items"]]
            offset += len(page["items"])
            if not page["items"] or offset >= page["total"]:
                break
        for g in games:
            g["minutes"] = g["minutes"] or 0
        with self.lock:
            if self.client.url != url:
                return False  # (another server was chosen meanwhile)
            if self.news:
                games = [self.news.pop(g["id"], g) for g in games] + list(self.news.values())
            changed = games != self.kept.data.get("games")
            self.kept.data = {"at": time.time(), "games": games}
            self.kept.save(hard=False)
            if changed:
                self._index()
        return changed

    def forget(self):
        with self.lock:
            self.kept.data = {}
            self.kept.save()
            self._index()

    def learn(self, game):
        """One game's news (a status you set, minutes just logged) without reading them all again."""
        g = {k: game.get(k) for k in KEEP}
        g["minutes"] = g["minutes"] or 0
        with self.lock:
            self.news[g["id"]] = g
            rows = self.kept.data.get("games", [])
            if self.by_id.get(g["id"]) == g:
                return
            self.kept.data["games"] = [g if r["id"] == g["id"] else r for r in rows] if g["id"] in self.by_id else rows + [g]
            self.kept.save(hard=False)
            self._index()

    def shelf(self, status=None, first=0, many=24):
        """A page of your games, the most played first, and how many there are of each status."""
        games, counts = self.kept.data.get("games", []), {}
        for g in games:
            counts[g["status"]] = counts.get(g["status"], 0) + 1
        rows = sorted((g for g in games if not status or g["status"] == status), key=lambda g: -g["minutes"])
        return {"counts": counts, "total": len(rows), "items": rows[first:first + many]}

    def match(self, appid, name, steam):
        """The library's game for a tile, or None. What you chose yourself comes first."""
        chosen = (self.rules.data.get(str(appid)) or {}).get("game")
        if chosen:
            g = self.by_id.get(chosen["id"])
            if g and g.get("created_at") == chosen.get("created_at"):
                return g
        if steam and int(appid) in self.by_app:
            return self.by_app[int(appid)]
        return self.by_title.get(plain(name)) if plain(name) else None

    def choose(self, appid, game):
        rule = self.rules.data.setdefault(str(appid), {})
        if game:
            rule["game"] = {k: game.get(k) for k in ("id", "title", "created_at")}
            if game["id"] not in self.by_id:
                self.learn(game)
        else:
            rule.pop("game", None)
        self.rules.save()

    def resolve(self, appid, name):
        """The game to log play on, made when the library has none. Asks the server: what is kept here may be old."""
        g = (self.rules.data.get(str(appid)) or {}).get("game") or self.match(appid, name, False)
        if g:
            try:
                now = self.client.get(f"/games/{g['id']}?sessions=1")
                if now.get("created_at") == g.get("created_at"):
                    return now
            except Refused as err:
                if err.status != 404:
                    raise
            # (merged into another, or deleted: found again by its name)
            name = g["title"]
        made = self.client.call("POST", "/games", {"title": name})
        self.learn(made)
        return made


class Pages:
    """Answers kept for a while, and shown when the server is away."""

    def __init__(self, client):
        self.client = client
        self.kept = OrderedDict()
        self.turn = 0

    def get(self, path, seconds=60, timeout=10):
        return self.look(path, seconds, timeout)[0]

    def look(self, path, seconds=60, timeout=10):
        """(the answer, whether the server gave it now: None when it was not asked, False when it is away)"""
        hit, turn = self.kept.get(path), self.turn
        if hit and time.monotonic() - hit[0] < seconds:
            return hit[1], None
        try:
            out = self.client.get(path, timeout)
        except Offline:
            if hit:
                return hit[1], False
            raise
        # (asked before something changed: true then, not kept as true now)
        if turn == self.turn:
            self.kept[path] = (time.monotonic(), out)
            self.kept.move_to_end(path)
            while len(self.kept) > MOST_PAGES:
                self.kept.popitem(last=False)
        return out, True

    def clear(self):
        """Something changed: everything is asked again. What was kept stays for when the server is away."""
        self.turn += 1
        for path, (_, out) in list(self.kept.items()):
            self.kept[path] = (float("-inf"), out)

    def forget(self):
        self.turn += 1
        self.kept.clear()
