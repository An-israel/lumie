"use server";

import { z } from "zod";
import { siteUrl } from "@/lib/email/data";
import { callerFingerprint, rateLimit } from "@/lib/rate-limit";
import { supabaseServer } from "@/lib/supabase/server";

export type ForgotState = { done: boolean; error: string | null };

export async function requestReset(_state: ForgotState, form: FormData): Promise<ForgotState> {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  if (!z.email().safeParse(email).success) return { done: false, error: "Enter your email address." };
  const limit = await rateLimit(`reset:${await callerFingerprint()}`, 5, 3600);
  if (!limit.allowed) return { done: false, error: "Too many requests. Try again in an hour." };
  const supabase = await supabaseServer();
  // Same answer whether or not the account exists.
  await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${siteUrl()}/admin/set-password` });
  return { done: true, error: null };
}
