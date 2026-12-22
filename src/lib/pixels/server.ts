import "server-only";
import { CircuitBreaker } from "@/lib/circuit-breaker";
import { siteUrl } from "@/lib/email/data";
import { serverEnv } from "@/lib/env";
import { logger } from "@/lib/logger";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { hashEmail, hashId, hashPhoneForMeta, hashPhoneForTikTok } from "./hash";
import { isPurchaseMoment, metaParams, purchaseEventId, TIKTOK_EVENT, tiktokParams, type PixelItem } from "./shared";

export type Platform = "meta" | "tiktok";
export type PixelJob = { order_id: string; platform: Platform };

const LOCAL = /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/;
const local = (url: string | undefined) => (url && LOCAL.test(url) ? url.replace(/\/$/, "") : null);
const breakers = { meta: new CircuitBreaker("Meta CAPI", 5, 60_000), tiktok: new CircuitBreaker("TikTok Events", 5, 60_000) };

export function metaConfigured() {
  return Boolean(process.env.META_CAPI_ACCESS_TOKEN);
}
export function tiktokConfigured() {
  return Boolean(process.env.TIKTOK_EVENTS_ACCESS_TOKEN);
}

async function settings() {
  const { data } = await supabaseAdmin()
    .from("settings")
    .select("key, value")
    .in("key", ["meta_pixel_id", "tiktok_pixel_id", "meta_test_event_code", "tiktok_test_event_code", "cod_purchase_event"]);
  const map = new Map((data ?? []).map((row) => [row.key as string, row.value]));
  const text = (key: string) => {
    const value = map.get(key);
    return typeof value === "string" && value.trim() ? value.trim() : null;
  };
  return {
    metaPixelId: text("meta_pixel_id"),
    tiktokPixelId: text("tiktok_pixel_id"),
    metaTestCode: text("meta_test_event_code"),
    tiktokTestCode: text("tiktok_test_event_code"),
    codPurchaseEvent: text("cod_purchase_event") as "created" | "delivered" | null,
  };
}

/**
 * From a domain event, queue a server-side Purchase for each configured
 * platform, once per order (dedupe key), and only if the customer accepted
 * ad cookies at checkout. Pay on delivery follows the owner's choice of
 * "when placed" or "when delivered"; until chosen, nothing is sent.
 */
export async function queuePixelJobs(eventId: number): Promise<void> {
  const db = supabaseAdmin();
  const { data: event } = await db.from("domain_events").select("type, order_id").eq("id", eventId).maybeSingle();
  if (!event?.order_id || !["payment.succeeded", "order.created", "order.delivered"].includes(event.type)) return;
  const { data: order } = await db.from("orders").select("payment_method").eq("id", event.order_id).maybeSingle();
  if (!order) return;
  const s = await settings();
  const isPurchase = isPurchaseMoment(event.type, order.payment_method, s.codPurchaseEvent);
  if (!isPurchase) return;
  const { data: consent } = await db.from("order_attribution").select("order_id").eq("order_id", event.order_id).maybeSingle();
  if (!consent) return; // no ad consent: no server-side event

  const platforms: Platform[] = [];
  if (s.metaPixelId && metaConfigured()) platforms.push("meta");
  if (s.tiktokPixelId && tiktokConfigured()) platforms.push("tiktok");
  for (const platform of platforms) {
    const { error } = await db.rpc("enqueue_job", {
      p_type: "pixels.purchase",
      p_payload: { order_id: event.order_id, platform },
      p_dedupe_key: `pixels:purchase:${platform}:${event.order_id}`,
    });
    if (error) throw new Error(`enqueue pixel job failed: ${error.message}`);
  }
}

async function post(platform: Platform, url: string, init: RequestInit) {
  return breakers[platform].run(async () => {
    const response = await fetch(url, { ...init, signal: AbortSignal.timeout(10_000) });
    const body = await response.text();
    if (!response.ok) throw new Error(`${platform} ${response.status}: ${body.slice(0, 300)}`);
    // TikTok answers 200 with a non-zero code on errors.
    if (platform === "tiktok") {
      const parsed = JSON.parse(body || "{}") as { code?: number; message?: string };
      if (parsed.code && parsed.code !== 0) throw new Error(`tiktok code ${parsed.code}: ${parsed.message}`);
    }
    return body;
  });
}

