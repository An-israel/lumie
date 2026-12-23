import { describe, expect, it } from "vitest";
import { fillFeeTokens, hasPlaceholders, renderMarkdown } from "@/lib/content";
import type { DeliveryOption } from "@/lib/data/types";

const options: DeliveryOption[] = [
  { area_id: "1", area_name: "Ikeja", aliases: [], zone_id: "z", zone_name: "Ikeja", state: "Lagos",
    fee_kobo: 200000, delivery_time_text: null, cod_allowed: true },
];

describe("content", () => {
  it("fills fee tokens from live delivery options", () => {
    expect(fillFeeTokens("Ikeja: {{fee:Ikeja}}", options)).toBe("Ikeja: ₦2,000");
  });

  it("never guesses a fee for an unknown area", () => {
    expect(fillFeeTokens("{{fee:Festac}}", options)).toBe("[NEED FACT: delivery fee for Festac]");
  });

  it("never shows placeholders to buyers, and leaves Markdown links alone", () => {
    const html = renderMarkdown("Runs [NEED FACT: hours] on the [model name].\n\nSee [FAQ](https://lumie.example/faq).");
    expect(html).not.toContain("NEED FACT");
    expect(html).not.toContain("model name");
    expect(html).toContain('<a href="https://lumie.example/faq" rel="nofollow noopener">FAQ</a>');
  });

  it("hides a line whose delivery fee is unknown", () => {
    expect(renderMarkdown("Fee to Nowhere: {{fee:Nowhere}}\n\nWe deliver daily.")).toBe("<p>We deliver daily.</p>\n");
  });

  it("strips scripts, event handlers and unsafe links", () => {
    const html = renderMarkdown('<script>alert(1)</script><img src=x onerror="alert(1)"> [x](javascript:alert(1))');
    expect(html).not.toMatch(/<script|onerror|<img/i);
    expect(html).not.toMatch(/href="javascript:/i); // unsafe link text may remain, but never as a link
  });

  it("detects remaining placeholders", () => {
    expect(hasPlaceholders("Price [NEED FACT: price]")).toBe(true);
    expect(hasPlaceholders("All facts supplied.")).toBe(false);
  });
});
