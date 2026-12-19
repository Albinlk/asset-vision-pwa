"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, ScanFace, UserPlus } from "lucide-react";
import { toast } from "sonner";
import {
  addBorrowerAction,
  deleteBorrowerAction,
  recordFaceConsentAction,
  setBorrowerActiveAction,
  withdrawFaceConsentAction,
} from "@/app/(desktop)/dashboard/borrowers/actions";
import type { EnrolFaceResponse } from "@/app/api/borrowers/[id]/face/route";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { BorrowerRow } from "@/lib/data/borrowers";
import { formatDate } from "@/lib/format";
import { ENROL_RULES, FACE_CONSENT_TEXT } from "@/lib/kiosk/faces";

const RECOMMENDED_SAMPLES = 3;

function FaceStatus({ borrower }: { borrower: BorrowerRow }) {
  if (!borrower.active) return <Badge variant="outline">Inactive</Badge>;
  if (!borrower.face_consent_at) return <span className="text-sm text-muted-foreground">Not set up</span>;
  if (borrower.face_samples === 0) return <Badge variant="secondary">Consent given, no samples</Badge>;
  return (
    <span className="flex flex-col">
      <Badge>Enrolled ({borrower.face_samples})</Badge>
      <span className="mt-1 text-xs text-muted-foreground">Consent {formatDate(borrower.face_consent_at)}</span>
    </span>
  );
}

