import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { FAN, addFanToCart, fillCheckout } from "./flows";
import { TEST_PRICES, db, resetRateLimits, setProduct } from "./helpers";

// Runs against CI's stand-in Paystack (scripts/mock-paystack), which follows
// Paystack's documented API, hosted checkout redirect and signed webhooks.
const MOCK = "http://127.0.0.1:4010";
const BASE = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";
const IBADAN_FEE = 600_000;

test.beforeEach(async () => {
  await resetRateLimits();
  await fetch(`${MOCK}/__control/outage?on=0`, { method: "POST" });
  await setProduct(FAN, { price_kobo: TEST_PRICES.fan, stock_on_hand: 200, stock_reserved: 0, is_active: true });
});

/** Checkout with online payment; ends on the stand-in Paystack page. */
async function checkoutWithPaystack(page: Page, phone: string, area = "Ibadan") {
  await addFanToCart(page);
  await fillCheckout(page, { phone, area, email: `buyer${phone.slice(-4)}@example.com` });
  const payNow = page.getByLabel(/Pay now online with Paystack/);
  await expect(payNow).toBeVisible();
  await payNow.check();
  await expect(page.getByText("Test mode: no real money is taken.")).toBeVisible();
  await page.getByRole("button", { name: "Place order and pay" }).click();
}

async function onPaystackPage(page: Page) {
  await expect(page.getByRole("heading", { name: "Paystack test checkout (CI stand-in)" })).toBeVisible({ timeout: 15_000 });
}

/** The thank-you page's Payment box (role queries skip the hidden copy React keeps while streaming). */
const paymentBox = (page: Page) => page.getByRole("region", { name: "Payment", exact: true });

async function orderFor(phone: string) {
  const { data, error } = await db()
    .from("orders")
    .select("id, number, status, payment_status, total_kobo, payments(reference, status, channel, paystack_id, amount_kobo)")
    .eq("phone", phone)
    .single();
  if (error) throw new Error(error.message);
  return data as unknown as {
    id: string; number: string; status: string; payment_status: string; total_kobo: number;
    payments: { reference: string; status: string; channel: string | null; paystack_id: number | null; amount_kobo: number }[];
  };
}

async function flags(reference: string) {
  const { data } = await db().from("reconciliation_flags").select("kind").eq("reference", reference);
  return (data ?? []).map((row) => row.kind);
}

test("Ibadan (prepaid only): pay with Paystack → signed webhook → verified → order paid", async ({ page }) => {
  await checkoutWithPaystack(page, "08031000001");
  await onPaystackPage(page);
  await expect(page.getByText(`₦${((TEST_PRICES.fan + IBADAN_FEE) / 100).toLocaleString("en-NG")}`)).toBeVisible();
  await page.getByRole("button", { name: "Pay successfully" }).click();

  await expect(page.getByRole("heading", { name: "Thank you!" })).toBeVisible();
  await expect(paymentBox(page).getByText("Payment received. Thank you!")).toBeVisible();
  await page.screenshot({ path: "preview-output/screenshots/mobile/thank-you-paid.png", fullPage: true });

  const order = await orderFor("+2348031000001");
  expect(order).toMatchObject({ status: "pending_confirmation", payment_status: "paid", total_kobo: TEST_PRICES.fan + IBADAN_FEE });
  expect(order.payments).toHaveLength(1);
  expect(order.payments[0]).toMatchObject({ reference: `${order.number}-1`, status: "success", channel: "card" });
  expect(order.payments[0].paystack_id).toBeGreaterThan(0);
  const { count } = await db().from("domain_events").select("id", { count: "exact", head: true }).eq("order_id", order.id).eq("type", "payment.succeeded");
  expect(count).toBe(1);
});

test("webhooks: a bad signature is rejected; a replayed event is recorded once", async ({ page, request }) => {
  await checkoutWithPaystack(page, "08031000002");
  await onPaystackPage(page);
  await page.getByRole("button", { name: "Pay successfully" }).click();
  await expect(paymentBox(page).getByText("Payment received. Thank you!")).toBeVisible();

  const last = (await (await fetch(`${MOCK}/__control/last-webhook`)).json()) as { body: string; signature: string };
  const url = `${BASE}/api/webhooks/paystack`;
  const tampered = last.body.replace(/"amount":\d+/, '"amount":100');
  const bad = await request.post(url, { data: tampered, headers: { "content-type": "application/json", "x-paystack-signature": last.signature } });
  expect(bad.status()).toBe(401);
  const missing = await request.post(url, { data: last.body, headers: { "content-type": "application/json" } });
  expect(missing.status()).toBe(401);

  for (let i = 0; i < 2; i++) {
    const replay = await request.post(url, { data: last.body, headers: { "content-type": "application/json", "x-paystack-signature": last.signature } });
    expect(replay.status()).toBe(200);
    expect((await replay.json()).result).toBe("already_recorded");
  }
  const order = await orderFor("+2348031000002");
  expect(order.payments.filter((p) => p.status === "success")).toHaveLength(1);
  const { count } = await db().from("domain_events").select("id", { count: "exact", head: true }).eq("order_id", order.id).eq("type", "payment.succeeded");
  expect(count).toBe(1);
});

