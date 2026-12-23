import "server-only";
import { deliveryFromLabel } from "@/lib/preorder";
import { z } from "zod";
import { supabaseAdmin } from "@/lib/supabase/admin";
import type { OrderStatus } from "./status";

export type CustomerOrder = {
  number: string;
  status: OrderStatus;
  paymentMethod: "cod" | "paystack";
  paymentStatus: string;
  customerName: string;
  areaName: string | null;
  zoneName: string | null;
  deliveryTimeText: string | null;
  areaUnlisted: string | null;
  subtotalKobo: number;
  deliveryFeeKobo: number | null;
  totalKobo: number;
  items: { productId: string; name: string; quantity: number; unitPriceKobo: number }[];
  createdAt: string;
  expiresAt: string | null;
  /** A Paystack payment succeeded (even if it arrived after the order expired). */
  paymentReceived: boolean;
};

/**
 * The order for its own customer: needs both the order number and the
 * secret access key from the thank-you link, so guessing a sequential order
 * number reveals nothing.
 */
export async function getOrderForCustomer(number: string, key: string | undefined): Promise<CustomerOrder | null> {
  if (!key || !z.uuid().safeParse(key).success || !/^LUM-\d{6,}$/.test(number)) return null;
  const { data } = await supabaseAdmin()
    .from("orders")
    .select(
      "number, status, delivery_from, payment_method, payment_status, customer_name, area_unlisted_text, subtotal_kobo, delivery_fee_kobo, total_kobo, created_at, expires_at, " +
        "order_items(product_id, name_snapshot, quantity, unit_price_kobo), payments(status), delivery_areas(name, delivery_zones(name, delivery_time_text))",
    )
    .eq("number", number)
    .eq("access_token", key)
    .maybeSingle();
  if (!data) return null;

  const row = data as unknown as {
    number: string; status: OrderStatus; payment_method: "cod" | "paystack"; payment_status: string;
    customer_name: string; area_unlisted_text: string | null; subtotal_kobo: number; delivery_fee_kobo: number | null;
    total_kobo: number; created_at: string; expires_at: string | null;
    order_items: { product_id: string; name_snapshot: string; quantity: number; unit_price_kobo: number }[];
    payments: { status: string }[] | null;
    delivery_areas: { name: string; delivery_zones: { name: string; delivery_time_text: string | null } | null } | null;
    delivery_from: string | null;
  };
  return {
    number: row.number,
    status: row.status,
    paymentMethod: row.payment_method,
    paymentStatus: row.payment_status,
    customerName: row.customer_name,
    areaName: row.delivery_areas?.name ?? null,
    zoneName: row.delivery_areas?.delivery_zones?.name ?? null,
    deliveryTimeText: row.delivery_from
      ? `from ${deliveryFromLabel(row.delivery_from)} (pre-order)`
      : (row.delivery_areas?.delivery_zones?.delivery_time_text ?? null),
    areaUnlisted: row.area_unlisted_text,
    subtotalKobo: row.subtotal_kobo,
    deliveryFeeKobo: row.delivery_fee_kobo,
    totalKobo: row.total_kobo,
    items: row.order_items.map((item) => ({ productId: item.product_id, name: item.name_snapshot, quantity: item.quantity, unitPriceKobo: item.unit_price_kobo })),
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    paymentReceived: (row.payments ?? []).some((payment) => payment.status === "success"),
  };
}
