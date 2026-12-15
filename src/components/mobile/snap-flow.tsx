"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Camera, CheckCircle2, ImagePlus, LoaderCircle, MapPin, Plus, ScanText, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { createAssetAction } from "@/app/(desktop)/dashboard/actions";
import { AssetFormFields, applyAiResult, useAssetForm } from "@/components/asset-form-fields";
import { vibrate } from "@/components/mobile/asset-pieces";
import { useActiveLocation } from "@/components/mobile/use-active-location";
import { useUserRole } from "@/components/providers/role-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { analyzeAssetPhotos } from "@/lib/ai/client";
import { assetToFormValues } from "@/lib/assets/form";
import { compressImage, type CompressedImage } from "@/lib/image-compression";
import { uploadAssetImage } from "@/lib/supabase/storage";
import type { AIExtractionResult } from "@/types/asset";

type Step = "capture" | "label" | "analyzing" | "review" | "saved";

/** Hidden file input + big button. capture="environment" opens the rear camera on phones. */
function PhotoButton({
  onFile,
  camera,
  children,
  variant = "default",
  className,
}: {
  onFile: (file: File) => void;
  camera: boolean;
  children: React.ReactNode;
  variant?: "default" | "outline" | "secondary";
  className?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <Button type="button" variant={variant} size="lg" className={className} onClick={() => input.current?.click()}>
        {children}
      </Button>
      <input
        ref={input}
        type="file"
        accept="image/*"
        {...(camera ? { capture: "environment" as const } : {})}
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file?.type.startsWith("image/")) onFile(file);
        }}
      />
    </>
  );
}

function Preview({ file, className }: { file: File; className?: string }) {
  // shortcut: object URLs are never revoked (a few per snap, freed on page unload); revoke on unmount if snapping hundreds per session.
  const [url] = useState(() => URL.createObjectURL(file));
  // eslint-disable-next-line @next/next/no-img-element -- local capture preview
  return <img src={url} alt="Captured photo" className={className} />;
}

