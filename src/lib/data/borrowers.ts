import { requireProfile } from "@/lib/supabase/auth-helpers";
import type { Borrower } from "@/types/asset";

export const BORROWER_COLUMNS =
  "id, full_name, member_id, email, active, face_consent_at, face_consent_by, face_consent_version, created_at";

export type BorrowerOption = Pick<Borrower, "id" | "full_name" | "member_id">;
export type BorrowerRow = Borrower & { face_samples: number };

/** Active borrowers for the kiosk's "who is borrowing" picker. */
export async function listBorrowerOptions(): Promise<BorrowerOption[]> {
  const { supabase } = await requireProfile();
  const { data, error } = await supabase
    .from("borrowers")
    .select("id, full_name, member_id")
    .eq("active", true)
    .order("full_name")
    .limit(2000);
  if (error) throw new Error(`Could not load borrowers: ${error.message}`);
  return data as BorrowerOption[];
}

/** Admin register: every borrower with how many face samples they have (embeddings themselves are unreadable). */
export async function listBorrowersWithFaces(): Promise<BorrowerRow[]> {
  const { supabase } = await requireProfile({ adminOnly: true });
  const [borrowers, templates] = await Promise.all([
    supabase.from("borrowers").select(BORROWER_COLUMNS).order("full_name").limit(5000),
    supabase.from("face_templates").select("borrower_id").limit(50000),
  ]);
  if (borrowers.error) throw new Error(`Could not load borrowers: ${borrowers.error.message}`);
  if (templates.error) throw new Error(`Could not load face data: ${templates.error.message}`);

  const counts = new Map<string, number>();
  for (const { borrower_id } of templates.data as { borrower_id: string }[]) {
    counts.set(borrower_id, (counts.get(borrower_id) ?? 0) + 1);
  }
  return (borrowers.data as Borrower[]).map((borrower) => ({ ...borrower, face_samples: counts.get(borrower.id) ?? 0 }));
}
