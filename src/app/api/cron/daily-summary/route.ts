import { connection } from "next/server";
import { ownerDailySummary } from "@/emails/templates";
import { loadEmailSettings, siteUrl } from "@/lib/email/data";
import { deliverEmail } from "@/lib/email/send";
import { hasCronSecret } from "@/lib/server-auth";
import { supabaseAdmin } from "@/lib/supabase/admin";

/** Lagos is UTC+1 all year (no daylight saving). */
function lagosYesterday(now = new Date()) {
  const lagosNow = new Date(now.getTime() + 60 * 60 * 1000);
  const end = new Date(Date.UTC(lagosNow.getUTCFullYear(), lagosNow.getUTCMonth(), lagosNow.getUTCDate()) - 60 * 60 * 1000);
  const start = new Date(end.getTime() - 24 * 60 * 60 * 1000);
  const label = new Date(start.getTime() + 60 * 60 * 1000).toISOString().slice(0, 10);
  return { start: start.toISOString(), end: end.toISOString(), label };
}

/** Morning summary for the owner (Vercel Cron). Off unless daily_summary_email is on. */
export async function GET(request: Request) {
  await connection();
  if (!hasCronSecret(request)) return Response.json({ error: "unauthorized" }, { status: 401 });
  const db = supabaseAdmin();
  const { data: flag } = await db.from("feature_flags").select("enabled").eq("key", "daily_summary_email").maybeSingle();
  if (!flag?.enabled) return Response.json({ ok: true, skipped: "daily_summary_email is off" });

  const day = lagosYesterday();
  const [orders, paid, cash, pendingConfirmation, pendingFee] = await Promise.all([
    db.from("orders").select("id", { count: "exact", head: true }).gte("created_at", day.start).lt("created_at", day.end).neq("status", "awaiting_payment"),
    db.from("payments").select("amount_kobo").eq("status", "success").gte("paid_at", day.start).lt("paid_at", day.end),
    db.from("cod_collections").select("amount_kobo").gte("collected_at", day.start).lt("collected_at", day.end),
    db.from("orders").select("id", { count: "exact", head: true }).eq("status", "pending_confirmation"),
    db.from("orders").select("id", { count: "exact", head: true }).eq("status", "pending_fee"),
  ]);
  const sum = (rows: { amount_kobo: number }[] | null) => (rows ?? []).reduce((total, row) => total + row.amount_kobo, 0);
  const settings = await loadEmailSettings();
  const result = await deliverEmail({
    settings,
    template: "owner_daily_summary",
    to: settings.ownerEmail,
    dedupeKey: `email:daily_summary:${day.label}`,
    build: () =>
      ownerDailySummary(settings, {
        date: day.label,
        orders: orders.count ?? 0,
        revenueKobo: sum(paid.data) + sum(cash.data),
        pendingConfirmation: pendingConfirmation.count ?? 0,
        pendingFee: pendingFee.count ?? 0,
        adminUrl: `${siteUrl()}/admin`,
      }),
  });
  return Response.json({ ok: true, result });
}
