import { connection } from "next/server";
import { runJobs } from "@/lib/jobs/worker";
import { logger } from "@/lib/logger";
import { hasCronSecret } from "@/lib/server-auth";

export const maxDuration = 60;

/** Background job worker. Called by the scheduler with Bearer CRON_SECRET. */
export async function GET(request: Request) {
  await connection();
  if (!hasCronSecret(request)) return Response.json({ error: "unauthorized" }, { status: 401 });
  const result = await runJobs();
  logger.info(result, "job worker run");
  return Response.json({ ok: true, ...result });
}
