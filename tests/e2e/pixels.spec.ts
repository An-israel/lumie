import type { Page } from "@playwright/test";
import { STAFF_EMAIL, ensureAdmin, signIn } from "./admin-helpers";
import { expect, test } from "./fixtures";
import { FAN, fillCheckout, ordersForPhone, placeOrderOk } from "./flows";
import { TEST_PRICES, db, expireCache, resetRateLimits, setProduct } from "./helpers";

// Runs against CI's stand-in ad APIs (scripts/mock-ads). The real pixel
// scripts are replaced by empty files, so the calls stay in the pixels'
// own queues (window.fbq.queue, window.ttq) where the test can read them.
const MOCK = "http://127.0.0.1:4030";
const BASE = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";
const META_ID = "1234567890123";
const TIKTOK_ID = "CITESTPIXEL0001";

type AdEvent = { platform: "meta" | "tiktok"; pixel: string; body: Record<string, unknown> & { data: Record<string, unknown>[] }; raw: string };

async function setSettings(values: Record<string, unknown>) {
  for (const [key, value] of Object.entries(values)) {
    const { error } = await db().from("settings").update({ value }).eq("key", key);
    if (error) throw new Error(error.message);
  }
  await expireCache(["settings"]);
}

async function adEventsFor(order: string): Promise<AdEvent[]> {
  const all = (await (await fetch(`${MOCK}/__events`)).json()) as AdEvent[];
  return all.filter((e) => e.body.data.some((d) => d.event_id === `purchase-${order}`));
}

async function runWorker() {
  const response = await fetch(`${BASE}/api/cron/jobs`, { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } });
  expect(response.status).toBe(200);
}

/** Count the pixel calls made in this page, by event name. */
async function pixelCalls(page: Page) {
  return page.evaluate(() => {
    const meta = ((window.fbq?.queue ?? []) as ArrayLike<unknown>[]).map((args) => Array.from(args));
    const tiktok = (Array.from((window.ttq ?? []) as unknown[]) as unknown[][]).map((args) => Array.from(args));
    return { meta, tiktok };
  });
}
/** The newest order (a rerun against the same database keeps older ones). */
const latest = <T extends { number: string }>(orders: T[]) => [...orders].sort((a, b) => b.number.localeCompare(a.number))[0];
const countOf = (calls: unknown[][], method: string, event?: string) =>
  calls.filter((c) => c[0] === method && (event === undefined || c[1] === event)).length;

test.beforeAll(async () => {
  await setSettings({ meta_pixel_id: META_ID, tiktok_pixel_id: TIKTOK_ID });
});
test.afterAll(async () => {
  await setSettings({ meta_pixel_id: null, tiktok_pixel_id: null });
});

test.beforeEach(async ({ page }) => {
  await resetRateLimits();
  await setProduct(FAN, { price_kobo: TEST_PRICES.fan, stock_on_hand: 200, stock_reserved: 0, is_active: true });
  await page.route(/connect\.facebook\.net|analytics\.tiktok\.com/, (route) =>
    route.fulfill({ status: 200, contentType: "application/javascript", body: "/* test stand-in */" }),
  );
});

