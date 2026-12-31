import os, sys, tempfile, unittest, struct
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "py_modules"))
from unittest.mock import patch
from vestigo import client, device, features, process
from vestigo.client import address
from vestigo.finder import read_answer
from vestigo.library import plain
from vestigo.store import JsonFile
from vestigo.tracker import Tracker

MIN = 60_000


class Fake:
    def __init__(self):
        self.w, self.b, self.a, self.id = 1_800_000_000_000, 5_000_000, 5_000_000, "boot-1"
    def wall(self): return self.w
    def boot(self): return self.b
    def awake(self): return self.a
    def boot_id(self): return self.id
    def play(self, ms): self.w += ms; self.b += ms; self.a += ms
    def sleep(self, ms): self.w += ms; self.b += ms


def run(clock, t, ms, step=10_000):
    out = []
    while ms > 0:
        clock.play(min(step, ms)); ms -= step
        out += t.tick()
    return out


class Tracking(unittest.TestCase):
    def setUp(self):
        self.c = Fake(); self.t = Tracker({}, self.c)

    def test_plain(self):
        t0 = self.c.w
        self.t.start(1, "A", False)
        self.assertEqual(run(self.c, self.t, 40 * MIN), [])
        done, total = self.t.stop(1)
        self.assertEqual([(s["start"], s["end"], s["minutes"]) for s in done], [(t0, t0 + 40 * MIN, 40)])
        self.assertEqual(total, 40 * MIN)

    def test_night_asleep_is_two_sittings(self):
        t0 = self.c.w
        self.t.start(1, "A", False)
        run(self.c, self.t, 30 * MIN)
        self.c.sleep(9 * 60 * MIN)
        first = run(self.c, self.t, 20 * MIN)
        self.assertEqual(first[0]["minutes"], 30)
        self.assertLess(abs(first[0]["end"] - (t0 + 30 * MIN)), 11_000)
        done, total = self.t.stop(1)
        self.assertEqual(done[0]["minutes"], 20)
        self.assertLess(abs(total - 50 * MIN), 1000)

    def test_short_sleep_same_sitting_not_counted(self):
        self.t.start(1, "A", False)
        run(self.c, self.t, 10 * MIN); self.c.sleep(3 * MIN); run(self.c, self.t, 10 * MIN)
        done, _ = self.t.stop(1)
        self.assertEqual(len(done), 1)
        self.assertEqual(done[0]["minutes"], 20)
        self.assertEqual(done[0]["end"] - done[0]["start"], 23 * MIN)

    def test_pause_not_counted(self):
        self.t.start(1, "A", False)
        run(self.c, self.t, 10 * MIN); self.t.pause(1, True); run(self.c, self.t, 60 * MIN); self.t.pause(1, False); run(self.c, self.t, 5 * MIN)
        self.assertEqual(self.t.stop(1)[0][0]["minutes"], 15)

    def test_mistake(self):
        self.t.start(1, "A", False); run(self.c, self.t, 50_000)
        self.assertEqual(self.t.stop(1)[0], [])

    def test_restart_ends_at_last_look(self):
        t0 = self.c.w
        self.t.start(1, "A", False); run(self.c, self.t, 25 * MIN)
        c2 = Fake(); c2.id = "boot-2"; c2.w = self.c.w + 5 * 60 * MIN; c2.b = c2.a = 20_000
        t2 = Tracker(self.t.games, c2)
        done = t2.lost()
        self.assertEqual((done[0]["end"], done[0]["minutes"]), (t0 + 25 * MIN, 25))
        self.assertEqual(t2.games, {})

    def test_clock_set_right_while_playing(self):
        self.t.start(1, "A", False); run(self.c, self.t, 5 * MIN)
        self.c.w += 3 * 365 * 24 * 60 * MIN  # the clock was years behind until the network came
        run(self.c, self.t, 5 * MIN)
        s = self.t.stop(1)[0][0]
        self.assertEqual((s["end"], s["end"] - s["start"], s["minutes"]), (self.c.w, 10 * MIN, 10))

    def test_reload_carries_on(self):
        self.t.start(1, "A", False); run(self.c, self.t, 10 * MIN)
        t2 = Tracker(self.t.games, self.c)
        self.c.play(2 * MIN)
        self.assertEqual(t2.lost(), []); self.assertEqual(t2.running([1]), [])
        t2.start(1, "A", False)
        run(self.c, t2, 8 * MIN)
        self.assertEqual(t2.stop(1)[0][0]["minutes"], 20)

    def test_gone_without_a_word(self):
        self.t.start(1, "A", False); self.t.start(2, "B", False); run(self.c, self.t, 10 * MIN)
        self.assertEqual([s["appid"] for s in self.t.running([2])], [1])

    def test_minutes_always_fit(self):
        import random
        r = random.Random(3)
        for _ in range(400):
            c = Fake(); t = Tracker({}, c); t.start(1, "A", False); out = []; real = 0
            for _ in range(r.randint(1, 30)):
                x = r.random()
                if x < .7: n = r.randint(1, 900_000); real += n; out += run(c, t, n)
                elif x < .9: c.sleep(r.randint(1, 4_000_000))
                else: c.w += r.randint(-200_000, 200_000)
            out += t.stop(1)[0]
            for s in out:
                self.assertGreaterEqual(s["end"] - s["start"], s["minutes"] * MIN)
            self.assertLessEqual(sum(s["minutes"] for s in out), real / MIN + len(out))


