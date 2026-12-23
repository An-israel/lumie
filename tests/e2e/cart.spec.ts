import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { TEST_PRICES, resetRateLimits, setProduct } from "./helpers";

const FAN = "rechargeable-table-fan";

async function openCartFromHeader(page: Page) {
  await page.getByRole("button", { name: /^Cart/ }).click();
  return page.getByRole("dialog", { name: "Your cart" });
}

test.beforeEach(async () => {
  await resetRateLimits();
  await setProduct(FAN, { price_kobo: TEST_PRICES.fan, stock_on_hand: 25, stock_reserved: 0, is_active: true });
  await setProduct("handheld-fan", {
    price_kobo: TEST_PRICES.handheld, bundle_price_kobo: TEST_PRICES.handheldBundle, stock_on_hand: 25, stock_reserved: 0, is_active: true,
  });
});

test("home → product → add to cart → bundle add and remove → persists after reload", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: /^Shop now/ }).click();
  await expect(page).toHaveURL(/\/shop$/);
  await page.locator(`#main a[href="/fan/${FAN}"]`).first().click();
  await expect(page).toHaveURL(new RegExp(`/fan/${FAN}`));

  await page.locator("#main #order").getByRole("button", { name: "Order now" }).click();
  const cart = page.getByRole("dialog", { name: "Your cart" });
  await expect(cart).toBeVisible();
  await expect(cart.getByText("₦12,345").first()).toBeVisible();
  await expect(cart.getByText("Add a handheld fan for")).toBeVisible();
  await expect(cart.getByText("₦5,000")).toBeVisible();
  await page.screenshot({ path: "preview-output/screenshots/mobile/cart-drawer-with-bundle-offer.png" });

  // One tap adds the bundle; the card disappears and the bundle price applies.
  await cart.getByRole("button", { name: "Add", exact: true }).click();
  await expect(cart.getByText("Add a handheld fan for")).toBeHidden();
  await expect(cart.getByText("Bundle price with your table fan.")).toBeVisible();
  await expect(cart.getByText("₦17,345")).toBeVisible(); // 12,345 + 5,000
  await page.screenshot({ path: "preview-output/screenshots/mobile/cart-drawer-bundle-added.png" });

  // Removing the handheld fan brings the bundle card back.
  await cart.getByRole("listitem").filter({ hasText: "handheld" }).getByRole("button", { name: "Remove" }).click();
  await expect(cart.getByText("Add a handheld fan for")).toBeVisible();

  // The cart survives a refresh.
  await page.reload();
  await expect(page.getByRole("button", { name: "Cart, 1 item" })).toBeVisible();
  const reopened = await openCartFromHeader(page);
  await expect(reopened.getByText("₦12,345").first()).toBeVisible();
  await expect(reopened.getByRole("link", { name: "Checkout" })).toBeVisible();
});

test("the server re-validates price and stock every time the cart is shown", async ({ page }) => {
  await page.goto(`/fan/${FAN}`);
  await page.locator("#main #order").getByRole("button", { name: "Order now" }).click();
  await expect(page.getByRole("dialog", { name: "Your cart" }).getByText("₦12,345").first()).toBeVisible();

  // Price changed by the owner: the cart page shows the new price.
  await setProduct(FAN, { price_kobo: 1_300_000 });
  await page.goto("/cart");
  await expect(page.getByText("₦13,000").first()).toBeVisible();
  await page.screenshot({ path: "preview-output/screenshots/mobile/cart-page.png", fullPage: true });

  // Sold out: the line is flagged and checkout is blocked.
  await setProduct(FAN, { stock_on_hand: 0 });
  await page.reload();
  await expect(page.getByText("Out of stock: chat with us on WhatsApp.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Checkout" })).toHaveCount(0);

  // Fewer units than asked for: the customer is told and can accept.
  await setProduct(FAN, { stock_on_hand: 1 });
  await page.evaluate(() =>
    localStorage.setItem("lumie.cart.v1", JSON.stringify({ version: 1, lines: [{ productId: JSON.parse(localStorage.getItem("lumie.cart.v1")!).lines[0].productId, quantity: 3 }] })),
  );
  await page.reload();
  await expect(page.getByText("We have 1 available.")).toBeVisible();
  await page.getByRole("button", { name: "Change to 1" }).click();
  await expect(page.getByRole("link", { name: "Checkout" })).toBeVisible();
});

test("a corrupted saved cart never breaks the page", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.setItem("lumie.cart.v1", "{not json"));
  await page.goto("/cart");
  await expect(page.getByText("Your cart is empty.")).toBeVisible();
});
