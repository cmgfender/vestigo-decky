"""
How long you really played. The kernel keeps two clocks: one runs on while the Deck sleeps, one stops.
What they disagree on is sleep, so no event has to arrive in time and a night in the case is never play.

A long sleep ends one sitting and starts the next. A restart or a crash ends it at the last look.
"""
import time

SPLIT_MS = 5 * 60_000     # asleep this long: two sittings
SHORTEST_MS = 60_000      # under a minute is a tap by mistake
MINUTE = 60_000


class Clock:
    def wall(self):
        return int(time.time() * 1000)

    def boot(self):
        return int(time.clock_gettime(time.CLOCK_BOOTTIME) * 1000)

    def awake(self):
        return int(time.clock_gettime(time.CLOCK_MONOTONIC) * 1000)

    def boot_id(self):
        try:
            with open("/proc/sys/kernel/random/boot_id", encoding="ascii") as f:
                return f.read().strip()
        except OSError:
            return ""


def sitting(start, end, played):
    """A finished sitting in whole minutes; None under a minute. Minutes rounded up move the start, so they fit."""
    if played < SHORTEST_MS:
        return None
    minutes = max(1, round(played / MINUTE))
    return {"start": min(start, end - minutes * MINUTE), "end": end, "minutes": minutes}


class Tracker:
    """games: { app id: what is known of the game running }, a plain dict, so it can be kept in a file."""

    def __init__(self, games=None, clock=None):
        self.clock = clock or Clock()
        self.games = games if games is not None else {}

    def _now(self):
        return self.clock.wall(), self.clock.boot(), self.clock.awake()

    def start(self, appid, name, steam):
        key = str(appid)
        if key in self.games:
            if name:
                self.games[key]["name"] = name
            return self.look(key)
        wall, boot, awake = self._now()
        self.games[key] = {"appid": int(appid), "name": name, "steam": bool(steam), "paused": False, "boot_id": self.clock.boot_id(),
                           "first": wall, "span": 0, "played": 0, "before": 0, "wall": wall, "boot": boot, "awake": awake}
        return []

    def look(self, key):
        """Counts the time since the last look. Returns the sittings a long sleep ended."""
        g = self.games[key]
        wall, boot, awake = self._now()
        passed, up = max(0, boot - g["boot"]), max(0, awake - g["awake"])
        slept = max(0, passed - up)
        done = []
        if slept >= SPLIT_MS:
            g["span"] += up
            if not g["paused"]:
                g["played"] += up
            # (the sleep came after the time awake, near enough: looks are seconds apart)
            end = wall - slept
            done = self._close(g, end)
            g["span"], g["played"], g["first"] = 0, 0, wall
        else:
            g["span"] += passed
            if not g["paused"]:
                g["played"] += min(up, passed)
        g["wall"], g["boot"], g["awake"] = wall, boot, awake
        return done

    def _close(self, g, end):
        # counted back from the end: a clock set right while you played moves both ends
        s = sitting(end - g["span"], end, g["played"])
        if not s:
            return []
        g["before"] += g["played"]
        return [{"appid": g["appid"], "name": g["name"], "steam": g["steam"], **s}]

    def tick(self):
        return [s for key in list(self.games) for s in self.look(key)]

    def pause(self, appid, paused):
        key = str(appid)
        if key not in self.games:
            return []
        done = self.look(key)
        self.games[key]["paused"] = bool(paused)
        return done

    def stop(self, appid):
        """The game closed: (its sittings, all the time played since it was opened)."""
        key = str(appid)
        if key not in self.games:
            return [], 0
        done = self.look(key)
        g = self.games.pop(key)
        total = g["before"] + g["played"]
        return done + self._close(g, g["wall"]), total

    def lost(self):
        """After a restart of the Deck: what ran then ended at its last look."""
        now, out = self.clock.boot_id(), []
        for key in [k for k, g in self.games.items() if g["boot_id"] != now]:
            g = self.games.pop(key)
            out += self._close(g, g["wall"])
        return out

    def running(self, appids):
        """What Steam says is running now; anything else known ended without a word."""
        alive = {str(a) for a in appids}
        return [s for key in [k for k in self.games if k not in alive] for s in self.stop(key)[0]]

    def played(self, appid):
        g = self.games.get(str(appid))
        if not g:
            return 0
        boot, awake = self.clock.boot(), self.clock.awake()
        extra = 0 if g["paused"] else max(0, min(awake - g["awake"], boot - g["boot"]))
        return g["before"] + g["played"] + extra
