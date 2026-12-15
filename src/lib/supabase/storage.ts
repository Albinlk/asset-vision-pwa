import { ASSET_IMAGES_BUCKET } from "@/lib/assets/images";
import { createClient } from "./client";

/** Browser-side upload of an already-compressed photo; returns its public URL. */
export async function uploadAssetImage(file: File, kind: "item" | "label" | "scene"): Promise<string> {
  const supabase = createClient();
  const path = `${new Date().toISOString().slice(0, 7)}/${crypto.randomUUID()}-${kind}.jpg`;
  const { error } = await supabase.storage
    .from(ASSET_IMAGES_BUCKET)
    .upload(path, file, { contentType: file.type || "image/jpeg", upsert: false });
  if (error) throw new Error(`Photo upload failed: ${error.message}`);
  return supabase.storage.from(ASSET_IMAGES_BUCKET).getPublicUrl(path).data.publicUrl;
}
