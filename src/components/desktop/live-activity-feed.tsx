"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Radio } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { FeedEntry } from "@/lib/data/assets";
import { formatDateTime } from "@/lib/format";
import { createClient } from "@/lib/supabase/client";
import type { AssetLog } from "@/types/asset";

const ACTION_LABEL: Record<AssetLog["action_type"], string> = {
  CREATED: "New asset",
  UPDATED: "Updated",
  ASSIGNED: "Assigned",
  AUDITED: "Audited",
  STATUS_CHANGE: "Status",
};

export function LiveActivityFeed({ initial }: { initial: FeedEntry[] }) {
  const router = useRouter();
  const [entries, setEntries] = useState(initial);
  const [live, setLive] = useState(false);
  const refreshTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    const supabase = createClient();
    // KPIs and charts are server-rendered: refresh them once a burst of changes settles.
    const scheduleRefresh = () => {
      clearTimeout(refreshTimer.current);
      refreshTimer.current = setTimeout(() => router.refresh(), 1500);
    };

    const channel = supabase
      .channel("dashboard-activity")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "asset_logs" }, async ({ new: log }) => {
        const entry = log as AssetLog;
        const [{ data: asset }, { data: actor }] = await Promise.all([
          supabase.from("assets").select("asset_tag, name").eq("id", entry.asset_id).maybeSingle(),
          entry.performed_by
            ? supabase.from("profiles").select("full_name, email").eq("id", entry.performed_by).maybeSingle()
            : Promise.resolve({ data: null }),
        ]);
        setEntries((current) => [{ ...entry, asset, actor }, ...current].slice(0, 30));
        toast(`${ACTION_LABEL[entry.action_type]}: ${asset?.asset_tag ?? "asset"}`, { description: entry.summary });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "assets" }, scheduleRefresh)
      .subscribe((status) => setLive(status === "SUBSCRIBED"));

    return () => {
      clearTimeout(refreshTimer.current);
      supabase.removeChannel(channel);
    };
  }, [router]);

  return (
    <section aria-labelledby="feed-title" className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <h2 id="feed-title" className="font-medium">
          Live field activity
        </h2>
        <Badge variant={live ? "default" : "outline"}>
          <Radio data-icon="inline-start" aria-hidden />
          {live ? "Live" : "Connecting"}
        </Badge>
      </div>
      {entries.length === 0 ? (
        <p className="text-sm text-muted-foreground">No activity yet. Scans and audits from the field appear here.</p>
      ) : (
        <ol className="divide-y rounded-xl ring-1 ring-foreground/10" aria-live="polite">
          {entries.map((entry) => (
            <li key={entry.id} className="flex flex-col gap-0.5 px-3 py-2.5 text-sm">
              <div className="flex items-center gap-2">
                <Badge variant="secondary">{ACTION_LABEL[entry.action_type]}</Badge>
                <span className="font-medium">{entry.asset?.asset_tag ?? "—"}</span>
                <span className="truncate text-muted-foreground">{entry.asset?.name}</span>
              </div>
              <p>{entry.summary}</p>
              <p className="text-xs text-muted-foreground">
                {entry.actor?.full_name ?? entry.actor?.email ?? "Unknown user"} · {formatDateTime(entry.created_at)}
              </p>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
