import type { Page } from "@playwright/test";
import { expect } from "./fixtures";
import { db } from "./helpers";

export const FAN = "rechargeable-table-fan";

export const naira = (kobo: number) => `₦${Math.round(kobo / 100).toLocaleString("en-NG")}`;

export async function addFanToCart(page: Page) {
  await page.goto(`/fan/${FAN}`);
  await page.locator("#main #order").getByRole("button", { name: "Order now" }).click();
  await expect(page.getByRole("dialog", { name: "Your cart" }).getByRole("link", { name: "Checkout" })).toBeVisible();
}

export async function fillCheckout(page: Page, opts: { phone: string; area?: string; unlisted?: string; email?: string; stay?: boolean }) {
  // stay: already on /checkout (reached by a client-side link), keep the page.
  if (!opts.stay) await page.goto("/checkout");
  // Wait until the form is interactive, or typed values can be lost.
  await page.locator("form[data-ready]").waitFor();
  await page.getByLabel("Full name").fill("Ada Test");
  await page.getByLabel("Phone number").fill(opts.phone);
  if (opts.email) await page.getByLabel(/^Email/).fill(opts.email);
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
export async function placeOrderOk(page: Page, how: "click" | "dblclick" = "click") {
  const button = page.getByRole("button", { name: "Place order" });
  await (how === "dblclick" ? button.dblclick() : button.click());
  try {
    await expect(page.getByRole("heading", { name: "Thank you!" })).toBeVisible({ timeout: 15_000 });
  } catch {
    // Our own error messages live inside <main>; Next's route announcer is outside it.
    const message = await page.locator("main [role=alert]").allTextContents();
    // Name the flagged fields and what the form holds, so a failure in CI says why.
    const invalid = await page.locator("main [aria-invalid=true]").evaluateAll((els) =>
      els.map((el) => {
        const input = el as HTMLInputElement;
        const label = input.labels?.[0]?.textContent?.trim() || input.name || input.id;
        return `${label}="${input.type === "radio" ? input.checked : input.value}"`;
      }),
    );
    const area = await page.locator('main input[type=radio]:checked').evaluateAll((els) => els.map((el) => (el as HTMLInputElement).labels?.[0]?.textContent?.trim()));
    throw new Error(`Order not placed: ${message.join(" | ") || "no message shown"}; invalid: ${invalid.join(", ") || "none"}; checked: ${area.join(", ") || "none"}`);
  }
}

export async function ordersForPhone(phone: string) {
  const { data, error } = await db().from("orders").select("id, number, status, delivery_fee_kobo, total_kobo, payment_method").eq("phone", phone);
  if (error) throw new Error(error.message);
  return data;
}

