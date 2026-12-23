import "server-only";
import { logger } from "@/lib/logger";
import { supabaseAdmin } from "@/lib/supabase/admin";

/**
 * Delete uploads nobody uses (e.g. a photo uploaded and then removed before
 * saving), older than two days, in bounded batches. The database decides
 * what is unused; deletion goes through the Storage API.
 */
export async function cleanupOrphanedMedia(maxFiles = 200): Promise<{ deleted: number }> {
  const db = supabaseAdmin();
  const { data, error } = await db.rpc("orphaned_media", { p_limit: maxFiles });
  if (error) throw new Error(`orphaned_media failed: ${error.message}`);
  const names = (data ?? []) as string[];
  let deleted = 0;
  for (let i = 0; i < names.length; i += 50) {
    const batch = names.slice(i, i + 50);
    const { error: removeError } = await db.storage.from("media").remove(batch);
    if (removeError) {
      logger.error({ err: removeError.message }, "media cleanup batch failed");
      break;
    }
    deleted += batch.length;
  }
  if (deleted) logger.info({ deleted }, "orphaned media removed");
  return { deleted };
}
