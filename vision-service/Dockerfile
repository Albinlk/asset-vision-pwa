FROM python:3.12-slim

# OpenCV (pulled in by ultralytics) needs these shared libraries.
RUN apt-get update \
    && apt-get install -y --no-install-recommends libgl1 libglib2.0-0 \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY download_face_models.py .
# Download the models at build time so the container starts offline.
RUN python -c "from ultralytics import YOLO; YOLO('yolo26s.pt')" \
    && python download_face_models.py
COPY app.py faces.py ./

EXPOSE 8000
CMD ["uvicorn", "app:app", "--host", "0.0.0.0", "--port", "8000"]
