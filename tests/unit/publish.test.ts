import { describe, expect, it } from "vitest";
import { hasPlaceholderText, publishMissing } from "@/lib/catalog/publish";

const ready = {
  name: "Rechargeable table fan",
  description: "Quiet fan. See [our FAQ](/faq).",
  price_kobo: 2_000_000,
  images: ["https://example.supabase.co/storage/v1/object/public/media/products/a.jpg"],
};

describe("publishMissing", () => {
  it("passes a complete product", () => {
    expect(publishMissing(ready)).toEqual([]);
  });

  it("names everything the starter placeholder product lacks", () => {
    expect(
      publishMissing({ name: "[model name]", description: "", price_kobo: null, images: [] }),
    ).toEqual(["price", "photo", "remove placeholder text from the name or description"]);
  });

  it("blocks supplier notes and bracketed notes in the description", () => {
    expect(publishMissing({ ...ready, description: "**From the supplier's listing (to be checked):**" })).toContain(
      "remove placeholder text from the name or description",
    );
    expect(publishMissing({ ...ready, description: "Battery: 4000 mAh (supplier's figure)" }).length).toBe(1);
    expect(publishMissing({ ...ready, description: "Runs for [NEED FACT: hours]" }).length).toBe(1);
  });

  it("doesn't need runtime or box contents (shown only when filled in)", () => {
    expect(publishMissing(ready)).toEqual([]);
  });
});

describe("hasPlaceholderText", () => {
  it("allows ordinary text and Markdown links", () => {
    expect(hasPlaceholderText("See [delivery](/delivery) for fees.")).toBe(false);
    expect(hasPlaceholderText("TBC")).toBe(true);
  });
});
