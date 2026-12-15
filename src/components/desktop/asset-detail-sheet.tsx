"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { deleteAssetAction, getAssetLogsAction, updateAssetAction } from "@/app/(desktop)/dashboard/actions";
import { AssetFormFields, useAssetForm } from "@/components/asset-form-fields";
import { useUserRole } from "@/components/providers/role-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import type { LogWithActor } from "@/lib/data/assets";
import { formatCurrency, formatDate, formatDateTime } from "@/lib/format";
import type { Asset } from "@/types/asset";

function Photo({ src, label }: { src: string | null; label: string }) {
  return (
    <figure className="grid gap-1">
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element -- user photo from Supabase Storage; host is per-deployment
        <img src={src} alt={label} className="aspect-[4/3] w-full rounded-lg bg-muted object-cover" />
      ) : (
        <div className="flex aspect-[4/3] items-center justify-center rounded-lg bg-muted text-xs text-muted-foreground">No photo</div>
      )}
      <figcaption className="text-xs text-muted-foreground">{label}</figcaption>
    </figure>
  );
}

function AuditTrail({ assetId }: { assetId: string }) {
  const [logs, setLogs] = useState<LogWithActor[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    getAssetLogsAction(assetId).then((result) => {
      if (cancelled) return;
      if (result.ok) setLogs(result.data);
      else setError(result.error);
    });
    return () => {
      cancelled = true;
    };
  }, [assetId]);

  if (error) return <p className="text-sm text-destructive">{error}</p>;
  if (!logs) return <Skeleton className="h-24 w-full" />;
  if (logs.length === 0) return <p className="text-sm text-muted-foreground">No history yet.</p>;
  return (
    <ol className="relative grid gap-3 border-l pl-4">
      {logs.map((log) => (
        <li key={log.id} className="text-sm">
          <span className="absolute -left-[5px] mt-1.5 size-2.5 rounded-full bg-primary" aria-hidden />
          <div className="flex items-center gap-2">
            <Badge variant="outline">{log.action_type.replace("_", " ")}</Badge>
            <time className="text-xs text-muted-foreground" dateTime={log.created_at}>
              {formatDateTime(log.created_at)}
            </time>
          </div>
          <p>{log.summary}</p>
          <p className="text-xs text-muted-foreground">by {log.actor?.full_name ?? log.actor?.email ?? "unknown user"}</p>
        </li>
      ))}
    </ol>
  );
}

function EditForm({ asset, onDone }: { asset: Asset; onDone: () => void }) {
  const router = useRouter();
  const { isAdmin } = useUserRole();
  const form = useAssetForm(asset);

  const save = form.handleSubmit(async (values) => {
    const result = await updateAssetAction(asset.id, values);
    if (!result.ok) return void toast.error(result.error);
    toast.success(result.data ?? "No changes");
    onDone();
    router.refresh();
  });

  return (
    <form onSubmit={save} noValidate className="grid gap-4">
      <AssetFormFields form={form} isAdmin={isAdmin} />
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={form.formState.isSubmitting}>
          {form.formState.isSubmitting && <LoaderCircle data-icon="inline-start" className="animate-spin" aria-hidden />}
          Save changes
        </Button>
      </div>
    </form>
  );
}

function DeleteAssetButton({ asset, onDeleted }: { asset: Asset; onDeleted: () => void }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  const remove = async () => {
    setPending(true);
    const result = await deleteAssetAction(asset.id);
    setPending(false);
    if (!result.ok) return void toast.error(result.error);
    toast.success(`Deleted ${asset.asset_tag}`);
    onDeleted();
    router.refresh();
  };

  return (
    <Dialog>
      <DialogTrigger render={<Button variant="destructive" size="sm" />}>
        <Trash2 data-icon="inline-start" aria-hidden />
        Delete
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delete {asset.asset_tag}?</DialogTitle>
          <DialogDescription>
            This permanently removes “{asset.name}”, its photos and its whole audit trail. It cannot be undone.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
          <Button variant="destructive" onClick={remove} disabled={pending}>
            {pending && <LoaderCircle data-icon="inline-start" className="animate-spin" aria-hidden />}
            Delete permanently
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const DETAILS: { key: keyof Asset; label: string; admin?: boolean; format?: (value: never) => string }[] = [
  { key: "category", label: "Category" },
  { key: "status", label: "Status" },
  { key: "condition", label: "Condition" },
  { key: "location", label: "Location" },
  { key: "assigned_to", label: "Assigned to" },
  { key: "brand", label: "Brand" },
  { key: "model", label: "Model" },
  { key: "serial_number", label: "Serial number" },
  { key: "barcode", label: "Barcode" },
  { key: "purchase_price", label: "Purchase price", admin: true, format: formatCurrency },
  { key: "purchase_date", label: "Purchase date", admin: true, format: formatDate },
  { key: "last_audited_at", label: "Last audited", format: formatDateTime },
  { key: "updated_at", label: "Last updated", format: formatDateTime },
];

export function AssetDetailSheet({ asset, onClose }: { asset: Asset | null; onClose: () => void }) {
  const { isAdmin } = useUserRole();
  const [editing, setEditing] = useState(false);

  return (
    <Sheet
      open={asset !== null}
      onOpenChange={(open) => {
        if (!open) {
          setEditing(false);
          onClose();
        }
      }}
    >
      <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-xl">
        {asset && (
          <>
            <SheetHeader>
              <SheetTitle>
                <span className="font-mono">{asset.asset_tag}</span> · {asset.name}
              </SheetTitle>
              <SheetDescription>Registered {formatDate(asset.created_at)}</SheetDescription>
            </SheetHeader>
            <div className="grid gap-6 px-4 pb-6">
              <div className="grid grid-cols-2 gap-3">
                <Photo src={asset.image_url} label="Overall item" />
                <Photo src={asset.label_image_url} label="Serial / label" />
              </div>

              {editing ? (
                <EditForm key={asset.updated_at} asset={asset} onDone={() => setEditing(false)} />
              ) : (
                <>
                  <div className="flex gap-2">
                    <Button size="sm" variant="outline" onClick={() => setEditing(true)}>
                      <Pencil data-icon="inline-start" aria-hidden />
                      Edit
                    </Button>
                    {isAdmin && <DeleteAssetButton asset={asset} onDeleted={onClose} />}
                  </div>
                  <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                    {DETAILS.filter((detail) => isAdmin || !detail.admin).map(({ key, label, format }) => {
                      const value = asset[key];
                      return (
                        <div key={key}>
                          <dt className="text-xs text-muted-foreground">{label}</dt>
                          <dd className="break-words">{format ? format(value as never) : value ? String(value) : "—"}</dd>
                        </div>
                      );
                    })}
                    <div className="col-span-2">
                      <dt className="text-xs text-muted-foreground">Notes</dt>
                      <dd className="whitespace-pre-wrap">{asset.notes || "—"}</dd>
                    </div>
                  </dl>
                </>
              )}

              <section aria-labelledby="audit-trail" className="grid gap-3">
                <h3 id="audit-trail" className="font-medium">
                  Audit trail
                </h3>
                <AuditTrail key={asset.updated_at} assetId={asset.id} />
              </section>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
