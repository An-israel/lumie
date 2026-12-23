import { signResendWebhook } from "../../src/lib/email/webhook-signature";
import { expect, test } from "./fixtures";
import { FAN, addFanToCart, fillCheckout, ordersForPhone, placeOrderOk } from "./flows";
import { TEST_PRICES, db, resetRateLimits, setProduct } from "./helpers";

// Runs against CI's stand-in Resend (scripts/mock-resend).
const MOCK = "http://127.0.0.1:4020";
const BASE = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";
const OWNER = "owner@example.test";

type SentEmail = { id: string; to: string[]; subject: string; html: string; text: string; from: string };

async function emailsTo(address: string): Promise<SentEmail[]> {
  return (await (await fetch(`${MOCK}/__emails?to=${encodeURIComponent(address)}`)).json()) as SentEmail[];
}

/** Wait until an email whose subject matches arrives (sent from the background queue). */
async function waitForEmail(address: string, subject: RegExp): Promise<SentEmail> {
  let found: SentEmail | undefined;
  await expect
    .poll(async () => {
      found = (await emailsTo(address)).find((email) => subject.test(email.subject));
      return Boolean(found);
    }, { timeout: 30_000, intervals: [500, 1000, 2000] })
    .toBe(true);
  return found!;
}

async function runWorker() {
  const response = await fetch(`${BASE}/api/cron/jobs`, { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } });
  expect(response.status).toBe(200);
}

test.beforeEach(async () => {
  await resetRateLimits();
  await fetch(`${MOCK}/__control/outage?on=0`, { method: "POST" });
  await setProduct(FAN, { price_kobo: TEST_PRICES.fan, stock_on_hand: 200, stock_reserved: 0, is_active: true, low_stock_threshold: null });
});

test("pay on delivery: customer and owner emails go out from the queue, once", async ({ page }) => {
  const customer = "emails-cod@example.com";
  await addFanToCart(page);
  await fillCheckout(page, { phone: "08032000001", area: "Ikeja", email: customer });
  await placeOrderOk(page);
  const [order] = await ordersForPhone("+2348032000001");

  const received = await waitForEmail(customer, new RegExp(`Order ${order.number} received`));
  expect(received.text).toContain("We'll confirm your order on WhatsApp before dispatch.");
  expect(received.text).toContain("₦14,345"); // test price ₦12,345 + Ikeja ₦2,000
  expect(received.html).toContain(`/order/${order.number}/thanks?key=`);
  expect(received.from).toBe("Lumie <orders@example.test>");

  const alert = await waitForEmail(OWNER, new RegExp(`New order ${order.number}`));
  expect(alert.subject).toContain("Ikeja");
  expect(alert.subject).toContain("Pay on delivery");
  expect(alert.html).toContain("/admin/orders/");

  const { data: log } = await db().from("email_log").select("template, status, provider_id").eq("order_id", order.id);
  expect(log?.map((row) => `${row.template}:${row.status}`).sort()).toEqual(["order_received:sent", "owner_new_order:sent"]);
  expect(log?.every((row) => row.provider_id)).toBe(true);

  // Running the worker again (or replaying the event) never sends twice.
  await runWorker();
  expect((await emailsTo(customer)).filter((email) => email.subject.includes(order.number))).toHaveLength(1);
});

test("Paystack: payment received email after the verified webhook, not before", async ({ page }) => {
  const customer = "emails-paid@example.com";
  await addFanToCart(page);
  await fillCheckout(page, { phone: "08032000002", area: "Ibadan", email: customer });
  await page.getByLabel(/Pay now online with Paystack/).check();
  await page.getByRole("button", { name: "Place order and pay" }).click();
  await expect(page.getByRole("heading", { name: "Paystack test checkout (CI stand-in)" })).toBeVisible({ timeout: 15_000 });
  const [order] = await ordersForPhone("+2348032000002");
  await runWorker();
  expect(await emailsTo(customer)).toHaveLength(0); // nothing until payment is verified

  await page.getByRole("button", { name: "Pay successfully" }).click();
  const paid = await waitForEmail(customer, new RegExp(`Payment received for order ${order.number}`));
  expect(paid.text).toContain("₦18,345");
  const alert = await waitForEmail(OWNER, new RegExp(`New order ${order.number}`));
  expect(alert.subject).toContain("Paid online");
  expect((await emailsTo(customer)).map((email) => email.subject)).not.toContain(`Order ${order.number} received`);
});

