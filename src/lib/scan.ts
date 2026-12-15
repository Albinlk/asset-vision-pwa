// Pure (type-only imports) so scripts/*.test.mjs can run it directly.
import type { Asset } from "@/types/asset";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type ParsedScan = { kind: "asset-id"; id: string } | { kind: "code"; code: string } | { kind: "empty" };

/**
 * Turns a raw scanner / manual-entry value into either an asset id (our printed QR URL
 * `/m/audit?asset=<uuid>` from any host, or a bare uuid) or a code to match against
 * asset_tag, barcode and serial_number.
 */
export function parseScanValue(raw: string): ParsedScan {
  const value = raw.trim();
  if (!value) return { kind: "empty" };
  if (UUID.test(value)) return { kind: "asset-id", id: value.toLowerCase() };

  if (/^https?:\/\//i.test(value)) {
    try {
      const url = new URL(value);
      const id = url.searchParams.get("asset");
      if (url.pathname.replace(/\/+$/, "") === "/m/audit" && id && UUID.test(id)) {
        return { kind: "asset-id", id: id.toLowerCase() };
      }
    } catch {
      // Not a valid URL: treat it as a plain code below.
    }
  }
  return { kind: "code", code: value };
}

type Matchable = Pick<Asset, "id" | "asset_tag" | "barcode" | "serial_number">;

const same = (a: string | null, b: string) => a != null && a.trim().toLowerCase() === b.toLowerCase();

/** Picks the asset a scan refers to. Priority: id, then asset_tag, then barcode, then serial_number. */
export function matchScannedAsset<T extends Matchable>(candidates: T[], raw: string): T | null {
  const parsed = parseScanValue(raw);
  if (parsed.kind === "empty") return null;
  if (parsed.kind === "asset-id") return candidates.find((asset) => asset.id.toLowerCase() === parsed.id) ?? null;
  return (
    candidates.find((asset) => same(asset.asset_tag, parsed.code)) ??
    candidates.find((asset) => same(asset.barcode, parsed.code)) ??
    candidates.find((asset) => same(asset.serial_number, parsed.code)) ??
    null
  );
}
