"use server";

import { adminAction, AdminInputError, check, text, type ActionResult } from "@/lib/admin/action";
import { kickJobs } from "@/lib/jobs/kick";
import { supabaseAdmin } from "@/lib/supabase/admin";

export async function retryDeadLetter(_state: ActionResult, form: FormData): Promise<ActionResult> {
  return adminAction("owner", async (session) => {
    const id = Number(text(form, "id"));
    if (!Number.isSafeInteger(id)) throw new AdminInputError("Unknown job.");
    check(await supabaseAdmin().rpc("admin_retry_dead_letter", { p_actor: session.userId, p_job_id: id }));
    kickJobs();
    return "Queued again.";
  });
}
