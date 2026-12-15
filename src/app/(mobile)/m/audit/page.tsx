import { Suspense } from "react";
import { AuditScanner } from "@/components/mobile/audit-scanner";

export default function AuditPage() {
  // AuditScanner reads ?asset= (useSearchParams), which needs a Suspense boundary.
  return (
    <Suspense>
      <AuditScanner />
    </Suspense>
  );
}
