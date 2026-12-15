"use client";

import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, Download, ImageOff, LayoutGrid, Rows3, Search } from "lucide-react";
import { AddAssetDialog } from "@/components/desktop/add-asset-dialog";
import { AssetDetailSheet } from "@/components/desktop/asset-detail-sheet";
import { EnumSelect, toOptions } from "@/components/enum-select";
import { useUserRole } from "@/components/providers/role-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { assetsToCsv } from "@/lib/assets/csv";
import {
  ALL,
  EMPTY_FILTERS,
  distinctLocations,
  filterAssets,
  sortAssets,
  type AssetFilters,
  type SortDirection,
  type SortKey,
} from "@/lib/assets/filters";
import { formatCurrency, formatDate } from "@/lib/format";
import { ASSET_CATEGORIES, ASSET_CONDITIONS, ASSET_STATUSES } from "@/lib/validations/asset";
import type { Asset } from "@/types/asset";

const withAll = (values: readonly string[], allLabel: string) => [{ value: ALL, label: allLabel }, ...toOptions(values)];

const STATUS_VARIANT: Record<Asset["status"], "default" | "secondary" | "outline" | "destructive"> = {
  Available: "secondary",
  Assigned: "default",
  Maintenance: "outline",
  Lost: "destructive",
};

function downloadCsv(assets: Asset[], includeFinancial: boolean) {
  // BOM so Excel opens UTF-8 correctly.
  const blob = new Blob(["﻿", assetsToCsv(assets, { includeFinancial })], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = Object.assign(document.createElement("a"), {
    href: url,
    download: `assets-${new Date().toISOString().slice(0, 10)}.csv`,
  });
  link.click();
  URL.revokeObjectURL(url);
}

function SortableHead({
  label,
  column,
  sort,
  onSort,
  className,
}: {
  label: string;
  column: SortKey;
  sort: { key: SortKey; direction: SortDirection };
  onSort: (key: SortKey) => void;
  className?: string;
}) {
  const active = sort.key === column;
  const Icon = !active ? ArrowUpDown : sort.direction === "asc" ? ArrowUp : ArrowDown;
  return (
    <TableHead aria-sort={active ? (sort.direction === "asc" ? "ascending" : "descending") : "none"} className={className}>
      <button type="button" onClick={() => onSort(column)} className="inline-flex items-center gap-1 hover:text-foreground">
        {label}
        <Icon className="size-3.5 opacity-60" aria-hidden />
      </button>
    </TableHead>
  );
}

export function InventoryManager({ assets }: { assets: Asset[] }) {
  const { isAdmin } = useUserRole();
  const [filters, setFilters] = useState<AssetFilters>(EMPTY_FILTERS);
  const [sort, setSort] = useState<{ key: SortKey; direction: SortDirection }>({ key: "updated_at", direction: "desc" });
  const [view, setView] = useState<"table" | "grid">("table");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const locations = useMemo(() => distinctLocations(assets), [assets]);
  const visible = useMemo(
    () => sortAssets(filterAssets(assets, filters), sort.key, sort.direction),
    [assets, filters, sort],
  );
  // Look up by id so the open sheet shows fresh data after router.refresh().
  const selected = assets.find((asset) => asset.id === selectedId) ?? null;

  const setFilter = (key: keyof AssetFilters) => (value: string) => setFilters((current) => ({ ...current, [key]: value }));
  const onSort = (key: SortKey) =>
    setSort((current) => ({ key, direction: current.key === key && current.direction === "asc" ? "desc" : "asc" }));
  const sortProps = { sort, onSort };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="mr-auto text-2xl font-semibold tracking-tight">Inventory</h1>
        {isAdmin && (
          <Button variant="outline" onClick={() => downloadCsv(visible, true)} disabled={visible.length === 0}>
            <Download data-icon="inline-start" aria-hidden />
            Export filtered CSV
          </Button>
        )}
        <AddAssetDialog />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-64 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            type="search"
            aria-label="Search assets"
            placeholder="Search name, tag, serial, barcode, brand, assignee…"
            className="pl-8"
            value={filters.query}
            onChange={(event) => setFilter("query")(event.target.value)}
          />
        </div>
        <EnumSelect className="w-40" label="Category" value={filters.category} onChange={setFilter("category")} options={withAll(ASSET_CATEGORIES, "All categories")} />
        <EnumSelect className="w-36" label="Status" value={filters.status} onChange={setFilter("status")} options={withAll(ASSET_STATUSES, "All statuses")} />
        <EnumSelect className="w-36" label="Condition" value={filters.condition} onChange={setFilter("condition")} options={withAll(ASSET_CONDITIONS, "All conditions")} />
        <EnumSelect className="w-40" label="Location" value={filters.location} onChange={setFilter("location")} options={withAll(locations, "All locations")} />
        <Tabs value={view} onValueChange={(value) => setView(value as "table" | "grid")}>
          <TabsList>
            <TabsTrigger value="table" aria-label="Table view">
              <Rows3 aria-hidden />
            </TabsTrigger>
            <TabsTrigger value="grid" aria-label="Thumbnail grid view">
              <LayoutGrid aria-hidden />
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      <p className="text-sm text-muted-foreground" aria-live="polite">
        Showing {visible.length} of {assets.length} assets
      </p>

      {view === "table" ? (
        <Card className="py-0">
          <Table>
            <TableHeader>
              <TableRow>
                <SortableHead label="Tag" column="asset_tag" {...sortProps} />
                <SortableHead label="Name" column="name" {...sortProps} />
                <SortableHead label="Category" column="category" {...sortProps} />
                <SortableHead label="Status" column="status" {...sortProps} />
                <SortableHead label="Condition" column="condition" {...sortProps} />
                <SortableHead label="Location" column="location" {...sortProps} />
                <TableHead>Assigned to</TableHead>
                {isAdmin && <SortableHead label="Price" column="purchase_price" className="text-right" {...sortProps} />}
                <SortableHead label="Updated" column="updated_at" {...sortProps} />
              </TableRow>
            </TableHeader>
            <TableBody>
              {visible.map((asset) => (
                <TableRow key={asset.id} className="cursor-pointer" onClick={() => setSelectedId(asset.id)}>
                  <TableCell className="font-mono text-xs">{asset.asset_tag}</TableCell>
                  <TableCell className="max-w-64 truncate font-medium">
                    {/* Real button so keyboard users can open the detail sheet */}
                    <button type="button" className="text-left hover:underline" onClick={() => setSelectedId(asset.id)}>
                      {asset.name}
                    </button>
                  </TableCell>
                  <TableCell>{asset.category}</TableCell>
                  <TableCell>
                    <Badge variant={STATUS_VARIANT[asset.status]}>{asset.status}</Badge>
                  </TableCell>
                  <TableCell>{asset.condition}</TableCell>
                  <TableCell>{asset.location}</TableCell>
                  <TableCell>{asset.assigned_to ?? "—"}</TableCell>
                  {isAdmin && <TableCell className="text-right tabular-nums">{formatCurrency(asset.purchase_price)}</TableCell>}
                  <TableCell className="text-muted-foreground">{formatDate(asset.updated_at)}</TableCell>
                </TableRow>
              ))}
              {visible.length === 0 && (
                <TableRow>
                  <TableCell colSpan={isAdmin ? 9 : 8} className="py-10 text-center text-muted-foreground">
                    No assets match these filters.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </Card>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {visible.map((asset) => (
            <li key={asset.id}>
              <button
                type="button"
                onClick={() => setSelectedId(asset.id)}
                className="w-full overflow-hidden rounded-xl text-left ring-1 ring-foreground/10 transition hover:ring-foreground/30 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
              >
                {asset.image_url ? (
                  // eslint-disable-next-line @next/next/no-img-element -- user photo from Supabase Storage; host is per-deployment
                  <img src={asset.image_url} alt="" loading="lazy" className="aspect-[4/3] w-full bg-muted object-cover" />
                ) : (
                  <div className="flex aspect-[4/3] items-center justify-center bg-muted text-muted-foreground">
                    <ImageOff className="size-6" aria-hidden />
                  </div>
                )}
                <div className="grid gap-1 p-3">
                  <span className="font-mono text-xs text-muted-foreground">{asset.asset_tag}</span>
                  <span className="truncate font-medium">{asset.name}</span>
                  <span className="flex items-center gap-2 text-xs text-muted-foreground">
                    <Badge variant={STATUS_VARIANT[asset.status]}>{asset.status}</Badge>
                    <span className="truncate">{asset.location}</span>
                  </span>
                </div>
              </button>
            </li>
          ))}
          {visible.length === 0 && <li className="col-span-full py-10 text-center text-muted-foreground">No assets match these filters.</li>}
        </ul>
      )}

      <AssetDetailSheet asset={selected} onClose={() => setSelectedId(null)} />
    </div>
  );
}
