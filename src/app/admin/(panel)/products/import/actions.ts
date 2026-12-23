"use server";

import { z } from "zod";
import { adminAction, AdminInputError, check, type ActionResult } from "@/lib/admin/action";
import { CATEGORIES } from "@/lib/catalog/categories";
import { publishMissing } from "@/lib/catalog/publish";
import { publicEnv } from "@/lib/env.public";
import { supabaseServer } from "@/lib/supabase/server";

const mediaPrefix = () => `${publicEnv.supabaseUrl}/storage/v1/object/public/media/products/`;

const item = z.object({
  slug: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/).max(80),
  name: z.string().trim().min(2).max(120),
  category: z.enum(CATEGORIES.map((c) => c.slug) as [string, ...string[]]),
  price_naira: z.number().int().min(1).max(10_000_000),
  // Price from launch day (pre-order saving); must be higher than price_naira.
  launch_price_naira: z.number().int().min(1).max(10_000_000).optional(),
  description: z.string().max(4000),
  sort_order: z.number().int().min(0).max(100_000),
  images: z.array(z.string().max(400)).max(12), // none: imported hidden until photos are added
  supplier_url: z.string().regex(/^https:\/\//).max(300).optional(),
  supplier_price_naira: z.number().int().min(1).max(10_000_000).optional(),
  // Private sourcing notes for the owner (second market price, margin…), never shown to buyers.
  supplier_note: z.string().max(500).optional(),
});
const batch = z.object({
  items: z.array(item).min(1).max(30),
  stock: z.number().int().min(0).max(100_000),
  updatePrices: z.boolean(),
  publishReady: z.boolean().default(false),
});

export type ImportResult = ActionResult & { created?: number; updated?: number; published?: number; notReady?: string[] };

/** Launch price in kobo, only when it is above the pre-order price. */
function launchKobo(i: { price_naira: number; launch_price_naira?: number }): number | null {
  return i.launch_price_naira && i.launch_price_naira > i.price_naira ? i.launch_price_naira * 100 : null;
}

/**
 * Create or update catalogue products from the import file, in batches. Runs
 * with the owner's session, so row-level security, the price guard and the
 * audit log all apply. New products start with the chosen stock and are
 * marked "supplier photos, permission not yet confirmed".
 */
export async function importBatch(payload: unknown): Promise<ImportResult> {
  let created = 0;
  let updated = 0;
  let published = 0;
  const notReady: string[] = [];
  const result = await adminAction("owner", async (_session, ctx) => {
    const parsed = batch.safeParse(payload);
    if (!parsed.success) throw new AdminInputError("The import file has a problem: " + parsed.error.issues[0]?.message);
    const { items, stock, updatePrices, publishReady } = parsed.data;
    const prefix = mediaPrefix();
    for (const i of items) {
      if (i.images.some((u) => !u.startsWith(prefix))) throw new AdminInputError(`Photos for ${i.name} weren't uploaded here.`);
    }
    const supabase = await supabaseServer();
    const { data: existing } = await supabase.from("products").select("id, slug, version, price_kobo").in("slug", items.map((i) => i.slug));
    const bySlug = new Map((existing ?? []).map((row) => [row.slug as string, row]));
    for (const i of items) {
      const fields = {
        name: i.name,
        category: i.category,
        description: i.description,
        sort_order: i.sort_order,
        images: i.images,
      };
      const found = bySlug.get(i.slug);
      const priceKobo = found && !updatePrices ? ((found.price_kobo as number | null) ?? null) : i.price_naira * 100;
      // Publish only what passes the publish rule (price, photo, no placeholder
      // text); the rest stay hidden and are listed for the owner.
      const missing = publishMissing({ name: i.name, description: i.description, images: i.images, price_kobo: priceKobo });
      const publish = publishReady && missing.length === 0;
      if (publishReady && !publish) notReady.push(`${i.name} (${missing.join(", ")})`);
      if (publish) published++;
      let id: string;
      if (found) {
        // A product archived by "Remove all products" comes back on re-import.
        const base = { ...fields, archived_at: null, is_active: true, ...(publish ? { is_published: true } : {}) };
        const patch = updatePrices ? { ...base, price_kobo: i.price_naira * 100, launch_price_kobo: launchKobo(i) } : base;
        check(await supabase.from("products").update(patch).eq("id", found.id).select("id"));
        id = found.id as string;
        updated++;
      } else {
        const row = check(
          await supabase
            .from("products")
            .insert({
              ...fields,
              slug: i.slug,
              type: "main",
              price_kobo: i.price_naira * 100,
              launch_price_kobo: launchKobo(i),
              stock_on_hand: stock,
              specs: {},
              photo_rights: "supplier_unconfirmed",
              is_active: true,
              is_published: publish,
            })
            .select("id")
            .single(),
        );
        id = (row as { id: string }).id;
        created++;
      }
      if (i.supplier_url) {
        check(
          await supabase.from("product_sources").upsert({
            product_id: id,
            supplier_url: i.supplier_url,
            supplier_price_kobo: i.supplier_price_naira ? i.supplier_price_naira * 100 : null,
            note: i.supplier_note ?? null,
            updated_at: new Date().toISOString(),
          }),
        );
      }
    }
    ctx.expire("products");
    return `${created} added, ${updated} updated, ${published} published.`;
  });
  return { ...result, created, updated, published, notReady };
}

const keepList = z.array(z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/).max(80)).min(1).max(2000);

/**
 * Hide (unpublish) every product that isn't in the import file, so the shop
 * shows only the new catalogue. Nothing is deleted: hidden products, their
 * photos and their order history stay, and can be published again.
 */
export async function hideProductsNotIn(payload: unknown): Promise<ImportResult> {
  let hidden = 0;
  const result = await adminAction("owner", async (_session, ctx) => {
    const parsed = keepList.safeParse(payload);
    if (!parsed.success) throw new AdminInputError("The import file has a problem: " + parsed.error.issues[0]?.message);
    const keep = new Set(parsed.data);
    const supabase = await supabaseServer();
    const { data } = await supabase.from("products").select("id, slug").eq("is_published", true);
    const toHide = (data ?? []).filter((row) => !keep.has(row.slug as string)).map((row) => row.id as string);
    if (toHide.length) check(await supabase.from("products").update({ is_published: false }).in("id", toHide).select("id"));
    hidden = toHide.length;
    ctx.expire("products");
    return `${hidden} other products hidden.`;
  });
  return { ...result, updated: hidden };
}
