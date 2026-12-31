"""The plugin's real background part behind plain HTTP, for the preview: backend.py PORT SERVER_URL"""
import asyncio, http.server, importlib.util, json, logging, os, sys, tempfile, threading, types
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.join(ROOT, "py_modules"))
home, events = tempfile.mkdtemp(), []
d = types.ModuleType("decky")
d.DECKY_PLUGIN_SETTINGS_DIR, d.DECKY_PLUGIN_RUNTIME_DIR, d.DECKY_PLUGIN_VERSION, d.logger = home + "/s", home + "/r", "0.1.0", logging.getLogger("t")
async def emit(*a): events.append(a)
d.emit = emit; sys.modules["decky"] = d
spec = importlib.util.spec_from_file_location("_", ROOT + "/main.py"); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
loop = asyncio.new_event_loop(); threading.Thread(target=loop.run_forever, daemon=True).start()
run = lambda w: asyncio.run_coroutine_threadsafe(w, loop).result(60)
async def make(): p = m.Plugin(); await p._main(); return p
p = run(make())
# (protondb.com is not reached from the preview: a sample rating instead)
p.elsewhere.proton = lambda appid: {"tier": "platinum", "reports": 1204}
if os.environ.get("SAMPLE_PLAYERS"): p.elsewhere.players = lambda appid: int(os.environ["SAMPLE_PLAYERS"])
if sys.argv[2] != "-": print(run(p.connect(sys.argv[2], "", "")), flush=True)


class Web(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_POST(self):
        q = json.loads(self.rfile.read(int(self.headers["content-length"])))
        if q["name"] == "_events": out = events[q["args"][0]:]
        elif q["name"] == "_shift": p.tracker.games[str(q["args"][0])]["played"] = q["args"][1]; out = None
        elif q["name"] == "_unplug": m.power.on_battery = lambda on=q["args"][0]: on; out = None
        else: out = run(getattr(p, q["name"])(*q["args"]))
        b = json.dumps(out).encode(); self.send_response(200); self.send_header("access-control-allow-origin", "*"); self.send_header("content-length", str(len(b))); self.end_headers(); self.wfile.write(b)
    def do_OPTIONS(self):
        self.send_response(204)
        for h in ("origin", "headers"): self.send_header("access-control-allow-" + h, "*")
        self.end_headers()
server = http.server.ThreadingHTTPServer(("127.0.0.1", int(sys.argv[1])), Web)
if sys.argv[1] == "0":
    print(server.server_port, flush=True)
server.serve_forever()
