"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { run, uuid } from "@/lib/actions";
import { FACE_CONSENT_VERSION } from "@/lib/kiosk/faces";
import { requireProfile } from "@/lib/supabase/auth-helpers";

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => value || null)
    .nullable();

const borrowerSchema = z.object({
  fullName: z.string().trim().min(1, "Enter the borrower's name").max(255),
  memberId: optionalText(64),
  email: z.union([z.literal(""), z.email("Enter a valid email")]).transform((value) => value || null).nullable(),
});

function refresh() {
  revalidatePath("/dashboard/borrowers");
  revalidatePath("/dashboard/kiosk");
}

/** Admin: add someone who can borrow at the kiosk (no login needed). */
export async function addBorrowerAction(input: z.input<typeof borrowerSchema>) {
  return run(async () => {
    const { fullName, memberId, email } = borrowerSchema.parse(input);
    const { supabase } = await requireProfile({ adminOnly: true });
    const { error } = await supabase.from("borrowers").insert({ full_name: fullName, member_id: memberId, email });
    if (error) throw new Error(error.code === "23505" ? `Staff/student number ${memberId} is already registered` : error.message);
    refresh();
    return { summary: `${fullName} added` };
  });
}

/** Admin: deactivate (hides from the kiosk and deletes their face data) or reactivate a borrower. */
export async function setBorrowerActiveAction(id: string, active: boolean) {
  return run(async () => {
    const { supabase } = await requireProfile({ adminOnly: true });
    const { data, error } = await supabase.from("borrowers").update({ active }).eq("id", uuid.parse(id)).select("full_name");
    if (error) throw new Error(error.message);
    if (!data?.length) throw new Error("Borrower not found");
    refresh();
    return { summary: `${data[0].full_name} ${active ? "reactivated" : "deactivated"}` };
  });
}

/** Admin: record that the borrower agreed (in person) to face recognition. The database stamps who and when. */
export async function recordFaceConsentAction(id: string) {
  return run(async () => {
    const { supabase } = await requireProfile({ adminOnly: true });
    const { data, error } = await supabase
      .from("borrowers")
      .update({ face_consent_at: new Date().toISOString(), face_consent_version: FACE_CONSENT_VERSION })
      .eq("id", uuid.parse(id))
      .eq("active", true)
      .select("full_name");
    if (error) throw new Error(error.message);
    if (!data?.length) throw new Error("Borrower not found or inactive");
    refresh();
    return { summary: `Consent recorded for ${data[0].full_name}` };
  });
}

/** Admin: withdraw consent. The database deletes every face sample of this borrower in the same statement. */
export async function withdrawFaceConsentAction(id: string) {
  return run(async () => {
    const { supabase } = await requireProfile({ adminOnly: true });
    const { data, error } = await supabase
      .from("borrowers")
      .update({ face_consent_at: null })
      .eq("id", uuid.parse(id))
      .select("full_name");
    if (error) throw new Error(error.message);
    if (!data?.length) throw new Error("Borrower not found");
    refresh();
    return { summary: `Face data deleted for ${data[0].full_name}` };
  });
}

/** Admin: delete a borrower and their face data. Past loans keep the name but lose the link. */
export async function deleteBorrowerAction(id: string) {
  return run(async () => {
    const { supabase } = await requireProfile({ adminOnly: true });
    const { data, error } = await supabase.from("borrowers").delete().eq("id", uuid.parse(id)).select("full_name");
    if (error) throw new Error(error.message);
    if (!data?.length) throw new Error("Borrower not found");
    refresh();
    return { summary: `${data[0].full_name} deleted` };
  });
}
