// Values safe for the browser. Next.js inlines NEXT_PUBLIC_* at build time,
// so they must be read with literal property access.

// The site's public address, used for canonical links, link previews (Open
// Graph / Twitter images), the sitemap, emails and Paystack's return link.
// NEXT_PUBLIC_SITE_URL wins (set it in Vercel: https://lumie-six.vercel.app
// for now, your domain later). If it is missing, Vercel's own production
// address is used, so a live build never points at localhost.
const explicitSiteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim();
const vercelProductionHost = process.env.NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL?.trim();

export const siteUrlConfigured = Boolean(explicitSiteUrl || vercelProductionHost);

export const publicEnv = {
  siteUrl: (explicitSiteUrl || (vercelProductionHost ? `https://${vercelProductionHost}` : "http://localhost:3000")).replace(/\/+$/, ""),
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
  supabaseAnonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "",
} as const;
