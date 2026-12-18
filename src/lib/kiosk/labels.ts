// Pure (type-only imports) so scripts/*.test.mjs can run it directly.
import type { AssetCategory } from "@/types/asset";

/**
 * Which register category each detector label belongs to. Labels are the 80 COCO classes the
 * stock YOLO model knows; add your own here after custom training (see vision-service/README.md).
 */
export const LABEL_CATEGORIES: Record<string, AssetCategory> = {
  laptop: "IT Equipment",
  keyboard: "IT Equipment",
  mouse: "IT Equipment",
  "cell phone": "IT Equipment",
  tv: "Audio/Visual",
  remote: "Audio/Visual",
  chair: "Furniture",
  couch: "Furniture",
  bench: "Furniture",
  bed: "Furniture",
  "dining table": "Furniture",
  microwave: "Appliances",
  oven: "Appliances",
  toaster: "Appliances",
  refrigerator: "Appliances",
  sink: "Appliances",
  "hair drier": "Appliances",
  scissors: "Office Supplies",
  book: "Office Supplies",
  clock: "Office Supplies",
  bicycle: "Vehicles",
  car: "Vehicles",
  motorcycle: "Vehicles",
  truck: "Vehicles",
  bus: "Vehicles",
  backpack: "Other",
  handbag: "Other",
  suitcase: "Other",
  umbrella: "Other",
  bottle: "Other",
  cup: "Other",
  vase: "Other",
  "sports ball": "Other",
  "tennis racket": "Other",
};

/** Never the item being borrowed: the person holding it. */
export const IGNORED_LABELS = new Set(["person"]);

export interface Detection {
  label: string;
  confidence: number;
  /** Box as 0-1 fractions of the image. */
  box: { x: number; y: number; w: number; h: number };
}

export type CategoryCheck = "match" | "mismatch" | "unknown";

export const categoryForLabel = (label: string): AssetCategory | null => LABEL_CATEGORIES[label] ?? null;

/** The item being shown: the most confident detection that is not a person. */
export function pickItem(detections: readonly Detection[]): Detection | null {
  let best: Detection | null = null;
  for (const detection of detections) {
    if (IGNORED_LABELS.has(detection.label)) continue;
    if (!best || detection.confidence > best.confidence) best = detection;
  }
  return best;
}

/** Does what the camera sees agree with the category of the asset whose QR tag was read? */
export function checkCategory(assetCategory: AssetCategory, detections: readonly Detection[]): CategoryCheck {
  const known = detections.filter((d) => !IGNORED_LABELS.has(d.label) && categoryForLabel(d.label));
  if (!known.length) return "unknown";
  return known.some((d) => categoryForLabel(d.label) === assetCategory) ? "match" : "mismatch";
}
