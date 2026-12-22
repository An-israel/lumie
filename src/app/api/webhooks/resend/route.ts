import { isValidResendWebhook } from "@/lib/email/webhook-signature";
import { logger } from "@/lib/logger";
import { supabaseAdmin } from "@/lib/supabase/admin";

const STATUS: Record<string, "delivered" | "bounced" | "complained" | "delayed"> = {
  "email.delivered": "delivered",
  "email.bounced": "bounced",
  "email.complained": "complained",
  "email.delivery_delayed": "delayed",
};
// A later "delivered" or "delayed" never overwrites a bounce or complaint.
const CAN_BECOME: Record<string, string[]> = {
  delivered: ["queued", "sent", "delayed"],
  delayed: ["queued", "sent"],
  bounced: ["queued", "sent", "delayed", "delivered"],
  complained: ["queued", "sent", "delayed", "delivered", "bounced"],
};

/**
 * Resend delivery webhooks (delivered, bounced, complained, delayed),
 * signed the Svix way with RESEND_WEBHOOK_SECRET. Updates the email log;
 * hard bounces and complaints are never emailed again. Idempotent.
 */
export async function POST(request: Request) {
  const raw = await request.text();
  if (raw.length > 256 * 1024) return new Response("too large", { status: 413 });
  const valid = isValidResendWebhook(
    process.env.RESEND_WEBHOOK_SECRET,
    { id: request.headers.get("svix-id"), timestamp: request.headers.get("svix-timestamp"), signature: request.headers.get("svix-signature") },
    raw,
  );
  if (!valid) {
    logger.warn({ route: "webhooks/resend" }, "webhook signature invalid");
    return new Response("invalid signature", { status: 401 });
  }

  let event: { type?: string; data?: { email_id?: string; to?: string[]; bounce?: { type?: string } } };
  try {
    event = JSON.parse(raw);
  } catch {
    return new Response("bad json", { status: 400 });
  }
  const status = event.type ? STATUS[event.type] : undefined;
  const providerId = event.data?.email_id;
  if (!status || !providerId) return Response.json({ ok: true, ignored: true });

  const db = supabaseAdmin();
  await db.from("email_log").update({ status }).eq("provider_id", providerId).in("status", CAN_BECOME[status]);

  const hardBounce = status === "bounced" && (event.data?.bounce?.type ?? "Permanent").toLowerCase() !== "transient";
  if (hardBounce || status === "complained") {
    const rows = (event.data?.to ?? []).map((email) => ({ email: email.toLowerCase(), reason: status }));
    if (rows.length) await db.from("email_suppressions").upsert(rows, { onConflict: "email", ignoreDuplicates: true });
  }
  logger.info({ status, providerId }, "email delivery update");
  return Response.json({ ok: true });
}
