import "server-only";
import { logger } from "@/lib/logger";
import { supabaseAdmin } from "@/lib/supabase/admin";

/**
 * Run a scheduled task only if no other instance is running it (a lease row
 * in Postgres; a crashed run's lease simply expires). Returns null when
 * another run holds the lease.
 */
export async function withCronLease<T>(name: string, seconds: number, run: () => Promise<T>): Promise<T | null> {
  const db = supabaseAdmin();
  const { data, error } = await db.rpc("claim_cron", { p_name: name, p_seconds: seconds });
  if (error) throw new Error(`claim_cron failed: ${error.message}`);
  if (!data) {
    logger.info({ task: name }, "scheduled task already running elsewhere; skipped");
    return null;
  }
  try {
    return await run();
  } finally {
    await db.rpc("release_cron", { p_name: name });
  }
}

/** At most once per interval across all instances (the lease is not released). */
export async function oncePer(name: string, seconds: number): Promise<boolean> {
  const { data, error } = await supabaseAdmin().rpc("claim_cron", { p_name: name, p_seconds: seconds });
  if (error) throw new Error(`claim_cron failed: ${error.message}`);
  return Boolean(data);
}
