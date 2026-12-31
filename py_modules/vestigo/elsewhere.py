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

    def proton(self, appid):
        kept = self.file.data.setdefault("proton", {})
        hit = kept.get(str(appid))
        if hit and time.time() - hit[0] < (7 * DAY if hit[1] else DAY):
            return hit[1]
        try:
            status, _, raw = fetch(f"https://www.protondb.com/api/v1/reports/summaries/{int(appid)}.json", timeout=8)
            if status not in (200, 404):
                raise Offline(str(status))
            said = json.loads(raw) if status == 200 else {}
            tier = said.get("tier")
            out = {"tier": tier, "reports": said.get("total")} if tier in TIERS else None
        except (Offline, ValueError, AttributeError):
            return hit[1] if hit else None
        kept[str(appid)] = [time.time(), out]
        self.file.save()
        return out

    def players(self, appid):
        hit = self.counts.get(appid)
        if hit and time.monotonic() - hit[0] < 300:
            return hit[1]
        try:
            _, _, raw = fetch(f"https://api.steampowered.com/ISteamUserStats/GetNumberOfCurrentPlayers/v1/?appid={int(appid)}", timeout=8)
            said = json.loads(raw).get("response", {})
            out = said.get("player_count") if said.get("result") == 1 else None
        except (Offline, ValueError, AttributeError):
            return hit[1] if hit else None
        self.counts[appid] = (time.monotonic(), out)
        return out
