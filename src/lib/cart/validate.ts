"use server";

import { z } from "zod";
import { logger } from "@/lib/logger";
import { callerFingerprint, rateLimit } from "@/lib/rate-limit";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { priceCart, type PricedCart, type PricingProduct } from "./pricing";

const input = z
  .array(z.object({ productId: z.uuid(), quantity: z.number().int().min(1).max(100) }))
  .max(20);

export type ValidateCartResult = { ok: true; cart: PricedCart } | { ok: false; error: string };

/**
 * Re-validate the cart on the server: current price, stock and whether each
 * product is still active. Reads straight from the database (not the page
 * cache) so a price or stock change shows up immediately.
 */
export async function validateCart(lines: unknown): Promise<ValidateCartResult> {
  const parsed = input.safeParse(lines);
  if (!parsed.success) return { ok: true, cart: priceCart([], [], { bundleEnabled: false }) };

  const limit = await rateLimit(`cart:${await callerFingerprint()}`, 120, 60);
  if (!limit.allowed) return { ok: false, error: "Too many requests. Please wait a moment and try again." };

  const db = supabaseAdmin();
  const ids = parsed.data.map((line) => line.productId);
  const [products, flag] = await Promise.all([
    // The cart's own products, plus the add-on so the bundle card can be offered.
    db
      .from("products")
      .select("id, slug, name, type, price_kobo, bundle_price_kobo, is_active, images, stock_on_hand, stock_reserved")
      .or(`id.in.(${ids.length ? ids.join(",") : "00000000-0000-0000-0000-000000000000"}),type.eq.addon`),
    db.from("feature_flags").select("enabled").eq("key", "bundle_enabled").maybeSingle(),
  ]);
  if (products.error) {
    logger.error({ err: products.error.message }, "cart validation failed");
    return { ok: false, error: "We couldn't check your cart just now. Please try again." };
  }

  const pricing: PricingProduct[] = (products.data ?? []).map((row) => ({
    id: row.id,
    slug: row.slug,
    name: row.name,
    type: row.type,
    price_kobo: row.price_kobo,
    bundle_price_kobo: row.bundle_price_kobo,
    is_active: row.is_active,
    available: Math.max(0, row.stock_on_hand - row.stock_reserved),
    image: row.images?.[0] ?? null,
  }));

  return { ok: true, cart: priceCart(parsed.data, pricing, { bundleEnabled: Boolean(flag.data?.enabled) }) };
}
