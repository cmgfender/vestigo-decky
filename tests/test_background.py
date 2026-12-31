"""The background part with no server and no Decky: what it does by itself, and how little."""
import asyncio, os, sys, tempfile, time, types, unittest
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path[:0] = [ROOT, os.path.join(ROOT, "py_modules")]
import logging
HERE = tempfile.mkdtemp()
said = []
async def emit(name, *args): said.append((name, *args))
decky = types.SimpleNamespace(DECKY_PLUGIN_SETTINGS_DIR=os.path.join(HERE, "s"), DECKY_PLUGIN_RUNTIME_DIR=os.path.join(HERE, "r"),
                              DECKY_PLUGIN_VERSION="test", logger=logging.getLogger("test"), emit=emit)
logging.getLogger("test").addHandler(logging.NullHandler()); logging.getLogger("test").propagate = False
sys.modules["decky"] = decky
import main
from vestigo.client import Offline
from vestigo.library import Pages


def game(id, minutes=0, status="unset", title=None):
    return {"id": id, "title": title or f"Game {id}", "status": status, "minutes": minutes, "rating": None, "favorite": False, "cover_url": None, "created_at": id}


class Server:
    """Stands where the client stands."""
    url, token, ready = "http://x", "t", True
    def __init__(self, games=()): self.games, self.asked, self.down, self.during = list(games), [], False, None
    def get(self, path, timeout=10):
        self.asked.append(path)
        if self.down: raise Offline("away")
        if path.startswith("/games?"):
            out = {"items": [dict(g) for g in self.games], "total": len(self.games)}
            if self.during: self.during()
            return out
        return {"n": len(self.asked)}


def plugin(server):
    decky.DECKY_PLUGIN_SETTINGS_DIR, decky.DECKY_PLUGIN_RUNTIME_DIR = tempfile.mkdtemp(), tempfile.mkdtemp()
    p = main.Plugin()
    if not hasattr(time, "CLOCK_BOOTTIME"):
        # These tests never suspend. test_unit simulates sleep with two distinct clocks.
        p.tracker.clock.boot = p.tracker.clock.awake
    p.client = p.library.client = p.pages.client = server
    said.clear()
    return p


