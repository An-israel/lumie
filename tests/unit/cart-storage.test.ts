import { describe, expect, it } from "vitest";
import { parseStoredCart, serialiseCart } from "@/lib/cart/storage";

describe("cart storage", () => {
  it("round-trips a cart", () => {
    const lines = [{ productId: "fan", quantity: 2 }];
    expect(parseStoredCart(serialiseCart(lines))).toEqual(lines);
  });

  it.each([
    [null],
    [""],
    ["not json"],
    ["[]"],
    ['{"version":2,"lines":[]}'],
    ['{"version":1,"lines":"nope"}'],
    ['{"version":1,"lines":[{"productId":5,"quantity":1},null,{"quantity":1}]}'],
  ])("treats %s as an empty cart", (raw) => {
    expect(parseStoredCart(raw)).toEqual([]);
  });

  it("never stores prices, only ids and quantities", () => {
    const json = serialiseCart([{ productId: "fan", quantity: 1, price: 1 } as never]);
    expect(json).not.toContain("price");
  });
});
