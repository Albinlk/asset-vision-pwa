import { redirect } from "next/navigation";
import { BorrowersManager } from "@/components/desktop/borrowers-manager";
import { listBorrowersWithFaces } from "@/lib/data/borrowers";
import { isCurrentUserAdmin } from "@/lib/supabase/auth-helpers";

export default async function BorrowersPage() {
  // Admin-only: auditors who type the URL are sent back (the sidebar link is hidden for them too).
  if (!(await isCurrentUserAdmin())) redirect("/dashboard");
  const borrowers = await listBorrowersWithFaces();

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Borrowers &amp; face ID</h1>
        <p className="text-sm text-muted-foreground">
          People who can borrow at the kiosk. Face ID is optional and needs the person&apos;s consent. Only a numeric face
          template is stored, never the photo, and deleting face data removes it at once.
        </p>
      </div>
      <BorrowersManager borrowers={borrowers} />
    </div>
  );
}
