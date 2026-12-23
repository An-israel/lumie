import { describe, expect, it } from "vitest";
import { buildQuote } from "@/lib/checkout/quote";
import { deliveryFromLabel, launchDateLabel, preorderSavingPercent } from "@/lib/preorder";

describe("pre-order", () => {
  it("names the launch day in Lagos time", () => {
    expect(launchDateLabel("2027-01-03T00:00:00+01:00")).toBe("3 January");
    expect(launchDateLabel(null)).toBeNull();
    expect(launchDateLabel("not a date")).toBeNull();
    expect(deliveryFromLabel("2027-01-03")).toBe("3 January 2027");
  });

  it("shows a saving only when the launch price is higher, rounded down", () => {
    expect(preorderSavingPercent(649_900, 849_900)).toBe(23);
    expect(preorderSavingPercent(349_900, 449_900)).toBe(22);
    expect(preorderSavingPercent(649_900, 649_900)).toBeNull();
    expect(preorderSavingPercent(649_900, null)).toBeNull();
    expect(preorderSavingPercent(null, 849_900)).toBeNull();
  });

  it("checkout quotes the pre-order delivery date instead of the zone time", () => {
    const cart = { subtotalKobo: 649_900 } as Parameters<typeof buildQuote>[0];
    const area = {
      area_id: "a", area_name: "Yaba", aliases: [], zone_id: "z", zone_name: "Mainland central", state: "Lagos",
      fee_kobo: 200_000, delivery_time_text: "Same day or next day", cod_allowed: true,
    };
    expect(buildQuote(cart, area, { codEnabled: false, launchLabel: "3 January" })).toMatchObject({
      deliveryTimeText: "from 3 January (pre-order)", codAllowed: false, paystackAllowed: true, totalKobo: 849_900,
    });
    expect(buildQuote(cart, area, { codEnabled: true }).deliveryTimeText).toBe("Same day or next day");
  });
});
