"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Download, Share, SquarePlus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";

const DISMISSED_KEY = "assetvision.installDismissed";

// Chrome-only event, not in the DOM lib types.
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

type Platform = "hidden" | "ios" | "other";

function detectPlatform(): Platform {
  const standalone =
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  if (standalone || localStorage.getItem(DISMISSED_KEY)) return "hidden";
  // iPadOS reports itself as Mac; touch points tell them apart.
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  return ios ? "ios" : "other";
}

const noopSubscribe = () => () => {};

/** Dismissible "Install AssetVision" banner: native prompt on Android Chrome, Share-sheet guide on iOS. */
export function InstallBanner() {
  const initial = useSyncExternalStore<Platform>(noopSubscribe, detectPlatform, () => "hidden");
  const [dismissed, setDismissed] = useState(false);
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);

  useEffect(() => {
    const onPrompt = (event: Event) => {
      event.preventDefault(); // keep it for our button instead of Chrome's mini-infobar
      setDeferred(event as BeforeInstallPromptEvent);
    };
    const onInstalled = () => setDismissed(true);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  // Non-iOS browsers only get the banner once they offer an install prompt.
  if (dismissed || initial === "hidden" || (initial === "other" && !deferred)) return null;

  const dismiss = () => {
    localStorage.setItem(DISMISSED_KEY, "1");
    setDismissed(true);
  };

  const install = async () => {
    if (initial === "ios") return setGuideOpen(true);
    if (!deferred) return;
    await deferred.prompt();
    const { outcome } = await deferred.userChoice;
    setDeferred(null);
    if (outcome === "accepted") setDismissed(true);
  };

  return (
    <>
      <div role="region" aria-label="Install app" className="flex items-center gap-3 rounded-2xl bg-primary p-3 text-primary-foreground">
        <Download className="size-5 shrink-0" aria-hidden />
        <p className="flex-1 text-sm">
          <span className="font-semibold">Install AssetVision App</span>
          <br />
          Full-screen scanner, one tap from your home screen.
        </p>
        <Button variant="secondary" size="sm" onClick={install}>
          Install
        </Button>
        <Button variant="ghost" size="icon-sm" aria-label="Dismiss install banner" onClick={dismiss} className="text-primary-foreground hover:bg-primary-foreground/10">
          <X aria-hidden />
        </Button>
      </div>

      <Drawer open={guideOpen} onOpenChange={setGuideOpen}>
        <DrawerContent>
          <DrawerHeader>
            <DrawerTitle>Add to Home Screen</DrawerTitle>
            <DrawerDescription>Two taps in Safari:</DrawerDescription>
          </DrawerHeader>
          <ol className="grid gap-3 px-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))] text-base">
            <li className="flex items-center gap-3 rounded-xl bg-muted p-3">
              <Share className="size-6 shrink-0 text-primary" aria-hidden />
              <span>
                1. Tap <strong>Share</strong> in Safari&apos;s toolbar
              </span>
            </li>
            <li className="flex items-center gap-3 rounded-xl bg-muted p-3">
              <SquarePlus className="size-6 shrink-0 text-primary" aria-hidden />
              <span>
                2. Choose <strong>Add to Home Screen</strong>, then <strong>Add</strong>
              </span>
            </li>
          </ol>
        </DrawerContent>
      </Drawer>
    </>
  );
}
