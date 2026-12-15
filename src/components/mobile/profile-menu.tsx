"use client";

import { useTransition } from "react";
import { LogOut, Monitor, UserRound } from "lucide-react";
import { setPreferredShell, signOut } from "@/app/actions";
import { useUserRole } from "@/components/providers/role-provider";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export function MobileProfileMenu() {
  const { profile } = useUserRole();
  const [pending, startTransition] = useTransition();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label="Profile menu"
        className="flex size-10 items-center justify-center rounded-full bg-muted"
      >
        <UserRound className="size-5" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <div className="px-2 py-1.5 text-sm">
          <p className="font-medium">{profile.full_name ?? "Signed in"}</p>
          <p className="truncate text-xs text-muted-foreground">{profile.email}</p>
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuItem disabled={pending} onClick={() => startTransition(() => setPreferredShell("desktop"))}>
          <Monitor aria-hidden />
          Switch to Desktop Dashboard
        </DropdownMenuItem>
        <DropdownMenuItem variant="destructive" disabled={pending} onClick={() => startTransition(() => signOut())}>
          <LogOut aria-hidden />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
