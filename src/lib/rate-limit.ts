import "server-only";
import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { logger } from "@/lib/logger";
import { supabaseAdmin } from "@/lib/supabase/admin";

/** Hash of the caller's IP (never stored raw), for rate-limit buckets. */
export async function callerFingerprint(): Promise<string> {
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
  const salt = process.env.SESSION_HASH_SALT ?? "lumie-dev-salt";
  return createHash("sha256").update(`${salt}:${ip}`).digest("hex").slice(0, 32);
}

export type RateLimitResult = { allowed: boolean; retryAfterSeconds: number };

/**
 * Postgres-backed fixed-window limiter. Fails open (allows) if the database
 * call itself fails, so a limiter outage never blocks real customers; the
 * failure is logged.
 */
export async function rateLimit(bucket: string, limit: number, windowSeconds: number): Promise<RateLimitResult> {
  const { data, error } = await supabaseAdmin().rpc("rate_limit_hit", {
    p_bucket: bucket,
    p_limit: limit,
    p_window_seconds: windowSeconds,
  });
  if (error) {
    logger.error({ err: error.message, bucket }, "rate limiter unavailable");
    return { allowed: true, retryAfterSeconds: 0 };
  }
  const row = Array.isArray(data) ? data[0] : data;
  return { allowed: Boolean(row?.allowed), retryAfterSeconds: Number(row?.retry_after_seconds ?? 0) };
}
