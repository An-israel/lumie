"use server";

import { z } from "zod";
import { customerStage, type OrderStatus } from "@/lib/orders/status";
import { normaliseNigerianPhone } from "@/lib/phone";
import { callerFingerprint, rateLimit } from "@/lib/rate-limit";
import { supabaseAdmin } from "@/lib/supabase/admin";

export type TrackState =
  | { status: "idle" }
  | { status: "error"; message: string }
  | {
      status: "found";
      number: string;
      stage: ReturnType<typeof customerStage>;
      awaitingPayment: boolean;
      events: { stage: ReturnType<typeof customerStage>; at: string }[];
    };

const NOT_FOUND = "No order matches that order number and phone number. Check both and try again.";

export async function trackOrder(_previous: TrackState, formData: FormData): Promise<TrackState> {
  const number = z.string().trim().toUpperCase().regex(/^LUM-\d{6,}$/).safeParse(formData.get("number"));
  const phone = normaliseNigerianPhone(String(formData.get("phone") ?? ""));
  if (!number.success || !phone) {
    return { status: "error", message: "Enter your order number (e.g. LUM-000123) and the phone number you ordered with." };
  }

  // Limit per visitor and per order number, so numbers can't be probed.
  const [byCaller, byOrder] = await Promise.all([
    rateLimit(`track:${await callerFingerprint()}`, 10, 60),
    rateLimit(`track-order:${number.data}`, 20, 3600),
  ]);
  if (!byCaller.allowed || !byOrder.allowed) {
    return { status: "error", message: "Too many attempts. Please wait a few minutes or chat with us on WhatsApp." };
  }

  const { data, error } = await supabaseAdmin().rpc("track_order", { p_number: number.data, p_phone: phone });
  if (error || !data) return { status: "error", message: NOT_FOUND };

  const result = data as { number: string; status: OrderStatus; events: { to_status: OrderStatus; at: string }[] };
  // Only customer-facing stages leave the server: no names, addresses or notes.
  const events: { stage: ReturnType<typeof customerStage>; at: string }[] = [];
  for (const event of result.events) {
    const stage = customerStage(event.to_status);
    if (events.at(-1)?.stage !== stage) events.push({ stage, at: event.at });
  }
  return {
    status: "found",
    number: result.number,
    stage: customerStage(result.status),
    awaitingPayment: result.status === "awaiting_payment",
    events,
  };
}
