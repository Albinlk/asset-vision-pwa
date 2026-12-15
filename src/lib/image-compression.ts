import imageCompression from "browser-image-compression";

export interface CompressedImage {
  /** Compressed JPEG for Supabase Storage upload */
  file: File;
  /** Raw base64 (no data: prefix) for Gemini inlineData */
  base64: string;
  mimeType: string;
}

/** Client-only: compress a photo to max 1500px wide, ~0.8 JPEG quality. */
export async function compressImage(input: File | Blob, fileName = "photo.jpg"): Promise<CompressedImage> {
  const source = input instanceof File ? input : new File([input], fileName, { type: input.type || "image/jpeg" });

  const file = await imageCompression(source, {
    maxWidthOrHeight: 1500, // shortcut: caps the long edge, not width only; fine for photos
    initialQuality: 0.8,
    fileType: "image/jpeg",
    useWebWorker: true,
  });

  const dataUrl = await imageCompression.getDataUrlFromFile(file);
  const base64 = dataUrl.slice(dataUrl.indexOf(",") + 1);

  const named = new File([file], source.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" });
  return { file: named, base64, mimeType: "image/jpeg" };
}
