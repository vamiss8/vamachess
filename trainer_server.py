"""Local launcher for vamachess."""

import argparse
import datetime as dt
import hashlib
import json
import os
import re
import socket
import tempfile
import threading
import urllib.error
import urllib.parse
import urllib.request
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from native_engine import NativeEngine

FOLDER = Path(__file__).resolve().parent
TRAINER = FOLDER / "vamachess.html"
if not TRAINER.is_file():
    TRAINER = FOLDER / "dist" / "vamachess" / "vamachess.html"
PROGRESS = FOLDER / "trainer-progress.json"
native_engine = NativeEngine(FOLDER / "native-engine" / "stockfish.exe")
ACCOUNT = "vamiss8"
API = f"https://api.chess.com/pub/player/{ACCOUNT}/games"
FIRST_MONTH = "2026-12"
PORT = 43817
ORIGIN = f"http://127.0.0.1:{PORT}"
INSTANCE = hashlib.sha256(os.fsencode(FOLDER)).hexdigest()
MAX_BACKUP = 25 * 1024 * 1024
FETCH_INTERVAL = 15 * 60
FETCH_LIMIT = 12 * 1024 * 1024
progress_lock = threading.Lock()
archive_lock = threading.Lock()
archive_cache = {}


def json_bytes(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode("utf-8")


def utc_now():
    return dt.datetime.now(dt.timezone.utc)


def stamp(payload):
    return '"' + hashlib.sha256(payload).hexdigest() + '"'


def read_progress():
    return PROGRESS.read_bytes() if PROGRESS.exists() else b"null"


def atomic_save(payload):
    name = None
    try:
        with tempfile.NamedTemporaryFile(dir=FOLDER, prefix=".progress-", suffix=".tmp", delete=False) as out:
            name = Path(out.name)
            out.write(payload)
            out.flush()
            os.fsync(out.fileno())
        os.replace(name, PROGRESS)
    finally:
        if name is not None:
            name.unlink(missing_ok=True)


def fetch_chess(url, lifetime):
    old = archive_cache.get(url)
    now = utc_now().timestamp()
    if old and now - old["at"] < lifetime:
        return old["payload"]
    headers = {
        "User-Agent": f"Personal-Chess-Trainer/1.0 (Chess.com username: {ACCOUNT})",
        "Accept": "application/json",
    }
    if old and old["etag"]:
        headers["If-None-Match"] = old["etag"]
    if old and old["modified"]:
        headers["If-Modified-Since"] = old["modified"]
    request = urllib.request.Request(url, headers=headers)
    try:
        with urllib.request.urlopen(request, timeout=14) as response:
            if urllib.parse.urlsplit(response.geturl()).hostname != "api.chess.com":
                raise ValueError("Unexpected Chess.com response.")
            raw = response.read(FETCH_LIMIT + 1)
            if len(raw) > FETCH_LIMIT:
                raise ValueError("Chess.com returned an unusually large archive.")
            payload = json.loads(raw)
            archive_cache[url] = {"payload": payload, "at": now,
                                  "etag": response.headers.get("ETag"),
                                  "modified": response.headers.get("Last-Modified")}
            return payload
    except urllib.error.HTTPError as error:
        if error.code == 304 and old:
            old["at"] = now
            return old["payload"]
        raise


def recent_games(since):
    now = utc_now()
    try:
        day = dt.date.fromisoformat(since)
    except ValueError:
        day = dt.date.fromisoformat(FIRST_MONTH + "-01")
    day = max(dt.date.fromisoformat(FIRST_MONTH + "-01"), min(day, now.date()))
    first = day.strftime("%Y-%m")
    minimum_stamp = dt.datetime.combine(day, dt.time(), dt.timezone.utc).timestamp()
    with archive_lock:
        archive = fetch_chess(API + "/archives", FETCH_INTERVAL)
        months = []
        for href in archive["archives"]:
            match = re.fullmatch(re.escape(API) + r"/(\d{4})/(0[1-9]|1[0-2])", href)
            if match:
                label = "-".join(match.groups())
                if label >= first:
                    months.append(label)
        found = []
        for month in sorted(set(months)):
            duration = FETCH_INTERVAL if month >= (now - dt.timedelta(days=3)).strftime("%Y-%m") else 86400
            bucket = fetch_chess(API + "/" + month.replace("-", "/"), duration)
            for entry in bucket["games"]:
                if (entry.get("rules") == "chess" and isinstance(entry.get("pgn"), str) and
                        entry.get("end_time", 0) >= minimum_stamp):
                    found.append({key: entry[key] for key in ("url", "pgn", "end_time", "time_control") if key in entry})
    found.sort(key=lambda game: game["end_time"])
    return found


class Handler(BaseHTTPRequestHandler):
    def address_allowed(self):
        return self.headers.get("Host") == f"127.0.0.1:{PORT}"

    def send_body(self, code, body, content_type, headers=None):
        self.send_response(code)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        for key, value in (headers or {}).items():
            self.send_header(key, value)
        self.end_headers()
        try:
            self.wfile.write(body)
        except (BrokenPipeError, ConnectionResetError):
            pass

    def reply(self, code, data, headers=None):
        self.send_body(code, json_bytes(data), "application/json; charset=utf-8", headers)

    def do_GET(self):
        if not self.address_allowed():
            return self.reply(403, {"error": "Only the local trainer address can make requests."})
        url = urllib.parse.urlsplit(self.path)
        if url.path == "/":
            engine_type = b' data-engine="native"' if native_engine.available else b""
            body = TRAINER.read_bytes().replace(
                b'<meta name="trainer-runtime" content="standalone">',
                b'<meta name="trainer-runtime" content="local"' + engine_type + b">",
                1,
            )
            return self.send_body(200, body, "text/html; charset=utf-8")
        if url.path == "/api/progress":
            with progress_lock:
                body = read_progress()
                return self.send_body(200, body, "application/json; charset=utf-8",
                                      {"ETag": stamp(body), "X-Trainer-Instance": INSTANCE})
        if url.path == "/api/games":
            since = urllib.parse.parse_qs(url.query).get("since", [""])[0]
            try:
                return self.reply(200, {"games": recent_games(since)})
            except urllib.error.HTTPError as error:
                return self.reply(503, {"error": f"Chess.com returned HTTP {error.code}. The trainer will retry."})
            except (ValueError, KeyError, urllib.error.URLError, TimeoutError, OSError):
                return self.reply(503, {"error": "Chess.com is unavailable. The trainer will retry."})
        self.reply(404, {"error": "Not found."})

    def analyze_position(self):
        if not native_engine.available:
            return self.reply(503, {"error": "Native Stockfish is unavailable."})
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length <= 2048:
                return self.reply(413, {"error": "Engine request is too large."})
            return self.reply(200, native_engine.analyze(json.loads(self.rfile.read(length))))
        except (ValueError, UnicodeError):
            return self.reply(400, {"error": "Invalid engine request."})
        except RuntimeError as error:
            return self.reply(503, {"error": str(error)})

    def do_POST(self):
        if (not self.address_allowed() or self.headers.get("Origin") != ORIGIN or
                self.headers.get("X-Trainer-Request") != "1"):
            return self.reply(403, {"error": "Only the local trainer can make this request."})
        if self.path == "/api/engine":
            return self.analyze_position()
        if self.path != "/api/progress":
            return self.reply(404, {"error": "Not found."})
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length <= MAX_BACKUP:
                return self.reply(413, {"error": "Progress file is too large."})
            raw = self.rfile.read(length)
            data = json.loads(raw)
            if not isinstance(data, dict) or data.get("format") != "vamiss8-opening-progress" or data.get("version") != 1:
                return self.reply(400, {"error": "Invalid trainer progress file."})
            with progress_lock:
                existing = read_progress()
                if self.headers.get("If-Match") != stamp(existing):
                    return self.reply(412, {"error": "The save file has changed."})
                atomic_save(raw)
            self.reply(200, {"saved": True}, {"ETag": stamp(raw)})
        except (ValueError, UnicodeError):
            self.reply(400, {"error": "Invalid trainer progress file."})
        except OSError:
            self.reply(500, {"error": "Could not write trainer-progress.json. Check that the folder is writable."})

    def log_message(self, *_):
        pass


class TrainerHTTPServer(ThreadingHTTPServer):
    allow_reuse_address = False

    def server_bind(self):
        if hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        super().server_bind()


def main():
    global PORT, ORIGIN
    parser = argparse.ArgumentParser(description="Run vamachess on the loopback interface.")
    parser.add_argument("--port", type=int, default=PORT, help="Use 0 for an available port.")
    parser.add_argument("--no-browser", action="store_true")
    args = parser.parse_args()
    if args.port != 0 and not 1024 <= args.port <= 65535:
        parser.error("--port must be 0 or between 1024 and 65535")
    PORT = args.port
    ORIGIN = f"http://127.0.0.1:{PORT}"
    if not TRAINER.is_file():
        raise SystemExit("Extract the vamachess package or run python scripts/build.py from the repository.")
    try:
        server = TrainerHTTPServer(("127.0.0.1", PORT), Handler)
    except OSError:
        try:
            with urllib.request.urlopen(ORIGIN + "/api/progress", timeout=2) as response:
                if response.headers.get("X-Trainer-Instance") == INSTANCE:
                    if not args.no_browser:
                        webbrowser.open(ORIGIN)
                    return
        except OSError:
            pass
        raise SystemExit(f"Port {PORT} is unavailable. Close the other app using that port and try again.")
    PORT = server.server_port
    ORIGIN = f"http://127.0.0.1:{PORT}"
    print(f"vamachess is running at {ORIGIN}. Keep this window open while you study.", flush=True)
    if not args.no_browser:
        threading.Thread(target=webbrowser.open, args=(ORIGIN,), daemon=True).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
        with native_engine.lock:
            native_engine.close()


if __name__ == "__main__":
    main()
