import { redirect } from "next/navigation";
import { Download } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { cameraFetch } from "@/lib/kiosk/server";
import { isCurrentUserAdmin } from "@/lib/supabase/auth-helpers";

type CameraEvent = { time: string; kind: "motion" | "person" | "changed"; labels: string[]; photo: string };
type Recording = { name: string; bytes: number; recording: boolean };

const KIND = {
  person: { label: "Person", className: "bg-sky-600 text-white" },
  motion: { label: "Movement", className: "bg-zinc-600 text-white" },
  changed: { label: "Item taken or placed", className: "bg-amber-500 text-white" },
} as const;

async function load<T>(path: string): Promise<T | null> {
  try {
    const response = await cameraFetch(path);
    return response.ok ? ((await response.json()) as T) : null;
  } catch {
    return null;
  }
}

const media = (kind: "events" | "recordings", name: string) => `/api/kiosk/media/${kind}/${encodeURIComponent(name)}`;
const clipTime = (name: string) => name.replace(".mp4", "").replace("_", " ").replace(/-(\d\d)-(\d\d)$/, ":$1:$2");

export default async function CameraPage() {
  // Admin-only: these are photos and video of people in the room.
  if (!(await isCurrentUserAdmin())) redirect("/dashboard");
  const [events, recordings] = await Promise.all([load<CameraEvent[]>("/events"), load<Recording[]>("/recordings")]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Camera recordings</h1>
        <p className="text-sm text-muted-foreground">
          The kiosk camera records continuously in 5-minute clips and takes a photo when someone moves or an item is taken
          or put down. The oldest clips are deleted automatically when the storage limit is reached.
        </p>
      </div>

      {events === null && recordings === null ? (
        <Card className="p-4 text-sm text-destructive">The kiosk camera can&apos;t be reached right now.</Card>
      ) : null}

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Events {events ? `(${events.length} newest)` : ""}</h2>
        {events?.length === 0 && <p className="text-sm text-muted-foreground">No events yet.</p>}
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
          {events?.map((event) => (
            <a key={event.photo} href={media("events", event.photo)} target="_blank" rel="noreferrer" className="group">
              <Card className="gap-2 overflow-hidden p-0">
                {/* eslint-disable-next-line @next/next/no-img-element -- proxied camera photo */}
                <img src={media("events", event.photo)} alt={`${KIND[event.kind].label} at ${event.time}`} loading="lazy" className="aspect-[4/3] w-full object-cover" />
                <div className="space-y-1 px-3 pb-3">
                  <div className="flex items-center justify-between gap-2">
                    <Badge className={KIND[event.kind].className}>{KIND[event.kind].label}</Badge>
                    <span className="text-xs text-muted-foreground">{event.time.replace("T", " ")}</span>
                  </div>
                  {event.labels.length > 0 && <p className="truncate text-xs text-muted-foreground">Sees: {event.labels.join(", ")}</p>}
                </div>
              </Card>
            </a>
          ))}
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Video clips {recordings ? `(${recordings.length})` : ""}</h2>
        {recordings?.length === 0 && <p className="text-sm text-muted-foreground">No clips yet.</p>}
        <ul className="space-y-3">
          {recordings?.map((clip) => (
            <li key={clip.name}>
              <Card className="gap-2 p-3">
                <div className="flex items-center justify-between gap-2 text-sm">
                  <span className="font-medium">{clipTime(clip.name)}</span>
                  <span className="text-xs text-muted-foreground">{(clip.bytes / 1e6).toFixed(0)} MB</span>
                  {clip.recording ? (
                    <Badge className="bg-red-600 text-white">Recording now</Badge>
                  ) : (
                    <a href={`${media("recordings", clip.name)}?download=1`} className="flex items-center gap-1 text-xs underline">
                      <Download className="size-3.5" aria-hidden /> Download
                    </a>
                  )}
                </div>
                <video controls preload="none" src={media("recordings", clip.name)} className="w-full max-w-2xl rounded-md bg-black" />
              </Card>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
