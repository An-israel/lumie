import { describe, expect, it } from "vitest";
import { formatNigerianPhone, normaliseNigerianPhone, toWhatsAppDigits } from "@/lib/phone";

describe("normaliseNigerianPhone", () => {
  it.each([
    ["08031234567", "+2348031234567"],
    ["0803 123 4567", "+2348031234567"],
    ["0803-123-4567", "+2348031234567"],
    ["(0803) 123 4567", "+2348031234567"],
    ["8031234567", "+2348031234567"],
    ["2348031234567", "+2348031234567"],
    ["+234 803 123 4567", "+2348031234567"],
    ["+2340803 123 4567", "+2348031234567"],
    ["07061234567", "+2347061234567"],
    ["09121234567", "+2349121234567"],
  ])("normalises %s", (input, expected) => {
    expect(normaliseNigerianPhone(input)).toBe(expected);
  });

  it.each([["0603123456"], ["12345"], ["+44 7700 900123"], ["080312345678"], ["phone"], [""]])(
    "rejects %s",
    (input) => {
      expect(normaliseNigerianPhone(input)).toBeNull();
    },
  );

  it("formats for wa.me and display", () => {
    expect(toWhatsAppDigits("+2348031234567")).toBe("2348031234567");
    expect(formatNigerianPhone("+2348031234567")).toBe("0803 123 4567");
  });
});
