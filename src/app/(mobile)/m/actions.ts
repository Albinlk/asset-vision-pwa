"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { applyFieldChange, run, uuid } from "@/lib/actions";
import { buildAssignChange, buildAuditChange, buildMaintenanceChange } from "@/lib/assets/audit";
import { ASSET_COLUMNS, findScanCandidates, redactFinancials } from "@/lib/data/assets";
import { matchScannedAsset, parseScanValue } from "@/lib/scan";
import { requireProfile } from "@/lib/supabase/auth-helpers";
import { ASSET_STATUSES } from "@/lib/validations/asset";
import type { Asset } from "@/types/asset";

const shortText = z.string().max(255);

export type ScanLookup = { found: true; asset: Asset } | { found: false; code: string | null };

/** Resolves a scanned/typed value to an asset. `code` is set when it looks like an unregistered barcode. */
export async function lookupScanAction(raw: string) {
  return run<ScanLookup>(async () => {
    const value = z.string().max(2048).parse(raw);
    const scan = parseScanValue(value);
    const { assets } = await findScanCandidates(scan);
    const asset = matchScannedAsset(assets, value);
    if (asset) return { found: true, asset };
    // Our own QR (asset id) that no longer exists is not a "new barcode" to register.
    return { found: false, code: scan.kind === "code" ? scan.code : null };
  });
}

async function loadAsset(id: string) {
  const { supabase, profile, isAdmin } = await requireProfile();
  const { data, error } = await supabase.from("assets").select(ASSET_COLUMNS).eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Asset not found");
  return { supabase, profile, isAdmin, asset: data as Asset };
}

async function reload(id: string, isAdmin: boolean, supabase: Awaited<ReturnType<typeof loadAsset>>["supabase"]) {
  revalidatePath("/m", "layout");
  revalidatePath("/dashboard", "layout");
  const { data } = await supabase.from("assets").select(ASSET_COLUMNS).eq("id", id).single();
  return data ? redactFinancials(data as Asset, isAdmin) : null;
}

export async function auditAssetAction(assetId: string, activeLocation: string | null) {
  return run(async () => {
    const id = uuid.parse(assetId);
    const location = shortText.nullable().parse(activeLocation);
    const { supabase, profile, isAdmin, asset } = await loadAsset(id);
    const change = buildAuditChange(asset, location);
    await applyFieldChange(supabase, profile.id, id, change);
    return { summary: change.log.summary, asset: await reload(id, isAdmin, supabase) };
  });
}

export async function assignAssetAction(assetId: string, assignee: string | null) {
  return run(async () => {
    const id = uuid.parse(assetId);
    const { supabase, profile, isAdmin, asset } = await loadAsset(id);
    const change = buildAssignChange(asset, shortText.nullable().parse(assignee));
    if (!change) return { summary: "No change", asset: redactFinancials(asset, isAdmin) };
    await applyFieldChange(supabase, profile.id, id, change);
    return { summary: change.log.summary, asset: await reload(id, isAdmin, supabase) };
  });
}

export async function flagMaintenanceAction(assetId: string, note: string | null) {
  return run(async () => {
    const id = uuid.parse(assetId);
    const { supabase, profile, isAdmin, asset } = await loadAsset(id);
    const change = buildMaintenanceChange(asset, z.string().max(500).nullable().parse(note));
    await applyFieldChange(supabase, profile.id, id, change);
    return { summary: change.log.summary, asset: await reload(id, isAdmin, supabase) };
  });
}

/** Quick status chips in the mobile asset sheet. */
export async function setStatusAction(assetId: string, status: (typeof ASSET_STATUSES)[number]) {
  return run(async () => {
    const id = uuid.parse(assetId);
    const next = z.enum(ASSET_STATUSES).parse(status);
    const { supabase, profile, isAdmin, asset } = await loadAsset(id);
    if (asset.status === next) return { summary: "No change", asset: redactFinancials(asset, isAdmin) };
    await applyFieldChange(supabase, profile.id, id, {
      update: { status: next },
      log: {
        action_type: "STATUS_CHANGE",
        summary: `Status changed from ${asset.status} to ${next}`,
        metadata: { from: asset.status, to: next },
      },
    });
    return { summary: `Status: ${next}`, asset: await reload(id, isAdmin, supabase) };
  });
}