test("a failed payment can be retried with a new reference", async ({ page }) => {
  await checkoutWithPaystack(page, "08031000003", "Ikeja");
  await onPaystackPage(page);
  await page.getByRole("button", { name: "Fail payment" }).click();

  await expect(paymentBox(page).getByText("Your payment didn't go through. No money was taken.")).toBeVisible();
  await page.screenshot({ path: "preview-output/screenshots/mobile/payment-failed-retry.png", fullPage: true });
  await page.getByRole("button", { name: "Try payment again" }).click();
  await onPaystackPage(page);
  const order = await orderFor("+2348031000003");
  await expect(page.getByText(`${order.number}-2`)).toBeVisible();
  await page.getByRole("button", { name: "Pay successfully" }).click();
  await expect(paymentBox(page).getByText("Payment received. Thank you!")).toBeVisible();

  const paid = await orderFor("+2348031000003");
  expect(paid.payment_status).toBe("paid");
  expect(paid.payments.map((p) => `${p.reference}:${p.status}`).sort()).toEqual([`${order.number}-1:failed`, `${order.number}-2:success`]);
});

test("a lost webhook is recovered by reconciliation; the return page never marks it paid", async ({ page, request }) => {
  await checkoutWithPaystack(page, "08031000004");
  await onPaystackPage(page);
  await page.getByRole("button", { name: "Pay but lose the webhook" }).click();

  // Paystack says success, but only the verified webhook or reconciliation may record it.
  await expect(paymentBox(page).getByText("Confirming your payment with Paystack…")).toBeVisible();
  expect((await orderFor("+2348031000004")).payment_status).toBe("awaiting_payment");

  const unauthorised = await request.get(`${BASE}/api/cron/reconcile-payments`);
  expect(unauthorised.status()).toBe(401);
  const run = await request.get(`${BASE}/api/cron/reconcile-payments`, { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } });
  expect(run.status()).toBe(200);
  expect((await run.json()).recovered).toBeGreaterThanOrEqual(1);

  await expect(paymentBox(page).getByText("Payment received. Thank you!")).toBeVisible({ timeout: 10_000 }); // page re-checks by itself
  expect((await orderFor("+2348031000004")).payment_status).toBe("paid");
});

test("a payment for the wrong amount is flagged, not accepted", async ({ page }) => {
  await checkoutWithPaystack(page, "08031000005");
  await onPaystackPage(page);
  await page.getByRole("button", { name: "Pay a different amount" }).click();
  await page.waitForURL(/\/thanks/);
  const order = await orderFor("+2348031000005");
  expect(order.payment_status).toBe("awaiting_payment");
  expect(order.payments[0].status).toBe("failed");
  expect(await flags(`${order.number}-1`)).toContain("amount_mismatch");
});

test("Paystack down at checkout: the order is kept and payment can be retried", async ({ page }) => {
  await fetch(`${MOCK}/__control/outage?on=1`, { method: "POST" });
  await checkoutWithPaystack(page, "08031000006");
  await expect(page.getByRole("heading", { name: "Almost done: complete your payment" })).toBeVisible({ timeout: 15_000 });
  await expect(paymentBox(page).getByText("We haven't received your payment yet.")).toBeVisible();

  await fetch(`${MOCK}/__control/outage?on=0`, { method: "POST" });
  await page.getByRole("button", { name: "Pay now" }).click();
  await onPaystackPage(page);
  await page.getByRole("button", { name: "Pay successfully" }).click();
  await expect(paymentBox(page).getByText("Payment received. Thank you!")).toBeVisible();
});

test("an unpaid order expires, releases its stock, and a late payment is flagged", async ({ page }) => {
  await checkoutWithPaystack(page, "08031000007");
  await onPaystackPage(page);
  const checkoutUrl = page.url();
  const before = await orderFor("+2348031000007");
  const reserved = async () => (await db().from("products").select("stock_reserved").eq("slug", FAN).single()).data!.stock_reserved;
  expect(await reserved()).toBe(1);

  // The track page offers payment while the order waits.
  await page.goto("/track");
  await page.getByLabel("Order number").fill(before.number);
  await page.getByLabel("Phone number you ordered with").fill("08031000007");
  await page.getByRole("button", { name: "Track order" }).click();
  await expect(page.getByText("We haven't received your payment for this order yet.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Pay now" })).toBeVisible();

  // Time runs out (the database's cron job runs this every minute).
  await db().from("orders").update({ expires_at: new Date(Date.now() - 60_000).toISOString() }).eq("id", before.id);
  const { error } = await db().rpc("expire_unpaid_orders", { p_limit: 100 });
  expect(error).toBeNull();
  const expired = await orderFor("+2348031000007");
  expect(expired).toMatchObject({ status: "cancelled", payment_status: "expired" });
  expect(await reserved()).toBe(0);

  // The customer pays anyway on the old Paystack page.
  await page.goto(checkoutUrl);
  await page.getByRole("button", { name: "Pay successfully" }).click();
  await expect(page.getByRole("heading", { name: "Payment not completed" })).toBeVisible();
  await expect(paymentBox(page).getByText("We received your payment after this order had expired.")).toBeVisible();
  expect(await flags(`${before.number}-1`)).toContain("paid_after_expiry");
});
