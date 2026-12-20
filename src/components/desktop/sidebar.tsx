"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowLeftRight, Boxes, Camera, LayoutDashboard, QrCode, ScanFace, ScanLine, Users, Video } from "lucide-react";
import { useUserRole } from "@/components/providers/role-provider";
import { cn } from "@/lib/utils";

const NAV = [
  { href: "/dashboard", label: "Overview", icon: LayoutDashboard, adminOnly: false },
  { href: "/dashboard/inventory", label: "Inventory", icon: Boxes, adminOnly: false },
  { href: "/dashboard/kiosk", label: "Borrow & Return", icon: ArrowLeftRight, adminOnly: false },
  { href: "/dashboard/borrowers", label: "Borrowers & Face ID", icon: ScanFace, adminOnly: true },
  { href: "/dashboard/camera", label: "Camera recordings", icon: Video, adminOnly: true },
  { href: "/dashboard/print-qr", label: "QR Print Studio", icon: QrCode, adminOnly: false },
  { href: "/dashboard/batch-scan", label: "Batch Photo Scan", icon: Camera, adminOnly: true },
  { href: "/dashboard/team", label: "Team & Roles", icon: Users, adminOnly: true },
] as const;

export function DesktopSidebar() {
  const pathname = usePathname();
  const { isAuditor } = useUserRole();

  return (
    <aside className="sticky top-0 flex print:hidden h-dvh w-60 shrink-0 flex-col border-r bg-sidebar text-sidebar-foreground">
      <div className="flex h-14 items-center gap-2 border-b px-4 font-semibold">
        <ScanLine className="size-5" aria-hidden />
        AssetVision
      </div>
      <nav aria-label="Main" className="flex flex-1 flex-col gap-1 p-2">
        {NAV.filter((item) => !(item.adminOnly && isAuditor)).map(({ href, label, icon: Icon }) => {
          const active = href === "/dashboard" ? pathname === href : pathname.startsWith(href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex items-center gap-2 rounded-md px-3 py-2 text-sm hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
                active && "bg-sidebar-accent font-medium text-sidebar-accent-foreground",
              )}
            >
              <Icon className="size-4" aria-hidden />
              {label}
            </Link>
          );
        })}
      </nav>
    </aside>
  );
}
