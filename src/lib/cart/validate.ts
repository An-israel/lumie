"use server";

import { z } from "zod";
import { callerFingerprint, rateLimit } from "@/lib/rate-limit";
import { priceCart, type PricedCart } from "./pricing";
import { repriceCart } from "./server";

const input = z
  .array(z.object({ productId: z.uuid(), quantity: z.number().int().min(1).max(100) }))
  .max(20);

export type ValidateCartResult = { ok: true; cart: PricedCart } | { ok: false; error: string };

/**
 * Re-validate the cart on the server: current price, stock and whether each
 * product is still active, read straight from the database.
 */
export async function validateCart(lines: unknown): Promise<ValidateCartResult> {
  const parsed = input.safeParse(lines);
  if (!parsed.success) return { ok: true, cart: priceCart([], [], { bundleEnabled: false }) };

  const limit = await rateLimit(`cart:${await callerFingerprint()}`, 120, 60);
  if (!limit.allowed) return { ok: false, error: "Too many requests. Please wait a moment and try again." };

  const cart = await repriceCart(parsed.data);
  return cart ? { ok: true, cart } : { ok: false, error: "We couldn't check your cart just now. Please try again." };
}
