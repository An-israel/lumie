import "server-only";
import { createHash } from "node:crypto";

// Customer details are normalised and SHA-256 hashed before they leave our
// server, as Meta and TikTok require. The raw values are never sent.

const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

export function hashEmail(email: string | null | undefined): string | null {
  const value = email?.trim().toLowerCase();
  return value ? sha256(value) : null;
}

/** Meta: digits only, with country code, no "+" (2348030000000). */
export function hashPhoneForMeta(e164: string | null | undefined): string | null {
  const digits = e164?.replace(/\D/g, "");
  return digits ? sha256(digits) : null;
}

/** TikTok: E.164 with "+" (+2348030000000). */
export function hashPhoneForTikTok(e164: string | null | undefined): string | null {
  const digits = e164?.replace(/\D/g, "");
  return digits ? sha256(`+${digits}`) : null;
}

export function hashId(value: string): string {
  return sha256(value);
}
