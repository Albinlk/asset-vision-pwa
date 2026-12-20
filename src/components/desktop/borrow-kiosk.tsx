"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeftRight,
  Camera,
  CheckCircle2,
  LoaderCircle,
  Pause,
  Play,
  QrCode,
  ScanFace,
  Undo2,
  Webcam,
} from "lucide-react";
import { toast } from "sonner";
import { borrowAssetAction, returnAssetAction } from "@/app/(desktop)/dashboard/kiosk/actions";
import type { KioskCandidate, KioskScanResponse } from "@/app/api/kiosk/scan/route";
import { EnumSelect, toOptions } from "@/components/enum-select";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { borrowBlocker } from "@/lib/assets/loans";
import type { BorrowerOption } from "@/lib/data/borrowers";
import { similarityPercent } from "@/lib/kiosk/faces";
import { cn } from "@/lib/utils";
import { ASSET_CONDITIONS } from "@/lib/validations/asset";

type Source = "camera" | "webcam";
type Target = Pick<KioskCandidate, "id" | "asset_tag" | "name" | "category" | "status" | "condition" | "location">;
type Done = { kind: "borrow" | "return"; summary: string };

/** Pause between live scans; the next one starts only after the last one finishes. */
const AUTO_SCAN_MS = 0;
/** How long the "done" screen stays before the kiosk is ready for the next person. */
const DONE_MS = 4000;
/** Borrower picker value for "someone not on the list" (name typed by hand). */
const TYPED = "__typed";
const NONE = "__none";
const percent = (value: number) => `${(value * 100).toFixed(2)}%`;

/** Local date as yyyy-mm-dd, `days` from today (what <input type="date"> expects). */
function dateFromToday(days: number) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

const DUE_PRESETS = [
  { label: "Today", days: 0 },
  { label: "Tomorrow", days: 1 },
  { label: "1 week", days: 7 },
  { label: "2 weeks", days: 14 },
] as const;

