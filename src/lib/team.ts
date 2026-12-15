import type { UserProfile, UserRole } from "@/types/asset";

/**
 * Returns why a role change must be refused, or null when it is allowed.
 * The workspace must always keep at least one admin.
 */
export function roleChangeError(
  profiles: Pick<UserProfile, "id" | "role">[],
  targetId: string,
  newRole: UserRole,
): string | null {
  const target = profiles.find((profile) => profile.id === targetId);
  if (!target) return "Member not found";
  if (target.role === newRole) return null;
  if (target.role === "admin" && newRole !== "admin") {
    const admins = profiles.filter((profile) => profile.role === "admin").length;
    if (admins <= 1) return "The workspace needs at least one admin. Promote someone else first.";
  }
  return null;
}
