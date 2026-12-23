import { devices, type Browser, type Page } from "@playwright/test";
import { OWNER_EMAIL, STAFF_EMAIL, enrollOwnerTotp, ensureAdmin, expectNoSidewaysScroll, signIn } from "./admin-helpers";
import { expect, test } from "./fixtures";
import { FAN, addFanToCart, fillCheckout, ordersForPhone, placeOrderOk } from "./flows";
import { TEST_PRICES, db, expireCache, resetRateLimits, setProduct } from "./helpers";

const BASE = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";
// Same phone emulation as the test project, for extra browser contexts.
const PHONE = { ...devices["Pixel 7"], defaultBrowserType: undefined };
const contextOptions = { ...PHONE, baseURL: BASE };

async function runWorker() {
  const response = await fetch(`${BASE}/api/cron/jobs`, { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } });
  expect(response.status).toBe(200);
}

async function placeCodOrder(browser: Browser, phone: string, opts: { area?: string; unlisted?: string; email?: string }) {
  const context = await browser.newContext(contextOptions);
  const customer = await context.newPage();
  await addFanToCart(customer);
  await fillCheckout(customer, { phone, ...opts });
  await placeOrderOk(customer);
  await context.close();
  const [order] = await ordersForPhone(`+234${phone.slice(1)}`);
  return order;
}

test.beforeAll(async () => {
  await ensureAdmin(OWNER_EMAIL, "owner");
  await ensureAdmin(STAFF_EMAIL, "staff");
});

test.beforeEach(async () => {
  await resetRateLimits();
  await setProduct(FAN, { price_kobo: TEST_PRICES.fan, stock_on_hand: 200, stock_reserved: 0, is_active: true, low_stock_threshold: null });
});

test("the admin is closed to visitors and wrong passwords", async ({ page }) => {
  await page.goto("/admin/orders");
  await expect(page).toHaveURL(/\/admin\/login/);
  await page.getByLabel("Email").fill(STAFF_EMAIL);
  await page.getByLabel("Password").fill("not-the-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.locator("main [role=alert]")).toHaveText("That email and password don't match.");

  // Admin pages are never indexed or cached publicly.
  const response = await page.request.get("/admin/login");
  expect(response.headers()["cache-control"]).toContain("no-store");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);

  // The CSV export needs a session.
  expect((await page.request.get("/admin/export/payments")).status()).toBe(401);
});

