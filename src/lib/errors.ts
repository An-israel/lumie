// Database functions raise 'LUMIE:<code>'. This maps them to safe, plain
// messages for customers and admins. Unknown errors get a generic message.

const MESSAGES: Record<string, string> = {
  empty_cart: "Your cart is empty.",
  area_required: "Please choose your delivery area.",
  area_ambiguous: "Please choose either an area from the list or \"My area isn't listed\".",
  area_unavailable: "We don't deliver to that area yet. Chat with us on WhatsApp.",
  zone_fee_unavailable: "Delivery to that area isn't available yet. Chat with us on WhatsApp.",
  preorder_pay_online: "Until launch day, orders are pre-orders paid online. For an area not on our list, chat with us on WhatsApp.",
  cod_not_allowed: "Orders are paid online before delivery. Please pay now with Paystack.",
  unlisted_area_cod_only: "Your area isn't on our list yet. Please chat with us on WhatsApp.",
  email_required: "Please add your email address to pay with Paystack.",
  product_unavailable: "Sorry, one of the items is no longer available.",
  out_of_stock: "Sorry, that item has just sold out. Chat with us on WhatsApp.",
  bad_quantity: "Please choose a quantity between 1 and 20.",
  order_not_found: "We couldn't find that order.",
  stale_version: "Someone else edited this. Reload to see the latest version.",
  invalid_transition: "That status change isn't allowed for this order.",
  cancel_reason_required: "Please give a reason for cancelling.",
  owner_only: "Only the owner can do this.",
  owner_only_price: "Only the owner can change prices.",
  not_publishable: "This product can't be published yet: it needs a price and a photo, with no placeholder text.",
  last_owner: "Add another owner before removing this one.",
  order_expired: "This order's payment time has run out. Please place the order again.",
  order_not_awaiting_payment: "This order is not waiting for payment.",
  not_allowed: "You don't have access to do this.",
  refund_too_large: "A refund can't be more than what was paid.",
  refund_reason_required: "Please give a reason for the refund.",
  bad_collection: "Enter the amount collected and choose cash or transfer.",
  not_a_delivered_cod_order: "Cash can only be recorded for delivered pay-on-delivery orders.",
  order_not_pending_fee: "This order isn't waiting for a delivery fee.",
  bad_fee: "Enter a valid delivery fee.",
  fee_not_set: "Set the delivery fee first.",
  not_paid: "This order hasn't been paid.",
};

export type AppErrorCode = keyof typeof MESSAGES | "unknown";

export function parseDbError(error: { message?: string } | null | undefined): { code: AppErrorCode; message: string } {
  const match = error?.message?.match(/LUMIE:([a-z_]+)/);
  const code = match?.[1];
  if (code && code in MESSAGES) return { code: code as AppErrorCode, message: MESSAGES[code] };
  return { code: "unknown", message: "Something went wrong. Please try again or chat with us on WhatsApp." };
}
