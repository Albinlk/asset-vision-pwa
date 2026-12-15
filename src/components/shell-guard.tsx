import { Suspense } from "react";
import { LoaderCircle, TriangleAlert } from "lucide-react";
import { signOut } from "@/app/actions";
import { RoleProvider } from "@/components/providers/role-provider";
import { Button } from "@/components/ui/button";
import { getCurrentUserProfile } from "@/lib/supabase/auth-helpers";
import type { UserProfile } from "@/types/asset";

type ShellGuardProps = { children: (profile: UserProfile) => React.ReactNode };

/**
 * Shared by both shells: loads the profile server-side and hands it to RoleProvider.
 * proxy.ts already sent signed-out users to /login, so a missing profile here means the
 * profiles row or schema is missing; show that instead of redirecting (which would loop).
 * The session lives in cookies, so with Cache Components the shell renders inside Suspense.
 */
export function ShellGuard(props: ShellGuardProps) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-dvh w-full items-center justify-center" role="status" aria-label="Loading">
          <LoaderCircle className="size-6 animate-spin text-muted-foreground" aria-hidden />
        </div>
      }
    >
      <ProfileShell {...props} />
    </Suspense>
  );
}

async function ProfileShell({ children }: ShellGuardProps) {
  const profile = await getCurrentUserProfile();

  if (!profile) {
    return (
      <main className="flex min-h-dvh items-center justify-center p-6">
        <div role="alert" className="max-w-sm space-y-4 text-center">
          <TriangleAlert className="mx-auto size-8 text-destructive" aria-hidden />
          <h1 className="text-lg font-semibold">Profile not found</h1>
          <p className="text-sm text-muted-foreground">
            You are signed in, but no profile row exists for your account. Run <code>supabase/schema.sql</code> in
            your Supabase project, then sign up again.
          </p>
          <form action={signOut}>
            <Button type="submit" variant="outline">
              Sign out
            </Button>
          </form>
        </div>
      </main>
    );
  }

  return <RoleProvider profile={profile}>{children(profile)}</RoleProvider>;
}
