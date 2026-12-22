"use server";

import { adminAction, check, text, type ActionResult } from "@/lib/admin/action";
import { supabaseServer } from "@/lib/supabase/server";

export async function markHandled(_state: ActionResult, form: FormData): Promise<ActionResult> {
  return adminAction("staff", async () => {
    const supabase = await supabaseServer();
    const handled = form.get("handled") === "true";
    check(await supabase.from("contact_messages").update({ handled_at: handled ? new Date().toISOString() : null }).eq("id", text(form, "id")));
    return handled ? "Marked handled." : "Moved back to inbox.";
  });
}
