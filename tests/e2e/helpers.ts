import { createClient } from "@supabase/supabase-js";

// Test-only database access (service role from the CI environment).
export function db() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("E2E tests need NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY");
  return createClient(url, key, { auth: { persistSession: false } });
}

/** Ask the running app to drop cached pages for these tags (as background jobs do). */
export async function expireCache(tags: string[]) {
  const base = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";
  const response = await fetch(`${base}/api/v1/revalidate`, {
    method: "POST",
    headers: { authorization: `Bearer ${process.env.CRON_SECRET}`, "content-type": "application/json" },
    body: JSON.stringify({ tags }),
  });
  if (!response.ok) throw new Error(`revalidate failed: ${response.status}`);
}

export async function setProduct(slug: string, values: Record<string, unknown>) {
  const { error } = await db().from("products").update(values).eq("slug", slug);
  if (error) throw new Error(error.message);
  await expireCache(["products"]);
}

// Clearly artificial test prices; never seeded, only set inside CI.
export const TEST_PRICES = {
  fan: 1_234_500, // ₦12,345
  handheld: 600_000, // ₦6,000
  handheldBundle: 500_000, // ₦5,000
};

/** Every request in CI comes from 127.0.0.1, so tests start with fresh rate-limit counters. */
export async function resetRateLimits() {
  const { error } = await db().from("rate_limits").delete().neq("bucket", "");
  if (error) throw new Error(error.message);
}
