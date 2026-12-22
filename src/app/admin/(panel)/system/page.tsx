import type { Metadata } from "next";
import { ActionForm } from "@/components/admin/action-form";
import { Card, OwnerOnly, PageTitle, Stat, smallButton, formatWhen } from "@/components/admin/ui";
import { requireOwnerPage } from "@/lib/admin/session";
import { resendConfigured } from "@/lib/email/resend";
import { isPaystackTestMode } from "@/lib/env";
import { dependencyChecks } from "@/lib/health/checks";
import { paystackConfigured } from "@/lib/paystack/client";
import { supabaseServer } from "@/lib/supabase/server";
import { retryDeadLetter } from "./actions";

export const metadata: Metadata = { title: "System" };

type Queue = { queued: number; running: number; oldest_queued: string | null; oldest_wait_seconds: number; dead_letter: number; emails_failed_24h: number; emails_sent_24h: number };

export default async function SystemPage() {
  if (!(await requireOwnerPage())) return <OwnerOnly />;
  const supabase = await supabaseServer();
  const [checks, { data: queue }, { data: dead }, { data: emails }] = await Promise.all([
    dependencyChecks(),
    supabase.rpc("admin_queue_stats"),
    supabase.from("dead_letter_jobs").select("*").order("failed_at", { ascending: false }).limit(50),
    supabase.from("email_log").select("id, template, to_address, status, error, created_at, order_id").order("created_at", { ascending: false }).limit(50),
  ]);
  const q = (queue ?? {}) as Partial<Queue>;
  const ok = (v: boolean) => (v ? "OK" : "Not working");
  const stale = (q.oldest_wait_seconds ?? 0) > 600;
  return (
    <div className="space-y-4">
      <PageTitle>System</PageTitle>
      {isPaystackTestMode() && <p className="rounded-xl bg-glow p-3 font-bold">TEST MODE: Paystack test keys are in use. No real money moves.</p>}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Database" value={`${ok(checks.database.ok)} · ${checks.database.latencyMs} ms`} tone={checks.database.ok ? undefined : "warn"} />
        <Stat label="File storage" value={`${ok(checks.storage.ok)} · ${checks.storage.latencyMs} ms`} tone={checks.storage.ok ? undefined : "warn"} />
        <Stat label="Paystack" value={paystackConfigured() ? (isPaystackTestMode() ? "Test keys" : "Live keys") : "No key"} tone={paystackConfigured() ? undefined : "warn"} />
        <Stat label="Email (Resend)" value={resendConfigured() ? "Key set" : "No key"} tone={resendConfigured() ? undefined : "warn"} />
        <Stat label="Jobs waiting" value={q.queued ?? "—"} tone={stale ? "warn" : undefined} />
        <Stat label="Failed jobs" value={q.dead_letter ?? "—"} tone={q.dead_letter ? "warn" : undefined} />
        <Stat label="Emails sent (24 h)" value={q.emails_sent_24h ?? "—"} />
        <Stat label="Emails failed (24 h)" value={q.emails_failed_24h ?? "—"} tone={q.emails_failed_24h ? "warn" : undefined} />
      </div>
      {stale && <p role="alert" className="rounded-xl bg-white p-3 font-semibold">The oldest job has waited over 10 minutes ({formatWhen(q.oldest_queued)}). Check the background worker schedule (README).</p>}

      <Card title="Failed jobs">
        {(dead ?? []).length === 0 ? <p className="text-muted">None.</p> : (
          <ul className="space-y-3">
            {(dead ?? []).map((j) => (
              <li key={j.id} className="rounded-lg bg-mist p-3">
                <p className="font-semibold">{j.type} · {j.attempts} attempts · {formatWhen(j.failed_at)}</p>
                <p className="break-words font-mono text-xs">{j.last_error}</p>
                <p className="break-words font-mono text-xs text-muted">{JSON.stringify(j.payload)}</p>
                <ActionForm action={retryDeadLetter} submitLabel="Retry" submitClassName={`${smallButton} mt-2`}>
                  <input type="hidden" name="id" value={j.id} />
                </ActionForm>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card title="Email log (latest 50)">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[36rem] text-left text-sm">
            <thead><tr className="border-b-2 border-night"><th className="p-2">Email</th><th className="p-2">To</th><th className="p-2">Status</th><th className="p-2">When</th></tr></thead>
            <tbody>
              {(emails ?? []).map((e) => (
                <tr key={e.id} className="border-b border-mist">
                  <td className="p-2">{e.template.replace(/_/g, " ")}</td>
                  <td className="p-2">{e.to_address}</td>
                  <td className="p-2">{e.status}{e.error ? <span className="block text-xs text-muted">{e.error.slice(0, 120)}</span> : null}</td>
                  <td className="p-2">{formatWhen(e.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
