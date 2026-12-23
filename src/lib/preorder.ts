// Pre-order until launch: settings.launch_at holds the launch moment and
// products.launch_price_kobo the price from that day. The database switches
// the prices at launch (apply_launch, every minute), so the saving shown
// before launch is real. See supabase/migrations/20261223190000_preorder.sql.

/** "3 January" (Lagos time) for an ISO launch moment; null when there is none. */
export function launchDateLabel(launchAt: string | null): string | null {
  if (!launchAt) return null;
  const date = new Date(launchAt);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", timeZone: "Africa/Lagos" }).format(date);
}

/** Percent saved by pre-ordering, rounded down; null when there is no saving. */
export function preorderSavingPercent(priceKobo: number | null, launchPriceKobo: number | null): number | null {
  if (!priceKobo || !launchPriceKobo || launchPriceKobo <= priceKobo) return null;
  return Math.floor(((launchPriceKobo - priceKobo) / launchPriceKobo) * 100);
}

/** "3 January" for a delivery date stored on an order (YYYY-MM-DD). */
export function deliveryFromLabel(date: string | null): string | null {
  if (!date) return null;
  const parsed = new Date(`${date}T12:00:00+01:00`);
  if (Number.isNaN(parsed.getTime())) return null;
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Lagos" }).format(parsed);
}
