import type { ProductSpecs } from "@/lib/data/types";

// What a product still needs before buyers may see it. Mirrors
// public.product_publish_missing() in supabase/migrations/20261223140000_published.sql
// (the database enforces it; this gives the admin a clear message first).

export const PLACEHOLDER_PATTERNS: RegExp[] = [
  /\[[^\]]*\](?!\()/, // [model name], [NEED FACT: …]; Markdown links [text](url) are fine
  /need fact/i,
  /to confirm/i,
  /\bTBC\b/i,
  /supplier.s figure/i,
  /to be checked/i,
];

export function hasPlaceholderText(text: string): boolean {
  return PLACEHOLDER_PATTERNS.some((pattern) => pattern.test(text));
}

type Publishable = {
  name: string;
  description: string;
  price_kobo: number | null;
  images: string[] | null;
  specs: ProductSpecs | null;
};

export function publishMissing(product: Publishable): string[] {
  const specs = product.specs ?? {};
  const missing: string[] = [];
  if (product.price_kobo == null) missing.push("price");
  if (!product.images?.length) missing.push("photo");
  const runtimes = specs.runtimes ?? [];
  if (!runtimes.length || runtimes.some((r) => typeof r.hours !== "number")) missing.push("runtime per speed");
  if (!(specs.in_the_box ?? []).some((item) => item.trim())) missing.push("what's in the box");
  if (/\[/.test(product.name) || hasPlaceholderText(`${product.name} ${product.description}`)) {
    missing.push("remove placeholder text from the name or description");
  }
  return missing;
}
