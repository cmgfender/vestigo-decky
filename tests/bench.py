"""What the background part costs with a big library: VESTIGO_URL=http://127.0.0.1:7797 python3 tests/bench.py [seconds idle]"""
import asyncio, importlib.util, json, logging, os, resource, sys, tempfile, time, types
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "py_modules"))
os.environ["no_proxy"] = "*"
IDLE = int(sys.argv[1]) if len(sys.argv) > 1 else 25
home = tempfile.mkdtemp()
d = types.ModuleType("decky"); events = []
d.DECKY_PLUGIN_SETTINGS_DIR, d.DECKY_PLUGIN_RUNTIME_DIR, d.DECKY_PLUGIN_VERSION, d.logger = home + "/s", home + "/r", "0", logging.getLogger("t")
async def emit(*a): events.append(a)
d.emit = emit; sys.modules["decky"] = d
syncs, asked = [0], [0]
real = os.fsync
def counted(fd): syncs[0] += 1; return real(fd)
os.fsync = counted
rss = lambda: int(next(l for l in open("/proc/self/status") if l.startswith("VmRSS")).split()[1]) // 1024
spec = importlib.util.spec_from_file_location("_", os.path.join(ROOT, "main.py")); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
from vestigo import client
fetch = client.fetch
def seen(*a, **k): asked[0] += 1; return fetch(*a, **k)
client.fetch = seen


async def main():
    print(f"loaded: {rss()} MB")
    p = m.Plugin(); await p._main(); print(f"started: {rss()} MB")
    async def one(name, work):
        c, t = time.process_time(), time.perf_counter(); r = await work
        print(f"{name:34} {(time.process_time() - c) * 1000:7.1f} ms of processor {(time.perf_counter() - t) * 1000:7.0f} ms in all {len(json.dumps(r)) / 1024:8.1f} KB to the screen"); return r
    await one("connect", p.connect(os.environ["VESTIGO_URL"], "", ""))
    print(f"connected: {rss()} MB")
    games = p.library.kept.data["games"]; g = max(games, key=lambda g: g["minutes"]); tiles = [[3_000_000_000 + i, x["title"], False] for i, x in enumerate(games[:60])]
    await one("60 covers", p.statuses(tiles)); await one("60 covers again", p.statuses(tiles))
    await one("a game's card", p.game(3_000_000_001, g["title"], False)); await one("its card again", p.game(3_000_000_001, g["title"], False))
    await one("its achievements", p.unlocks(g["id"]))
    for what in ("glance", "findings", "next", "library", "series", "milestones", "trophies", "records", "tidy", "sessions", "stats", "heatmap"): await one("read " + what, p.read(what, "month" if what == "stats" else None))
    await one("read year", p.read("year", time.localtime().tm_year))
    await one("a status set", p.change_game(g["id"], {"status": "playing"}))
    await one("the library read again", p.away_from_loop(p.library.refresh))
    print(f"after all of it: {rss()} MB, most ever {resource.getrusage(resource.RUSAGE_SELF).ru_maxrss // 1024} MB")
    async def quiet(name):
        c, s, a, e = time.process_time(), syncs[0], asked[0], len(events); await asyncio.sleep(IDLE)
        k = 3600 / IDLE; print(f"{name:34} {(time.process_time() - c) * k:6.2f} s of processor, {(syncs[0] - s) * k:5.0f} disk writes, {(asked[0] - a) * k:4.0f} questions, {(len(events) - e) * k:4.0f} notices an hour")
    await quiet("nothing running")
    await p.game_started(3_000_000_001, g["title"], False); await quiet("a game running")
    os._exit(0)
asyncio.run(main())
