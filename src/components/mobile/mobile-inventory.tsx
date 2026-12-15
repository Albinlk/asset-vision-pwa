"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ImageOff, LoaderCircle, Pencil, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { deleteAssetAction, updateAssetAction } from "@/app/(desktop)/dashboard/actions";
import { setStatusAction } from "@/app/(mobile)/m/actions";
import { AssetFormFields, useAssetForm } from "@/components/asset-form-fields";
import { AssignForm, STATUS_VARIANT, ZoomablePhoto, vibrate } from "@/components/mobile/asset-pieces";
import { useUserRole } from "@/components/providers/role-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { ALL, EMPTY_FILTERS, filterAssets, type AssetFilters } from "@/lib/assets/filters";
import { formatCurrency, formatDate, formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { ASSET_CATEGORIES, ASSET_STATUSES } from "@/lib/validations/asset";
import type { Asset } from "@/types/asset";

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "h-9 shrink-0 rounded-full border px-3.5 text-sm whitespace-nowrap",
        active ? "border-primary bg-primary text-primary-foreground" : "bg-background",
      )}
    >
      {children}
    </button>
  );
}

function EditAsset({ asset, onDone }: { asset: Asset; onDone: () => void }) {
  const router = useRouter();
  const { isAdmin } = useUserRole();
  const form = useAssetForm(asset);
  const save = form.handleSubmit(async (values) => {
    const result = await updateAssetAction(asset.id, values);
    if (!result.ok) return void toast.error(result.error);
    vibrate(30);
    toast.success(result.data ?? "No changes");
    onDone();
    router.refresh();
  });
  return (
    <form onSubmit={save} noValidate className="grid gap-4">
      <AssetFormFields form={form} isAdmin={isAdmin} />
      <div className="grid grid-cols-2 gap-2">
        <Button type="button" variant="outline" size="lg" className="h-12" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" size="lg" className="h-12" disabled={form.formState.isSubmitting}>
          {form.formState.isSubmitting && <LoaderCircle data-icon="inline-start" className="animate-spin" aria-hidden />}
          Save
        </Button>
      </div>
    </form>
  );
}

function AssetSheet({ asset, onClose }: { asset: Asset; onClose: () => void }) {
  const router = useRouter();
  const { isAdmin } = useUserRole();
  const [mode, setMode] = useState<"view" | "edit" | "assign" | "delete">("view");
  const [pending, startTransition] = useTransition();

  const refresh = () => startTransition(() => router.refresh());
  const setStatus = async (status: Asset["status"]) => {
    const result = await setStatusAction(asset.id, status);
    if (!result.ok) return void toast.error(result.error);
    vibrate(30);
    toast.success(result.data.summary);
    refresh();
  };
  const remove = async () => {
    const result = await deleteAssetAction(asset.id);
    if (!result.ok) return void toast.error(result.error);
    toast.success(`Deleted ${asset.asset_tag}`);
    onClose();
    refresh();
  };

  const details: [string, string][] = [
    ["Category", asset.category],
    ["Condition", asset.condition],
    ["Location", asset.location],
    ["Assigned to", asset.assigned_to ?? "—"],
    ["Brand / model", [asset.brand, asset.model].filter(Boolean).join(" ") || "—"],
    ["Serial", asset.serial_number ?? "—"],
    ["Barcode", asset.barcode ?? "—"],
    ["Last audited", formatDateTime(asset.last_audited_at)],
    // Auditors' assets arrive with these fields stripped server-side; the rows are hidden too.
    ...(isAdmin
      ? ([
          ["Purchase price", formatCurrency(asset.purchase_price)],
          ["Purchase date", formatDate(asset.purchase_date)],
        ] as [string, string][])
      : []),
  ];

  return (
    <div className="grid max-h-[80dvh] gap-4 overflow-y-auto px-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
      <div className="grid grid-cols-2 gap-2">
        <ZoomablePhoto src={asset.image_url} label="Overall item photo" className="aspect-[4/3] w-full" />
        <ZoomablePhoto src={asset.label_image_url} label="Serial label photo" className="aspect-[4/3] w-full" />
      </div>

      {mode === "edit" ? (
        <EditAsset asset={asset} onDone={() => setMode("view")} />
      ) : mode === "assign" ? (
        <AssignForm
          asset={asset}
          onDone={() => {
            setMode("view");
            refresh();
          }}
        />
      ) : mode === "delete" ? (
        <div className="grid gap-3 rounded-xl border border-destructive/40 p-3">
          <p className="text-sm">
            Permanently delete <strong>{asset.asset_tag}</strong>, its photos and its audit trail? This cannot be undone.
          </p>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" size="lg" className="h-12" onClick={() => setMode("view")}>
              Cancel
            </Button>
            <Button variant="destructive" size="lg" className="h-12" onClick={remove}>
              Delete
            </Button>
          </div>
        </div>
      ) : (
        <>
          <div className="grid gap-2">
            <span className="text-xs font-medium text-muted-foreground">Quick status</span>
            <div className="flex gap-2 overflow-x-auto pb-1">
              {ASSET_STATUSES.map((status) => (
                <Chip key={status} active={asset.status === status} onClick={() => setStatus(status)}>
                  {status}
                </Chip>
              ))}
              {pending && <LoaderCircle className="size-5 shrink-0 animate-spin self-center" aria-label="Updating" />}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" size="lg" className="h-12" onClick={() => setMode("assign")}>
              Assign / release
            </Button>
            <Button variant="outline" size="lg" className="h-12" onClick={() => setMode("edit")}>
              <Pencil data-icon="inline-start" aria-hidden />
              Edit
            </Button>
          </div>
          <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
            {details.map(([label, value]) => (
              <div key={label}>
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className="break-words">{value}</dd>
              </div>
            ))}
            {asset.notes && (
              <div className="col-span-2">
                <dt className="text-xs text-muted-foreground">Notes</dt>
                <dd className="whitespace-pre-wrap">{asset.notes}</dd>
              </div>
            )}
          </dl>
          {isAdmin && (
            <Button variant="destructive" size="lg" className="h-12" onClick={() => setMode("delete")}>
              <Trash2 data-icon="inline-start" aria-hidden />
              Delete asset
            </Button>
          )}
        </>
      )}
    </div>
  );
}

