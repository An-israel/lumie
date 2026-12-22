// Shared by the browser pixels and the server-side events, so both use the
// same names and the same event_id (the platforms drop the duplicate).

export type PixelEvent = "PageView" | "ViewContent" | "AddToCart" | "InitiateCheckout" | "AddPaymentInfo" | "Purchase";

/** TikTok's names for the same events. [CONFIRM in TikTok Events Manager] */
export const TIKTOK_EVENT: Record<Exclude<PixelEvent, "PageView">, string> = {
  ViewContent: "ViewContent",
  AddToCart: "AddToCart",
  InitiateCheckout: "InitiateCheckout",
  AddPaymentInfo: "AddPaymentInfo",
  Purchase: "CompletePayment",
};

export const CURRENCY = "NGN";

/** One id per order, used by the thank-you page and the server alike. */
export function purchaseEventId(orderNumber: string): string {
  return `purchase-${orderNumber}`;
}

export type PixelItem = { id: string; name?: string; quantity: number; priceKobo?: number | null };

/** Parameters in each platform's shape. Value is in naira. */
export function metaParams(items: PixelItem[], valueKobo?: number | null) {
  return {
    content_type: "product",
    content_ids: items.map((item) => item.id),
    contents: items.map((item) => ({ id: item.id, quantity: item.quantity, ...(item.priceKobo ? { item_price: item.priceKobo / 100 } : {}) })),
    num_items: items.reduce((sum, item) => sum + item.quantity, 0),
    ...(valueKobo != null ? { value: valueKobo / 100, currency: CURRENCY } : {}),
  };
}

export function tiktokParams(items: PixelItem[], valueKobo?: number | null) {
  return {
    content_type: "product",
    contents: items.map((item) => ({
      content_id: item.id,
      content_type: "product",
      quantity: item.quantity,
      ...(item.name ? { content_name: item.name } : {}),
      ...(item.priceKobo ? { price: item.priceKobo / 100 } : {}),
    })),
    ...(valueKobo != null ? { value: valueKobo / 100, currency: CURRENCY } : {}),
  };
}

/**
 * Whether a domain event is the moment an order counts as a Purchase.
 * Online: when Paystack's payment is confirmed. Pay on delivery: when placed
 * or when delivered, as the owner chose; nothing until they choose.
 */
export function isPurchaseMoment(eventType: string, paymentMethod: string, codRule: "created" | "delivered" | null): boolean {
  if (paymentMethod === "paystack") return eventType === "payment.succeeded";
  if (paymentMethod !== "cod" || !codRule) return false;
  return (codRule === "created" && eventType === "order.created") || (codRule === "delivered" && eventType === "order.delivered");
}