/** pixels.purchase job: send one Purchase to one platform. */
export async function handlePixelJob(job: PixelJob): Promise<void> {
  const db = supabaseAdmin();
  const [{ data: order }, { data: items }, { data: attribution }, s] = await Promise.all([
    db.from("orders").select("id, number, email, phone, total_kobo, paid_at").eq("id", job.order_id).maybeSingle(),
    db.from("order_items").select("product_id, name_snapshot, unit_price_kobo, quantity").eq("order_id", job.order_id),
    db.from("order_attribution").select("*").eq("order_id", job.order_id).maybeSingle(),
    settings(),
  ]);
  if (!order || !attribution) return;
  const env = serverEnv();
  const lines: PixelItem[] = (items ?? []).map((i) => ({ id: i.product_id, name: i.name_snapshot, quantity: i.quantity, priceKobo: i.unit_price_kobo }));
  const eventId = purchaseEventId(order.number);
  // Paid online: when Paystack confirmed it. Pay on delivery: now (the moment
  // it became a purchase, placed or delivered). Platforms refuse events older
  // than 7 days, so never the order's creation time.
  const eventTime = Math.floor((order.paid_at ? new Date(order.paid_at).getTime() : Date.now()) / 1000);
  const pageUrl = attribution.page_url ?? `${siteUrl()}/checkout`;
  const externalId = hashId(order.phone);

  if (job.platform === "meta") {
    if (!s.metaPixelId || !env.META_CAPI_ACCESS_TOKEN) return;
    const base = local(env.META_API_BASE_URL) ?? "https://graph.facebook.com";
    const body = {
      data: [{
        event_name: "Purchase",
        event_time: eventTime,
        event_id: eventId,
        action_source: "website",
        event_source_url: pageUrl,
        user_data: {
          ...(order.email ? { em: [hashEmail(order.email)] } : {}),
          ph: [hashPhoneForMeta(order.phone)],
          external_id: [externalId],
          country: [hashId("ng")],
          ...(attribution.client_ip ? { client_ip_address: attribution.client_ip } : {}),
          ...(attribution.user_agent ? { client_user_agent: attribution.user_agent } : {}),
          ...(attribution.fbp ? { fbp: attribution.fbp } : {}),
          ...(attribution.fbc ? { fbc: attribution.fbc } : {}),
        },
        custom_data: { ...metaParams(lines, order.total_kobo), order_id: order.number },
      }],
      ...(s.metaTestCode ? { test_event_code: s.metaTestCode } : {}),
      access_token: env.META_CAPI_ACCESS_TOKEN,
    };
    await post("meta", `${base}/${env.META_GRAPH_API_VERSION}/${encodeURIComponent(s.metaPixelId)}/events`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  } else {
    if (!s.tiktokPixelId || !env.TIKTOK_EVENTS_ACCESS_TOKEN) return;
    const base = local(env.TIKTOK_API_BASE_URL) ?? "https://business-api.tiktok.com";
    const body = {
      event_source: "web",
      event_source_id: s.tiktokPixelId,
      ...(s.tiktokTestCode ? { test_event_code: s.tiktokTestCode } : {}),
      data: [{
        event: TIKTOK_EVENT.Purchase,
        event_time: eventTime,
        event_id: eventId,
        user: {
          ...(order.email ? { email: hashEmail(order.email) } : {}),
          phone: hashPhoneForTikTok(order.phone),
          external_id: externalId,
          ...(attribution.client_ip ? { ip: attribution.client_ip } : {}),
          ...(attribution.user_agent ? { user_agent: attribution.user_agent } : {}),
          ...(attribution.ttp ? { ttp: attribution.ttp } : {}),
          ...(attribution.ttclid ? { ttclid: attribution.ttclid } : {}),
        },
        properties: { ...tiktokParams(lines, order.total_kobo), order_id: order.number },
        page: { url: pageUrl },
      }],
    };
    await post("tiktok", `${base}/open_api/v1.3/event/track/`, {
      method: "POST",
      headers: { "content-type": "application/json", "Access-Token": env.TIKTOK_EVENTS_ACCESS_TOKEN },
      body: JSON.stringify(body),
    });
  }
  logger.info({ order: order.number, platform: job.platform, eventId }, "server-side purchase sent");
}
