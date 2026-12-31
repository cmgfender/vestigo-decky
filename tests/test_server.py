"""The plugin's own code against a real Vestigo server: VESTIGO_SERVER=/path/to/playtracker python3 tests/test_server.py"""
import asyncio, importlib.util, json, logging, os, shutil, socket, subprocess, sys, tempfile, time, types, unittest, urllib.request
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "py_modules"))
from vestigo import client
SERVER = os.environ["VESTIGO_SERVER"]
MIN = 60_000
os.environ["no_proxy"] = "*"


def free():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0)); return s.getsockname()[1]


class Server:
    def __init__(self, password="", port=None, db=None):
        self.dir = tempfile.mkdtemp(); self.port = port or free(); self.db = db or os.path.join(self.dir, "v.db"); self.password = password
        self.url = f"http://127.0.0.1:{self.port}"; self.up()
    def up(self):
        env = {**os.environ, "PORT": str(self.port), "VESTIGO_DB": self.db, "VESTIGO_MDNS": "false", "VESTIGO_PASSWORD": self.password, "VESTIGO_PORT_FALLBACK": "false"}
        self.p = subprocess.Popen(["node", "--expose-gc", "--disable-warning=ExperimentalWarning", "src/server.js"], cwd=SERVER, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        for _ in range(100):
            try: urllib.request.urlopen(self.url + "/api/v1/health", timeout=1); return
            except OSError: time.sleep(.1)
        raise RuntimeError("no server")
    def down(self): self.p.terminate(); self.p.wait()
    def end(self): self.down(); shutil.rmtree(self.dir)


class Clock:
    def __init__(self): self.w = int(time.time() * 1000) - 10 * 3600_000; self.b = self.a = 10**7
    def wall(self): return self.w
    def boot(self): return self.b
    def awake(self): return self.a
    def boot_id(self): return "b"
    def play(self, m): self.w += m * MIN; self.b += m * MIN; self.a += m * MIN


def plugin(home):
    d = types.ModuleType("decky"); d.events = []
    d.DECKY_PLUGIN_SETTINGS_DIR, d.DECKY_PLUGIN_RUNTIME_DIR, d.DECKY_PLUGIN_VERSION = home + "/s", home + "/r", "0"
    d.logger = logging.getLogger("t")
    async def emit(*a): d.events.append(a)
    d.emit = emit; sys.modules["decky"] = d
    spec = importlib.util.spec_from_file_location("_", os.path.join(ROOT, "main.py")); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
    p = m.Plugin(); p.events = d.events; return p


class Member:
    """A separate browser cookie jar and device for each test household member."""
    def __init__(self, server):
        self.url, self.jar, self.device = server.url, {}, None

    def request(self, route, data=None):
        headers = {"Cookie": "; ".join(k + "=" + v for k, v in self.jar.items()), "X-Vestigo-Household": "1"}
        if self.device:
            headers["X-Vestigo-Device"] = self.device
        status, reply, raw = client.fetch(self.url + "/api/v1/" + route, "POST" if data is not None else "GET", data, headers)
        if status != 200:
            raise AssertionError((route, status))
        for cookie in reply.get_all("Set-Cookie", []):
            name, value = cookie.split(";")[0].split("=", 1)
            self.jar[name] = value
        result = json.loads(raw)
        if route.startswith("household/") and result.get("device"):
            self.device = result["device"]
        return result

    def key(self, scope="full"):
        return self.request("tokens", {"name": "Deck", "scope": scope})["token"]


class Real(unittest.IsolatedAsyncioTestCase):
    def setUp(self): self.home = tempfile.mkdtemp(); self.servers = []
    def tearDown(self):
        for s in self.servers: s.end()
        shutil.rmtree(self.home)
    def server(self, **k): s = Server(**k); self.servers.append(s); return s
    async def ok(self, work):
        r = await work; self.assertTrue(r["ok"], r); return r["data"]
    async def settle(self, p):
        for _ in range(200):
            await asyncio.sleep(.02)
            if not p.tasks: return
    async def play(self, p, appid, name, minutes, steam=False):
        c = p.tracker.clock
        await p.game_started(appid, name, steam); c.play(minutes); out = await p.game_stopped(appid); await self.settle(p); return out
    def fresh(self): p = plugin(self.home); p.tracker.clock = Clock(); return p

    async def test_an_update_through_decky_keeps_the_connection(self):
        s = self.server(password="hunter22"); p = self.fresh(); await self.ok(p.connect(s.url, "hunter22", "")); await self.ok(p.set_feature("ask_first", False))
        await p._unload()  # (what Decky does: stop, uninstall if there is such a step, then the new version starts)
        if hasattr(p, "_uninstall"): await p._uninstall()
        q = self.fresh(); self.assertEqual(q.client.url, s.url); self.assertFalse(q.features["ask_first"])
        self.assertTrue((await q.read("timer"))["ok"])

    async def test_old_unscoped_queue_requires_confirmation_only_once(self):
        s = self.server()
        old = self.fresh()
        await self.ok(old.connect(s.url, "", ""))
        await self.ok(old.set_feature("ask_first", False))
        s.down()
        await self.play(old, 222, "Puzzle", 17)
        old.settings.data.pop("legacy_profile")
        old.settings.save()
        os.replace(old.plays.file.path, self.home + "/r/plays.json")
        s.up()
        p = self.fresh()
        await p.deliver()
        self.assertEqual(p.client.get("/sessions")["total"], 0)
        row = p.plays.rows[0]
        self.assertEqual(row["state"], "stuck")
        await self.ok(p.play_action("retry", row["id"]))
        await self.settle(p)
        self.assertEqual(p.client.get("/sessions")["total_minutes"], 17)
        s.down()
        await self.play(p, 223, "Adventure", 25)
        s.up()
        p = self.fresh()
        self.assertEqual(len(p.plays.waiting()), 1)
        await p.deliver()
        self.assertEqual(p.client.get("/sessions")["total_minutes"], 42)

    async def test_password_and_key(self):
        s = self.server(password="hunter22"); p = self.fresh()
        self.assertEqual((await p.connect(s.url, "", ""))["code"], "needs_password")
        self.assertEqual((await p.connect(s.url, "wrong", ""))["code"], "bad_password")
        self.assertEqual((await p.connect("127.0.0.1:1", "", ""))["code"], "not_found")
        self.assertTrue((await self.ok(p.connect(s.url, "hunter22", "")))["writes"])
        with open(self.home + "/s/settings.json", encoding="utf-8") as settings:
            self.assertNotIn("hunter22", settings.read())
        self.assertEqual(os.stat(self.home + "/s/settings.json").st_mode & 0o777, 0o600)
        names = [t["name"] for t in p.client.get("/tokens")]; self.assertEqual(names, [__import__("vestigo.device").device.name()])
        read = p.client.call("POST", "/tokens", {"name": "r", "scope": "read"})["token"]
        q = self.fresh(); self.assertFalse((await self.ok(q.connect(s.url, "", read)))["writes"])
        old = p.client.token; await self.ok(p.disconnect())
        p.client.url, p.client.token = s.url, old
        r = await p.read("timer"); self.assertFalse(r["ok"]); self.assertTrue(p.refused)

    async def test_household_switch_keeps_offline_time_history_and_choices_with_the_right_member(self):
        s = self.server(password="test server")
        june, sam = Member(s), Member(s)
        june.request("auth/login", {"password": s.password})
        june.request("household/setup", dict(household="Test house", name="June", password="Summer games", current=s.password, device="Tablet"))
        invite = june.request("household/add", dict(name="Sam", color=1, role="Member"))
        sam.request("household/accept", dict(token=invite["token"], password="Autumn games", device="Phone"))
        first, second = june.key(), sam.key()
        p = self.fresh()
        self.assertEqual((await p.connect(s.url, "", ""))["code"], "needs_key")
        await self.ok(p.connect(s.url, "", first))
        await self.play(p, 201, "Skip this", 4)
        await self.ok(p.answer_play(201, False))
        await self.ok(p.set_feature("ask_first", False))
        await self.play(p, 202, "Puzzle", 20)
        s.down()
        await self.play(p, 203, "Adventure", 31)
        s.up()
        before = await p.state()
        self.assertEqual((len(before["plays"]), len(before["never"])), (2, 1))
        self.assertEqual(len(p.plays.waiting()), 1)
        await self.ok(p.connect(s.url, "", second))
        await self.settle(p)
        after = await p.state()
        self.assertNotEqual(before["connection"], after["connection"])
        self.assertEqual((after["plays"], after["never"], p.library.by_id), ([], [], {}))
        self.assertEqual(sam.request("games")["total"], 0)
        self.assertEqual(june.request("games")["total_minutes"], 20)
        await self.ok(p.disconnect())
        await self.play(p, 204, "Disconnected", 10)
        self.assertEqual((await p.state())["plays"], [])

        p = self.fresh()
        await self.ok(p.connect(s.url, "", first))
        await self.settle(p)
        await p.deliver()
        self.assertEqual(june.request("games")["total_minutes"], 51)
        self.assertEqual(june.request("sessions")["total"], 2)
        self.assertEqual((await p.state())["never"][0]["appid"], 201)
        self.assertFalse((await p.connect(s.url, "", "invalid example"))["ok"])
        self.assertFalse(p.refused)
        self.assertEqual(p.client.get("/sessions")["total"], 2)
        view = await self.ok(p.connect(s.url, "", sam.key("read")))
        self.assertFalse(view["writes"])
        await self.play(p, 205, "View only", 10)
        self.assertEqual((await p.state())["plays"], [])
        self.assertEqual(sam.request("games")["total"], 0)

    async def test_late_notification_cannot_answer_for_a_different_player_of_the_same_game(self):
        a, b = self.server(), self.server()
        p = self.fresh()
        await self.ok(p.connect(a.url, "", ""))
        first = await self.play(p, 123, "Puzzle", 18)
        await self.ok(p.connect(b.url, "", ""))
        second = await self.play(p, 123, "Puzzle", 21)
        for log in (True, False):
            self.assertFalse((await p.answer_play(123, log, first["ask_id"]))["ok"])
        self.assertEqual(p.plays.rows[0]["state"], "ask")
        self.assertIsNone(p.plays.rule(123))
        await self.ok(p.answer_play(123, True, second["ask_id"]))
        await self.settle(p)
        self.assertEqual(p.client.get("/sessions")["total_minutes"], 21)
        self.assertFalse((await p.answer_play(123, False, second["ask_id"]))["ok"])

    async def test_block_switch_mid_game_and_resume_after_a_solo_key_is_replaced(self):
        s = self.server(password="example server")
        p = self.fresh()
        await self.ok(p.connect(s.url, s.password, ""))
        await self.ok(p.set_feature("ask_first", False))
        await p.game_started(200, "Adventure", False)
        connection = p.connection
        self.assertFalse((await p.connect(s.url, s.password, ""))["ok"])
        self.assertFalse((await p.disconnect())["ok"])
        self.assertEqual(p.connection, connection)
        p.tracker.clock.play(12)
        s.down()
        await p.game_stopped(200)
        await self.settle(p)
        s.up()
        await self.ok(p.connect(s.url, s.password, ""))
        await self.settle(p)
        self.assertEqual(p.client.get("/sessions")["total_minutes"], 12)
        self.assertEqual(len(p.client.get("/tokens")), 1)

    async def test_answer_one_session_then_choose_a_future_rule(self):
        s = self.server()
        p = self.fresh()
        await self.ok(p.connect(s.url, "", ""))
        first = await self.play(p, 456, "Journey", 12)
        second = await self.play(p, 456, "Journey", 30)
        self.assertFalse((await p.answer_play(456, True))["ok"])  # ambiguous
        await self.ok(p.answer_play(456, True, second["ask_id"], False))
        await self.settle(p)
        self.assertEqual(p.client.get("/sessions")["total_minutes"], 30)
        self.assertIsNone(p.plays.rule(456))
        self.assertEqual([r["id"] for r in p.plays.rows if r["state"] == "ask"], [first["ask_id"]])
        self.assertFalse((await p.answer_play(456, False, second["ask_id"], True))["ok"])
        third = await self.play(p, 456, "Journey", 8)
        await self.ok(p.answer_play(456, False, first["ask_id"], False))
        self.assertIsNone(p.plays.rule(456))
        await self.ok(p.answer_play(456, True, third["ask_id"], True))
        await self.settle(p)
        self.assertTrue((await self.play(p, 456, "Journey", 10))["logged"])
        self.assertEqual(p.client.get("/sessions")["total_minutes"], 48)
        await self.ok(p.logging_rule(p.connection, 456, "Journey", "default"))
        self.assertTrue((await self.play(p, 456, "Journey", 9))["ask"])

    async def test_never_keeps_saved_and_failed_plays_even_across_restart(self):
        s = self.server()
        p = self.fresh()
        await self.ok(p.connect(s.url, "", ""))
        await self.ok(p.set_feature("ask_first", False))
        s.down()
        await self.play(p, 123, "Puzzle", 40)
        await self.play(p, 123, "Puzzle", 7)
        queued, stuck = p.plays.rows
        stuck.update(state="stuck", error="Choose a game")
        p.plays.file.save()
        await self.ok(p.set_feature("ask_first", True))
        asked = await self.play(p, 123, "Puzzle", 3)
        await self.ok(p.answer_play(123, False, asked["ask_id"], True))
        self.assertFalse((await p.play_action("drop", queued["id"]))["ok"])
        self.assertFalse((await p.send_waiting(p.connection))["ok"])
        self.assertEqual([r["state"] for r in p.plays.rows], ["queued", "stuck"])
        old = p.connection
        p = self.fresh()
        self.assertFalse((await p.logging_rule(old, 123, "Puzzle", "always"))["ok"])
        self.assertFalse((await p.send_waiting(old))["ok"])
        self.assertFalse((await self.play(p, 123, "Puzzle", 11))["logged"])
        s.up()
        await self.ok(p.send_waiting(p.connection))
        self.assertEqual(p.client.get("/sessions")["total_minutes"], 40)
        self.assertEqual(p.plays.rows[1]["state"], "stuck")
        await self.ok(p.play_action("retry", stuck["id"]))
        await self.settle(p)
        self.assertFalse((await p.play_action("drop", stuck["id"]))["ok"])
        self.assertEqual(p.client.get("/sessions")["total_minutes"], 47)
        self.assertEqual((await p.state())["never"][0]["name"], "Puzzle")

    async def test_split_session_question_uses_the_duration_of_its_own_row(self):
        s = self.server()
        p = self.fresh()
        await self.ok(p.connect(s.url, "", ""))
        c = p.tracker.clock
        await p.game_started(123, "Puzzle", False)
        c.play(18)
        c.w += 60 * MIN
        c.b += 60 * MIN
        p.finish(p.tracker.tick())
        c.play(5)
        result = await p.game_stopped(123)
        self.assertEqual((result["minutes"], result["ask_minutes"]), (23, 5))
        await self.ok(p.answer_play(123, True, result["ask_id"], False))
        await self.settle(p)
        self.assertEqual(p.client.get("/sessions")["total_minutes"], 5)
        self.assertEqual([r["minutes"] for r in p.plays.rows if r["state"] == "ask"], [18])

    async def test_partial_delivery_updates_the_screen_and_retry_only_sends_the_rest(self):
        s = self.server()
        p = self.fresh()
        await self.ok(p.connect(s.url, "", ""))
        await self.ok(p.set_feature("ask_first", False))
        s.down()
        await self.play(p, 123, "Puzzle", 20)
        await self.play(p, 456, "Journey", 30)
        s.up()
        p.events.clear()
        call = p.client.call
        uploads = []
        def flaky(method, path, *args, **kwargs):
            if (method, path) == ("POST", "/sessions"):
                uploads.append(path)
                if len(uploads) == 2:
                    raise client.Offline("interrupted")
            return call(method, path, *args, **kwargs)
        p.client.call = flaky
        self.assertFalse((await p.send_waiting(p.connection))["ok"])
        self.assertIn(("plays",), p.events)
        self.assertIn(("library",), p.events)
        self.assertEqual([r["minutes"] for r in p.plays.waiting()], [30])
        await asyncio.gather(p.send_waiting(p.connection), p.send_waiting(p.connection))
        self.assertEqual(p.client.get("/sessions")["total_minutes"], 50)
        self.assertEqual(len(uploads), 3)

    async def test_log_ask_never(self):
        s = self.server(); p = self.fresh(); await self.ok(p.connect(s.url, "", ""))
        out = await self.play(p, 3_000_000_001, "Celeste", 42)
        self.assertEqual((out["minutes"], out["ask"], out["logged"]), (42, True, False))
        self.assertEqual(p.client.get("/sessions")["total"], 0)
        await self.ok(p.answer_play(3_000_000_001, True)); await self.settle(p)
        rows = p.client.get("/sessions"); self.assertEqual((rows["total"], rows["items"][0]["minutes"], rows["items"][0]["title"]), (1, 42, "Celeste"))
        self.assertTrue((await self.play(p, 3_000_000_001, "Celeste", 8))["logged"])
        self.assertEqual(p.client.get("/sessions")["total_minutes"], 50)
        await self.play(p, 3_000_000_002, "Firefox", 30); await self.ok(p.answer_play(3_000_000_002, False))
        await self.play(p, 3_000_000_002, "Firefox", 30)
        self.assertEqual(p.client.get("/games")["total"], 1)
        self.assertEqual([n["name"] for n in (await p.state())["never"]], ["Firefox"])
        await self.play(p, 1145360, "Hades", 30, steam=True)
        self.assertEqual(p.client.get("/sessions")["total"], 2)
        g = await self.ok(p.game(3_000_000_001, "Celeste", False)); self.assertEqual((g["minutes"], len(g["sessions"])), (50, 2))
        self.assertEqual((await self.ok(p.change_game(g["id"], {"status": "beaten", "rating": 9})))["status"], "beaten")
        self.assertEqual(await p.statuses([[3_000_000_001, "Celeste", False], [5, "None", False]]), {"3000000001": ["beaten", 50]})

    async def test_offline_then_home(self):
        s = self.server(); p = self.fresh(); await self.ok(p.connect(s.url, "", "")); await self.ok(p.set_feature("ask_first", False))
        await self.play(p, 7, "Tunic", 20); s.down()
        for _ in range(3): await self.play(p, 7, "Tunic", 15)
        self.assertFalse(p.online); self.assertEqual(len(p.plays.waiting()), 3)
        g = await self.ok(p.game(7, "Tunic", False)); self.assertTrue(g["stale"])
        q = plugin(self.home); s.up()       # (the Deck restarted meanwhile)
        await q.deliver(); self.assertEqual(q.client.get("/sessions")["total_minutes"], 65)
        self.assertEqual(q.plays.waiting(), [])

    async def test_lost_answer_counts_once(self):
        s = self.server(); p = self.fresh(); await self.ok(p.connect(s.url, "", "")); await self.ok(p.set_feature("ask_first", False))
        from vestigo.client import Offline
        real = p.client.call
        def lossy(method, path, body=None, timeout=10):
            out = real(method, path, body, timeout)
            if (method, path) == ("POST", "/sessions"): raise Offline("cut")
            return out
        p.client.call = lossy; await self.play(p, 7, "Tunic", 20)
        self.assertEqual(len(p.plays.waiting()), 1); p.client.call = real
        await p.deliver(); await p.deliver()
        self.assertEqual(p.client.get("/sessions")["total"], 1); self.assertEqual(p.plays.waiting(), [])

    async def test_merged_and_deleted(self):
        s = self.server(); p = self.fresh(); await self.ok(p.connect(s.url, "", "")); await self.ok(p.set_feature("ask_first", False))
        await self.play(p, 7, "Tunic", 20); gid = p.client.get("/games")["items"][0]["id"]
        p.client.call("DELETE", f"/games/{gid}")
        await self.play(p, 7, "Tunic", 10)
        self.assertEqual([(g["title"], g["minutes"]) for g in p.client.get("/games")["items"]], [("Tunic", 10)])
        other = p.client.call("POST", "/games", {"title": "Zelda Classic"})
        await self.ok(p.choose_game(8, other)); await self.play(p, 8, "zc.exe", 5)
        self.assertEqual(p.client.get(f"/games/{other['id']}")["minutes"], 5)

    def account(self, s, platform, state="{}", enabled=1):
        import sqlite3
        d = sqlite3.connect(s.db, timeout=10); n = int(time.time() * 1000)
        cols = {r[1]: r for r in d.execute("pragma table_info(accounts)")}
        row = {"platform": platform, "name": platform, "config": json.dumps({"steam_id": "76561197960287930", "api_key": "0" * 32} if platform == "steam" else {}), "state": state, "enabled": enabled, "created_at": n}
        row = {k: v for k, v in row.items() if k in cols}
        i = d.execute(f"insert into accounts({','.join(row)}) values({','.join('?' * len(row))})", list(row.values())).lastrowid; d.commit(); d.close(); return i
    def entry(self, s, game, account, platform, minutes, sessions=()):
        import sqlite3
        d = sqlite3.connect(s.db, timeout=10); n = int(time.time() * 1000)
        cols = [r[1] for r in d.execute("pragma table_info(entries)")]
        row = {k: v for k, v in {"game_id": game, "account_id": account, "platform": platform, "ext_id": "1145360", "title": "X", "playtime_min": minutes, "baseline_min": minutes, "first_seen_at": n, "created_at": n, "updated_at": n}.items() if k in cols}
        e = d.execute(f"insert into entries({','.join(row)}) values({','.join('?' * len(row))})", list(row.values())).lastrowid
        for a, b, m in sessions:
            d.execute("insert into sessions(entry_id, source, kind, minutes, window_start, window_end, started_at, ended_at, confidence, created_at) values(?,'sync','play',?,?,?,?,?,'exact',?)", (e, m, a, b, a, b, n))
        d.commit(); d.close(); return e

    async def test_steam_with_live_presence_is_left_alone(self):
        s = self.server(); p = self.fresh(); await self.ok(p.connect(s.url, "", "")); await self.ok(p.set_feature("ask_first", False))
        await self.ok(p.set_feature("log_steam", True))   # (allowed: no account yet)
        g = p.client.call("POST", "/games", {"title": "Hades"}); a = self.account(s, "steam"); self.entry(s, g["id"], a, "steam", 600)
        p.library.refresh(); sent = []; real = p.client.call
        def call(method, path, *k, **kw):
            if method != "GET": sent.append((method, path))
            return real(method, path, *k, **kw)
        p.client.call = call
        g_ = type(p)._sync_steam.__globals__; g_["STEAM_SECONDS"] = g_["LIVE_SECONDS"] = 0
        self.assertTrue(p.client.get("/accounts")[0]["presence"]["enabled"])
        await self.play(p, 1145360, "Hades", 60, steam=True)
        self.assertEqual(sent, [])                          # (nothing logged, nothing synced: the server does it)
        self.assertEqual(p.plays.waiting(), []); self.assertEqual(p.client.get("/sessions")["total"], 0)
        full = p.client.get(f"/games/{g['id']}"); self.assertEqual((full["minutes"], full["status"]), (600, g["status"]))
        self.assertFalse((await p.set_feature("log_steam", True))["ok"])
        # the same game outside Steam: logged beside Steam's hours, which stay as they were
        await self.play(p, 3_000_000_009, "Hades", 20); full = p.client.get(f"/games/{g['id']}")
        self.assertEqual(sorted((e["platform"], e["playtime_min"]) for e in full["entries"]), [("manual", 20), ("steam", 600)])

    async def test_changed_game_between_selection_and_save_keeps_the_play_on_the_deck(self):
        s = self.server()
        p = self.fresh()
        await self.ok(p.connect(s.url, "", ""))
        await self.ok(p.set_feature("ask_first", False))
        game = p.client.call("POST", "/games", {"title": "Puzzle"})
        p.library.refresh()
        call = p.client.call
        def race(method, url, *args, **kwargs):
            if (method, url) == ("POST", "/sessions"):
                call("PATCH", f"/games/{game['id']}", {"title": "Another game"})
            return call(method, url, *args, **kwargs)
        p.client.call = race
        await self.play(p, 123, "Puzzle", 19)
        self.assertEqual(p.client.get("/sessions")["total"], 0)
        self.assertEqual(p.plays.rows[0]["state"], "stuck")
        self.assertEqual(p.plays.rows[0]["minutes"], 19)

    async def test_late_console_sync_preserves_personal_edits_and_manually_entered_matches(self):
        for timing in ("before play", "after play", "during cleanup"):
            with self.subTest(timing=timing):
                s = self.server()
                p = self.fresh()
                await self.ok(p.connect(s.url, "", ""))
                await self.ok(p.set_feature("ask_first", False))
                g = p.client.call("POST", "/games", {"title": "Halo"})
                a = self.account(s, "xbox", enabled=0)
                entry = self.entry(s, g["id"], a, "xbox", 30)
                p.library.refresh()
                start, end = p.tracker.clock.w, p.tracker.clock.w + 30 * MIN
                note = "Played with friends"
                if timing == "before play":
                    p.client.call("POST", "/sessions", dict(game_id=g["id"], minutes=30, started_at=start, ended_at=end, note=note))
                await self.play(p, 9, "Halo", 30)
                rows = p.client.get("/sessions")["items"]
                self.assertEqual(len(rows), 1)
                path = f"/sessions/{rows[0]['id']}"
                call = p.client.call
                if timing == "after play":
                    call("PATCH", path, {"note": note})
                if timing == "during cleanup":
                    def race(method, url, *args, **kwargs):
                        if method == "DELETE":
                            call("PATCH", path, {"note": note})
                        return call(method, url, *args, **kwargs)
                    p.client.call = race
                import sqlite3
                db = sqlite3.connect(s.db, timeout=10)
                db.execute("insert into sessions(entry_id, source, kind, minutes, window_start, window_end, started_at, ended_at, confidence, created_at) values(?,'sync','play',30,?,?,?,?,'exact',?)", (entry, start, end, start, end, end))
                db.commit()
                db.close()
                self.assertEqual(p.plays.take_back(p.client, end), 0)
                self.assertEqual(p.client.get(path)["note"], note)
                self.assertFalse(p.plays.watched(end))

    async def test_play_that_something_else_counted(self):
        s = self.server(); p = self.fresh(); await self.ok(p.connect(s.url, "", "")); await self.ok(p.set_feature("ask_first", False))
        g = p.client.call("POST", "/games", {"title": "Halo"}); a = self.account(s, "xbox", enabled=0); now = p.tracker.clock.w
        self.entry(s, g["id"], a, "xbox", 30, [(now + 2 * MIN, now + 31 * MIN, 29)])
        await self.play(p, 9, "Halo", 30); self.assertEqual(p.client.get("/sessions")["total"], 1)
        # told only later: ours goes, theirs stays, and an earlier play of ours too
        await self.play(p, 9, "Halo", 45); self.assertEqual(p.client.get("/sessions")["total"], 2); end = p.tracker.clock.w
        self.assertEqual(p.plays.take_back(p.client, end), 0)
        import sqlite3
        d = sqlite3.connect(s.db, timeout=10); e = d.execute("select id from entries where account_id=?", (a,)).fetchone()[0]
        d.execute("insert into sessions(entry_id, source, kind, minutes, window_start, window_end, started_at, ended_at, confidence, created_at) values(?,'sync','play',44,?,?,?,?,'exact',?)", (e, end - 45 * MIN, end, end - 45 * MIN, end, end)); d.commit(); d.close()
        self.assertEqual(p.plays.take_back(p.client, end), 1); rows = p.client.get("/sessions")["items"]
        self.assertEqual({r["source"] for r in rows}, {"sync"}); self.assertEqual(len(rows), 2)
        self.assertEqual(p.plays.take_back(p.client, end), 0)

    async def test_refused_key_keeps_play(self):
        s = self.server(password="hunter22"); p = self.fresh(); await self.ok(p.connect(s.url, "hunter22", "")); await self.ok(p.set_feature("ask_first", False))
        p.client.token = "bad"; await self.play(p, 7, "Tunic", 20)
        self.assertEqual(p.plays.waiting()[0]["state"], "queued")
        self.assertTrue(p.refused)
        self.assertIsNot(p.online, False)

    async def test_every_page_and_timer(self):
        s = self.server(db=shutil.copy(os.environ["DEMO_DB"], self.home + "/demo.db") if os.environ.get("DEMO_DB") else None); p = self.fresh(); await self.ok(p.connect(s.url, "", ""))
        for what, arg in [("glance", None), ("timer", None), ("sessions", None), ("stats", "week"), ("stats", "month"), ("stats", "year"), ("heatmap", None), ("next", None), ("next", 30)]:
            await self.ok(p.read(what, arg))
        self.assertFalse((await p.read("../tokens"))["ok"])
        g = p.client.call("POST", "/games", {"title": "Chrono Trigger"})
        t = await self.ok(p.timer("start", {"game_id": g["id"]})); await self.ok(p.timer("pause", {"id": t["id"]})); await self.ok(p.timer("resume", {"id": t["id"]}))
        await self.ok(p.timer("discard", {"id": t["id"]})); self.assertFalse((await self.ok(p.read("timer")))["running"])
        self.assertTrue(await self.ok(p.search("chrono")))
        if os.environ.get("DEMO_DB"):
            h = await self.ok(p.game(1145360, "Hades™", True)); self.assertEqual((h["title"], h["achievements"]["percent"]), ("Hades", 100))
            r = await p.set_feature("log_steam", True); print("log_steam:", r.get("error", "allowed"))


if __name__ == "__main__":
    unittest.main()
