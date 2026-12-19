import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, HttpError, requireUser } from "@/lib/ai/gemini";
import { ENROL_RULES, enrolmentProblem, FACE_MATCH, type FaceMatch } from "@/lib/kiosk/faces";
import { detectFaces, MAX_FRAME_BYTES } from "@/lib/kiosk/server";
import { requireProfile } from "@/lib/supabase/auth-helpers";

const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

export interface EnrolFaceResponse {
  samples: number;
  summary: string;
}

/**
 * Admin enrolment: one photo in, one face embedding stored. The photo itself is never saved.
 * The database refuses the insert unless the borrower's consent is recorded (see the borrower_faces migration).
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireUser({ adminOnly: true });
    const { supabase } = await requireProfile({ adminOnly: true });
    const parsedId = z.uuid().safeParse((await params).id);
    if (!parsedId.success) throw new HttpError(400, "Invalid borrower id");
    const borrowerId = parsedId.data;

    const { data: borrower, error: borrowerError } = await supabase
      .from("borrowers")
      .select("full_name, active, face_consent_at")
      .eq("id", borrowerId)
      .maybeSingle();
    if (borrowerError) throw new Error(borrowerError.message);
    if (!borrower) throw new HttpError(404, "Borrower not found");
    if (!borrower.active) throw new HttpError(409, `${borrower.full_name} is inactive`);
    if (!borrower.face_consent_at) throw new HttpError(409, `Record ${borrower.full_name}'s consent first`);

    const type = request.headers.get("content-type")?.split(";")[0].trim() ?? "";
    if (!IMAGE_TYPES.has(type)) throw new HttpError(415, "Send a JPEG, PNG or WebP photo");
    const bytes = await request.arrayBuffer();
    if (bytes.byteLength === 0) throw new HttpError(400, "Empty photo");
    if (bytes.byteLength > MAX_FRAME_BYTES) throw new HttpError(413, "Photo too large (max 8 MB)");

    const result = await detectFaces({ bytes, mimeType: type });
    const problem = enrolmentProblem(result.faces);
    if (problem) throw new HttpError(422, problem);
    const [face] = result.faces;

    // Refuse a face that already clearly belongs to someone else (wrong person in front of the camera, or a duplicate record).
    const { data: matches, error: matchError } = await supabase.rpc("match_borrower_faces", { probe: face.embedding, max_results: 3 });
    if (matchError) throw new Error(matchError.message);
    const clash = ((matches ?? []) as FaceMatch[]).find(
      (match) => match.borrower_id !== borrowerId && Number(match.similarity) >= FACE_MATCH.strong,
    );
    if (clash) throw new HttpError(409, `This face already matches ${clash.full_name}. Check you are enrolling the right person.`);

    const { error } = await supabase
      .from("face_templates")
      .insert({ borrower_id: borrowerId, embedding: face.embedding, model: result.model });
    if (error) throw new HttpError(error.code === "P0001" ? 409 : 500, error.message);

    const { count } = await supabase
      .from("face_templates")
      .select("id", { count: "exact", head: true })
      .eq("borrower_id", borrowerId);
    const samples = count ?? 0;
    const body: EnrolFaceResponse = {
      samples,
      summary: `Face sample ${samples} of up to ${ENROL_RULES.maxPerBorrower} saved for ${borrower.full_name}`,
    };
    return NextResponse.json(body);
  } catch (error) {
    return errorResponse(error);
  }
}
