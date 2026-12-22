import "server-only";
import { cookies, headers } from "next/headers";
import { siteUrl } from "@/lib/email/data";
import { logger } from "@/lib/logger";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { CONSENT_COOKIE } from "./consent";

const clip = (value: string | null | undefined, max: number) => (value ? value.slice(0, max) : null);

/**
 * Keep what Meta and TikTok need to match this order's server-side Purchase
 * to the ad click (their cookies, IP, browser). Only when the customer
 * accepted ad cookies; without it nothing is stored and nothing is sent.
 * Deleted after 30 days by the daily roll-up.
 */
export async function saveAttribution(orderId: string): Promise<void> {
  const jar = await cookies();
  if (jar.get(CONSENT_COOKIE)?.value !== "ads") return;
  const h = await headers();
  const { error } = await supabaseAdmin().from("order_attribution").upsert(
    {
      order_id: orderId,
      fbp: clip(jar.get("_fbp")?.value, 200),
      fbc: clip(jar.get("_fbc")?.value, 500),
      ttp: clip(jar.get("_ttp")?.value, 200),
      ttclid: clip(jar.get("lumie_ttclid")?.value, 500),
      client_ip: clip(h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip"), 64),
      user_agent: clip(h.get("user-agent"), 500),
      page_url: `${siteUrl()}/checkout`,
    },
    { onConflict: "order_id", ignoreDuplicates: true },
  );
  if (error) logger.warn({ err: error.message }, "ad attribution not saved");
}