async function requestScan(frame: Blob | null, confirm: string | null): Promise<KioskScanResponse> {
  const response = await fetch(`/api/kiosk/scan${confirm ? `?confirm=${encodeURIComponent(confirm)}` : ""}`, {
    method: "POST",
    headers: frame ? { "Content-Type": frame.type || "image/jpeg" } : undefined,
    body: frame,
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new Error(body?.error ?? `Scan failed (HTTP ${response.status})`);
  return body as KioskScanResponse;
}

const borrowerLabel = (borrower: Pick<BorrowerOption, "full_name" | "member_id">) =>
  borrower.member_id ? `${borrower.full_name} (${borrower.member_id})` : borrower.full_name;

export function BorrowKiosk({ borrowers }: { borrowers: BorrowerOption[] }) {
  const router = useRouter();
  const videoRef = useRef<HTMLVideoElement>(null);
  // The previous frame's item guess; the server stops on a guess only when two frames in a row agree.
  const guessRef = useRef<string | null>(null);
  const [source, setSource] = useState<Source>("camera");
  const [webcamReady, setWebcamReady] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [autoScan, setAutoScan] = useState(true);
  const [scanError, setScanError] = useState<string | null>(null);
  const [result, setResult] = useState<KioskScanResponse | null>(null);
  const [picked, setPicked] = useState<KioskCandidate | null>(null);
  const [borrowerChoice, setBorrowerChoice] = useState(borrowers.length ? NONE : TYPED);
  const [typedName, setTypedName] = useState("");
  const [dueOn, setDueOn] = useState("");
  const [returnCondition, setReturnCondition] = useState<string>("unchanged");
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState<Done | null>(null);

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
        const next = await requestScan(source === "webcam" ? await grabWebcamFrame() : null, guessRef.current);
        guessRef.current = next.candidates.length && next.item?.category ? next.item.category : null;
        setScanError(null);
        setResult(next);
        setPicked(null);
        setReturnCondition("unchanged");
        // A confident face match preselects the borrower; they still confirm. Otherwise they pick by hand.
        if (next.face.decision.kind === "match") setBorrowerChoice(next.face.decision.best.borrower_id);
        else setBorrowerChoice(borrowers.length ? NONE : TYPED);
        if (next.hit) setAutoScan(false); // something to act on: stop and wait
        return next;
      } catch (error) {
        setAutoScan(false);
        setScanError(error instanceof Error ? error.message : "Scan failed");
        return null;
      } finally {
        setScanning(false);
      }
    },
    [source, grabWebcamFrame, borrowers.length],
  );

  useEffect(() => {
    if (!autoScan || scanning || done || (source === "webcam" && !webcamReady)) return;
    const timer = setTimeout(() => void scan(), AUTO_SCAN_MS);
    return () => clearTimeout(timer);
  }, [autoScan, scanning, done, scan, source, webcamReady]);

  const reset = useCallback(() => {
    guessRef.current = null;
    setResult(null);
    setPicked(null);
    setBorrowerChoice(borrowers.length ? NONE : TYPED);
    setTypedName("");
    setDueOn("");
    setReturnCondition("unchanged");
    setScanError(null);
    setDone(null);
    setAutoScan(true); // back to live scanning for the next person
  }, [borrowers.length]);

  // After a borrow or return, show the confirmation briefly, then get ready for the next person.
  useEffect(() => {
    if (!done) return;
    const timer = setTimeout(reset, DONE_MS);
    return () => clearTimeout(timer);
  }, [done, reset]);

  const itemIndex = result?.item
    ? result.detections.findIndex(
        (d) => d.label === result.item?.label && d.confidence === result.item?.confidence && d.box.x === result.item?.box.x,
      )
    : -1;
  const target: Target | null = result?.asset ?? picked;
  const openLoan = result?.asset ? result.openLoan : null;
  const blocker = target && !openLoan ? borrowBlocker(target, false) : null;
  const step = done ? 3 : target ? 2 : 1;

  const face = result?.face ?? null;
  const faceGuess = face && face.decision.kind !== "none" ? face.decision.best : null;
  const chosenBorrower =
    borrowerChoice === TYPED || borrowerChoice === NONE
      ? null
      : (borrowers.find((b) => b.id === borrowerChoice) ??
        (faceGuess?.borrower_id === borrowerChoice ? { id: faceGuess.borrower_id, full_name: faceGuess.full_name, member_id: faceGuess.member_id } : null));
  const borrowerName = borrowerChoice === TYPED ? typedName.trim() : (chosenBorrower?.full_name ?? "");
  // "face" only when the person confirmed the camera's guess; picking anyone else from the list is "list".
  const identifiedByFace = Boolean(chosenBorrower && faceGuess && chosenBorrower.id === faceGuess.borrower_id);
  const borrowerOptions = [
    { value: NONE, label: "Choose who is borrowing…" },
    ...borrowers.map((b) => ({ value: b.id, label: borrowerLabel(b) })),
    ...(faceGuess && !borrowers.some((b) => b.id === faceGuess.borrower_id)
      ? [{ value: faceGuess.borrower_id, label: borrowerLabel(faceGuess) }]
      : []),
    { value: TYPED, label: "Someone not on the list (type a name)" },
  ];

  const confirmBorrow = async () => {
    if (!target || !result) return;
    setSaving(true);
    const outcome = await borrowAssetAction({
      assetId: target.id,
      borrower: borrowerName,
      borrowerId: chosenBorrower?.id ?? null,
      borrowerSource: borrowerChoice === TYPED ? "typed" : identifiedByFace ? "face" : "list",
      faceSimilarity: identifiedByFace && faceGuess ? faceGuess.similarity : null,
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
    setDone({ kind: "borrow", summary: outcome.data.summary });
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
    setDone({ kind: "return", summary: outcome.data.summary });
    router.refresh();
  };

  // The last scan saw nothing worth asking about: keep showing the how-to instead of an empty "which item?".
  const nothingFound = Boolean(result && !result.item && !result.qrCodes.length && !result.candidates.length);
  // Live view while looking for an item; the frozen frame once something was found (or live scanning is paused).
  const showLive = autoScan && !done;

  return (
    <div className="space-y-4">
      <Steps step={step} />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <Card className="gap-3 p-4">
          <div className="relative overflow-hidden rounded-md border bg-muted">
            {source === "webcam" && (
              <video
                ref={videoRef}
                muted
                playsInline
                className={cn("w-full", result && !showLive && "hidden")}
                aria-label="Webcam preview"
              />
            )}
            {source === "camera" && showLive && (
              // eslint-disable-next-line @next/next/no-img-element -- an MJPEG live stream, not an optimisable asset
              <img src="/api/kiosk/stream" alt="Live kiosk camera" className="block w-full" />
            )}
            {result && !showLive && (
              // eslint-disable-next-line @next/next/no-img-element -- a data URL frame, not an optimisable asset
              <img src={result.image} alt="Last scanned frame" className="block w-full" />
            )}
            {/* Boxes from the latest scan, drawn over the live view or over the frozen frame once something is found. */}
            {result?.detections.map((detection, index) => {
              const isItem = index === itemIndex;
              return (
                <div
                  key={index}
                  className={cn("absolute border-2", isItem ? "border-emerald-500" : "border-white/70 border-dashed")}
                  style={{
                    left: percent(detection.box.x),
                    top: percent(detection.box.y),
                    width: percent(detection.box.w),
                    height: percent(detection.box.h),
                  }}
                >
                  <span
                    className={cn("absolute -top-5 left-0 rounded px-1 text-xs text-white", isItem ? "bg-emerald-600" : "bg-black/60")}
                  >
                    {detection.label} {Math.round(detection.confidence * 100)}%
                  </span>
                </div>
              );
            })}
            {face?.box && (
              <div
                className="absolute border-2 border-sky-500"
                style={{ left: percent(face.box.x), top: percent(face.box.y), width: percent(face.box.w), height: percent(face.box.h) }}
              >
                <span className="absolute -bottom-5 left-0 whitespace-nowrap rounded bg-sky-600 px-1 text-xs text-white">
                  {faceGuess ? `${faceGuess.full_name} ${similarityPercent(faceGuess.similarity)}%` : "face"}
                </span>
              </div>
            )}
            {source === "camera" && !showLive && !result && (
              <div className="flex aspect-[4/3] items-center justify-center text-sm text-muted-foreground">Camera paused</div>
            )}
            <StatusPill
              state={scanError ? "error" : done ? "done" : target ? "found" : showLive ? "live" : "paused"}
            />
          </div>

          {scanError && (
            <div role="alert" className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm">
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden />
              <div className="flex-1">
                <p className="font-medium">The camera stopped</p>
                <p className="text-muted-foreground">{scanError}</p>
              </div>
              <Button size="sm" onClick={reset}>
                Try again
              </Button>
            </div>
          )}

          {/* Rarely needed controls, kept small and out of the way. */}
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <span>Camera:</span>
            <div role="radiogroup" aria-label="Camera source" className="flex gap-1 rounded-md border p-0.5">
              {(
                [
                  ["camera", "Kiosk", Camera],
                  ["webcam", "This device", Webcam],
                ] as const
              ).map(([value, label, Icon]) => (
                <Button
                  key={value}
                  role="radio"
                  aria-checked={source === value}
                  size="xs"
                  variant={source === value ? "secondary" : "ghost"}
                  onClick={() => setSource(value)}
                >
                  <Icon aria-hidden /> {label}
                </Button>
              ))}
            </div>
            {!target && !done && (
              <Button size="xs" variant="ghost" className="ml-auto" onClick={() => (autoScan ? setAutoScan(false) : reset())}>
                {autoScan ? <Pause aria-hidden /> : <Play aria-hidden />}
                {autoScan ? "Pause camera" : "Resume camera"}
              </Button>
            )}
          </div>
        </Card>

        <Card className="gap-4 p-5">
          {done ? (
            <DonePanel done={done} onNext={reset} />
          ) : !result || (!target && (showLive || nothingFound)) ? (
            <Instructions scanning={showLive} />
          ) : !target ? (
            <div className="space-y-4">
              <h2 className="text-lg font-semibold">Which item is this?</h2>
              {result.item ? (
                <p className="text-sm">
                  It looks like a <strong>{result.item.label}</strong>
                  {result.item.category ? ` (${result.item.category})` : ""}, but no QR sticker was read.
                </p>
              ) : null}
              {result.qrCodes.length > 0 && (
                <p className="flex items-start gap-1 text-sm text-amber-600">
                  <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden /> A QR code was read, but it isn&apos;t one of
                  our asset stickers.
                </p>
              )}
              {result.candidates.length > 0 ? (
                <div className="space-y-2">
                  <p className="text-sm font-medium">Tap the matching item:</p>
                  <ul className="max-h-72 space-y-1.5 overflow-y-auto">
                    {result.candidates.map((candidate) => (
                      <li key={candidate.id}>
                        <Button
                          variant="outline"
                          className="h-auto w-full justify-start py-3 text-left"
                          onClick={() => setPicked(candidate)}
                        >
                          <span className="font-mono text-xs text-muted-foreground">{candidate.asset_tag}</span>
                          <span className="truncate font-medium">{candidate.name}</span>
                          <span className="ml-auto text-xs text-muted-foreground">{candidate.location}</span>
                        </Button>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">Hold the QR sticker closer to the camera and try again.</p>
              )}
              <Button variant="outline" className="w-full" onClick={reset}>
                <Undo2 aria-hidden /> Scan again
              </Button>
            </div>
          ) : (
            <div className="space-y-5">
              <div className="space-y-1">
                <Badge className={cn("px-2.5 py-0.5 text-sm", openLoan ? "bg-amber-500 text-white" : "bg-sky-600 text-white")}>
                  <ArrowLeftRight aria-hidden /> {openLoan ? "Return" : "Borrow"}
                </Badge>
                <p className="pt-1 text-xl font-semibold leading-tight">{target.name}</p>
                <p className="text-sm text-muted-foreground">
                  <span className="font-mono">{target.asset_tag}</span> · {target.category} · {target.location}
                </p>
              </div>

              <ItemCheck result={result} target={target} />

              {openLoan ? (
                <div className="space-y-4">
                  <p className="rounded-md bg-muted p-3 text-sm">
                    Borrowed by <strong>{openLoan.borrower}</strong>
                    {openLoan.due_on ? `, due back ${openLoan.due_on}` : ""}.
                  </p>
                  <div className="space-y-1.5">
                    <Label>How is it now?</Label>
                    <EnumSelect
                      label="Condition on return"
                      value={returnCondition}
                      onChange={setReturnCondition}
                      options={[{ value: "unchanged", label: `Same as before (${target.condition})` }, ...toOptions(ASSET_CONDITIONS)]}
                    />
                  </div>
                  <Button size="lg" onClick={() => void confirmReturn()} disabled={saving} className="h-11 w-full text-base">
                    {saving ? <LoaderCircle className="animate-spin" aria-hidden /> : <CheckCircle2 aria-hidden />} Confirm return
                  </Button>
                </div>
              ) : blocker ? (
                <p className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">{blocker}</p>
              ) : (
                <div className="space-y-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="borrower">Who is borrowing?</Label>
                    <FaceNote face={face} chosenId={chosenBorrower?.id ?? null} onAccept={(id) => setBorrowerChoice(id)} />
                    <EnumSelect id="borrower" label="Borrower" value={borrowerChoice} onChange={setBorrowerChoice} options={borrowerOptions} />
                    {borrowerChoice === TYPED && (
                      <Input
                        aria-label="Borrower name"
                        value={typedName}
                        onChange={(event) => setTypedName(event.target.value)}
                        placeholder="Name or staff ID"
                        maxLength={255}
                        autoFocus
                      />
                    )}
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="due-on">Return by (optional)</Label>
                    <div className="flex flex-wrap gap-1.5">
                      {DUE_PRESETS.map(({ label, days }) => {
                        const value = dateFromToday(days);
                        return (
                          <Button
                            key={label}
                            size="sm"
                            variant={dueOn === value ? "secondary" : "outline"}
                            aria-pressed={dueOn === value}
                            onClick={() => setDueOn(dueOn === value ? "" : value)}
                          >
                            {label}
                          </Button>
                        );
                      })}
                    </div>
                    <Input id="due-on" type="date" value={dueOn} onChange={(event) => setDueOn(event.target.value)} />
                  </div>
                  <Button
                    size="lg"
                    onClick={() => void confirmBorrow()}
                    disabled={saving || !borrowerName}
                    className="h-11 w-full text-base"
                  >
                    {saving ? <LoaderCircle className="animate-spin" aria-hidden /> : <CheckCircle2 aria-hidden />}
                    {borrowerName ? `Confirm borrow for ${borrowerName}` : "Choose who is borrowing first"}
                  </Button>
                </div>
              )}

              <Button variant="ghost" className="w-full" onClick={reset} disabled={saving}>
                Cancel, scan a different item
              </Button>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

const STEPS = ["Show the item", "Confirm", "Done"] as const;

/** 1-2-3 progress strip so people always know where they are. */
function Steps({ step }: { step: number }) {
  return (
    <ol className="grid grid-cols-3 gap-2" aria-label="Progress">
      {STEPS.map((label, index) => {
        const number = index + 1;
        const state = number < step ? "done" : number === step ? "current" : "todo";
        return (
          <li
            key={label}
            aria-current={state === "current" ? "step" : undefined}
            className={cn(
              "flex items-center gap-2 rounded-md border px-3 py-2 text-sm",
              state === "current" && "border-primary bg-primary/5 font-medium",
              state === "todo" && "text-muted-foreground",
            )}
          >
            <span
              className={cn(
                "flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold",
                state === "done" ? "bg-emerald-600 text-white" : state === "current" ? "bg-primary text-primary-foreground" : "bg-muted",
              )}
            >
              {state === "done" ? <CheckCircle2 className="size-4" aria-hidden /> : number}
            </span>
            {label}
          </li>
        );
      })}
    </ol>
  );
}

const PILL = {
  live: { text: "Live · looking for an item", className: "bg-black/60 text-white", dot: "bg-emerald-400 animate-pulse" },
  found: { text: "Item found", className: "bg-emerald-600 text-white", dot: "bg-white" },
  paused: { text: "Paused", className: "bg-black/60 text-white", dot: "bg-zinc-400" },
  done: { text: "Saved", className: "bg-emerald-600 text-white", dot: "bg-white" },
  error: { text: "Camera stopped", className: "bg-destructive text-white", dot: "bg-white" },
} as const;

/** What the camera is doing, on top of the video so it is seen where people are looking. */
function StatusPill({ state }: { state: keyof typeof PILL }) {
  const pill = PILL[state];
  return (
    <div
      role="status"
      className={cn("absolute left-3 top-3 flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium", pill.className)}
    >
      <span className={cn("size-2 rounded-full", pill.dot)} aria-hidden />
      {pill.text}
    </div>
  );
}

function Instructions({ scanning }: { scanning: boolean }) {
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <span className="flex size-10 items-center justify-center rounded-full bg-primary/10 text-primary">
          <QrCode className="size-5" aria-hidden />
        </span>
        <div>
          <h2 className="text-lg font-semibold">Borrow or return an item</h2>
          <p className="text-sm text-muted-foreground">{scanning ? "The camera is watching. No button to press." : "Resume the camera to start."}</p>
        </div>
      </div>
      <ol className="space-y-3 text-sm">
        {[
          ["Hold the item up to the camera", "with its QR sticker facing the lens, about an arm's length away."],
          ["Look at the camera", "if you're enrolled in Face ID, it fills in your name."],
          ["Check and confirm", "the details appear here; nothing is saved until you confirm."],
        ].map(([title, detail], index) => (
          <li key={title} className="flex gap-3">
            <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold">{index + 1}</span>
            <span>
              <strong>{title}</strong> {detail}
            </span>
          </li>
        ))}
      </ol>
      <p className="text-xs text-muted-foreground">Returning something? Just show it. The kiosk knows it&apos;s on loan.</p>
    </div>
  );
}

function DonePanel({ done, onNext }: { done: Done; onNext: () => void }) {
  return (
    <div className="flex flex-col items-center gap-3 py-6 text-center" role="status">
      <CheckCircle2 className="size-14 text-emerald-600" aria-hidden />
      <h2 className="text-xl font-semibold">{done.kind === "borrow" ? "Borrowed. Enjoy!" : "Returned. Thank you!"}</h2>
      <p className="text-sm text-muted-foreground">{done.summary}</p>
      <p className="text-xs text-muted-foreground">Ready for the next person in a few seconds…</p>
      <Button variant="outline" onClick={onNext}>
        Next item now
      </Button>
    </div>
  );
}

/** How sure the kiosk is that this is the right item. */
function ItemCheck({ result, target }: { result: KioskScanResponse | null; target: Target }) {
  if (!result?.asset) {
    return (
      <p className="flex items-start gap-1.5 text-sm text-amber-600">
        <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden /> Chosen by hand. Make sure it&apos;s the right one.
      </p>
    );
  }
  if (result.categoryCheck === "match") {
    return (
      <p className="flex items-start gap-1.5 text-sm text-emerald-600">
        <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden /> QR sticker read, and the item looks right.
      </p>
    );
  }
  if (result.categoryCheck === "mismatch") {
    return (
      <p className="flex items-start gap-1.5 text-sm text-amber-600">
        <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden /> The sticker says {target.category}, but the camera sees a{" "}
        {result.item?.label}. Check the sticker is on the right item.
      </p>
    );
  }
  return (
    <p className="flex items-start gap-1.5 text-sm text-emerald-600">
      <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden /> QR sticker read.
    </p>
  );
}

/** What face recognition made of the person at the kiosk, with a one-tap "that's me" for a possible match. */
function FaceNote({
  face,
  chosenId,
  onAccept,
}: {
  face: KioskScanResponse["face"] | null;
  chosenId: string | null;
  onAccept: (borrowerId: string) => void;
}) {
  if (!face) return null;
  if (face.error) return <p className="text-xs text-muted-foreground">Face ID is unavailable right now. Choose your name below.</p>;
  if (face.decision.kind === "none") {
    return (
      <p className="text-xs text-muted-foreground">
        {face.count ? "Face not recognised." : "No face seen."} Choose your name below.
      </p>
    );
  }

  const { best } = face.decision;
  const percentMatch = similarityPercent(best.similarity);
  if (chosenId === best.borrower_id) {
    return (
      <p className="flex items-center gap-1 text-sm text-emerald-600">
        <ScanFace className="size-4" aria-hidden /> Recognised as <strong>{best.full_name}</strong> ({percentMatch}% match). Not you?
        Choose your name below.
      </p>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm text-amber-600">
      <ScanFace className="size-4" aria-hidden />
      <span>
        {face.decision.kind === "match" ? "Recognised" : "Possibly"} {best.full_name} ({percentMatch}%).
      </span>
      <Button size="sm" variant="outline" onClick={() => onAccept(best.borrower_id)}>
        That&apos;s me
      </Button>
    </div>
  );
}
