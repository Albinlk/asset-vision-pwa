import type { SupabaseClient } from "@supabase/supabase-js";
import type { ParsedScan } from "@/lib/scan";
import { requireProfile } from "@/lib/supabase/auth-helpers";
import type { Asset, AssetLog, UserProfile } from "@/types/asset";

export const ASSET_COLUMNS =
  "id, asset_tag, name, category, brand, model, serial_number, barcode, condition, status, location, assigned_to, purchase_price, purchase_date, image_url, label_image_url, ai_metadata, last_audited_at, notes, created_by, created_at, updated_at";

export type LogWithActor = AssetLog & { actor: Pick<UserProfile, "full_name" | "email"> | null };

const LOG_COLUMNS = "id, asset_id, action_type, summary, metadata, performed_by, created_at";

// asset_logs.performed_by points at auth.users, not profiles, so PostgREST cannot embed the actor; look it up.
async function withActors<T extends AssetLog>(supabase: SupabaseClient, logs: T[]): Promise<(T & Pick<LogWithActor, "actor">)[]> {
  const ids = [...new Set(logs.map((log) => log.performed_by).filter((id): id is string => Boolean(id)))];
  const { data } = ids.length
    ? await supabase.from("profiles").select("id, full_name, email").in("id", ids)
    : { data: [] as Pick<UserProfile, "id" | "full_name" | "email">[] };
  const byId = new Map((data ?? []).map((actor) => [actor.id, { full_name: actor.full_name, email: actor.email }]));
  return logs.map((log) => ({ ...log, actor: (log.performed_by && byId.get(log.performed_by)) || null }));
}

/** Auditors never receive financial fields, so they can't leak through client props. */
export function redactFinancials<T extends Partial<Asset>>(asset: T, isAdmin: boolean): T {
  return isAdmin ? asset : { ...asset, purchase_price: null, purchase_date: null };
}

// shortcut: loads the whole register in one query; add pagination/server-side filters past ~5k assets.
export async function listAssets(): Promise<{ assets: Asset[]; profile: UserProfile; isAdmin: boolean }> {
  const { supabase, profile, isAdmin } = await requireProfile();
  const { data, error } = await supabase.from("assets").select(ASSET_COLUMNS).order("created_at", { ascending: false });
  if (error) throw new Error(`Could not load assets: ${error.message}`);
  return { assets: (data as Asset[]).map((asset) => redactFinancials(asset, isAdmin)), profile, isAdmin };
}

export async function listAssetLogs(assetId: string): Promise<LogWithActor[]> {
  const { supabase } = await requireProfile();
  const { data, error } = await supabase
    .from("asset_logs")
    .select(LOG_COLUMNS)
    .eq("asset_id", assetId)
    .order("created_at", { ascending: true }); // chronological audit trail
  if (error) throw new Error(`Could not load the audit trail: ${error.message}`);
  return withActors(supabase, data as AssetLog[]);
}

export type FeedEntry = LogWithActor & { asset: Pick<Asset, "asset_tag" | "name"> | null };

export async function listRecentActivity(limit = 20): Promise<FeedEntry[]> {
  const { supabase } = await requireProfile();
  const { data, error } = await supabase
    .from("asset_logs")
    .select(`${LOG_COLUMNS}, asset:assets(asset_tag, name)`)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(`Could not load activity: ${error.message}`);
  return withActors(supabase, data as unknown as (AssetLog & Pick<FeedEntry, "asset">)[]);
}

export async function listProfiles(): Promise<UserProfile[]> {
  const { supabase } = await requireProfile({ adminOnly: true });
  const { data, error } = await supabase
    .from("profiles")
    .select("id, email, full_name, role, created_at")
    .order("created_at", { ascending: true });
  if (error) throw new Error(`Could not load the team: ${error.message}`);
  return data as UserProfile[];
}

/** "My Recent Field Actions" on the mobile home. */
export async function listMyRecentActivity(limit = 10): Promise<FeedEntry[]> {
  const { supabase, profile } = await requireProfile();
  const { data, error } = await supabase
    .from("asset_logs")
    .select(`${LOG_COLUMNS}, asset:assets(asset_tag, name)`)
    .eq("performed_by", profile.id)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(`Could not load your activity: ${error.message}`);
  return (data as unknown as (AssetLog & Pick<FeedEntry, "asset">)[]).map((log) => ({
    ...log,
    actor: { full_name: profile.full_name, email: profile.email },
  }));
}

const escapeLike = (value: string) => value.replace(/[\\%_]/g, (char) => `\\${char}`);

/**
 * Candidate assets for a scanned value: by id for our QR URLs / uuids, otherwise
 * case-insensitive exact matches on asset_tag, barcode or serial_number. The caller
 * picks the winner with matchScannedAsset so priority rules live in one tested place.
 */
export async function findScanCandidates(scan: ParsedScan): Promise<{ assets: Asset[]; isAdmin: boolean }> {
  const { supabase, isAdmin } = await requireProfile();
  if (scan.kind === "empty") return { assets: [], isAdmin };

  const queries =
    scan.kind === "asset-id"
      ? [supabase.from("assets").select(ASSET_COLUMNS).eq("id", scan.id).limit(1)]
      : (["asset_tag", "barcode", "serial_number"] as const).map((column) =>
          supabase.from("assets").select(ASSET_COLUMNS).ilike(column, escapeLike(scan.code)).limit(5),
        );

  const results = await Promise.all(queries);
  const failed = results.find((result) => result.error);
  if (failed?.error) throw new Error(`Lookup failed: ${failed.error.message}`);
  const byId = new Map(results.flatMap((result) => (result.data as Asset[]) ?? []).map((asset) => [asset.id, asset]));
  return { assets: [...byId.values()].map((asset) => redactFinancials(asset, isAdmin)), isAdmin };
}
