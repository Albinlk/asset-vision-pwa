import type { Metadata } from "next";
import { Suspense } from "react";
import { ScanLine, TriangleAlert } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { isSupabaseConfigured, SUPABASE_NOT_CONFIGURED } from "@/lib/supabase/env";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in · AssetVision" };

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-muted/40 p-4">
      <Card className="w-full max-w-sm">
        <CardHeader className="text-center">
          <div className="mx-auto mb-2 flex size-12 items-center justify-center rounded-xl bg-primary text-primary-foreground">
            <ScanLine className="size-6" aria-hidden />
          </div>
          <CardTitle className="text-xl">AssetVision Inventory</CardTitle>
          <CardDescription>AI-assisted asset tracking for desk and field</CardDescription>
        </CardHeader>
        <CardContent>
          {isSupabaseConfigured ? (
            <Suspense>
              <LoginFormWithNext searchParams={searchParams} />
            </Suspense>
          ) : (
            <div role="alert" className="flex gap-3 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
              <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
              <p>{SUPABASE_NOT_CONFIGURED}</p>
            </div>
          )}
        </CardContent>
      </Card>
    </main>
  );
}


// Reading searchParams is dynamic, so it sits in its own Suspense boundary (Cache Components).
async function LoginFormWithNext({ searchParams }: Pick<PageProps<"/login">, "searchParams">) {
  const { next } = await searchParams;
  return <LoginForm next={typeof next === "string" ? next : undefined} />;
}