"""Object detection, QR reading and face embeddings for the camera borrowing kiosk.

POST /detect with a raw JPEG/PNG body (Content-Type: image/*). Returns the YOLO detections
(class, confidence, box as 0-1 fractions of the image) and any QR codes found in the frame.
POST /faces with the same kind of body returns each face's box and 128-number embedding
(see faces.py); with ?redact=1 it also returns the photo with every face pixelated, which is
the copy the app stores. Nothing here touches the database or keeps images.
"""

from __future__ import annotations

import asyncio
import base64
import os
import threading
from concurrent.futures import ThreadPoolExecutor

import cv2
import numpy as np
from fastapi import FastAPI, HTTPException, Request
from starlette.concurrency import run_in_threadpool
import zxingcpp
from ultralytics import YOLO

from faces import MODEL_ID as FACE_MODEL_ID
from faces import FaceEngine, FaceModelsMissing

# The small model: finds items the nano one misses (e.g. a laptop at the edge of frame) for ~70 ms more per frame.
MODEL_NAME = os.getenv("YOLO_MODEL", "yolo26s.pt")
MIN_CONFIDENCE = float(os.getenv("YOLO_MIN_CONFIDENCE", "0.35"))
MAX_BYTES = 8_000_000

app = FastAPI(title="asset-vision kiosk detector")
model = YOLO(MODEL_NAME, task="detect")  # task given so exported models (e.g. NCNN on a Pi) load too
# QR reading runs beside YOLO instead of after it.
qr_pool = ThreadPoolExecutor(max_workers=2)
yolo_lock = threading.Lock()  # an Ultralytics model is not safe to run from two threads at once


def run_yolo(image: np.ndarray):
    with yolo_lock:
        return model.predict(image, conf=MIN_CONFIDENCE, verbose=False)[0]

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
    # zxing-cpp reads small, blurred, tilted and dim stickers far more often than OpenCV's QR reader
    # (31 vs 3 of 72 degraded test frames), at the same speed.
    return sorted({r.text for r in zxingcpp.read_barcodes(image, formats=zxingcpp.BarcodeFormat.QRCode) if r.text})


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
    # Heavy work runs in a worker thread so /faces and /detect for the same frame run at the same time.
    found, pixelated = await run_in_threadpool(face_engine.analyze, image)
    body: dict = {"model": FACE_MODEL_ID, "width": width, "height": height, "faces": found}
    if redact:
        ok, jpeg = cv2.imencode(".jpg", pixelated, [cv2.IMWRITE_JPEG_QUALITY, 85])
        body["redacted_jpeg"] = base64.b64encode(jpeg.tobytes()).decode("ascii") if ok else None
    return body


@app.post("/detect")
async def detect(request: Request) -> dict:
    image = await read_image(request)
    height, width = image.shape[:2]
    qr_future = qr_pool.submit(read_qr_codes, image)
    result = await run_in_threadpool(run_yolo, image)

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
        "qr_codes": await asyncio.wrap_future(qr_future),
    }
