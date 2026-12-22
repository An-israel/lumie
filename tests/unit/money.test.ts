import { describe, expect, it } from "vitest";
import { formatNaira, koboToNaira, nairaToKobo, sumKobo } from "@/lib/money";

describe("money", () => {
  it("formats kobo as naira with thousands separators and no kobo", () => {
    expect(formatNaira(3_500_000)).toBe("₦35,000");
    expect(formatNaira(150_000)).toBe("₦1,500");
    expect(formatNaira(0)).toBe("₦0");
    expect(formatNaira(112_000_000)).toBe("₦1,120,000");
  });

  it("rounds to the nearest naira for display", () => {
    expect(formatNaira(150_049)).toBe("₦1,500");
    expect(formatNaira(150_050)).toBe("₦1,501");
  });

  it("converts between naira and kobo", () => {
    expect(nairaToKobo(35_000)).toBe(3_500_000);
    expect(nairaToKobo(1_800)).toBe(180_000);
    expect(koboToNaira(500_000)).toBe(5_000);
  });

  it("only sums integer kobo", () => {
    expect(sumKobo([3_500_000, 150_000])).toBe(3_650_000);
    expect(() => sumKobo([1.5])).toThrow(RangeError);
  });

  it("rejects non-finite amounts", () => {
    expect(() => formatNaira(Number.NaN)).toThrow(RangeError);
    expect(() => nairaToKobo(Number.POSITIVE_INFINITY)).toThrow(RangeError);
  });
});
