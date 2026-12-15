"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Import, LoaderCircle, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { importBatchAction } from "@/app/(desktop)/dashboard/actions";
import { PhotoDropzone } from "@/components/desktop/photo-dropzone";
import { EnumSelect, toOptions } from "@/components/enum-select";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { analyzeScenePhoto } from "@/lib/ai/client";
import { toReviewRows, type BatchReviewRow } from "@/lib/assets/batch";
import type { CompressedImage } from "@/lib/image-compression";
import { uploadAssetImage } from "@/lib/supabase/storage";
import { AI_CONDITIONS, ASSET_CATEGORIES } from "@/lib/validations/asset";

export function BatchImporter() {
  const router = useRouter();
  const [photo, setPhoto] = useState<File | null>(null);
  const [scene, setScene] = useState<CompressedImage | null>(null);
  const [rows, setRows] = useState<BatchReviewRow[] | null>(null);
  const [location, setLocation] = useState("");
  const [analyzing, setAnalyzing] = useState(false);
  const [importing, setImporting] = useState(false);

  const selectedCount = rows?.filter((row) => row.selected).length ?? 0;
  const update = (index: number, patch: Partial<BatchReviewRow>) =>
    setRows((current) => current && current.map((row, i) => (i === index ? { ...row, ...patch } : row)));

  const analyze = async () => {
    if (!photo) return;
    setAnalyzing(true);
    try {
      const result = await analyzeScenePhoto(photo);
      setRows(toReviewRows(result.items));
      setScene(result.scene);
      toast.success(`Found ${result.items.length} item(s). Review them before importing.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "AI analysis failed");
    } finally {
      setAnalyzing(false);
    }
  };

  const importSelected = async () => {
    if (!rows) return;
    if (!location.trim()) return void toast.error("Set a location for the imported assets");
    setImporting(true);
    try {
      // The scene photo becomes each imported asset's photo until someone snaps a close-up.
      const sceneUrl = scene ? await uploadAssetImage(scene.file, "scene") : null;
      const result = await importBatchAction(rows, location, sceneUrl);
      if (!result.ok) throw new Error(result.error);
      toast.success(`Imported ${result.data} asset(s)`);
      setRows(null);
      setPhoto(null);
      setScene(null);
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Import failed");
    } finally {
      setImporting(false);
    }
  };

  const allSelected = rows !== null && rows.length > 0 && selectedCount === rows.length;

  return (
    <div className="grid gap-6">
      <div className="grid gap-3 sm:grid-cols-[minmax(0,420px)_auto] sm:items-end">
        <PhotoDropzone
          label="Wide photo of a desk, room, rack or shelf"
          file={photo}
          onFile={(file) => {
            setPhoto(file);
            setRows(null);
          }}
          disabled={analyzing || importing}
        />
        <Button onClick={analyze} disabled={!photo || analyzing || importing} className="justify-self-start">
          {analyzing ? <LoaderCircle data-icon="inline-start" className="animate-spin" aria-hidden /> : <Sparkles data-icon="inline-start" aria-hidden />}
          {analyzing ? "Detecting assets…" : "Detect assets with AI"}
        </Button>
      </div>

      {rows && (
        <section aria-labelledby="review-title" className="grid gap-3">
          <div className="flex flex-wrap items-end gap-3">
            <h2 id="review-title" className="mr-auto font-medium">
              Review {rows.length} detected item(s)
            </h2>
            <div className="grid gap-1.5">
              <Label htmlFor="batch-location">Shared location *</Label>
              <Input id="batch-location" className="w-64" value={location} onChange={(event) => setLocation(event.target.value)} placeholder="e.g. HQ · Store room B" />
            </div>
            <Button onClick={importSelected} disabled={importing || selectedCount === 0}>
              {importing ? <LoaderCircle data-icon="inline-start" className="animate-spin" aria-hidden /> : <Import data-icon="inline-start" aria-hidden />}
              Import selected assets ({selectedCount})
            </Button>
          </div>

          <Card className="py-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10">
                    <Checkbox
                      aria-label="Select all"
                      checked={allSelected}
                      onCheckedChange={(checked) => setRows(rows.map((row) => ({ ...row, selected: checked === true })))}
                    />
                  </TableHead>
                  <TableHead>Name</TableHead>
                  <TableHead className="w-44">Category</TableHead>
                  <TableHead className="w-32">Condition</TableHead>
                  <TableHead>Brand</TableHead>
                  <TableHead>AI notes</TableHead>
                  <TableHead className="w-24">Confidence</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row, index) => (
                  <TableRow key={index} data-state={row.selected ? "selected" : undefined} className={row.selected ? undefined : "opacity-50"}>
                    <TableCell>
                      <Checkbox
                        aria-label={`Import ${row.name}`}
                        checked={row.selected}
                        onCheckedChange={(checked) => update(index, { selected: checked === true })}
                      />
                    </TableCell>
                    <TableCell>
                      <Input aria-label="Name" value={row.name} onChange={(event) => update(index, { name: event.target.value })} />
                    </TableCell>
                    <TableCell>
                      <EnumSelect label="Category" value={row.category} options={toOptions(ASSET_CATEGORIES)} onChange={(value) => update(index, { category: value as BatchReviewRow["category"] })} />
                    </TableCell>
                    <TableCell>
                      <EnumSelect label="Condition" value={row.condition} options={toOptions(AI_CONDITIONS)} onChange={(value) => update(index, { condition: value as BatchReviewRow["condition"] })} />
                    </TableCell>
                    <TableCell>
                      <Input aria-label="Brand" value={row.brand ?? ""} onChange={(event) => update(index, { brand: event.target.value || null })} />
                    </TableCell>
                    <TableCell className="max-w-72 text-xs whitespace-normal text-muted-foreground">{row.notes}</TableCell>
                    <TableCell>
                      <Badge variant={row.confidence >= 80 ? "default" : row.confidence >= 50 ? "secondary" : "destructive"}>{row.confidence}%</Badge>
                    </TableCell>
                  </TableRow>
                ))}
                {rows.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={7} className="py-10 text-center text-muted-foreground">
                      No trackable assets were detected. Try a closer or better-lit photo.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </Card>
        </section>
      )}
    </div>
  );
}
