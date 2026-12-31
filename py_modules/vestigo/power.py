"""Whether the Deck runs on its battery now. The kernel says so in a small file: nothing is asked, nothing is started."""
import glob
import os

ROOT = "/sys/class/power_supply"


def _read(folder, name):
    try:
        with open(os.path.join(folder, name), encoding="ascii", errors="replace") as f:
            return f.read().strip()
    except OSError:
        return ""


def on_battery(root=ROOT):
    """False on a charger, and on anything without a battery of its own (a controller's battery is not one)."""
    own = [d for d in sorted(glob.glob(os.path.join(root, "*"))) if _read(d, "type") == "Battery" and _read(d, "scope") != "Device"]
    return any(_read(d, "status") == "Discharging" for d in own)
