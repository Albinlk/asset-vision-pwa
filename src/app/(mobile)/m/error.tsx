"use client";

import { TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function MobileError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div role="alert" className="mt-10 grid gap-4 text-center">
      <TriangleAlert className="mx-auto size-8 text-destructive" aria-hidden />
      <h1 className="text-lg font-semibold">This screen could not load</h1>
      <p className="text-sm text-muted-foreground">
        {error.message || "Unexpected error"}. Check your connection, or ask an admin whether the database is set up.
      </p>
      <Button size="lg" variant="outline" onClick={reset} className="justify-self-center">
        Try again
      </Button>
    </div>
  );
}
