import { kickJobs } from "@/lib/jobs/kick";
import { logger } from "@/lib/logger";
import { isValidPaystackSignature, PAYSTACK_WEBHOOK_IPS } from "@/lib/paystack/signature";
import { verifyAndRecord } from "@/lib/payments/service";
import { supabaseAdmin } from "@/lib/supabase/admin";

const MAX_BODY_BYTES = 256 * 1024;
const REFERENCE = /^LUM-\d{6,}-\d{1,3}$/;

/**
 * Paystack webhook: the source of truth for payments.
 * 1. Reject anything without a valid HMAC SHA-512 signature of the raw body.
 * 2. For charge.success, confirm with Verify Transaction (amount, currency,
 *    reference, status) and record it idempotently.
 * 3. Reply 200 quickly. If Paystack can't be reached to verify, a retry job
 *    is queued and we still reply 200 (Paystack's own retries are a bonus).
 * Emails and server-side events follow from the queue (domain events).
 */
export async function POST(request: Request) {
  const log = logger.child({ route: "webhooks/paystack" });

  if (process.env.PAYSTACK_WEBHOOK_IP_ALLOWLIST === "on") {
    const ip = request.headers.get("x-real-ip") ?? request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
    if (!ip || !(PAYSTACK_WEBHOOK_IPS as readonly string[]).includes(ip)) {
      log.warn({ ip }, "webhook from address not on the allowlist");
      return new Response("forbidden", { status: 403 });
    }
  }

  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > MAX_BODY_BYTES) return new Response("too large", { status: 413 });
  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) return new Response("too large", { status: 413 });

  if (!isValidPaystackSignature(raw, request.headers.get("x-paystack-signature"), process.env.PAYSTACK_SECRET_KEY)) {
    log.warn("webhook signature invalid");
    return new Response("invalid signature", { status: 401 });
  }

  let event: { event?: string; data?: { reference?: string } };
  try {
    event = JSON.parse(raw);
  } catch {
    return new Response("bad json", { status: 400 });
  }

  if (event.event !== "charge.success") {
    log.info({ event: event.event }, "webhook event ignored");
    return Response.json({ ok: true, ignored: true });
  }
  const reference = event.data?.reference;
  if (!reference || !REFERENCE.test(reference)) {
    log.warn("charge.success with an unexpected reference");
    if (reference) {
      // Still record it for the owner: money may have been taken.
      await supabaseAdmin().rpc("flag_reconciliation", { p_kind: "unknown_reference", p_reference: reference.slice(0, 100), p_order_id: null, p_details: { source: "webhook" } });
    }
    return Response.json({ ok: true });
  }

  try {
    const result = await verifyAndRecord(reference);
    log.info({ reference, result }, "webhook processed");
    kickJobs(); // payment emails, after the 200 is sent
    return Response.json({ ok: true, result });
  } catch (error) {
    await supabaseAdmin().rpc("enqueue_job", {
      p_type: "paystack.verify",
      p_payload: { reference },
      p_dedupe_key: `paystack.verify:${reference}`,
    });
    log.error({ reference, err: (error as Error).message }, "verify failed; retry queued");
    return Response.json({ ok: true, queued: true });
  }
}
