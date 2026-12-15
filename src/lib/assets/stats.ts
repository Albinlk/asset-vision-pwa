import type { Asset } from "@/types/asset";

const DAY_MS = 24 * 60 * 60 * 1000;

export type StatsAsset = Pick<
  Asset,
  "category" | "condition" | "status" | "purchase_price" | "last_audited_at" | "created_at"
>;

export interface CountDatum {
  name: string;
  value: number;
}

export interface DashboardStats {
  total: number;
  assignedPct: number;
  maintenance: number;
  unaudited90: number;
  byCategory: CountDatum[];
  byCondition: CountDatum[];
  byStatus: CountDatum[];
  /** Only computed when includeFinancial is true. */
  totalValuation: number | null;
  valuationByCategory: CountDatum[] | null;
}

function countBy(values: string[]): CountDatum[] {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);
}

export function computeDashboardStats(
  assets: StatsAsset[],
  { now = new Date(), includeFinancial }: { now?: Date; includeFinancial: boolean },
): DashboardStats {
  const cutoff = now.getTime() - 90 * DAY_MS;
  const assigned = assets.filter((asset) => asset.status === "Assigned").length;

  let valuationByCategory: CountDatum[] | null = null;
  let totalValuation: number | null = null;
  if (includeFinancial) {
    const sums = new Map<string, number>();
    for (const asset of assets) {
      if (asset.purchase_price == null) continue;
      sums.set(asset.category, (sums.get(asset.category) ?? 0) + Number(asset.purchase_price));
    }
    valuationByCategory = [...sums].map(([name, value]) => ({ name, value: Math.round(value * 100) / 100 })).sort((a, b) => b.value - a.value);
    totalValuation = Math.round(valuationByCategory.reduce((sum, datum) => sum + datum.value, 0) * 100) / 100;
  }

  return {
    total: assets.length,
    assignedPct: assets.length ? Math.round((assigned / assets.length) * 100) : 0,
    maintenance: assets.filter((asset) => asset.status === "Maintenance").length,
    // Never audited counts from when the asset was registered.
    unaudited90: assets.filter(
      (asset) => asset.status !== "Lost" && new Date(asset.last_audited_at ?? asset.created_at).getTime() < cutoff,
    ).length,
    byCategory: countBy(assets.map((asset) => asset.category)),
    byCondition: countBy(assets.map((asset) => asset.condition)),
    byStatus: countBy(assets.map((asset) => asset.status)),
    totalValuation,
    valuationByCategory,
  };
}
