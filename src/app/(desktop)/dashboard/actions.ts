"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { batchRowsToInserts, type BatchReviewRow } from "@/lib/assets/batch";
import { describeAssetChanges } from "@/lib/assets/changes";
import { formValuesToRow } from "@/lib/assets/form";
import { ASSET_IMAGES_BUCKET, storagePathFromPublicUrl } from "@/lib/assets/images";
import { appendLog, run, uuid, type ActionResult } from "@/lib/actions";
import { ASSET_COLUMNS, listAssetLogs, type LogWithActor } from "@/lib/data/assets";
import { requireProfile } from "@/lib/supabase/auth-helpers";
import { supabaseUrl } from "@/lib/supabase/env";
import { roleChangeError } from "@/lib/team";
import {
  AI_CONDITIONS,
  ASSET_CATEGORIES,
  USER_ROLES,
  aiExtractionSchema,
  assetFormSchema,
} from "@/lib/validations/asset";
import type { Asset } from "@/types/asset";

// Only photos in this project's asset-images bucket may be linked to an asset.
const imageUrl = z
  .string()
  .refine((url) => storagePathFromPublicUrl(url, supabaseUrl) !== null, "Photo must be in the asset-images bucket")
  .nullable();

const createSchema = z.object({
  values: assetFormSchema,
  image_url: imageUrl,
  label_image_url: imageUrl,
  ai_metadata: aiExtractionSchema.nullable(),
});

export async function createAssetAction(input: z.input<typeof createSchema>) {
  return run(async () => {
    const { values, image_url, label_image_url, ai_metadata } = createSchema.parse(input);
    const { supabase, profile, isAdmin } = await requireProfile();

    const { data: asset, error } = await supabase
      .from("assets")
      .insert({
        ...formValuesToRow(values, { includeFinancial: isAdmin }),
        image_url,
        label_image_url,
        ai_metadata,
        created_by: profile.id,
      })
      .select("id, asset_tag, name")
      .single();
    if (error) throw new Error(error.message);

    await appendLog(supabase, profile.id, asset.id, "CREATED", `Created ${asset.asset_tag} · ${asset.name}`, {
      source: ai_metadata ? "ai-dropzone" : "manual",
      ai_confidence: ai_metadata?.confidence ?? null,
    });
    revalidatePath("/dashboard", "layout");
    return asset as Pick<Asset, "id" | "asset_tag" | "name">;
  });
}

export async function updateAssetAction(assetId: string, values: z.input<typeof assetFormSchema>) {
  return run(async () => {
    const id = uuid.parse(assetId);
    const parsed = assetFormSchema.parse(values);
    const { supabase, profile, isAdmin } = await requireProfile();

    const { data: before, error: readError } = await supabase.from("assets").select(ASSET_COLUMNS).eq("id", id).single();
    if (readError) throw new Error(readError.message);

    const row = formValuesToRow(parsed, { includeFinancial: isAdmin });
    const change = describeAssetChanges(before as Asset, row);
    if (!change) return null;

    const { error } = await supabase.from("assets").update(row).eq("id", id);
    if (error) throw new Error(error.message);

    await appendLog(supabase, profile.id, id, change.action_type, change.summary, change.metadata);
    revalidatePath("/dashboard", "layout");
    return change.summary;
  });
}

export async function deleteAssetAction(assetId: string) {
  return run(async () => {
    const id = uuid.parse(assetId);
    const { supabase } = await requireProfile({ adminOnly: true });

    const { data: asset } = await supabase.from("assets").select("image_url, label_image_url").eq("id", id).single();
    // .select() makes a silent RLS refusal visible: zero rows back means nothing was deleted.
    const { data: deleted, error } = await supabase.from("assets").delete().eq("id", id).select("id");
    if (error) throw new Error(error.message);
    if (!deleted?.length) throw new Error("Asset not found or you are not allowed to delete it");

    const paths = [asset?.image_url, asset?.label_image_url]
      .map((url) => storagePathFromPublicUrl(url, supabaseUrl))
      .filter((path): path is string => Boolean(path));
    if (paths.length) {
      const { error: storageError } = await supabase.storage.from(ASSET_IMAGES_BUCKET).remove(paths);
      if (storageError) console.warn("[deleteAsset] photos not removed", storageError.message);
    }
    revalidatePath("/dashboard", "layout");
    return null;
  });
}

export async function getAssetLogsAction(assetId: string): Promise<ActionResult<LogWithActor[]>> {
  return run(() => listAssetLogs(uuid.parse(assetId)));
}

const batchRowSchema = z.object({
  selected: z.boolean(),
  name: z.string().max(255),
  category: z.enum(ASSET_CATEGORIES),
  condition: z.enum(AI_CONDITIONS),
  brand: z.string().max(255).nullable(),
  notes: z.string().max(2000),
  confidence: z.number().int().min(0).max(100),
});

export async function importBatchAction(rows: BatchReviewRow[], location: string, sceneImageUrl: string | null) {
  return run(async () => {
    const parsedRows = z.array(batchRowSchema).max(200).parse(rows);
    const scene = imageUrl.parse(sceneImageUrl);
    const { supabase, profile } = await requireProfile({ adminOnly: true });

    const inserts = batchRowsToInserts(parsedRows, z.string().max(255).parse(location));
    if (inserts.length === 0) throw new Error("Select at least one item to import");

    const { data: created, error } = await supabase
      .from("assets")
      .insert(inserts.map((insert) => ({ ...insert, image_url: scene, created_by: profile.id })))
      .select("id, asset_tag, name");
    if (error) throw new Error(error.message);

    const { error: logError } = await supabase.from("asset_logs").insert(
      created.map((asset) => ({
        asset_id: asset.id,
        action_type: "CREATED",
        summary: `Imported ${asset.asset_tag} · ${asset.name} from batch photo`,
        metadata: { source: "batch-scan" },
        performed_by: profile.id,
      })),
    );
    if (logError) console.error("[importBatch] audit log insert failed", logError.message);

    revalidatePath("/dashboard", "layout");
    return created.length;
  });
}

export async function updateMemberRoleAction(memberId: string, role: (typeof USER_ROLES)[number]) {
  return run(async () => {
    const id = uuid.parse(memberId);
    const newRole = z.enum(USER_ROLES).parse(role);
    const { supabase } = await requireProfile({ adminOnly: true });

    const { data: profiles, error: readError } = await supabase.from("profiles").select("id, role");
    if (readError) throw new Error(readError.message);
    const refusal = roleChangeError(profiles, id, newRole);
    if (refusal) throw new Error(refusal);

    const { data: updated, error } = await supabase.from("profiles").update({ role: newRole }).eq("id", id).select("id");
    if (error) throw new Error(error.message);
    if (!updated?.length) throw new Error("Role not changed: you may no longer be an admin");

    revalidatePath("/dashboard/team");
    return newRole;
  });
}
