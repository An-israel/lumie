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
  // Every order is paid online, so an email is always needed.
  await page.getByLabel(/^Email/).fill(opts.email ?? `buyer${opts.phone.slice(-6)}@example.com`);
  if (opts.unlisted) {
    await page.getByLabel("My area isn't listed").check();
  } else if (opts.area) {
    await page.getByRole("searchbox").fill(opts.area);
    await page.getByLabel(opts.area, { exact: true }).check();
  }
  await page.getByLabel("Street address").fill("12 Test Street");
  await page.getByLabel(/Nearest landmark/).fill("Near the market");
}

/** The stand-in Paystack page (scripts/mock-paystack) that checkout sends buyers to. */
export const paystackPage = (page: Page) => page.getByRole("heading", { name: "Paystack test checkout (CI stand-in)" });

/**
 * Place the order, pay on the stand-in Paystack page, and land on the
 * thank-you page. Fails with the on-screen error message if the order
 * doesn't go through. Every order is paid online (no pay on delivery).
 */
export async function placeOrderOk(page: Page, how: "click" | "dblclick" = "click") {
  await expect(page.getByLabel(/Pay now online with Paystack/)).toBeChecked();
  const button = page.getByRole("button", { name: "Place order and pay" });
  await (how === "dblclick" ? button.dblclick() : button.click());
  try {
    await expect(paystackPage(page)).toBeVisible({ timeout: 15_000 });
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
  await page.getByRole("button", { name: "Pay successfully" }).click();
  await expect(page.getByRole("heading", { name: "Thank you!" })).toBeVisible({ timeout: 15_000 });
}

export async function ordersForPhone(phone: string) {
  const { data, error } = await db().from("orders").select("id, number, status, delivery_fee_kobo, total_kobo, payment_method").eq("phone", phone);
  if (error) throw new Error(error.message);
  return data;
}