class Small(unittest.TestCase):
    def test_reject_a_blank_key_and_avoid_password_prompts_on_an_invalid_gateway_reply(self):
        for key, expected in (("   ", "needs_key"), (None, "not_found")):
            with patch.object(client, "health", return_value={"version": "1.3.2"}), \
                    patch.object(client, "fetch", return_value=(200, {}, b"<html>Loading...</html>")) as send:
                with self.assertRaises(client.Refused) as denied:
                    client.connect("test.invalid", "sample password", key)
                self.assertEqual(denied.exception.code, expected)
                self.assertEqual(send.call_count, 0 if key else 1)

    def test_password_session_ends_even_if_key_creation_fails(self):
        replies = [(200, {}, b'{"authenticated":false}'), (200, {"Set-Cookie":"session=temporary; Path=/"}, b'{}'),
                   client.Offline("interrupted"), (200, {}, b'{}')]
        with patch.object(client, "health", return_value={"version": "1.3.2"}), patch.object(client, "fetch", side_effect=replies) as send:
            with self.assertRaises(client.Offline):
                client.connect("test.invalid", "sample password")
            self.assertTrue(send.call_args[0][0].endswith("/auth/logout"))
            self.assertEqual(send.call_args[0][3], {"Cookie": "session=temporary"})

    def test_address(self):
        for a, b in [("192.168.1.5", "http://192.168.1.5:7720"), ("tower:18772/", "http://tower:18772"), ("https://v.example.com", "https://v.example.com"),
                     ("https://v.example.com/vestigo/", "https://v.example.com/vestigo"), ("http://10.0.0.2:7720/#/games", "http://10.0.0.2:7720")]:
            self.assertEqual(address(a), b)
        for bad in ("", "ftp://x", "http://", "http://a:b@c", "x:99999999"):
            with self.assertRaises(ValueError): address(bad)

    def test_titles(self):
        self.assertEqual(plain("NieR:Automata™"), plain("nier automata"))
        self.assertEqual(plain("Pokémon"), plain("POKEMON"))
        self.assertEqual(plain("Ratchet & Clank"), plain("Ratchet and Clank"))
        self.assertNotEqual(plain("東方"), plain("三国"))
        self.assertNotEqual(plain("Hades"), plain("Hades II"))

    def test_features(self):
        self.assertEqual(features.merged({"page": False, "nope": 1, "break_minutes": 9999, "badge_corner": "x"}),
                         {**features.defaults(), "page": False, "break_minutes": 240})
        with self.assertRaises(ValueError): features.clean("page", 1)

    def test_store(self):
        with tempfile.TemporaryDirectory() as d:
            p = os.path.join(d, "a", "x.json")
            f = JsonFile(p, {}, private=True); f.data["a"] = "é"; f.save()
            self.assertEqual(JsonFile(p, {}).data, {"a": "é"}); self.assertEqual(os.stat(p).st_mode & 0o777, 0o600)
            with open(p, "w") as damaged:
                damaged.write("{broken")
            self.assertEqual(JsonFile(p, {}).data, {}); self.assertTrue(os.path.exists(p + ".broken"))

    def test_bad_mdns(self):
        r = os.urandom
        for i in range(3000): read_answer(b"\0\0\x84\0" + struct.pack("!4H", 0, 3, 0, 0) + r(i % 90))


class Device(unittest.TestCase):
    def test_says_which_device_a_play_was_on(self):
        with tempfile.TemporaryDirectory() as d:
            f = os.path.join(d, "product_name")
            for board, name in (("Jupiter\n", "Steam Deck"), ("Galileo\n", "Steam Deck"), ("Fremont\n", "Steam Machine"), ("ROG Ally\n", "SteamOS device")):
                with open(f, "w") as out:
                    out.write(board)
                self.assertEqual(device.name(f), name)
            self.assertEqual(device.name(os.path.join(d, "none")), "SteamOS device")


if __name__ == "__main__":
    unittest.main()
