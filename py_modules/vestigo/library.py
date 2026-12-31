"""Which Vestigo game a Steam tile is, and what Vestigo knows of it."""
import re
import time
import unicodedata

from .client import Offline, Refused

STEAM_COVER = re.compile(r"/apps/(\d+)/")
KEEP = ("id", "title", "status", "minutes", "rating", "favorite", "cover_url", "created_at")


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
        self._index()

    def _index(self):
        self.by_id, self.by_app, self.by_title = {}, {}, {}
        for g in self.kept.data.get("games", []):
            self.by_id[g["id"]] = g
            m = STEAM_COVER.search(g.get("cover_url") or "")
            if m:
                self.by_app.setdefault(int(m.group(1)), g)
            # (two games of one name: the one played most)
            t = plain(g["title"])
            if t and (t not in self.by_title or g["minutes"] > self.by_title[t]["minutes"]):
                self.by_title[t] = g

    @property
    def age(self):
        return time.time() - self.kept.data.get("at", 0)

    def refresh(self):
        games, offset = [], 0
        while True:
            page = self.client.get(f"/games?limit=2000&offset={offset}&sort=title", timeout=30)
            games += [{k: g.get(k) for k in KEEP} for g in page["items"]]
            offset += len(page["items"])
            if not page["items"] or offset >= page["total"]:
                break
        for g in games:
            g["minutes"] = g["minutes"] or 0
        self.kept.data = {"at": time.time(), "games": games}
        self.kept.save()
        self._index()

    def forget(self):
        self.kept.data = {}
        self.kept.save()
        self._index()

    def learn(self, game):
        """One game's news (a status you set, minutes just logged) without reading them all again."""
        g = {k: game.get(k) for k in KEEP}
        g["minutes"] = g["minutes"] or 0
        rows = self.kept.data.setdefault("games", [])
        rows[:] = [r for r in rows if r["id"] != g["id"]] + [g]
        self.kept.save()
        self._index()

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
        self.kept = {}

    def get(self, path, seconds=60, timeout=10):
        hit = self.kept.get(path)
        if hit and time.monotonic() - hit[0] < seconds:
            return hit[1]
        try:
            out = self.client.get(path, timeout)
        except Offline:
            if hit:
                return hit[1]
            raise
        if len(self.kept) > 150:
            self.kept.clear()
        self.kept[path] = (time.monotonic(), out)
        return out

    def clear(self):
        self.kept.clear()
