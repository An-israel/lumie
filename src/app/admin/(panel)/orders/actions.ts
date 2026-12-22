"use server";

import { updateTag } from "next/cache";
import { adminAction, AdminInputError, check, intField, nairaField, text, type ActionResult } from "@/lib/admin/action";
import { kickJobs } from "@/lib/jobs/kick";
import { ORDER_STATUSES, type OrderStatus } from "@/lib/orders/status";
import { normaliseNigerianPhone } from "@/lib/phone";
import { supabaseAdmin } from "@/lib/supabase/admin";

// Order actions run through admin_* database functions with the verified
// actor id; the database checks the role again and writes the audit log.

export async function transitionOrder(_state: ActionResult, form: FormData): Promise<ActionResult> {
  return adminAction("staff", async (session) => {
    const to = text(form, "to") as OrderStatus;
    if (!ORDER_STATUSES.includes(to)) throw new AdminInputError("Unknown status.");
    const note = text(form, "note", 500);
    if (to.startsWith("cancelled") && !note) throw new AdminInputError("Please give a reason for cancelling.");
    check(await supabaseAdmin().rpc("admin_transition_order", {
      p_actor: session.userId, p_order_id: text(form, "order_id"), p_to: to,
      p_expected_version: intField(form, "version", { min: 1 }), p_note: note || null,
    }));
    if (to.startsWith("cancelled")) updateTag("products"); // stock released
    if (to === "delivered") updateTag("products"); // stock deducted
    kickJobs(); // customer email
    return "Status updated.";
  });
}

export async function assignRider(_state: ActionResult, form: FormData): Promise<ActionResult> {
  return adminAction("staff", async (session) => {
    const phoneRaw = text(form, "rider_phone", 30);
    const phone = phoneRaw ? normaliseNigerianPhone(phoneRaw) : null;
    if (phoneRaw && !phone) throw new AdminInputError("Enter the rider's Nigerian phone number.");
    check(await supabaseAdmin().rpc("admin_assign_rider", {
      p_actor: session.userId, p_order_id: text(form, "order_id"), p_rider_name: text(form, "rider_name", 80),
      p_rider_phone: phone, p_expected_version: intField(form, "version", { min: 1 }),
    }));
    return "Rider saved.";
  });
}

export async function recordCod(_state: ActionResult, form: FormData): Promise<ActionResult> {
  return adminAction("staff", async (session) => {
    const method = text(form, "method");
    if (method !== "cash" && method !== "transfer") throw new AdminInputError("Choose cash or transfer.");
    check(await supabaseAdmin().rpc("admin_record_cod", {
      p_actor: session.userId, p_order_id: text(form, "order_id"), p_amount_kobo: nairaField(form, "amount"), p_method: method,
    }));
    return "Collection recorded.";
  });
}

export async function setUnlistedFee(_state: ActionResult, form: FormData): Promise<ActionResult> {
  return adminAction("owner", async (session) => {
    check(await supabaseAdmin().rpc("admin_set_unlisted_fee", {
      p_actor: session.userId, p_order_id: text(form, "order_id"), p_fee_kobo: nairaField(form, "fee"),
    }));
    return "Fee set. The order is ready to confirm.";
  });
}

export async function recordRefund(_state: ActionResult, form: FormData): Promise<ActionResult> {
  return adminAction("owner", async (session) => {
    check(await supabaseAdmin().rpc("admin_record_refund", {
      p_actor: session.userId, p_order_id: text(form, "order_id"), p_amount_kobo: nairaField(form, "amount"),
      p_reason: text(form, "reason", 500), p_reference: text(form, "reference", 100) || null,
    }));
    return "Refund recorded.";
  });
}
