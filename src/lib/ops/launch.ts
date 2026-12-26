import "server-only";
import { resendConfigured } from "@/lib/email/resend";
import { isPaystackTestMode, serverEnv } from "@/lib/env";
import { publicEnv } from "@/lib/env.public";
import { paystackConfigured } from "@/lib/paystack/client";

export type LaunchItem = { key: string; label: string; ok: boolean; detail: string };

/** Checks on the server's own configuration (env vars), shown with the database checks. */
export function launchEnvChecks(siteUrl = publicEnv.siteUrl): LaunchItem[] {
  const env = serverEnv();
  const url = safeUrl(siteUrl);
  const onDomain = !!url && url.protocol === "https:" && !/(^|\.)localhost$|^127\.|\.vercel\.app$/.test(url.hostname);
  const paystack = !paystackConfigured() ? "none" : isPaystackTestMode() ? "test" : "live";
  return [
    {
      key: "domain", label: "Site address", ok: onDomain,
      detail: onDomain ? siteUrl : `NEXT_PUBLIC_SITE_URL is ${siteUrl}; set it to https://<your domain> in Vercel`,
    },
    {
      key: "paystack", label: "Paystack", ok: paystack === "live",
      detail: paystack === "live" ? "Live keys" : paystack === "test"
        ? "Test keys: switch to live keys only after your written go-ahead (docs/LAUNCH.md)"
        : "No secret key in Vercel: checkout can't take orders until it is set",
    },
    {
      key: "resend", label: "Email sending", ok: resendConfigured(),
      detail: resendConfigured() ? "Resend key set" : "RESEND_API_KEY missing in Vercel",
    },
    (() => {
      const missing = [!env.CRON_SECRET && "CRON_SECRET", !env.SESSION_HASH_SALT && "SESSION_HASH_SALT"].filter(Boolean);
      return { key: "secrets", label: "Server secrets", ok: missing.length === 0, detail: missing.length ? `${missing.join(", ")} missing in Vercel` : "Set" };
    })(),
  ];
}

function safeUrl(value: string): URL | null {
  try { return new URL(value); } catch { return null; }
}
