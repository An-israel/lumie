import "server-only";
import { publicEnv, siteUrlConfigured } from "@/lib/env.public";

/**
 * CSRF/CORS check for mutating route handlers called from our own pages
 * (item 77). Browsers always send Origin on POST; a different origin is
 * refused. Server actions have Next's own origin check; webhooks and cron
 * routes authenticate with signatures and secrets instead.
 */
export function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true; // not a browser cross-site request (no Origin), e.g. curl; rate limited anyway
  const allowed = new Set([new URL(request.url).origin]);
  try {
    if (siteUrlConfigured) allowed.add(new URL(publicEnv.siteUrl).origin);
  } catch {
    // ignore a malformed setting
  }
  return allowed.has(origin);
}
