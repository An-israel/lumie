import type { MetadataRoute } from "next";
import { publicEnv } from "@/lib/env.public";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/admin", "/api", "/cart", "/checkout", "/order", "/track"] }],
    sitemap: `${publicEnv.siteUrl}/sitemap.xml`,
  };
}
