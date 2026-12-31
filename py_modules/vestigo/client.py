"""Talking to the Vestigo server, and to nobody else with its key."""
import json
import os
import socket
import ssl
import urllib.error
import urllib.parse
import urllib.request

from . import device

AGENT = "Vestigo-Decky"
MAX_REPLY = 32 * 1024 * 1024


class Offline(Exception):
    """The server could not be reached. Nothing is known about what it did."""


class Refused(Exception):
    def __init__(self, status, message, code=None):
        super().__init__(message)
        self.status = status
        self.code = code


def tls():
    # Decky's own Python carries no certificates of its own: use its bundle, or the system's
    try:
        import certifi
        return ssl.create_default_context(cafile=certifi.where())
    except Exception:
        for path in ("/etc/ssl/certs/ca-certificates.crt", "/etc/ssl/cert.pem", "/etc/pki/tls/certs/ca-bundle.crt"):
            if os.path.exists(path):
                return ssl.create_default_context(cafile=path)
        return ssl.create_default_context()


class _Stay(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None  # (a key must not follow a redirect to another server)


_openers = {}


def opener(secure):
    # (reading every certificate takes a while and a few megabytes: not for a server at home without https)
    if secure not in _openers:
        https = [urllib.request.HTTPSHandler(context=tls())] if secure else []
        _openers[secure] = urllib.request.build_opener(urllib.request.ProxyHandler({}), *https, _Stay())
    return _openers[secure]


def fetch(url, method="GET", body=None, headers=None, timeout=10):
    """(status, headers, bytes). Raises Offline when no answer came."""
    data = None if body is None else json.dumps(body).encode()
    h = {"User-Agent": AGENT, "Accept": "application/json", **(headers or {})}
    if data is not None:
        h["Content-Type"] = "application/json"
    try:
        req = urllib.request.Request(url, data=data, method=method, headers=h)
        try:
            with opener(url.startswith("https:")).open(req, timeout=timeout) as r:
                raw = r.read(MAX_REPLY + 1)
                if len(raw) > MAX_REPLY:
                    raise Offline("The answer was too big")
                return r.status, r.headers, raw
        except urllib.error.HTTPError as err:
            return err.code, err.headers, err.read(1024 * 1024)
    except (urllib.error.URLError, socket.timeout, OSError, ValueError) as err:
        reason = getattr(err, "reason", err)
        raise Offline(str(reason) or type(err).__name__) from err
    except Exception as err:  # http.client's own errors: a reply cut short
        raise Offline(str(err) or type(err).__name__) from err


def address(text):
    """What you typed, as the server's address: 192.168.1.5 becomes http://192.168.1.5:7720."""
    t = str(text or "").strip()
    if not t:
        raise ValueError("Enter your Vestigo server's address.")
    bare = "://" not in t
    u = urllib.parse.urlsplit("http://" + t if bare else t)
    if u.scheme not in ("http", "https") or not u.hostname or u.username or u.password:
        raise ValueError("That does not look like a server address. Try something like 192.168.1.5:7720.")
    try:
        port = u.port
    except ValueError:
        raise ValueError("The number after the colon is not a port.") from None
    host = f"[{u.hostname}]" if ":" in u.hostname else u.hostname
    if bare and port is None:
        port = 7720
    path = u.path.rstrip("/")
    # (someone copying the address of a page: Vestigo's pages live behind #)
    return f"{u.scheme}://{host}{f':{port}' if port else ''}{path}"


class Client:
    def __init__(self, url=None, token=None):
        self.url = url
        self.token = token

    @property
    def ready(self):
        return bool(self.url)

    def call(self, method, path, body=None, timeout=10):
        if not self.url:
            raise Offline("No server yet")
        headers = {"Authorization": f"Bearer {self.token}"} if self.token else {}
        status, _, raw = fetch(self.url + "/api/v1" + path, method, body, headers, timeout)
        try:
            out = json.loads(raw) if raw else None
        except ValueError:
            # a proxy's page, a router's sign-in, a server starting up: no answer of Vestigo's
            raise Offline("Something other than Vestigo answered at that address") from None
        if 300 <= status < 400:
            raise Offline("The address moved. Enter the new one.")
        if status in (502, 503, 504):
            raise Offline("The server is not ready")
        if status >= 400:
            o = out if isinstance(out, dict) else {}
            raise Refused(status, str(o.get("error") or f"Vestigo answered {status}"), o.get("code"))
        return out

    def get(self, path, timeout=10):
        return self.call("GET", path, timeout=timeout)


def health(url, timeout=4):
    """The server's own word that it is Vestigo, or None."""
    try:
        status, _, raw = fetch(url + "/api/v1/health", timeout=timeout)
        out = json.loads(raw)
    except (Offline, ValueError):
        return None
    return out if status == 200 and isinstance(out, dict) and out.get("app") == "vestigo" else None


def connect(url, password=None, key=None, name=None):
    """
    Signs in and keeps a key of the Deck's own: { url, token, token_id, version }. The password is used
    once and never stored. key: an API token made in Vestigo's Settings, used as it is.
    """
    url = address(url)
    found = health(url, timeout=8)
    if not found:
        raise Refused(0, "No Vestigo server answered at that address. Check it, and that this device is on the same network.", "not_found")
    base = {"url": url, "version": found.get("version")}
    if key:
        if not key.strip():
            raise Refused(0, "Enter an API key from your Vestigo settings.", "needs_key")
        c = Client(url, key.strip())
        c.get("/games?limit=1")
        writes = can_write(c)
        return {**base, "token": c.token, "token_id": None, "writes": writes}
    status, _, raw = fetch(url + "/api/v1/auth/status")
    try:
        state = json.loads(raw) if status == 200 else None
    except ValueError:
        state = None
    if not isinstance(state, dict) or "authenticated" not in state:
        raise Refused(status, "Could not check sign-in. Open Vestigo at this address and check your connection.", "not_found")
    if state.get("household"):
        raise Refused(403, "This server is a Household. Make an API token in your own Vestigo settings and enter it as the key.", "needs_key")
    headers = {}
    if not state.get("authenticated"):
        if not password:
            raise Refused(401, "Enter your Vestigo password.", "needs_password")
        status, h, raw = fetch(url + "/api/v1/auth/login", "POST", {"password": password})
        if status != 200:
            try:
                said = json.loads(raw).get("error")
            except (ValueError, AttributeError):
                said = None
            if status == 403 and said and "household" in said.lower():
                raise Refused(403, "This server is a Household. Make an API token in your own Vestigo settings and enter it as the key.", "needs_key")
            raise Refused(status, said or "That password was not accepted.", "bad_password")
        cookie = (h.get("Set-Cookie") or "").split(";")[0]
        headers = {"Cookie": cookie}
    try:
        status, _, raw = fetch(url + "/api/v1/tokens", "POST", {"name": name or device.name(), "scope": "full"}, headers)
    finally:
        if headers:
            try:
                fetch(url + "/api/v1/auth/logout", "POST", {}, headers)
            except Offline:
                pass
    try:
        made = json.loads(raw)
        if not isinstance(made, dict):
            made = {}
    except ValueError:
        made = {}
    if status != 200 or not made.get("token"):
        raise Refused(status, made.get("error") or "Vestigo did not give this device a key.")
    return {**base, "token": made["token"], "token_id": made.get("id"), "writes": True}


def can_write(client):
    """A read-only key shows everything and changes nothing. Asked with a request that changes nothing either way."""
    try:
        client.call("POST", "/games?dry_run=true", {"title": ""})
    except Refused as err:
        return err.status not in (401, 403)
    return True
