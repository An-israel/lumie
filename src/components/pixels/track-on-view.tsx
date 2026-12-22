"use client";

import { useEffect } from "react";
import { trackPixel } from "@/lib/pixels/client";
import type { PixelEvent, PixelItem } from "@/lib/pixels/shared";

/**
 * Fires one pixel event when the component appears. With `onceKey`, the
 * event fires once per browser (e.g. Purchase on a reloaded thank-you page).
 */
export function TrackOnView({ event, items, valueKobo, eventId, onceKey }: {
  event: Exclude<PixelEvent, "PageView">;
  items: PixelItem[];
  valueKobo?: number | null;
  eventId?: string;
  onceKey?: string;
}) {
  const signature = JSON.stringify([event, items, valueKobo, eventId]);
  useEffect(() => {
    if (onceKey) {
      try {
        if (localStorage.getItem(onceKey)) return;
        localStorage.setItem(onceKey, "1");
      } catch {
        // Storage blocked: fire anyway; the platforms also dedupe by event id.
      }
    }
    trackPixel(event, items, valueKobo, eventId);
  }, [signature]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}
