// Pure (type-only imports) so scripts/*.test.mjs can run it directly.
import type { FieldChange } from "@/lib/assets/audit";
import type { Asset, AssetCondition } from "@/types/asset";

/** Why this asset cannot be borrowed right now, or null when it can. */
export function borrowBlocker(asset: Pick<Asset, "asset_tag" | "status">, hasOpenLoan: boolean): string | null {
  if (hasOpenLoan) return `${asset.asset_tag} is already on loan. Return it first.`;
  if (asset.status !== "Available") return `${asset.asset_tag} is ${asset.status}, not Available.`;
  return null;
}

/** Checkout: Available -> Assigned to the borrower, logged as ASSIGNED with the kiosk as source. */
export function buildBorrowChange(
  asset: Pick<Asset, "assigned_to">,
  borrower: string,
  dueOn: string | null,
  loanId: string,
): FieldChange {
  const who = borrower.trim();
  return {
    update: { status: "Assigned", assigned_to: who },
    log: {
      action_type: "ASSIGNED",
      summary: `Borrowed by ${who}${dueOn ? ` until ${dueOn}` : ""} (camera kiosk)`,
      metadata: { from: asset.assigned_to ?? null, to: who, due_on: dueOn, loan_id: loanId, source: "camera-kiosk" },
    },
  };
}

/** Return: release custody; Maintenance/Lost are left alone. A new condition is recorded when given. */
export function buildReturnChange(
  asset: Pick<Asset, "status" | "condition">,
  borrower: string,
  condition: AssetCondition | null,
  loanId: string,
): FieldChange {
  const status = asset.status === "Assigned" ? "Available" : asset.status;
  const changedCondition = condition && condition !== asset.condition ? condition : null;
  return {
    update: { status, assigned_to: null, ...(changedCondition ? { condition: changedCondition } : {}) },
    log: {
      action_type: "ASSIGNED",
      summary: `Returned by ${borrower}${changedCondition ? ` (condition ${asset.condition} -> ${changedCondition})` : ""} (camera kiosk)`,
      metadata: {
        from: borrower,
        to: null,
        loan_id: loanId,
        source: "camera-kiosk",
        ...(changedCondition ? { condition_from: asset.condition, condition_to: changedCondition } : {}),
      },
    },
  };
}
