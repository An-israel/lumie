import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm } from "@/components/admin/action-form";
import { Card, Field, inputClass, PageTitle, Pager, smallButton, formatWhen } from "@/components/admin/ui";
import { requireStaff } from "@/lib/admin/session";
import { formatNaira } from "@/lib/money";
import { supabaseServer } from "@/lib/supabase/server";
import { resolveFlag } from "./actions";

export const metadata: Metadata = { title: "Payments" };
const PAGE_SIZE = 30;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

const FLAG_HELP: Record<string, string> = {
  paid_after_expiry: "Paid after the order had expired. Contact the customer: deliver (if stock allows) or refund.",
  duplicate_payment: "Customer paid twice. Refund the extra payment.",
  amount_mismatch: "Paystack amount differs from the order total.",
  unknown_reference: "A Paystack payment with no matching order.",
  cod_amount_mismatch: "Cash recorded differs from the order total.",
};

export default async function PaymentsPage({ searchParams }: PageProps<"/admin/payments">) {
  const session = await requireStaff();
  const q = await searchParams;
  const status = one(q.status);
  const page = Math.max(1, Number(one(q.page)) || 1);
  const supabase = await supabaseServer();
  let query = supabase.from("payments").select("reference, amount_kobo, status, channel, paid_at, created_at, order_id, orders(number)");
  if (["initialized", "success", "failed", "abandoned"].includes(status)) query = query.eq("status", status);
  const [{ data: payments }, { data: flags }, { data: refunds }] = await Promise.all([
    query.order("created_at", { ascending: false }).range((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    supabase.from("reconciliation_flags").select("id, kind, reference, order_id, details, created_at, orders(number)").is("resolved_at", null).order("created_at", { ascending: false }).limit(100),
    supabase.from("refunds").select("amount_kobo, reason, paystack_refund_reference, created_at, order_id, orders(number)").order("created_at", { ascending: false }).limit(20),
  ]);
  const rows = payments ?? [];
  const num = (o: unknown) => (o as { number?: string } | null)?.number ?? "—";

  return (
    <div className="space-y-4">
      <PageTitle actions={<a href={`/admin/export/payments${status ? `?status=${status}` : ""}`} className={`${smallButton} inline-flex items-center no-underline`} download>Download CSV</a>}>
        Payments
      </PageTitle>

      <Card title={<span id="flags">Reconciliation flags ({(flags ?? []).length} open)</span>}>
        {(flags ?? []).length === 0 ? <p className="text-muted">Nothing to check.</p> : (
          <ul className="space-y-3">
            {(flags ?? []).map((f) => (
              <li key={f.id} className="rounded-lg border-l-4 border-glow bg-mist p-3">
                <p className="font-semibold">{f.kind.replace(/_/g, " ")}{f.order_id ? <> · <Link href={`/admin/orders/${f.order_id}`}>{num(f.orders)}</Link></> : null}{f.reference ? ` · ${f.reference}` : ""}</p>
                <p className="text-sm">{FLAG_HELP[f.kind] ?? ""}</p>
                <p className="text-sm text-muted">{formatWhen(f.created_at)} · {JSON.stringify(f.details)}</p>
                {session.role === "owner" && (
                  <ActionForm action={resolveFlag} submitLabel="Mark resolved" submitClassName={smallButton} className="mt-2 flex flex-wrap items-end gap-3">
                    <input type="hidden" name="id" value={f.id} />
                    <Field scope={f.id} label="What you did" name="note" />
                  </ActionForm>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card title="Paystack transactions">
        <form className="mb-3 flex flex-wrap items-end gap-3">
          <label className="font-semibold">Status
            <select name="status" defaultValue={status} className={inputClass}>
              <option value="">All</option><option value="success">Paid</option><option value="initialized">Started</option>
              <option value="abandoned">Abandoned</option><option value="failed">Failed</option>
            </select>
          </label>
          <button type="submit" className={smallButton}>Filter</button>
        </form>
        {rows.length === 0 ? <p className="text-muted">No transactions.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[36rem] text-left">
              <thead><tr className="border-b-2 border-night"><th className="p-2">Reference</th><th className="p-2">Order</th><th className="p-2">Status</th><th className="p-2 text-right">Amount</th><th className="p-2">When</th></tr></thead>
              <tbody>
                {rows.slice(0, PAGE_SIZE).map((p) => (
                  <tr key={p.reference} className="border-b border-mist">
                    <td className="p-2 font-mono text-sm">{p.reference}</td>
                    <td className="p-2"><Link href={`/admin/orders/${p.order_id}`}>{num(p.orders)}</Link></td>
                    <td className="p-2">{p.status}{p.channel ? ` · ${p.channel}` : ""}</td>
                    <td className="p-2 text-right">{formatNaira(p.amount_kobo)}</td>
                    <td className="p-2 text-sm">{formatWhen(p.paid_at ?? p.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pager page={page} hasMore={rows.length > PAGE_SIZE} makeHref={(n) => `/admin/payments?${new URLSearchParams({ ...(status ? { status } : {}), page: String(n) })}`} />
      </Card>

      <Card title="Recent refunds">
        {(refunds ?? []).length === 0 ? <p className="text-muted">None recorded.</p> : (
          <ul className="space-y-1">
            {(refunds ?? []).map((r, n) => (
              <li key={n}><Link href={`/admin/orders/${r.order_id}`}>{num(r.orders)}</Link>: {formatNaira(r.amount_kobo)} — {r.reason} · {formatWhen(r.created_at)}</li>
            ))}
          </ul>
        )}
        <p className="mt-2 text-sm text-muted">Refunds are recorded from the order page after you send the money back. Automatic Paystack refunds stay off until you approve them.</p>
      </Card>
    </div>
  );
}
