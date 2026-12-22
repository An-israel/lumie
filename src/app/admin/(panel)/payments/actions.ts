"use server";

import { adminAction, check, text, type ActionResult } from "@/lib/admin/action";
import { supabaseAdmin } from "@/lib/supabase/admin";

export async function resolveFlag(_state: ActionResult, form: FormData): Promise<ActionResult> {
  return adminAction("owner", async (session) => {
    check(await supabaseAdmin().rpc("admin_resolve_flag", { p_actor: session.userId, p_flag_id: text(form, "id"), p_note: text(form, "note", 500) || null }));
    return "Marked resolved.";
  });
}
