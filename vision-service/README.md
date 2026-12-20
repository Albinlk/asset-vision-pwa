# Kiosk vision service

A small FastAPI service used by the **Borrow & Return** kiosk page (`/dashboard/kiosk`).
It takes one photo and returns:

- YOLO object detections (label, confidence, box as 0-1 fractions of the image)
- every QR code it can read in the frame (the app's printed asset stickers)
- on `/faces`: each face's box and a 128-number face embedding (for Face ID), and optionally the photo
  with every face pixelated

It never touches Supabase. The Next.js app calls it from `/api/kiosk/scan`.

> **Licence note:** this folder depends on [Ultralytics](https://www.ultralytics.com/license)
> (AGPL-3.0). It is kept as a separate service so the Next.js app stays MIT. Fine for
> education and research; for commercial use, get an Ultralytics licence or swap in an
> Apache-2.0 detector.

## Run with Docker (recommended)

```powershell
cd vision-service
docker build -t asset-vision-detector .
docker run -d --name asset-vision-detector -p 127.0.0.1:8020:8000 asset-vision-detector
curl http://127.0.0.1:8020/health
```

## Run without Docker

```powershell
cd vision-service
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
python download_face_models.py   # YuNet + SFace into models/, checked by SHA-256
uvicorn app:app --host 127.0.0.1 --port 8020
```

## Settings (environment variables)

| Variable | Default | Meaning |
| --- | --- | --- |
| `YOLO_MODEL` | `yolo26s.pt` | Any Ultralytics model file, e.g. your own `best.pt` after custom training |
| `YOLO_MIN_CONFIDENCE` | `0.35` | Detections below this are dropped |
| `FACE_MODEL_DIR` | `./models` | Where `download_face_models.py` put the face models |
| `FACE_MIN_PX` | `60` | Faces smaller than this (pixels) are ignored for recognition |
| `FACE_DETECT_SCORE` | `0.8` | Face detector confidence cut-off |
| `FACE_DETECT_MAX_SIDE` | `640` | Faces are found on a copy this size (longest side), then measured at full size |

If the face models are missing, `/detect` still works and `/faces` answers 503; `/health` says why.

## API

`POST /detect` with the raw image as the body (`Content-Type: image/jpeg`).

```json
{
  "model": "yolo26s.pt",
  "width": 800, "height": 600,
  "detections": [{ "label": "laptop", "confidence": 0.91, "box": { "x": 0.1, "y": 0.2, "w": 0.5, "h": 0.4 } }],
  "qr_codes": ["https://host/m/audit?asset=<uuid>"]
}
```

## Training your own classes later

The default model knows the 80 COCO classes (laptop, keyboard, mouse, cell phone, tv, chair,
book, scissors, ...). To recognise your own item types, label photos (e.g. in Label Studio
or Roboflow), train with `yolo detect train data=your.yaml model=yolo26n.pt`, and set
`YOLO_MODEL=/app/best.pt`. Then add your labels to `src/lib/kiosk/labels.ts`.

`POST /faces` (same body; add `?redact=1` for the pixelated copy):

```json
{
  "model": "yunet-2023mar+sface-2021dec",
  "width": 1280, "height": 960,
  "faces": [{ "score": 0.94, "size_px": 210, "sharpness": 812.4,
              "box": { "x": 0.4, "y": 0.2, "w": 0.16, "h": 0.22 }, "embedding": [0.0123, "... 128 numbers"] }],
  "redacted_jpeg": "<base64, only with ?redact=1>"
}
```

## Face ID (YuNet + SFace)

Face detection is OpenCV's YuNet (MIT) and face embeddings are OpenCV's SFace (Apache-2.0), both run
through OpenCV, so this part adds no AGPL code. The service keeps nothing: it returns embeddings, and
matching happens in Postgres (`match_borrower_faces`). Embeddings are unit length, so cosine similarity
is a dot product; the app preselects at 0.45 or more with a clear lead over the next person, and
suggests from 0.363 (OpenCV's published SFace threshold). Thresholds live in `src/lib/kiosk/faces.ts`.

Limits: a printed photo of an enrolled person can fool it (no liveness check), and accuracy drops with
masks, strong backlight or very low resolution. That is why a person always confirms the borrower.
