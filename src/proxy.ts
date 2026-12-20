import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isProtectedPath, PREFERRED_SHELL_COOKIE, shellHomePath } from "@/lib/device";
import { isSupabaseConfigured, supabaseAnonKey, supabaseUrl } from "@/lib/supabase/env";

// Open mode: with these set (server-only, on the kiosk device), every page opens without a login, signed in as this
// shared account (an admin in the lab setup). /login still works for anyone who wants their own login.
const KIOSK_EMAIL = process.env.KIOSK_EMAIL;
const KIOSK_PASSWORD = process.env.KIOSK_PASSWORD;
const KIOSK_HOME = "/dashboard/kiosk";

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isProtected = isProtectedPath(pathname);

  // No keys yet: send app routes to /login, which explains what is missing.
  if (!isSupabaseConfigured) {
    return isProtected || pathname === "/"
      ? NextResponse.redirect(new URL("/login", request.url))
      : NextResponse.next();
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  // getUser() revalidates with Supabase Auth and refreshes the session cookies.
  let {
    data: { user },
  } = await supabase.auth.getUser();

  // Nobody signed in: sign in as the shared account (cookies set via setAll).
  if (!user && KIOSK_EMAIL && KIOSK_PASSWORD && (pathname === "/" || isProtected)) {
    const { data, error } = await supabase.auth.signInWithPassword({ email: KIOSK_EMAIL, password: KIOSK_PASSWORD });
    if (error) console.error("[kiosk] auto sign-in failed:", error.message);
    user = data.user;
  }
  const isKioskAccount = Boolean(user && KIOSK_EMAIL && user.email === KIOSK_EMAIL);

  const redirectTo = (path: string) => {
    const redirect = NextResponse.redirect(new URL(path, request.url));
    response.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
    return redirect;
  };

  if (!user && (isProtected || pathname === "/")) {
    // Keep the query so a sticker scanned while signed out (/m/audit?asset=…) opens after login.
    return redirectTo(isProtected ? `/login?next=${encodeURIComponent(pathname + request.nextUrl.search)}` : "/login");
  }

  // The shared account starts on the kiosk screen; every other page stays reachable from the sidebar.
  if (isKioskAccount && pathname === "/") return redirectTo(KIOSK_HOME);

  if (user && !isKioskAccount && (pathname === "/" || pathname === "/login")) {
    return redirectTo(
      shellHomePath(request.cookies.get(PREFERRED_SHELL_COOKIE)?.value, request.headers.get("user-agent")),
    );
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|sw.js|manifest.webmanifest|icons/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
