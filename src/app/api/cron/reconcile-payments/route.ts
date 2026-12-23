import { connection } from "next/server";
import { logger } from "@/lib/logger";
import { paystackConfigured } from "@/lib/paystack/client";
import { reconcilePayments } from "@/lib/payments/reconcile";
import { withCronLease } from "@/lib/ops/cron";
import { hasCronSecret } from "@/lib/server-auth";

export const maxDuration = 60;

/** Daily reconciliation (Vercel Cron, Bearer CRON_SECRET): the last 48 hours. */
export async function GET(request: Request) {
  await connection();
  if (!hasCronSecret(request)) return Response.json({ error: "unauthorized" }, { status: 401 });
  if (!paystackConfigured()) return Response.json({ ok: true, skipped: "paystack not configured" });
  const to = new Date();
  const from = new Date(to.getTime() - 48 * 60 * 60 * 1000);
  try {
    // One run at a time, even if the scheduler fires twice.
    const result = await withCronLease("reconcile-payments", 300, () => reconcilePayments({ from, to }));
    return Response.json({ ok: true, ...(result ?? { skipped: "already running" }) });
  } catch (error) {
    logger.error({ err: (error as Error).message }, "reconciliation failed");
    return Response.json({ ok: false, error: "reconciliation failed" }, { status: 502 });
  }
}
