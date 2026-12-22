import "server-only";
import { CircuitOpenError } from "@/lib/circuit-breaker";
import { parseDbError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { initializeTransaction, PaystackError, verifyTransaction, type PaystackTransaction } from "@/lib/paystack/client";
import { supabaseAdmin } from "@/lib/supabase/admin";

// A checkout link is reused for a double tap or a quick retry, but not
// forever: after this, a retry starts a fresh attempt (…-2).
const REUSE_CHECKOUT_LINK_MS = 15 * 60 * 1000;

export type StartPaymentResult =
  | { ok: true; url: string }
  | { ok: false; reason: "not_payable" | "expired" | "paid" | "unavailable"; message: string };

function siteUrl() {
  return (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/$/, "");
}

/**
 * Get a Paystack checkout link for an order waiting for payment: reuse the
 * latest open attempt's link, or create a new attempt (unique reference
 * LUM-000123-N, amount from the order in the database) and initialise it.
 */
export async function startPayment(orderId: string): Promise<StartPaymentResult> {
  const db = supabaseAdmin();
  const { data: order } = await db
    .from("orders")
    .select("id, number, email, phone, status, payment_method, payment_status, expires_at, access_token, total_kobo")
    .eq("id", orderId)
    .maybeSingle();
  if (!order || order.payment_method !== "paystack") return { ok: false, reason: "not_payable", message: "This order isn't paid online." };
  if (order.payment_status === "paid") return { ok: false, reason: "paid", message: "This order is already paid." };
  if (order.status !== "awaiting_payment" || (order.expires_at && new Date(order.expires_at) < new Date())) {
    return { ok: false, reason: "expired", message: "This order expired before payment. Please place a new order or chat with us on WhatsApp." };
  }

  const { data: latest } = await db
    .from("payments")
    .select("reference, status, authorization_url, created_at")
    .eq("order_id", orderId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (
    latest?.status === "initialized" &&
    latest.authorization_url &&
    Date.now() - new Date(latest.created_at).getTime() < REUSE_CHECKOUT_LINK_MS
  ) {
    // Ask Paystack how the open attempt went before sending the customer back to it.
    const reuse = await shouldReuseAttempt(latest.reference, latest.created_at);
    if (reuse === "paid") return { ok: false, reason: "paid", message: "This order is already paid." };
    if (reuse === "reuse") return { ok: true, url: latest.authorization_url };
  }

  const { data: attempt, error } = await db.rpc("create_payment_attempt", { p_order_id: orderId });
  if (error) {
    const mapped = parseDbError(error);
    if (mapped.code === "order_expired" || mapped.code === "order_not_awaiting_payment") {
      return { ok: false, reason: "expired", message: "This order expired before payment. Please place a new order or chat with us on WhatsApp." };
    }
    logger.error({ code: mapped.code, order: order.number }, "payment attempt not created");
    return { ok: false, reason: "unavailable", message: "We couldn't start the payment. Please try again." };
  }
  const payment = attempt as { reference: string; amount_kobo: number };

  try {
    const init = await initializeTransaction({
      email: order.email as string,
      amountKobo: payment.amount_kobo,
      reference: payment.reference,
      callbackUrl: `${siteUrl()}/api/v1/payments/return/${order.number}/${order.access_token}`,
      metadata: { order_id: order.id, order_number: order.number, phone: order.phone },
    });
    await db.rpc("set_payment_checkout", {
      p_reference: payment.reference,
      p_authorization_url: init.authorization_url,
      p_access_code: init.access_code,
    });
    logger.info({ order: order.number, reference: payment.reference }, "payment initialised");
    return { ok: true, url: init.authorization_url };
  } catch (error) {
    // The order and its reserved stock are kept; the customer retries with a
    // new reference, or the order expires and the stock is released.
    await db.rpc("mark_payment_attempt_status", { p_reference: payment.reference, p_status: "failed", p_raw: null });
    logger.error({ order: order.number, err: (error as Error).message, circuitOpen: error instanceof CircuitOpenError }, "payment initialise failed");
    return {
      ok: false,
      reason: "unavailable",
      message: "Online payment is having a problem right now. Your order is saved: try again in a minute, or chat with us on WhatsApp.",
    };
  }
}

/**
 * Reuse an open attempt's checkout link only while it can still be paid:
 * Paystack reports it in progress, or it is a moment old (a double tap; an
 * untouched transaction reads "abandoned"). A failed attempt gets a new
 * reference. If Paystack can't be asked, reuse the link.
 */
async function shouldReuseAttempt(reference: string, createdAt: string): Promise<"reuse" | "new" | "paid"> {
  let outcome: VerifyOutcome;
  try {
    outcome = await verifyAndRecord(reference);
  } catch {
    return "reuse";
  }
  if (outcome === "paid" || outcome === "already_recorded") return "paid";
  if (outcome === "pending") return "reuse";
  if (outcome === "abandoned" && Date.now() - new Date(createdAt).getTime() < 2 * 60 * 1000) return "reuse";
  return "new";
}

export type VerifyOutcome =
  | "paid"
  | "already_recorded"
  | "amount_mismatch"
  | "unknown_reference"
  | "paid_after_expiry"
  | "duplicate_payment"
  | "failed"
  | "abandoned"
  | "pending"
  | "not_found";

/**
 * Ask Paystack (Verify Transaction, server to server) what happened to a
 * reference, and record it. This is the only path that marks an order paid;
 * it is called by the signed webhook, by the retry job and by reconciliation,
 * never by the browser redirect. Idempotent: replays are no-ops.
 */
export async function verifyAndRecord(reference: string): Promise<VerifyOutcome> {
  let transaction: PaystackTransaction;
  try {
    transaction = await verifyTransaction(reference);
  } catch (error) {
    if (error instanceof PaystackError && error.status !== null && error.status >= 400 && error.status < 500 && error.status !== 429) {
      return "not_found"; // Paystack has no transaction with this reference
    }
    throw error; // outage: caller retries later
  }
  if (transaction.reference !== reference) {
    logger.error({ reference, returned: transaction.reference }, "paystack verify returned a different reference");
    throw new Error("Verify returned a different reference");
  }

  const db = supabaseAdmin();
  if (transaction.status === "success") {
    const { data, error } = await db.rpc("mark_payment_success", {
      p_reference: reference,
      p_amount_kobo: transaction.amount,
      p_currency: transaction.currency,
      p_paystack_id: transaction.id,
      p_channel: transaction.channel,
      p_paid_at: transaction.paid_at,
      // Only what we need: never card details.
      p_raw: { id: transaction.id, status: transaction.status, amount: transaction.amount, currency: transaction.currency, channel: transaction.channel, paid_at: transaction.paid_at },
    });
    if (error) throw new Error(`mark_payment_success failed: ${error.message}`);
    const result = (data as { result: VerifyOutcome }).result;
    logger.info({ reference, result }, "payment verified");
    return result;
  }
  if (transaction.status === "failed" || transaction.status === "abandoned") {
    await db.rpc("mark_payment_attempt_status", {
      p_reference: reference,
      p_status: transaction.status,
      p_raw: { id: transaction.id, status: transaction.status },
    });
    return transaction.status;
  }
  return "pending";
}

/** Read-only status check for the return page: asks Paystack, records nothing. */
export async function peekPaymentStatus(reference: string): Promise<"success" | "failed" | "pending" | "unknown"> {
  try {
    const transaction = await verifyTransaction(reference);
    if (transaction.status === "success") return "success";
    if (transaction.status === "failed" || transaction.status === "abandoned") return "failed";
    return "pending";
  } catch {
    return "unknown";
  }
}
