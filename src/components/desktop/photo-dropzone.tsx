"use client";

import { useEffect, useId, useState } from "react";
import { ImagePlus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Drag-and-drop (or click to browse) for one photo, with preview. */
export function PhotoDropzone({
  label,
  hint,
  file,
  onFile,
  disabled,
  className,
}: {
  label: string;
  hint?: string;
  file: File | null;
  onFile: (file: File | null) => void;
  disabled?: boolean;
  className?: string;
}) {
  const inputId = useId();
  const [dragging, setDragging] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);

  // Data URL via FileReader: nothing to revoke, and setState happens in the async callback.
  useEffect(() => {
    if (!file) return;
    let live = true;
    const reader = new FileReader();
    reader.onload = () => live && setPreview(reader.result as string);
    reader.readAsDataURL(file);
    return () => {
      live = false;
    };
  }, [file]);
  const shownPreview = file ? preview : null;

  const accept = (files: FileList | null) => {
    const picked = files?.[0];
    if (picked && picked.type.startsWith("image/")) onFile(picked);
  };

  return (
    <div className={cn("grid gap-1.5", className)}>
      <span className="text-sm font-medium">{label}</span>
      <label
        htmlFor={inputId}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          if (!disabled) accept(event.dataTransfer.files);
        }}
        className={cn(
          "relative flex aspect-[4/3] cursor-pointer flex-col items-center justify-center gap-2 overflow-hidden rounded-xl border-2 border-dashed text-center text-sm text-muted-foreground transition-colors hover:bg-muted/50 focus-within:ring-3 focus-within:ring-ring/50",
          dragging && "border-primary bg-primary/5",
          disabled && "pointer-events-none opacity-60",
        )}
      >
        {shownPreview ? (
          // eslint-disable-next-line @next/next/no-img-element -- local file preview, nothing for next/image to optimize
          <img src={shownPreview} alt={`${label} preview`} className="absolute inset-0 size-full object-cover" />
        ) : (
          <>
            <ImagePlus className="size-6" aria-hidden />
            <span>Drop a photo or click to browse</span>
            {hint && <span className="text-xs">{hint}</span>}
          </>
        )}
        <input
          id={inputId}
          type="file"
          accept="image/*"
          className="sr-only"
          disabled={disabled}
          onChange={(event) => {
            accept(event.target.files);
            event.target.value = "";
          }}
        />
      </label>
      {file && (
        <Button type="button" variant="ghost" size="xs" className="justify-self-start" onClick={() => onFile(null)} disabled={disabled}>
          <X data-icon="inline-start" aria-hidden />
          Remove photo
        </Button>
      )}
    </div>
  );
}
