"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Camera, CameraOff, CheckCheck, LoaderCircle, Search, UserRoundCheck, Wrench } from "lucide-react";
import { toast } from "sonner";
import type { IDetectedBarcode, IScannerError } from "@yudiel/react-qr-scanner";
import { auditAssetAction, lookupScanAction, type ScanLookup } from "@/app/(mobile)/m/actions";
import { AssetSummary, AssignForm, MaintenanceForm, vibrate } from "@/components/mobile/asset-pieces";
import { useActiveLocation } from "@/components/mobile/use-active-location";
import { Button } from "@/components/ui/button";
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";

// Camera code is browser-only.
const Scanner = dynamic(() => import("@yudiel/react-qr-scanner").then((mod) => mod.Scanner), {
  ssr: false,
  loading: () => <div className="aspect-square w-full animate-pulse rounded-3xl bg-black/80" />,
});

const SCANNER_ERRORS: Partial<Record<IScannerError["kind"], string>> = {
  "permission-denied": "Camera permission was denied. Allow camera access in your browser settings, or type a code below.",
  "insecure-context": "The camera needs HTTPS. Open the app over https:// (see README), or type a code below.",
  "no-camera": "No camera found on this device. Type a code below.",
  "in-use": "Another app is using the camera. Close it and try again.",
};

type Result = ScanLookup | { found: false; code: null; missing: true };
type Mode = "actions" | "assign" | "maintenance";

