import { redirect } from "next/navigation";
import { TeamTable } from "@/components/desktop/team-table";
import { listProfiles } from "@/lib/data/assets";
import { isCurrentUserAdmin } from "@/lib/supabase/auth-helpers";

export default async function TeamRolesPage() {
  // Admin-only: auditors who type the URL are sent back (the sidebar link is hidden for them too).
  if (!(await isCurrentUserAdmin())) redirect("/dashboard");
  const members = await listProfiles();

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Team &amp; roles</h1>
        <p className="text-sm text-muted-foreground">
          Admins manage roles, prices, deletion and batch imports. Field Auditors capture and audit assets. The
          workspace always keeps at least one Admin.
        </p>
      </div>
      <TeamTable members={members} />
    </div>
  );
}
