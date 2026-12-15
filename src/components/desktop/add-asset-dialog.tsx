"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, Plus, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { createAssetAction } from "@/app/(desktop)/dashboard/actions";
import { AssetFormFields, applyAiResult, useAssetForm } from "@/components/asset-form-fields";
import { PhotoDropzone } from "@/components/desktop/photo-dropzone";
import { useUserRole } from "@/components/providers/role-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { analyzeAssetPhotos } from "@/lib/ai/client";
import { assetToFormValues } from "@/lib/assets/form";
import { compressImage, type CompressedImage } from "@/lib/image-compression";
import { uploadAssetImage } from "@/lib/supabase/storage";
import type { AIExtractionResult } from "@/types/asset";

function confidenceVariant(confidence: number) {
  return confidence >= 80 ? "default" : confidence >= 50 ? "secondary" : "destructive";
}

export function AddAssetDialog() {
  const router = useRouter();
  const { isAdmin } = useUserRole();
  const form = useAssetForm();
  const [open, setOpen] = useState(false);
  const [itemPhoto, setItemPhoto] = useState<File | null>(null);
  const [labelPhoto, setLabelPhoto] = useState<File | null>(null);
  // Compressed copies from the AI step, reused on save so photos aren't compressed twice.
  const [compressed, setCompressed] = useState<{ item: CompressedImage | null; label: CompressedImage | null; source: [File | null, File | null] } | null>(null);
  const [ai, setAi] = useState<AIExtractionResult | null>(null);
  const [aiFields, setAiFields] = useState<ReadonlySet<string>>(new Set());
  const [extracting, setExtracting] = useState(false);
  const [saving, setSaving] = useState(false);

  const reset = () => {
    form.reset(assetToFormValues());
    setItemPhoto(null);
    setLabelPhoto(null);
    setCompressed(null);
    setAi(null);
    setAiFields(new Set());
  };

  const extract = async () => {
    if (!itemPhoto) return;
    setExtracting(true);
    try {
      const { result, item, label } = await analyzeAssetPhotos(itemPhoto, labelPhoto);
      setAi(result);
      setAiFields(applyAiResult(form, result));
      setCompressed({ item, label, source: [itemPhoto, labelPhoto] });
      toast.success("Details extracted. Review every field before saving.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "AI extraction failed");
    } finally {
      setExtracting(false);
    }
  };

  const save = form.handleSubmit(async (values) => {
    setSaving(true);
    try {
      const reuse = compressed && compressed.source[0] === itemPhoto && compressed.source[1] === labelPhoto;
      const [item, label] = await Promise.all([
        itemPhoto ? (reuse && compressed.item) || compressImage(itemPhoto) : null,
        labelPhoto ? (reuse && compressed.label) || compressImage(labelPhoto) : null,
      ]);
      const [image_url, label_image_url] = await Promise.all([
        item ? uploadAssetImage(item.file, "item") : null,
        label ? uploadAssetImage(label.file, "label") : null,
      ]);

      const result = await createAssetAction({ values, image_url, label_image_url, ai_metadata: ai });
      if (!result.ok) throw new Error(result.error);
      toast.success(`Saved ${result.data.asset_tag}`);
      setOpen(false);
      reset();
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save the asset");
    } finally {
      setSaving(false);
    }
  });

  const busy = extracting || saving;

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && setOpen(next)}>
      <DialogTrigger render={<Button />}>
        <Plus data-icon="inline-start" aria-hidden />
        Add asset
      </DialogTrigger>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Add asset</DialogTitle>
          <DialogDescription>
            Drop photos and let AI fill in the details, or type everything in yourself. Nothing is saved until you
            review the form and press Save.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-3 rounded-xl bg-muted/40 p-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <PhotoDropzone label="1. Overall item photo" file={itemPhoto} onFile={setItemPhoto} disabled={busy} />
          <PhotoDropzone
            label="2. Serial / label sticker close-up"
            hint="Optional, improves serial number OCR"
            file={labelPhoto}
            onFile={setLabelPhoto}
            disabled={busy}
          />
          <div className="grid gap-2">
            <Button type="button" onClick={extract} disabled={!itemPhoto || busy}>
              {extracting ? <LoaderCircle data-icon="inline-start" className="animate-spin" aria-hidden /> : <Sparkles data-icon="inline-start" aria-hidden />}
              {extracting ? "Extracting…" : "Extract details with AI"}
            </Button>
            {ai && (
              <Badge variant={confidenceVariant(ai.confidence)} className="justify-self-center">
                AI confidence {ai.confidence}%
              </Badge>
            )}
          </div>
        </div>

        {ai && ai.fields_to_verify.length > 0 && (
          <p role="status" className="rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
            AI was unsure about: {ai.fields_to_verify.join(", ").replace(/_/g, " ")}. Those fields are outlined in amber.
          </p>
        )}

        <form id="add-asset-form" onSubmit={save} noValidate>
          <AssetFormFields form={form} isAdmin={isAdmin} aiFields={aiFields} verifyFields={new Set(ai?.fields_to_verify ?? [])} />
        </form>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={reset} disabled={busy}>
            Clear
          </Button>
          <Button type="submit" form="add-asset-form" disabled={busy}>
            {saving && <LoaderCircle data-icon="inline-start" className="animate-spin" aria-hidden />}
            {saving ? "Saving…" : "Save asset"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
