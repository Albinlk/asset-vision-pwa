import type { Viewport } from "next";
import { ScanLine } from "lucide-react";
import { BottomNav } from "@/components/mobile/bottom-nav";
import { MobileProfileMenu } from "@/components/mobile/profile-menu";
import { RoleBadge } from "@/components/role-badge";
import { ShellGuard } from "@/components/shell-guard";

// App-like shell: no pinch zoom, content under the notch handled with safe-area insets.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  themeColor: "#09090b",
};

export default function MobileLayout({ children }: { children: React.ReactNode }) {
  return (
    <ShellGuard>
      {() => (
        <div data-shell="mobile" className="flex min-h-dvh w-full flex-col bg-muted/30">
          <header className="sticky top-0 z-20 flex items-center gap-2 border-b bg-background/95 px-4 pt-[env(safe-area-inset-top)] backdrop-blur">
            <div className="flex h-14 flex-1 items-center gap-2 font-semibold">
              <ScanLine className="size-5" aria-hidden />
              AssetVision
            </div>
            <RoleBadge />
            <MobileProfileMenu />
          </header>
          <main className="mx-auto w-full max-w-md flex-1 p-4 pb-[calc(6rem+env(safe-area-inset-bottom))]">
            {children}
          </main>
          <BottomNav />
        </div>
      )}
    </ShellGuard>
  );
}
