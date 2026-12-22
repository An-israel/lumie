import type { Browser, Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { TEST_PRICES, db, resetRateLimits, setProduct } from "./helpers";

const FAN = "rechargeable-table-fan";

// One area per Lagos zone, with the exact fee from the brief (kobo).
const LAGOS_ZONES = [
  { area: "Lekki Phase 1", fee: 150_000 },
  { area: "Yaba", fee: 180_000 },
  { area: "Ikeja", fee: 200_000 },
  { area: "Sangotedo", fee: 300_000 },
  { area: "Ikorodu", fee: 350_000 },
  { area: "Badagry", fee: 500_000 },
];

const naira = (kobo: number) => `₦${Math.round(kobo / 100).toLocaleString("en-NG")}`;

async function addFanToCart(page: Page) {
  await page.goto(`/fan/${FAN}`);
  await page.locator("#order").getByRole("button", { name: "Order now" }).click();
  await expect(page.getByRole("dialog", { name: "Your cart" }).getByRole("link", { name: "Checkout" })).toBeVisible();
}

async function fillCheckout(page: Page, opts: { phone: string; area?: string; unlisted?: string }) {
  await page.goto("/checkout");
  await page.getByLabel("Full name").fill("Ada Test");
  await page.getByLabel("Phone number").fill(opts.phone);
  if (opts.unlisted) {
    await page.getByLabel("My area isn't listed").check();
    await page.getByLabel("Your area").fill(opts.unlisted);
  } else if (opts.area) {
    await page.getByRole("searchbox").fill(opts.area);
    await page.getByLabel(opts.area, { exact: true }).check();
  }
  await page.getByLabel("Street address").fill("12 Test Street");
  await page.getByLabel(/Nearest landmark/).fill("Near the market");
}

/** Place the order and fail with the on-screen error message if it doesn't go through. */
async function placeOrderOk(page: Page, how: "click" | "dblclick" = "click") {
  const button = page.getByRole("button", { name: "Place order" });
  await (how === "dblclick" ? button.dblclick() : button.click());
  try {
    await expect(page.getByRole("heading", { name: "Thank you!" })).toBeVisible({ timeout: 15_000 });
  } catch {
    // Our own error messages live inside <main>; Next's route announcer is outside it.
    const message = await page.locator("main [role=alert]").allTextContents();
    throw new Error(`Order not placed: ${message.join(" | ") || "no message shown"}`);
  }
}

async function ordersForPhone(phone: string) {
  const { data, error } = await db().from("orders").select("number, status, delivery_fee_kobo, total_kobo, payment_method").eq("phone", phone);
  if (error) throw new Error(error.message);
  return data;
}

test.beforeEach(async () => {
  await resetRateLimits();
  await setProduct(FAN, { price_kobo: TEST_PRICES.fan, stock_on_hand: 200, stock_reserved: 0, is_active: true });
  await setProduct("handheld-fan", { price_kobo: TEST_PRICES.handheld, bundle_price_kobo: TEST_PRICES.handheldBundle, stock_on_hand: 200, stock_reserved: 0 });
});

test("pay on delivery in every Lagos zone charges the exact fee", async ({ page }) => {
  for (const [index, zone] of LAGOS_ZONES.entries()) {
    const phone = `0803000${String(100 + index).padStart(4, "0")}`;
    await addFanToCart(page);
    await fillCheckout(page, { phone, area: zone.area });

    const summary = page.getByRole("region", { name: "3. Summary" });
    await expect(summary.getByText(naira(zone.fee), { exact: true })).toBeVisible();
    await expect(summary.getByText(naira(TEST_PRICES.fan + zone.fee), { exact: true })).toBeVisible();
    await expect(page.getByLabel(/Pay on delivery/)).toBeChecked();

    await placeOrderOk(page);
    await expect(page.getByText("We'll confirm your order on WhatsApp before dispatch.").first()).toBeVisible();
    if (index === 0) await page.screenshot({ path: "preview-output/screenshots/mobile/thank-you.png", fullPage: true });

    const [order] = await ordersForPhone(`+234${phone.slice(1)}`);
    expect(order).toMatchObject({ status: "pending_confirmation", payment_method: "cod", delivery_fee_kobo: zone.fee, total_kobo: TEST_PRICES.fan + zone.fee });
  }
});

test("Ibadan never offers pay on delivery, even if the zone is misconfigured", async ({ page }) => {
  // CI activates Ibadan with a test fee and cod_allowed = true on purpose.
  await addFanToCart(page);
  await fillCheckout(page, { phone: "08030000200", area: "Ibadan" });
  const summary = page.getByRole("region", { name: "3. Summary" });
  await expect(summary.getByText("₦6,000", { exact: true })).toBeVisible();
  await expect(page.getByLabel(/Pay on delivery/)).toHaveCount(0);
  await page.screenshot({ path: "preview-output/screenshots/mobile/checkout-ibadan-prepaid.png", fullPage: true });
});

test("an unlisted area is accepted pending fee confirmation, pay on delivery only", async ({ page }) => {
  await addFanToCart(page);
  await fillCheckout(page, { phone: "08030000300", unlisted: "Festac Town" });
  await expect(page.getByRole("region", { name: "3. Summary" }).getByText("Confirmed on WhatsApp")).toBeVisible();
  await expect(page.getByLabel(/Pay now/)).toHaveCount(0);
  await page.screenshot({ path: "preview-output/screenshots/mobile/checkout-unlisted-area.png", fullPage: true });
  await placeOrderOk(page);
  await expect(page.getByText("To confirm on WhatsApp")).toBeVisible();
  const [order] = await ordersForPhone("+2348030000300");
  expect(order).toMatchObject({ status: "pending_fee", delivery_fee_kobo: null, total_kobo: TEST_PRICES.fan });
});

test("a double tap on Place order creates one order", async ({ page }) => {
  await addFanToCart(page);
  await fillCheckout(page, { phone: "08030000400", area: "Yaba" });
  await expect(page.getByRole("region", { name: "3. Summary" }).getByText("₦1,800", { exact: true })).toBeVisible();
  await placeOrderOk(page, "dblclick");
  expect(await ordersForPhone("+2348030000400")).toHaveLength(1);
});

async function buyerReady(browser: Browser, phone: string) {
  const context = await browser.newContext({ ...test.info().project.use, baseURL: process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000" });
  const page = await context.newPage();
  await addFanToCart(page);
  await fillCheckout(page, { phone, area: "Ikeja" });
  await expect(page.getByRole("button", { name: "Place order" })).toBeEnabled();
  return { context, page };
}

test("the last unit: two buyers at once, only one succeeds", async ({ browser }) => {
  const a = await buyerReady(browser, "08030000501");
  const b = await buyerReady(browser, "08030000502");
  // Now leave exactly one unit.
  const { data } = await db().from("products").select("stock_reserved").eq("slug", FAN).single();
  await setProduct(FAN, { stock_on_hand: (data?.stock_reserved ?? 0) + 1 });

  await Promise.all([
    a.page.getByRole("button", { name: "Place order" }).click(),
    b.page.getByRole("button", { name: "Place order" }).click(),
  ]);
  const outcome = async (page: Page) =>
    page.getByRole("heading", { name: "Thank you!" }).or(page.getByRole("alert").filter({ hasText: /sold out|cart has changed/i })).first().textContent();
  const results = await Promise.all([outcome(a.page), outcome(b.page)]);
  expect(results.filter((text) => text?.includes("Thank you")).length).toBe(1);

  const orders = [...(await ordersForPhone("+2348030000501")), ...(await ordersForPhone("+2348030000502"))];
  expect(orders).toHaveLength(1);
  await a.context.close();
  await b.context.close();
});

test("track an order with the right phone, and see nothing with the wrong one", async ({ page }) => {
  await addFanToCart(page);
  await fillCheckout(page, { phone: "08030000600", area: "Ikoyi" });
  await placeOrderOk(page);
  const [order] = await ordersForPhone("+2348030000600");

  await page.goto("/track");
  await page.getByLabel("Order number").fill(order.number);
  await page.getByLabel("Phone number you ordered with").fill("0803 000 0600");
  await page.getByRole("button", { name: "Track order" }).click();
  await expect(page.getByRole("heading", { name: `Order ${order.number}` })).toBeVisible();
  await expect(page.getByText("Received")).toBeVisible();
  await page.screenshot({ path: "preview-output/screenshots/mobile/track-order.png", fullPage: true });

  await page.getByLabel("Phone number you ordered with").fill("0803 999 9999");
  await page.getByRole("button", { name: "Track order" }).click();
  await expect(page.locator("main [role=alert]")).toContainText("No order matches");
  await expect(page.getByText("Ada Test")).toHaveCount(0);
});

test("the thank-you page needs the secret key, not just the order number", async ({ page }) => {
  const { data } = await db().from("orders").select("number").limit(1).single();
  await page.goto(`/order/${data!.number}/thanks`);
  await expect(page.getByRole("heading", { name: "We couldn't show this order" })).toBeVisible();
  await page.goto(`/order/${data!.number}/thanks?key=00000000-0000-4000-8000-000000000000`);
  await expect(page.getByRole("heading", { name: "We couldn't show this order" })).toBeVisible();
});
