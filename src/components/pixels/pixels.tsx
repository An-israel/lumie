"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";
import { discardPending, loadPixels, rememberLandingParams, trackPageView } from "@/lib/pixels/client";
import { consentStore } from "@/lib/pixels/consent";
import { productSlugForPath, recordStep, stepForPath } from "@/lib/pixels/funnel";

type Ids = { metaPixelId: string | null; tiktokPixelId: string | null };

/** Runs a callback once the page has loaded and the browser is idle. */
function afterIdle(run: () => void): () => void {
  let cancelled = false;
  const go = () => {
    if (cancelled) return;
    if ("requestIdleCallback" in window) window.requestIdleCallback(() => !cancelled && run(), { timeout: 4000 });
    else setTimeout(() => !cancelled && run(), 1500);
  };
  if (document.readyState === "complete") go();
  else window.addEventListener("load", go, { once: true });
  return () => {
    cancelled = true;
    window.removeEventListener("load", go);
  };
}

/**
 * Cookie banner, pixel loader, page views and the funnel. Pixels load only
 * after "Accept" and after the page is interactive, so they never slow the
 * first paint. With no pixel IDs set there is nothing to ask, so no banner.
 */
export function Pixels(ids: Ids) {
  const consent = useSyncExternalStore(consentStore.subscribe, consentStore.get, consentStore.getServer);
  const pathname = usePathname();
  const hasPixels = Boolean(ids.metaPixelId || ids.tiktokPixelId);

  useEffect(() => {
    rememberLandingParams();
  }, []);

  useEffect(() => {
    recordStep(stepForPath(pathname), productSlugForPath(pathname));
  }, [pathname]);

  useEffect(() => {
    if (consent === "essential" || !hasPixels) discardPending();
    if (consent !== "ads" || !hasPixels) return;
    return afterIdle(() => loadPixels(ids));
  }, [consent, hasPixels, ids.metaPixelId, ids.tiktokPixelId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (consent === "ads" && hasPixels) trackPageView();
  }, [pathname, consent, hasPixels]);

  if (!hasPixels || consent !== null) return null;
  return (
    <section
      aria-label="Cookie choice"
      data-testid="consent-banner"
      className="fixed inset-x-2 bottom-2 z-50 mx-auto max-w-xl rounded-2xl bg-night p-4 text-white shadow-lg ring-2 ring-breeze/60 sm:inset-x-4"
    >
      <p className="text-sm">
        We&apos;d like to use Meta and TikTok cookies to measure our ads. They load only if you accept.{" "}
        <Link href="/privacy" className="font-semibold text-breeze">Privacy policy</Link>
      </p>
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          onClick={() => consentStore.set("ads")}
          className="min-h-tap flex-1 rounded-full bg-white px-4 font-bold text-night"
        >
          Accept
        </button>
        <button
          type="button"
          onClick={() => consentStore.set("essential")}
          className="min-h-tap flex-1 rounded-full border-2 border-white px-4 font-bold text-white"
        >
          No thanks
        </button>
      </div>
    </section>
  );
}

/** Footer link to change the choice later. */
export function CookieSettingsButton() {
  const consent = useSyncExternalStore(consentStore.subscribe, consentStore.get, consentStore.getServer);
  if (consent !== "ads" && consent !== "essential") return null;
  return (
    <button
      type="button"
      onClick={() => {
        if (consent === "ads") consentStore.set("essential");
        else consentStore.set("ads");
      }}
      className="text-left text-breeze underline"
    >
      {consent === "ads" ? "Turn off ad cookies" : "Allow ad cookies"}
    </button>
  );
}
