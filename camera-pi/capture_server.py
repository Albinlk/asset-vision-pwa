#!/usr/bin/env python3
"""Kiosk camera for a Raspberry Pi (tested target: Pi Zero W + Camera Module rev 1.3 / OV5647).

Serves GET /capture -> one fresh JPEG, GET /stream -> MJPEG live view, and GET /health. The asset app's server pulls frames
from here (CAMERA_URL in .env.local). Also records dashcam-style loop video and event photos (see recorder.py), listed at
GET /events and /recordings and served from /media/events/<file> and /media/recordings/<file>.

Uses only Picamera2 (preinstalled on Raspberry Pi OS) and the Python standard library.
"""

from __future__ import annotations

import json
import os
import re
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from libcamera import Transform, controls
from picamera2 import Picamera2
import numpy as np  # installed with Picamera2
import simplejpeg  # installed with Picamera2

import recorder

PORT = int(os.getenv("CAMERA_PORT", "8080"))
# 1296x972 is the OV5647's 2x2-binned mode: sharp enough for QR stickers at arm's length, fast on a Zero.
WIDTH = int(os.getenv("CAMERA_WIDTH", "1296"))
HEIGHT = int(os.getenv("CAMERA_HEIGHT", "972"))
QUALITY = int(os.getenv("CAMERA_JPEG_QUALITY", "85"))
# Optional shared secret: if set, requests must send header "X-Camera-Key: <value>".
KEY = os.getenv("CAMERA_KEY", "")
# 180 if the camera is mounted upside down (the detector and face finder expect upright frames).
ROTATE = int(os.getenv("CAMERA_ROTATE", "0"))

