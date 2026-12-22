// Browser side of the Meta Pixel and TikTok Pixel. Nothing here runs until
// the visitor accepts ad cookies; events fired before the scripts load are
// queued and sent once they are ready.
import { attributionCookie, consentStore } from "./consent";
import { metaParams, TIKTOK_EVENT, tiktokParams, type PixelEvent, type PixelItem } from "./shared";

type Fbq = ((...args: unknown[]) => void) & { queue?: unknown[]; callMethod?: (...args: unknown[]) => void; loaded?: boolean; version?: string; push?: unknown; disablePushState?: boolean };
type Ttq = unknown[] & Record<string, unknown> & { load?: (id: string) => void; page?: () => void; track?: (...args: unknown[]) => void };

declare global {
  interface Window {
    fbq?: Fbq;
    _fbq?: Fbq;
    ttq?: Ttq;
    TiktokAnalyticsObject?: string;
  }
}

export const META_SCRIPT = "https://connect.facebook.net/en_US/fbevents.js";
export const TIKTOK_SCRIPT = "https://analytics.tiktok.com/i18n/pixel/events.js";

let loaded: { meta: boolean; tiktok: boolean } | null = null;
let pending: (() => void)[] = [];

function addScript(src: string) {
  const script = document.createElement("script");
  script.async = true;
  script.src = src;
  document.head.appendChild(script);
}

/** Meta's base code, as published by Meta, with automatic SPA page views off. */
function loadMeta(id: string) {
  if (window.fbq) return;
  const fbq: Fbq = function (...args: unknown[]) {
    if (fbq.callMethod) fbq.callMethod(...args);
    else fbq.queue!.push(args);
  };
  fbq.push = fbq;
  fbq.loaded = true;
  fbq.version = "2.0";
  fbq.queue = [];
  // We send PageView ourselves on each route change; without this Meta would
  // count client-side navigations twice.
  fbq.disablePushState = true;
  window.fbq = fbq;
  window._fbq = fbq;
  addScript(META_SCRIPT);
  fbq("init", id);
}

/** TikTok's base code, as published by TikTok (ttq.load registers the pixel and adds the script). */
function loadTikTok(id: string) {
  if (window.ttq) return;
  window.TiktokAnalyticsObject = "ttq";
  const ttq = [] as unknown as Ttq;
  const methods = ["page", "track", "identify", "instances", "debug", "on", "off", "once", "ready", "alias", "group", "enableCookie", "disableCookie", "holdConsent", "revokeConsent", "grantConsent"];
  const setAndDefer = (target: Ttq, method: string) => {
    target[method] = (...args: unknown[]) => {
      target.push([method, ...args]);
    };
  };
  for (const method of methods) setAndDefer(ttq, method);
  const registry = (key: string) => ((ttq[key] ??= {}) as Record<string, unknown>);
  ttq.instance = (name: string) => {
    const instance = (registry("_i")[name] ?? []) as Ttq;
    for (const method of methods) setAndDefer(instance, method);
    return instance;
  };
  ttq.load = (pixelId: string) => {
    const instance = [] as unknown as Ttq;
    instance._u = TIKTOK_SCRIPT;
    registry("_i")[pixelId] = instance;
    registry("_t")[pixelId] = Date.now();
    registry("_o")[pixelId] = {};
    addScript(`${TIKTOK_SCRIPT}?sdkid=${encodeURIComponent(pixelId)}&lib=ttq`);
  };
  window.ttq = ttq;
  ttq.load(id);
}

/** TikTok's click id from an ad link, kept in memory until consent. */
let landingTtclid: string | null = null;
export function rememberLandingParams() {
  if (typeof window === "undefined" || landingTtclid) return;
  landingTtclid = new URLSearchParams(location.search).get("ttclid");
}

export function loadPixels(ids: { metaPixelId: string | null; tiktokPixelId: string | null }) {
  if (loaded || consentStore.get() !== "ads") return;
  if (ids.metaPixelId) loadMeta(ids.metaPixelId);
  if (ids.tiktokPixelId) loadTikTok(ids.tiktokPixelId);
  if (landingTtclid) attributionCookie.writeCookie("lumie_ttclid", landingTtclid.slice(0, 400), 30);
  loaded = { meta: Boolean(ids.metaPixelId), tiktok: Boolean(ids.tiktokPixelId) };
  const queued = pending;
  pending = [];
  queued.forEach((run) => run());
}

/**
 * Run now if the pixels are loaded; otherwise wait in memory. Events from
 * before the visitor's choice (e.g. the product they were viewing) are sent
 * only if they accept, and dropped if they decline. Nothing leaves the
 * browser before "Accept".
 */
function whenReady(run: () => void) {
  if (consentStore.get() === "essential") return;
  if (loaded) run();
  else if (pending.length < 30) pending.push(run);
}

export function discardPending() {
  pending = [];
}

function newEventId() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function trackPageView() {
  whenReady(() => {
    if (loaded!.meta) window.fbq?.("track", "PageView");
    if (loaded!.tiktok) window.ttq?.page?.();
  });
}

/**
 * Fire one standard event on both pixels with the same event id. Purchase
 * passes the order's id so the server-side copy is recognised as the same.
 */
export function trackPixel(event: Exclude<PixelEvent, "PageView">, items: PixelItem[], valueKobo?: number | null, eventId = newEventId()) {
  whenReady(() => {
    if (loaded!.meta) window.fbq?.("track", event, metaParams(items, valueKobo), { eventID: eventId });
    if (loaded!.tiktok) window.ttq?.track?.(TIKTOK_EVENT[event], tiktokParams(items, valueKobo), { event_id: eventId });
  });
}

/** For tests and the cookie-settings link. */
export function pixelsLoaded() {
  return loaded;
}
