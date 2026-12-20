// Server-only helpers for the camera kiosk: grab a frame from the kiosk camera and ask the vision service about it.
import { z } from "zod";
import { HttpError } from "@/lib/ai/gemini";
import type { Detection } from "@/lib/kiosk/labels";

export const MAX_FRAME_BYTES = 8_000_000;
const DEFAULT_VISION_SERVICE_URL = "http://127.0.0.1:8020";

const visionResultSchema = z.object({
  model: z.string(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  detections: z.array(
    z.object({
      label: z.string(),
      confidence: z.number().min(0).max(1),
      box: z.object({ x: z.number(), y: z.number(), w: z.number(), h: z.number() }),
    }),
  ),
  qr_codes: z.array(z.string().max(2048)).max(20),
});

export type VisionResult = z.infer<typeof visionResultSchema> & { detections: Detection[] };

export interface Frame {
  bytes: ArrayBuffer;
  mimeType: string;
}

/** GET from the kiosk camera server (same host as CAMERA_URL), with the shared key. Used for events and recordings. */
export async function cameraFetch(path: string, init: { headers?: Record<string, string>; signal?: AbortSignal } = {}) {
  const url = process.env.CAMERA_URL;
  if (!url) throw new HttpError(500, "CAMERA_URL is not set in .env.local");
  const key = process.env.CAMERA_KEY;
  try {
    return await fetch(new URL(path, url), {
      cache: "no-store",
      headers: { ...init.headers, ...(key ? { "X-Camera-Key": key } : {}) },
      signal: init.signal,
    });
  } catch {
    throw new HttpError(503, "The kiosk camera did not answer");
  }
}
/** Pulls one JPEG from the kiosk camera (Raspberry Pi or ESP32) on the local network (CAMERA_URL, e.g. http://raspberrypi.local:8080/capture). */
export async function captureFromCamera(): Promise<Frame> {
  const url = process.env.CAMERA_URL;
  if (!url) throw new HttpError(500, "CAMERA_URL is not set in .env.local. Use the webcam source, or add the camera's /capture URL.");

  let response: Response;
  try {
    const key = process.env.CAMERA_KEY;
    response = await fetch(url, {
      cache: "no-store",
      headers: key ? { "X-Camera-Key": key } : undefined,
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    throw new HttpError(503, `The kiosk camera did not answer at ${url}. Check it is powered and on the same Wi-Fi.`);
  }
  if (!response.ok) throw new HttpError(502, `The kiosk camera returned HTTP ${response.status}`);

  const bytes = await response.arrayBuffer();
  if (bytes.byteLength === 0) throw new HttpError(502, "The kiosk camera sent an empty frame");
  if (bytes.byteLength > MAX_FRAME_BYTES) throw new HttpError(502, "The kiosk camera frame is too large (max 8 MB)");
  return { bytes, mimeType: response.headers.get("content-type")?.split(";")[0] || "image/jpeg" };
}

/** Runs YOLO + QR reading on one frame via the vision service (see vision-service/). */
export async function detectObjects(frame: Frame): Promise<VisionResult> {
  const base = (process.env.VISION_SERVICE_URL || DEFAULT_VISION_SERVICE_URL).replace(/\/$/, "");

  let response: Response;
  try {
    response = await fetch(`${base}/detect`, {
      method: "POST",
      headers: { "Content-Type": frame.mimeType },
      body: frame.bytes,
      cache: "no-store",
      signal: AbortSignal.timeout(20000),
    });
  } catch {
    throw new HttpError(503, `The vision service is not running at ${base}. Start it (see vision-service/README.md).`);
  }
  if (!response.ok) {
    const detail = await response.json().then((body) => body?.detail).catch(() => null);
    throw new HttpError(502, `Vision service error: ${typeof detail === "string" ? detail : `HTTP ${response.status}`}`);
  }

  const parsed = visionResultSchema.safeParse(await response.json().catch(() => null));
  if (!parsed.success) throw new HttpError(502, "The vision service sent an unexpected reply");
  return parsed.data;
}

const faceResultSchema = z.object({
  model: z.string(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  faces: z
    .array(
      z.object({
        score: z.number(),
        size_px: z.number().int(),
        sharpness: z.number(),
        box: z.object({ x: z.number(), y: z.number(), w: z.number(), h: z.number() }),
        embedding: z.array(z.number().min(-1).max(1)).length(128),
      }),
    )
    .max(10),
  redacted_jpeg: z.string().nullable().optional(),
});

export type FaceResult = z.infer<typeof faceResultSchema>;

/**
 * Finds faces and their embeddings via the vision service (see vision-service/faces.py). With redact, it also
 * returns the frame with every face pixelated, which is the copy the kiosk stores. Nothing is kept by the service.
 */
export async function detectFaces(frame: Frame, { redact = false } = {}): Promise<FaceResult> {
  const base = (process.env.VISION_SERVICE_URL || DEFAULT_VISION_SERVICE_URL).replace(/\/$/, "");

  let response: Response;
  try {
    response = await fetch(`${base}/faces${redact ? "?redact=1" : ""}`, {
      method: "POST",
      headers: { "Content-Type": frame.mimeType },
      body: frame.bytes,
      cache: "no-store",
      signal: AbortSignal.timeout(20000),
    });
  } catch {
    throw new HttpError(503, `The vision service is not running at ${base}. Start it (see vision-service/README.md).`);
  }
  if (!response.ok) {
    const detail = await response.json().then((body) => body?.detail).catch(() => null);
    throw new HttpError(response.status === 503 ? 503 : 502, `Face service: ${typeof detail === "string" ? detail : `HTTP ${response.status}`}`);
  }

  const parsed = faceResultSchema.safeParse(await response.json().catch(() => null));
  if (!parsed.success) throw new HttpError(502, "The vision service sent an unexpected face reply");
  return parsed.data;
}
