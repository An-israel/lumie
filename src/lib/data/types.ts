export type ProductSpecs = {
  size_inch?: number | null;
  battery_mah?: number | null;
  light?: string | null;
  runtimes?: { speed: string; hours: number | null }[];
  runtime_tested_by_lumie?: boolean;
  charge_time?: string | null;
  in_the_box?: string[];
  dimensions?: string | null;
  weight?: string | null;
  warranty?: string | null;
  specs?: { label: string; value: string }[];
  /** Show the table-fan sections (runtime per speed, size, battery…). Off for catalogue products until filled in. */
  show_fan_specs?: boolean;
};

export type Product = {
  id: string;
  slug: string;
  name: string;
  type: "main" | "addon";
  /** Shop section: table-fan, handheld-fan, standing-fan or lamp-power-bank. */
  category: string;
  sort_order: number;
  price_kobo: number | null;
  bundle_price_kobo: number | null;
  /** Price from launch day, shown crossed out during the pre-order. */
  launch_price_kobo: number | null;
  specs: ProductSpecs;
  description: string;
  images: string[];
  /** Units that can still be ordered (on hand minus reserved). */
  available: number;
};

export type DeliveryOption = {
  area_id: string;
  area_name: string;
  aliases: string[];
  zone_id: string;
  zone_name: string;
  state: string;
  fee_kobo: number;
  delivery_time_text: string | null;
  cod_allowed: boolean;
};

export type Faq = { id: string; question: string; answer: string; show_on_product: boolean };

export type Page = { slug: string; title: string; body: string; is_draft: boolean; updated_at: string };

export type PublicSettings = {
  whatsappNumber: string | null;
  businessEmail: string | null;
  contactHours: string | null;
  announcement: string | null;
  homeDeliveryLine: string | null;
  heroVideoMp4: string | null;
  heroVideoWebm: string | null;
  heroPoster: string | null;
  heroHeadline: string | null;
  heroHeadlineAccent: string | null;
  heroSubline: string | null;
  /** Home slideshow photos, in order (media bucket URLs). */
  heroSlides: string[];
  metaPixelId: string | null;
  tiktokPixelId: string | null;
  /** When a pay-on-delivery order counts as a Purchase for ads; null = not chosen. */
  codPurchaseEvent: "created" | "delivered" | null;
  /** Launch moment (ISO); set only while pre-orders are open. */
  launchAt: string | null;
};