test("contact form message reaches the owner", async ({ page }) => {
  await page.goto("/contact");
  await page.getByLabel("Name").fill("Bisi Test");
  await page.getByLabel("Phone number").fill("0803 200 0003");
  await page.getByLabel("Message").fill("Do you deliver to Festac Town?");
  await page.waitForTimeout(3000);
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByText("Your message has reached us")).toBeVisible();
  const email = await waitForEmail(OWNER, /Contact form: Bisi Test/);
  expect(email.text).toContain("Do you deliver to Festac Town?");
  expect(email.html).toContain("https://wa.me/2348032000003"); // chat with the sender
});

test("Resend down: the order still succeeds and the email is retried later", async ({ page }) => {
  const customer = "emails-retry@example.com";
  await fetch(`${MOCK}/__control/outage?on=1`, { method: "POST" });
  await addFanToCart(page);
  await fillCheckout(page, { phone: "08032000004", area: "Yaba", email: customer });
  await placeOrderOk(page);
  const [order] = await ordersForPhone("+2348032000004");

  await expect
    .poll(async () => (await db().from("email_log").select("status").eq("order_id", order.id).eq("template", "order_received").maybeSingle()).data?.status, { timeout: 30_000 })
    .toBe("failed");
  expect(await emailsTo(customer)).toHaveLength(0);

  await fetch(`${MOCK}/__control/outage?on=0`, { method: "POST" });
  // Skip the backoff wait, then run the worker as the scheduler would.
  await db().from("jobs").update({ run_at: new Date().toISOString() }).eq("type", "email.send").eq("status", "queued");
  await runWorker();
  await waitForEmail(customer, new RegExp(`Order ${order.number} received`));
});

test("low stock alert goes to the owner once", async () => {
  await setProduct(FAN, { stock_on_hand: 10, low_stock_threshold: 5, low_stock_alerted_at: null });
  await setProduct(FAN, { stock_on_hand: 4 });
  await setProduct(FAN, { stock_on_hand: 3 });
  await runWorker();
  await waitForEmail(OWNER, /Low stock: .* \(4 left\)/);
  expect((await emailsTo(OWNER)).filter((email) => email.subject.startsWith("Low stock") && email.subject.includes("(3 left)"))).toHaveLength(0);
});

test("Resend delivery webhooks: signed bounce updates the log and suppresses the address", async ({ request }) => {
  const { data: sent } = await db().from("email_log").select("provider_id, to_address").eq("to_address", "emails-cod@example.com").eq("status", "sent").limit(1).single();
  const body = JSON.stringify({ type: "email.bounced", data: { email_id: sent!.provider_id, to: [sent!.to_address], bounce: { type: "Permanent" } } });
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature = signResendWebhook(process.env.RESEND_WEBHOOK_SECRET!, "msg_e2e_1", timestamp, body);
  const url = `${BASE}/api/webhooks/resend`;

  const forged = await request.post(url, { data: body, headers: { "content-type": "application/json", "svix-id": "msg_e2e_1", "svix-timestamp": timestamp, "svix-signature": "v1,AAAA" } });
  expect(forged.status()).toBe(401);

  const ok = await request.post(url, { data: body, headers: { "content-type": "application/json", "svix-id": "msg_e2e_1", "svix-timestamp": timestamp, "svix-signature": `v1,${signature}` } });
  expect(ok.status()).toBe(200);
  const { data: row } = await db().from("email_log").select("status").eq("provider_id", sent!.provider_id).single();
  expect(row?.status).toBe("bounced");
  const { data: suppressed } = await db().from("email_suppressions").select("reason").eq("email", sent!.to_address).single();
  expect(suppressed?.reason).toBe("bounced");
});
