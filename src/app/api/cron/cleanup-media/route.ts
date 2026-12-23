import { connection } from "next/server";
import { withCronLease } from "@/lib/ops/cron";
import { cleanupOrphanedMedia } from "@/lib/ops/media-cleanup";
import { hasCronSecret } from "@/lib/server-auth";

export const maxDuration = 60;

/** Daily (Vercel Cron, Bearer CRON_SECRET): remove uploads nothing refers to. */
export async function GET(request: Request) {
  await connection();
  if (!hasCronSecret(request)) return Response.json({ error: "unauthorized" }, { status: 401 });
  const result = await withCronLease("cleanup-media", 120, cleanupOrphanedMedia);
  return Response.json({ ok: true, ...(result ?? { skipped: "already running" }) });
}
