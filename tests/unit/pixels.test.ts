import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { hashEmail, hashPhoneForMeta, hashPhoneForTikTok } = await import("@/lib/pixels/hash");
const { isPurchaseMoment, metaParams, purchaseEventId, tiktokParams } = await import("@/lib/pixels/shared");
const { campaignFrom, deviceFor, productSlugForPath, stepForPath, trafficSource } = await import("@/lib/pixels/funnel");

const sha = (v: string) => createHash("sha256").update(v).digest("hex");

describe("customer data hashing", () => {
  it("normalises email before hashing", () => {
    expect(hashEmail("  Ada@Example.COM ")).toBe(sha("ada@example.com"));
    expect(hashEmail("")).toBeNull();
    expect(hashEmail(null)).toBeNull();
  });
  it("hashes phone in each platform's format", () => {
    expect(hashPhoneForMeta("+2348031234567")).toBe(sha("2348031234567"));
    expect(hashPhoneForTikTok("+2348031234567")).toBe(sha("+2348031234567"));
    expect(hashPhoneForMeta("+2348031234567")).not.toContain("803");
  });
});

describe("purchase moment", () => {
  it("online orders count when payment is confirmed, never when placed", () => {
    expect(isPurchaseMoment("payment.succeeded", "paystack", null)).toBe(true);
    expect(isPurchaseMoment("order.created", "paystack", "created")).toBe(false);
  });
  it("pay on delivery follows the owner's choice, and nothing before it is made", () => {
    expect(isPurchaseMoment("order.created", "cod", null)).toBe(false);
    expect(isPurchaseMoment("order.delivered", "cod", null)).toBe(false);
    expect(isPurchaseMoment("order.created", "cod", "created")).toBe(true);
    expect(isPurchaseMoment("order.delivered", "cod", "created")).toBe(false);
    expect(isPurchaseMoment("order.delivered", "cod", "delivered")).toBe(true);
    expect(isPurchaseMoment("order.created", "cod", "delivered")).toBe(false);
  });
});

describe("event parameters", () => {
  const items = [{ id: "p1", name: "Fan", quantity: 2, priceKobo: 1234500 }];
  it("sends naira, not kobo", () => {
    expect(metaParams(items, 2469000)).toMatchObject({ value: 24690, currency: "NGN", num_items: 2, content_ids: ["p1"] });
    expect(tiktokParams(items, 2469000)).toMatchObject({ value: 24690, currency: "NGN" });
    expect(tiktokParams(items).contents[0]).toMatchObject({ content_id: "p1", price: 12345, quantity: 2 });
  });
  it("uses one stable id per order for browser and server", () => {
    expect(purchaseEventId("LUM-1001")).toBe("purchase-LUM-1001");
  });
});

describe("funnel steps", () => {
  it("maps pages to steps", () => {
    expect(stepForPath("/")).toBe("home");
    expect(stepForPath("/fan/rechargeable-table-fan")).toBe("product");
    expect(stepForPath("/cart")).toBe("cart");
    expect(stepForPath("/checkout")).toBe("checkout");
    expect(stepForPath("/order/LUM-1/thanks")).toBe("order");
    expect(stepForPath("/faq")).toBe("page");
    expect(stepForPath("/order/LUM-1")).toBe("page");
    expect(stepForPath("/admin/orders")).toBeNull();
  });
  it("finds the product viewed", () => {
    expect(productSlugForPath("/fan/lontor-ctl-mf042-6")).toBe("lontor-ctl-mf042-6");
    expect(productSlugForPath("/faq")).toBeNull();
  });
});

describe("traffic source", () => {
  const own = "www.lumiecreate.app";
  it("trusts utm_source first", () => {
    expect(trafficSource("?utm_source=TikTok&utm_campaign=ep1", "", own)).toBe("tiktok");
    expect(trafficSource("?utm_source=ig", "https://www.google.com/", own)).toBe("instagram");
    expect(trafficSource("?utm_source=whatsapp", "", own)).toBe("whatsapp");
    expect(trafficSource("?utm_source=flyer", "", own)).toBe("other");
  });
  it("uses the referring site, then ad click ids", () => {
    expect(trafficSource("", "https://l.instagram.com/", own)).toBe("instagram");
    expect(trafficSource("", "https://m.facebook.com/", own)).toBe("facebook");
    expect(trafficSource("", "https://www.google.com.ng/", own)).toBe("google");
    expect(trafficSource("?ttclid=abc", "", own)).toBe("tiktok");
    expect(trafficSource("?fbclid=abc", "", own)).toBe("facebook");
    expect(trafficSource("", "https://someblog.ng/post", own)).toBe("other");
  });
  it("treats our own pages and no referrer as direct", () => {
    expect(trafficSource("", "", own)).toBe("direct");
    expect(trafficSource("", "https://www.lumiecreate.app/faq", own)).toBe("direct");
  });
  it("keeps campaign names safe and short", () => {
    expect(campaignFrom("?utm_campaign=light-off ep1<script>")).toBe("light-off ep1script");
    expect(campaignFrom("")).toBeNull();
  });
  it("buckets devices by width", () => {
    expect(deviceFor(390)).toBe("mobile");
    expect(deviceFor(820)).toBe("tablet");
    expect(deviceFor(1440)).toBe("desktop");
  });
});
