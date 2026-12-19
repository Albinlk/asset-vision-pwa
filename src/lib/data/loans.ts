import type { SupabaseClient } from "@supabase/supabase-js";
import { requireProfile } from "@/lib/supabase/auth-helpers";
import type { Asset, Loan } from "@/types/asset";

export const LOAN_COLUMNS =
  "id, asset_id, borrower, due_on, checked_out_at, checked_out_by, returned_at, returned_by, return_condition, capture_image_url, detection, notes, borrower_id, borrower_source, face_similarity";

export type OpenLoan = Loan & { asset: Pick<Asset, "asset_tag" | "name" | "category"> | null };

export async function findOpenLoan(supabase: SupabaseClient, assetId: string): Promise<Loan | null> {
  const { data, error } = await supabase
    .from("loans")
    .select(LOAN_COLUMNS)
    .eq("asset_id", assetId)
    .is("returned_at", null)
    .maybeSingle();
  if (error) throw new Error(`Could not check loans: ${error.message}`);
  return (data as Loan | null) ?? null;
}

/** Everything currently out, newest first (the kiosk page's "On loan now" table). */
export async function listOpenLoans(limit = 100): Promise<OpenLoan[]> {
  const { supabase } = await requireProfile();
  const { data, error } = await supabase
    .from("loans")
    .select(`${LOAN_COLUMNS}, asset:assets(asset_tag, name, category)`)
    .is("returned_at", null)
    .order("checked_out_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(`Could not load loans: ${error.message}`);
  return data as unknown as OpenLoan[];
}
