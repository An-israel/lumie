import "server-only";
import { logger } from "@/lib/logger";
import { paystackConfigured } from "@/lib/paystack/client";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { priceCart, type CartLine, type PricedCart, type PricingProduct } from "./pricing";

/** Re-price a cart from live database values (not the page cache). */
export async function repriceCart(lines: CartLine[]): Promise<PricedCart | null> {
  const db = supabaseAdmin();
  const ids = lines.map((line) => line.productId);
  const [products, flag] = await Promise.all([
    // The cart's own products, plus the add-on so the bundle card can be offered.
    db
      .from("products")
      .select("id, slug, name, type, price_kobo, bundle_price_kobo, is_active, is_published, images, stock_on_hand, stock_reserved")
      .or(`id.in.(${ids.length ? ids.join(",") : "00000000-0000-0000-0000-000000000000"}),type.eq.addon`),
    db.from("feature_flags").select("enabled").eq("key", "bundle_enabled").maybeSingle(),
  ]);
  if (products.error) {
    logger.error({ err: products.error.message }, "cart pricing failed");
    return null;
  }
  const pricing: PricingProduct[] = (products.data ?? []).map((row) => ({
    id: row.id,
    slug: row.slug,
    name: row.name,
    type: row.type,
    price_kobo: row.price_kobo,
    bundle_price_kobo: row.bundle_price_kobo,
    // Hidden (unpublished) products count as unavailable, like the database does.
    is_active: row.is_active && row.is_published,
    available: Math.max(0, row.stock_on_hand - row.stock_reserved),
    image: row.images?.[0] ?? null,
  }));
  return priceCart(lines, pricing, { bundleEnabled: Boolean(flag.data?.enabled) });
}

/** Feature flags the storefront needs (read live). Online payment also needs Paystack keys. */
export async function storefrontFlags(): Promise<{ codEnabled: boolean; paystackEnabled: boolean }> {
  const { data } = await supabaseAdmin()
    .from("feature_flags")
    .select("key, enabled")
    .in("key", ["cod_enabled", "paystack_enabled"]);
  const map = new Map((data ?? []).map((row) => [row.key, row.enabled]));
  return { codEnabled: Boolean(map.get("cod_enabled")), paystackEnabled: Boolean(map.get("paystack_enabled")) && paystackConfigured() };
}