export function AuditScanner() {
  const params = useSearchParams();
  const { location } = useActiveLocation();
  const [result, setResult] = useState<Result | null>(null);
  const [mode, setMode] = useState<Mode>("actions");
  const [looking, setLooking] = useState(false);
  const [auditing, setAuditing] = useState(false);
  const [manual, setManual] = useState("");
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraOn, setCameraOn] = useState(true);
  const last = useRef<{ value: string; at: number } | null>(null);

  const showResult = useCallback((response: Awaited<ReturnType<typeof lookupScanAction>>) => {
    if (!response.ok) return void toast.error(response.error);
    if (response.data.found) vibrate(40);
    setMode("actions");
    setResult(response.data.found || response.data.code ? response.data : { found: false, code: null, missing: true });
  }, []);

  const lookup = useCallback(async (raw: string) => {
    const value = raw.trim();
    if (!value) return;
    // The camera reports the same code many times a second; ignore repeats for 3 s.
    if (last.current && last.current.value === value && Date.now() - last.current.at < 3000) return;
    last.current = { value, at: Date.now() };

    setLooking(true);
    const response = await lookupScanAction(value);
    setLooking(false);
    showResult(response);
  }, [showResult]);

  // Opened from a phone camera scan of a printed sticker: /m/audit?asset=<id>
  const assetParam = params.get("asset");
  useEffect(() => {
    if (!assetParam) return;
    let live = true;
    lookupScanAction(assetParam).then((response) => live && showResult(response));
    return () => {
      live = false;
    };
  }, [assetParam, showResult]);

  const close = () => {
    setResult(null);
    setMode("actions");
    last.current = null; // allow re-scanning the same sticker straight away
  };

  const verifyHere = async (assetId: string) => {
    setAuditing(true);
    const response = await auditAssetAction(assetId, location);
    setAuditing(false);
    if (!response.ok) return void toast.error(response.error);
    vibrate(40);
    toast.success(`✓ ${response.data.summary}`);
    close();
  };

  const asset = result?.found ? result.asset : null;
  const paused = result !== null || looking || !cameraOn;

  return (
    <div className="grid gap-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">Floor audit</h1>
        <Button variant="ghost" size="sm" onClick={() => setCameraOn((on) => !on)} aria-pressed={!cameraOn}>
          {cameraOn ? <CameraOff data-icon="inline-start" aria-hidden /> : <Camera data-icon="inline-start" aria-hidden />}
          {cameraOn ? "Camera off" : "Camera on"}
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">
        Auditing at <strong className="text-foreground">{location ?? "no active location"}</strong>
        {!location && (
          <>
            {" · "}
            <Link href="/m" className="underline">
              set it on Home
            </Link>
          </>
        )}
      </p>

      <div className="relative overflow-hidden rounded-3xl bg-black">
        {cameraOn && !cameraError ? (
          <Scanner
            onScan={(codes: IDetectedBarcode[]) => codes[0] && lookup(codes[0].rawValue)}
            onError={(error: IScannerError) => setCameraError(SCANNER_ERRORS[error.kind] ?? error.message)}
            constraints={{ facingMode: "environment" }}
            paused={paused}
            sound={false}
            components={{ finder: true, torch: true, onOff: false, zoom: false }}
            styles={{ container: { aspectRatio: "1 / 1", width: "100%" } }}
          />
        ) : (
          <div className="flex aspect-square items-center justify-center p-6 text-center text-sm text-white/80">
            {cameraError ?? "Camera is off. Turn it on, or type a code below."}
          </div>
        )}
        {looking && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/40" role="status">
            <LoaderCircle className="size-10 animate-spin text-white" aria-label="Looking up" />
          </div>
        )}
      </div>

      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          last.current = null;
          lookup(manual);
        }}
      >
        <Input
          aria-label="Asset tag, barcode or serial"
          placeholder="Type tag, barcode or serial"
          value={manual}
          onChange={(event) => setManual(event.target.value)}
          className="h-12 text-base"
          autoCapitalize="characters"
          enterKeyHint="search"
        />
        <Button type="submit" size="lg" className="h-12" disabled={!manual.trim() || looking} aria-label="Look up">
          <Search aria-hidden />
        </Button>
      </form>

      <Drawer open={result !== null} onOpenChange={(open) => !open && close()}>
        <DrawerContent>
          {asset ? (
            <>
              <DrawerHeader>
                <DrawerTitle>Asset found</DrawerTitle>
                <DrawerDescription>Choose an action. The scanner resumes when this closes.</DrawerDescription>
              </DrawerHeader>
              <div className="grid gap-4 px-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
                <AssetSummary asset={asset} activeLocation={location} />
                {mode === "assign" ? (
                  <AssignForm asset={asset} onDone={close} />
                ) : mode === "maintenance" ? (
                  <MaintenanceForm asset={asset} onDone={close} />
                ) : (
                  <div className="grid gap-2">
                    <Button size="lg" className="h-14 text-base" onClick={() => verifyHere(asset.id)} disabled={auditing}>
                      {auditing ? <LoaderCircle data-icon="inline-start" className="animate-spin" aria-hidden /> : <CheckCheck data-icon="inline-start" aria-hidden />}
                      Verify audit here
                    </Button>
                    <Button size="lg" variant="outline" className="h-14 text-base" onClick={() => setMode("assign")}>
                      <UserRoundCheck data-icon="inline-start" aria-hidden />
                      Assign / check out
                    </Button>
                    <Button size="lg" variant="outline" className="h-14 text-base" onClick={() => setMode("maintenance")}>
                      <Wrench data-icon="inline-start" aria-hidden />
                      Flag maintenance
                    </Button>
                  </div>
                )}
              </div>
            </>
          ) : result && !result.found && result.code ? (
            <>
              <DrawerHeader>
                <DrawerTitle>Unregistered barcode</DrawerTitle>
                <DrawerDescription className="font-mono text-base break-all text-foreground">{result.code}</DrawerDescription>
              </DrawerHeader>
              <div className="grid gap-2 px-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
                <Button
                  size="lg"
                  className="h-14 text-base"
                  nativeButton={false}
                  render={<Link href={`/m/snap?barcode=${encodeURIComponent(result.code)}`} />}
                >
                  <Camera data-icon="inline-start" aria-hidden />
                  Snap photo to register with AI
                </Button>
                <Button size="lg" variant="ghost" className="h-12" onClick={close}>
                  Keep scanning
                </Button>
              </div>
            </>
          ) : (
            <>
              <DrawerHeader>
                <DrawerTitle>Asset not found</DrawerTitle>
                <DrawerDescription>This sticker points to an asset that no longer exists in the register.</DrawerDescription>
              </DrawerHeader>
              <div className="px-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
                <Button size="lg" variant="outline" className="h-12 w-full" onClick={close}>
                  Keep scanning
                </Button>
              </div>
            </>
          )}
        </DrawerContent>
      </Drawer>
    </div>
  );
}
