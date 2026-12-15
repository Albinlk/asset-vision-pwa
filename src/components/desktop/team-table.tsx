"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { updateMemberRoleAction } from "@/app/(desktop)/dashboard/actions";
import { EnumSelect } from "@/components/enum-select";
import { useUserRole } from "@/components/providers/role-provider";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDate } from "@/lib/format";
import { roleChangeError } from "@/lib/team";
import type { UserProfile, UserRole } from "@/types/asset";

const ROLE_OPTIONS = [
  { value: "admin", label: "Admin" },
  { value: "auditor", label: "Field Auditor" },
];

export function TeamTable({ members }: { members: UserProfile[] }) {
  const router = useRouter();
  const { profile: me } = useUserRole();
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const changeRole = async (member: UserProfile, role: UserRole) => {
    // Same guard as the server, checked first so the UI explains instead of failing.
    const refusal = roleChangeError(members, member.id, role);
    if (refusal) return void toast.error(refusal);
    if (role === member.role) return;

    setPendingId(member.id);
    const result = await updateMemberRoleAction(member.id, role);
    setPendingId(null);
    if (!result.ok) return void toast.error(result.error);
    toast.success(`${member.full_name ?? member.email} is now ${role === "admin" ? "an Admin" : "a Field Auditor"}`);
    startTransition(() => router.refresh());
  };

  return (
    <Card className="py-0">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Name</TableHead>
            <TableHead>Email</TableHead>
            <TableHead>Joined</TableHead>
            <TableHead>Current role</TableHead>
            <TableHead className="w-48">Change role</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {members.map((member) => (
            <TableRow key={member.id}>
              <TableCell className="font-medium">
                {member.full_name ?? "—"}
                {member.id === me.id && <span className="ml-2 text-xs text-muted-foreground">(you)</span>}
              </TableCell>
              <TableCell>{member.email}</TableCell>
              <TableCell>{formatDate(member.created_at)}</TableCell>
              <TableCell>
                <Badge variant={member.role === "admin" ? "default" : "secondary"}>
                  {member.role === "admin" ? "Admin" : "Field Auditor"}
                </Badge>
              </TableCell>
              <TableCell>
                <EnumSelect
                  label={`Role for ${member.full_name ?? member.email}`}
                  value={member.role}
                  options={ROLE_OPTIONS}
                  disabled={pendingId !== null}
                  onChange={(role) => changeRole(member, role as UserRole)}
                />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Card>
  );
}
