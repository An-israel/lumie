import { formatNaira } from "@/lib/money";

/**
 * The brief's confirmation message (section 9, phase 1):
 * "Hi [name], this is Lumie. Please confirm your order [number]: [items],
 * delivery to [area] (₦[fee]), total ₦[total], [payment method]. Reply YES
 * to confirm."
 */
export function confirmationMessage(order: {
  customerName: string;
  number: string;
  items: { name: string; quantity: number }[];
  areaLabel: string;
  deliveryFeeKobo: number | null;
  totalKobo: number;
  paymentMethod: "cod" | "paystack";
  paid: boolean;
  businessName?: string;
}): string {
  const first = order.customerName.trim().split(/\s+/)[0] || order.customerName;
  const items = order.items.map((item) => `${item.quantity} × ${item.name}`).join(", ");
  const fee = order.deliveryFeeKobo == null ? "fee to confirm" : formatNaira(order.deliveryFeeKobo);
  const payment = order.paymentMethod === "cod" ? "pay on delivery" : order.paid ? "paid online" : "pay online";
  return `Hi ${first}, this is ${order.businessName ?? "Lumie"}. Please confirm your order ${order.number}: ${items}, delivery to ${order.areaLabel} (${fee}), total ${formatNaira(order.totalKobo)}, ${payment}. Reply YES to confirm.`;
}
