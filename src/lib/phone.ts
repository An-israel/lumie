// Nigerian phone numbers are stored as +234 followed by 10 digits.

const MOBILE_PREFIX = /^[789]\d{9}$/;

/**
 * Normalise a Nigerian mobile number to +234XXXXXXXXXX.
 * Accepts 0803…, 803…, 234803…, +234 803 …, with spaces, dashes, dots or brackets.
 * Returns null when it is not a valid Nigerian mobile number.
 */
export function normaliseNigerianPhone(input: string): string | null {
  const digits = input.replace(/[\s\-().]/g, "").replace(/^\+/, "");
  if (!/^\d+$/.test(digits)) return null;

  let national: string;
  if (digits.startsWith("234")) national = digits.slice(3);
  else if (digits.startsWith("0")) national = digits.slice(1);
  else national = digits;

  // Some people type +2340803…; drop that redundant trunk zero.
  if (national.length === 11 && national.startsWith("0")) national = national.slice(1);

  return MOBILE_PREFIX.test(national) ? `+234${national}` : null;
}

/** Digits only, for wa.me links: +2348031234567 → 2348031234567 */
export function toWhatsAppDigits(e164: string): string {
  return e164.replace(/^\+/, "");
}

/** Readable form for display: +2348031234567 → 0803 123 4567 */
export function formatNigerianPhone(e164: string): string {
  const national = e164.replace(/^\+234/, "0");
  return national.length === 11
    ? `${national.slice(0, 4)} ${national.slice(4, 7)} ${national.slice(7)}`
    : e164;
}
