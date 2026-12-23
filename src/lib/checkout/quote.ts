import type { PricedCart } from "@/lib/cart/pricing";
import type { DeliveryOption } from "@/lib/data/types";

// Order summary shown at checkout. Calculated on the server from the
// re-priced cart and the live delivery options; create_order recalculates
// it again in the database when the order is placed.
export type Quote = {
  subtotalKobo: number;
  /** null while the area is unlisted: the fee is confirmed on WhatsApp first. */
  deliveryFeeKobo: number | null;
  totalKobo: number;
  deliveryTimeText: string | null;
  areaLabel: string | null;
  codAllowed: boolean;
  paystackAllowed: boolean;
  unlisted: boolean;
};

export function buildQuote(
  cart: PricedCart,
  area: DeliveryOption | "unlisted" | null,
  flags: { codEnabled: boolean; launchLabel?: string | null },
): Quote {
  const subtotal = cart.subtotalKobo;
  if (area === "unlisted") {
    return {
      subtotalKobo: subtotal, deliveryFeeKobo: null, totalKobo: subtotal, deliveryTimeText: null,
      areaLabel: null, codAllowed: flags.codEnabled, paystackAllowed: false, unlisted: true,
    };
  }
  if (!area) {
    return {
      subtotalKobo: subtotal, deliveryFeeKobo: null, totalKobo: subtotal, deliveryTimeText: null,
      areaLabel: null, codAllowed: false, paystackAllowed: false, unlisted: false,
    };
  }
  return {
    subtotalKobo: subtotal,
    deliveryFeeKobo: area.fee_kobo,
    totalKobo: subtotal + area.fee_kobo,
    deliveryTimeText: flags.launchLabel ? `from ${flags.launchLabel} (pre-order)` : area.delivery_time_text,
    areaLabel: `${area.area_name} (${area.zone_name})`,
    // Pay on delivery only for Lagos zones; the database enforces this too.
    codAllowed: flags.codEnabled && area.cod_allowed && area.state === "Lagos",
    paystackAllowed: true,
    unlisted: false,
  };
}
