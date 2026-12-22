"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { logger } from "@/lib/logger";
import { callerFingerprint, rateLimit } from "@/lib/rate-limit";
import { supabaseServer } from "@/lib/supabase/server";

export type LoginState = { error: string | null };

const schema = z.object({ email: z.email().max(200), password: z.string().min(1).max(200) });

export async function signIn(_previous: LoginState, form: FormData): Promise<LoginState> {
  const parsed = schema.safeParse({ email: String(form.get("email") ?? "").trim().toLowerCase(), password: form.get("password") });
  if (!parsed.success) return { error: "Enter your email and password." };

  const [byCaller, byEmail] = await Promise.all([
    rateLimit(`login:${await callerFingerprint()}`, 10, 900),
    rateLimit(`login-email:${parsed.data.email}`, 5, 900),
  ]);
  if (!byCaller.allowed || !byEmail.allowed) return { error: "Too many attempts. Wait 15 minutes and try again." };

  const supabase = await supabaseServer();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) {
    logger.warn({ reason: error.code ?? error.message }, "admin sign-in failed");
    return { error: "That email and password don't match." };
  }
  redirect("/admin");
}

export async function signOut() {
  const supabase = await supabaseServer();
  await supabase.auth.signOut();
  redirect("/admin/login");
}
