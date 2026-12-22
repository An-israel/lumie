import "server-only";
import { after } from "next/server";
import { logger } from "@/lib/logger";
import { runJobs } from "./worker";

/**
 * Run queued jobs (emails, payment checks) right after the response is sent,
 * so a customer's email arrives within seconds without slowing their
 * request. The every-minute scheduler is the safety net.
 */
export function kickJobs(budgetMs = 15_000) {
  after(async () => {
    try {
      await runJobs(budgetMs);
    } catch (error) {
      logger.warn({ err: (error as Error).message }, "background job run failed");
    }
  });
}
