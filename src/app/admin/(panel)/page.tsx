import type { Metadata } from "next";
import Link from "next/link";
import { Card, PageTitle, Stat } from "@/components/admin/ui";
import { requireStaff } from "@/lib/admin/session";
import { formatNaira } from "@/lib/money";
import { supabaseServer } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Overview" };

type Overview = {
  orders_today: number; revenue_today_kobo: number; awaiting_confirmation: number; awaiting_fee: number;
  awaiting_dispatch: number; out_for_delivery: number; cod_expected_kobo: number; cod_collected_today_kobo: number;
  cod_delivered_uncollected: number; failed_payments_7d: number; open_flags: number;
  low_stock: { id: string; name: string; available: number; threshold: number }[];
};

const FUNNEL = [
  { step: "home", label: "Home" },
  { step: "product", label: "Product page" },
  { step: "cart", label: "Cart" },
  { step: "checkout", label: "Checkout" },
  { step: "order", label: "Order placed" },
] as const;

const daysAgo = (days: number) => new Date(Date.now() - days * 24 * 3600 * 1000).toISOString();

export default async function OverviewPage() {
  const session = await requireStaff();
  const supabase = await supabaseServer();
  const [{ data, error }, { data: funnelData }, { count: unpaid7d }] = await Promise.all([
    supabase.rpc("admin_overview"),
    supabase.rpc("admin_funnel", { p_days: 7 }),
    // Filled in checkout but didn't finish paying (see /admin/unpaid).
    supabase.from("orders").select("id", { count: "exact", head: true }).eq("payment_method", "paystack")
      .in("payment_status", ["awaiting_payment", "failed", "expired"]).gte("created_at", daysAgo(7)),
  ]);
  const funnel = (funnelData ?? {}) as Partial<Record<(typeof FUNNEL)[number]["step"], number>>;
  if (error || !data) return <Card><p>Couldn&apos;t load the overview. Reload the page.</p></Card>;
  const o = data as Overview;
  return (
    <div className="space-y-5">
      <PageTitle>Overview</PageTitle>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Orders today (paid)" value={o.orders_today} href="/admin/orders" />
        <Stat label="Didn't pay (7 days)" value={unpaid7d ?? 0} href="/admin/unpaid" tone={unpaid7d ? "warn" : undefined} />
        <Stat label="Revenue today" value={formatNaira(o.revenue_today_kobo)} />
        <Stat label="To confirm on WhatsApp" value={o.awaiting_confirmation} href="/admin/orders?status=pending_confirmation" tone={o.awaiting_confirmation ? "warn" : undefined} />
        <Stat label="Unlisted areas: fee needed" value={o.awaiting_fee} href="/admin/orders?status=pending_fee" tone={o.awaiting_fee ? "warn" : undefined} />
        <Stat label="Awaiting dispatch" value={o.awaiting_dispatch} href="/admin/orders?status=confirmed" />
        <Stat label="Out for delivery" value={o.out_for_delivery} href="/admin/orders?status=dispatched" />
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <Card title="Failed or abandoned payments (7 days)">
          <p className="text-2xl font-extrabold">{o.failed_payments_7d}</p>
          <Link href="/admin/payments">See payments</Link>
        </Card>
        <Card title="Reconciliation flags">
          <p className="text-2xl font-extrabold">{o.open_flags}</p>
          {o.open_flags > 0 && <Link href="/admin/payments#flags">Review {session.role === "owner" ? "and resolve" : ""}</Link>}
        </Card>
      </div>
      <Card title="Shop funnel (last 7 days, visitors)">
        <ol className="grid grid-cols-2 gap-2 sm:grid-cols-5" data-testid="funnel">
          {FUNNEL.map((f, i) => {
            const count = funnel[f.step] ?? 0;
            const previous = i > 0 ? (funnel[FUNNEL[i - 1].step] ?? 0) : 0;
            return (
              <li key={f.step} className="rounded-lg bg-mist p-3">
                <span className="block text-sm text-muted">{f.label}</span>
                <span className="text-xl font-extrabold" data-step={f.step}>{count}</span>
                {i > 0 && previous > 0 && <span className="block text-xs text-muted">{Math.round((count / previous) * 100)}% of previous step</span>}
              </li>
            );
          })}
        </ol>
        <p className="mt-2 text-xs text-muted">Counted per browser tab, without personal data. Today&apos;s numbers update as visitors arrive.</p>
      </Card>
      <Card title="Low stock">
        {o.low_stock.length === 0 ? (
          <p className="text-muted">Nothing below its alert level.</p>
        ) : (
          <ul className="space-y-1">
            {o.low_stock.map((p) => (
              <li key={p.id}>
                <Link href={`/admin/products/${p.id}`}>{p.name}</Link>: {p.available} available (alert at {p.threshold})
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
