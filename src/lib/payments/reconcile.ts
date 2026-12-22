import "server-only";
import { logger } from "@/lib/logger";
import { listTransactions } from "@/lib/paystack/client";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { verifyAndRecord } from "./service";

const ABANDON_AFTER_MS = 60 * 60 * 1000;

/**
 * Reconcile our records with Paystack:
 * 1. Every open payment attempt older than two minutes is checked with Verify
 *    Transaction, which records any payment whose webhook never arrived.
 * 2. Every successful Paystack transaction in the window must match a
 *    successful payment of ours with the same amount; anything else is
 *    verified and recorded, which flags it for the owner (unknown
 *    reference, amount mismatch, paid after expiry, paid twice).
 */
export async function reconcilePayments(window: { from: Date; to: Date }) {
  const db = supabaseAdmin();
  const summary = { checkedOpen: 0, recovered: 0, checkedPaystack: 0, flagged: 0, errors: 0 };

  const { data: open } = await db.rpc("open_payment_attempts", { p_older_than_seconds: 120, p_limit: 200 });
  for (const attempt of (open ?? []) as { reference: string; created_at: string }[]) {
    summary.checkedOpen++;
    try {
      const outcome = await verifyAndRecord(attempt.reference);
      if (outcome === "paid") summary.recovered++;
      if (outcome === "not_found" && Date.now() - new Date(attempt.created_at).getTime() > ABANDON_AFTER_MS) {
        await db.rpc("mark_payment_attempt_status", { p_reference: attempt.reference, p_status: "abandoned", p_raw: null });
      }
    } catch (error) {
      summary.errors++;
      logger.warn({ reference: attempt.reference, err: (error as Error).message }, "reconcile verify failed");
    }
  }

  for (let page = 1; page <= 50; page++) {
    const transactions = await listTransactions({ from: window.from.toISOString(), to: window.to.toISOString(), page });
    if (transactions.length === 0) break;
    const successful = transactions.filter((t) => t.status === "success");
    const { data: ours } = await db
      .from("payments")
      .select("reference, status, amount_kobo")
      .in("reference", successful.map((t) => t.reference).concat("__none__"));
    const byReference = new Map((ours ?? []).map((p) => [p.reference, p]));
    for (const transaction of successful) {
      summary.checkedPaystack++;
      const mine = byReference.get(transaction.reference);
      if (mine?.status === "success" && mine.amount_kobo === transaction.amount) continue;
      try {
        const outcome = await verifyAndRecord(transaction.reference);
        if (outcome === "paid") summary.recovered++;
        else summary.flagged++;
      } catch (error) {
        summary.errors++;
        logger.warn({ reference: transaction.reference, err: (error as Error).message }, "reconcile record failed");
      }
    }
    if (transactions.length < 100) break;
  }

  logger.info(summary, "payments reconciled");
  return summary;
}
