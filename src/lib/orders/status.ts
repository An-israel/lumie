// Order status flow. Mirrors public.order_transitions in
// supabase/migrations/20261222100200_orders.sql; a unit test keeps them equal.

export const ORDER_STATUSES = [
  "awaiting_payment",
  "pending_fee",
  "pending_confirmation",
  "confirmed",
  "dispatched",
  "delivered",
  "cancelled",
  "cancelled_no_response",
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const ORDER_TRANSITIONS: Readonly<Record<OrderStatus, readonly OrderStatus[]>> = {
  awaiting_payment: ["pending_confirmation", "cancelled"],
  pending_fee: ["pending_confirmation", "cancelled", "cancelled_no_response"],
  pending_confirmation: ["confirmed", "cancelled", "cancelled_no_response"],
  confirmed: ["dispatched", "cancelled"],
  dispatched: ["delivered", "cancelled"],
  delivered: [],
  cancelled: [],
  cancelled_no_response: [],
};

export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  return ORDER_TRANSITIONS[from].includes(to);
}

/** What the customer sees on the tracking timeline. */
export const CUSTOMER_TIMELINE = ["Received", "Confirmed", "Out for delivery", "Delivered"] as const;

export function customerStage(status: OrderStatus): (typeof CUSTOMER_TIMELINE)[number] | "Cancelled" {
  switch (status) {
    case "awaiting_payment":
    case "pending_fee":
    case "pending_confirmation":
      return "Received";
    case "confirmed":
      return "Confirmed";
    case "dispatched":
      return "Out for delivery";
    case "delivered":
      return "Delivered";
    case "cancelled":
    case "cancelled_no_response":
      return "Cancelled";
  }
}
