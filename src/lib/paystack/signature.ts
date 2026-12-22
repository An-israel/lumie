import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Paystack signs each webhook with HMAC SHA-512 of the raw request body,
 * keyed with the secret key, sent hex-encoded in `x-paystack-signature`.
 * Compare in constant time against the raw body exactly as received.
 */
export function signPaystackBody(rawBody: string, secretKey: string): string {
  return createHmac("sha512", secretKey).update(rawBody, "utf8").digest("hex");
}

export function isValidPaystackSignature(rawBody: string, signature: string | null, secretKey: string | undefined): boolean {
  if (!signature || !secretKey) return false;
  const expected = Buffer.from(signPaystackBody(rawBody, secretKey), "hex");
  const given = /^[0-9a-f]+$/i.test(signature) ? Buffer.from(signature, "hex") : Buffer.alloc(0);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/**
 * Paystack's published webhook source addresses. [CONFIRM against
 * Paystack's docs before relying on it.] Only enforced when
 * PAYSTACK_WEBHOOK_IP_ALLOWLIST=on, because the signature is the real check
 * and a wrong list would silently drop payments.
 */
export const PAYSTACK_WEBHOOK_IPS = ["52.31.139.75", "52.49.173.169", "52.214.14.220"] as const;
