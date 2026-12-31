"""Small JSON files that survive a crash or a pulled battery: written beside, then swapped in."""
import json
import os
import threading


class JsonFile:
    def __init__(self, path, default, private=False):
        self.path = path
        self.private = private
        self.lock = threading.RLock()
        self.data = default
        try:
            with open(path, "r", encoding="utf-8") as f:
                saved = json.load(f)
            if isinstance(saved, type(default)):
                self.data = saved
        except FileNotFoundError:
            pass
        except (OSError, ValueError):
            # keep what can't be read, for a look later, and start clean
            try:
                os.replace(path, path + ".broken")
            except OSError:
                pass

    def save(self, hard=True):
        """hard: on the card before going on. Not for what is written again in a minute: waiting for a slow card costs a frame."""
        with self.lock:
            text = json.dumps(self.data, ensure_ascii=False)
            os.makedirs(os.path.dirname(self.path), exist_ok=True)
            tmp = self.path + ".new"
            fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600 if self.private else 0o644)
            with os.fdopen(fd, "w", encoding="utf-8") as f:
                f.write(text)
                f.flush()
                if hard:
                    os.fsync(f.fileno())
            os.replace(tmp, self.path)
