"""Finding the server on the home network: its Bonjour name first, then a knock on port 7720."""
import ipaddress
import socket
import struct
import time

from .client import health

GROUP, PORT = "224.0.0.251", 5353
SERVICE = "_vestigo._tcp.local"


def _name(msg, at):
    labels, end, hops = [], None, 0
    while at < len(msg) and hops < 30:
        n = msg[at]
        if n == 0:
            at += 1
            break
        if n & 0xC0 == 0xC0:
            if at + 1 >= len(msg):
                break
            if end is None:
                end = at + 2
            at = ((n & 0x3F) << 8) | msg[at + 1]
            hops += 1
            continue
        labels.append(msg[at + 1:at + 1 + n].decode("utf-8", "replace"))
        at += 1 + n
    return ".".join(labels).lower(), end if end is not None else at


def read_answer(msg):
    """[(address, port)] a Vestigo server gives in an mDNS answer."""
    if len(msg) < 12 or not msg[2] & 0x80:
        return []
    qd, an, ns, ar = struct.unpack("!4H", msg[4:12])
    at, ports, hosts = 12, [], {}
    for _ in range(qd):
        _, at = _name(msg, at)
        at += 4
    for _ in range(an + ns + ar):
        name, at = _name(msg, at)
        if at + 10 > len(msg):
            break
        kind, _, _, size = struct.unpack("!HHIH", msg[at:at + 10])
        at += 10
        data = msg[at:at + size]
        if kind == 33 and name.endswith(SERVICE) and size > 6:
            ports.append((_name(msg, at + 6)[0], struct.unpack("!H", data[4:6])[0]))
        elif kind == 1 and size == 4:
            hosts.setdefault(name, []).append(socket.inet_ntoa(data))
        at += size
    return [(ip, port) for host, port in ports for ip in hosts.get(host, [])]


def by_name(seconds=2.0):
    found = []
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM, socket.IPPROTO_UDP)
        s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        if hasattr(socket, "SO_REUSEPORT"):
            s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEPORT, 1)
        s.bind(("", PORT))
        s.setsockopt(socket.IPPROTO_IP, socket.IP_ADD_MEMBERSHIP, socket.inet_aton(GROUP) + socket.inet_aton("0.0.0.0"))
    except OSError:
        return found
    ask = struct.pack("!6H", 0, 0, 1, 0, 0, 0) + b"".join(bytes([len(p)]) + p.encode() for p in SERVICE.split(".")) + b"\0" + struct.pack("!2H", 12, 1)
    with s:
        end = time.monotonic() + seconds
        try:
            s.sendto(ask, (GROUP, PORT))
            while (left := end - time.monotonic()) > 0:
                s.settimeout(left)
                msg, _ = s.recvfrom(9000)
                for hit in read_answer(msg):
                    if hit not in found:
                        found.append(hit)
        except OSError:
            pass
    return found


def my_address():
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(("192.0.2.1", 9))  # (nothing is sent: it only picks the way out)
            return s.getsockname()[0]
    except OSError:
        return None


def by_knocking(port=7720):
    import concurrent.futures
    me = my_address()
    if not me or not ipaddress.ip_address(me).is_private:
        return []

    def knock(ip):
        try:
            with socket.create_connection((ip, port), timeout=0.6):
                return ip
        except OSError:
            return None

    hosts = [str(h) for h in ipaddress.ip_network(me + "/24", strict=False).hosts()]
    with concurrent.futures.ThreadPoolExecutor(64) as pool:
        return [(ip, port) for ip in pool.map(knock, hosts) if ip]


def find():
    """Servers that say they are Vestigo: [{ url, version }]."""
    out = {}
    for look in (by_name, by_knocking):
        for ip, port in look():
            url = f"http://{ip}:{port}"
            if url not in out and (h := health(url)):
                out[url] = {"url": url, "version": h.get("version")}
        if out:
            break
    return list(out.values())
