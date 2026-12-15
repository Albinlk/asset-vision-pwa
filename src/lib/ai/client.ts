import { compressImage, type CompressedImage } from "@/lib/image-compression";
import { aiExtractionSchema, batchAiExtractionSchema } from "@/lib/validations/asset";
import type { AIExtractionResult, BatchAIExtractionItem } from "@/types/asset";

async function postJson(url: string, body: unknown): Promise<unknown> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = await response.json().catch(() => null);
  if (!response.ok) throw new Error(json?.error ?? `AI request failed (${response.status})`);
  return json;
}

/** Browser: compress the photo(s), run single-item extraction, return the result plus the files to upload. */
export async function analyzeAssetPhotos(
  item: File,
  label: File | null,
): Promise<{ result: AIExtractionResult; item: CompressedImage; label: CompressedImage | null }> {
  const [compressedItem, compressedLabel] = await Promise.all([compressImage(item), label ? compressImage(label) : null]);
  const json = await postJson("/api/analyze-asset", {
    itemImageBase64: compressedItem.base64,
    itemMimeType: compressedItem.mimeType,
    labelImageBase64: compressedLabel?.base64,
    labelMimeType: compressedLabel?.mimeType,
  });
  return { result: aiExtractionSchema.parse(json), item: compressedItem, label: compressedLabel };
}

export async function analyzeScenePhoto(scene: File): Promise<{ items: BatchAIExtractionItem[]; scene: CompressedImage }> {
  const compressed = await compressImage(scene);
  const json = await postJson("/api/analyze-batch", { imageBase64: compressed.base64, mimeType: compressed.mimeType });
  return { items: batchAiExtractionSchema.parse(json).items, scene: compressed };
}