camera = Picamera2()
FPS = int(os.getenv("CAMERA_FPS", "30"))
# A video configuration keeps several buffers streaming, so a capture takes the next frame (at most 1/FPS away)
# instead of waiting on the single-buffer still pipeline. Capping the frame time also caps exposure, which cuts
# motion blur when someone is holding an item up.
camera.configure(
    camera.create_video_configuration(
        main={"size": (WIDTH, HEIGHT), "format": "RGB888"},
        lores={"size": recorder.REC_SIZE, "format": "YUV420"},  # for loop recording + movement watch
        buffer_count=4,
        transform=Transform(hflip=ROTATE == 180, vflip=ROTATE == 180),
        controls={
            "FrameDurationLimits": (1_000_000 // FPS, 1_000_000 // FPS),
            # Image tuning: stronger denoise for the dim indoor light the kiosk sees (gain often maxed out), a little
            # extra sharpness and contrast so QR modules and item edges stand out. Longer exposure was tested and
            # rejected: it brightens, but hand-held items blur.
            "NoiseReductionMode": controls.draft.NoiseReductionModeEnum.HighQuality,
            "Sharpness": float(os.getenv("CAMERA_SHARPNESS", "1.4")),
            "Contrast": float(os.getenv("CAMERA_CONTRAST", "1.1")),
            "Saturation": float(os.getenv("CAMERA_SATURATION", "1.05")),
        },
    )
)
camera.start()  # keep running so each capture is quick (auto-exposure already settled)
lock = threading.Lock()

# White balance. The OV5647's own auto white balance follows the room's light fine but always lands too green-blue
# (measured: red/green 0.82, blue/green 0.90 on white walls), so skin looks cold. We keep its auto white balance and
# lift red and blue by a fixed amount afterwards. A self-adjusting loop was tried first and drifted orange, so this
# stays a fixed, predictable correction. Set both to 1.0 to see the camera's own colours.
RED_GAIN = float(os.getenv("CAMERA_RED_GAIN", "1.18"))
BLUE_GAIN = float(os.getenv("CAMERA_BLUE_GAIN", "1.08"))
_levels = np.arange(256, dtype=np.float32)
RED_LUT = np.clip(_levels * RED_GAIN, 0, 255).astype(np.uint8)
BLUE_LUT = np.clip(_levels * BLUE_GAIN, 0, 255).astype(np.uint8)


def balance(frame) -> None:
    """Applies the colour correction in place (frame is B, G, R). A lookup table keeps it to a few ms on a Pi 4."""
    if RED_GAIN != 1.0:
        frame[..., 2] = RED_LUT[frame[..., 2]]
    if BLUE_GAIN != 1.0:
        frame[..., 0] = BLUE_LUT[frame[..., 0]]

# While the kiosk is polling, a background thread keeps the newest frame encoded, so /capture answers at once
# with a photo at most MAX_AGE old. After IDLE seconds without requests it stops, so an idle Pi stays cool.
IDLE = 10.0
MAX_AGE = 0.2
latest: tuple[float, bytes] | None = None
last_request = 0.0


def encode_frame() -> bytes:
    with lock:  # one capture at a time
        frame = camera.capture_array()  # RGB888 is laid out B, G, R in memory
    balance(frame)
    return simplejpeg.encode_jpeg(frame, quality=QUALITY, colorspace="BGR", colorsubsampling="420")


def keep_fresh() -> None:
    global latest
    while True:
        if time.monotonic() - last_request > IDLE:
            time.sleep(0.05)
            continue
        try:
            latest = (time.monotonic(), encode_frame())
            time.sleep(0.03)  # ~20 fresh frames a second: smooth enough for the live view, leaves CPU spare
        except Exception as error:  # keep the thread alive; requests fall back to a direct capture
            print(f"background capture failed: {error}", flush=True)
            time.sleep(0.5)


def capture_jpeg() -> bytes:
    global last_request
    last_request = time.monotonic()
    cached = latest
    if cached and time.monotonic() - cached[0] < MAX_AGE:
        return cached[1]
    return encode_frame()  # first request after idle: take one now


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"  # keep-alive: the app reuses one connection instead of reconnecting per photo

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
        if path == "/stream":
            return self._stream()
        if path == "/events":
            return self._send(200, json.dumps(recorder.list_events(200)).encode(), "application/json")
        if path == "/recordings":
            return self._send(200, json.dumps(recorder.list_recordings()).encode(), "application/json")
        if path.startswith("/media/"):
            parts = path.split("/")
            file = recorder.media_path(parts[2], parts[3]) if len(parts) == 4 and parts[2] in ("events", "recordings") else None
            return self._file(file) if file else self._send(404, b"not found\n", "text/plain")
        self._send(404, b"not found\n", "text/plain")

    def _file(self, file) -> None:
        """Sends a photo or clip, honouring a Range header so browsers can seek in videos."""
        size = file.stat().st_size
        start, end = 0, size - 1
        match = re.match(r"bytes=(\d*)-(\d*)$", self.headers.get("Range", ""))
        if match and (match[1] or match[2]):
            start = int(match[1]) if match[1] else max(0, size - int(match[2]))
            end = min(int(match[2]), size - 1) if match[1] and match[2] else end
            if start > end:
                return self._send(416, b"", "text/plain")
        self.send_response(206 if match else 200)
        self.send_header("Content-Type", "video/mp4" if file.suffix == ".mp4" else "image/jpeg")
        self.send_header("Content-Length", str(end - start + 1))
        self.send_header("Accept-Ranges", "bytes")
        if match:
            self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
        self.end_headers()
        with file.open("rb") as handle:
            handle.seek(start)
            left = end - start + 1
            while left > 0:
                chunk = handle.read(min(left, 1 << 16))
                if not chunk:
                    break
                self.wfile.write(chunk)
                left -= len(chunk)

    def _stream(self) -> None:
        """MJPEG live view (multipart/x-mixed-replace): sends each new cached frame until the viewer disconnects."""
        self.send_response(200)
        self.send_header("Content-Type", "multipart/x-mixed-replace; boundary=frame")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Connection", "close")
        self.end_headers()
        self.close_connection = True
        sent = None
        try:
            while True:
                jpeg = capture_jpeg()
                if jpeg is not sent:
                    self.wfile.write(b"--frame\r\nContent-Type: image/jpeg\r\nContent-Length: %d\r\n\r\n" % len(jpeg))
                    self.wfile.write(jpeg + b"\r\n")
                    sent = jpeg
                time.sleep(0.02)
        except (BrokenPipeError, ConnectionResetError):
            pass  # viewer closed the page

    def log_message(self, fmt: str, *args) -> None:
        print(f"{self.address_string()} {fmt % args}", flush=True)


if __name__ == "__main__":
    threading.Thread(target=keep_fresh, daemon=True).start()
    if os.getenv("RECORD", "1") == "1":
        recorder.start(camera, lock, encode_frame)
    print(f"Kiosk camera on http://0.0.0.0:{PORT}/capture ({WIDTH}x{HEIGHT})", flush=True)
    ThreadingHTTPServer(("0.0.0.0", PORT), Handler).serve_forever()
