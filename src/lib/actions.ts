// Shared plumbing for server actions (imported by "use server" files; not an action file itself).
import { z } from "zod";
import type { FieldChange } from "@/lib/assets/audit";
import type { requireProfile } from "@/lib/supabase/auth-helpers";
import type { AssetLogAction } from "@/types/asset";

export type ActionResult<T = undefined> = { ok: true; data: T } | { ok: false; error: string };

type Supabase = Awaited<ReturnType<typeof requireProfile>>["supabase"];

export const uuid = z.uuid();

/** Runs an action body and turns any thrown error into { ok: false, error } for the client. */
export async function run<T>(fn: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    return { ok: true, data: await fn() };
  } catch (error) {
    console.error("[action]", error);
    if (error instanceof z.ZodError) return { ok: false, error: error.issues[0]?.message ?? "Invalid input" };
    return { ok: false, error: error instanceof Error ? error.message : "Something went wrong" };
  }
}

export async function appendLog(
  supabase: Supabase,
  performedBy: string,
  assetId: string,
  actionType: AssetLogAction,
  summary: string,
  metadata: Record<string, unknown>,
) {
  const { error } = await supabase
    .from("asset_logs")
    .insert({ asset_id: assetId, action_type: actionType, summary, metadata, performed_by: performedBy });
  // The asset change already succeeded; a missing log entry is reported, not rolled back.
  if (error) console.error("[asset_logs] insert failed", error.message);
}

/** Applies a pure FieldChange (see lib/assets/audit) and logs it. */
export async function applyFieldChange(supabase: Supabase, performedBy: string, assetId: string, change: FieldChange) {
  const { data, error } = await supabase.from("assets").update(change.update).eq("id", assetId).select("id");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("Asset not found");
  await appendLog(supabase, performedBy, assetId, change.log.action_type, change.log.summary, change.log.metadata);
}
