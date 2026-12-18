#!/usr/bin/env python3
"""Kiosk camera for a Raspberry Pi (tested target: Pi Zero W + Camera Module rev 1.3 / OV5647).

Serves GET /capture -> one fresh JPEG, and GET /health. The asset app's server pulls frames
from here (CAMERA_URL in .env.local); the Pi does no AI work itself.

Uses only Picamera2 (preinstalled on Raspberry Pi OS) and the Python standard library.
"""

from __future__ import annotations

import io
import os
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from picamera2 import Picamera2

PORT = int(os.getenv("CAMERA_PORT", "8080"))
# 1296x972 is the OV5647's 2x2-binned mode: sharp enough for QR stickers at arm's length, fast on a Zero.
WIDTH = int(os.getenv("CAMERA_WIDTH", "1296"))
HEIGHT = int(os.getenv("CAMERA_HEIGHT", "972"))
QUALITY = int(os.getenv("CAMERA_JPEG_QUALITY", "85"))
# Optional shared secret: if set, requests must send header "X-Camera-Key: <value>".
KEY = os.getenv("CAMERA_KEY", "")

camera = Picamera2()
camera.configure(camera.create_still_configuration(main={"size": (WIDTH, HEIGHT)}))
camera.options["quality"] = QUALITY
camera.start()  # keep running so each capture is quick (auto-exposure already settled)
lock = threading.Lock()


def capture_jpeg() -> bytes:
    buffer = io.BytesIO()
    with lock:  # the camera handles one capture at a time
        camera.capture_file(buffer, format="jpeg")
    return buffer.getvalue()


class Handler(BaseHTTPRequestHandler):
    def _send(self, status: int, body: bytes, content_type: str) -> None:
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self) -> None:  # noqa: N802 (http.server naming)
        if KEY and self.headers.get("X-Camera-Key") != KEY:
            return self._send(401, b"unauthorized\n", "text/plain")
        path = self.path.split("?")[0]
        if path == "/health":
            return self._send(200, b'{"ok":true}', "application/json")
        if path == "/capture":
            try:
                return self._send(200, capture_jpeg(), "image/jpeg")
            except Exception as error:  # report, keep serving
                return self._send(500, f"capture failed: {error}\n".encode(), "text/plain")
        self._send(404, b"not found\n", "text/plain")

    def log_message(self, fmt: str, *args) -> None:
        print(f"{self.address_string()} {fmt % args}", flush=True)


if __name__ == "__main__":
    print(f"Kiosk camera on http://0.0.0.0:{PORT}/capture ({WIDTH}x{HEIGHT})", flush=True)
    ThreadingHTTPServer(("0.0.0.0", PORT), Handler).serve_forever()
