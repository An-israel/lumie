import "server-only";
import { deliveryFromLabel } from "@/lib/preorder";
import type { Brand, EmailOrder } from "@/emails/types";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { publicEnv } from "@/lib/env.public";

export type EmailSettings = Brand & {
  sender: string | null;
  ownerEmail: string | null;
  replyTo: string | null;
};

export function siteUrl(): string {
  return publicEnv.siteUrl;
}

/** Live settings (not the page cache): sender, owner address, WhatsApp. */
export async function loadEmailSettings(): Promise<EmailSettings> {
  const { data } = await supabaseAdmin()
    .from("settings")
    .select("key, value")
    .in("key", ["business_name", "whatsapp_number", "email_sender", "owner_alert_email", "business_email"]);
  const map = new Map((data ?? []).map((row) => [row.key as string, row.value as unknown]));
  const textValue = (key: string) => {
    const value = map.get(key);
    return typeof value === "string" && value.trim() ? value.trim() : null;
  };
  return {
    businessName: textValue("business_name") ?? "Lumie",
    siteUrl: siteUrl(),
    whatsappNumber: textValue("whatsapp_number"),
    sender: textValue("email_sender"),
    ownerEmail: textValue("owner_alert_email"),
    replyTo: textValue("business_email"),
  };
}

type OrderRow = {
  id: string; number: string; customer_name: string; phone: string; whatsapp: string; email: string | null;
  address: string; landmark: string | null; note: string | null; area_unlisted_text: string | null;
  subtotal_kobo: number; delivery_fee_kobo: number | null; total_kobo: number;
  payment_method: "cod" | "paystack"; payment_status: string; status: string;
  rider_name: string | null; rider_phone: string | null; cancel_reason: string | null; access_token: string;
  order_items: { product_id: string; name_snapshot: string; quantity: number; unit_price_kobo: number }[];
  delivery_areas: { name: string; delivery_zones: { name: string; delivery_time_text: string | null } | null } | null;
  delivery_from: string | null;
};

export async function loadEmailOrder(orderId: string): Promise<EmailOrder | null> {
  const { data } = await supabaseAdmin()
    .from("orders")
    .select(
      "id, number, delivery_from, customer_name, phone, whatsapp, email, address, landmark, note, area_unlisted_text, subtotal_kobo, delivery_fee_kobo, total_kobo, " +
        "payment_method, payment_status, status, rider_name, rider_phone, cancel_reason, access_token, " +
        "order_items(product_id, name_snapshot, quantity, unit_price_kobo), delivery_areas(name, delivery_zones(name, delivery_time_text))",
    )
    .eq("id", orderId)
    .maybeSingle();
  if (!data) return null;
  const row = data as unknown as OrderRow;
  const zone = row.delivery_areas?.delivery_zones ?? null;
  const site = siteUrl();
  return {
    number: row.number,
    customerName: row.customer_name,
    phone: row.phone,
    whatsapp: row.whatsapp,
    email: row.email,
    items: row.order_items.map((item) => ({ name: item.name_snapshot, quantity: item.quantity, lineTotalKobo: item.unit_price_kobo * item.quantity })),
    subtotalKobo: row.subtotal_kobo,
    deliveryFeeKobo: row.delivery_fee_kobo,
    totalKobo: row.total_kobo,
    areaLabel: row.delivery_areas ? `${row.delivery_areas.name}${zone ? ` (${zone.name})` : ""}` : (row.area_unlisted_text ?? ""),
    zoneName: zone?.name ?? null,
    deliveryTimeText: row.delivery_from ? `from ${deliveryFromLabel(row.delivery_from)} (pre-order)` : (zone?.delivery_time_text ?? null),
    address: row.address,
    landmark: row.landmark,
    note: row.note,
    paymentMethod: row.payment_method,
    paymentStatus: row.payment_status,
    status: row.status,
    riderName: row.rider_name,
    riderPhone: row.rider_phone,
    cancelReason: row.cancel_reason,
    orderUrl: `${site}/order/${row.number}/thanks?key=${row.access_token}`,
    adminUrl: `${site}/admin/orders/${row.id}`,
  };
}
