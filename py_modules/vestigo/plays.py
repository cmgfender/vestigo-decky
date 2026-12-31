"""
Play on its way to Vestigo. A finished sitting is written down here first and leaves only when the server
has it, so a train ride without a network loses nothing. The server is asked what it has before each send:
an answer lost on the way never counts a sitting twice.

A play is "ask" (whose game is this? you are asked once), "queued", "stuck" (the server said no), or "sent".
"""
import urllib.parse
import uuid

from . import device
from .client import Offline, Refused
from .tracker import MINUTE

KEEP_SENT = 30
SLACK = 5 * MINUTE
WATCH = 48 * 60 * MINUTE


class Plays:
    def __init__(self, file, rules, library, note=None):
        self.file = file          # JsonFile: [play]
        self.rules = rules
        self.library = library
        self.note = note or f"Played on a {device.name()}"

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

    def set_rule(self, appid, name, log):
        """A preference governs future sessions only. Never discard a saved play here."""
        rule = self.rules.data.setdefault(str(appid), {})
        if log is None:
            rule.pop("log", None)
        else:
            rule["log"] = log
        if name:
            rule["name"] = name
        self.rules.save()

    def answer(self, appid, log, play_id=None, remember=True):
        """One decision for one sitting, including when a game was split by sleep."""
        with self.file.lock:
            matches = [p for p in self.rows if p["appid"] == int(appid) and p["state"] == "ask"
                       and (play_id is None or play_id == p["id"])]
            if len(matches) != 1:
                raise ValueError("Open Plays to choose the session you want.")
            play = matches[0]
            if remember:
                self.set_rule(appid, play["name"], log)
            if log:
                play["state"] = "queued"
            else:
                self.rows.remove(play)
            self.file.save()

    def resolve_stuck(self, play_id, retry):
        with self.file.lock:
            play = next((p for p in self.rows if p["id"] == play_id and p["state"] == "stuck"), None)
            if not play:
                raise ValueError("This play is no longer waiting for review.")
            if retry:
                play.update(state="queued", error=None)
            else:
                self.rows.remove(play)
            self.file.save()

    def waiting(self):
        return [p for p in self.rows if p["state"] == "queued"]

    def _sessions(self, client, game_id):
        return client.get(f"/sessions?game_id={game_id}&kind=all&limit=500")["items"]

    @staticmethod
    def own(rows, p):
        """This very play, sent before (its answer was lost on the way)."""
        return next((r for r in rows if r["source"] == "manual" and r["started_at"] == p["start"] and r["ended_at"] == p["end"]), None)

    def counted(self, rows, p):
        """The same play as something else told Vestigo of it: a timer, a console account, another program."""
        length = p["end"] - p["start"]
        ours = {q.get("session_id") for q in self.rows if q["state"] == "sent"} - {None}
        for r in rows:
            if r["id"] in ours and r["source"] == "manual":
                continue
            if r["kind"] != "play" or (r["started_at"] == p["start"] and r["ended_at"] == p["end"] and r["source"] == "manual"):
                continue
            if r["platform"] == "steam" and not p["steam"]:
                continue  # (Steam never counts what isn't from Steam: that is its own copy, played at another time)
            if r["started_at"] and r["ended_at"]:
                both = min(r["ended_at"], p["end"]) - max(r["started_at"], p["start"])
                if both > 0 and both * 2 >= min(length, r["ended_at"] - r["started_at"]):
                    return r
            elif r["window_start"] and r["window_end"] and r["window_start"] <= p["start"] + SLACK and r["window_end"] >= p["end"] - SLACK \
                    and abs(r["minutes"] - p["minutes"]) <= max(5, p["minutes"] * 0.2):
                return r  # (only known to be somewhere in this stretch, and as long)
        return None

    def steam_counts(self, client):
        """A linked Steam account, paused or not, has or will get these hours by itself."""
        return any(a["platform"] == "steam" for a in client.get("/accounts"))

    def leave_to_steam(self, client):
        """Steam games logged here before the account was linked: the account has them, so they are not sent."""
        if any(p["steam"] for p in self.waiting()) and self.steam_counts(client):
            with self.file.lock:
                self.rows[:] = [p for p in self.rows if not (p["steam"] and p["state"] == "queued")]
                self.file.save()

    def watched(self, now):
        return [p for p in self.rows if p["state"] == "sent" and p.get("watch") and now - p["end"] < WATCH]

    def take_back(self, client, now):
        """A console account may tell of the same play hours later. Then ours goes, and only ours. Returns how many."""
        gone = 0
        for p in self.watched(now):
            # Only a successful POST gives us the original version. A manual
            # match, even at the exact same time, is never proof of ownership.
            version = p.get("sent_version")
            if version:
                rows = self._sessions(client, p["game_id"])
                mine = self.own(rows, p)
                if mine and mine["id"] == p.get("session_id"):
                    if not self.counted(rows, p):
                        continue
                    try:
                        client.call("DELETE", f"/sessions/{mine['id']}?if_version={urllib.parse.quote(version, safe='')}")
                    except Refused as err:
                        if err.status not in (404, 409):
                            raise
                        # Edited, replaced or already gone. Leave it alone.
                    else:
                        gone += 1
            p["watch"] = False
            self.file.save()
        return gone

    def send(self, client):
        """Sends what waits, oldest first. Returns the plays that arrived. Raises Offline when the server is away."""
        sent = []
        self.leave_to_steam(client)
        for p in sorted(self.waiting(), key=lambda p: p["start"]):
            try:
                game = self.library.resolve(p["appid"], p["name"])
                rows = self._sessions(client, game["id"])
                there = self.own(rows, p) or self.counted(rows, p)
                sent_version = None
                if not there:
                    clock = client.get("/health").get("time") or 0
                    if clock and p["end"] > clock + 4 * MINUTE:
                        # the two clocks disagree: the server would call it the future. It fits later
                        p["error"] = "Waiting: this device's clock is ahead of the server's."
                        continue
                    there = client.call("POST", "/sessions", {
                        "game_id": game["id"], "expected_game": {"title": game["title"], "created_at": game["created_at"]},
                        "minutes": p["minutes"], "started_at": p["start"], "ended_at": p["end"], "note": self.note})
                    sent_version = there.get("version")
            except Refused as err:
                if err.status in (401, 403, 429) or err.status >= 500:
                    raise  # (the key, or the server's day: not this play's fault)
                p["state"], p["error"] = "stuck", str(err)
                continue
            finally:
                self.file.save()
            p.update(state="sent", error=None, game_id=game["id"], title=game["title"], session_id=there.get("id"),
                     sent_version=sent_version, watch=bool(sent_version) and any(e.get("account_id") and e["platform"] != "steam" for e in game.get("entries") or []))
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
