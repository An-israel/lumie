"use server";

import { z } from "zod";
import { adminAction, AdminInputError, check, text, type ActionResult } from "@/lib/admin/action";
import { siteUrl } from "@/lib/email/data";
import { supabaseAdmin } from "@/lib/supabase/admin";

const role = (value: string) => {
  if (value !== "owner" && value !== "staff") throw new AdminInputError("Choose a role.");
  return value;
};

export async function inviteStaff(_state: ActionResult, form: FormData): Promise<ActionResult> {
  return adminAction("owner", async (session) => {
    const email = text(form, "email", 200).toLowerCase();
    if (!z.email().safeParse(email).success) throw new AdminInputError("Enter their email address.");
    const name = text(form, "full_name", 120);
    const admin = supabaseAdmin();
    const { data, error } = await admin.auth.admin.inviteUserByEmail(email, { redirectTo: `${siteUrl()}/admin/set-password` });
    if (error) {
      if (error.code === "email_exists" || /already/i.test(error.message)) throw new AdminInputError("That email already has an account.");
      throw new Error(error.message);
    }
    check(await admin.rpc("admin_upsert_profile", { p_actor: session.userId, p_user_id: data.user.id, p_full_name: name, p_role: role(text(form, "role")), p_active: true }));
    return `Invitation sent to ${email}.`;
  });
}

export async function updateStaff(_state: ActionResult, form: FormData): Promise<ActionResult> {
  return adminAction("owner", async (session) => {
    const userId = text(form, "user_id");
    const active = form.get("is_active") === "true";
    if (userId === session.userId && !active) throw new AdminInputError("You can't deactivate yourself.");
    const admin = supabaseAdmin();
    check(await admin.rpc("admin_upsert_profile", {
      p_actor: session.userId, p_user_id: userId, p_full_name: text(form, "full_name", 120), p_role: role(text(form, "role")), p_active: active,
    }));
    // Deactivated accounts are also blocked from signing in at all.
    const { error } = await admin.auth.admin.updateUserById(userId, { ban_duration: active ? "none" : "876000h" });
    if (error) throw new Error(error.message);
    return active ? "Saved." : "Deactivated. They can no longer sign in.";
  });
}
