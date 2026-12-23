"use server";

import { adminAction, AdminInputError, check, intField, text, type ActionResult } from "@/lib/admin/action";
import { saveSettings } from "@/lib/admin/settings";
import { publicEnv } from "@/lib/env.public";
import { supabaseServer } from "@/lib/supabase/server";

const mediaUrl = (value: string) => {
  if (!value) return null;
  if (!value.startsWith(`${publicEnv.supabaseUrl}/storage/v1/object/public/media/`)) throw new AdminInputError("Upload files here.");
  return value;
};

function slideList(raw: string): string[] {
  let list: unknown;
  try { list = JSON.parse(raw || "[]"); } catch { throw new AdminInputError("Photos couldn't be read. Reload and try again."); }
  if (!Array.isArray(list) || list.length > 6) throw new AdminInputError("Up to 6 slideshow photos.");
  return list.map((url) => mediaUrl(String(url)) ?? "").filter(Boolean);
}

export async function saveHome(_state: ActionResult, form: FormData): Promise<ActionResult> {
  return adminAction("owner", async (_session, ctx) => {
    await saveSettings(ctx, {
      announcement: text(form, "announcement", 160) || null,
      home_delivery_line: text(form, "home_delivery_line", 160) || null,
      hero_headline: text(form, "hero_headline", 40) || null,
      hero_headline_accent: text(form, "hero_headline_accent", 40) || null,
      hero_subline: text(form, "hero_subline", 220) || null,
      hero_slides: slideList(text(form, "hero_slides", 5000)),
      hero_video_mp4: mediaUrl(text(form, "hero_video_mp4")),
      hero_video_webm: mediaUrl(text(form, "hero_video_webm")),
      hero_poster: mediaUrl(text(form, "hero_poster")),
    });
    return "Home page saved.";
  });
}

/**
 * Launch date (owner): pre-orders until midnight Lagos time that day. At that
 * moment the database makes each product's launch price its price and ends
 * the pre-order. Blank ends the pre-order now without changing any price.
 */
export async function saveLaunch(_state: ActionResult, form: FormData): Promise<ActionResult> {
  return adminAction("owner", async (_session, ctx) => {
    const date = text(form, "launch_date", 10);
    if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new AdminInputError("Choose a date.");
    await saveSettings(ctx, { launch_at: date ? `${date}T00:00:00+01:00` : null });
    ctx.expire("products");
    return date ? `Launch date saved: pre-orders until ${date}.` : "Pre-order ended. Prices stay as they are.";
  });
}

export async function savePage(_state: ActionResult, form: FormData): Promise<ActionResult> {
  return adminAction("owner", async (_session, ctx) => {
    const slug = text(form, "slug");
    const title = text(form, "title", 120);
    if (title.length < 2) throw new AdminInputError("Enter a title.");
    const supabase = await supabaseServer();
    const rows = check(
      await supabase.from("pages").update({
        title, body: text(form, "body", 30_000), is_draft: form.get("is_draft") === "on", is_published: form.get("is_published") === "on",
      }).eq("slug", slug).eq("version", intField(form, "version", { min: 1 }) ?? -1).select("slug"),
    );
    if (!rows?.length) throw new AdminInputError("Someone else edited this page. Reload to see the latest version.");
    ctx.expire(`page:${slug}`);
    return "Page saved.";
  });
}

export async function saveFaq(_state: ActionResult, form: FormData): Promise<ActionResult> {
  return adminAction("owner", async (_session, ctx) => {
    const question = text(form, "question", 200);
    const answer = text(form, "answer", 5000);
    if (question.length < 5 || answer.length < 2) throw new AdminInputError("Enter a question and an answer.");
    const fields = {
      question, answer, sort_order: intField(form, "sort_order", { min: 0, max: 10_000 }) ?? 0,
      is_published: form.get("is_published") === "on", show_on_product: form.get("show_on_product") === "on",
    };
    const supabase = await supabaseServer();
    const id = text(form, "id");
    if (id) {
      const rows = check(await supabase.from("faqs").update(fields).eq("id", id).eq("version", intField(form, "version", { min: 1 }) ?? -1).select("id"));
      if (!rows?.length) throw new AdminInputError("Someone else edited this question. Reload to see the latest version.");
    } else {
      check(await supabase.from("faqs").insert(fields));
    }
    ctx.expire("faqs");
    return id ? "Question saved." : "Question added.";
  });
}

export async function deleteFaq(_state: ActionResult, form: FormData): Promise<ActionResult> {
  return adminAction("owner", async (_session, ctx) => {
    const supabase = await supabaseServer();
    check(await supabase.from("faqs").delete().eq("id", text(form, "id")));
    ctx.expire("faqs");
    return "Question deleted.";
  });
}
