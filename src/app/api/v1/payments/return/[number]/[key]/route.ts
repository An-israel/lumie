import { NextResponse } from "next/server";
import { publicEnv, siteUrlConfigured } from "@/lib/env.public";

/**
 * Paystack sends the customer back here (with ?reference=… appended). This
 * marks nothing as paid: it only forwards to the thank-you page, which shows
 * the confirmed status from our database and checks with the server.
 */
export async function GET(request: Request, { params }: { params: Promise<{ number: string; key: string }> }) {
  const { number, key } = await params;
  const url = new URL(request.url);
  const reference = url.searchParams.get("reference") ?? url.searchParams.get("trxref");
  const safeNumber = /^LUM-\d{6,}$/.test(number) ? number : "";
  const safeKey = /^[0-9a-f-]{36}$/i.test(key) ? key : "";
  const target = new URL(`/order/${safeNumber}/thanks`, siteUrlConfigured ? publicEnv.siteUrl : url.origin);
  target.searchParams.set("key", safeKey);
  if (reference && /^LUM-\d{6,}-\d{1,3}$/.test(reference)) target.searchParams.set("reference", reference);
  target.searchParams.set("returned", "1");
  return NextResponse.redirect(target, 303);
}
