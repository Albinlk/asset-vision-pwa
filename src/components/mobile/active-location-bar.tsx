"use client";

import { useState } from "react";
import { MapPin, Pencil } from "lucide-react";
import { useActiveLocation } from "@/components/mobile/use-active-location";
import { Button } from "@/components/ui/button";
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { LOCATION_PRESETS } from "@/lib/location";
import { cn } from "@/lib/utils";

/** Persistent "Active Field Location": every scan and snap defaults to this room. */
export function ActiveLocationBar() {
  const { location, recent, setLocation } = useActiveLocation();
  const [open, setOpen] = useState(false);
  const [custom, setCustom] = useState("");

  const choose = (value: string | null) => {
    setLocation(value);
    setOpen(false);
    setCustom("");
  };
  const options = [...new Set([...recent, ...LOCATION_PRESETS])];

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(
          "flex w-full items-center gap-3 rounded-2xl border bg-background p-4 text-left shadow-sm active:scale-[0.99]",
          !location && "border-amber-400 bg-amber-50 dark:bg-amber-950/30",
        )}
      >
        <MapPin className="size-5 shrink-0 text-primary" aria-hidden />
        <span className="grid flex-1">
          <span className="text-xs text-muted-foreground">Active field location</span>
          <span className="font-semibold">{location ?? "Tap to set your current room"}</span>
        </span>
        <Pencil className="size-4 text-muted-foreground" aria-hidden />
      </button>

      <Drawer open={open} onOpenChange={setOpen}>
        <DrawerContent>
          <DrawerHeader>
            <DrawerTitle>Where are you working?</DrawerTitle>
            <DrawerDescription>New snaps and audits default to this room until you change it.</DrawerDescription>
          </DrawerHeader>
          <div className="grid gap-4 px-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
            <div className="flex flex-wrap gap-2">
              {options.map((option) => (
                <Button
                  key={option}
                  variant={option === location ? "default" : "outline"}
                  className="h-11 rounded-full px-4"
                  onClick={() => choose(option)}
                >
                  {option}
                </Button>
              ))}
            </div>
            <form
              className="flex gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                if (custom.trim()) choose(custom);
              }}
            >
              <Input
                aria-label="Custom location"
                placeholder="Custom room, e.g. Lab 2.14"
                value={custom}
                onChange={(event) => setCustom(event.target.value)}
                className="h-12 text-base"
                maxLength={120}
              />
              <Button type="submit" className="h-12 px-5" disabled={!custom.trim()}>
                Set
              </Button>
            </form>
            {location && (
              <Button variant="ghost" onClick={() => choose(null)}>
                Clear location
              </Button>
            )}
          </div>
        </DrawerContent>
      </Drawer>
    </>
  );
}
