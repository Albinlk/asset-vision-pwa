import { redirect } from "next/navigation";
import { BatchImporter } from "@/components/desktop/batch-importer";
import { isCurrentUserAdmin } from "@/lib/supabase/auth-helpers";

export default async function BatchPhotoScanPage() {
  // Admin-only: auditors who type the URL are sent back (/api/analyze-batch also returns 403 for them).
  if (!(await isCurrentUserAdmin())) redirect("/dashboard");

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Batch photo scan</h1>
        <p className="text-sm text-muted-foreground">
          One wide photo in, a reviewable list of assets out. Untick anything irrelevant, fix names, set the location,
          then import.
        </p>
      </div>
      <BatchImporter />
    </div>
  );
}
