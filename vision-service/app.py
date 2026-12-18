"""Object detection + QR reading for the camera borrowing kiosk.

POST /detect with a raw JPEG/PNG body (Content-Type: image/*). Returns the YOLO detections
(class, confidence, box as 0-1 fractions of the image) and any QR codes found in the frame.
The Next.js app calls this from /api/kiosk/scan; nothing here touches the database.
"""

from __future__ import annotations

import os

import cv2
import numpy as np
from fastapi import FastAPI, HTTPException, Request
from ultralytics import YOLO

MODEL_NAME = os.getenv("YOLO_MODEL", "yolo26n.pt")
MIN_CONFIDENCE = float(os.getenv("YOLO_MIN_CONFIDENCE", "0.35"))
MAX_BYTES = 8_000_000

app = FastAPI(title="asset-vision kiosk detector")
model = YOLO(MODEL_NAME)
qr_detector = cv2.QRCodeDetector()


def decode_image(data: bytes) -> np.ndarray:
    image = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR)
    if image is None:
        raise HTTPException(status_code=400, detail="Body is not a decodable image")
    return image


def read_qr_codes(image: np.ndarray) -> list[str]:
    try:
        ok, values, _, _ = qr_detector.detectAndDecodeMulti(image)
    except cv2.error:
        return []
    if not ok:
        return []
    return sorted({value for value in values if value})


@app.get("/health")
def health() -> dict:
    return {"ok": True, "model": MODEL_NAME, "classes": len(model.names)}


@app.post("/detect")
async def detect(request: Request) -> dict:
    data = await request.body()
    if not data:
        raise HTTPException(status_code=400, detail="Empty body")
    if len(data) > MAX_BYTES:
        raise HTTPException(status_code=413, detail="Image too large (max 8 MB)")

    image = decode_image(data)
    height, width = image.shape[:2]
    result = model.predict(image, conf=MIN_CONFIDENCE, verbose=False)[0]

    detections = []
    for box, conf, cls in zip(result.boxes.xyxy.tolist(), result.boxes.conf.tolist(), result.boxes.cls.tolist()):
        x1, y1, x2, y2 = box
        detections.append(
            {
                "label": model.names[int(cls)],
                "confidence": round(float(conf), 3),
                "box": {
                    "x": round(x1 / width, 4),
                    "y": round(y1 / height, 4),
                    "w": round((x2 - x1) / width, 4),
                    "h": round((y2 - y1) / height, 4),
                },
            }
        )
    detections.sort(key=lambda d: d["confidence"], reverse=True)

    return {
        "model": MODEL_NAME,
        "width": width,
        "height": height,
        "detections": detections,
        "qr_codes": read_qr_codes(image),
    }
