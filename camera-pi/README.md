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
| `CAMERA_KEY` | (off) | If set, requests need header `X-Camera-Key`; set the same value as `CAMERA_KEY` in `.env.local` |

## Tips for good scans

- Mount the camera about 40-60 cm from where people hold items, with even light behind the camera.
- Keep the QR sticker facing the camera. The stock model recognises the item type; the QR tag tells the app which exact asset it is.
