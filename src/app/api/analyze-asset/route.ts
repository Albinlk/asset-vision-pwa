import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, generateStructured, parseJsonBody, requireUser } from "@/lib/ai/gemini";
import { base64ImageSchema, imageMimeTypeSchema } from "@/lib/ai/image-input";
import { AI_CONDITIONS, AI_VERIFIABLE_FIELDS, ASSET_CATEGORIES, aiExtractionSchema } from "@/lib/validations/asset";

export const maxDuration = 60;

const requestSchema = z
  .object({
    itemImageBase64: base64ImageSchema,
    itemMimeType: imageMimeTypeSchema,
    labelImageBase64: base64ImageSchema.optional(),
    labelMimeType: imageMimeTypeSchema.optional(),
  })
  .refine((body) => !body.labelImageBase64 || body.labelMimeType, {
    message: "labelMimeType is required when labelImageBase64 is sent",
    path: ["labelMimeType"],
  });

const PROMPT = `You are an expert physical asset and inventory auditor creating a register entry.

Image 1 is the overall photo of ONE item. From it identify the object type, brand, model family, colour and physical wear.
{LABEL}
Return JSON only, following the response schema:
- name: concise and specific, e.g. "Lenovo ThinkPad X1 Carbon Gen 11" or "Herman Miller Aeron Chair".
- category: exactly one of ${ASSET_CATEGORIES.map((c) => `"${c}"`).join(", ")}.
- brand, model, serial_number, barcode, asset_tag: the exact text you can read, otherwise null. Never invent serial numbers, barcodes or asset tags.
- condition: one of ${AI_CONDITIONS.join(", ")}, judged from visible wear.
- notes: 1-2 sentences on physical traits, ports, accessories or cosmetic wear.
- confidence: integer 0-100 for the whole extraction.
- fields_to_verify: keys from ${AI_VERIFIABLE_FIELDS.join(", ")} whose values were blurry, partly hidden or inferred rather than read.`;

const LABEL_SECTION = `Image 2 is a close-up of the item's label or sticker. Perform high-precision OCR on it: serial numbers (S/N, SN), model codes (P/N, MTM, Model), barcode digits and any existing company asset tag. Prefer label text over guesses from image 1. Watch for confusable characters (0/O, 1/I/l, 5/S, 8/B) and list a field in fields_to_verify if unsure.`;

export async function POST(request: Request) {
  try {
    await requireUser();
    const body = await parseJsonBody(request, requestSchema);

    const images = [{ data: body.itemImageBase64, mimeType: body.itemMimeType }];
    if (body.labelImageBase64 && body.labelMimeType) {
      images.push({ data: body.labelImageBase64, mimeType: body.labelMimeType });
    }

    const prompt = PROMPT.replace("{LABEL}", images.length > 1 ? LABEL_SECTION : "No label photo was provided.");
    const result = await generateStructured(aiExtractionSchema, prompt, images);
    return NextResponse.json(result);
  } catch (error) {
    return errorResponse(error);
  }
}
