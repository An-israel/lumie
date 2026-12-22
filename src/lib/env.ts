import "server-only";
import { z } from "zod";

// Server-side environment. Secret keys live only here and never reach the
// browser; anything the browser needs is prefixed NEXT_PUBLIC_ (see env.public.ts).
const serverSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  NEXT_PUBLIC_SITE_URL: z.url().default("http://localhost:3000"),
  NEXT_PUBLIC_SUPABASE_URL: z.url(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(20),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(20),
  PAYSTACK_SECRET_KEY: z.string().startsWith("sk_").optional(),
  // Only for CI's stand-in Paystack; ignored unless the key is a test key.
  PAYSTACK_API_BASE_URL: z.url().optional(),
  PAYSTACK_WEBHOOK_IP_ALLOWLIST: z.enum(["on", "off"]).default("off"),
  RESEND_API_KEY: z.string().startsWith("re_").optional(),
  RESEND_WEBHOOK_SECRET: z.string().startsWith("whsec_").optional(),
  // Only for CI's stand-in Resend; accepted only on 127.0.0.1 or localhost.
  RESEND_API_BASE_URL: z.url().optional(),
  META_CAPI_ACCESS_TOKEN: z.string().optional(),
  TIKTOK_EVENTS_ACCESS_TOKEN: z.string().optional(),
  // Graph API version for the Conversions API (check Meta's changelog yearly).
  META_GRAPH_API_VERSION: z.string().regex(/^v\d+\.\d+$/).default("v23.0"),
  // Only for CI's stand-in ad APIs; accepted only on 127.0.0.1 or localhost.
  META_API_BASE_URL: z.url().optional(),
  TIKTOK_API_BASE_URL: z.url().optional(),
  CRON_SECRET: z.string().min(16).optional(),
  SESSION_HASH_SALT: z.string().min(16).optional(),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace"]).default("info"),
});

export type ServerEnv = z.infer<typeof serverSchema>;

let cached: ServerEnv | undefined;

/** Validated server environment. Throws with the names of missing variables. */
export function serverEnv(): ServerEnv {
  if (cached) return cached;
  const parsed = serverSchema.safeParse(process.env);
  if (!parsed.success) {
    const names = parsed.error.issues.map((issue) => issue.path.join(".")).join(", ");
    throw new Error(`Invalid or missing environment variables: ${names}`);
  }
  cached = parsed.data;
  return cached;
}

/** True when Paystack is configured with test keys (shows the TEST MODE banner). */
export function isPaystackTestMode(): boolean {
  const key = process.env.PAYSTACK_SECRET_KEY;
  return !key || key.startsWith("sk_test_");
}
