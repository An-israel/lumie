"use server";

import { z } from "zod";
import { normaliseNigerianPhone } from "@/lib/phone";
import { callerFingerprint, rateLimit } from "@/lib/rate-limit";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { startPayment, type StartPaymentResult } from "./service";

const NUMBER = z.string().trim().toUpperCase().regex(/^LUM-\d{6,}$/);

async function limited(): Promise<StartPaymentResult | null> {
  const limit = await rateLimit(`pay:${await callerFingerprint()}`, 10, 600);
  return limit.allowed ? null : { ok: false, reason: "unavailable", message: "Too many attempts. Please wait a few minutes or chat with us on WhatsApp." };
}

/** Retry payment from the thank-you page (order number + secret key). */
export async function retryPaymentWithKey(number: string, key: string): Promise<StartPaymentResult> {
  const blocked = await limited();
  if (blocked) return blocked;
  const parsedNumber = NUMBER.safeParse(number);
  if (!parsedNumber.success || !z.uuid().safeParse(key).success) return { ok: false, reason: "not_payable", message: "We couldn't find this order." };
  const { data } = await supabaseAdmin().from("orders").select("id").eq("number", parsedNumber.data).eq("access_token", key).maybeSingle();
  if (!data) return { ok: false, reason: "not_payable", message: "We couldn't find this order." };
  return startPayment(data.id);
}

/** Retry payment from the track page (order number + phone). */
export async function retryPaymentWithPhone(number: string, phone: string): Promise<StartPaymentResult> {
  const blocked = await limited();
  if (blocked) return blocked;
  const parsedNumber = NUMBER.safeParse(number);
  const normalised = normaliseNigerianPhone(phone);
  if (!parsedNumber.success || !normalised) return { ok: false, reason: "not_payable", message: "We couldn't find this order." };
  const { data } = await supabaseAdmin().from("orders").select("id").eq("number", parsedNumber.data).eq("phone", normalised).maybeSingle();
  if (!data) return { ok: false, reason: "not_payable", message: "We couldn't find this order." };
  return startPayment(data.id);
}
