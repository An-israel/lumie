import { describe, expect, it } from "vitest";
import { hasPlaceholderText, stripPlaceholderLines } from "@/lib/placeholders";

describe("stripPlaceholderLines", () => {
  it("removes paragraphs, list items and table rows that still hold placeholders", () => {
    const input = [
      "## Fees",
      "",
      "| Area | Fee |",
      "| --- | --- |",
      "| Yaba | ₦3,000 |",
      "| Epe | [NEED FACT: fee] |",
      "",
      "- Same day in Yaba",
      "- Ogun towns: [NEED FACT: towns]",
      "",
      "Runtime is [NEED FACT: hours] per charge.",
      "",
      "> Lawyer to check: wording on failed deliveries.",
      "",
      "## Ogun",
      "",
      "We cover [NEED FACT: Ogun towns covered].",
      "",
      "## Questions",
      "",
      "Chat with us on [WhatsApp](/contact).",
    ].join("\n");
    expect(stripPlaceholderLines(input)).toBe(
      ["## Fees", "", "| Area | Fee |", "| --- | --- |", "| Yaba | ₦3,000 |", "", "- Same day in Yaba", "", "## Questions", "", "Chat with us on [WhatsApp](/contact)."].join("\n"),
    );
  });

  it("drops a table or list left empty", () => {
    expect(stripPlaceholderLines("| A | B |\n| --- | --- |\n| x | [model name] |")).toBe("");
    expect(stripPlaceholderLines("- [NEED FACT: one]\n- TBC")).toBe("");
  });

  it("keeps ordinary text, including 'to confirm' in lower case", () => {
    const text = "We call you to confirm your order before dispatch.";
    expect(stripPlaceholderLines(text)).toBe(text);
    expect(hasPlaceholderText(text)).toBe(false);
  });

  it("removes unconfirmed supplier lists from imported descriptions, with their heading", () => {
    const description = "A small USB desk fan.\n\n**From the supplier's listing (to be checked):**\n- Speeds: 3\n- Size: 4 inch (supplier's figure)";
    expect(stripPlaceholderLines(description)).toBe("A small USB desk fan.");
  });
});
