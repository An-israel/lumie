import type { NextConfig } from "next";

// Product images are served from Supabase Storage (the "media" bucket).
const supabaseHost = (() => {
  try {
    return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").hostname;
  } catch {
    return undefined;
  }
})();

// Security headers for every response.
//
// Content-Security-Policy without nonces: a nonce would force every page to
// render on demand, turning off the static shells (partial prerendering) the
// slow-network speed targets depend on (Next.js CSP guide, "Static vs
// Dynamic Rendering"). So inline scripts are allowed (Next's own), and
// everything else is limited to named hosts. No user HTML is ever rendered
// unsanitised (sanitize-html on markdown), which is what nonces protect against.
const isDev = process.env.NODE_ENV !== "production";
const supabaseOrigin = (() => {
  try {
    return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").origin;
  } catch {
    return "";
  }
})();
const supabaseSocket = supabaseOrigin.replace(/^http/, "ws");
const httpsSite = (process.env.NEXT_PUBLIC_SITE_URL ?? "").startsWith("https://");

const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""} https://connect.facebook.net https://analytics.tiktok.com`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: ${supabaseOrigin} https://www.facebook.com https://*.tiktok.com`,
  `media-src 'self' ${supabaseOrigin}`,
  "font-src 'self' data:",
  `connect-src 'self' ${supabaseOrigin} ${supabaseSocket} https://www.facebook.com https://connect.facebook.net https://*.tiktok.com https://*.tiktokw.us`,
  "worker-src 'self' blob:",
  "frame-src 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "object-src 'none'",
  ...(httpsSite ? ["upgrade-insecure-requests"] : []),
]
  .map((d) => d.replace(/\s+/g, " ").trim())
  .join("; ");

const securityHeaders = [
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(self)" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Content-Security-Policy", value: csp },
];

const nextConfig: NextConfig = {
  // BUILD_STANDALONE=1 (Docker) bundles a self-contained server; Vercel ignores it.
  output: process.env.BUILD_STANDALONE ? "standalone" : undefined,
  images: {
    formats: ["image/avif", "image/webp"],
    // Only for the local stand-in stack (Supabase on 127.0.0.1, in dev and CI);
    // production Storage is a public supabase.co host.
    dangerouslyAllowLocalIP: supabaseHost === "127.0.0.1",
    remotePatterns: supabaseHost
      ? [{ protocol: supabaseHost === "127.0.0.1" ? "http" : "https", hostname: supabaseHost, pathname: "/storage/v1/object/public/media/**" }]
      : [],
  },
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      { source: "/api/:path*", headers: [{ key: "Cache-Control", value: "no-store" }] },
    ];
  },
};

export default nextConfig;
