"""Collect training photos for one item type from the kiosk camera.

    .venv\\Scripts\\python capture_training.py "router box"
    .venv\\Scripts\\python capture_training.py "sensor kit" --seconds 45

A preview window opens with a 3-second countdown, then frames are saved to
dataset/raw/<item>/ while you slowly turn the item in front of the camera (front, back, sides,
tilted, near and far, in and out of your hand). Blurry frames are skipped. Press Q to stop early.
Run it again for the same item to add more photos; nothing is overwritten.

Reads CAMERA_URL and CAMERA_KEY from ../.env.local, the same values the app uses.
"""

from __future__ import annotations

import argparse
import re
import time
import urllib.request
from pathlib import Path

import cv2
import numpy as np

HERE = Path(__file__).resolve().parent
ENV_FILE = HERE.parent / ".env.local"
# Variance of the Laplacian; frames below this are too blurred to teach anything. Sharp frames from the v1.3 camera
# in dim light score ~20-35, motion-blurred ones ~15-19, so the cut-off only drops the worst.
MIN_SHARPNESS = 12.0


def read_env() -> dict[str, str]:
    env = {}
    for line in ENV_FILE.read_text(encoding="utf-8").splitlines():
        if "=" in line and not line.lstrip().startswith("#"):
            key, value = line.split("=", 1)
            env[key.strip()] = value.strip()
    return env


def grab(url: str, key: str) -> np.ndarray | None:
    request = urllib.request.Request(url, headers={"X-Camera-Key": key} if key else {})
    with urllib.request.urlopen(request, timeout=5) as response:
        data = response.read()
    return cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("item", help='item type name, e.g. "router box"')
    parser.add_argument("--seconds", type=float, default=30, help="how long to record (default 30)")
    parser.add_argument("--fps", type=float, default=4, help="photos saved per second (default 4)")
    args = parser.parse_args()

    env = read_env()
    url, key = env.get("CAMERA_URL", ""), env.get("CAMERA_KEY", "")
    if not url:
        raise SystemExit(f"CAMERA_URL is not set in {ENV_FILE}")

    slug = re.sub(r"[^a-z0-9]+", "_", args.item.lower()).strip("_")
    out = HERE / "dataset" / "raw" / slug
    out.mkdir(parents=True, exist_ok=True)
    start_index = len(list(out.glob("*.jpg")))

    window = f"Training capture: {args.item}  (Q to stop)"
    saved = skipped = 0
    begin = time.monotonic() + 3  # countdown so you can pick the item up
    next_save = begin
    while True:
        frame = grab(url, key)
        if frame is None:
            continue
        now = time.monotonic()
        preview = frame.copy()
        if now < begin:
            status, colour = f"Get ready... {begin - now:.0f}", (0, 200, 255)
        else:
            left = args.seconds - (now - begin)
            if left <= 0:
                break
            status, colour = f"RECORDING {left:.0f}s  saved {saved}", (0, 0, 255)
            if now >= next_save:
                next_save = now + 1 / args.fps
                gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
                if cv2.Laplacian(gray, cv2.CV_64F).var() < MIN_SHARPNESS:
                    skipped += 1
                else:
                    cv2.imwrite(str(out / f"{slug}_{start_index + saved:04d}.jpg"), frame, [cv2.IMWRITE_JPEG_QUALITY, 95])
                    saved += 1
        cv2.putText(preview, status, (20, 50), cv2.FONT_HERSHEY_SIMPLEX, 1.4, colour, 3)
        cv2.imshow(window, preview)
        if cv2.waitKey(1) & 0xFF in (ord("q"), ord("Q")):
            break

    cv2.destroyAllWindows()
    total = len(list(out.glob("*.jpg")))
    print(f"{args.item}: saved {saved} photos ({skipped} blurry skipped). {total} in {out}")


if __name__ == "__main__":
    main()
