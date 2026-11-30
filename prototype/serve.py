"""Loopback-only prototype, one editor tab owns the local librime session."""
import http.server
import json
from pathlib import Path
import re
import secrets
import select
import subprocess
import sys

HERE = Path(__file__).resolve().parent


def serve(binary, shared, user, port):
    engine = subprocess.Popen(
        [binary, shared, user], stdin=subprocess.PIPE, stdout=subprocess.PIPE,
        text=True, encoding="utf-8", bufsize=1,
    )
    token = ""

    def action(command, timeout=5):
        engine.stdin.write(command + "\n")
        engine.stdin.flush()
        if not select.select([engine.stdout], [], [], timeout)[0]:
            engine.kill()
            raise TimeoutError()
        return json.loads(engine.stdout.readline())

    class Handler(http.server.BaseHTTPRequestHandler):
        def log_message(self, *_):
            pass

        def reply(self, body, content_type, status=200):
            self.send_response(status)
            self.send_header("Content-Type", content_type)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Content-Security-Policy",
                             "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'")
            self.end_headers()
            self.wfile.write(body)

        def do_GET(self):
            nonlocal token
            if self.headers.get("Host") != host:
                self.send_error(403)
                return
            try:
                if self.path == "/":
                    action("clear")
                    token = secrets.token_hex(32)
                    html = (HERE / "t9.html").read_text().replace("__EDITOR_TOKEN__", token)
                    self.reply(html.encode(), "text/html; charset=utf-8")
                elif self.path in {"/t9.css", "/t9.mjs"}:
                    content_type = "text/css" if self.path.endswith(".css") else "text/javascript"
                    self.reply((HERE / self.path[1:]).read_bytes(), content_type)
                else:
                    self.send_error(404)
            except (OSError, ValueError):
                self.send_error(503)

        def do_POST(self):
            if (self.path != "/engine" or self.headers.get("Host") != host or
                    self.headers.get("Origin") != f"http://{host}" or not token or
                    not secrets.compare_digest(self.headers.get("X-Editor", ""), token)):
                self.send_error(403)
                return
            try:
                size = int(self.headers.get("Content-Length", "-1"))
                if not 1 <= size <= 32:
                    self.send_error(400)
                    return
                command = self.rfile.read(size).decode("ascii")
                if not re.fullmatch(r"[1-9]|state|clear|back|space|prev|next|select (?:[0-9]|[12][0-9]|3[01])", command):
                    self.send_error(400)
                    return
                data = json.dumps(action(command), ensure_ascii=False).encode()
                self.reply(data, "application/json; charset=utf-8")
            except (OSError, ValueError):
                self.send_error(503)

    try:
        action("state", timeout=120)
        with http.server.HTTPServer(("127.0.0.1", port), Handler) as server:
            host = f"127.0.0.1:{server.server_port}"
            print(f"DeckFloat T9 http://{host}", flush=True)
            server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        if engine.poll() is None:
            try:
                engine.stdin.close()
                engine.wait(timeout=2)
            except (OSError, subprocess.TimeoutExpired):
                engine.kill()
                engine.wait()


if __name__ == "__main__":
    serve(*sys.argv[1:4], int(sys.argv[4]))
