export const ASSET_IMAGES_BUCKET = "asset-images";

/** Storage object path from a public asset-images URL on this project, or null for anything else. */
export function storagePathFromPublicUrl(url: string | null | undefined, supabaseUrl: string): string | null {
  if (!url || !supabaseUrl) return null;
  const prefix = `${supabaseUrl.replace(/\/$/, "")}/storage/v1/object/public/${ASSET_IMAGES_BUCKET}/`;
  if (!url.startsWith(prefix)) return null;
  const path = decodeURIComponent(url.slice(prefix.length).split("?")[0]);
  return path && !path.includes("..") ? path : null;
}
