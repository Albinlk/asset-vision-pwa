import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isProtectedPath, PREFERRED_SHELL_COOKIE, shellHomePath } from "@/lib/device";
import { isSupabaseConfigured, supabaseAnonKey, supabaseUrl } from "@/lib/supabase/env";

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
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const redirectTo = (path: string) => {
    const redirect = NextResponse.redirect(new URL(path, request.url));
    response.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
    return redirect;
  };

  if (!user && (isProtected || pathname === "/")) {
    // Keep the query so a sticker scanned while signed out (/m/audit?asset=…) opens after login.
    return redirectTo(isProtected ? `/login?next=${encodeURIComponent(pathname + request.nextUrl.search)}` : "/login");
  }

  if (user && (pathname === "/" || pathname === "/login")) {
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
