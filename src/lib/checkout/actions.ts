"use server";

import { expireNow } from "@/lib/cache";
import { withDbRetry } from "@/lib/db-retry";
import { z } from "zod";
import { repriceCart, storefrontFlags } from "@/lib/cart/server";
import type { PricedCart } from "@/lib/cart/pricing";
import { parseDbError } from "@/lib/errors";
import { kickJobs } from "@/lib/jobs/kick";
import { logger } from "@/lib/logger";
import { callerFingerprint, rateLimit } from "@/lib/rate-limit";
import { startPayment } from "@/lib/payments/service";
import { saveAttribution } from "@/lib/pixels/attribution";
import { isPaystackTestMode } from "@/lib/env";
import { supabaseAdmin } from "@/lib/supabase/admin";
import type { DeliveryOption } from "@/lib/data/types";
import { buildQuote, type Quote } from "./quote";
import { checkoutSchema, fieldErrors, UNLISTED_AREA, type CheckoutField } from "./schema";

const quoteInput = z.object({
  lines: z.array(z.object({ productId: z.uuid(), quantity: z.number().int().min(1).max(20) })).max(20),
  areaId: z.string().max(64),
});

async function deliveryOption(areaId: string): Promise<DeliveryOption | null> {
  const { data } = await supabaseAdmin()
    .from("delivery_options")
    .select("area_id, area_name, aliases, zone_id, zone_name, state, fee_kobo, delivery_time_text, cod_allowed")
    .eq("area_id", areaId)
    .maybeSingle();
  return (data as DeliveryOption | null) ?? null;
}

export type QuoteResult =
  | { ok: true; quote: Quote; cart: PricedCart; paystackEnabled: boolean; paystackTestMode: boolean; launchLabel: string | null }
  | { ok: false; error: string };

/** Live order summary for the checkout page, calculated on the server. */
export async function getCheckoutQuote(input: unknown): Promise<QuoteResult> {
  const parsed = quoteInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Your cart could not be read. Please refresh the page." };

  const limit = await rateLimit(`quote:${await callerFingerprint()}`, 120, 60);
  if (!limit.allowed) return { ok: false, error: "Too many requests. Please wait a moment and try again." };

  const { lines, areaId } = parsed.data;
  const [cart, flags, area] = await Promise.all([
    repriceCart(lines),
    storefrontFlags(),
    areaId && areaId !== UNLISTED_AREA && z.uuid().safeParse(areaId).success ? deliveryOption(areaId) : Promise.resolve(null),
  ]);
  if (!cart) return { ok: false, error: "We couldn't load your order summary. Please try again." };
  const quote = buildQuote(cart, areaId === UNLISTED_AREA ? "unlisted" : area, flags);
  return { ok: true, quote, cart, paystackEnabled: flags.paystackEnabled, paystackTestMode: isPaystackTestMode(), launchLabel: flags.launchLabel };
}

export type PlaceOrderResult =
  | { ok: true; number: string; key: string; paymentUrl?: string; paymentError?: string }
  | { ok: false; error: string; fieldErrors?: Partial<Record<CheckoutField, string>>; cartChanged?: boolean };

/**
 * Create the order. Everything is checked again here and once more inside
 * create_order in the database; the browser's numbers are never used.
 * The idempotency key makes a double tap or a retry on slow data return the
 * same order instead of creating a second one.
 */
export async function placeOrder(input: unknown): Promise<PlaceOrderResult> {
  const parsed = checkoutSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "Please check the highlighted fields.", fieldErrors: fieldErrors(parsed.error) };
  }
  const data = parsed.data;

  const limit = await rateLimit(`order:${await callerFingerprint()}`, 10, 600);
  if (!limit.allowed) {
    return { ok: false, error: "Too many attempts. Please wait a few minutes or chat with us on WhatsApp." };
  }

  const [cart, flags] = await Promise.all([repriceCart(data.lines), storefrontFlags()]);
  if (!cart) return { ok: false, error: "We couldn't place your order just now. Please try again." };
  if (!cart.canCheckout) {
    return { ok: false, cartChanged: true, error: "Your cart has changed (price or stock). Please review it before ordering." };
  }
  if (data.paymentMethod === "cod" || data.areaId === UNLISTED_AREA) {
    return { ok: false, fieldErrors: { paymentMethod: "Orders are paid online before delivery." }, error: "Please choose your area and pay online." };
  }
  if (!flags.paystackEnabled) {
    return { ok: false, fieldErrors: { paymentMethod: "Online payment isn't available right now." }, error: "Online payment isn't available right now. Please chat with us on WhatsApp." };
  }

  const unlisted = data.areaId === UNLISTED_AREA;
  const db = supabaseAdmin();
  // Safe to retry: the idempotency key makes a repeat return the same order.
  const { data: created, error } = await withDbRetry("create_order", () => db.rpc("create_order", {
    p: {
      idempotency_key: data.idempotencyKey,
      customer_name: data.customerName,
      phone: data.phone,
      whatsapp: data.whatsapp ? data.whatsapp : data.phone,
      email: data.email || null,
      area_id: unlisted ? null : data.areaId,
      area_unlisted_text: unlisted ? data.areaUnlisted : null,
      address: data.address,
      landmark: data.landmark || null,
      note: data.note || null,
      payment_method: data.paymentMethod,
      items: cart.lines.map((line) => ({ product_id: line.productId, quantity: line.quantity })),
    },
  }));

  if (error) {
    const mapped = parseDbError(error);
    logger.warn({ code: mapped.code }, "order rejected");
    const field: CheckoutField | undefined =
      mapped.code === "cod_not_allowed" || mapped.code === "unlisted_area_cod_only" ? "paymentMethod"
        : mapped.code === "email_required" ? "email"
        : mapped.code === "area_unavailable" || mapped.code === "zone_fee_unavailable" ? "areaId"
        : undefined;
    return {
      ok: false,
      error: mapped.message,
      fieldErrors: field ? { [field]: mapped.message } : undefined,
      cartChanged: mapped.code === "out_of_stock" || mapped.code === "product_unavailable",
    };
  }

  const result = created as { order_id: string; number: string; existing: boolean };
  // Before the queue runs: the server-side Purchase needs it (consent only).
  await saveAttribution(result.order_id);
  const { data: order } = await db.from("orders").select("access_token").eq("id", result.order_id).single();

  // Stock just changed: refresh the cached product pages immediately.
  expireNow("products");
  // Order emails are queued by the database; send them straight after this response.
  kickJobs();

  logger.info({ order: result.number, existing: result.existing, method: data.paymentMethod }, "order placed");
  const key = order?.access_token as string;

  if (data.paymentMethod === "paystack") {
    // Stock is reserved; now send the customer to Paystack. If Paystack is
    // down, the order is kept and the thank-you page offers a retry.
    const payment = await startPayment(result.order_id);
    if (payment.ok) return { ok: true, number: result.number, key, paymentUrl: payment.url };
    return { ok: true, number: result.number, key, paymentError: payment.message };
  }
  return { ok: true, number: result.number, key };
}
