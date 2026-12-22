"use client";
import { createBrowserClient } from "@supabase/ssr";
import { publicEnv } from "@/lib/env.public";

// Browser client for the admin (Realtime subscriptions, sign-in).
export function supabaseBrowser() {
  return createBrowserClient(publicEnv.supabaseUrl, publicEnv.supabaseAnonKey);
}
