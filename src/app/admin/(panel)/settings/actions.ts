"use server";

import { z } from "zod";
import { adminAction, AdminInputError, check, intField, text, type ActionResult } from "@/lib/admin/action";
import { saveSettings } from "@/lib/admin/settings";
import { paystackConfigured } from "@/lib/paystack/client";
import { normaliseNigerianPhone } from "@/lib/phone";
import { supabaseServer } from "@/lib/supabase/server";

const email = (value: string, label: string) => {
  if (!value) return null;
  if (!z.email().safeParse(value).success) throw new AdminInputError(`${label}: enter a valid email address.`);
  return value.toLowerCase();
};

export async function saveBusiness(_state: ActionResult, form: FormData): Promise<ActionResult> {
  return adminAction("owner", async (_session, ctx) => {
    const name = text(form, "business_name", 80);
    if (name.length < 2) throw new AdminInputError("Enter the business name.");
    const whatsappRaw = text(form, "whatsapp_number", 30);
    const whatsapp = whatsappRaw ? normaliseNigerianPhone(whatsappRaw) : null;
    if (whatsappRaw && !whatsapp) throw new AdminInputError("WhatsApp: enter a Nigerian number, e.g. 0803 000 0000.");
    // Sender may be "Lumie <orders@domain>" or a bare address.
    const senderRaw = text(form, "email_sender", 160);
    const senderAddress = senderRaw.match(/<([^>]+)>$/)?.[1] ?? senderRaw;
    if (senderRaw) email(senderAddress, "Email sender");
    await saveSettings(ctx, {
      business_name: name,
      whatsapp_number: whatsapp,
      business_email: email(text(form, "business_email", 160), "Business email"),
      contact_hours: text(form, "contact_hours", 120) || null,
      email_sender: senderRaw || null,
      owner_alert_email: email(text(form, "owner_alert_email", 160), "Owner alert email"),
    });
    return "Business details saved.";
  });
}

export async function saveIntegrations(_state: ActionResult, form: FormData): Promise<ActionResult> {
  return adminAction("owner", async (_session, ctx) => {
    const pk = text(form, "paystack_public_key", 80);
    if (pk && !/^pk_(test|live)_[A-Za-z0-9]+$/.test(pk)) throw new AdminInputError("Paystack public key starts with pk_test_ or pk_live_. Never paste the secret key here.");
    const expiry = intField(form, "payment_expiry_minutes", { min: 10, max: 180 });
    if (expiry == null) throw new AdminInputError("Enter the payment time limit in minutes.");
    await saveSettings(ctx, { paystack_public_key: pk || null, payment_expiry_minutes: expiry });
    return "Saved.";
  });
}

export async function saveTracking(_state: ActionResult, form: FormData): Promise<ActionResult> {
  return adminAction("owner", async (_session, ctx) => {
    const meta = text(form, "meta_pixel_id", 30);
    const tiktok = text(form, "tiktok_pixel_id", 40);
    const metaTest = text(form, "meta_test_event_code", 40);
    const tiktokTest = text(form, "tiktok_test_event_code", 40);
    const cod = text(form, "cod_purchase_event", 20);
    if (meta && !/^\d{10,20}$/.test(meta)) throw new AdminInputError("Meta Pixel ID is a number of 10–20 digits.");
    if (tiktok && !/^[A-Z0-9]{10,30}$/i.test(tiktok)) throw new AdminInputError("TikTok Pixel ID is letters and numbers.");
    for (const code of [metaTest, tiktokTest]) {
      if (code && !/^[A-Za-z0-9_-]{3,40}$/.test(code)) throw new AdminInputError("A test event code is letters and numbers, as shown in Events Manager.");
    }
    if (cod && cod !== "created" && cod !== "delivered") throw new AdminInputError("Choose when a pay-on-delivery order counts as a purchase.");
    await saveSettings(ctx, {
      meta_pixel_id: meta || null,
      tiktok_pixel_id: tiktok || null,
      meta_test_event_code: metaTest || null,
      tiktok_test_event_code: tiktokTest || null,
      cod_purchase_event: cod || null,
    });
    return "Tracking settings saved.";
  });
}

const LOCKED_FLAGS = new Set(["paystack_refund_api"]); // not built; needs your go-ahead first

export async function saveFlag(_state: ActionResult, form: FormData): Promise<ActionResult> {
  return adminAction("owner", async () => {
    const key = text(form, "key", 60);
    const enabled = form.get("enabled") === "true";
    if (key === "cod_enabled") throw new AdminInputError("Pay on delivery is switched off. Every order is paid online.");
    if (LOCKED_FLAGS.has(key) && enabled) throw new AdminInputError("This isn't built yet. Ask for it to be added first.");
    if (key === "paystack_enabled" && enabled && !paystackConfigured()) throw new AdminInputError("Add the Paystack secret key to the server settings (Vercel) first.");
    const supabase = await supabaseServer();
    const rows = check(await supabase.from("feature_flags").update({ enabled }).eq("key", key).select("key"));
    if (!rows?.length) throw new AdminInputError("Unknown switch.");
    return enabled ? "Switched on." : "Switched off.";
  });
}
