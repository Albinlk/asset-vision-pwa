import type { Asset } from "@/types/asset";

const BASE_COLUMNS = [
  "asset_tag",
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
  "last_audited_at",
  "notes",
  "created_at",
] as const;

const FINANCIAL_COLUMNS = ["purchase_price", "purchase_date"] as const;

/**
 * RFC 4180 quoting, plus a guard against CSV formula injection: cells starting with
 * = + - @ (or tab / CR) are prefixed with ' so Excel and Sheets treat them as text.
 * Numbers are written as-is so negative values stay numeric.
 */
export function escapeCsvCell(value: unknown): string {
  if (value == null) return "";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "";
  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) || text !== text.trim() ? `"${text.replace(/"/g, '""')}"` : text;
}

export function assetsToCsv(assets: Partial<Asset>[], { includeFinancial }: { includeFinancial: boolean }): string {
  const columns: string[] = [...BASE_COLUMNS, ...(includeFinancial ? FINANCIAL_COLUMNS : [])];
  const rows = assets.map((asset) =>
    columns.map((column) => escapeCsvCell(asset[column as keyof Asset])).join(","),
  );
  // CRLF per RFC 4180; Excel also needs the UTF-8 BOM the caller adds when downloading.
  return [columns.join(","), ...rows].join("\r\n");
}
