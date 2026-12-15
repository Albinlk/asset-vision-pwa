import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, generateStructured, parseJsonBody, requireUser } from "@/lib/ai/gemini";
import { base64ImageSchema, imageMimeTypeSchema } from "@/lib/ai/image-input";
import { AI_CONDITIONS, ASSET_CATEGORIES, batchAiExtractionSchema } from "@/lib/validations/asset";

export const maxDuration = 60;

const requestSchema = z.object({
  imageBase64: base64ImageSchema,
  mimeType: imageMimeTypeSchema,
});

const PROMPT = `You are an expert physical asset and inventory auditor. The photo shows a wide scene such as a desk, room, server rack or storage shelf.

List every distinct physical asset worth tracking in an asset register (equipment, furniture, tools, appliances, AV gear). Skip consumables, cables, papers and decorations. Count identical items separately (three identical monitors are three entries).

For each item return:
- name: concise and specific, e.g. "Dell UltraSharp 27 Monitor".
- category: exactly one of ${ASSET_CATEGORIES.map((c) => `"${c}"`).join(", ")}.
- brand: visible or confidently recognisable brand, otherwise null.
- condition: one of ${AI_CONDITIONS.join(", ")}, judged from visible wear.
- notes: one sentence with position in the scene and notable traits.
- confidence: integer 0-100.

Return JSON only, following the response schema. If no assets are visible, return {"items": []}.`;

export async function POST(request: Request) {
  try {
    await requireUser({ adminOnly: true });
    const { imageBase64, mimeType } = await parseJsonBody(request, requestSchema);
    const result = await generateStructured(batchAiExtractionSchema, PROMPT, [{ data: imageBase64, mimeType }]);
    return NextResponse.json(result);
  } catch (error) {
    return errorResponse(error);
  }
}
