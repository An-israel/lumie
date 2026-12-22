import "server-only";
import type { RenderedTemplate } from "@/emails/templates";
import { CircuitOpenError } from "@/lib/circuit-breaker";
import { logger } from "@/lib/logger";
import { supabaseAdmin } from "@/lib/supabase/admin";
import type { EmailSettings } from "./data";
import { renderEmail } from "./render";
import { resendConfigured, ResendError, sendViaResend } from "./resend";

export class RetryableEmailError extends Error {}

const FINAL = new Set(["sent", "delivered", "bounced", "complained", "delayed", "skipped"]);

/**
 * Send one email, at most once per dedupe key. Every attempt is logged in
 * email_log. Called only from the background queue: a failed email never
 * affects an order. Throws RetryableEmailError when the queue should retry.
 */
export async function deliverEmail(input: {
  settings: EmailSettings;
  template: string;
  to: string | null;
  dedupeKey: string;
  orderId?: string | null;
  build: () => RenderedTemplate;
}): Promise<"sent" | "skipped" | "already_sent" | "failed"> {
  const db = supabaseAdmin();
  const to = input.to?.trim().toLowerCase() ?? null;
  const log = logger.child({ template: input.template, dedupeKey: input.dedupeKey });
  if (!to) return "skipped"; // e.g. pay-on-delivery customer gave no email

  const { subject, element } = input.build();
  await db
    .from("email_log")
    .upsert(
      { template: input.template, to_address: to, order_id: input.orderId ?? null, status: "queued", dedupe_key: input.dedupeKey, subject },
      { onConflict: "dedupe_key", ignoreDuplicates: true },
    );
  const { data: existing } = await db.from("email_log").select("id, status, attempts").eq("dedupe_key", input.dedupeKey).single();
  if (!existing) throw new RetryableEmailError("email log row missing");
  if (FINAL.has(existing.status)) return "already_sent";

  const update = (values: Record<string, unknown>) => db.from("email_log").update(values).eq("id", existing.id);

  const skip = async (reason: string) => {
    await update({ status: "skipped", error: reason });
    log.info({ reason }, "email skipped");
    return "skipped" as const;
  };
  if (!resendConfigured()) return skip("Resend is not configured (RESEND_API_KEY)");
  if (!input.settings.sender) return skip("No sender address (email_sender setting)");
  const { data: suppressed } = await db.from("email_suppressions").select("reason").eq("email", to).maybeSingle();
  if (suppressed) return skip(`Address suppressed (${suppressed.reason})`);

  const { html, text } = await renderEmail(element);
  try {
    const { id } = await sendViaResend({
      from: `${input.settings.businessName} <${input.settings.sender}>`,
      to,
      replyTo: input.settings.replyTo ?? undefined,
      subject,
      html,
      text,
      idempotencyKey: input.dedupeKey,
      tags: [{ name: "template", value: input.template }],
    });
    await update({ status: "sent", provider_id: id, error: null, attempts: existing.attempts + 1 });
    log.info({ providerId: id }, "email sent");
    return "sent";
  } catch (error) {
    const retryable = error instanceof CircuitOpenError || (error instanceof ResendError && error.retryable);
    await update({ status: "failed", error: (error as Error).message.slice(0, 500), attempts: existing.attempts + 1 });
    log.warn({ err: (error as Error).message, retryable }, "email failed");
    if (retryable) throw new RetryableEmailError((error as Error).message);
    return "failed";
  }
}
