import type { AssetCategory, AssetCondition, BatchAIExtractionItem } from "@/types/asset";

/** One row of the batch review table: the AI item plus the admin's edits. */
export interface BatchReviewRow {
  selected: boolean;
  name: string;
  category: AssetCategory;
  condition: AssetCondition;
  brand: string | null;
  notes: string;
  confidence: number;
}

export interface BatchAssetInsert {
  name: string;
  category: AssetCategory;
  condition: AssetCondition;
  brand: string | null;
  location: string;
  status: "Available";
  notes: string | null;
  ai_metadata: { source: "batch-scan"; confidence: number; ai_notes: string };
}

export function toReviewRows(items: BatchAIExtractionItem[]): BatchReviewRow[] {
  return items.map((item) => ({ selected: true, ...item }));
}

/** Selected, named rows become asset inserts sharing one location. Throws if the location is blank. */
export function batchRowsToInserts(rows: BatchReviewRow[], location: string): BatchAssetInsert[] {
  const sharedLocation = location.trim();
  if (!sharedLocation) throw new Error("Set a location for the imported assets");
  return rows
    .filter((row) => row.selected && row.name.trim())
    .map((row) => ({
      name: row.name.trim(),
      category: row.category,
      condition: row.condition,
      brand: row.brand?.trim() || null,
      location: sharedLocation,
      status: "Available",
      notes: row.notes.trim() || null,
      ai_metadata: { source: "batch-scan", confidence: row.confidence, ai_notes: row.notes },
    }));
}
