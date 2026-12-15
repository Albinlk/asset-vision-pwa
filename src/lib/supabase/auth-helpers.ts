import type { SupabaseClient } from "@supabase/supabase-js";
import type { UserProfile } from "@/types/asset";
import { createClient } from "./server";

async function loadProfile(supabase: SupabaseClient): Promise<UserProfile | null> {
  const {
    data: { user },
  } = await supabase.auth.getUser(); // validates the JWT with Supabase Auth, unlike getSession()
  if (!user) return null;

  const { data, error } = await supabase
    .from("profiles")
    .select("id, email, full_name, role, created_at")
    .eq("id", user.id)
    .single<UserProfile>();

  return error ? null : data;
}

/** Returns the signed-in user's profile (with role), or null when signed out. */
export async function getCurrentUserProfile(): Promise<UserProfile | null> {
  return loadProfile(await createClient());
}

export async function isCurrentUserAdmin(): Promise<boolean> {
  return (await getCurrentUserProfile())?.role === "admin";
}

/** For server actions and data helpers: the client plus a profile, or a thrown error. */
export async function requireProfile({ adminOnly = false } = {}) {
  const supabase = await createClient();
  const profile = await loadProfile(supabase);
  if (!profile) throw new Error("Not signed in");
  if (adminOnly && profile.role !== "admin") throw new Error("Admins only");
  return { supabase, profile, isAdmin: profile.role === "admin" };
}
