/** The four product types in the shop. Slugs match the products.category check in the database. */
export const CATEGORIES = [
  { slug: "table-fan", name: "Table fans", blurb: "Rechargeable desk and table fans, many with a built-in light." },
  { slug: "handheld-fan", name: "Handheld & neck fans", blurb: "Small rechargeable fans to carry, clip on or wear." },
  { slug: "standing-fan", name: "Standing & solar fans", blurb: "Bigger rechargeable standing, tower and solar fans." },
  { slug: "lamp-power-bank", name: "Lamps & power banks", blurb: "Rechargeable light and power for when the power goes." },
] as const;

export type CategorySlug = (typeof CATEGORIES)[number]["slug"];

export const categoryBySlug = (slug: string) => CATEGORIES.find((c) => c.slug === slug) ?? null;
export const isCategory = (slug: string): slug is CategorySlug => CATEGORIES.some((c) => c.slug === slug);