class Alone(unittest.IsolatedAsyncioTestCase):
    async def test_nothing_running_nothing_written_nothing_asked(self):
        s = Server([game(1)]); p = plugin(s)
        p.library.refresh(); s.asked.clear()
        writes = []; p.now.save = lambda hard=True: writes.append(1)
        old = main.LOOK_SECONDS, main.SEND_SECONDS; main.LOOK_SECONDS = main.SEND_SECONDS = .01
        try:
            p.keep(p.looking()); p.keep(p.delivering()); await asyncio.sleep(.3)
            self.assertEqual((writes, s.asked), ([], []))
            await p.game_started(5, "A", False); writes.clear(); await asyncio.sleep(.2)
            self.assertEqual(writes, [])  # (once a minute, not at each look)
            self.assertTrue(p.playing.is_set())
        finally:
            main.LOOK_SECONDS, main.SEND_SECONDS = old
            for t in list(p.tasks): t.cancel()

    async def test_the_library_is_not_read_while_you_play(self):
        s = Server([game(1)]); p = plugin(s)
        p.tracker.start(5, "A", False)
        p.keep(p.delivering()); await asyncio.sleep(.05)
        self.assertEqual(s.asked, [])
        for t in list(p.tasks): t.cancel()

    async def test_the_server_stays_away_then_comes_back(self):
        s = Server([game(1)]); s.down = True; p = plugin(s); waits = []
        real = asyncio.wait_for
        async def wait_for(work, seconds):
            waits.append(seconds); work.close()
            if len(waits) >= 5: raise asyncio.CancelledError
            raise asyncio.TimeoutError
        asyncio.wait_for = wait_for
        try:
            with self.assertRaises(asyncio.CancelledError): await p.delivering()
        finally: asyncio.wait_for = real
        self.assertEqual(waits, [120, 240, 300, 300, 300])
        p.plays.rows.append({"id": "a", "state": "queued", "appid": 5, "start": 0}); p.nudge.clear()
        s.down = False; await p.ask(s.get, "/x")
        self.assertTrue(p.nudge.is_set())  # (what waited goes at once)

    async def test_a_kept_answer_is_not_the_server(self):
        s = Server(); p = plugin(s)
        a = await p.ask(p.pages.get, "/a", 60); self.assertTrue(p.online)
        s.down = True; p.pages.clear()
        self.assertEqual(await p.ask(p.pages.get, "/a", 60), a); self.assertIs(p.online, False)
        self.assertFalse(p.nudge.is_set())

    async def test_late_reads_do_not_restore_data_or_errors_after_disconnect(self):
        for failure in (None, Offline("gone"), main.Refused(401, "old key")):
            p = plugin(Server())
            started, finish = asyncio.Event(), asyncio.Event()
            async def delayed(fn, *args):
                started.set()
                await finish.wait()
                if failure:
                    raise failure
                return {"title": "Previous library"}
            p.away_from_loop = delayed
            request = asyncio.create_task(p.read("timer"))
            await started.wait()
            self.assertTrue((await p.disconnect())["ok"])
            finish.set()
            self.assertEqual((await request)["code"], "changed")
            self.assertIsNone(p.online)
            self.assertFalse(p.refused)

    async def test_replacement_server_drops_during_first_library_read(self):
        p = plugin(Server())
        p.online = True
        current = p.client
        async def dropped(fn, *args):
            if fn == main.net.connect:
                return dict(url="http://other", token="sample", version="1.3.2", writes=True)
            raise Offline("no answer")
        p.away_from_loop = dropped
        result = await p.connect("http://other", "", "sample")
        self.assertFalse(result["ok"])
        self.assertIs(p.client, current)
        self.assertTrue(p.online)
        self.assertFalse(p.refused)

    async def test_connection_check_reports_recovery_without_sync_or_writes(self):
        s = Server()
        p = plugin(s)
        s.down = True
        self.assertTrue((await p.check_connection())["offline"])
        self.assertFalse(p.online)
        s.down = False
        self.assertTrue((await p.check_connection())["ok"])
        self.assertTrue(p.online)
        self.assertEqual(s.asked, ["/games?limit=1"] * 2)

    async def test_only_news_is_told(self):
        s = Server([game(1)]); p = plugin(s)
        await p.read_library(); await p.read_library()
        await asyncio.sleep(0)
        self.assertCountEqual(said, [("library",), ("online", True)])

    async def test_total_after_a_night_in_two_sittings(self):
        s = Server([game(1, 600, title="Celeste")]); p = plugin(s); p.library.refresh(); p.settings.data["features"] = {}
        await p.game_started(5, "Celeste", False)
        g = p.tracker.games["5"]; g["before"] = 30 * 60_000; g["played"] = 10 * 60_000
        p.library.learn(game(1, 630, title="Celeste"))  # (the first sitting is on the server already)
        e = await p.game_stopped(5)
        self.assertEqual((e["before"], e["minutes"]), (600, 40))
        for t in list(p.tasks): t.cancel()


