"use client";

import { useState } from "react";
import { ImageOff, LoaderCircle } from "lucide-react";
import { toast } from "sonner";
import { assignAssetAction, flagMaintenanceAction } from "@/app/(mobile)/m/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { Asset } from "@/types/asset";

export const STATUS_VARIANT: Record<Asset["status"], "default" | "secondary" | "outline" | "destructive"> = {
  Available: "secondary",
  Assigned: "default",
  Maintenance: "outline",
  Lost: "destructive",
};

export function vibrate(ms: number) {
  navigator.vibrate?.(ms);
}

/** Thumbnail that opens full-screen on tap. */
export function ZoomablePhoto({ src, label, className }: { src: string | null; label: string; className?: string }) {
  const [open, setOpen] = useState(false);
  if (!src) {
    return (
      <div className={`flex items-center justify-center rounded-xl bg-muted text-muted-foreground ${className ?? ""}`} aria-label={`${label}: no photo`}>
        <ImageOff className="size-5" aria-hidden />
      </div>
    );
  }
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label={`Zoom ${label}`} className={`overflow-hidden rounded-xl bg-muted ${className ?? ""}`}>
        {/* eslint-disable-next-line @next/next/no-img-element -- user photo from Supabase Storage; host is per-deployment */}
        <img src={src} alt={label} className="size-full object-cover" />
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-[100vw] bg-black p-0 sm:max-w-3xl">
          <DialogTitle className="sr-only">{label}</DialogTitle>
          {/* eslint-disable-next-line @next/next/no-img-element -- user photo from Supabase Storage; host is per-deployment */}
          <img src={src} alt={label} className="max-h-[85dvh] w-full object-contain" />
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Header block used by the inventory sheet and the scan drawer. */
export function AssetSummary({ asset, activeLocation }: { asset: Asset; activeLocation?: string | null }) {
  const elsewhere = activeLocation && activeLocation.toLowerCase() !== asset.location.toLowerCase();
  return (
    <div className="flex gap-3">
      <ZoomablePhoto src={asset.image_url} label={`${asset.name} photo`} className="size-20 shrink-0" />
      <div className="grid min-w-0 content-start gap-1">
        <span className="font-mono text-sm font-bold">{asset.asset_tag}</span>
        <span className="truncate font-semibold">{asset.name}</span>
        <span className="flex flex-wrap items-center gap-1.5 text-xs">
          <Badge variant={STATUS_VARIANT[asset.status]}>{asset.status}</Badge>
          <span className="text-muted-foreground">{asset.assigned_to ? `with ${asset.assigned_to}` : "Unassigned"}</span>
        </span>
        <span className="text-xs text-muted-foreground">
          Recorded at <strong className="text-foreground">{asset.location}</strong>
          {activeLocation && (
            <>
              {" · "}You are at{" "}
              <strong className={elsewhere ? "text-amber-700 dark:text-amber-400" : "text-foreground"}>{activeLocation}</strong>
            </>
          )}
        </span>
      </div>
    </div>
  );
}

type Done = (asset: Asset | null, summary: string) => void;

export function AssignForm({ asset, onDone }: { asset: Asset; onDone: Done }) {
  const [assignee, setAssignee] = useState(asset.assigned_to ?? "");
  const [pending, setPending] = useState(false);

  const submit = async (value: string | null) => {
    setPending(true);
    const result = await assignAssetAction(asset.id, value);
    setPending(false);
    if (!result.ok) return void toast.error(result.error);
    vibrate(30);
    toast.success(result.data.summary);
    onDone(result.data.asset, result.data.summary);
  };

  return (
    <form
      className="grid gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        submit(assignee);
      }}
    >
      <Input
        aria-label="Assign to"
        placeholder="Person or team"
        value={assignee}
        onChange={(event) => setAssignee(event.target.value)}
        className="h-12 text-base"
        maxLength={255}
        autoFocus
      />
      <div className="grid grid-cols-2 gap-2">
        {asset.assigned_to && (
          <Button type="button" variant="outline" size="lg" className="h-12" disabled={pending} onClick={() => submit(null)}>
            Release custody
          </Button>
        )}
        <Button type="submit" size="lg" className="col-start-2 h-12" disabled={pending || !assignee.trim()}>
          {pending && <LoaderCircle data-icon="inline-start" className="animate-spin" aria-hidden />}
          Check out
        </Button>
      </div>
    </form>
  );
}

export function MaintenanceForm({ asset, onDone }: { asset: Asset; onDone: Done }) {
  const [note, setNote] = useState("");
  const [pending, setPending] = useState(false);

  return (
    <form
      className="grid gap-2"
      onSubmit={async (event) => {
        event.preventDefault();
        setPending(true);
        const result = await flagMaintenanceAction(asset.id, note || null);
        setPending(false);
        if (!result.ok) return void toast.error(result.error);
        vibrate(30);
        toast.success(result.data.summary);
        onDone(result.data.asset, result.data.summary);
      }}
    >
      <Textarea
        aria-label="What's wrong?"
        placeholder="What's wrong? e.g. cracked screen, won't power on"
        value={note}
        onChange={(event) => setNote(event.target.value)}
        className="text-base"
        rows={3}
        maxLength={500}
        autoFocus
      />
      <Button type="submit" size="lg" variant="destructive" className="h-12" disabled={pending}>
        {pending && <LoaderCircle data-icon="inline-start" className="animate-spin" aria-hidden />}
        Flag for maintenance
      </Button>
    </form>
  );
}
