"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { isProtectedPath, PREFERRED_SHELL_COOKIE, type Shell } from "@/lib/device";
import { isSupabaseConfigured, SUPABASE_NOT_CONFIGURED } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

export type AuthState = { error?: string; message?: string };

const credentialsSchema = z.object({
  email: z.email("Enter a valid email address"),
  password: z.string().min(8, "Password must be at least 8 characters"),
});

const signUpSchema = credentialsSchema.extend({
  full_name: z.string().trim().min(1, "Full name is required").max(120),
});

// Only same-app routes, so ?next= can't become an open redirect.
function afterLoginPath(next: FormDataEntryValue | null) {
  return typeof next === "string" && isProtectedPath(next) ? next : "/";
}

export async function signIn(_prev: AuthState, formData: FormData): Promise<AuthState> {
  if (!isSupabaseConfigured) return { error: SUPABASE_NOT_CONFIGURED };
  const parsed = credentialsSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) return { error: error.message };

  redirect(afterLoginPath(formData.get("next")));
}

export async function signUp(_prev: AuthState, formData: FormData): Promise<AuthState> {
  if (!isSupabaseConfigured) return { error: SUPABASE_NOT_CONFIGURED };
  const parsed = signUpSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const { email, password, full_name } = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({ email, password, options: { data: { full_name } } });
  if (error) return { error: error.message };

  // Email confirmation enabled in Supabase: no session until the link is clicked.
  if (!data.session) return { message: "Check your email to confirm your account, then sign in." };

  redirect("/");
}

export async function signOut() {
  if (isSupabaseConfigured) {
    const supabase = await createClient();
    await supabase.auth.signOut();
  }
  redirect("/login");
}

export async function setPreferredShell(shell: Shell) {
  if (shell !== "desktop" && shell !== "mobile") throw new Error("Invalid shell");
  (await cookies()).set(PREFERRED_SHELL_COOKIE, shell, {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
  });
  redirect(shell === "mobile" ? "/m" : "/dashboard");
}
