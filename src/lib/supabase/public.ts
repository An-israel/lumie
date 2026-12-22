import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { publicEnv } from "@/lib/env.public";

// Anonymous, cookie-less client for public catalog reads (RLS applies).
// Safe inside cached server functions because it never touches cookies.
let client: SupabaseClient | undefined;

export function supabasePublic(): SupabaseClient {
  if (client) return client;
  client = createClient(publicEnv.supabaseUrl, publicEnv.supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return client;
}
