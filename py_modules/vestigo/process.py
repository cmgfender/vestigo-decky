"""Freezing a game and letting it go on. It keeps its memory; the processor is free."""
import os
import signal


def _read(path):
    try:
        with open(path, "rb") as f:
            return f.read()
    except OSError:
        return b""


def launcher(appid, proc="/proc"):
    """The process Steam starts a game under (reaper ... AppId=123), or None."""
    want = f"AppId={int(appid)}".encode()
    hits = []
    for pid in filter(str.isdigit, os.listdir(proc)):
        args = _read(f"{proc}/{pid}/cmdline").split(b"\0")
        if want in args and os.path.basename(args[0]) == b"reaper":
            hits.append(int(pid))
    return min(hits) if hits else None


def family(pid, proc="/proc"):
    """Everything started under it, not itself: Steam goes on watching the game."""
    children = {}
    for p in filter(str.isdigit, os.listdir(proc)):
        stat = _read(f"{proc}/{p}/stat").rpartition(b")")[2].split()
        if len(stat) > 1:
            children.setdefault(int(stat[1]), []).append(int(p))
    out, todo = [], [pid]
    while todo:
        for c in children.get(todo.pop(), []):
            out.append(c)
            todo.append(c)
    return out


def _send(appid, sig):
    top = launcher(appid)
    if top is None:
        return False
    sent = 0
    for pid in family(top):
        try:
            os.kill(pid, sig)
            sent += 1
        except (ProcessLookupError, PermissionError):
            pass
    return sent > 0


def freeze(appid):
    return _send(appid, signal.SIGSTOP)


def thaw(appid):
    return _send(appid, signal.SIGCONT)


def asked_to_close(appid):
    """A frozen game that was told to quit can't hear it: someone has to wake it first."""
    top = launcher(appid)
    if top is None:
        return False
    bit = 1 << (signal.SIGTERM - 1)
    for pid in family(top):
        for line in _read(f"/proc/{pid}/status").splitlines():
            if line.startswith((b"SigPnd:", b"ShdPnd:")) and int(line.split()[1], 16) & bit:
                return True
    return False
