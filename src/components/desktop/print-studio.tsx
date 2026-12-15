"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import { Printer, Search } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { EnumSelect, toOptions } from "@/components/enum-select";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { ALL, EMPTY_FILTERS, distinctLocations, filterAssets, type AssetFilters } from "@/lib/assets/filters";
import { ASSET_CATEGORIES, ASSET_STATUSES } from "@/lib/validations/asset";
import type { Asset } from "@/types/asset";

export type PrintableAsset = Pick<
  Asset,
  "id" | "asset_tag" | "name" | "category" | "status" | "condition" | "location" | "brand" | "serial_number" | "barcode" | "assigned_to"
>;

const withAll = (values: readonly string[], label: string) => [{ value: ALL, label }, ...toOptions(values)];
const noopSubscribe = () => () => {};

export function PrintStudio({ assets }: { assets: PrintableAsset[] }) {
  // Origin only exists in the browser; "" during SSR, so QR codes render after hydration.
  const origin = useSyncExternalStore(noopSubscribe, () => window.location.origin, () => "");
  const [filters, setFilters] = useState<AssetFilters>(EMPTY_FILTERS);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());

  const locations = useMemo(() => distinctLocations(assets), [assets]);
  const visible = useMemo(() => filterAssets(assets, filters), [assets, filters]);
  const stickers = assets.filter((asset) => selected.has(asset.id));
  const allVisibleSelected = visible.length > 0 && visible.every((asset) => selected.has(asset.id));

  const setFilter = (key: keyof AssetFilters) => (value: string) => setFilters((current) => ({ ...current, [key]: value }));
  const toggle = (id: string, on: boolean) =>
    setSelected((current) => {
      const next = new Set(current);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  const toggleVisible = (on: boolean) =>
    setSelected((current) => {
      const next = new Set(current);
      for (const asset of visible) {
        if (on) next.add(asset.id);
        else next.delete(asset.id);
      }
      return next;
    });

  return (
    <div className="grid gap-6 lg:grid-cols-[360px_1fr] print:block">
      <section aria-label="Choose assets" className="grid content-start gap-3 print:hidden">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input type="search" aria-label="Search assets" placeholder="Search…" className="pl-8" value={filters.query} onChange={(event) => setFilter("query")(event.target.value)} />
        </div>
        <div className="grid grid-cols-3 gap-2">
          <EnumSelect label="Category" value={filters.category} onChange={setFilter("category")} options={withAll(ASSET_CATEGORIES, "All categories")} />
          <EnumSelect label="Status" value={filters.status} onChange={setFilter("status")} options={withAll(ASSET_STATUSES, "All statuses")} />
          <EnumSelect label="Location" value={filters.location} onChange={setFilter("location")} options={withAll(locations, "All locations")} />
        </div>
        <label className="flex items-center gap-2 text-sm">
          <Checkbox checked={allVisibleSelected} onCheckedChange={(checked) => toggleVisible(checked === true)} />
          Select all {visible.length} shown
        </label>
        <ul className="max-h-[60dvh] divide-y overflow-y-auto rounded-xl ring-1 ring-foreground/10">
          {visible.map((asset) => (
            <li key={asset.id}>
              <label className="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-muted/50">
                <Checkbox checked={selected.has(asset.id)} onCheckedChange={(checked) => toggle(asset.id, checked === true)} />
                <span className="font-mono text-xs">{asset.asset_tag}</span>
                <span className="truncate">{asset.name}</span>
              </label>
            </li>
          ))}
          {visible.length === 0 && <li className="px-3 py-6 text-center text-sm text-muted-foreground">No assets match.</li>}
        </ul>
      </section>

      <section aria-label="Sticker sheet preview" className="grid content-start gap-3">
        <div className="flex items-center gap-3 print:hidden">
          <p className="mr-auto text-sm text-muted-foreground">{stickers.length} sticker(s) selected</p>
          <Button onClick={() => window.print()} disabled={stickers.length === 0 || !origin}>
            <Printer data-icon="inline-start" aria-hidden />
            Print sticker sheet
          </Button>
        </div>
        {stickers.length === 0 ? (
          <p className="rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground print:hidden">
            Pick assets on the left to build a sheet.
          </p>
        ) : (
          <ul className="sticker-sheet grid grid-cols-2 gap-3 md:grid-cols-3 print:grid-cols-3 print:gap-[4mm]">
            {stickers.map((asset) => (
              <li
                key={asset.id}
                className="flex break-inside-avoid items-center gap-3 rounded-lg border border-foreground/20 bg-white p-3 text-black print:rounded-none print:border-black"
              >
                {origin && (
                  <QRCodeSVG
                    value={`${origin}/m/audit?asset=${asset.id}`}
                    size={88}
                    level="M"
                    marginSize={0}
                    title={`QR code for ${asset.asset_tag}`}
                    className="shrink-0"
                  />
                )}
                <div className="min-w-0">
                  <p className="font-mono text-base font-bold leading-tight">{asset.asset_tag}</p>
                  <p className="line-clamp-2 text-xs leading-snug">{asset.name}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
