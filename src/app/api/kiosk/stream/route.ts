import { connection } from "next/server";
import { errorResponse, HttpError, requireUser } from "@/lib/ai/gemini";

/**
 * Live MJPEG view from the kiosk camera, proxied so the browser never sees CAMERA_KEY.
 * The Pi serves it at /stream next to /capture (see camera-pi/capture_server.py).
 */
export async function GET(request: Request) {
  await connection(); // a live stream: never prerender at build time
  try {
    await requireUser();
    const url = process.env.CAMERA_URL;
    if (!url) throw new HttpError(500, "CAMERA_URL is not set in .env.local");
    const key = process.env.CAMERA_KEY;

    let upstream: Response;
    try {
      upstream = await fetch(url.replace(/\/capture\/?$/, "/stream"), {
        cache: "no-store",
        headers: key ? { "X-Camera-Key": key } : undefined,
        signal: request.signal, // stop pulling from the Pi when the page closes
      });
    } catch {
      throw new HttpError(503, "The kiosk camera did not answer");
    }
    if (!upstream.ok || !upstream.body) throw new HttpError(502, `The kiosk camera returned HTTP ${upstream.status}`);

    return new Response(upstream.body, {
      headers: {
        "Content-Type": upstream.headers.get("content-type") ?? "multipart/x-mixed-replace; boundary=frame",
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
