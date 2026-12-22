import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Resend signs webhooks the Svix way: base64 HMAC SHA-256, keyed with the
 * base64 part of the "whsec_…" secret, over "<svix-id>.<svix-timestamp>.<raw
 * body>". The svix-signature header holds one or more "v1,<signature>"
 * entries. Timestamps more than 5 minutes off are rejected (replays).
 */
export function signResendWebhook(secret: string, id: string, timestamp: string, body: string): string {
  const key = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
  return createHmac("sha256", key).update(`${id}.${timestamp}.${body}`).digest("base64");
}

export function isValidResendWebhook(
  secret: string | undefined,
  headers: { id: string | null; timestamp: string | null; signature: string | null },
  body: string,
  nowSeconds = Math.floor(Date.now() / 1000),
): boolean {
  const { id, timestamp, signature } = headers;
  if (!secret || !id || !timestamp || !signature) return false;
  const sent = Number(timestamp);
  if (!Number.isFinite(sent) || Math.abs(nowSeconds - sent) > 300) return false;
  const expected = Buffer.from(signResendWebhook(secret, id, timestamp, body));
  return signature.split(" ").some((entry) => {
    const [version, value] = entry.split(",");
    if (version !== "v1" || !value) return false;
    const given = Buffer.from(value);
    return given.length === expected.length && timingSafeEqual(given, expected);
  });
}
