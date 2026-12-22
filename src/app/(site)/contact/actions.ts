"use server";

import { z } from "zod";
import { kickJobs } from "@/lib/jobs/kick";
import { logger } from "@/lib/logger";
import { normaliseNigerianPhone } from "@/lib/phone";
import { callerFingerprint, rateLimit } from "@/lib/rate-limit";
import { supabaseAdmin } from "@/lib/supabase/admin";

export type ContactState = {
  status: "idle" | "sent" | "error";
  message?: string;
  fieldErrors?: Partial<Record<"name" | "phone" | "email" | "message", string>>;
};

const schema = z.object({
  name: z.string().trim().min(2, "Please enter your name.").max(120),
  phone: z.string().trim().max(30).optional().default(""),
  email: z.union([z.literal(""), z.email("Please enter a valid email address.")]).optional().default(""),
  message: z.string().trim().min(5, "Please write a short message.").max(3000),
  website: z.string().max(0).optional().default(""), // honeypot: real people leave it empty
  startedAt: z.preprocess((value) => (value === "" ? undefined : value), z.coerce.number().optional()),
});

export async function sendContactMessage(_previous: ContactState, formData: FormData): Promise<ContactState> {
  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    const fieldErrors: ContactState["fieldErrors"] = {};
    for (const issue of parsed.error.issues) {
      const field = issue.path[0];
      if (field === "website") {
        logger.info({ reason: "honeypot" }, "contact message dropped as spam");
        return { status: "sent" }; // bot: pretend success, store nothing
      }
      if (field === "name" || field === "phone" || field === "email" || field === "message") fieldErrors[field] ??= issue.message;
    }
    return { status: "error", message: "Please check the form.", fieldErrors };
  }

  const input = parsed.data;
  // Submitted faster than a person can type: treat as a bot.
  if (input.startedAt && Date.now() - input.startedAt < 2500) {
    logger.info({ reason: "too_fast", elapsedMs: Date.now() - input.startedAt }, "contact message dropped as spam");
    return { status: "sent" };
  }

  const phone = input.phone ? normaliseNigerianPhone(input.phone) : null;
  if (input.phone && !phone) {
    return { status: "error", message: "Please check the form.", fieldErrors: { phone: "Please enter a Nigerian phone number." } };
  }
  if (!phone && !input.email) {
    return { status: "error", message: "Please add a phone number or email so we can reply.", fieldErrors: { phone: "Add a phone number or email." } };
  }

  const limit = await rateLimit(`contact:${await callerFingerprint()}`, 5, 3600);
  if (!limit.allowed) {
    return { status: "error", message: "Too many messages. Please try again later or chat with us on WhatsApp." };
  }

  const db = supabaseAdmin();
  const { data, error } = await db
    .from("contact_messages")
    .insert({ name: input.name, phone, email: input.email || null, message: input.message })
    .select("id")
    .single();
  if (error) {
    logger.error({ err: error.message }, "contact message insert failed");
    return { status: "error", message: "Sorry, your message didn't send. Please chat with us on WhatsApp." };
  }

  // The owner email is sent from the queue, never inline.
  const { error: queueError } = await db.rpc("enqueue_job", {
    p_type: "email.contact_message",
    p_payload: { message_id: data.id },
    p_dedupe_key: `contact:${data.id}`,
  });
  if (queueError) logger.error({ err: queueError.message }, "contact email job not queued");
  else kickJobs();

  return { status: "sent" };
}