export function SnapFlow() {
  const router = useRouter();
  const params = useSearchParams();
  const barcode = params.get("barcode")?.slice(0, 255) ?? "";
  const { isAdmin } = useUserRole();
  const { location } = useActiveLocation();

  const [step, setStep] = useState<Step>("capture");
  const [item, setItem] = useState<File | null>(null);
  const [label, setLabel] = useState<File | null>(null);
  const [compressed, setCompressed] = useState<{ item: CompressedImage; label: CompressedImage | null } | null>(null);
  const [ai, setAi] = useState<AIExtractionResult | null>(null);
  const [aiFields, setAiFields] = useState<ReadonlySet<string>>(new Set());
  const [saved, setSaved] = useState<{ id: string; tag: string } | null>(null);
  const form = useAssetForm({ location: location ?? "", barcode: barcode || null });

  const startReview = () => {
    // Active Field Location and ?barcode= are applied when the form opens, so a room change since load is respected.
    if (location && !form.getValues("location")) form.setValue("location", location);
    if (barcode && !form.getValues("barcode")) form.setValue("barcode", barcode);
    setStep("review");
  };

  const analyze = async (itemFile: File, labelFile: File | null) => {
    setStep("analyzing");
    try {
      const result = await analyzeAssetPhotos(itemFile, labelFile);
      setCompressed({ item: result.item, label: result.label });
      setAi(result.result);
      setAiFields(applyAiResult(form, result.result));
      vibrate(30);
    } catch (error) {
      toast.error(error instanceof Error ? `${error.message}. Fill the form manually.` : "AI failed. Fill the form manually.");
    }
    startReview();
  };

  const save = form.handleSubmit(async (values) => {
    try {
      const [itemImage, labelImage] = await Promise.all([
        item ? compressed?.item ?? compressImage(item) : null,
        label ? (compressed ? compressed.label : null) ?? compressImage(label) : null,
      ]);
      const [image_url, label_image_url] = await Promise.all([
        itemImage ? uploadAssetImage(itemImage.file, "item") : null,
        labelImage ? uploadAssetImage(labelImage.file, "label") : null,
      ]);
      const result = await createAssetAction({ values, image_url, label_image_url, ai_metadata: ai });
      if (!result.ok) throw new Error(result.error);
      vibrate(50);
      setSaved({ id: result.data.id, tag: result.data.asset_tag });
      setStep("saved");
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save the asset");
    }
  });

  const snapNext = () => {
    form.reset(assetToFormValues({ location: location ?? "" }));
    setItem(null);
    setLabel(null);
    setCompressed(null);
    setAi(null);
    setAiFields(new Set());
    setSaved(null);
    setStep("capture");
    if (barcode) router.replace("/m/snap"); // the scanned barcode belonged to the previous item
  };

  if (step === "capture") {
    return (
      <div className="grid gap-4">
        <h1 className="text-xl font-semibold">Snap new asset</h1>
        {barcode && (
          <p className="rounded-xl bg-muted p-3 text-sm">
            Registering barcode <span className="font-mono font-semibold">{barcode}</span>
          </p>
        )}
        <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
          <MapPin className="size-4" aria-hidden /> {location ?? "No active location set"}
        </p>
        <PhotoButton
          camera
          className="h-48 flex-col gap-3 rounded-3xl text-lg"
          onFile={(file) => {
            setItem(file);
            setStep("label");
          }}
        >
          <Camera className="size-10" aria-hidden />
          Take overall item photo
        </PhotoButton>
        <PhotoButton
          camera={false}
          variant="outline"
          className="h-12"
          onFile={(file) => {
            setItem(file);
            setStep("label");
          }}
        >
          <ImagePlus data-icon="inline-start" aria-hidden />
          Choose from gallery
        </PhotoButton>
        <Button variant="ghost" onClick={startReview}>
          Skip photos, enter details manually
        </Button>
      </div>
    );
  }

  if (step === "label" && item) {
    return (
      <div className="grid gap-4">
        <Preview file={item} className="aspect-[4/3] w-full rounded-3xl object-cover" />
        <PhotoButton
          camera
          variant="outline"
          className="h-14 text-base"
          onFile={(file) => {
            setLabel(file);
            analyze(item, file);
          }}
        >
          <Plus data-icon="inline-start" aria-hidden />
          Add serial sticker close-up
        </PhotoButton>
        <Button size="lg" className="h-14 text-base" onClick={() => analyze(item, null)}>
          <Sparkles data-icon="inline-start" aria-hidden />
          Analyze with AI now →
        </Button>
        <Button variant="ghost" onClick={startReview}>
          Fill in manually instead
        </Button>
      </div>
    );
  }

  if (step === "analyzing" && item) {
    return (
      <div className="grid gap-4" role="status" aria-live="polite">
        <div className="relative overflow-hidden rounded-3xl">
          <Preview file={item} className="aspect-[4/3] w-full object-cover brightness-75" />
          <span className="scan-line absolute inset-x-0 h-1 bg-emerald-400 shadow-[0_0_16px_4px] shadow-emerald-400/70" aria-hidden />
          {label && <Preview file={label} className="absolute right-3 bottom-3 size-20 rounded-xl border-2 border-white object-cover" />}
        </div>
        <p className="flex items-center justify-center gap-2 text-center font-medium">
          <ScanText className="size-5 animate-pulse" aria-hidden />
          Gemini is reading item{label ? " & serial label" : ""}…
        </p>
      </div>
    );
  }

  if (step === "saved" && saved) {
    return (
      <div className="grid gap-4 pt-6 text-center">
        <CheckCircle2 className="mx-auto size-16 text-emerald-600" aria-hidden />
        <h1 className="text-xl font-semibold">Saved {saved.tag}</h1>
        <p className="text-sm text-muted-foreground">{location ? `Location: ${location}` : "No active location set"}</p>
        <Button size="lg" className="h-14 text-base" onClick={snapNext}>
          <Camera data-icon="inline-start" aria-hidden />
          Snap next item in this room
        </Button>
        <Button size="lg" variant="outline" className="h-12" nativeButton={false} render={<Link href={`/m/audit?asset=${saved.id}`} />}>
          Open this asset
        </Button>
      </div>
    );
  }

  // review
  return (
    <form onSubmit={save} noValidate className="grid gap-4">
      <div className="flex items-center gap-3">
        {item && <Preview file={item} className="size-16 rounded-xl object-cover" />}
        <div className="grid gap-1">
          <h1 className="text-lg font-semibold">Check the details</h1>
          {ai ? (
            <Badge variant={ai.confidence >= 80 ? "default" : ai.confidence >= 50 ? "secondary" : "destructive"}>
              AI confidence {ai.confidence}%
            </Badge>
          ) : (
            <span className="text-sm text-muted-foreground">Manual entry</span>
          )}
        </div>
      </div>
      {ai && ai.fields_to_verify.length > 0 && (
        <p role="status" className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          Please check the amber fields: {ai.fields_to_verify.join(", ").replace(/_/g, " ")}.
        </p>
      )}
      <AssetFormFields form={form} isAdmin={isAdmin} aiFields={aiFields} verifyFields={new Set(ai?.fields_to_verify ?? [])} />
      <div className="sticky bottom-[calc(5rem+env(safe-area-inset-bottom))] grid grid-cols-[auto_1fr] gap-2 bg-muted/95 py-2 backdrop-blur">
        <Button type="button" variant="outline" size="lg" className="h-14" onClick={snapNext} disabled={form.formState.isSubmitting}>
          Restart
        </Button>
        <Button type="submit" size="lg" className="h-14 text-base" disabled={form.formState.isSubmitting}>
          {form.formState.isSubmitting && <LoaderCircle data-icon="inline-start" className="animate-spin" aria-hidden />}
          Confirm &amp; save asset
        </Button>
      </div>
    </form>
  );
}
