"""
Play on its way to Vestigo. A finished sitting is written down here first and leaves only when the server
has it, so a train ride without a network loses nothing. The server is asked what it has before each send:
an answer lost on the way never counts a sitting twice.

A play is "ask" (whose game is this? you are asked once), "queued", "stuck" (the server said no), or "sent".
"""
import uuid

from .client import Offline, Refused
from .tracker import MINUTE

KEEP_SENT = 30
NOTE = "Played on a Steam Deck"


class Plays:
    def __init__(self, file, rules, library, note=NOTE):
        self.file = file          # JsonFile: [play]
        self.rules = rules
        self.library = library
        self.note = note

    @property
    def rows(self):
        return self.file.data

    def rule(self, appid):
        return (self.rules.data.get(str(appid)) or {}).get("log")

    def add(self, s, ask):
        rule = self.rule(s["appid"])
        if rule is False:
            return None
        play = {"id": uuid.uuid4().hex, **s, "state": "ask" if ask and rule is None else "queued", "error": None}
        with self.file.lock:  # (another thread may be sending and tidying the list)
            self.rows.append(play)
            self.file.save()
        return play

    def answer(self, appid, log):
        """Log this game from now on, or never. Its waiting plays go the same way."""
        self.rules.data.setdefault(str(appid), {})["log"] = bool(log)
        self.rules.save()
        with self.file.lock:
            for p in self.rows:
                if p["appid"] == int(appid) and p["state"] == "ask":
                    p["state"] = "queued"
            if not log:
                self.rows[:] = [p for p in self.rows if p["appid"] != int(appid) or p["state"] == "sent"]
            self.file.save()

    def ask_again(self, appid):
        self.rules.data.get(str(appid), {}).pop("log", None)
        self.rules.save()

    def drop(self, play_id):
        with self.file.lock:
            self.rows[:] = [p for p in self.rows if p["id"] != play_id or p["state"] == "sent"]
            self.file.save()

    def retry(self, play_id):
        for p in self.rows:
            if p["id"] == play_id and p["state"] == "stuck":
                p["state"], p["error"] = "queued", None
        self.file.save()

    def waiting(self):
        return [p for p in self.rows if p["state"] == "queued"]

    def _there(self, client, game_id, p):
        rows = client.get(f"/sessions?game_id={game_id}&source=manual&kind=all&limit=500")["items"]
        return next((r for r in rows if r["started_at"] == p["start"] and r["ended_at"] == p["end"]), None)

    def send(self, client):
        """Sends what waits, oldest first. Returns the plays that arrived. Raises Offline when the server is away."""
        sent = []
        for p in sorted(self.waiting(), key=lambda p: p["start"]):
            try:
                game = self.library.resolve(p["appid"], p["name"])
                there = self._there(client, game["id"], p)
                if not there:
                    clock = client.get("/health").get("time") or 0
                    if clock and p["end"] > clock + 4 * MINUTE:
                        # the two clocks disagree: the server would call it the future. It fits later
                        p["error"] = "Waiting: this device's clock is ahead of the server's."
                        continue
                    there = client.call("POST", "/sessions", {
                        "game_id": game["id"], "minutes": p["minutes"], "started_at": p["start"], "ended_at": p["end"], "note": self.note})
            except Refused as err:
                if err.status in (401, 403, 429) or err.status >= 500:
                    raise  # (the key, or the server's day: not this play's fault)
                p["state"], p["error"] = "stuck", str(err)
                continue
            finally:
                self.file.save()
            p.update(state="sent", error=None, game_id=game["id"], title=game["title"], session_id=there.get("id"))
            sent.append(p)
            self.trim()
        return sent

    def trim(self):
        with self.file.lock:
            done = [p for p in self.rows if p["state"] == "sent"]
            old = {p["id"] for p in done[:-KEEP_SENT]}
            self.rows[:] = [p for p in self.rows if p["id"] not in old]
            self.file.save()


__all__ = ["Plays", "Offline"]
