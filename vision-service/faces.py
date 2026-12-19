"""Face detection + face embeddings for identifying the borrower at the kiosk.

Uses two models that ship with OpenCV's model zoo, both permissively licensed:
  - YuNet (face detector, MIT)
  - SFace (face recognizer, Apache-2.0) -> a 128-number embedding per face

Only embeddings leave this module. No image or face crop is stored anywhere; matching
against enrolled people happens in the database (see match_borrower_faces in the loans migration).
"""

from __future__ import annotations

import os
import threading
from pathlib import Path

import cv2
import numpy as np

MODEL_DIR = Path(os.getenv("FACE_MODEL_DIR", Path(__file__).with_name("models")))
DETECTOR_FILE = os.getenv("FACE_DETECTOR_MODEL", "face_detection_yunet_2023mar.onnx")
RECOGNIZER_FILE = os.getenv("FACE_RECOGNIZER_MODEL", "face_recognition_sface_2021dec.onnx")
MODEL_ID = "yunet-2023mar+sface-2021dec"

# Faces smaller than this (box side in pixels) are too blurry to identify reliably.
MIN_FACE_PX = int(os.getenv("FACE_MIN_PX", "60"))
DETECT_SCORE = float(os.getenv("FACE_DETECT_SCORE", "0.8"))
MAX_FACES = 5


class FaceModelsMissing(RuntimeError):
    pass


class FaceEngine:
    def __init__(self) -> None:
        detector_path = MODEL_DIR / DETECTOR_FILE
        recognizer_path = MODEL_DIR / RECOGNIZER_FILE
        missing = [str(p) for p in (detector_path, recognizer_path) if not p.is_file()]
        if missing:
            raise FaceModelsMissing("Face model files not found: " + ", ".join(missing) + " (run download_face_models.py)")
        self._detector = cv2.FaceDetectorYN.create(str(detector_path), "", (320, 320), DETECT_SCORE, 0.3, 300)
        self._recognizer = cv2.FaceRecognizerSF.create(str(recognizer_path), "")
        # The detector keeps the input size as state, so one request at a time.
        self._lock = threading.Lock()

    def analyze(self, image: np.ndarray) -> tuple[list[dict], np.ndarray]:
        """Returns (faces large enough to identify, largest first) and a copy of the image with every face pixelated."""
        height, width = image.shape[:2]
        with self._lock:
            self._detector.setInputSize((width, height))
            _, rows = self._detector.detect(image)
            if rows is None:
                return [], image.copy()

            faces = []
            for row in rows:
                x, y, w, h = (float(v) for v in row[:4])
                if min(w, h) < MIN_FACE_PX:
                    continue
                aligned = self._recognizer.alignCrop(image, row)
                embedding = self._recognizer.feature(aligned).flatten().astype(np.float64)
                norm = np.linalg.norm(embedding)
                if not norm:
                    continue
                embedding /= norm
                gray = cv2.cvtColor(aligned, cv2.COLOR_BGR2GRAY)
                faces.append(
                    {
                        "score": round(float(row[14]), 3),
                        "size_px": int(min(w, h)),
                        # Variance of the Laplacian: low means blurry. Used to reject poor enrolment photos.
                        "sharpness": round(float(cv2.Laplacian(gray, cv2.CV_64F).var()), 1),
                        "box": {
                            "x": round(max(x, 0) / width, 4),
                            "y": round(max(y, 0) / height, 4),
                            "w": round(w / width, 4),
                            "h": round(h / height, 4),
                        },
                        "embedding": [round(float(v), 6) for v in embedding],
                    }
                )

        # Largest face first: at a kiosk that is the person standing at the camera.
        faces.sort(key=lambda f: f["box"]["w"] * f["box"]["h"], reverse=True)
        return faces[:MAX_FACES], pixelate_faces(image, rows)


def pixelate_faces(image: np.ndarray, rows: np.ndarray) -> np.ndarray:
    """Pixelates every detected face (box grown by a quarter on each side) so a stored kiosk photo shows the item, not who held it."""
    out = image.copy()
    height, width = out.shape[:2]
    for row in rows:
        x, y, w, h = (float(v) for v in row[:4])
        x1, y1 = max(int(x - w * 0.25), 0), max(int(y - h * 0.35), 0)
        x2, y2 = min(int(x + w * 1.25), width), min(int(y + h * 1.25), height)
        if x2 - x1 < 2 or y2 - y1 < 2:
            continue
        region = out[y1:y2, x1:x2]
        small = cv2.resize(region, (6, 6), interpolation=cv2.INTER_AREA)
        out[y1:y2, x1:x2] = cv2.resize(small, (x2 - x1, y2 - y1), interpolation=cv2.INTER_NEAREST)
    return out
