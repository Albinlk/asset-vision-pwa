"""Dashcam-style loop recording and event photos for the kiosk camera (used by capture_server.py).

- Loop recording: the camera's second ("lores") stream is H.264-encoded by the Pi's hardware encoder into short MP4
  clips. Before each new clip, the oldest clips are deleted until the folder is under REC_MAX_GB.
- Events: a few times a second the lores picture is compared with the previous one. When movement starts, a photo is
  saved (tagged "person" if the vision service sees one). When movement stops and the scene differs from how it looked
  before, a second photo is saved ("changed": something taken or put down).
"""

from __future__ import annotations

import json
import os
import re
import threading
import time
import urllib.request
from datetime import datetime
from pathlib import Path

import numpy as np
from picamera2.encoders import H264Encoder
from picamera2.outputs import PyavOutput

DATA = Path(os.getenv("CAMERA_DATA_DIR", Path.home() / "kiosk-camera-data"))
REC_DIR = DATA / "recordings"
EVENT_DIR = DATA / "events"
REC_SIZE = (int(os.getenv("REC_WIDTH", "1280")), int(os.getenv("REC_HEIGHT", "960")))
REC_BITRATE = int(os.getenv("REC_BITRATE", "1500000"))  # ~0.7 GB an hour
REC_SEGMENT_S = int(os.getenv("REC_SEGMENT_SECONDS", "300"))
REC_MAX_BYTES = float(os.getenv("REC_MAX_GB", "6")) * 1e9
MIN_FREE_BYTES = 1e9  # never fill the SD card, whatever REC_MAX_GB says
EVENT_MAX = int(os.getenv("EVENT_MAX", "1000"))
VISION_URL = os.getenv("VISION_SERVICE_URL", "http://127.0.0.1:8020")
# Share of pixels (of a small grey copy) that must change: MOTION between two looks, SCENE_CHANGE before vs after.
MOTION = float(os.getenv("EVENT_MOTION", "0.02"))
SCENE_CHANGE = float(os.getenv("EVENT_SCENE_CHANGE", "0.03"))
EVENT_COOLDOWN_S = float(os.getenv("EVENT_COOLDOWN_SECONDS", "30"))  # at most one "someone moved" photo per window
SAFE_NAME = re.compile(r"^[\w.-]+\.(jpg|mp4)$")


def rec_files() -> list[Path]:
    return sorted(REC_DIR.glob("*.mp4"))


def prune_recordings(keep: Path | None = None) -> None:
    files = rec_files()
    total = sum(f.stat().st_size for f in files)
    for f in files:
        free = os.statvfs(DATA).f_bavail * os.statvfs(DATA).f_frsize
        if total <= REC_MAX_BYTES and free >= MIN_FREE_BYTES:
            break
        if f == keep:
            continue
        total -= f.stat().st_size
        f.unlink(missing_ok=True)


def record_loop(camera) -> None:
    """One encoder on the lores stream; a new clip every REC_SEGMENT_S seconds, oldest clips deleted first."""
    encoder = H264Encoder(bitrate=REC_BITRATE, repeat=True, iperiod=30)
    while True:
        path = REC_DIR / f"{datetime.now():%Y-%m-%d_%H-%M-%S}.mp4"
        prune_recordings()
        try:
            # Fragmented MP4: a clip cut short by a power loss or restart still plays up to the cut (and while recording).
            output = PyavOutput(str(path), options={"movflags": "frag_keyframe+empty_moov+default_base_moof"})
            camera.start_encoder(encoder, output, name="lores")
            time.sleep(REC_SEGMENT_S)
            camera.stop_encoder(encoder)
        except Exception as error:  # keep recording alive through a bad clip
            print(f"recording failed: {error}", flush=True)
            time.sleep(5)


def grey_small(camera, lock) -> np.ndarray:
    with lock:
        yuv = camera.capture_array("lores")
    return yuv[: REC_SIZE[1] : 8, : REC_SIZE[0] : 8].astype(np.int16)  # Y plane, 1/8 size


def changed_share(a: np.ndarray, b: np.ndarray) -> float:
    return float((np.abs(a - b) > 25).mean())


