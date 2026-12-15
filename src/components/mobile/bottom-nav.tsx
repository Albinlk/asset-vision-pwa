"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Boxes, Camera, House, QrCode } from "lucide-react";
import { cn } from "@/lib/utils";

const TABS = [
  { href: "/m", label: "Home", icon: House },
  { href: "/m/inventory", label: "Assets", icon: Boxes },
  { href: "/m/snap", label: "Snap AI", icon: Camera, primary: true },
  { href: "/m/audit", label: "QR Audit", icon: QrCode },
] as const;

export function BottomNav() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-20 border-t bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur"
    >
      <ul className="mx-auto grid h-16 max-w-md grid-cols-4">
        {TABS.map((tab) => {
          const active = tab.href === "/m" ? pathname === "/m" : pathname.startsWith(tab.href);
          const Icon = tab.icon;
          return (
            <li key={tab.href} className="flex">
              <Link
                href={tab.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex flex-1 flex-col items-center justify-center gap-1 text-xs text-muted-foreground",
                  active && "font-medium text-foreground",
                )}
              >
                {"primary" in tab ? (
                  // Elevated centre action: the main field workflow.
                  <span className="-mt-7 flex size-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg ring-4 ring-background">
                    <Icon className="size-6" aria-hidden />
                  </span>
                ) : (
                  <Icon className="size-5" aria-hidden />
                )}
                {tab.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
