import "server-only";
import { supabaseAdmin } from "@/lib/supabase/admin";

export type CheckResult = { ok: boolean; latencyMs: number; error?: string };

async function timed(name: string, run: () => Promise<void>, timeoutMs = 3000): Promise<CheckResult> {
  const started = performance.now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      run(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${name} timed out after ${timeoutMs}ms`)), timeoutMs);
      }),
    ]);
    return { ok: true, latencyMs: Math.round(performance.now() - started) };
  } catch (error) {
    return {
      ok: false,
      latencyMs: Math.round(performance.now() - started),
      error: error instanceof Error ? error.message : "unknown error",
    };
  } finally {
    clearTimeout(timer);
  }
}

/** Database and storage reachability, each with a timeout. */
export async function dependencyChecks(): Promise<Record<"database" | "storage", CheckResult>> {
  const [database, storage] = await Promise.all([
    timed("database", async () => {
      const { error } = await supabaseAdmin().from("feature_flags").select("key").limit(1);
      if (error) throw new Error(error.message);
    }),
    timed("storage", async () => {
      const { error } = await supabaseAdmin().storage.listBuckets();
      if (error) throw new Error(error.message);
    }),
  ]);
  return { database, storage };
}
