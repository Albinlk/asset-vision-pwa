// Pure (type-only imports) so scripts/*.test.mjs can run it directly.

/**
 * Cosine similarity thresholds for SFace embeddings (1 = same image, ~0 = unrelated).
 * OpenCV's published threshold for "same person" with SFace is 0.363.
 * - strong: preselect the borrower (they still confirm before anything is saved)
 * - possible: offer them as a suggestion to tap
 * - margin: if the runner-up is this close, never preselect (twins, look-alikes, poor light)
 */
export const FACE_MATCH = { strong: 0.45, possible: 0.363, margin: 0.08 } as const;

/** Rules for an enrolment photo: one clear, large, frontal face. */
export const ENROL_RULES = { minFacePx: 110, minScore: 0.9, minSharpness: 40, maxPerBorrower: 10 } as const;

/** Bump when the consent wording below changes; stored with each consent. */
export const FACE_CONSENT_VERSION = "2026-12-v1";

export const FACE_CONSENT_TEXT = [
  "I agree that my face can be used to recognise me when I borrow equipment at the kiosk.",
  "Only a numeric face template is stored, not my photo. It is used for nothing else and is not shared.",
  "I can borrow without face recognition, and I can ask for my face data to be deleted at any time.",
] as const;

export interface FaceBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface DetectedFace {
  score: number;
  size_px: number;
  sharpness: number;
  box: FaceBox;
  embedding: number[];
}

export interface FaceMatch {
  borrower_id: string;
  full_name: string;
  member_id: string | null;
  similarity: number;
}

export type FaceDecision =
  | { kind: "match"; best: FaceMatch }
  | { kind: "possible"; best: FaceMatch }
  | { kind: "none" };

/** Turns the database's closest matches (any order) into what the kiosk should do. */
export function decideFace(matches: readonly FaceMatch[]): FaceDecision {
  const sorted = [...matches].sort((a, b) => b.similarity - a.similarity);
  const [best, runnerUp] = sorted;
  if (!best || best.similarity < FACE_MATCH.possible) return { kind: "none" };
  const clearWinner = !runnerUp || best.similarity - runnerUp.similarity >= FACE_MATCH.margin;
  return best.similarity >= FACE_MATCH.strong && clearWinner ? { kind: "match", best } : { kind: "possible", best };
}

/** Why a photo can't be used for enrolment, or null when it can. Faces arrive largest first. */
export function enrolmentProblem(faces: readonly DetectedFace[]): string | null {
  if (faces.length === 0) return "No face found. Face the camera in good light, without a mask or sunglasses.";
  if (faces.length > 1) return "More than one face is in the picture. Only the person enrolling should be in view.";
  const [face] = faces;
  if (face.size_px < ENROL_RULES.minFacePx) return "The face is too small. Move closer to the camera.";
  if (face.score < ENROL_RULES.minScore) return "The face isn't clear enough. Look straight at the camera.";
  if (face.sharpness < ENROL_RULES.minSharpness) return "The photo is blurry. Hold still and try again.";
  return null;
}

export const similarityPercent = (similarity: number) => Math.round(Math.max(0, Math.min(1, similarity)) * 100);
