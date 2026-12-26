import "server-only";
import * as T from "@/emails/templates";
import { logger } from "@/lib/logger";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { loadEmailOrder, loadEmailSettings, siteUrl } from "./data";
import { deliverEmail, RetryableEmailError } from "./send";

/** The emails a domain event causes. One email.send job is queued per email. */
export type EmailJob =
  | { template: OrderTemplate; to: "customer" | "owner"; order_id: string; event_id: number }
  | { template: "owner_low_stock"; to: "owner"; event_id: number; product_id: string; name: string; available: number; threshold: number }
  | { template: "owner_payment_problem"; to: "owner"; event_id: number; order_id: string | null; kind: string; reference: string }
  | { template: "owner_contact_message"; to: "owner"; message_id: string };

type OrderTemplate =
  | "order_received"
  | "payment_received"
  | "order_confirmed"
  | "order_dispatched"
  | "order_delivered"
  | "order_cancelled"
  | "payment_not_completed"
  | "owner_new_order";

const ORDER_TEMPLATES: Record<OrderTemplate, (brand: Parameters<typeof T.orderReceived>[0], order: Parameters<typeof T.orderReceived>[1]) => T.RenderedTemplate> = {
  order_received: T.orderReceived,
  payment_received: T.paymentReceived,
  order_confirmed: T.orderConfirmed,
  order_dispatched: T.orderDispatched,
  order_delivered: T.orderDelivered,
  order_cancelled: T.orderCancelled,
  payment_not_completed: T.paymentNotCompleted,
  owner_new_order: T.ownerNewOrder,
};

type DomainEvent = { id: number; type: string; order_id: string | null; payload: Record<string, unknown> };

/**
 * Which emails each event sends. When Paystack confirms a payment the buyer
 * gets "payment received" and the owner gets the new-order alert (unpaid
 * orders that expire would only be noise). The pay-on-delivery branch only
 * serves orders placed before it was switched off on 26 Dec 2026.
 */
export async function emailsForEvent(event: DomainEvent): Promise<EmailJob[]> {
  const orderJob = (template: OrderTemplate, to: "customer" | "owner"): EmailJob => ({ template, to, order_id: event.order_id!, event_id: event.id });
  switch (event.type) {
    case "order.created":
      return event.payload.payment_method === "cod" ? [orderJob("order_received", "customer"), orderJob("owner_new_order", "owner")] : [];
    case "payment.succeeded":
      return [orderJob("payment_received", "customer"), orderJob("owner_new_order", "owner")];
    case "order.confirmed":
      return [orderJob("order_confirmed", "customer")];
    case "order.dispatched":
      return [orderJob("order_dispatched", "customer")];
    case "order.delivered":
      return [orderJob("order_delivered", "customer")];
    case "order.cancelled":
      // An expired Paystack order gets "payment not completed" instead.
      return event.payload.note === "Payment not completed in time" ? [] : [orderJob("order_cancelled", "customer")];
    case "payment.expired":
      return [orderJob("payment_not_completed", "customer")];
    case "payment.problem":
      return [{ template: "owner_payment_problem", to: "owner", event_id: event.id, order_id: event.order_id, kind: String(event.payload.kind), reference: String(event.payload.reference) }];
    case "stock.low":
      return [{
        template: "owner_low_stock", to: "owner", event_id: event.id, product_id: String(event.payload.product_id),
        name: String(event.payload.name), available: Number(event.payload.available), threshold: Number(event.payload.threshold),
      }];
    default:
      return [];
  }
}

export function emailDedupeKey(job: EmailJob): string {
  return job.template === "owner_contact_message" ? `email:contact:${job.message_id}` : `email:${job.template}:${job.to}:${job.event_id}`;
}

/** domain_event job: queue its emails, then mark the event processed. */
export async function handleDomainEvent(eventId: number): Promise<void> {
  const db = supabaseAdmin();
  const { data: event } = await db.from("domain_events").select("id, type, order_id, payload").eq("id", eventId).maybeSingle();
  if (!event) return;
  for (const job of await emailsForEvent(event as DomainEvent)) {
    const key = emailDedupeKey(job);
    const { error } = await db.rpc("enqueue_job", { p_type: "email.send", p_payload: job, p_dedupe_key: key });
    if (error) throw new Error(`enqueue email failed: ${error.message}`);
  }
  await db.from("domain_events").update({ processed_at: new Date().toISOString() }).eq("id", eventId);
}

/** email.send job: build and send one email. */
export async function handleEmailJob(job: EmailJob): Promise<void> {
  const settings = await loadEmailSettings();
  const site = siteUrl();
  const key = emailDedupeKey(job);

  if (job.template === "owner_contact_message") {
    const { data: message } = await supabaseAdmin().from("contact_messages").select("name, phone, email, message").eq("id", job.message_id).maybeSingle();
    if (!message) return;
    await deliverEmail({
      settings, template: job.template, to: settings.ownerEmail, dedupeKey: key,
      build: () => T.ownerContactMessage(settings, { ...message, adminUrl: `${site}/admin/messages` }),
    });
    return;
  }
  if (job.template === "owner_low_stock") {
    await deliverEmail({
      settings, template: job.template, to: settings.ownerEmail, dedupeKey: key,
      build: () => T.ownerLowStock(settings, { productName: job.name, available: job.available, threshold: job.threshold, adminUrl: `${site}/admin/products` }),
    });
    return;
  }
  if (job.template === "owner_payment_problem") {
    const order = job.order_id ? await loadEmailOrder(job.order_id) : null;
    await deliverEmail({
      settings, template: job.template, to: settings.ownerEmail, dedupeKey: key, orderId: job.order_id,
      build: () => T.ownerPaymentProblem(settings, { kind: job.kind, reference: job.reference, order, adminUrl: `${site}/admin/reconciliation` }),
    });
    return;
  }

  const order = await loadEmailOrder(job.order_id);
  if (!order) {
    logger.warn({ orderId: job.order_id, template: job.template }, "email for a missing order dropped");
    return;
  }
  await deliverEmail({
    settings,
    template: job.template,
    to: job.to === "owner" ? settings.ownerEmail : order.email,
    dedupeKey: key,
    orderId: job.order_id,
    build: () => ORDER_TEMPLATES[job.template](settings, order),
  });
}

export { RetryableEmailError };
