# Kiosk camera: Raspberry Pi Zero W + Camera Module rev 1.3

The Pi only takes photos. When the kiosk page asks for a scan, the app's server fetches
`http://<pi>:8080/capture` and sends the JPEG to the vision service on your laptop.

## Parts

- Raspberry Pi Zero W, 5 V micro-USB power supply, microSD card (8 GB+)
- Camera Module rev 1.3 (OV5647, 5 MP)
- **Pi Zero camera cable (22-pin to 15-pin)**. The Zero's socket is narrower; the camera's own cable won't fit.

## 1. Flash the SD card

In Raspberry Pi Imager choose **Raspberry Pi Zero**, **Raspberry Pi OS Lite (32-bit)**, then in
the settings set the hostname (e.g. `kiosk-cam`), user `pi`, your Wi-Fi and **enable SSH**.

## 2. Connect the camera

Power off. Lift the plastic latch on the Zero's camera socket, slide the narrow end of the cable
in with the contacts facing the board, press the latch down. Do the same on the camera
(contacts facing the camera's PCB).

## 3. Test the camera

```bash
ssh pi@kiosk-cam.local
rpicam-still -o test.jpg      # on older images: libcamera-still -o test.jpg
```

If it says no cameras are available, check the cable direction and that
`camera_auto_detect=1` is in `/boot/firmware/config.txt`.

## 4. Install the capture server

From the project folder on your laptop:

```powershell
scp -r camera-pi pi@kiosk-cam.local:/home/pi/kiosk-camera
```

On the Pi:

```bash
sudo apt install -y python3-picamera2      # usually already installed
python3 /home/pi/kiosk-camera/capture_server.py   # Ctrl+C after testing
sudo cp /home/pi/kiosk-camera/kiosk-camera.service /etc/systemd/system/
sudo systemctl enable --now kiosk-camera
```

Open `http://kiosk-cam.local:8080/capture` in a browser on the laptop: you should see a photo.

## 5. Point the app at it

In `asset-vision-pwa/.env.local`:

```
CAMERA_URL=http://kiosk-cam.local:8080/capture
```

If `.local` names don't resolve on Windows, use the Pi's IP address instead (shown by `hostname -I`
on the Pi, or in your router). Restart `npm run dev` after editing `.env.local`.

## Options

| Variable | Default | Meaning |
| --- | --- | --- |
| `CAMERA_PORT` | `8080` | Port to listen on |
| `CAMERA_WIDTH` / `CAMERA_HEIGHT` | `1296` / `972` | Photo size. 2592x1944 is full 5 MP but slower on a Zero |
| `CAMERA_JPEG_QUALITY` | `85` | JPEG quality |
| `CAMERA_FPS` | `30` | Stream rate; also caps exposure time (less motion blur) |
| `CAMERA_ROTATE` | `0` | Set `180` if the camera is mounted upside down |
| `CAMERA_SHARPNESS` / `CAMERA_CONTRAST` / `CAMERA_SATURATION` | `1.4` / `1.1` / `1.05` | Image tuning (1.0 = camera default) |
| `CAMERA_RED_GAIN` / `CAMERA_BLUE_GAIN` | `1.18` / `1.08` | Colour correction on top of the camera's auto white balance (fixes its green-blue cast); 1.0 / 1.0 = camera's own |
| `CAMERA_KEY` | (off) | If set, requests need header `X-Camera-Key`; set the same value as `CAMERA_KEY` in `.env.local` |

## Loop recording and event photos

The camera server also records continuously (5-minute MP4 clips, hardware H.264) and saves a photo when someone moves
(tagged "person" when the vision service sees one) or when the scene stays changed after movement (an item taken or put
down). Files live in `~/kiosk-camera-data/` on the Pi; the app shows them under **Camera recordings** (admins only).

| Variable | Default | Meaning |
| --- | --- | --- |
| `RECORD` | `1` | `0` turns recording and event photos off |
| `REC_MAX_GB` | `6` | Oldest clips are deleted past this (and whenever less than 1 GB of the SD card is free) |
| `REC_WIDTH` / `REC_HEIGHT` / `REC_BITRATE` | `1280` / `960` / `1500000` | Clip size and quality (~0.7 GB an hour) |
| `REC_SEGMENT_SECONDS` | `300` | Clip length |
| `EVENT_MAX` | `1000` | Newest event photos kept |
| `EVENT_COOLDOWN_SECONDS` | `30` | At most one "movement/person" photo per window |
| `CAMERA_DATA_DIR` | `~/kiosk-camera-data` | Where clips and photos go (point it at a USB drive for more footage) |

Recording people: put up a notice that the area is on camera, and agree with your lab how long footage is kept.
## Tips for good scans

- Mount the camera about 40-60 cm from where people hold items, with even light behind the camera.
- Keep the QR sticker facing the camera. The stock model recognises the item type; the QR tag tells the app which exact asset it is.
