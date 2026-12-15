import { ApiError, GoogleGenAI, type Part } from "@google/genai";
import { NextResponse } from "next/server";
import { z } from "zod";
import { isSupabaseConfigured, SUPABASE_NOT_CONFIGURED } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

/** The one place the Gemini model id lives. */
export const GEMINI_MODEL = "gemini-3.8-flash";

/** Two max-size images plus JSON overhead. */
export const MAX_REQUEST_BYTES = 21_000_000;

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export function errorResponse(error: unknown) {
  if (error instanceof HttpError) return NextResponse.json({ error: error.message }, { status: error.status });
  console.error("[ai] unexpected error", error);
  return NextResponse.json({ error: "Unexpected server error" }, { status: 500 });
}

/** Reads and validates a JSON body, rejecting oversized or malformed payloads. */
export async function parseJsonBody<T>(request: Request, schema: z.ZodType<T>): Promise<T> {
  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > MAX_REQUEST_BYTES) throw new HttpError(413, "Payload too large (max ~20 MB)");

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new HttpError(400, "Request body must be valid JSON");
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const tooLarge = issue.code === "too_big";
    throw new HttpError(tooLarge ? 413 : 400, `${issue.path.join(".") || "body"}: ${issue.message}`);
  }
  return parsed.data;
}

/** Server-side auth check for API routes. 401 when signed out; 403 when adminOnly and not an admin. */
export async function requireUser({ adminOnly = false } = {}) {
  if (!isSupabaseConfigured) throw new HttpError(500, SUPABASE_NOT_CONFIGURED);

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new HttpError(401, "Not signed in");

  if (adminOnly) {
    const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
    if (profile?.role !== "admin") throw new HttpError(403, "Admins only");
  }
  return user;
}

function getGemini() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new HttpError(500, "GEMINI_API_KEY is not configured on the server");
  return new GoogleGenAI({ apiKey });
}

/**
 * Sends prompt + images to Gemini with a strict JSON response schema derived from the Zod schema,
 * then validates the reply with that same Zod schema before anything reaches the client.
 */
export async function generateStructured<T>(
  schema: z.ZodType<T>,
  prompt: string,
  images: { data: string; mimeType: string }[],
): Promise<T> {
  const ai = getGemini();
  const responseJsonSchema = z.toJSONSchema(schema);
  delete responseJsonSchema.$schema; // meta key Gemini doesn't need

  const parts: Part[] = [{ text: prompt }, ...images.map((image) => ({ inlineData: image }))];

  let text: string | undefined;
  try {
    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: [{ role: "user", parts }],
      config: { responseMimeType: "application/json", responseJsonSchema, temperature: 0.2 },
    });
    text = response.text;
  } catch (error) {
    if (error instanceof ApiError) {
      console.error("[ai] Gemini API error", error.status, error.message);
      if (error.status === 400) throw new HttpError(422, "The image could not be processed. Try another photo.");
      if (error.status === 401 || error.status === 403) throw new HttpError(500, "Gemini rejected the API key");
      if (error.status === 429) throw new HttpError(429, "AI rate limit reached. Try again shortly.");
    } else {
      console.error("[ai] Gemini request failed", error);
    }
    throw new HttpError(502, "The AI service is unavailable. Try again.");
  }

  if (!text) throw new HttpError(502, "The AI returned an empty response");

  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new HttpError(502, "The AI returned malformed JSON");
  }

  const result = schema.safeParse(json);
  if (!result.success) {
    console.error("[ai] response failed validation", result.error.issues);
    throw new HttpError(502, "The AI response did not match the expected format");
  }
  return result.data;
}
