"""Object detection, QR reading and face embeddings for the camera borrowing kiosk.

POST /detect with a raw JPEG/PNG body (Content-Type: image/*). Returns the YOLO detections
(class, confidence, box as 0-1 fractions of the image) and any QR codes found in the frame.
POST /faces with the same kind of body returns each face's box and 128-number embedding
(see faces.py); with ?redact=1 it also returns the photo with every face pixelated, which is
the copy the app stores. Nothing here touches the database or keeps images.
"""

from __future__ import annotations

import base64
import os

import cv2
import numpy as np
from fastapi import FastAPI, HTTPException, Request
from ultralytics import YOLO

from faces import MODEL_ID as FACE_MODEL_ID
from faces import FaceEngine, FaceModelsMissing

MODEL_NAME = os.getenv("YOLO_MODEL", "yolo26n.pt")
MIN_CONFIDENCE = float(os.getenv("YOLO_MIN_CONFIDENCE", "0.35"))
MAX_BYTES = 8_000_000

app = FastAPI(title="asset-vision kiosk detector")
model = YOLO(MODEL_NAME)
qr_detector = cv2.QRCodeDetector()

try:
    face_engine: FaceEngine | None = FaceEngine()
    face_error = None
except FaceModelsMissing as error:  # /detect keeps working without the face models
    face_engine, face_error = None, str(error)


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


async def read_image(request: Request) -> np.ndarray:
    data = await request.body()
    if not data:
        raise HTTPException(status_code=400, detail="Empty body")
    if len(data) > MAX_BYTES:
        raise HTTPException(status_code=413, detail="Image too large (max 8 MB)")
    return decode_image(data)


@app.get("/health")
def health() -> dict:
    return {
        "ok": True,
        "model": MODEL_NAME,
        "classes": len(model.names),
        "faces": face_engine is not None,
        "face_model": FACE_MODEL_ID if face_engine else None,
        "face_error": face_error,
    }


@app.post("/faces")
async def faces(request: Request, redact: bool = False) -> dict:
    if face_engine is None:
        raise HTTPException(status_code=503, detail=face_error or "Face models are not loaded")
    image = await read_image(request)
    height, width = image.shape[:2]
    found, pixelated = face_engine.analyze(image)
    body: dict = {"model": FACE_MODEL_ID, "width": width, "height": height, "faces": found}
    if redact:
        ok, jpeg = cv2.imencode(".jpg", pixelated, [cv2.IMWRITE_JPEG_QUALITY, 85])
        body["redacted_jpeg"] = base64.b64encode(jpeg.tobytes()).decode("ascii") if ok else None
    return body


@app.post("/detect")
async def detect(request: Request) -> dict:
    image = await read_image(request)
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
