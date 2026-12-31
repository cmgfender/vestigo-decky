"""Two public answers about a Steam game: its ProtonDB rating, and how many play it now. Only its number is sent."""
import json
import time

from .client import Offline, fetch

DAY = 86_400
TIERS = ("platinum", "gold", "silver", "bronze", "borked", "native")


class Elsewhere:
    def __init__(self, file):
        self.file = file      # JsonFile: { "proton": { app id: [when, answer] } }
        self.counts = {}
        self.failed = {}      # { address: when }: a site that is down is not asked again at once

    def _ask(self, url):
        if time.monotonic() - self.failed.get(url, float("-inf")) < 600:
            raise Offline("just now")
        try:
            status, _, raw = fetch(url, timeout=8)
            if status not in (200, 404):
                raise Offline(str(status))
            return json.loads(raw) if status == 200 else {}
        except (Offline, ValueError):
            if len(self.failed) > 200:
                self.failed.clear()
            self.failed[url] = time.monotonic()
            raise

    def proton(self, appid):
        kept = self.file.data.setdefault("proton", {})
        hit = kept.get(str(appid))
        if hit and time.time() - hit[0] < (7 * DAY if hit[1] else DAY):
            return hit[1]
        try:
            said = self._ask(f"https://www.protondb.com/api/v1/reports/summaries/{int(appid)}.json")
            tier = said.get("tier")
            out = {"tier": tier, "reports": said.get("total")} if tier in TIERS else None
        except (Offline, ValueError, AttributeError):
            return hit[1] if hit else None
        kept[str(appid)] = [time.time(), out]
        while len(kept) > 1000:
            kept.pop(next(iter(kept)))
        self.file.save(hard=False)
        return out

    def players(self, appid):
        hit = self.counts.get(appid)
        if hit and time.monotonic() - hit[0] < 300:
            return hit[1]
        try:
            said = self._ask(f"https://api.steampowered.com/ISteamUserStats/GetNumberOfCurrentPlayers/v1/?appid={int(appid)}").get("response", {})
            out = said.get("player_count") if said.get("result") == 1 else None
        except (Offline, ValueError, AttributeError):
            return hit[1] if hit else None
        self.counts[appid] = (time.monotonic(), out)
        return out
