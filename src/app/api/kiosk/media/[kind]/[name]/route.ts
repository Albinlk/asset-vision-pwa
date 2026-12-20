import { connection } from "next/server";
import { errorResponse, HttpError, requireUser } from "@/lib/ai/gemini";
import { cameraFetch } from "@/lib/kiosk/server";

const SAFE_NAME = /^[\w.-]+\.(jpg|mp4)$/;

/** An event photo or recorded clip from the kiosk camera, admin-only. Passes Range through so videos can seek. */
export async function GET(request: Request, { params }: { params: Promise<{ kind: string; name: string }> }) {
  await connection();
  try {
    await requireUser({ adminOnly: true });
    const { kind, name } = await params;
    if ((kind !== "events" && kind !== "recordings") || !SAFE_NAME.test(name)) throw new HttpError(404, "Not found");

    const range = request.headers.get("range");
    const upstream = await cameraFetch(`/media/${kind}/${name}`, {
      headers: range ? { Range: range } : {},
      signal: request.signal,
    });
    if (!upstream.ok || !upstream.body) throw new HttpError(upstream.status === 404 ? 404 : 502, "Not found on the camera");

    const headers = new Headers({ "Cache-Control": "private, max-age=3600" });
    for (const header of ["content-type", "content-length", "content-range", "accept-ranges"]) {
      const value = upstream.headers.get(header);
      if (value) headers.set(header, value);
    }
    if (new URL(request.url).searchParams.has("download")) {
      headers.set("Content-Disposition", `attachment; filename="${name}"`);
    }
    return new Response(upstream.body, { status: upstream.status, headers });
  } catch (error) {
    return errorResponse(error);
  }
}
