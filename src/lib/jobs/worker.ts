import "server-only";
import { SpanStatusCode, trace } from "@opentelemetry/api";
import { logger } from "@/lib/logger";
import { handleDomainEvent, handleEmailJob, type EmailJob } from "@/lib/email/events";
import { verifyAndRecord } from "@/lib/payments/service";
import { handlePixelJob, queuePixelJobs, type PixelJob } from "@/lib/pixels/server";
import { supabaseAdmin } from "@/lib/supabase/admin";

const tracer = trace.getTracer("lumie-jobs");

type Job = { id: number; type: string; payload: Record<string, unknown>; attempts: number };
type Handler = (job: Job) => Promise<void>;

// Only job types listed here are claimed; a type added by a newer release
// waits for that release instead of failing.
const HANDLERS: Record<string, Handler> = {
  "paystack.verify": async (job) => {
    const outcome = await verifyAndRecord(String(job.payload.reference));
    if (outcome === "pending") throw new Error("payment still pending at Paystack");
  },
  domain_event: async (job) => {
    // Both steps are idempotent (dedupe keys), so a retry never sends twice.
    await queuePixelJobs(Number(job.payload.event_id));
    await handleDomainEvent(Number(job.payload.event_id));
  },
  "pixels.purchase": async (job) => handlePixelJob(job.payload as unknown as PixelJob),
  "email.send": async (job) => handleEmailJob(job.payload as unknown as EmailJob),
  "email.contact_message": async (job) =>
    handleEmailJob({ template: "owner_contact_message", to: "owner", message_id: String(job.payload.message_id) }),
};

/**
 * Claim and run jobs until the queue is empty or the time budget is used.
 * Called by the scheduler every minute, and right after a request that
 * queued work (via after()), so emails go out within seconds.
 */
export async function runJobs(budgetMs = 45_000): Promise<{ done: number; failed: number }> {
  const db = supabaseAdmin();
  const started = Date.now();
  let done = 0;
  let failed = 0;
  while (Date.now() - started < budgetMs) {
    const { data, error } = await db.rpc("claim_jobs", { p_batch: 10, p_lease_seconds: 120, p_types: Object.keys(HANDLERS) });
    if (error) throw new Error(`claim_jobs failed: ${error.message}`);
    const jobs = (data ?? []) as Job[];
    if (jobs.length === 0) break;
    for (const job of jobs) {
      const span = tracer.startSpan(`job ${job.type}`, { attributes: { "lumie.job.id": job.id, "lumie.job.attempts": job.attempts } });
      try {
        await HANDLERS[job.type](job);
        span.setStatus({ code: SpanStatusCode.OK });
        await db.rpc("complete_job", { p_id: job.id });
        done++;
      } catch (err) {
        await db.rpc("fail_job", { p_id: job.id, p_error: (err as Error).message });
        logger.warn({ job: job.id, type: job.type, attempts: job.attempts, err: (err as Error).message }, "job failed");
        span.setStatus({ code: SpanStatusCode.ERROR, message: (err as Error).message });
        failed++;
      } finally {
        span.end();
      }
    }
  }
  return { done, failed };
}
