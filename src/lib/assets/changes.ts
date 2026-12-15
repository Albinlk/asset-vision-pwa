import type { Asset, AssetLogAction } from "@/types/asset";

const TRACKED = [
  "name",
  "category",
  "brand",
  "model",
  "serial_number",
  "barcode",
  "condition",
  "status",
  "location",
  "assigned_to",
  "purchase_price",
  "purchase_date",
  "notes",
] as const;

type Tracked = Pick<Asset, (typeof TRACKED)[number]>;

const normalize = (value: unknown) => (value === "" || value === undefined ? null : value);

/** Builds the asset_logs entry for an edit, or null when nothing changed. */
export function describeAssetChanges(
  before: Tracked,
  after: Partial<Tracked>,
): { action_type: AssetLogAction; summary: string; metadata: { changed: string[] } } | null {
  const changed = TRACKED.filter(
    (field) => field in after && String(normalize(before[field])) !== String(normalize(after[field])),
  );
  if (changed.length === 0) return null;

  if (changed.includes("status")) {
    return {
      action_type: "STATUS_CHANGE",
      summary: `Status changed from ${before.status} to ${after.status}`,
      metadata: { changed },
    };
  }
  if (changed.includes("assigned_to")) {
    return {
      action_type: "ASSIGNED",
      summary: after.assigned_to ? `Assigned to ${after.assigned_to}` : "Unassigned",
      metadata: { changed },
    };
  }
  return { action_type: "UPDATED", summary: `Updated ${changed.join(", ").replace(/_/g, " ")}`, metadata: { changed } };
}