class Kept(unittest.TestCase):
    def test_news_while_the_list_is_read(self):
        s = Server([game(1), game(2)]); p = plugin(s); p.library.refresh()
        s.during = lambda: p.library.learn(game(2, 50, "playing"))
        p.library.refresh()
        self.assertEqual((p.library.by_id[2]["status"], p.library.by_id[2]["minutes"]), ("playing", 50))

    def test_another_server_chosen_while_the_list_is_read(self):
        s = Server([game(1)]); p = plugin(s)
        def other(): s.url = "http://y"
        s.during = other
        self.assertFalse(p.library.refresh()); self.assertEqual(p.library.by_id, {})

    def test_shelf(self):
        s = Server([game(i, i, "beaten" if i % 2 else "playing") for i in range(1, 60)]); p = plugin(s); p.library.refresh()
        a, b = p.library.shelf("beaten", 0, 24), p.library.shelf("beaten", 24, 24)
        self.assertEqual((a["total"], len(a["items"]), len(b["items"]), a["items"][0]["id"], a["counts"]), (30, 24, 6, 59, {"beaten": 30, "playing": 29}))

    def test_pages(self):
        s = Server(); pages = Pages(s)
        self.assertEqual(pages.get("/a"), pages.get("/a")); self.assertEqual(len(s.asked), 1)
        pages.clear(); new = pages.get("/a"); self.assertEqual(len(s.asked), 2)
        pages.clear(); s.down = True; self.assertEqual(pages.get("/a"), new)
        pages.forget()
        with self.assertRaises(Offline): pages.get("/a")
        s.down = False
        for i in range(100): pages.get(f"/{i}")
        self.assertLessEqual(len(pages.kept), 40)

    def test_not_kept_when_something_changed_on_the_way(self):
        s = Server(); pages = Pages(s); get = s.get
        def slow(path, timeout=10): pages.clear(); return get(path)
        s.get = slow; pages.get("/a"); self.assertEqual(len(pages.kept), 0)

    def test_a_new_play_while_the_list_is_tidied(self):
        p = plugin(Server()); lock = p.plays.file.lock
        self.assertTrue(lock.acquire()); lock.release()
        for i in range(40): p.plays.rows.append({"id": str(i), "state": "sent", "appid": 1, "start": i})
        p.plays.add({"appid": 2, "name": "B", "steam": False, "start": 1, "end": 2, "minutes": 1}, False)
        p.plays.trim(); self.assertEqual((len(p.plays.rows), len(p.plays.waiting())), (31, 1))


    def test_power(self):
        root = tempfile.mkdtemp()
        def supply(name, **files):
            os.makedirs(os.path.join(root, name), exist_ok=True)
            for k, v in files.items():
                with open(os.path.join(root, name, k), "w") as f: f.write(v + "\n")
        on = main.power.on_battery
        self.assertFalse(on(root)); supply("ACAD", type="Mains", online="0"); self.assertFalse(on(root))
        supply("pad", type="Battery", scope="Device", status="Discharging"); self.assertFalse(on(root))
        supply("BAT1", type="Battery", status="Discharging"); self.assertTrue(on(root))
        for s in ("Charging", "Full", "Not charging", "Unknown"): supply("BAT1", status=s); self.assertFalse(on(root))

    def test_battery_saver(self):
        async def go():
            real, old = main.power.on_battery, dict(main.SAVING); p = plugin(Server()); out = [True]; main.power.on_battery = lambda: out[0]
            try:
                self.assertFalse((await p.state())["saving"])            # (the switch is off)
                await p.set_feature("battery", True); self.assertTrue((await p.state())["saving"])
                await p.set_all(False); self.assertTrue(p.features["battery"]); await p.set_all(True); self.assertFalse(p.features["light"])
                await asyncio.sleep(0); self.assertEqual(said.count(("power",)), 1)
                p.nudge.clear(); out[0] = False; self.assertFalse((await p.state())["saving"]); self.assertTrue(p.nudge.is_set())
                # far fewer looks and saves, and the same time counted
                out[0] = True; p.check_power(); looks, saves = [], []; main.LOOK_SECONDS, main.SAVING["look"] = 0.01, 0.05
                tick = p.tracker.tick; p.tracker.tick = lambda: looks.append(1) or tick(); p.write_down = lambda: saves.append(1)
                p._start(5, "X", False); p.written = time.monotonic(); t = asyncio.ensure_future(p.looking()); await asyncio.sleep(0.32); few = len(looks); self.assertEqual(saves, [])
                p.frozen.add(5); main.process.asked_to_close = lambda a: False; looks.clear(); await asyncio.sleep(0.3); self.assertGreater(len(looks), few * 2)
                t.cancel()
            finally: main.power.on_battery = real; main.SAVING.update(old); main.LOOK_SECONDS = 10
        asyncio.run(go())


if __name__ == "__main__":
    unittest.main()
