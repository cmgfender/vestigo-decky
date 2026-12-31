"""Every switch, and what it is set to until you change it."""

SWITCHES = {
    "light": False,          # Potato mode: no big pictures, no colours from them, no motion
    "battery": False,        # Battery saver: Potato mode and less work behind it, only while on the battery
    # game pages
    "page": True,            # the Vestigo card on a game's page
    "page_time": True,       # your time in it, on every platform
    "page_left": True,       # how long it takes, and what is left
    "page_achievements": True,
    "page_status": True,     # status and rating, and changing them
    "page_history": True,    # the last year, month by month
    "page_reviews": True,    # what Steam's players say of it, as Vestigo has it
    "page_proton": True,     # ProtonDB rating
    "page_players": True,    # how many people play it now
    "page_tip": True,        # one line of what is close: a round number of hours, an easy achievement
    "page_tint": True,       # the card takes its colour from the game's picture
    # Steam's Home screen
    "home": True,            # a Vestigo row under your recent games
    # library
    "badges": True,          # your status on every cover
    "badge_backlog": False,  # ... Backlog too
    "badge_hours": True,     # your hours on each cover, all platforms
    "menu": True,            # "Vestigo" in a game's menu
    # while you play
    "log_other": True,       # log games that are not from Steam
    "ask_first": True,       # ask once per game before logging it
    "log_steam": False,      # log Steam games too (only without a Steam account in Vestigo)
    "sync_after": True,      # have Vestigo read Steam right after a Steam game
    "summary": True,         # a note when you stop: how long, and your total
    "celebrate": True,       # a note when you pass 10, 50, 100 ... hours in a game
    "breaks": False,
    "limit": False,
    # quick menu
    "quick_now": True,
    "quick_today": True,
    "quick_next": True,
    "quick_timer": True,
    "quick_recent": True,
    "quick_pause": True,
    "quick_fact": True,      # something Vestigo noticed about how you play
    "quick_tidy": True,      # "Mark Halo Infinite as completed?"
}

NUMBERS = {
    "break_minutes": (60, 15, 240),
    "limit_minutes": (120, 15, 720),
}

CHOICES = {
    "page_size": ("full", ("full", "slim")),
    "badge_corner": ("top-right", ("top-left", "top-right", "bottom-left", "bottom-right")),
}


def defaults():
    return {**SWITCHES, **{k: v[0] for k, v in NUMBERS.items()}, **{k: v[0] for k, v in CHOICES.items()}}


def clean(key, value):
    """The value as it may be kept, or an error: nothing the screen sends is stored unread."""
    if key in SWITCHES:
        if not isinstance(value, bool):
            raise ValueError("on or off")
        return value
    if key in NUMBERS:
        _, low, high = NUMBERS[key]
        return max(low, min(high, int(value)))
    if key in CHOICES:
        if value not in CHOICES[key][1]:
            raise ValueError("unknown choice")
        return value
    raise ValueError("unknown switch")


def merged(saved):
    out = defaults()
    for k, v in (saved or {}).items():
        try:
            out[k] = clean(k, v)
        except (ValueError, TypeError):
            pass
    return out