export function BorrowersManager({ borrowers }: { borrowers: BorrowerRow[] }) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [fullName, setFullName] = useState("");
  const [memberId, setMemberId] = useState("");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [enrolling, setEnrolling] = useState<BorrowerRow | null>(null);

  const refresh = () => startTransition(() => router.refresh());

  const act = async (key: string, action: () => Promise<{ ok: true; data: { summary: string } } | { ok: false; error: string }>) => {
    setBusy(key);
    const result = await action();
    setBusy(null);
    if (!result.ok) return void toast.error(result.error);
    toast.success(result.data.summary);
    refresh();
  };

  const add = async () => {
    await act("add", () => addBorrowerAction({ fullName, memberId, email }));
    setFullName("");
    setMemberId("");
    setEmail("");
  };

  return (
    <div className="space-y-4">
      <Card className="gap-3 p-4">
        <h2 className="font-medium">Add a borrower</h2>
        <div className="grid gap-3 sm:grid-cols-[2fr_1fr_2fr_auto] sm:items-end">
          <div className="space-y-1">
            <Label htmlFor="borrower-name">Full name</Label>
            <Input id="borrower-name" value={fullName} onChange={(e) => setFullName(e.target.value)} maxLength={255} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="borrower-member">Staff/student no. (optional)</Label>
            <Input id="borrower-member" value={memberId} onChange={(e) => setMemberId(e.target.value)} maxLength={64} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="borrower-email">Email (optional)</Label>
            <Input id="borrower-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={255} />
          </div>
          <Button onClick={() => void add()} disabled={!fullName.trim() || busy !== null}>
            {busy === "add" ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : <UserPlus className="size-4" aria-hidden />}
            Add
          </Button>
        </div>
      </Card>

      <Card className="py-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Staff/student no.</TableHead>
              <TableHead>Face ID</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {borrowers.length === 0 && (
              <TableRow>
                <TableCell colSpan={4} className="text-center text-sm text-muted-foreground">
                  No borrowers yet. Add the people who borrow equipment above.
                </TableCell>
              </TableRow>
            )}
            {borrowers.map((borrower) => (
              <TableRow key={borrower.id} className={borrower.active ? undefined : "opacity-60"}>
                <TableCell className="font-medium">
                  {borrower.full_name}
                  {borrower.email && <span className="block text-xs text-muted-foreground">{borrower.email}</span>}
                </TableCell>
                <TableCell className="font-mono text-xs">{borrower.member_id ?? "—"}</TableCell>
                <TableCell>
                  <FaceStatus borrower={borrower} />
                </TableCell>
                <TableCell>
                  <div className="flex flex-wrap justify-end gap-1">
                    {borrower.active && (
                      <Button size="sm" variant="outline" disabled={busy !== null} onClick={() => setEnrolling(borrower)}>
                        <ScanFace className="size-4" aria-hidden /> {borrower.face_samples ? "Add face sample" : "Set up face ID"}
                      </Button>
                    )}
                    {borrower.face_consent_at && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy !== null}
                        onClick={() => {
                          if (!window.confirm(`Delete all face data for ${borrower.full_name}? They can still borrow by picking their name.`)) return;
                          void act(`face-${borrower.id}`, () => withdrawFaceConsentAction(borrower.id));
                        }}
                      >
                        Delete face data
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busy !== null}
                      onClick={() => {
                        if (borrower.active && borrower.face_consent_at && !window.confirm(`Deactivating ${borrower.full_name} also deletes their face data. Continue?`)) return;
                        void act(`active-${borrower.id}`, () => setBorrowerActiveAction(borrower.id, !borrower.active));
                      }}
                    >
                      {borrower.active ? "Deactivate" : "Reactivate"}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-destructive"
                      disabled={busy !== null}
                      onClick={() => {
                        if (!window.confirm(`Delete ${borrower.full_name} and their face data? Past loans keep the name.`)) return;
                        void act(`delete-${borrower.id}`, () => deleteBorrowerAction(borrower.id));
                      }}
                    >
                      Delete
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>

      {enrolling && (
        <FaceEnrolDialog
          key={enrolling.id}
          borrower={enrolling}
          onClose={() => {
            setEnrolling(null);
            refresh();
          }}
        />
      )}
    </div>
  );
}

function FaceEnrolDialog({ borrower, onClose }: { borrower: BorrowerRow; onClose: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [agreed, setAgreed] = useState(false);
  const [consented, setConsented] = useState(Boolean(borrower.face_consent_at));
  const [samples, setSamples] = useState(borrower.face_samples);
  const [ready, setReady] = useState(false);
  const [working, setWorking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  // Open the webcam only once consent is recorded, and close it when the dialog closes.
  useEffect(() => {
    if (!consented) return;
    let stream: MediaStream | null = null;
    let cancelled = false;
    navigator.mediaDevices
      ?.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 960 }, facingMode: "user" }, audio: false })
      .then((media) => {
        if (cancelled) return media.getTracks().forEach((track) => track.stop());
        stream = media;
        if (videoRef.current) {
          videoRef.current.srcObject = media;
          void videoRef.current.play();
        }
        setReady(true);
      })
      .catch(() => toast.error("Could not open the webcam. Allow camera access in the browser."));
    return () => {
      cancelled = true;
      stream?.getTracks().forEach((track) => track.stop());
      setReady(false);
    };
  }, [consented]);

  const recordConsent = async () => {
    setWorking(true);
    const result = await recordFaceConsentAction(borrower.id);
    setWorking(false);
    if (!result.ok) return void toast.error(result.error);
    toast.success(result.data.summary);
    setConsented(true);
  };

  const takeSample = async () => {
    const video = videoRef.current;
    if (!video?.videoWidth) return;
    setWorking(true);
    setProblem(null);
    try {
      const canvas = document.createElement("canvas");
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      canvas.getContext("2d")?.drawImage(video, 0, 0);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
      if (!blob) throw new Error("Could not read a webcam frame");
      const response = await fetch(`/api/borrowers/${borrower.id}/face`, {
        method: "POST",
        headers: { "Content-Type": "image/jpeg" },
        body: blob,
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error ?? `Enrolment failed (HTTP ${response.status})`);
      const result = body as EnrolFaceResponse;
      setSamples(result.samples);
      toast.success(result.summary);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "Enrolment failed");
    } finally {
      setWorking(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Face ID for {borrower.full_name}</DialogTitle>
          <DialogDescription>
            {consented
              ? `Take ${RECOMMENDED_SAMPLES} samples: looking straight, slightly left, slightly right. The photos are not saved.`
              : "Read this to the borrower, or let them read it, before taking any photo."}
          </DialogDescription>
        </DialogHeader>

        {!consented ? (
          <div className="space-y-3">
            <ul className="list-disc space-y-1 pl-5 text-sm">
              {FACE_CONSENT_TEXT.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
            <div className="flex items-start gap-2">
              <Checkbox id="face-consent" checked={agreed} onCheckedChange={(checked) => setAgreed(checked === true)} />
              <Label htmlFor="face-consent" className="text-sm leading-snug">
                {borrower.full_name} has read this and agrees to face recognition.
              </Label>
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            <div className="overflow-hidden rounded-md border bg-muted">
              <video ref={videoRef} muted playsInline className="w-full -scale-x-100" aria-label="Webcam preview" />
            </div>
            <p className="text-sm">
              Samples saved: <strong>{samples}</strong>
              {samples >= ENROL_RULES.maxPerBorrower
                ? " (maximum reached)"
                : samples >= RECOMMENDED_SAMPLES
                  ? " (enough; more can help with glasses or different light)"
                  : ` (aim for ${RECOMMENDED_SAMPLES})`}
            </p>
            {problem && <p className="text-sm text-destructive">{problem}</p>}
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {consented && samples > 0 ? "Done" : "Cancel"}
          </Button>
          {!consented ? (
            <Button onClick={() => void recordConsent()} disabled={!agreed || working}>
              {working && <LoaderCircle className="size-4 animate-spin" aria-hidden />} Record consent
            </Button>
          ) : (
            <Button onClick={() => void takeSample()} disabled={!ready || working || samples >= ENROL_RULES.maxPerBorrower}>
              {working ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : <ScanFace className="size-4" aria-hidden />}
              Take sample
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
