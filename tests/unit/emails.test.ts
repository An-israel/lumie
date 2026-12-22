import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import * as T from "@/emails/templates";
import type { Brand, EmailOrder } from "@/emails/types";
import { renderEmail } from "@/lib/email/render";
import { emailDedupeKey, emailsForEvent } from "@/lib/email/events";
import { isValidResendWebhook, signResendWebhook } from "@/lib/email/webhook-signature";

// Sample data with clearly artificial values (not real prices or facts).
const brand: Brand = { businessName: "Lumie", siteUrl: "https://example.test", whatsappNumber: "+2348000000000" };
const order: EmailOrder = {
  number: "LUM-000123",
  customerName: "Ada Test",
  phone: "+2348030000000",
  whatsapp: "+2348030000000",
  email: "ada@example.com",
  items: [{ name: "[model name]", quantity: 1, lineTotalKobo: 1_234_500 }],
  subtotalKobo: 1_234_500,
  deliveryFeeKobo: 150_000,
  totalKobo: 1_384_500,
  areaLabel: "Lekki Phase 1 (Island)",
  zoneName: "Island",
  deliveryTimeText: null,
  address: "12 Test Street",
  landmark: "the market",
  note: null,
  paymentMethod: "cod",
  paymentStatus: "cod_pending",
  status: "pending_confirmation",
  riderName: "Tunde",
  riderPhone: "+2348011111111",
  cancelReason: "Customer asked to cancel",
  orderUrl: "https://example.test/order/LUM-000123/thanks?key=k",
  adminUrl: "https://example.test/admin/orders/1",
};

const all: [string, T.RenderedTemplate][] = [
  ["order_received", T.orderReceived(brand, order)],
  ["payment_received", T.paymentReceived(brand, { ...order, paymentMethod: "paystack", paymentStatus: "paid" })],
  ["order_confirmed", T.orderConfirmed(brand, order)],
  ["order_dispatched", T.orderDispatched(brand, order)],
  ["order_delivered", T.orderDelivered(brand, order)],
  ["order_cancelled", T.orderCancelled(brand, order)],
  ["order_cancelled_prepaid", T.orderCancelled(brand, { ...order, paymentMethod: "paystack", paymentStatus: "paid" })],
  ["payment_not_completed", T.paymentNotCompleted(brand, { ...order, paymentMethod: "paystack", paymentStatus: "expired" })],
  ["owner_new_order", T.ownerNewOrder(brand, order)],
  ["owner_new_order_unlisted", T.ownerNewOrder(brand, { ...order, zoneName: null, deliveryFeeKobo: null, areaLabel: "Festac Town" })],
  ["owner_low_stock", T.ownerLowStock(brand, { productName: "[model name]", available: 3, threshold: 5, adminUrl: "https://example.test/admin/products" })],
  ["owner_contact_message", T.ownerContactMessage(brand, { name: "Tolu", phone: "+2348030000700", email: null, message: "Do you deliver to Festac?\nThanks", adminUrl: "https://example.test/admin/messages" })],
  ["owner_payment_problem", T.ownerPaymentProblem(brand, { kind: "paid_after_expiry", reference: "LUM-000123-1", order, adminUrl: "https://example.test/admin/reconciliation" })],
  ["owner_daily_summary", T.ownerDailySummary(brand, { date: "2026-12-21", orders: 4, revenueKobo: 5_000_000, pendingConfirmation: 2, pendingFee: 1, adminUrl: "https://example.test/admin" })],
];

const renderText = async (element: T.RenderedTemplate["element"], options?: { plainText: true }) => {
  const { html, text } = await renderEmail(element);
  return options?.plainText ? text : html;
};

