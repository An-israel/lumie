import { createHmac } from "node:crypto";
import type { Page } from "@playwright/test";
import { expect } from "./fixtures";
import { db } from "./helpers";

// Artificial accounts that exist only in the CI's local Supabase.
export const ADMIN_PASSWORD = "ci-only-Password-4821";
export const OWNER_EMAIL = "owner-e2e@example.test";
export const STAFF_EMAIL = "staff-e2e@example.test";

/** Create (or reset) a local test admin and its profile. Owners start with no two-factor. */
export async function ensureAdmin(email: string, role: "owner" | "staff"): Promise<string> {
  const admin = db().auth.admin;
  const { data: list } = await admin.listUsers({ perPage: 200 });
  let user = list?.users.find((u) => u.email === email);
  if (user) {
    await admin.updateUserById(user.id, { password: ADMIN_PASSWORD, ban_duration: "none" });
    for (const factor of user.factors ?? []) await admin.mfa.deleteFactor({ userId: user.id, id: factor.id });
  } else {
    const { data, error } = await admin.createUser({ email, password: ADMIN_PASSWORD, email_confirm: true });
    if (error || !data.user) throw new Error(`createUser: ${error?.message}`);
    user = data.user;
  }
  const { error } = await db().from("profiles").upsert({ id: user.id, full_name: role === "owner" ? "Test Owner" : "Test Staff", role, is_active: true });
  if (error) throw new Error(`profile: ${error.message}`);
  return user.id;
}

export async function signIn(page: Page, email: string) {
  await page.goto("/admin/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(ADMIN_PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  // Wait for the sign-in to finish (cookies set) before going anywhere else.
  await expect(page).not.toHaveURL(/\/admin\/login/, { timeout: 15_000 });
}

/** Admin pages must fit a phone screen: no sideways scrolling of the whole page. */
export async function expectNoSidewaysScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow, "page is wider than the screen").toBeLessThanOrEqual(0);
}

function base32(secret: string): Buffer {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const ch of secret.replace(/=+$/, "").toUpperCase()) bits += alphabet.indexOf(ch).toString(2).padStart(5, "0");
  const bytes = bits.match(/.{8}/g) ?? [];
  return Buffer.from(bytes.map((b) => parseInt(b, 2)));
}

/** RFC 6238 TOTP (SHA-1, 30 s, 6 digits), as authenticator apps compute it. */
export function totp(secret: string | Buffer, now = Date.now()): string {
  const key = typeof secret === "string" ? base32(secret) : secret;
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(now / 1000 / 30)));
  const hmac = createHmac("sha1", key).update(counter).digest();
  const offset = hmac[hmac.length - 1] & 0xf;
  const code = (hmac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000;
  return code.toString().padStart(6, "0");
}

/** Owner first sign-in: set up two-factor from the shown key and verify. */
export async function enrollOwnerTotp(page: Page) {
  await expect(page).toHaveURL(/\/admin\/mfa/);
  const secret = (await page.getByTestId("totp-secret").textContent())?.trim();
  if (!secret) throw new Error("no TOTP secret shown");
  await page.getByLabel("Authenticator code").fill(totp(secret));
  await page.getByRole("button", { name: "Verify" }).click();
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible({ timeout: 15_000 });
}
