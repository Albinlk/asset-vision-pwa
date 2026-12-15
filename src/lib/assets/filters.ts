// Pure helpers (type-only imports) so scripts/*.test.mjs can run them with Node's type stripping.
import type { Asset } from "@/types/asset";

export const ALL = "all";

export interface AssetFilters {
  query: string;
  category: string;
  status: string;
  condition: string;
  location: string;
}

export const EMPTY_FILTERS: AssetFilters = { query: "", category: ALL, status: ALL, condition: ALL, location: ALL };

const SEARCH_FIELDS = ["name", "asset_tag", "serial_number", "barcode", "brand", "assigned_to"] as const;

type Filterable = Pick<Asset, (typeof SEARCH_FIELDS)[number] | "category" | "status" | "condition" | "location">;

export function filterAssets<T extends Filterable>(assets: T[], filters: AssetFilters): T[] {
  const terms = filters.query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return assets.filter((asset) => {
    if (filters.category !== ALL && asset.category !== filters.category) return false;
    if (filters.status !== ALL && asset.status !== filters.status) return false;
    if (filters.condition !== ALL && asset.condition !== filters.condition) return false;
    if (filters.location !== ALL && asset.location !== filters.location) return false;
    if (terms.length === 0) return true;
    const haystack = SEARCH_FIELDS.map((field) => asset[field] ?? "").join(" ").toLowerCase();
    return terms.every((term) => haystack.includes(term));
  });
}

export type SortKey = "asset_tag" | "name" | "category" | "status" | "condition" | "location" | "purchase_price" | "updated_at";
export type SortDirection = "asc" | "desc";

export function sortAssets<T extends Partial<Record<SortKey, unknown>>>(assets: T[], key: SortKey, direction: SortDirection): T[] {
  const sign = direction === "asc" ? 1 : -1;
  return [...assets].sort((a, b) => {
    const left = a[key];
    const right = b[key];
    // Empty values always sort last, whatever the direction.
    if (left == null || left === "") return right == null || right === "" ? 0 : 1;
    if (right == null || right === "") return -1;
    if (typeof left === "number" && typeof right === "number") return (left - right) * sign;
    return String(left).localeCompare(String(right), undefined, { numeric: true, sensitivity: "base" }) * sign;
  });
}

export function distinctLocations(assets: Pick<Asset, "location">[]): string[] {
  return [...new Set(assets.map((asset) => asset.location).filter(Boolean))].sort((a, b) => a.localeCompare(b));
}
