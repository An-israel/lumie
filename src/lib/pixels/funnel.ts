// Our own funnel and visitor analytics (home → product → cart → checkout →
// order, plus other pages). No personal data: a random id that lives only in
// this browser tab (sessionStorage), hashed again on the server, plus where the
// visit came from (a fixed list), the utm_campaign, the device type and the
// product viewed. No IP, no user agent, no cookies.

export type FunnelStep = "home" | "page" | "product" | "cart" | "checkout" | "order";

export const SOURCES = ["tiktok", "instagram", "facebook", "whatsapp", "google", "x", "youtube", "email", "other", "direct"] as const;
export type TrafficSource = (typeof SOURCES)[number];
export type Device = "mobile" | "tablet" | "desktop";

export function stepForPath(pathname: string): FunnelStep | null {
  if (pathname.startsWith("/admin") || pathname.startsWith("/api")) return null;
  if (pathname === "/") return "home";
  if (pathname.startsWith("/fan/")) return "product";
  if (pathname === "/cart") return "cart";
  if (pathname === "/checkout") return "checkout";
  if (/^\/order\/[^/]+\/thanks$/.test(pathname)) return "order";
  return "page";
}

export function productSlugForPath(pathname: string): string | null {
  const m = /^\/fan\/([a-z0-9-]{1,200})\/?$/.exec(pathname);
  return m ? m[1] : null;
}

const UTM: [RegExp, TrafficSource][] = [
  [/tiktok/, "tiktok"],
  [/^(ig|insta|instagram)/, "instagram"],
  [/^(fb|facebook|meta)/, "facebook"],
  [/^(wa|whatsapp)/, "whatsapp"],
  [/google|^(adwords|gads)$/, "google"],
  [/^(x|twitter|t\.co)$/, "x"],
  [/^(yt|youtube)/, "youtube"],
  [/mail|newsletter|resend/, "email"],
];

const REFERRERS: [RegExp, TrafficSource][] = [
  [/(^|\.)tiktok\.com$/, "tiktok"],
  [/(^|\.)instagram\.com$/, "instagram"],
  [/(^|\.)(facebook\.com|fb\.com|fb\.me|messenger\.com)$/, "facebook"],
  [/(^|\.)(whatsapp\.com|wa\.me)$/, "whatsapp"],
  [/^(mail\.google\.com|outlook\.live\.com|mail\.yahoo\.com)$/, "email"],
  [/(^|\.)google\.[a-z.]+$/, "google"],
  [/(^|\.)(x\.com|twitter\.com|t\.co)$/, "x"],
  [/(^|\.)(youtube\.com|youtu\.be)$/, "youtube"],
];

function isOwnHost(host: string, ownHost: string): boolean {
  const bare = ownHost.replace(/^www\./, "");
  return host === ownHost || host === bare || host.endsWith(`.${bare}`);
}

/** Where a visit came from: utm_source first, then the referring site, then ad click ids. */
export function trafficSource(search: string, referrer: string, ownHost: string): TrafficSource {
  const params = new URLSearchParams(search);
  const utm = (params.get("utm_source") ?? "").trim().toLowerCase();
  if (utm) return UTM.find(([re]) => re.test(utm))?.[1] ?? "other";
  let host = "";
  try {
    host = referrer ? new URL(referrer).hostname.toLowerCase() : "";
  } catch {
    host = "";
  }
  const external = host !== "" && !isOwnHost(host, ownHost);
  if (external) {
    const fromReferrer = REFERRERS.find(([re]) => re.test(host))?.[1];
    if (fromReferrer) return fromReferrer;
  }
  if (params.get("ttclid")) return "tiktok";
  if (params.get("fbclid")) return "facebook";
  if (params.get("gclid")) return "google";
  return external ? "other" : "direct";
}

export function campaignFrom(search: string): string | null {
  const raw = new URLSearchParams(search).get("utm_campaign");
  const clean = (raw ?? "").replace(/[^\w .-]/g, "").trim().slice(0, 80);
  return clean || null;
}

export function deviceFor(width: number): Device {
  return width < 768 ? "mobile" : width < 1100 ? "tablet" : "desktop";
}

type Visit = { source: TrafficSource; campaign: string | null; device: Device };

/** Worked out once per tab, on the first page of the visit. */
function visit(): Visit | null {
  try {
    const saved = sessionStorage.getItem("lumie_visit");
    if (saved) return JSON.parse(saved) as Visit;
    const v: Visit = {
      source: trafficSource(location.search, document.referrer, location.hostname),
      campaign: campaignFrom(location.search),
      device: deviceFor(window.innerWidth),
    };
    sessionStorage.setItem("lumie_visit", JSON.stringify(v));
    return v;
  } catch {
    return null;
  }
}

function tabId(): string | null {
  try {
    let id = sessionStorage.getItem("lumie_tab");
    if (!id) {
      id = crypto.randomUUID();
      sessionStorage.setItem("lumie_tab", id);
    }
    return id;
  } catch {
    return null;
  }
}

/** Each step is counted once per tab; product views once per product. */
export function recordStep(step: FunnelStep | null, productSlug: string | null = null) {
  if (!step || typeof navigator === "undefined") return;
  try {
    const slug = step === "product" ? productSlug : null;
    const seen = `lumie_step_${step}${slug ? `_${slug}` : ""}`;
    if (sessionStorage.getItem(seen)) return;
    const id = tabId();
    if (!id) return;
    sessionStorage.setItem(seen, "1");
    const v = visit();
    const body = JSON.stringify({
      step,
      sid: id,
      source: v?.source,
      campaign: v?.campaign ?? undefined,
      device: v?.device,
      slug: slug ?? undefined,
    });
    if (!navigator.sendBeacon?.("/api/metrics", new Blob([body], { type: "text/plain" }))) {
      void fetch("/api/metrics", { method: "POST", body, keepalive: true }).catch(() => undefined);
    }
  } catch {
    // Funnel counts are best-effort; never break the page.
  }
}
