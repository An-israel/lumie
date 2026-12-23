import { hasPlaceholderText } from "@/lib/placeholders";

export { hasPlaceholderText };

// What a product still needs before buyers may see it: a price, a photo and
// no placeholder text (owner's rule, 2026-12-23). Mirrors
// public.product_publish_missing() in supabase/migrations/20261223170000_publish_rule.sql
// (the database enforces it; this gives the admin a clear message first).

type Publishable = {
  name: string;
  description: string;
  price_kobo: number | null;
  images: string[] | null;
};

export function publishMissing(product: Publishable): string[] {
  const missing: string[] = [];
  if (product.price_kobo == null) missing.push("price");
  if (!product.images?.length) missing.push("photo");
  if (/\[/.test(product.name) || hasPlaceholderText(`${product.name} ${product.description}`)) {
    missing.push("remove placeholder text from the name or description");
  }
  return missing;
}
