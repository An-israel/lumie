import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { serverEnv } from "@/lib/env";

// Service-role client: bypasses RLS. Server code only, and only for
// operations that go through checked SECURITY DEFINER functions or that the
// calling server code has already authorised.
let client: SupabaseClient | undefined;

export function supabaseAdmin(): SupabaseClient {
  if (client) return client;
  const env = serverEnv();
  client = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    // Every database call gives up after 10 s instead of hanging a request.
    global: {
      headers: { "x-application-name": "lumie-web" },
      fetch: (input, init) => fetch(input, { ...init, signal: init?.signal ?? AbortSignal.timeout(10_000) }),
    },
  });
  return client;
}
