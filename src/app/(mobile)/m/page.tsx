import Link from "next/link";
import { Camera, ChevronRight, QrCode } from "lucide-react";
import { ActiveLocationBar } from "@/components/mobile/active-location-bar";
import { InstallBanner } from "@/components/mobile/install-banner";
import { Badge } from "@/components/ui/badge";
import { listMyRecentActivity } from "@/lib/data/assets";
import { formatDateTime } from "@/lib/format";

function HeroAction({ href, title, subtitle, icon: Icon, primary }: { href: string; title: string; subtitle: string; icon: typeof Camera; primary?: boolean }) {
  return (
    <Link
      href={href}
      className={
        primary
          ? "flex min-h-32 flex-col justify-between rounded-3xl bg-primary p-5 text-primary-foreground shadow-md active:scale-[0.98]"
          : "flex min-h-32 flex-col justify-between rounded-3xl border bg-background p-5 shadow-sm active:scale-[0.98]"
      }
    >
      <Icon className="size-8" aria-hidden />
      <span>
        <span className="block text-lg font-semibold leading-tight">{title}</span>
        <span className="text-sm opacity-80">{subtitle}</span>
      </span>
    </Link>
  );
}

export default async function FieldHomePage() {
  const recent = await listMyRecentActivity(10);

  return (
    <div className="grid gap-4">
      <InstallBanner />
      <ActiveLocationBar />
      <div className="grid grid-cols-2 gap-3">
        <HeroAction href="/m/snap" title="Snap New Asset" subtitle="AI fills the form" icon={Camera} primary />
        <HeroAction href="/m/audit" title="Scan QR / Floor Audit" subtitle="Verify what's here" icon={QrCode} />
      </div>

      <section aria-labelledby="recent-title" className="grid gap-2">
        <h2 id="recent-title" className="font-semibold">
          My recent field actions
        </h2>
        {recent.length === 0 ? (
          <p className="rounded-2xl border border-dashed p-6 text-center text-sm text-muted-foreground">
            Nothing yet. Snap or scan an asset to get started.
          </p>
        ) : (
          <ul className="divide-y rounded-2xl border bg-background">
            {recent.map((entry) => (
              <li key={entry.id}>
                <Link href={`/m/audit?asset=${entry.asset_id}`} className="flex items-center gap-3 p-3 active:bg-muted">
                  <span className="grid min-w-0 flex-1 gap-0.5">
                    <span className="flex items-center gap-2 text-sm">
                      <Badge variant="secondary">{entry.action_type.replace("_", " ")}</Badge>
                      <span className="truncate font-medium">{entry.asset?.asset_tag ?? "Deleted asset"}</span>
                    </span>
                    <span className="truncate text-sm text-muted-foreground">{entry.summary}</span>
                    <time className="text-xs text-muted-foreground" dateTime={entry.created_at}>
                      {formatDateTime(entry.created_at)}
                    </time>
                  </span>
                  <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
