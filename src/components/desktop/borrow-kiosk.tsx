"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Camera, CheckCircle2, LoaderCircle, ScanLine, Webcam } from "lucide-react";
import { toast } from "sonner";
import { borrowAssetAction, returnAssetAction } from "@/app/(desktop)/dashboard/kiosk/actions";
import type { KioskCandidate, KioskScanResponse } from "@/app/api/kiosk/scan/route";
import { EnumSelect, toOptions } from "@/components/enum-select";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { borrowBlocker } from "@/lib/assets/loans";
import { cn } from "@/lib/utils";
import { ASSET_CONDITIONS } from "@/lib/validations/asset";

type Source = "camera" | "webcam";
type Target = Pick<KioskCandidate, "id" | "asset_tag" | "name" | "category" | "status" | "condition" | "location">;

const AUTO_SCAN_MS = 2500;
const percent = (value: number) => `${(value * 100).toFixed(2)}%`;

async function requestScan(frame: Blob | null): Promise<KioskScanResponse> {
  const response = await fetch("/api/kiosk/scan", {
    method: "POST",
    headers: frame ? { "Content-Type": frame.type || "image/jpeg" } : undefined,
    body: frame,
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new Error(body?.error ?? `Scan failed (HTTP ${response.status})`);
  return body as KioskScanResponse;
}

export function BorrowKiosk() {
  const router = useRouter();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [source, setSource] = useState<Source>("camera");
  const [webcamReady, setWebcamReady] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [autoScan, setAutoScan] = useState(false);
  const [result, setResult] = useState<KioskScanResponse | null>(null);
  const [picked, setPicked] = useState<KioskCandidate | null>(null);
  const [borrower, setBorrower] = useState("");
  const [dueOn, setDueOn] = useState("");
  const [returnCondition, setReturnCondition] = useState<string>("unchanged");
  const [saving, setSaving] = useState(false);

  // Webcam source: open the camera only while that source is selected.
  useEffect(() => {
    if (source !== "webcam") return;
    let stream: MediaStream | null = null;
    let cancelled = false;
    navigator.mediaDevices
      ?.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 960 } }, audio: false })
      .then((media) => {
        if (cancelled) return media.getTracks().forEach((track) => track.stop());
        stream = media;
        if (videoRef.current) {
          videoRef.current.srcObject = media;
          void videoRef.current.play();
        }
        setWebcamReady(true);
      })
      .catch(() => toast.error("Could not open the webcam. Allow camera access in the browser."));
    return () => {
      cancelled = true;
      stream?.getTracks().forEach((track) => track.stop());
      setWebcamReady(false);
    };
  }, [source]);

  const grabWebcamFrame = useCallback(async (): Promise<Blob> => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) throw new Error("Webcam is not ready yet");
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext("2d")?.drawImage(video, 0, 0);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
    if (!blob) throw new Error("Could not read a webcam frame");
    return blob;
  }, []);

  const scan = useCallback(
    async () => {
      setScanning(true);
      try {
        const next = await requestScan(source === "webcam" ? await grabWebcamFrame() : null);
        setResult(next);
        setPicked(null);
        setReturnCondition("unchanged");
        if (next.asset || next.candidates.length) setAutoScan(false); // something to act on: stop and wait
        return next;
      } catch (error) {
        setAutoScan(false);
        toast.error(error instanceof Error ? error.message : "Scan failed");
        return null;
      } finally {
        setScanning(false);
      }
    },
    [source, grabWebcamFrame],
  );

  useEffect(() => {
    if (!autoScan || scanning) return;
    const timer = setTimeout(() => void scan(), AUTO_SCAN_MS);
    return () => clearTimeout(timer);
  }, [autoScan, scanning, scan]);

  const reset = () => {
    setResult(null);
    setPicked(null);
    setBorrower("");
    setDueOn("");
    setReturnCondition("unchanged");
  };

  const itemIndex = result?.item
    ? result.detections.findIndex(
        (d) => d.label === result.item?.label && d.confidence === result.item?.confidence && d.box.x === result.item?.box.x,
      )
    : -1;
  const target: Target | null = result?.asset ?? picked;
  const openLoan = result?.asset ? result.openLoan : null;
  const blocker = target && !openLoan ? borrowBlocker(target, false) : null;

  const confirmBorrow = async () => {
    if (!target || !result) return;
    setSaving(true);
    const outcome = await borrowAssetAction({
      assetId: target.id,
      borrower,
      dueOn: dueOn || null,
      captureUrl: result.captureUrl,
      detection: result.item
        ? {
            label: result.item.label,
            confidence: result.item.confidence,
            model: result.model,
            category_check: result.categoryCheck,
            qr_read: Boolean(result.asset),
          }
        : null,
    });
    setSaving(false);
    if (!outcome.ok) return void toast.error(outcome.error);
    toast.success(outcome.data.summary);
    reset();
    router.refresh();
  };

  const confirmReturn = async () => {
    if (!target) return;
    setSaving(true);
    const outcome = await returnAssetAction({
      assetId: target.id,
      condition: returnCondition === "unchanged" ? null : (returnCondition as (typeof ASSET_CONDITIONS)[number]),
    });
    setSaving(false);
    if (!outcome.ok) return void toast.error(outcome.error);
    toast.success(outcome.data.summary);
    reset();
    router.refresh();
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
      <Card className="gap-3 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <div role="radiogroup" aria-label="Camera source" className="flex gap-1 rounded-md border p-1">
            {(
              [
                ["camera", "Kiosk camera", Camera],
                ["webcam", "This device's webcam", Webcam],
              ] as const
            ).map(([value, label, Icon]) => (
              <Button
                key={value}
                role="radio"
                aria-checked={source === value}
                size="sm"
                variant={source === value ? "secondary" : "ghost"}
                onClick={() => setSource(value)}
              >
                <Icon className="size-4" aria-hidden /> {label}
              </Button>
            ))}
          </div>
          <div className="ml-auto flex items-center gap-2">
            <Checkbox id="auto-scan" checked={autoScan} onCheckedChange={(checked) => setAutoScan(checked === true)} />
            <Label htmlFor="auto-scan" className="text-sm">
              Keep scanning until an item is found
            </Label>
          </div>
        </div>

        <div className="relative overflow-hidden rounded-md border bg-muted">
          {source === "webcam" && (
            <video
              ref={videoRef}
              muted
              playsInline
              className={cn("w-full", result && "hidden")}
              aria-label="Webcam preview"
            />
          )}
          {result ? (
            <div className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element -- a data URL frame, not an optimisable asset */}
              <img src={result.image} alt="Last scanned frame" className="block w-full" />
              {result.detections.map((detection, index) => {
                const isItem = index === itemIndex;
                return (
                  <div
                    key={index}
                    className={cn(
                      "absolute border-2",
                      isItem ? "border-emerald-500" : "border-white/70 border-dashed",
                    )}
                    style={{
                      left: percent(detection.box.x),
                      top: percent(detection.box.y),
                      width: percent(detection.box.w),
                      height: percent(detection.box.h),
                    }}
                  >
                    <span
                      className={cn(
                        "absolute -top-5 left-0 rounded px-1 text-xs text-white",
                        isItem ? "bg-emerald-600" : "bg-black/60",
                      )}
                    >
                      {detection.label} {Math.round(detection.confidence * 100)}%
                    </span>
                  </div>
                );
              })}
            </div>
          ) : (
            source === "camera" && (
              <div className="flex aspect-[4/3] items-center justify-center text-sm text-muted-foreground">
                Press Scan to take a photo with the kiosk camera
              </div>
            )
          )}
        </div>

        <div className="flex gap-2">
          <Button onClick={() => void scan()} disabled={scanning || (source === "webcam" && !webcamReady)}>
            {scanning ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : <ScanLine className="size-4" aria-hidden />}
            {scanning ? "Scanning…" : "Scan"}
          </Button>
          {result && (
            <Button variant="outline" onClick={reset} disabled={saving}>
              Clear
            </Button>
          )}
        </div>
      </Card>

      <Card className="gap-4 p-4">
        {!result && <p className="text-sm text-muted-foreground">Scan an item to borrow or return it.</p>}

        {result && !target && (
          <div className="space-y-3">
            {result.item ? (
              <p className="text-sm">
                Camera sees a <strong>{result.item.label}</strong> ({Math.round(result.item.confidence * 100)}%)
                {result.item.category ? ` · ${result.item.category}` : ""}. No asset QR tag was read.
              </p>
            ) : (
              <p className="text-sm text-muted-foreground">No item recognised. Hold it closer, with the QR sticker facing the camera.</p>
            )}
            {result.qrCodes.length > 0 && (
              <p className="text-sm text-amber-600">A QR code was read but it doesn&apos;t match any asset: {result.qrCodes[0]}</p>
            )}
            {result.candidates.length > 0 && (
              <div className="space-y-2">
                <p className="text-sm font-medium">Or pick the asset (available {result.item?.category}):</p>
                <ul className="max-h-72 space-y-1 overflow-y-auto">
                  {result.candidates.map((candidate) => (
                    <li key={candidate.id}>
                      <Button variant="outline" className="h-auto w-full justify-start py-2 text-left" onClick={() => setPicked(candidate)}>
                        <span className="font-mono text-xs">{candidate.asset_tag}</span>
                        <span className="truncate">{candidate.name}</span>
                        <span className="ml-auto text-xs text-muted-foreground">{candidate.location}</span>
                      </Button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {target && (
          <div className="space-y-4">
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs text-muted-foreground">{target.asset_tag}</span>
                <Badge variant="outline">{target.status}</Badge>
              </div>
              <p className="text-lg font-medium">{target.name}</p>
              <p className="text-sm text-muted-foreground">
                {target.category} · {target.location}
              </p>
            </div>

            {result?.asset ? (
              result.categoryCheck === "match" ? (
                <p className="flex items-center gap-1 text-sm text-emerald-600">
                  <CheckCircle2 className="size-4" aria-hidden /> QR tag read, and the camera sees a matching {result.item?.label}.
                </p>
              ) : result.categoryCheck === "mismatch" ? (
                <p className="flex items-center gap-1 text-sm text-amber-600">
                  <AlertTriangle className="size-4" aria-hidden /> QR tag says {target.category}, but the camera sees a{" "}
                  {result.item?.label}. Check the sticker is on the right item.
                </p>
              ) : (
                <p className="text-sm text-muted-foreground">QR tag read. The camera couldn&apos;t confirm the item type.</p>
              )
            ) : (
              <p className="flex items-center gap-1 text-sm text-amber-600">
                <AlertTriangle className="size-4" aria-hidden /> Picked by hand from the camera&apos;s guess. Make sure it&apos;s the right one.
              </p>
            )}

            {openLoan ? (
              <div className="space-y-3">
                <p className="text-sm">
                  On loan to <strong>{openLoan.borrower}</strong>
                  {openLoan.due_on ? `, due ${openLoan.due_on}` : ""}.
                </p>
                <div className="space-y-1">
                  <Label>Condition on return</Label>
                  <EnumSelect
                    label="Condition on return"
                    value={returnCondition}
                    onChange={setReturnCondition}
                    options={[{ value: "unchanged", label: `Unchanged (${target.condition})` }, ...toOptions(ASSET_CONDITIONS)]}
                  />
                </div>
                <Button onClick={() => void confirmReturn()} disabled={saving} className="w-full">
                  {saving && <LoaderCircle className="size-4 animate-spin" aria-hidden />} Confirm return
                </Button>
              </div>
            ) : blocker ? (
              <p className="text-sm text-destructive">{blocker}</p>
            ) : (
              <div className="space-y-3">
                <div className="space-y-1">
                  <Label htmlFor="borrower">Borrower</Label>
                  <Input id="borrower" value={borrower} onChange={(event) => setBorrower(event.target.value)} placeholder="Name or staff ID" maxLength={255} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="due-on">Due back (optional)</Label>
                  <Input id="due-on" type="date" value={dueOn} onChange={(event) => setDueOn(event.target.value)} />
                </div>
                <Button onClick={() => void confirmBorrow()} disabled={saving || !borrower.trim()} className="w-full">
                  {saving && <LoaderCircle className="size-4 animate-spin" aria-hidden />} Confirm borrow
                </Button>
              </div>
            )}
          </div>
        )}
      </Card>
    </div>
  );
}
