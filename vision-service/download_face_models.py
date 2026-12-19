"""Downloads the two face models into ./models and checks their SHA-256.

Pinned to exact Hugging Face revisions of OpenCV's own model repos:
  https://huggingface.co/opencv/face_detection_yunet  (MIT)
  https://huggingface.co/opencv/face_recognition_sface (Apache-2.0)
"""

from __future__ import annotations

import hashlib
import sys
import urllib.request
from pathlib import Path

MODELS = [
    (
        "face_detection_yunet_2023mar.onnx",
        "https://huggingface.co/opencv/face_detection_yunet/resolve/3cc26e7f1014a5ee5d74a42acee58bafc9d0a310/face_detection_yunet_2023mar.onnx",
        "8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4",
    ),
    (
        "face_recognition_sface_2021dec.onnx",
        "https://huggingface.co/opencv/face_recognition_sface/resolve/3d7082438a6e4551e840c9b2bb60b71e8da4b524/face_recognition_sface_2021dec.onnx",
        "0ba9fbfa01b5270c96627c4ef784da859931e02f04419c829e83484087c34e79",
    ),
]


def main() -> int:
    target = Path(__file__).with_name("models")
    target.mkdir(exist_ok=True)
    for name, url, sha256 in MODELS:
        path = target / name
        if path.is_file() and hashlib.sha256(path.read_bytes()).hexdigest() == sha256:
            print(f"ok  {name}")
            continue
        print(f"get {name}")
        data = urllib.request.urlopen(url, timeout=120).read()
        digest = hashlib.sha256(data).hexdigest()
        if digest != sha256:
            print(f"SHA-256 mismatch for {name}: {digest}", file=sys.stderr)
            return 1
        path.write_bytes(data)
    return 0


if __name__ == "__main__":
    sys.exit(main())
