import { describe, expect, it } from "vitest";
import { normaliseLines, priceCart, type PricingProduct } from "@/lib/cart/pricing";

const fan: PricingProduct = {
  id: "fan", slug: "rechargeable-table-fan", name: "Table fan", type: "main",
  price_kobo: 3_500_000, bundle_price_kobo: null, is_active: true, available: 10, image: null,
};
const handheld: PricingProduct = {
  id: "handheld", slug: "handheld-fan", name: "Handheld fan", type: "addon",
  price_kobo: 800_000, bundle_price_kobo: 700_000, is_active: true, available: 10, image: null,
};
const on = { bundleEnabled: true };

describe("priceCart", () => {
  it("prices the table fan on its own and offers the bundle", () => {
    const cart = priceCart([{ productId: "fan", quantity: 1 }], [fan, handheld], on);
    expect(cart.subtotalKobo).toBe(3_500_000);
    expect(cart.bundleOffer).toEqual({ productId: "handheld", name: "Handheld fan", priceKobo: 700_000, isBundlePrice: true });
    expect(cart.canCheckout).toBe(true);
  });

  it("applies the bundle price only with a table fan, and hides the offer once added", () => {
    const withFan = priceCart([{ productId: "fan", quantity: 1 }, { productId: "handheld", quantity: 1 }], [fan, handheld], on);
    expect(withFan.subtotalKobo).toBe(3_500_000 + 700_000);
    expect(withFan.bundleOffer).toBeNull();
    const alone = priceCart([{ productId: "handheld", quantity: 1 }], [fan, handheld], on);
    expect(alone.subtotalKobo).toBe(800_000);
    expect(alone.bundleOffer).toBeNull();
  });

  it("offers the handheld fan at full price when no bundle price is set", () => {
    const cart = priceCart([{ productId: "fan", quantity: 1 }], [fan, { ...handheld, bundle_price_kobo: null }], on);
    expect(cart.bundleOffer).toMatchObject({ priceKobo: 800_000, isBundlePrice: false });
  });

  it("respects the bundle feature flag", () => {
    expect(priceCart([{ productId: "fan", quantity: 1 }], [fan, handheld], { bundleEnabled: false }).bundleOffer).toBeNull();
  });

  it("reduces quantities to the units available and blocks checkout until accepted", () => {
    const cart = priceCart([{ productId: "fan", quantity: 5 }], [{ ...fan, available: 2 }, handheld], on);
    expect(cart.lines[0]).toMatchObject({ status: "reduced", quantity: 2, requestedQuantity: 5, lineTotalKobo: 7_000_000 });
    expect(cart.canCheckout).toBe(false);
  });

  it("marks sold-out and unpriced or inactive products and never charges for them", () => {
    const soldOut = priceCart([{ productId: "fan", quantity: 1 }], [{ ...fan, available: 0 }, handheld], on);
    expect(soldOut.lines[0].status).toBe("out_of_stock");
    expect(soldOut.subtotalKobo).toBe(0);
    expect(soldOut.bundleOffer).toBeNull();
    const unpriced = priceCart([{ productId: "fan", quantity: 1 }], [{ ...fan, price_kobo: null }, handheld], on);
    expect(unpriced.lines[0].status).toBe("unavailable");
    const inactive = priceCart([{ productId: "fan", quantity: 1 }], [{ ...fan, is_active: false }, handheld], on);
    expect(inactive.lines[0].status).toBe("unavailable");
    expect(inactive.canCheckout).toBe(false);
  });

  it("drops products that no longer exist", () => {
    const cart = priceCart([{ productId: "gone", quantity: 1 }], [fan, handheld], on);
    expect(cart.lines).toHaveLength(0);
    expect(cart.canCheckout).toBe(false);
  });

  it("merges duplicate lines and clamps quantities to 1..20", () => {
    expect(normaliseLines([
      { productId: "fan", quantity: 15 }, { productId: "fan", quantity: 15 },
      { productId: "handheld", quantity: 0 }, { productId: "", quantity: 1 },
    ])).toEqual([{ productId: "fan", quantity: 20 }, { productId: "handheld", quantity: 1 }]);
  });
});
