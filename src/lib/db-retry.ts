import "server-only";
import { logger } from "@/lib/logger";

// Postgres errors that mean "try the same thing again": deadlock detected and
// serialization failure. Anything else is returned as is.
const RETRYABLE = new Set(["40P01", "40001"]);

type DbResult<T> = { data: T | null; error: { code?: string; message: string } | null };

/** Retry a database call up to 3 times on deadlock, with jittered backoff. */
export async function withDbRetry<T>(label: string, call: () => PromiseLike<DbResult<T>>, attempts = 3): Promise<DbResult<T>> {
  let result = await call();
  for (let attempt = 1; attempt < attempts && result.error?.code && RETRYABLE.has(result.error.code); attempt++) {
    const wait = 50 * 2 ** attempt + Math.random() * 50;
    logger.warn({ label, code: result.error.code, attempt }, "database conflict; retrying");
    await new Promise((resolve) => setTimeout(resolve, wait));
    result = await call();
  }
  return result;
}