test("accepted: each event fires once in the browser, and the server Purchase has the same id", async ({ page }) => {
  const scriptRequests: string[] = [];
  page.on("request", (r) => /connect\.facebook\.net|analytics\.tiktok\.com/.test(r.url()) && scriptRequests.push(r.url()));

  await page.goto(`/fan/${FAN}`);
  const banner = page.getByTestId("consent-banner");
  await expect(banner).toBeVisible();
  // Nothing loads before a choice.
  await page.waitForTimeout(1500);
  expect(scriptRequests).toHaveLength(0);
  expect(await page.evaluate(() => typeof window.fbq)).toBe("undefined");

  await banner.getByRole("button", { name: "Accept" }).click();
  await expect(banner).toBeHidden();
  await expect.poll(() => scriptRequests.length, { timeout: 10_000 }).toBe(2);
  expect(scriptRequests.some((u) => u.includes(`sdkid=${TIKTOK_ID}`))).toBe(true);

  await page.locator("#main #order").getByRole("button", { name: "Order now" }).click();
  // Client-side navigation keeps the page (and the pixel queues) alive.
  await page.getByRole("dialog", { name: "Your cart" }).getByRole("link", { name: "Checkout" }).click();
  await expect(page).toHaveURL(/\/checkout$/);
  await fillCheckout(page, { phone: "08030000901", area: "Ikeja", email: "pixel@example.test", stay: true });
  await expect(page.getByLabel(/Pay now online with Paystack/)).toBeChecked();
  // Before leaving for Paystack: each shopping event once, in this page.
  await expect.poll(async () => countOf((await pixelCalls(page)).meta, "track", "InitiateCheckout"), { timeout: 10_000 }).toBe(1);
  const before = await pixelCalls(page);
  expect(countOf(before.meta, "init")).toBe(1);
  for (const event of ["ViewContent", "AddToCart", "InitiateCheckout"]) {
    expect(countOf(before.meta, "track", event), `Meta ${event}`).toBe(1);
    expect(countOf(before.tiktok, "track", event), `TikTok ${event}`).toBe(1);
  }
  // One page view per page shown so far: product, checkout.
  expect(countOf(before.meta, "track", "PageView")).toBe(2);
  expect(countOf(before.tiktok, "page")).toBe(2);
  await placeOrderOk(page);
  const order = latest(await ordersForPhone("+2348030000901"));

  // Back from Paystack, paid: the thank-you page counts the purchase once.
  await expect.poll(async () => countOf((await pixelCalls(page)).meta, "track", "Purchase"), { timeout: 10_000 }).toBe(1);
  const { meta, tiktok } = await pixelCalls(page);
  expect(countOf(tiktok, "track", "CompletePayment")).toBe(1);
  expect(countOf(meta, "track", "PageView")).toBe(1);

  const purchase = meta.find((c) => c[0] === "track" && c[1] === "Purchase")!;
  expect(purchase[2]).toMatchObject({ value: order.total_kobo / 100, currency: "NGN" });
  expect(purchase[3]).toEqual({ eventID: `purchase-${order.number}` });
  const tiktokPurchase = tiktok.find((c) => c[0] === "track" && c[1] === "CompletePayment")!;
  expect(tiktokPurchase[3]).toEqual({ event_id: `purchase-${order.number}` });

  // Reloading the thank-you page does not count the purchase again.
  await page.reload();
  await expect(page.getByRole("heading", { name: "Thank you!" })).toBeVisible();
  await page.waitForTimeout(3000);
  expect(countOf((await pixelCalls(page)).meta, "track", "Purchase")).toBe(0);

  // Server side: one Purchase per platform, same event id, hashed details only.
  await runWorker();
  await expect.poll(async () => (await adEventsFor(order.number)).length, { timeout: 30_000 }).toBe(2);
  const sent = await adEventsFor(order.number);
  const metaSent = sent.find((e) => e.platform === "meta")!;
  const tiktokSent = sent.find((e) => e.platform === "tiktok")!;
  expect(metaSent.pixel).toBe(META_ID);
  expect(metaSent.body.data[0]).toMatchObject({ event_name: "Purchase", action_source: "website", custom_data: { value: order.total_kobo / 100, currency: "NGN" } });
  expect(tiktokSent.pixel).toBe(TIKTOK_ID);
  expect(tiktokSent.body.data[0]).toMatchObject({ event: "CompletePayment" });
  for (const e of sent) {
    expect(e.raw).not.toContain("8030000901");
    expect(e.raw).not.toContain("pixel@example.test");
    expect(e.body).not.toHaveProperty("test_event_code");
  }
  const userData = metaSent.body.data[0].user_data as Record<string, string[]>;
  expect(userData.ph[0]).toMatch(/^[a-f0-9]{64}$/);
  expect(userData.em[0]).toMatch(/^[a-f0-9]{64}$/);

  // Running the queue again never sends a second copy.
  await runWorker();
  await page.waitForTimeout(1000);
  expect(await adEventsFor(order.number)).toHaveLength(2);

  // Funnel: the visit was counted (no personal data stored).
  const { data: steps } = await db().from("metrics_events").select("step, session_hash").gte("created_at", new Date(Date.now() - 10 * 60_000).toISOString());
  for (const step of ["product", "cart", "checkout", "order"]) expect(steps?.some((s) => s.step === step), `funnel ${step}`).toBe(true);
  expect(JSON.stringify(steps)).not.toContain("8030000901");
});

test("declined: no pixel loads, nothing is sent from the server, and the choice can be changed", async ({ page }) => {
  const scriptRequests: string[] = [];
  page.on("request", (r) => /connect\.facebook\.net|analytics\.tiktok\.com/.test(r.url()) && scriptRequests.push(r.url()));

  await page.goto(`/fan/${FAN}`);
  await page.getByTestId("consent-banner").getByRole("button", { name: "No thanks" }).click();
  await expect(page.getByTestId("consent-banner")).toBeHidden();
  await page.locator("#main #order").getByRole("button", { name: "Order now" }).click();
  await fillCheckout(page, { phone: "08030000902", area: "Ikeja" });
  await placeOrderOk(page);
  const order = latest(await ordersForPhone("+2348030000902"));
  await runWorker();
  await page.waitForTimeout(2000);
  expect(scriptRequests).toHaveLength(0);
  expect(await adEventsFor(order.number)).toHaveLength(0);
  const { data: attribution } = await db().from("order_attribution").select("order_id").eq("order_id", order.id);
  expect(attribution).toHaveLength(0);

  // The banner stays away on later pages; the footer lets them change it.
  await page.goto("/faq");
  await expect(page.getByTestId("consent-banner")).toBeHidden();
  await expect(page.getByRole("button", { name: "Allow ad cookies" })).toBeVisible();
});

test("staff see the shop funnel on the overview", async ({ page }) => {
  await ensureAdmin(STAFF_EMAIL, "staff");
  await signIn(page, STAFF_EMAIL);
  await page.goto("/admin");
  const funnel = page.getByTestId("funnel");
  await expect(funnel).toBeVisible();
  await expect(funnel.locator("[data-step=order]")).not.toHaveText("0");
});
