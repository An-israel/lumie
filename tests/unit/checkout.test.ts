import { describe, expect, it } from "vitest";
import { buildQuote } from "@/lib/checkout/quote";
import { checkoutSchema, UNLISTED_AREA } from "@/lib/checkout/schema";
import type { PricedCart } from "@/lib/cart/pricing";
import type { DeliveryOption } from "@/lib/data/types";

const cart = { lines: [], subtotalKobo: 3_500_000, itemCount: 1, bundleOffer: null, canCheckout: true } as PricedCart;
const ikeja: DeliveryOption = {
  area_id: "a", area_name: "Ikeja", aliases: [], zone_id: "z", zone_name: "Ikeja", state: "Lagos",
  fee_kobo: 200_000, delivery_time_text: null, cod_allowed: true,
};
const ibadan: DeliveryOption = { ...ikeja, area_name: "Ibadan", zone_name: "Ibadan", state: "Oyo", fee_kobo: 600_000, cod_allowed: true };

describe("buildQuote", () => {
  it("adds the area fee to the subtotal", () => {
    const quote = buildQuote(cart, ikeja, { codEnabled: true });
    expect(quote).toMatchObject({ deliveryFeeKobo: 200_000, totalKobo: 3_700_000, codAllowed: true, paystackAllowed: true });
  });

  it("never offers pay on delivery outside Lagos, even if the zone is misconfigured", () => {
    expect(buildQuote(cart, ibadan, { codEnabled: true }).codAllowed).toBe(false);
  });

  it("charges no fee yet for an unlisted area and offers pay on delivery only", () => {
    const quote = buildQuote(cart, "unlisted", { codEnabled: true });
    expect(quote).toMatchObject({ deliveryFeeKobo: null, totalKobo: 3_500_000, codAllowed: true, paystackAllowed: false });
  });

  it("respects the pay-on-delivery switch", () => {
    expect(buildQuote(cart, ikeja, { codEnabled: false }).codAllowed).toBe(false);
  });
});

const valid = {
  idempotencyKey: "0f0c2b1e-7d7a-4bb1-9a59-1c2d3e4f5a6b",
  customerName: "Ada Obi",
  phone: "0803 123 4567",
  areaId: "0f0c2b1e-7d7a-4bb1-9a59-1c2d3e4f5a6c",
  address: "12 Allen Avenue",
  paymentMethod: "cod" as const,
  lines: [{ productId: "0f0c2b1e-7d7a-4bb1-9a59-1c2d3e4f5a6d", quantity: 1 }],
};

describe("checkoutSchema", () => {
  it("normalises the phone number to +234", () => {
    const result = checkoutSchema.safeParse(valid);
    expect(result.success && result.data.phone).toBe("+2348031234567");
  });

  it("normalises the WhatsApp number to +234 as well", () => {
    const result = checkoutSchema.safeParse({ ...valid, whatsapp: "0805 555 1212" });
    expect(result.success && result.data.whatsapp).toBe("+2348055551212");
    const empty = checkoutSchema.safeParse(valid);
    expect(empty.success && empty.data.whatsapp).toBe("");
  });

  it("requires an email for Paystack but not for pay on delivery", () => {
    expect(checkoutSchema.safeParse(valid).success).toBe(true);
    const paystack = checkoutSchema.safeParse({ ...valid, paymentMethod: "paystack" });
    expect(paystack.success).toBe(false);
    expect(paystack.error?.issues[0].path).toEqual(["email"]);
  });

  it("needs the area typed in when it isn't listed", () => {
    const result = checkoutSchema.safeParse({ ...valid, areaId: UNLISTED_AREA });
    expect(result.error?.issues[0].path).toEqual(["areaUnlisted"]);
    expect(checkoutSchema.safeParse({ ...valid, areaId: UNLISTED_AREA, areaUnlisted: "Festac" }).success).toBe(true);
  });

  it("rejects foreign or malformed phone numbers", () => {
    expect(checkoutSchema.safeParse({ ...valid, phone: "+44 7700 900123" }).success).toBe(false);
    expect(checkoutSchema.safeParse({ ...valid, whatsapp: "12345" }).success).toBe(false);
  });
});
