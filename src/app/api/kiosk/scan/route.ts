import { NextResponse } from "next/server";
import { errorResponse, HttpError, requireUser } from "@/lib/ai/gemini";
import { ASSET_IMAGES_BUCKET } from "@/lib/assets/images";
import { findScanCandidates, redactFinancials } from "@/lib/data/assets";
import { findOpenLoan } from "@/lib/data/loans";
import { categoryForLabel, checkCategory, pickItem, type CategoryCheck, type Detection } from "@/lib/kiosk/labels";
import { captureFromCamera, detectObjects, MAX_FRAME_BYTES, type Frame } from "@/lib/kiosk/server";
import { matchScannedAsset, parseScanValue } from "@/lib/scan";
import { requireProfile } from "@/lib/supabase/auth-helpers";
import type { Asset, AssetCategory, Loan } from "@/types/asset";

export const maxDuration = 30;

export type KioskCandidate = Pick<Asset, "id" | "asset_tag" | "name" | "category" | "location" | "status" | "condition" | "assigned_to">;

export interface KioskScanResponse {
  source: "camera" | "webcam";
  /** The frame as a data URL, for the preview with boxes drawn over it. */
  image: string;
  /** Public URL of the stored frame; set only when an asset (or candidates) was found, so a loan can link it. */
  captureUrl: string | null;
  model: string;
  width: number;
  height: number;
  detections: Detection[];
  qrCodes: string[];
  item: (Detection & { category: AssetCategory | null }) | null;
  asset: Asset | null;
  openLoan: Loan | null;
  categoryCheck: CategoryCheck | null;
  /** When no QR tag was read: Available assets in the detected item's category to pick from. */
  candidates: KioskCandidate[];
}

const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

async function readFrame(request: Request): Promise<{ frame: Frame; source: KioskScanResponse["source"] }> {
  const type = request.headers.get("content-type")?.split(";")[0].trim() ?? "";
  if (!type.startsWith("image/")) return { frame: await captureFromCamera(), source: "camera" };

  if (!IMAGE_TYPES.has(type)) throw new HttpError(415, "Send a JPEG, PNG or WebP frame");
  if (Number(request.headers.get("content-length") ?? 0) > MAX_FRAME_BYTES) throw new HttpError(413, "Frame too large (max 8 MB)");
  const bytes = await request.arrayBuffer();
  if (bytes.byteLength === 0) throw new HttpError(400, "Empty frame");
  if (bytes.byteLength > MAX_FRAME_BYTES) throw new HttpError(413, "Frame too large (max 8 MB)");
  return { frame: { bytes, mimeType: type }, source: "webcam" };
}

/**
 * One kiosk scan: frame (from the kiosk camera, or a webcam frame in the body) -> YOLO + QR -> the asset it shows.
 * Read-only apart from storing the frame; the loan itself is written by a server action after a person confirms.
 */
export async function POST(request: Request) {
  try {
    await requireUser();
    const { supabase, isAdmin } = await requireProfile();
    const { frame, source } = await readFrame(request);
    const vision = await detectObjects(frame);

    let asset: Asset | null = null;
    for (const code of vision.qr_codes) {
      const { assets } = await findScanCandidates(parseScanValue(code));
      asset = matchScannedAsset(assets, code);
      if (asset) break;
    }

    const picked = pickItem(vision.detections);
    const item = picked ? { ...picked, category: categoryForLabel(picked.label) } : null;

    let candidates: KioskCandidate[] = [];
    if (!asset && item?.category) {
      const { data, error } = await supabase
        .from("assets")
        .select("id, asset_tag, name, category, location, status, condition, assigned_to")
        .eq("category", item.category)
        .eq("status", "Available")
        .order("asset_tag")
        .limit(25);
      if (error) throw new Error(error.message);
      candidates = data as KioskCandidate[];
    }

    let captureUrl: string | null = null;
    if (asset || candidates.length) {
      const extension = frame.mimeType === "image/png" ? "png" : frame.mimeType === "image/webp" ? "webp" : "jpg";
      const path = `kiosk/${new Date().toISOString().slice(0, 7)}/${crypto.randomUUID()}.${extension}`;
      const { error } = await supabase.storage
        .from(ASSET_IMAGES_BUCKET)
        .upload(path, frame.bytes, { contentType: frame.mimeType, upsert: false });
      if (error) console.error("[kiosk] frame upload failed", error.message);
      else captureUrl = supabase.storage.from(ASSET_IMAGES_BUCKET).getPublicUrl(path).data.publicUrl;
    }

    const body: KioskScanResponse = {
      source,
      image: `data:${frame.mimeType};base64,${Buffer.from(frame.bytes).toString("base64")}`,
      captureUrl,
      model: vision.model,
      width: vision.width,
      height: vision.height,
      detections: vision.detections,
      qrCodes: vision.qr_codes,
      item,
      asset: asset ? redactFinancials(asset, isAdmin) : null,
      openLoan: asset ? await findOpenLoan(supabase, asset.id) : null,
      categoryCheck: asset ? checkCategory(asset.category, vision.detections) : null,
      candidates,
    };
    return NextResponse.json(body);
  } catch (error) {
    return errorResponse(error);
  }
}
