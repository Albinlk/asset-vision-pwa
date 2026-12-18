# Kiosk vision service

A small FastAPI service used by the **Borrow & Return** kiosk page (`/dashboard/kiosk`).
It takes one photo and returns:

- YOLO object detections (label, confidence, box as 0-1 fractions of the image)
- every QR code it can read in the frame (the app's printed asset stickers)

It never touches Supabase. The Next.js app calls it from `/api/kiosk/scan`.

> **Licence note:** this folder depends on [Ultralytics](https://www.ultralytics.com/license)
> (AGPL-3.0). It is kept as a separate service so the Next.js app stays MIT. Fine for
> education and research; for commercial use, get an Ultralytics licence or swap in an
> Apache-2.0 detector.

## Run with Docker (recommended)

```powershell
cd vision-service
docker build -t asset-vision-detector .
docker run -d --name asset-vision-detector -p 8000:8000 asset-vision-detector
curl http://127.0.0.1:8000/health
```

## Run without Docker

```powershell
cd vision-service
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
uvicorn app:app --host 127.0.0.1 --port 8000
```

## Settings (environment variables)

| Variable | Default | Meaning |
| --- | --- | --- |
| `YOLO_MODEL` | `yolo26n.pt` | Any Ultralytics model file, e.g. your own `best.pt` after custom training |
| `YOLO_MIN_CONFIDENCE` | `0.35` | Detections below this are dropped |

## API

`POST /detect` with the raw image as the body (`Content-Type: image/jpeg`).

```json
{
  "model": "yolo26n.pt",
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
