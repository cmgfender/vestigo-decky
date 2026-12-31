"""What this device is called, for the key on the server and the note on a play. The board says its own name in a small file."""
FILE = "/sys/devices/virtual/dmi/id/product_name"
NAMES = {"Jupiter": "Steam Deck", "Galileo": "Steam Deck", "Fremont": "Steam Machine"}


def name(file=FILE):
    try:
        with open(file, encoding="ascii", errors="replace") as f:
            return NAMES.get(f.read().strip(), "SteamOS device")
    except OSError:
        return "SteamOS device"
