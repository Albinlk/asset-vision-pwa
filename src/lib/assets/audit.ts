import type { Asset, AssetLogAction } from "@/types/asset";

export interface FieldChange {
  update: Partial<Pick<Asset, "last_audited_at" | "location" | "status" | "assigned_to" | "notes" | "condition">>;
  log: { action_type: AssetLogAction; summary: string; metadata: Record<string, unknown> };
}

/** "Verify Audit Here": stamp last_audited_at and move the asset if it was found somewhere else. */
export function buildAuditChange(
  asset: Pick<Asset, "location">,
  activeLocation: string | null | undefined,
  now: Date = new Date(),
): FieldChange {
  const here = activeLocation?.trim() || null;
  const moved = here !== null && here.toLowerCase() !== asset.location.trim().toLowerCase();
  return {
    update: { last_audited_at: now.toISOString(), ...(moved ? { location: here } : {}) },
    log: {
      action_type: "AUDITED",
      summary: moved ? `Audited at ${here} (moved from ${asset.location})` : `Audited at ${asset.location}`,
      metadata: moved ? { moved: true, from: asset.location, to: here } : { moved: false },
    },
  };
}

/** "Assign / Check Out": blank assignee releases custody back to Available. */
export function buildAssignChange(
  asset: Pick<Asset, "assigned_to" | "status">,
  assignee: string | null | undefined,
): FieldChange | null {
  const next = assignee?.trim() || null;
  if (next === (asset.assigned_to?.trim() || null)) return null;
  // Only flip status between Available/Assigned; leave Maintenance and Lost alone.
  const status = asset.status === "Available" || asset.status === "Assigned" ? (next ? "Assigned" : "Available") : asset.status;
  return {
    update: { assigned_to: next, status },
    log: {
      action_type: "ASSIGNED",
      summary: next ? `Checked out to ${next}` : `Released from ${asset.assigned_to}`,
      metadata: { from: asset.assigned_to ?? null, to: next },
    },
  };
}

/** "Flag Maintenance": status -> Maintenance, with the reason recorded in the log (and appended to notes). */
export function buildMaintenanceChange(
  asset: Pick<Asset, "status" | "notes">,
  note: string | null | undefined,
  now: Date = new Date(),
): FieldChange {
  const reason = note?.trim() || null;
  const stamped = reason ? `[Maintenance ${now.toISOString().slice(0, 10)}] ${reason}` : null;
  return {
    update: {
      status: "Maintenance",
      ...(stamped ? { notes: asset.notes ? `${asset.notes}\n${stamped}` : stamped } : {}),
    },
    log: {
      action_type: "STATUS_CHANGE",
      summary: `Flagged for maintenance${reason ? `: ${reason}` : ""} (was ${asset.status})`,
      metadata: { from: asset.status, to: "Maintenance", note: reason },
    },
  };
}