export function MobileInventory({ assets }: { assets: Asset[] }) {
  const [filters, setFilters] = useState<AssetFilters>(EMPTY_FILTERS);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const visible = useMemo(() => filterAssets(assets, filters), [assets, filters]);
  // By id, so the open sheet shows fresh data after router.refresh().
  const selected = assets.find((asset) => asset.id === selectedId) ?? null;
  const toggle = (key: "status" | "category", value: string) =>
    setFilters((current) => ({ ...current, [key]: current[key] === value ? ALL : value }));

  return (
    <div className="grid gap-3">
      <div className="sticky top-[calc(3.5rem+env(safe-area-inset-top))] z-10 -mx-4 grid gap-2 bg-muted/95 px-4 pt-1 pb-2 backdrop-blur">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            type="search"
            aria-label="Search assets"
            placeholder="Search name, tag, serial, barcode…"
            className="h-12 rounded-xl bg-background pl-10 text-base"
            value={filters.query}
            onChange={(event) => setFilters((current) => ({ ...current, query: event.target.value }))}
          />
        </div>
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1" role="group" aria-label="Filter by status and category">
          {ASSET_STATUSES.map((status) => (
            <Chip key={status} active={filters.status === status} onClick={() => toggle("status", status)}>
              {status}
            </Chip>
          ))}
          <span className="w-px shrink-0 bg-border" aria-hidden />
          {ASSET_CATEGORIES.map((category) => (
            <Chip key={category} active={filters.category === category} onClick={() => toggle("category", category)}>
              {category}
            </Chip>
          ))}
        </div>
      </div>

      <p className="text-xs text-muted-foreground" aria-live="polite">
        {visible.length} of {assets.length} assets
      </p>

      <ul className="grid gap-2">
        {visible.map((asset) => (
          <li key={asset.id}>
            <button
              type="button"
              onClick={() => setSelectedId(asset.id)}
              className="flex w-full items-center gap-3 rounded-2xl border bg-background p-2.5 text-left active:scale-[0.99]"
            >
              {asset.image_url ? (
                // eslint-disable-next-line @next/next/no-img-element -- user photo from Supabase Storage; host is per-deployment
                <img src={asset.image_url} alt="" loading="lazy" className="size-16 shrink-0 rounded-xl bg-muted object-cover" />
              ) : (
                <span className="flex size-16 shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground">
                  <ImageOff className="size-5" aria-hidden />
                </span>
              )}
              <span className="grid min-w-0 flex-1 gap-0.5">
                <span className="font-mono text-xs text-muted-foreground">{asset.asset_tag}</span>
                <span className="truncate font-medium">{asset.name}</span>
                <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Badge variant={STATUS_VARIANT[asset.status]}>{asset.status}</Badge>
                  <span className="truncate">{asset.location}</span>
                </span>
              </span>
            </button>
          </li>
        ))}
        {visible.length === 0 && <li className="py-10 text-center text-sm text-muted-foreground">No assets match.</li>}
      </ul>

      <Drawer open={selected !== null} onOpenChange={(open) => !open && setSelectedId(null)}>
        <DrawerContent>
          {selected && (
            <>
              <DrawerHeader>
                <DrawerTitle>
                  <span className="font-mono">{selected.asset_tag}</span> · {selected.name}
                </DrawerTitle>
                <DrawerDescription>Swipe down to close</DrawerDescription>
              </DrawerHeader>
              <AssetSheet key={selected.id} asset={selected} onClose={() => setSelectedId(null)} />
            </>
          )}
        </DrawerContent>
      </Drawer>
    </div>
  );
}
