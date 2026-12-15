import { LogOut, Smartphone } from "lucide-react";
import { setPreferredShell, signOut } from "@/app/actions";
import { DesktopSidebar } from "@/components/desktop/sidebar";
import { RoleBadge } from "@/components/role-badge";
import { ShellGuard } from "@/components/shell-guard";
import { Button } from "@/components/ui/button";

export default function DesktopLayout({ children }: { children: React.ReactNode }) {
  return (
    <ShellGuard>
      {(profile) => (
        <div className="flex min-h-dvh w-full">
          <DesktopSidebar />
          <div className="flex min-w-0 flex-1 flex-col">
            <header className="sticky top-0 z-10 flex print:hidden h-14 items-center gap-3 border-b bg-background/95 px-6 backdrop-blur">
              <div className="mr-auto flex items-center gap-2 text-sm">
                <span className="font-medium">{profile.full_name ?? profile.email}</span>
                <RoleBadge />
              </div>
              <form action={setPreferredShell.bind(null, "mobile")}>
                <Button type="submit" variant="outline" size="sm">
                  <Smartphone data-icon="inline-start" aria-hidden />
                  Switch to Mobile Scanner (/m)
                </Button>
              </form>
              <form action={signOut}>
                <Button type="submit" variant="ghost" size="sm">
                  <LogOut data-icon="inline-start" aria-hidden />
                  Sign out
                </Button>
              </form>
            </header>
            <main className="flex-1 p-6 print:p-0">{children}</main>
          </div>
        </div>
      )}
    </ShellGuard>
  );
}
