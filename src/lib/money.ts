// All amounts are integers in kobo (₦1 = 100 kobo). Display never shows kobo.

const nairaFormatter = new Intl.NumberFormat("en-NG", {
  maximumFractionDigits: 0,
  minimumFractionDigits: 0,
});

/** Format kobo as naira for display, e.g. 3500000 → "₦35,000". Rounds to the nearest naira. */
export function formatNaira(kobo: number): string {
  if (!Number.isFinite(kobo)) throw new RangeError("Amount must be a finite number of kobo");
  const naira = Math.round(kobo / 100);
  const sign = naira < 0 ? "-" : "";
  return `${sign}₦${nairaFormatter.format(Math.abs(naira))}`;
}

/** Convert whole naira to kobo, e.g. 35000 → 3500000. */
export function nairaToKobo(naira: number): number {
  if (!Number.isFinite(naira)) throw new RangeError("Amount must be a finite number of naira");
  return Math.round(naira * 100);
}

/** Convert kobo to whole naira (for inputs in the admin), e.g. 3500000 → 35000. */
export function koboToNaira(kobo: number): number {
  return Math.round(kobo / 100);
}

/** Sum kobo amounts safely (all integers). */
export function sumKobo(amounts: readonly number[]): number {
  return amounts.reduce((total, amount) => {
    if (!Number.isInteger(amount)) throw new RangeError("Kobo amounts must be integers");
    return total + amount;
  }, 0);
}
