export const PREFERRED_SHELL_COOKIE = "preferred_shell";
export type Shell = "desktop" | "mobile";

// Phones only: tablets (iPad, Android without "Mobile") get the desktop dashboard.
const PHONE_UA = /iPhone|iPod|Android.*Mobile|Windows Phone|Mobi/i;

export function shellHomePath(preferredShell: string | undefined, userAgent: string | null): "/m" | "/dashboard" {
  if (preferredShell === "mobile") return "/m";
  if (preferredShell === "desktop") return "/dashboard";
  return PHONE_UA.test(userAgent ?? "") ? "/m" : "/dashboard";
}

export function isProtectedPath(pathname: string): boolean {
  return pathname === "/dashboard" || pathname.startsWith("/dashboard/") || pathname === "/m" || pathname.startsWith("/m/");
}
