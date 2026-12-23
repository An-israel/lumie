"use server";

import { redirect } from "next/navigation";
import { adminAction, AdminInputError, check, intField, nairaField, text, type ActionContext, type ActionResult } from "@/lib/admin/action";
import { isCategory } from "@/lib/catalog/categories";
import { publishMissing } from "@/lib/catalog/publish";
import type { ProductSpecs } from "@/lib/data/types";
import { publicEnv } from "@/lib/env.public";
import { supabaseServer } from "@/lib/supabase/server";

// Product edits use the signed-in user's session: RLS, the owner-only price
// trigger and the audit trigger all apply in the database.

async function updateProduct(ctx: ActionContext, id: string, version: number | null, patch: Record<string, unknown>) {
  if (!version) throw new AdminInputError("Reload the page and try again.");
  const supabase = await supabaseServer();
  const rows = check(await supabase.from("products").update(patch).eq("id", id).eq("version", version).select("id"));
  if (!rows?.length) throw new AdminInputError("Someone else edited this product. Reload to see the latest version.");
  ctx.expire("products");
}

export async function saveStock(_state: ActionResult, form: FormData): Promise<ActionResult> {
  return adminAction("staff", async (_session, ctx) => {
    const onHand = intField(form, "stock_on_hand", { min: 0, max: 100_000 });
    if (onHand == null) throw new AdminInputError("Enter the stock count.");
    const reserved = intField(form, "stock_reserved", { min: 0, max: 100_000 }) ?? 0;
    if (onHand < reserved) throw new AdminInputError(`${reserved} are held by open orders, so stock can't be below that.`);
    await updateProduct(ctx, text(form, "id"), intField(form, "version", { min: 1 }), { stock_on_hand: onHand });
    return "Stock saved.";
  });
}

const line = (value: string) => value.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
const orNull = (value: string) => value || null;

function specsFromForm(form: FormData, type: string): ProductSpecs {
  // Only speeds with hours are kept: a fan with two speeds leaves speed 3 blank.
  const runtimes = [1, 2, 3].flatMap((n) => {
    const raw = text(form, `runtime_${n}`);
    if (!raw) return [];
    const hours = Number(raw);
    if (!Number.isFinite(hours) || hours <= 0 || hours > 200) throw new AdminInputError("Runtimes must be hours, e.g. 6 or 7.5.");
    return [{ speed: text(form, `runtime_${n}_label`, 40) || `Speed ${n}`, hours }];
  });
  const common = {
    runtimes,
    runtime_tested_by_lumie: form.get("runtime_tested_by_lumie") === "on",
    in_the_box: line(text(form, "in_the_box", 1000)),
  };
  if (type === "addon") {
    const specs = line(text(form, "spec_lines", 4000)).map((l) => {
      const [label, ...rest] = l.split(":");
      if (!rest.length) throw new AdminInputError(`Write each spec as "Label: value" — check "${l}".`);
      return { label: label.trim(), value: rest.join(":").trim() };
    });
    return { ...common, specs };
  }
  return {
    ...common,
    size_inch: intField(form, "size_inch", { min: 1, max: 60 }),
    battery_mah: intField(form, "battery_mah", { min: 100, max: 100_000 }),
    light: orNull(text(form, "light", 120)),
    charge_time: orNull(text(form, "charge_time", 60)),
    dimensions: orNull(text(form, "dimensions", 80)),
    weight: orNull(text(form, "weight", 40)),
    warranty: orNull(text(form, "warranty", 300)),
  };
}

function imagesFromForm(form: FormData): string[] {
  let images: unknown;
  try {
    images = JSON.parse(text(form, "images", 20_000) || "[]");
  } catch {
    throw new AdminInputError("Image list is invalid. Reload and try again.");
  }
  const prefix = `${publicEnv.supabaseUrl}/storage/v1/object/public/media/`;
  if (!Array.isArray(images) || images.some((u) => typeof u !== "string" || !u.startsWith(prefix))) {
    throw new AdminInputError("Images must be uploaded here.");
  }
  return (images as string[]).slice(0, 12);
}

export async function saveDetails(_state: ActionResult, form: FormData): Promise<ActionResult> {
  return adminAction("owner", async (_session, ctx) => {
    const name = text(form, "name", 120);
    if (name.length < 2) throw new AdminInputError("Enter the product name.");
    const type = text(form, "type");
    const threshold = intField(form, "low_stock_threshold", { min: 0, max: 10_000 });
    const category = text(form, "category");
    if (!isCategory(category)) throw new AdminInputError("Choose the product type.");
    const photoRights = text(form, "photo_rights");
    if (!["own", "supplier_permission", "supplier_unconfirmed"].includes(photoRights)) throw new AdminInputError("Choose who owns the photos.");
    const description = text(form, "description", 4000);
    const specs = specsFromForm(form, type);
    const images = imagesFromForm(form);
    const publish = form.get("is_published") === "on";
    if (publish) {
      const supabase = await supabaseServer();
      const { data: current } = await supabase.from("products").select("price_kobo").eq("id", text(form, "id")).maybeSingle();
      const missing = publishMissing({ name, description, images, price_kobo: current?.price_kobo ?? null });
      if (missing.length) throw new AdminInputError(`Can't publish yet. Missing: ${missing.join(", ")}. Untick "Published" to save without publishing.`);
    }
    await updateProduct(ctx, text(form, "id"), intField(form, "version", { min: 1 }), {
      name,
      description,
      specs,
      images,
      is_published: publish,
      low_stock_threshold: threshold,
      category,
      sort_order: intField(form, "sort_order", { min: 0, max: 100_000 }) ?? 1000,
      photo_rights: photoRights,
      is_active: form.get("is_active") === "on",
    });
    return "Product saved.";
  });
}

