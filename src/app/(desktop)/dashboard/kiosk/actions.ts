"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { applyFieldChange, run, uuid } from "@/lib/actions";
import { storagePathFromPublicUrl } from "@/lib/assets/images";
import { borrowBlocker, buildBorrowChange, buildReturnChange } from "@/lib/assets/loans";
import { ASSET_COLUMNS } from "@/lib/data/assets";
import { findOpenLoan } from "@/lib/data/loans";
import { requireProfile } from "@/lib/supabase/auth-helpers";
import { supabaseUrl } from "@/lib/supabase/env";
import { ASSET_CONDITIONS } from "@/lib/validations/asset";
import type { Asset } from "@/types/asset";

const detectionSchema = z
  .object({
    label: z.string().max(100),
    confidence: z.number().min(0).max(1),
    model: z.string().max(100),
    category_check: z.enum(["match", "mismatch", "unknown"]).nullable(),
    qr_read: z.boolean(),
  })
  .nullable();

const borrowSchema = z.object({
  assetId: uuid,
  /** Typed name; ignored when borrowerId is set (the register's name is used instead). */
  borrower: z.string().trim().max(255),
  borrowerId: uuid.nullable(),
  borrowerSource: z.enum(["face", "list", "typed"]),
  faceSimilarity: z.number().min(-1).max(1).nullable(),
  dueOn: z.iso.date().nullable(),
  captureUrl: z
    .string()
    .refine((url) => storagePathFromPublicUrl(url, supabaseUrl) !== null, "Photo must be in the asset-images bucket")
    .nullable(),
  detection: detectionSchema,
});

const returnSchema = z.object({
  assetId: uuid,
  condition: z.enum(ASSET_CONDITIONS).nullable(),
});

async function loadAsset(id: string) {
  const ctx = await requireProfile();
  const { data, error } = await ctx.supabase.from("assets").select(ASSET_COLUMNS).eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Asset not found");
  return { ...ctx, asset: data as Asset };
}

/** Kiosk "Confirm borrow": opens a loan and marks the asset Assigned to the borrower. */
export async function borrowAssetAction(input: z.input<typeof borrowSchema>) {
  return run(async () => {
    const parsed = borrowSchema.parse(input);
    const { assetId, borrowerId, borrowerSource, faceSimilarity, dueOn, captureUrl, detection } = parsed;
    const { supabase, profile, asset } = await loadAsset(assetId);

    let borrower = parsed.borrower;
    if (borrowerId) {
      const { data, error } = await supabase.from("borrowers").select("full_name, active").eq("id", borrowerId).maybeSingle();
      if (error) throw new Error(error.message);
      if (!data?.active) throw new Error("That borrower is not registered or is inactive");
      borrower = data.full_name;
    } else if (borrowerSource !== "typed") {
      throw new Error("Choose who is borrowing it");
    }
    if (!borrower) throw new Error("Enter who is borrowing it");

    const blocker = borrowBlocker(asset, (await findOpenLoan(supabase, asset.id)) !== null);
    if (blocker) throw new Error(blocker);

    const { data: loan, error } = await supabase
      .from("loans")
      .insert({
        asset_id: asset.id,
        borrower,
        borrower_id: borrowerId,
        borrower_source: borrowerSource,
        face_similarity: borrowerSource === "face" ? faceSimilarity : null,
        due_on: dueOn,
        checked_out_by: profile.id,
        capture_image_url: captureUrl,
        detection,
      })
      .select("id")
      .single();
    // 23505 = the one-open-loan-per-asset index: someone else checked it out a moment ago.
    if (error) throw new Error(error.code === "23505" ? `${asset.asset_tag} is already on loan` : error.message);

    try {
      await applyFieldChange(supabase, profile.id, asset.id, buildBorrowChange(asset, borrower, dueOn, loan.id));
    } catch (failure) {
      // Keep loans and asset status consistent: close the loan we just opened.
      await supabase
        .from("loans")
        .update({ returned_at: new Date().toISOString(), returned_by: profile.id, notes: "Cancelled: asset update failed" })
        .eq("id", loan.id);
      throw failure;
    }

    revalidatePath("/dashboard", "layout");
    return { summary: `${asset.asset_tag} borrowed by ${borrower}` };
  });
}

/** Kiosk "Confirm return": closes the open loan and releases the asset back to Available. */
export async function returnAssetAction(input: z.input<typeof returnSchema>) {
  return run(async () => {
    const { assetId, condition } = returnSchema.parse(input);
    const { supabase, profile, asset } = await loadAsset(assetId);

    const loan = await findOpenLoan(supabase, asset.id);
    if (!loan) throw new Error(`${asset.asset_tag} has no open loan`);

    const { data, error } = await supabase
      .from("loans")
      .update({ returned_at: new Date().toISOString(), returned_by: profile.id, return_condition: condition })
      .eq("id", loan.id)
      .is("returned_at", null)
      .select("id");
    if (error) throw new Error(error.message);
    if (!data?.length) throw new Error(`${asset.asset_tag} was already returned`);

    await applyFieldChange(supabase, profile.id, asset.id, buildReturnChange(asset, loan.borrower, condition, loan.id));
    revalidatePath("/dashboard", "layout");
    return { summary: `${asset.asset_tag} returned by ${loan.borrower}` };
  });
}
