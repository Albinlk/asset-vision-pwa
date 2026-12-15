import { createBrowserClient } from "@supabase/ssr";
import { assertSupabaseConfigured, supabaseAnonKey, supabaseUrl } from "./env";

export function createClient() {
  assertSupabaseConfigured();
  return createBrowserClient(supabaseUrl, supabaseAnonKey);
}