export async function savePrices(_state: ActionResult, form: FormData): Promise<ActionResult> {
  return adminAction("owner", async (_session, ctx) => {
    const price = nairaField(form, "price", { required: false });
    const bundle = nairaField(form, "bundle_price", { required: false });
    const launch = nairaField(form, "launch_price", { required: false });
    if (price === 0 || bundle === 0 || launch === 0) throw new AdminInputError("Prices must be more than ₦0. Leave blank if not set yet.");
    if (launch != null && price != null && launch <= price) {
      throw new AdminInputError("The price from launch day must be higher than the pre-order price, or blank.");
    }
    await updateProduct(ctx, text(form, "id"), intField(form, "version", { min: 1 }), { price_kobo: price, bundle_price_kobo: bundle, launch_price_kobo: launch });
    return "Prices saved.";
  });
}

/** Quick price change from the products list (owner only; the database checks too). */
export async function saveQuickPrice(_state: ActionResult, form: FormData): Promise<ActionResult> {
  return adminAction("owner", async (_session, ctx) => {
    const price = nairaField(form, "price", { required: true });
    if (!price) throw new AdminInputError("Enter a price above ₦0.");
    await updateProduct(ctx, text(form, "id"), intField(form, "version", { min: 1 }), { price_kobo: price });
    return "Price saved. It's live on the site now.";
  });
}

/** Publish or hide a product (owner only). Hiding never deletes anything. */
export async function setPublished(_state: ActionResult, form: FormData): Promise<ActionResult> {
  return adminAction("owner", async (_session, ctx) => {
    const id = text(form, "id");
    const publish = text(form, "publish") === "yes";
    if (publish) {
      const supabase = await supabaseServer();
      const { data: product } = await supabase
        .from("products")
        .select("name, description, price_kobo, images, specs")
        .eq("id", id)
        .maybeSingle();
      if (!product) throw new AdminInputError("Reload the page and try again.");
      const missing = publishMissing(product as Parameters<typeof publishMissing>[0]);
      if (missing.length) throw new AdminInputError(`Can't publish yet. Missing: ${missing.join(", ")}.`);
    }
    await updateProduct(ctx, id, intField(form, "version", { min: 1 }), { is_published: publish });
    return publish ? "Published. Buyers can see it now." : "Hidden from buyers. Nothing was deleted.";
  });
}

/**
 * Remove every product before a fresh import (owner only; the owner types
 * REMOVE to confirm). Products no order refers to are deleted; products in
 * past orders are archived so order history stays intact. See
 * supabase/migrations/20261223180000_remove_all.sql.
 */
export async function removeAllProducts(_state: ActionResult, form: FormData): Promise<ActionResult> {
  return adminAction("owner", async (_session, ctx) => {
    if (text(form, "confirm", 20).trim().toUpperCase() !== "REMOVE") throw new AdminInputError("Type REMOVE in the box to confirm.");
    const supabase = await supabaseServer();
    const { deleted, archived } = check(await supabase.rpc("remove_all_products")) as { deleted: number; archived: number };
    ctx.expire("products");
    return `Done: ${deleted} products removed${archived ? `, ${archived} kept out of sight because they are in past orders` : ""}. The shop is empty until you import.`;
  });
}

export async function createProduct(_state: ActionResult, form: FormData): Promise<ActionResult> {
  let id = "";
  const result = await adminAction("owner", async (_session, ctx) => {
    const name = text(form, "name", 120);
    const slug = text(form, "slug", 80).toLowerCase();
    const type = text(form, "type");
    if (name.length < 2) throw new AdminInputError("Enter the product name.");
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) throw new AdminInputError("Web address: lowercase letters, numbers and dashes, e.g. lumie-fan-12.");
    if (type !== "main" && type !== "addon") throw new AdminInputError("Choose fan or add-on.");
    const supabase = await supabaseServer();
    const { data, error } = await supabase.from("products").insert({ name, slug, type, is_active: false }).select("id").single();
    if (error?.code === "23505") throw new AdminInputError("That web address is already used.");
    id = check({ data, error })?.id ?? "";
    ctx.expire("products");
  });
  if (result.ok && id) redirect(`/admin/products/${id}`);
  return result;
}
