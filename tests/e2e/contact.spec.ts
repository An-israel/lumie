import { expect, test } from "@playwright/test";
import { db, resetRateLimits } from "./helpers";

test.beforeEach(resetRateLimits);

test("contact form keeps the message on a validation error, then saves and queues the email", async ({ page }) => {
  await page.goto("/contact");
  await page.getByLabel("Name").fill("Tolu Test");
  await page.getByLabel("Phone number").fill("12345");
  await page.getByLabel("Message").fill("Do you deliver to Festac?");
  await page.waitForTimeout(3000); // submissions faster than 2.5 s are treated as bots
  await page.getByRole("button", { name: "Send message" }).click();

  await expect(page.getByText("Please enter a Nigerian phone number.")).toBeVisible();
  await expect(page.getByLabel("Message")).toHaveValue("Do you deliver to Festac?");

  await page.getByLabel("Phone number").fill("0803 000 0700");
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByText("Your message has reached us")).toBeVisible();

  const { data: message } = await db().from("contact_messages").select("id, phone").eq("phone", "+2348030000700").single();
  expect(message).toBeTruthy();
  const { data: job } = await db().from("jobs").select("type").eq("dedupe_key", `contact:${message!.id}`).single();
  expect(job?.type).toBe("email.contact_message");
});
