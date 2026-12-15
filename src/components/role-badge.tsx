"use client";

import { ShieldCheck, UserRound } from "lucide-react";
import { useUserRole } from "@/components/providers/role-provider";
import { Badge } from "@/components/ui/badge";

export function RoleBadge() {
  const { isAdmin } = useUserRole();
  return isAdmin ? (
    <Badge>
      <ShieldCheck data-icon="inline-start" aria-hidden />
      Admin
    </Badge>
  ) : (
    <Badge variant="secondary">
      <UserRound data-icon="inline-start" aria-hidden />
      Field Auditor
    </Badge>
  );
}
