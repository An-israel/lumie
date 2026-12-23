import "server-only";
import { ownerSystemAlert } from "@/emails/templates";
import { loadEmailSettings, siteUrl } from "@/lib/email/data";
import { deliverEmail } from "@/lib/email/send";
import { logger } from "@/lib/logger";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { oncePer } from "./cron";

type Health = { dead_letter: number; queue_stuck: number; email_failures_1h: number; open_flags: number; last_reconcile: string | null };

/** Problems worth an email, from the database's health numbers. */
export function problemsFrom(h: Health, now = new Date()): { kind: string; title: string; detail: string }[] {
  const problems: { kind: string; title: string; detail: string }[] = [];
  if (h.dead_letter > 0)
    problems.push({ kind: "dead_letter", title: `${h.dead_letter} failed background job${h.dead_letter === 1 ? "" : "s"}`, detail: "An email or payment check gave up after 8 tries. Retry it from Admin → System." });
  if (h.queue_stuck > 0)
    problems.push({ kind: "queue_stuck", title: "Background jobs are not running", detail: `${h.queue_stuck} job(s) have waited over 15 minutes. Check the worker schedule (README, "Background worker schedule").` });
  if (h.email_failures_1h >= 3)
    problems.push({ kind: "email_failures", title: "Emails are failing", detail: `${h.email_failures_1h} emails failed or bounced in the last hour. Check Resend and Admin → System → Email log.` });
  if (h.last_reconcile && now.getTime() - new Date(h.last_reconcile).getTime() > 50 * 60 * 60 * 1000)
    problems.push({ kind: "reconcile_stale", title: "Payment reconciliation hasn't run", detail: "The daily Paystack check hasn't run for over two days. Check Vercel → Cron Jobs." });
  return problems;
}

/**
 * Checked every few minutes from the worker; emails the owner once a day per
 * kind of problem. Site-down and certificate alerts come from the external
 * uptime monitor (docs/RUNBOOK.md), since a down site can't email itself.
 */
export async function checkSystemAlerts(): Promise<void> {
  if (!(await oncePer("system-alerts", 600))) return;
  const { data, error } = await supabaseAdmin().rpc("system_health");
  if (error || !data) {
    logger.error({ err: error?.message }, "system health unavailable");
    return;
  }
  const problems = problemsFrom(data as Health);
  if (problems.length === 0) return;
  logger.warn({ problems: problems.map((p) => p.kind) }, "system alert");
  const day = new Date().toISOString().slice(0, 10);
  const settings = await loadEmailSettings();
  await deliverEmail({
    settings,
    template: "owner_system_alert",
    to: settings.ownerEmail,
    dedupeKey: `email:system_alert:${problems.map((p) => p.kind).sort().join("+")}:${day}`,
    build: () => ownerSystemAlert(settings, { problems, adminUrl: `${siteUrl()}/admin/system` }),
  }).catch((err: Error) => logger.error({ err: err.message }, "system alert email failed"));
}
