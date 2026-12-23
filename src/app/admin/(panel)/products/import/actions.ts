"use server";

import { z } from "zod";
import { adminAction, AdminInputError, check, type ActionResult } from "@/lib/admin/action";
import { CATEGORIES } from "@/lib/catalog/categories";
import { publicEnv } from "@/lib/env.public";
import { supabaseServer } from "@/lib/supabase/server";

const mediaPrefix = () => `${publicEnv.supabaseUrl}/storage/v1/object/public/media/products/`;

const item = z.object({
  slug: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/).max(80),
  name: z.string().trim().min(2).max(120),
  category: z.enum(CATEGORIES.map((c) => c.slug) as [string, ...string[]]),
  price_naira: z.number().int().min(1).max(10_000_000),
  description: z.string().max(4000),
  sort_order: z.number().int().min(0).max(100_000),
  images: z.array(z.string().max(400)).min(1).max(12),
  supplier_url: z.string().regex(/^https:\/\//).max(300).optional(),
  supplier_price_naira: z.number().int().min(1).max(10_000_000).optional(),
});
const batch = z.object({
  items: z.array(item).min(1).max(30),
  stock: z.number().int().min(0).max(100_000),
  updatePrices: z.boolean(),
});

export type ImportResult = ActionResult & { created?: number; updated?: number };

/**
 * Create or update catalogue products from the import file, in batches. Runs
 * with the owner's session, so row-level security, the price guard and the
 * audit log all apply. New products start with the chosen stock and are
 * marked "supplier photos, permission not yet confirmed".
 */
export async function importBatch(payload: unknown): Promise<ImportResult> {
  let created = 0;
  let updated = 0;
  const result = await adminAction("owner", async (_session, ctx) => {
    const parsed = batch.safeParse(payload);
    if (!parsed.success) throw new AdminInputError("The import file has a problem: " + parsed.error.issues[0]?.message);
    const { items, stock, updatePrices } = parsed.data;
    const prefix = mediaPrefix();
    for (const i of items) {
      if (i.images.some((u) => !u.startsWith(prefix))) throw new AdminInputError(`Photos for ${i.name} weren't uploaded here.`);
    }
    const supabase = await supabaseServer();
    const { data: existing } = await supabase.from("products").select("id, slug, version").in("slug", items.map((i) => i.slug));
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
      let id: string;
      if (found) {
        const patch = updatePrices ? { ...fields, price_kobo: i.price_naira * 100 } : fields;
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
              stock_on_hand: stock,
              specs: { show_fan_specs: false },
              photo_rights: "supplier_unconfirmed",
              is_active: true,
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
            updated_at: new Date().toISOString(),
          }),
        );
      }
    }
    ctx.expire("products");
    return `${created} added, ${updated} updated.`;
  });
  return { ...result, created, updated };
}
