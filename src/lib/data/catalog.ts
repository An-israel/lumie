import "server-only";
import { hasPlaceholderText, stripPlaceholderLines } from "@/lib/placeholders";
import { cacheLife, cacheTag } from "next/cache";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { supabasePublic } from "@/lib/supabase/public";
import type { DeliveryOption, Faq, Page, Product, PublicSettings } from "./types";

// Public catalog reads. Each is cached and tagged; admin changes call
// revalidateTag for the affected tags (see src/lib/data/tags.ts), so pages
// stay static and fast but never show a stale price, fee or stock level for
// long. cacheLife("days") is only a safety net behind on-demand revalidation.
// While pre-orders are open, entries live for minutes instead, so the switch
// to launch prices (done by the database at launch) shows up quickly.

const PRODUCT_COLUMNS =
  "id, slug, name, type, category, sort_order, price_kobo, bundle_price_kobo, launch_price_kobo, specs, description, images, stock_on_hand, stock_reserved";

type ProductRow = Omit<Product, "available"> & { stock_on_hand: number; stock_reserved: number };

function toProduct(row: ProductRow): Product {
  const { stock_on_hand, stock_reserved, ...rest } = row;
  return { ...rest, specs: rest.specs ?? {}, images: rest.images ?? [], available: Math.max(0, stock_on_hand - stock_reserved) };
}

export async function getActiveProducts(): Promise<Product[]> {
  "use cache";
  cacheTag("products");
  const { data, error } = await supabasePublic()
    .from("products")
    .select(PRODUCT_COLUMNS)
    .eq("is_active", true)
    .eq("is_published", true)
    .order("sort_order")
    .order("name");
  if (error) throw new Error(`products: ${error.message}`);
  const rows = data as ProductRow[];
  if (rows.some((row) => row.launch_price_kobo)) cacheLife("minutes");
  else cacheLife("days");
  return rows.map(toProduct);
}

export async function getProductBySlug(slug: string): Promise<Product | null> {
  "use cache";
  cacheTag("products", `product:${slug}`);
  const { data, error } = await supabasePublic()
    .from("products")
    .select(PRODUCT_COLUMNS)
    .eq("slug", slug)
    .eq("is_active", true)
    .eq("is_published", true)
    .maybeSingle();
  if (error) throw new Error(`product ${slug}: ${error.message}`);
  if ((data as ProductRow | null)?.launch_price_kobo) cacheLife("minutes");
  else cacheLife("days");
  return data ? toProduct(data as ProductRow) : null;
}

/** Products for the shop pages: everything on sale except the bundle add-on. */
export async function getShopProducts(category?: string): Promise<Product[]> {
  const products = (await getActiveProducts()).filter((product) => product.type === "main");
  return category ? products.filter((product) => product.category === category) : products;
}

export async function getMainProduct(): Promise<Product | null> {
  const products = await getActiveProducts();
  return products.find((product) => product.type === "main") ?? null;
}

export async function getAddonProduct(): Promise<Product | null> {
  const products = await getActiveProducts();
  return products.find((product) => product.type === "addon") ?? null;
}

export async function getDeliveryOptions(): Promise<DeliveryOption[]> {
  "use cache";
  cacheLife("days");
  cacheTag("zones");
  const { data, error } = await supabasePublic()
    .from("delivery_options")
    .select("area_id, area_name, aliases, zone_id, zone_name, state, fee_kobo, delivery_time_text, cod_allowed")
    .order("zone_sort")
    .order("area_sort");
  if (error) throw new Error(`delivery options: ${error.message}`);
  return data as DeliveryOption[];
}

export async function getFaqs(): Promise<Faq[]> {
  "use cache";
  cacheLife("days");
  cacheTag("faqs");
  const { data, error } = await supabasePublic()
    .from("faqs")
    .select("id, question, answer, show_on_product")
    .eq("is_published", true)
    .order("sort_order");
  if (error) throw new Error(`faqs: ${error.message}`);
  // A question still waiting on a fact is hidden; partly answered ones lose
  // only the unanswered lines.
  return (data as Faq[])
    .filter((faq) => !hasPlaceholderText(faq.question))
    .map((faq) => ({ ...faq, answer: stripPlaceholderLines(faq.answer) }))
    .filter((faq) => faq.answer !== "");
}

export async function getPage(slug: string): Promise<Page | null> {
  "use cache";
  cacheLife("days");
  cacheTag(`page:${slug}`);
  const { data, error } = await supabasePublic()
    .from("pages")
    .select("slug, title, body, is_draft, updated_at")
    .eq("slug", slug)
    .eq("is_published", true)
    .maybeSingle();
  if (error) throw new Error(`page ${slug}: ${error.message}`);
  return (data as Page | null) ?? null;
}

// Settings are admin-only in the database, so the few public values are read
// here on the server with the service role and only these fields leave it.
export async function getPublicSettings(): Promise<PublicSettings> {
  "use cache";
  cacheTag("settings");
  const { data, error } = await supabaseAdmin()
    .from("settings")
    .select("key, value")
    .in("key", [
      "whatsapp_number",
      "business_email",
      "contact_hours",
      "announcement",
      "home_delivery_line",
      "hero_video_mp4",
      "hero_video_webm",
      "hero_poster",
      "hero_headline",
      "hero_headline_accent",
      "hero_subline",
      "hero_slides",
      "meta_pixel_id",
      "tiktok_pixel_id",
      "cod_purchase_event",
      "launch_at",
    ]);
  if (error) throw new Error(`settings: ${error.message}`);
  const launchAt = (data ?? []).find((row) => row.key === "launch_at")?.value;
  if (typeof launchAt === "string" && launchAt) cacheLife("minutes");
  else cacheLife("days");
  const map = new Map((data ?? []).map((row) => [row.key as string, row.value as unknown]));
  const text = (key: string) => {
    const value = map.get(key);
    return typeof value === "string" && value.trim() ? value.trim() : null;
  };
  return {
    whatsappNumber: text("whatsapp_number"),
    businessEmail: text("business_email"),
    contactHours: text("contact_hours"),
    announcement: text("announcement"),
    homeDeliveryLine: text("home_delivery_line"),
    heroVideoMp4: text("hero_video_mp4"),
    heroVideoWebm: text("hero_video_webm"),
    heroPoster: text("hero_poster"),
    heroHeadline: text("hero_headline"),
    heroHeadlineAccent: text("hero_headline_accent"),
    heroSubline: text("hero_subline"),
    heroSlides: ((v) => (Array.isArray(v) ? v.filter((u): u is string => typeof u === "string" && u.length > 0).slice(0, 6) : []))(map.get("hero_slides")),
    metaPixelId: text("meta_pixel_id"),
    tiktokPixelId: text("tiktok_pixel_id"),
    codPurchaseEvent: ((v) => (v === "created" || v === "delivered" ? v : null))(text("cod_purchase_event")),
    launchAt: text("launch_at"),
  };
}
