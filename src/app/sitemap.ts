import type { MetadataRoute } from "next";
import { CATEGORIES } from "@/lib/catalog/categories";
import { getShopProducts } from "@/lib/data/catalog";
import { publicEnv } from "@/lib/env.public";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = publicEnv.siteUrl;
  const products = await getShopProducts();
  const pages = ["", "/shop", ...CATEGORIES.map((c) => `/shop/${c.slug}`), "/faq", "/contact", "/delivery", "/returns", "/refunds", "/privacy", "/terms"];
  return [
    ...pages.map((path) => ({ url: `${base}${path}`, changeFrequency: "weekly" as const, priority: path === "" ? 1 : 0.5 })),
    ...products.map((product) => ({ url: `${base}/fan/${product.slug}`, changeFrequency: "weekly" as const, priority: 0.9 })),
  ];
}
