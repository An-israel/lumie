import { describe, expect, it } from "vitest";
import { hasPlaceholderText, publishMissing } from "@/lib/catalog/publish";

const ready = {
  name: "Rechargeable table fan",
  description: "Quiet fan. See [our FAQ](/faq).",
  price_kobo: 2_000_000,
  images: ["https://example.supabase.co/storage/v1/object/public/media/products/a.jpg"],
  specs: { runtimes: [{ speed: "Speed 1", hours: 8 }, { speed: "Speed 2", hours: 5 }], in_the_box: ["Fan", "USB cable"] },
};

describe("publishMissing", () => {
  it("passes a complete product", () => {
    expect(publishMissing(ready)).toEqual([]);
  });

  it("names everything the starter placeholder product lacks", () => {
    expect(
      publishMissing({ name: "[model name]", description: "", price_kobo: null, images: [], specs: { runtimes: [{ speed: "Speed 1", hours: null }] } }),
    ).toEqual(["price", "photo", "runtime per speed", "what's in the box", "remove placeholder text from the name or description"]);
  });

  it("blocks supplier notes and bracketed notes in the description", () => {
    expect(publishMissing({ ...ready, description: "**From the supplier's listing (to be checked):**" })).toContain(
      "remove placeholder text from the name or description",
    );
    expect(publishMissing({ ...ready, description: "Battery: 4000 mAh (supplier's figure)" }).length).toBe(1);
    expect(publishMissing({ ...ready, description: "Runs for [NEED FACT: hours]" }).length).toBe(1);
  });

  it("needs every speed to have hours, and a non-empty box list", () => {
    expect(publishMissing({ ...ready, specs: { ...ready.specs, runtimes: [{ speed: "Speed 1", hours: 8 }, { speed: "Speed 2", hours: null }] } })).toEqual(["runtime per speed"]);
    expect(publishMissing({ ...ready, specs: { ...ready.specs, in_the_box: ["  "] } })).toEqual(["what's in the box"]);
  });
});

describe("hasPlaceholderText", () => {
  it("allows ordinary text and Markdown links", () => {
    expect(hasPlaceholderText("See [delivery](/delivery) for fees.")).toBe(false);
    expect(hasPlaceholderText("TBC")).toBe(true);
  });
});
