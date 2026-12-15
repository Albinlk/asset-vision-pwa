import { z } from "zod";

// Formats Gemini accepts as inline image data.
export const IMAGE_MIME_TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"] as const;

// ~7.5 MB decoded per image. Client photos are compressed to ~1500px first, so real ones are far smaller.
export const MAX_IMAGE_BASE64_CHARS = 10_000_000;

const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

/** Accepts raw base64 or a data: URL; returns raw base64. */
export const base64ImageSchema = z
  .string()
  .transform((value) => value.replace(/^data:[^,]*,/, "").replace(/\s/g, ""))
  .pipe(
    z
      .string()
      .min(100, "Image data is empty or too small")
      .max(MAX_IMAGE_BASE64_CHARS, "Image is too large (max ~7.5 MB)")
      .refine((value) => value.length % 4 === 0 && BASE64.test(value), "Image data is not valid base64"),
  );

export const imageMimeTypeSchema = z.enum(IMAGE_MIME_TYPES, {
  error: `Unsupported image type. Use one of: ${IMAGE_MIME_TYPES.join(", ")}`,
});
