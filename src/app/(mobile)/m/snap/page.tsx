import { Suspense } from "react";
import { SnapFlow } from "@/components/mobile/snap-flow";

export default function SnapPage() {
  // SnapFlow reads ?barcode= (useSearchParams), which needs a Suspense boundary.
  return (
    <Suspense>
      <SnapFlow />
    </Suspense>
  );
}