describe("email templates", () => {
  it.each(all)("%s renders HTML and plain text with a WhatsApp link", async (name, template) => {
    const { html, text } = await renderEmail(template.element);
    expect(template.subject.length).toBeGreaterThan(5);
    expect(html).toMatch(/https:\/\/wa\.me\/234\d{10}/);
    expect(text).toMatch(/wa\.me\/234\d{10}/);
    expect(text.length).toBeGreaterThan(50);
    expect(html).not.toMatch(/undefined|NaN|\[object Object\]/);
    const dir = process.env.EMAIL_PREVIEW_DIR;
    if (dir) {
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, `${name}.html`), html);
      writeFileSync(join(dir, `${name}.txt`), `Subject: ${template.subject}\n\n${text}`);
    }
  });

  it("order received says we confirm on WhatsApp before dispatch", async () => {
    const text = await renderText(T.orderReceived(brand, order).element, { plainText: true });
    expect(text).toContain("We'll confirm your order on WhatsApp before dispatch.");
    expect(text).toContain("₦13,845");
  });

  it("dispatched shows the rider; cancelled shows refund info only when prepaid", async () => {
    expect(await renderText(T.orderDispatched(brand, order).element, { plainText: true })).toContain("Tunde");
    expect(await renderText(T.orderCancelled(brand, order).element, { plainText: true })).toContain("Nothing was charged.");
    const prepaid = await renderText(T.orderCancelled(brand, { ...order, paymentStatus: "paid" }).element, { plainText: true });
    expect(prepaid).toContain("we'll refund you");
  });

  it("owner alerts about a customer open a chat with that customer", async () => {
    const html = await renderText(T.ownerNewOrder(brand, order).element);
    expect(html).toContain("https://wa.me/2348030000000");
    expect(html).toContain("WhatsApp the customer");
    const stock = await renderText(T.ownerLowStock(brand, { productName: "Fan", available: 1, threshold: 5, adminUrl: "x" }).element);
    expect(stock).toContain("https://wa.me/2348000000000");
  });

  it("links to /contact when no WhatsApp number is set yet", async () => {
    const html = await renderText(T.orderConfirmed({ ...brand, whatsappNumber: null }, order).element);
    expect(html).toContain("https://example.test/contact");
  });

  it("never invents a delivery time", async () => {
    const text = await renderText(T.orderReceived(brand, order).element, { plainText: true });
    expect(text).not.toContain("Estimated delivery");
    const withTime = await renderText(T.orderReceived(brand, { ...order, deliveryTimeText: "1–2 days" }).element, { plainText: true });
    expect(withTime).toContain("Estimated delivery: 1–2 days");
  });
});

describe("which emails each event sends", () => {
  const event = (type: string, payload: Record<string, unknown> = {}) => ({ id: 7, type, order_id: "o1", payload });
  const templates = async (type: string, payload?: Record<string, unknown>) =>
    (await emailsForEvent(event(type, payload))).map((job) => `${job.template}:${job.to}`);

  it("maps order and payment events to emails", async () => {
    expect(await templates("order.created", { payment_method: "cod" })).toEqual(["order_received:customer", "owner_new_order:owner"]);
    expect(await templates("order.created", { payment_method: "paystack" })).toEqual([]);
    expect(await templates("payment.succeeded")).toEqual(["payment_received:customer", "owner_new_order:owner"]);
    expect(await templates("order.confirmed")).toEqual(["order_confirmed:customer"]);
    expect(await templates("order.dispatched")).toEqual(["order_dispatched:customer"]);
    expect(await templates("order.delivered")).toEqual(["order_delivered:customer"]);
    expect(await templates("order.cancelled", { note: "Out of stock" })).toEqual(["order_cancelled:customer"]);
    expect(await templates("order.cancelled", { note: "Payment not completed in time" })).toEqual([]);
    expect(await templates("payment.expired")).toEqual(["payment_not_completed:customer"]);
    expect(await templates("payment.problem", { kind: "duplicate_payment", reference: "R" })).toEqual(["owner_payment_problem:owner"]);
    expect(await templates("stock.low", { product_id: "p", name: "Fan", available: 2, threshold: 5 })).toEqual(["owner_low_stock:owner"]);
    expect(await templates("order.awaiting_confirmation")).toEqual([]);
  });

  it("gives each email a stable dedupe key, so a replayed event sends once", async () => {
    const [first] = await emailsForEvent(event("order.confirmed"));
    const [again] = await emailsForEvent(event("order.confirmed"));
    expect(emailDedupeKey(first)).toBe("email:order_confirmed:customer:7");
    expect(emailDedupeKey(again)).toBe(emailDedupeKey(first));
  });
});

describe("Resend webhook signature (Svix scheme)", () => {
  const secret = `whsec_${Buffer.from("test-secret-bytes").toString("base64")}`;
  const body = JSON.stringify({ type: "email.bounced", data: { email_id: "abc" } });
  const now = 1_800_000_000;
  const headers = (signature: string, timestamp = String(now)) => ({ id: "msg_1", timestamp, signature });

  it("accepts a valid signature, including among several", () => {
    const signature = signResendWebhook(secret, "msg_1", String(now), body);
    expect(isValidResendWebhook(secret, headers(`v1,${signature}`), body, now)).toBe(true);
    expect(isValidResendWebhook(secret, headers(`v1,AAAA v1,${signature}`), body, now)).toBe(true);
  });

  it("rejects a changed body, wrong secret, old timestamp or missing header", () => {
    const signature = signResendWebhook(secret, "msg_1", String(now), body);
    expect(isValidResendWebhook(secret, headers(`v1,${signature}`), body.replace("bounced", "delivered"), now)).toBe(false);
    expect(isValidResendWebhook(`whsec_${Buffer.from("other").toString("base64")}`, headers(`v1,${signature}`), body, now)).toBe(false);
    expect(isValidResendWebhook(secret, headers(`v1,${signature}`), body, now + 301)).toBe(false);
    expect(isValidResendWebhook(secret, { id: null, timestamp: String(now), signature: `v1,${signature}` }, body, now)).toBe(false);
    expect(isValidResendWebhook(undefined, headers(`v1,${signature}`), body, now)).toBe(false);
  });
});