def detect_labels(jpeg: bytes) -> list[str]:
    try:
        request = urllib.request.Request(f"{VISION_URL}/detect", data=jpeg, headers={"Content-Type": "image/jpeg"})
        with urllib.request.urlopen(request, timeout=10) as response:
            body = json.load(response)
        return sorted({d["label"] for d in body.get("detections", [])})
    except Exception:
        return []  # vision service down: still keep the photo


def save_event(kind: str, jpeg: bytes) -> None:
    labels = detect_labels(jpeg)
    if kind == "motion" and "person" in labels:
        kind = "person"
    if kind == "changed" and "person" in labels:
        return  # someone is still in view, so the difference is them; the item check waits until they leave
    stamp = datetime.now()
    name = f"{stamp:%Y-%m-%d_%H-%M-%S}_{kind}"
    (EVENT_DIR / f"{name}.jpg").write_bytes(jpeg)
    (EVENT_DIR / f"{name}.json").write_text(json.dumps({"time": stamp.isoformat(timespec="seconds"), "kind": kind, "labels": labels}))
    for old in sorted(EVENT_DIR.glob("*.jpg"))[:-EVENT_MAX]:
        old.unlink(missing_ok=True)
        old.with_suffix(".json").unlink(missing_ok=True)
    print(f"event {name} {labels}", flush=True)


def watch_loop(camera, lock, photo) -> None:
    """photo() returns a colour-corrected JPEG of the main stream."""
    previous = grey_small(camera, lock)
    before = previous  # how the scene looked before the current movement
    moving_since = still_since = last_motion_photo = 0.0
    while True:
        time.sleep(0.3)
        try:
            now = grey_small(camera, lock)
            moving = changed_share(now, previous) > MOTION
            previous = now
            t = time.monotonic()
            if moving:
                still_since = 0.0
                if not moving_since:
                    moving_since = t
                    if t - last_motion_photo > EVENT_COOLDOWN_S:
                        last_motion_photo = t
                        save_event("motion", photo())
            elif moving_since:
                still_since = still_since or t
                if t - still_since > 2:  # settled for 2 s: did anything stay changed?
                    if changed_share(now, before) > SCENE_CHANGE:
                        save_event("changed", photo())
                    before = now
                    moving_since = 0.0
            else:
                before = now  # follow slow light changes while nothing moves
        except Exception as error:
            print(f"event watch failed: {error}", flush=True)
            time.sleep(2)


def list_events(limit: int) -> list[dict]:
    out = []
    for meta in sorted(EVENT_DIR.glob("*.json"), reverse=True)[:limit]:
        try:
            out.append({**json.loads(meta.read_text()), "photo": meta.with_suffix(".jpg").name})
        except (OSError, ValueError):
            continue
    return out


def list_recordings() -> list[dict]:
    files = rec_files()
    return [
        {"name": f.name, "bytes": f.stat().st_size, "recording": f == files[-1]}
        for f in reversed(files)
    ]


def media_path(kind: str, name: str) -> Path | None:
    """Only plain file names inside our own folders: no paths, no other file types."""
    if not SAFE_NAME.match(name):
        return None
    path = (EVENT_DIR if kind == "events" else REC_DIR) / name
    return path if path.is_file() else None


def start(camera, lock, photo) -> None:
    REC_DIR.mkdir(parents=True, exist_ok=True)
    EVENT_DIR.mkdir(parents=True, exist_ok=True)
    threading.Thread(target=record_loop, args=(camera,), daemon=True).start()
    threading.Thread(target=watch_loop, args=(camera, lock, photo), daemon=True).start()


if __name__ == "__main__":  # self-check of the pure helpers (no camera needed)
    a = np.zeros((10, 10), np.int16)
    b = a.copy()
    b[:5] = 100
    assert changed_share(a, a) == 0 and changed_share(a, b) == 0.5
    assert SAFE_NAME.match("2026-12-20_10-00-00.mp4") and not SAFE_NAME.match("../x.mp4") and not SAFE_NAME.match("a.py")
    print("recorder self-check ok")
