"""Local dev server with caching disabled, so edits show up on every reload.

Usage: python dev-server.py [port]
"""
import sys
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


class NoCacheHandler(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store, must-revalidate")
        super().end_headers()


port = int(sys.argv[1]) if len(sys.argv) > 1 else 5173
handler = partial(NoCacheHandler, directory=str(Path(__file__).parent))
print(f"Serving on http://127.0.0.1:{port}")
ThreadingHTTPServer(("127.0.0.1", port), handler).serve_forever()