test("staff confirm, dispatch, deliver and record cash; the customer is emailed", async ({ page, browser }) => {
  const order = await placeCodOrder(browser, "08033000001", { area: "Ikeja", email: "admin-flow@example.com" });

  await signIn(page, STAFF_EMAIL);
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
  // Staff don't see owner sections.
  const nav = page.getByRole("navigation", { name: "Admin" });
  await expect(nav.getByRole("link", { name: "Orders" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Settings" })).toHaveCount(0);

  await page.goto(`/admin/orders?q=${order.number}`);
  await page.getByRole("link", { name: order.number }).first().click();
  await expect(page.getByRole("heading", { name: order.number })).toBeVisible();
  await expectNoSidewaysScroll(page);

  // The WhatsApp message follows the brief's wording, to the customer's number.
  await expect(page.getByTestId("wa-message")).toHaveText(
    new RegExp(`^Hi Ada, this is Lumie\\. Please confirm your order ${order.number}: 1 × .+, delivery to Ikeja \\(₦[\\d,]+\\), total ₦[\\d,]+, pay on delivery\\. Reply YES to confirm\\.$`),
  );
  await expect(page.getByRole("link", { name: "Confirm on WhatsApp" })).toHaveAttribute("href", /^https:\/\/wa\.me\/2348033000001\?text=Hi%20Ada/);

  await page.getByRole("button", { name: "Mark confirmed" }).click();
  await expect(page.getByRole("button", { name: "Mark dispatched" })).toBeVisible();

  await page.getByLabel("Name", { exact: true }).fill("Tunde Rider");
  await page.getByLabel("Phone", { exact: true }).fill("0801 111 1111");
  await page.getByRole("button", { name: "Save rider" }).click();
  await expect(page.getByText("Rider saved.")).toBeVisible();

  await page.getByRole("button", { name: "Mark dispatched" }).click();
  await page.getByRole("button", { name: "Mark delivered" }).click();
  await expect(page.getByRole("heading", { name: "Record cash collected" })).toBeVisible();
  await page.getByLabel("Transfer").check();
  await page.getByRole("button", { name: "Record collection" }).click();
  // The form goes away once done; the payment record shows the collection.
  await expect(page.getByText("Collected on delivery (transfer): ₦14,345")).toBeVisible();

  const { data: saved } = await db().from("orders").select("status, payment_status, rider_name, rider_phone").eq("id", order.id).single();
  expect(saved).toEqual({ status: "delivered", payment_status: "cod_collected", rider_name: "Tunde Rider", rider_phone: "+2348011111111" });

  // Every action is in the audit trail with the staff member as actor.
  const { data: events } = await db().from("order_events").select("type, to_status, actor_id").eq("order_id", order.id).order("created_at");
  expect(events?.map((e) => e.to_status ?? e.type)).toEqual(["pending_confirmation", "confirmed", "rider_assigned", "dispatched", "delivered", "cod_collected"]);
  expect(events?.slice(1).every((e) => e.actor_id)).toBe(true);

  // Status emails were queued from the admin actions.
  await runWorker();
  const { data: emails } = await db().from("email_log").select("template").eq("order_id", order.id).eq("to_address", "admin-flow@example.com");
  expect(emails?.map((e) => e.template).sort()).toEqual(["order_confirmed", "order_delivered", "order_dispatched", "order_received"]);

  // Owner-only pages refuse staff even when typed in.
  await page.goto("/admin/zones");
  await expect(page.getByText("Only the owner can open this page.")).toBeVisible();
});

test("staff cancel needs a reason and releases stock", async ({ page, browser }) => {
  const order = await placeCodOrder(browser, "08033000002", { area: "Yaba" });
  const { data: before } = await db().from("products").select("stock_reserved").eq("slug", FAN).single();
  expect(before?.stock_reserved).toBe(1);

  await signIn(page, STAFF_EMAIL);
  await page.goto(`/admin/orders/${order.id}`);
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByLabel("No response from customer").check();
  await page.getByLabel("Reason (required)").fill("Called twice, no answer");
  await page.getByRole("button", { name: "Cancel order" }).click();
  await expect(page.getByText("To confirm → No response — Called twice, no answer")).toBeVisible();

  const { data: saved } = await db().from("orders").select("status, cancel_reason").eq("id", order.id).single();
  expect(saved).toEqual({ status: "cancelled_no_response", cancel_reason: "Called twice, no answer" });
  const { data: after } = await db().from("products").select("stock_reserved").eq("slug", FAN).single();
  expect(after?.stock_reserved).toBe(0);
});

test("staff can count stock but not change prices", async ({ page }) => {
  await signIn(page, STAFF_EMAIL);
  await page.goto("/admin/products");
  const card = page.locator("li").filter({ has: page.getByRole("heading", { name: /test table fan/i }) }).first();
  await card.getByLabel("In stock (on hand)").fill("150");
  await card.getByRole("button", { name: "Save count" }).click();
  await expect(card.getByText("Stock saved.")).toBeVisible();
  const { data } = await db().from("products").select("stock_on_hand, price_kobo").eq("slug", FAN).single();
  expect(data).toEqual({ stock_on_hand: 150, price_kobo: TEST_PRICES.fan });
  // No link to the owner's product editor.
  await expect(page.getByRole("link", { name: /test table fan/i })).toHaveCount(0);
});

test("new orders appear live for signed-in staff", async ({ page, browser }) => {
  await signIn(page, STAFF_EMAIL);
  await page.goto("/admin/orders");
  await expect(page.getByTestId("realtime")).toHaveAttribute("data-status", "SUBSCRIBED", { timeout: 15_000 });
  const order = await placeCodOrder(browser, "08033000003", { area: "Surulere" });
  await expect(page.getByRole("status").filter({ hasText: `New order ${order.number}` })).toBeVisible({ timeout: 20_000 });
});

test.describe.serial("owner", () => {
  let owner: Page;

  test.beforeAll(async ({ browser }) => {
    owner = await browser.newPage(contextOptions);
  });
  test.afterAll(async () => {
    await owner.close();
  });

  test("owner must set up two-factor before using the admin", async () => {
    await signIn(owner, OWNER_EMAIL);
    await expect(owner).toHaveURL(/\/admin\/mfa/);
    // Owner pages stay closed until the code is verified.
    await owner.goto("/admin/settings");
    await expect(owner).toHaveURL(/\/admin\/mfa/);
    await enrollOwnerTotp(owner);
    await expect(owner.getByRole("navigation", { name: "Admin" }).getByRole("link", { name: "Settings" })).toBeVisible();
    await expect(owner.getByText("TEST MODE: Paystack test keys, no real money.")).toBeVisible();
    for (const path of ["/admin", "/admin/orders", "/admin/orders?view=board", "/admin/products", "/admin/zones", "/admin/content", "/admin/payments", "/admin/settings", "/admin/staff", "/admin/audit", "/admin/system", "/admin/launch"]) {
      await owner.goto(path);
      await expect(owner.getByRole("heading", { level: 1 })).toBeVisible();
      await expectNoSidewaysScroll(owner);
    }
  });

  test("owner changes a delivery fee with confirmation, and it is audited", async () => {
    const { data: zone } = await db().from("delivery_zones").select("id, fee_kobo").eq("name", "Far Lagos").single();
    try {
      await owner.goto("/admin/zones");
      const card = owner.locator("section").filter({ has: owner.getByRole("heading", { name: "Far Lagos (Lagos)" }) });
      await card.getByLabel("Delivery fee (₦)").fill("5,250");
      let asked = "";
      owner.once("dialog", (dialog) => {
        asked = dialog.message();
        dialog.accept();
      });
      await card.getByRole("button", { name: "Save zone" }).click();
      await expect(card.getByText("Zone saved.")).toBeVisible();
      expect(asked).toContain("Far Lagos");

      const { data: saved } = await db().from("delivery_zones").select("fee_kobo").eq("id", zone!.id).single();
      expect(saved?.fee_kobo).toBe(525_000);
      await owner.goto("/admin/audit?entity=delivery_zones");
      await expect(owner.getByText(`fee_kobo: ${zone!.fee_kobo} → 525000`)).toBeVisible();

      // Pay on delivery can't be switched on outside Lagos.
      await owner.goto("/admin/zones");
      const ogun = owner.locator("section").filter({ has: owner.getByRole("heading", { name: "Ogun State (Ogun)" }) });
      await expect(ogun.getByLabel(/Pay on delivery/)).toBeDisabled();
    } finally {
      await db().from("delivery_zones").update({ fee_kobo: zone!.fee_kobo }).eq("id", zone!.id);
      await expireCache(["zones"]);
    }
  });

  test("owner sets the fee for an unlisted area, then it can be confirmed", async ({ browser }) => {
    const order = await placeCodOrder(browser, "08033000004", { unlisted: "Ojodu Berger" });
    expect(order.status).toBe("pending_fee");
    await owner.goto(`/admin/orders/${order.id}`);
    owner.once("dialog", (dialog) => dialog.accept());
    await owner.getByLabel("Fee (₦)").fill("2500");
    await owner.getByRole("button", { name: "Save fee" }).click();
    await expect(owner.getByRole("button", { name: "Mark confirmed" })).toBeVisible();
    const { data } = await db().from("orders").select("status, delivery_fee_kobo, total_kobo, subtotal_kobo").eq("id", order.id).single();
    expect(data?.status).toBe("pending_confirmation");
    expect(data?.delivery_fee_kobo).toBe(250_000);
    expect(data?.total_kobo).toBe(data!.subtotal_kobo + 250_000);
  });

  test("owner edits a price; the shop shows it", async () => {
    const { data: product } = await db().from("products").select("id").eq("slug", FAN).single();
    await owner.goto(`/admin/products/${product!.id}`);
    owner.once("dialog", (dialog) => dialog.accept());
    await owner.getByLabel("Price (₦)").fill("13,000");
    await owner.getByRole("button", { name: "Save prices" }).click();
    await expect(owner.getByText("Prices saved.")).toBeVisible();
    const { data: saved } = await db().from("products").select("price_kobo").eq("slug", FAN).single();
    expect(saved?.price_kobo).toBe(1_300_000);
    await owner.goto(`/fan/${FAN}`);
    await expect(owner.locator("#main #order")).toContainText("₦13,000");
    await owner.goto("/admin/audit?entity=products");
    await expect(owner.getByText(`price_kobo: ${TEST_PRICES.fan} → 1300000`).first()).toBeVisible();
  });

  test("owner changes a price from the products list; the shop updates at once", async () => {
    const { data: fan } = await db().from("products").select("name").eq("slug", FAN).single();
    await owner.goto("/admin/products");
    const row = owner.locator("li").filter({ has: owner.getByRole("heading", { name: fan!.name, exact: true }) });
    await row.getByLabel("Price (₦)").fill("13500");
    await row.getByRole("button", { name: "Save price" }).click();
    await expect(row.getByText("Price saved.")).toBeVisible();
    const { data: saved } = await db().from("products").select("price_kobo").eq("slug", FAN).single();
    expect(saved?.price_kobo).toBe(1_350_000);
    await owner.goto(`/fan/${FAN}`);
    await expect(owner.locator("#main #order")).toContainText("₦13,500");
    await owner.goto("/shop");
    await expect(owner.locator("#main").getByText("₦13,500").first()).toBeVisible();
  });

  test("owner sees what still blocks launch", async () => {
    await owner.goto("/admin/launch");
    await expect(owner.getByTestId("launch-summary")).toContainText("left before launch");
    const contact = owner.getByTestId("launch-items").locator("li").filter({ hasText: "Contact details" });
    await expect(contact).toHaveAttribute("data-ok", "false");
    await expect(contact).toContainText("WhatsApp number");
    // CI runs on http://127.0.0.1 with Paystack test keys: neither is launch-ready.
    await expect(owner.getByTestId("launch-items").locator("li").filter({ hasText: "Site address" })).toHaveAttribute("data-ok", "false");
    await expect(owner.getByTestId("launch-items").locator("li").filter({ hasText: "Paystack" })).toContainText("Test keys");
  });

  test("owner downloads payments as CSV and sees settings and system", async () => {
    const csv = await owner.request.get("/admin/export/payments");
    expect(csv.status()).toBe(200);
    expect(csv.headers()["content-type"]).toContain("text/csv");
    expect((await csv.text()).split("\r\n")[0]).toBe("source,reference,order,customer,status,channel,amount_naira,paid_at,created_at");

    await owner.goto("/admin/settings");
    await expect(owner.getByLabel("Owner alert email")).toHaveValue("owner@example.test");
    await owner.goto("/admin/system");
    await expect(owner.getByText("Test keys", { exact: true })).toBeVisible();
    await expect(owner.getByRole("heading", { name: "Email log (latest 50)" })).toBeVisible();
    await owner.goto("/admin/staff");
    await expect(owner.getByText(STAFF_EMAIL).first()).toBeVisible();
  });
});
